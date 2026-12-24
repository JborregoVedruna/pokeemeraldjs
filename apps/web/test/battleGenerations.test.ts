import {
  BattleDraft, CHAMPIONS, DefaultDamageCalculator, DefaultPokemonFactory, SeededRandom, TrainerId, TurnBasedBattleEngine, battleTerrainFor, battleWeatherFor, hourForBattle,
  type BattleAction, type BattleRule, type BattleState, type DomainEvent, type FeatureConfig, type PokemonData, type Trainer,
} from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, dataWith } from './harness';

/** Las reglas de otras generaciones que cambian cómo pasa algo por dentro (las de cálculo, en battleRules.test.ts). */

const typeChart = await data.getTypeChart();
const [species, items, allMoves] = await Promise.all([data.getAllSpecies(), data.getAllItems(), data.getAllMoves()]);
const make = (id: string, level: number, known: string[], extra: Partial<Record<keyof PokemonData, unknown>> = {}, seed = 3): PokemonData =>
  ({ ...new DefaultPokemonFactory().create({ species: species.get(id as never)!, level, moves: allMoves, template: { speciesId: id as never, level, moves: known as never } }, new SeededRandom(seed)).toJSON(), abilityId: 'none', heldItemId: null, ...extra }) as PokemonData;
const trainer: Trainer = { id: TrainerId('T'), trainerClass: '', name: 'T', gender: 'male', party: [], items: [], aiFlags: [], doubleBattle: false, baseReward: 1, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '' };

interface Setup {
  mine: PokemonData[]; theirs: PokemonData[]; features?: FeatureConfig; progress?: Record<string, number | string>; seed?: number; wild?: boolean; double?: boolean; weather?: string;
  /** Cambia el estado antes del primer turno. */
  tune?: (d: BattleDraft) => void;
}
type Battle = { engine: TurnBasedBattleEngine; state: BattleState; events: DomainEvent[] };
const ref = (side: 'player' | 'opponent', slot = 0) => ({ side, slot });
const begin = async (o: Setup): Promise<Battle> => {
  const moves = await dataWith(o.features ?? {}).getAllMoves();
  const engine = new TurnBasedBattleEngine({ species, moves, items, typeChart, features: o.features ?? {} } as never, new DefaultDamageCalculator(), new SeededRandom(o.seed ?? 1));
  const { state, events } = engine.start({ kind: o.wild ? 'wild' : 'trainer', format: o.double ? 'double' : 'single', playerParty: o.mine, opponentParty: o.theirs, opponentTrainer: o.wild ? null : trainer, initialWeather: { weather: (o.weather ?? 'none') as never, turnsLeft: null }, ...(o.progress ? { progress: o.progress } : {}) });
  if (!o.tune) return { engine, state, events: [...events] };
  const draft = new BattleDraft(state);
  o.tune(draft);
  return { engine, state: draft.toState(), events: [...events] };
};
const attack = (moveSlot = 0, slot = 0, target = ref('opponent')): BattleAction => ({ kind: 'fight', actor: ref('player', slot), moveSlot, target });
const act = (b: Battle, ...actions: BattleAction[]): Battle => {
  const r = b.engine.submitActions(b.state, actions);
  if (!r.ok) throw new Error(r.error.message);
  return { ...b, state: r.value.state, events: [...r.value.events] };
};
const turn = async (o: Setup, ...actions: BattleAction[]): Promise<Battle> => act(await begin(o), ...(actions.length ? actions : o.double ? [attack(), attack(0, 1)] : [attack()]));
const old = (rule: BattleRule, generation: number): FeatureConfig => ({ [`rules.${rule}`]: generation });
const said = (b: { events: readonly DomainEvent[] }, key: string): boolean => b.events.some((e) => e.type === 'battle.message' && e.key === key);
const used = (b: Battle, side: string): string[] => b.events.flatMap((e) => (e.type === 'battle.move_used' && e.user.side === side ? [String(e.moveId)] : []));
const popups = (b: Battle): string[] => b.events.flatMap((e) => (e.type === 'battle.ability_popup' ? [e.ability] : []));
const mine = (b: Battle, i = 0): PokemonData => b.state.sides.player.party[i]!;
const theirs = (b: Battle, i = 0): PokemonData => b.state.sides.opponent.party[i]!;
const vol = (b: Battle, side: 'player' | 'opponent', key: string, slot = 0): unknown => b.state.sides[side].active[slot]?.vol?.[key];
const asleep = { status: { kind: 'sleep', turnsLeft: 5 } };

describe('experiencia y estadísticas', () => {
  const beat = (rules: FeatureConfig, more: Partial<PokemonData> = {}): Promise<Battle> => turn({ mine: [make('mewtwo', 10, ['psychic'], more)], theirs: [make('zigzagoon', 60, ['splash'], { currentHp: 1 })], features: rules });

  it('B_LEVEL_UP_NOTIFICATION: varios niveles de golpe, dichos una vez o de uno en uno', async () => {
    const levels = (b: Battle): number[] => b.events.flatMap((e) => (e.type === 'battle.level_up' ? [e.newLevel] : []));
    expect(levels(await beat({}))).toHaveLength(1);
    const each = levels(await beat(old('levelUpNotification', 8)));
    expect(each.length).toBeGreaterThan(1);
    expect(each[0]).toBe(11);
  });

  it('B_RECALCULATE_STATS: los puntos de esfuerzo se notan al acabar o al subir de nivel', async () => {
    const strong = make('mewtwo', 100, ['psychic']);
    const o = (features: FeatureConfig): Setup => ({ mine: [{ ...strong, evs: { ...strong.evs, speed: 3 }, stats: make('mewtwo', 100, ['psychic']).stats }], theirs: [make('jolteon', 60, ['splash'], { currentHp: 1 })], features });
    const speed = strong.stats.speed;
    expect(mine(await turn(o({}))).stats.speed).toBeGreaterThan(speed);
    expect(mine(await turn(o(old('recalculateStats', 4)))).stats.speed).toBe(speed);
  });

  it('B_TRANSFORM_BATTLE_REWARDS y B_TRANSFORM_CATCH_RATE: lo que cuenta de un Ditto transformado', async () => {
    const gained = async (rules: FeatureConfig): Promise<number> => {
      let b = await begin({ mine: [make('chansey', 50, ['splash', 'psychic'])], theirs: [make('ditto', 50, ['transform'])], features: rules });
      b = act(b, attack());
      expect(theirs(b).speciesId).toBe('chansey');
      const draft = new BattleDraft(b.state);
      draft.updatePokemon('opponent', theirs(b).uid, { currentHp: 1 });
      b = act({ ...b, state: draft.toState() }, attack(1));
      return b.events.flatMap((e) => (e.type === 'battle.exp_gained' ? [e.amount] : []))[0] ?? 0;
    };
    expect(await gained(old('transformBattleRewards', 3))).toBeGreaterThan(await gained({}));
    const catches = async (rules: FeatureConfig): Promise<number> => {
      let n = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const b = act(await begin({ wild: true, seed, mine: [make('mewtwo', 50, ['splash'])], theirs: [make('ditto', 50, ['transform'])], features: rules }), attack());
        const r = act(b, { kind: 'item', actor: ref('player'), itemId: 'poke_ball' as never, targetPartyIndex: null });
        if (r.state.outcome?.kind === 'caught') n++;
      }
      return n;
    };
    expect(await catches(old('transformCatchRate', 4))).toBeLessThan(await catches({}));
  });
});

describe('orden del turno', () => {
  it('B_FAINT_SWITCH_IN: hasta la 3.ª, el siguiente sale en cuanto cae el otro', async () => {
    const o = (features: FeatureConfig): Setup => ({ mine: [make('ninjask', 80, ['tackle']), make('snorlax', 80, ['tackle'])], theirs: [make('rattata', 5, ['splash']), make('pidgey', 5, ['splash'])], double: true, features });
    const down = [make('caterpie', 5, ['splash'])];
    const run = async (features: FeatureConfig): Promise<Battle> => turn({ ...o(features), theirs: [...o(features).theirs, ...down] });
    const order = (b: Battle): number => b.events.findIndex((e) => e.type === 'battle.pokemon_sent_out');
    const ended = (b: Battle): number => b.events.findIndex((e) => e.type === 'battle.turn_ended');
    const modern = await run({});
    expect(order(modern)).toBeGreaterThan(ended(modern));
    const classic = await run(old('faintSwitchIn', 3));
    expect(order(classic)).toBeGreaterThan(0);
    expect(order(classic)).toBeLessThan(ended(classic));
  });

  it('B_FAINT_SWITCH_IN: si cae el del jugador, elige antes de que siga el turno', async () => {
    const o: Setup = { mine: [make('caterpie', 5, ['splash']), make('snorlax', 80, ['tackle'])], theirs: [make('ninjask', 80, ['tackle'])], features: old('faintSwitchIn', 3) };
    const b = await turn(o);
    expect(b.state.phase).toBe('awaiting_switch');
    expect(b.events.some((e) => e.type === 'battle.turn_ended')).toBe(false);
    const next = b.engine.submitReplacement(b.state, 1);
    expect(next.ok && next.value.events.some((e) => e.type === 'battle.turn_ended')).toBe(true);
    expect((await turn({ ...o, features: {} })).state.phase).toBe('awaiting_replacement');
  });

  it('B_AFTER_YOU_TURN_ORDER: falla si el otro ya iba detrás (hasta la 7.ª)', async () => {
    const o = (features: FeatureConfig): Setup => ({ mine: [make('ninjask', 80, ['after_you']), make('jolteon', 80, ['splash'])], theirs: [make('snorlax', 5, ['splash']), make('slowpoke', 5, ['splash'])], double: true, features });
    const run = (f: FeatureConfig): Promise<Battle> => turn(o(f), attack(0, 0, ref('player', 1)), attack(0, 1));
    expect(said(await run({}), 'STRINGID_KINDOFFER')).toBe(true);
    expect(said(await run(old('afterYouTurnOrder', 7)), 'STRINGID_BUTITFAILED')).toBe(true);
  });

  it('B_ENCORE_PRIORITY: en Champions cuenta la prioridad del movimiento repetido', async () => {
    // El rival, más lento, repite Ataque Rápido en lugar del Placaje que había elegido: con la prioridad del repetido, va antes.
    const run = async (features: FeatureConfig, seed: number): Promise<string[]> => {
      const b = await turn({
        seed, double: true, features,
        mine: [make('ninjask', 80, ['encore']), make('jolteon', 60, ['tackle'])], theirs: [make('snorlax', 90, ['tackle', 'quick_attack']), make('slowpoke', 90, ['splash'])],
        tune: (d) => d.updateBattler(ref('opponent'), { lastMoveId: 'quick_attack' as never }),
      }, attack(), attack(0, 1));
      return b.events.flatMap((e) => (e.type === 'battle.move_used' ? [`${e.user.side}:${e.user.slot}`] : []));
    };
    // Solo los turnos en los que el rival había elegido Placaje (si no, ya iba el primero).
    const seconds = async (features: FeatureConfig): Promise<Set<string>> => {
      const orders = await Promise.all(Array.from({ length: 16 }, (_, seed) => run(features, seed + 1)));
      return new Set(orders.filter((o) => o[0] === 'player:0').map((o) => o[1] ?? ''));
    };
    expect([...(await seconds({}))]).toEqual(['player:1']);
    expect([...(await seconds(old('encorePriority', CHAMPIONS)))]).toEqual(['opponent:0']);
  });

  it('B_DANCER_ORDER: hasta la 7.ª bailan del más lento al más rápido', async () => {
    const dancers = async (features: FeatureConfig): Promise<number[]> => {
      const b = await turn({ double: true, features, mine: [make('ninjask', 90, ['swords_dance']), make('snorlax', 20, ['splash'])], theirs: [make('slowpoke', 20, ['splash'], { abilityId: 'dancer' }), make('jolteon', 60, ['splash'], { abilityId: 'dancer' })] });
      return b.events.flatMap((e) => (e.type === 'battle.move_used' && e.moveId === 'swords_dance' && e.user.side === 'opponent' ? [e.user.slot] : []));
    };
    expect(await dancers({})).toEqual([1, 0]);
    expect(await dancers(old('dancerOrder', 7))).toEqual([0, 1]);
  });
});

describe('turnos que se repiten', () => {
  it('B_RAMPAGE_CONFUSION: la cuenta de Golpe baja al golpear o al acabar el turno, y un fallo la corta', async () => {
    for (const features of [{}, old('rampageConfusion', 4)]) {
      let b = await turn({ mine: [make('snorlax', 50, ['thrash'])], theirs: [make('steelix', 100, ['splash'])], features });
      expect(vol(b, 'player', 'lockMove')).toBe('thrash');
      for (let i = 0; i < 2 && vol(b, 'player', 'lockMove'); i++) b = act(b, attack());
      expect(vol(b, 'player', 'lockMove')).toBeUndefined();
      expect(said(b, 'STRINGID_PKMNFATIGUECONFUSION')).toBe(true);
    }
    const ghost = await turn({ mine: [make('snorlax', 50, ['thrash'])], theirs: [make('gastly', 50, ['splash'])] });
    expect(vol(ghost, 'player', 'lockMove')).toBeUndefined();
    // El último turno, aunque lo pierda, acaba confuso (desde la 5.ª).
    const lost = async (features: FeatureConfig): Promise<Battle> => turn({ mine: [make('snorlax', 50, ['thrash'])], theirs: [make('steelix', 100, ['splash'])], features, tune: (d) => { for (const [k, v] of [['lockMove', 'thrash'], ['lockTurns', 1], ['rampage', 1]] as const) d.setVol(ref('player'), k, v); d.addVolatile(ref('player'), 'flinch'); } });
    expect(said(await lost({}), 'flinched')).toBe(true);
  });

  it('B_UPROAR: despierta a todos al empezar, o a cada uno al ir a actuar y al final del turno', async () => {
    const o = (features: FeatureConfig, theirsAbility = 'none'): Setup => ({ mine: [make('ninjask', 50, ['uproar'])], theirs: [make('blissey', 100, ['splash'], { ...asleep, abilityId: theirsAbility })], features });
    const modern = await turn(o({}));
    expect(said(modern, 'STRINGID_PKMNWOKEUPINUPROAR')).toBe(true);
    expect(theirs(modern).status.kind).toBe('none');
    expect(said(modern, 'STRINGID_PKMNMAKINGUPROAR')).toBe(true);
    const classic = await turn(o(old('uproar', 4)));
    expect(theirs(classic).status.kind).toBe('none');
    expect(used(classic, 'opponent')).toEqual(['splash']);
    const slow = await turn({ mine: [make('slowpoke', 50, ['uproar'])], theirs: [make('jolteon', 100, ['splash'], asleep)], features: old('uproar', 4) });
    expect(theirs(slow).status.kind).toBe('none');
    // Con Insonorizar, hasta la 4.ª, no lo oye.
    expect(theirs(await turn(o({ ...old('uproar', 4), ...old('uproarIgnoreSoundproof', 4) }, 'soundproof'))).status.kind).toBe('sleep');
    let b = modern;
    for (let i = 0; i < 2; i++) b = act(b, attack());
    expect(said(b, 'STRINGID_PKMNCALMEDDOWN')).toBe(true);
    expect(vol(b, 'player', 'lockMove')).toBeUndefined();
  });

  it('B_TRUANT: hasta la 4.ª el descanso avanza al final del turno, también dormido', async () => {
    const loafs = async (features: FeatureConfig, extra: Partial<Record<keyof PokemonData, unknown>> = {}): Promise<boolean[]> => {
      let b = await begin({ mine: [make('slaking', 60, ['tackle'], { abilityId: 'truant', ...extra })], theirs: [make('blissey', 100, ['splash'])], features });
      const out: boolean[] = [];
      for (let i = 0; i < 3; i++) {
        b = act(b, attack());
        out.push(said(b, 'STRINGID_PKMNLOAFING'));
      }
      return out;
    };
    expect(await loafs({})).toEqual([false, true, false]);
    expect(await loafs(old('truant', 4))).toEqual([false, true, false]);
    const nap = { status: { kind: 'sleep', turnsLeft: 2 } };
    expect(await loafs({}, nap)).toEqual([false, false, true]);
    expect(await loafs(old('truant', 4), nap)).toEqual([false, true, false]);
  });

  it('B_TRUANT: el que entra a mitad de turno no pierde el primero; en la 3.ª, sí si sustituye a uno caído al final', async () => {
    const enters = async (generation: number, atEnd: boolean): Promise<boolean> => {
      const poison = atEnd ? { status: { kind: 'poison' }, currentHp: 1 } : {};
      let b = await begin({ mine: [make('rattata', 50, ['splash'], poison), make('slaking', 60, ['tackle'], { abilityId: 'truant' })], theirs: [make('blissey', 100, ['splash'])], features: old('truant', generation) });
      if (atEnd) {
        b = act(b, attack());
        const r = b.engine.submitReplacement(b.state, 1);
        if (!r.ok) throw new Error(r.error.message);
        b = { ...b, state: r.value.state };
      } else b = act(b, { kind: 'switch', actor: ref('player'), partyIndex: 1 });
      return said(act(b, attack()), 'STRINGID_PKMNLOAFING');
    };
    expect(await enters(4, false)).toBe(false);
    expect(await enters(4, true)).toBe(false);
    expect(await enters(3, false)).toBe(false);
    expect(await enters(3, true)).toBe(true);
  });
});

describe('movimientos', () => {
  it('B_UPDATED_CONVERSION_2: el último movimiento del objetivo o el último que le dio', async () => {
    const o = (features: FeatureConfig): Setup => ({ mine: [make('porygon', 50, ['conversion_2'])], theirs: [make('ninjask', 90, ['growl'])], features });
    expect(said(await turn(o({})), 'STRINGID_PKMNCHANGEDTYPE')).toBe(true);
    expect(said(await turn(o(old('updatedConversion_2', 4))), 'STRINGID_PKMNCHANGEDTYPE')).toBe(false);
    const hit = await turn({ ...o(old('updatedConversion_2', 4)), theirs: [make('ninjask', 90, ['tackle'])] });
    expect(said(hit, 'STRINGID_PKMNCHANGEDTYPE')).toBe(true);
    const struggle = await turn({ ...o(old('updatedConversion_2', 4)), tune: (d) => { d.setVol(ref('player'), 'lastHitMove', 'struggle'); d.setVol(ref('player'), 'lastHitType', 'mystery'); } });
    expect(said(struggle, 'STRINGID_PKMNCHANGEDTYPE')).toBe(true);
  });

  it('B_MODERN_TRICK_CHOICE_LOCK: tras Truco con dos objetos de elección, puede elegir', async () => {
    const after = async (features: FeatureConfig, foeItem: string): Promise<number> => {
      const b = await turn({ mine: [make('alakazam', 60, ['trick', 'psychic'], { heldItemId: 'choice_band' })], theirs: [make('blissey', 100, ['splash', 'growl'], { heldItemId: foeItem })], features });
      expect(mine(b).heldItemId).toBe(foeItem);
      return b.engine.legalActions(b.state, ref('player')).filter((a) => a.kind === 'fight').length;
    };
    expect(await after({}, 'choice_scarf')).toBe(2);
    expect(await after(old('modernTrickChoiceLock', 4), 'choice_scarf')).toBe(1);
    expect(await after(old('modernTrickChoiceLock', 4), 'leftovers')).toBe(2);
  });

  it('B_KLUTZ_FLING_INTERACTION: hasta la 4.ª, el Torpe puede lanzar su objeto', async () => {
    const o = (features: FeatureConfig): Setup => ({ mine: [make('lopunny', 50, ['fling'], { abilityId: 'klutz', heldItemId: 'iron_ball' })], theirs: [make('blissey', 100, ['splash'])], features });
    expect(said(await turn(o({})), 'STRINGID_BUTITFAILED')).toBe(true);
    expect(said(await turn(o(old('klutzFlingInteraction', 4))), 'STRINGID_PKMNFLUNG')).toBe(true);
  });

  it('B_BATON_PASS_TRAPPING: con Relevo, lo que tenía atrapado se suelta o no', async () => {
    const held = async (features: FeatureConfig): Promise<unknown> => {
      const b = await turn({ mine: [make('umbreon', 50, ['baton_pass']), make('snorlax', 50, ['splash'])], theirs: [make('blissey', 100, ['splash'])], features, tune: (d) => d.setVol(ref('opponent'), 'trappedBy', 'player:0') });
      const r = b.engine.submitReplacement(b.state, 1);
      return r.ok ? r.value.state.sides.opponent.active[0]?.vol?.['trappedBy'] : 'error';
    };
    expect(await held({})).toBeUndefined();
    expect(await held(old('batonPassTrapping', 4))).toBe('player:0');
  });

  it('B_HEAL_BLOCKING: Anticura también para los objetos y las habilidades (desde la 5.ª)', async () => {
    const hurt = (item: string | null, abilityId = 'none'): PokemonData => make('snorlax', 50, ['tackle'], { heldItemId: item, abilityId });
    const run = async (features: FeatureConfig, mon: PokemonData, foeMove = 'splash', weather?: string): Promise<Battle> => turn({ mine: [mon], theirs: [make('blissey', 100, [foeMove])], features, ...(weather ? { weather } : {}), tune: (d) => { d.setVol(ref('player'), 'healBlock', 5); d.updatePokemon('player', mon.uid, { currentHp: 60 }); } });
    const four = old('healBlocking', 4);
    for (const [mon, move, weather] of [[hurt('leftovers'), 'splash'], [hurt('shell_bell'), 'splash'], [hurt('sitrus_berry'), 'splash'], [hurt(null, 'rain_dish'), 'splash', 'rain'], [hurt(null, 'water_absorb'), 'water_gun'], [hurt('enigma_berry'), 'karate_chop']] as const) {
      expect(mine(await run({}, mon, move, weather)).currentHp).toBeLessThanOrEqual(60);
      expect([mon.heldItemId ?? mon.abilityId, (await run(four, mon, move, weather)).events.some((e) => e.type === 'battle.healed' && e.target.side === 'player')]).toEqual([mon.heldItemId ?? mon.abilityId, true]);
      // La baya no se gasta si no le va a servir.
      if (mon.heldItemId === 'sitrus_berry') expect(mine(await run({}, mon)).heldItemId).toBe('sitrus_berry');
    }
    const sludge = make('grimer', 50, ['splash'], { heldItemId: 'black_sludge' });
    expect(mine(await run({}, sludge)).currentHp).toBe(60);
    expect(mine(await run(four, sludge)).currentHp).toBeGreaterThan(60);
  });

  it('B_TRANSFORM_SEMI_INV_FAIL y B_TRANSFORM_FORM_CHANGES', async () => {
    const o = (features: FeatureConfig): Setup => ({ mine: [make('ditto', 50, ['transform'])], theirs: [make('ninjask', 50, ['dig'])], features });
    expect(mine(await turn(o({}))).speciesId).toBe('ditto');
    expect(mine(await turn({ ...o(old('transformSemiInvFail', 1)), tune: (d) => d.setVol(ref('player'), 'lockOn', 2) })).speciesId).toBe('ninjask');
    const morpeko = async (features: FeatureConfig): Promise<string> => String(mine(await turn({ mine: [make('ditto', 90, ['transform'])], theirs: [make('morpeko', 50, ['splash'], { abilityId: 'hunger_switch' })], features })).speciesId);
    expect(await morpeko({})).toBe('morpeko');
    expect(await morpeko(old('transformFormChanges', 4))).toBe('morpeko_hangry');
  });

  it('B_AUTOTOMIZE_FORM_CHANGE: cambiar de forma le devuelve el peso', async () => {
    const cut = async (features: FeatureConfig): Promise<unknown> => vol(await turn({ mine: [make('morpeko', 50, ['splash'], { abilityId: 'hunger_switch' })], theirs: [make('blissey', 100, ['splash'])], features, tune: (d) => d.setVol(ref('player'), 'weightCut', 1000) }), 'player', 'weightCut');
    expect(await cut({})).toBeUndefined();
    expect(await cut(old('autotomizeFormChange', 5))).toBe(1000);
  });

  it('B_KNOCK_OFF_REMOVAL: hasta la 4.ª el objeto queda inservible, no se quita', async () => {
    const o = (features: FeatureConfig, more: Partial<Setup> = {}): Setup => ({ mine: [make('snorlax', 80, ['knock_off', 'psychic'])], theirs: [make('blissey', 100, ['splash', 'covet'], { heldItemId: 'leftovers' })], features, ...more });
    const classic = await turn(o(old('knockOffRemoval', 4)));
    expect(theirs(classic).heldItemId).toBeNull();
    expect(classic.state.field?.[`knockedOff:opponent:${theirs(classic).uid}`]).toBe('leftovers');
    // Un salvaje no le quita el suyo al jugador; en un combate de entrenador, vuelve al acabar.
    const wild: Setup = { wild: true, mine: [make('snorlax', 80, ['splash'], { heldItemId: 'leftovers' })], theirs: [make('sneasel', 50, ['knock_off'])] };
    expect(mine(await turn(wild)).heldItemId).toBe('leftovers');
    expect(mine(await turn({ ...wild, wild: false })).heldItemId).toBeNull();
    const back = async (features: FeatureConfig): Promise<string | null> => {
      let b = await begin({ mine: [make('snorlax', 80, ['splash', 'earthquake'], { heldItemId: 'leftovers' })], theirs: [make('sneasel', 30, ['knock_off'])], features });
      b = act(b, attack());
      expect(mine(b).heldItemId).toBeNull();
      b = act(b, attack(1));
      expect(b.state.phase).toBe('finished');
      return mine(b).heldItemId;
    };
    expect(await back({})).toBe('leftovers');
    expect(await back(old('knockOffRemoval', 4))).toBe('leftovers');
  });

  it('B_KNOCK_OFF_REMOVAL en Champions: solo importa que el dueño no necesite el objeto para su forma', async () => {
    const o = (features: FeatureConfig): Setup => ({ mine: [make('venusaur', 80, ['knock_off'])], theirs: [make('blissey', 100, ['splash'], { heldItemId: 'venusaurite' })], features });
    expect(theirs(await turn(o({}))).heldItemId).toBe('venusaurite');
    expect(theirs(await turn(o(old('knockOffRemoval', CHAMPIONS)))).heldItemId).toBeNull();
  });

  it('B_RETURN_STOLEN_NPC_ITEMS: lo robado a un entrenador se devuelve al acabar', async () => {
    const steal = async (features: FeatureConfig): Promise<string | null> => {
      let b = await begin({ mine: [make('sneasel', 80, ['thief', 'ice_beam'])], theirs: [make('blissey', 100, ['splash'], { heldItemId: 'nugget' })], features });
      b = act(b, attack());
      expect(mine(b).heldItemId).toBe('nugget');
      const draft = new BattleDraft(b.state);
      draft.updatePokemon('opponent', theirs(b).uid, { currentHp: 1 });
      b = act({ ...b, state: draft.toState() }, attack(1));
      return mine(b).heldItemId;
    };
    expect(await steal({})).toBeNull();
    expect(await steal(old('returnStolenNpcItems', 4))).toBe('nugget');
  });

  it('B_ENCORE_TARGET: hasta la 4.ª no elige a quién ataca', async () => {
    const targets = async (features: FeatureConfig): Promise<Set<number>> => {
      const out = new Set<number>();
      for (let seed = 1; seed <= 12; seed++) {
        const b = await turn({ seed, double: true, features, mine: [make('ninjask', 50, ['tackle']), make('snorlax', 50, ['splash'])], theirs: [make('blissey', 100, ['splash']), make('chansey', 100, ['splash'])], tune: (d) => { d.setVol(ref('player'), 'encore', 3); d.setVol(ref('player'), 'encoreMove', 'tackle'); } });
        for (const e of b.events) if (e.type === 'battle.move_used' && e.user.side === 'player' && e.moveId === 'tackle') out.add(e.targets[0]?.slot ?? -1);
      }
      return out;
    };
    expect([...(await targets({}))]).toEqual([0]);
    expect([...(await targets(old('encoreTarget', 4)))].sort()).toEqual([0, 1]);
  });

  it('B_TIME_OF_DAY_HEALING_MOVES: en la 2.ª, el doble a su hora', async () => {
    const heals = async (move: string, timeOfDay: string, rules = old('timeOfDayHealingMoves', 2), weather?: string): Promise<number> => {
      const mon = make('umbreon', 50, [move], { currentHp: 1 });
      return (mine(await turn({ mine: [mon], theirs: [make('blissey', 100, ['splash'])], features: rules, progress: { timeOfDay }, ...(weather ? { weather } : {}) })).currentHp - 1) / mon.stats.hp;
    };
    expect(await heals('moonlight', 'night')).toBeCloseTo(1 / 2, 1);
    expect(await heals('moonlight', 'day')).toBeCloseTo(1 / 4, 1);
    expect(await heals('synthesis', 'day', undefined, 'sun')).toBeCloseTo(1, 1);
    expect(await heals('morning_sun', 'day', undefined, 'rain')).toBeCloseTo(1 / 8, 1);
    expect(await heals('moonlight', 'day', {})).toBeCloseTo(1 / 2, 1);
    const config = await dataWith(old('timeOfDayHealingMoves', 2)).getGameConfig();
    expect(hourForBattle(config, { now: () => new Date(2026, 0, 1, 23).getTime() } as never)).toEqual({ timeOfDay: 'night' });
    expect(hourForBattle(config, null)).toHaveProperty('timeOfDay');
    expect(hourForBattle(await data.getGameConfig(), null)).toEqual({});
  });

  it('B_FOCUS_PUNCH_FAILURE: cuándo pierde la concentración', async () => {
    const o = (features: FeatureConfig, tune?: (d: BattleDraft) => void): Setup => ({ mine: [make('snorlax', 80, ['focus_punch', 'tackle'])], theirs: [make('ninjask', 10, ['tackle'])], features, ...(tune ? { tune } : {}) });
    for (const generation of [4, 6, 9]) {
      const b = await turn(o(old('focusPunchFailure', generation)));
      expect(said(b, 'STRINGID_PKMNLOSTFOCUS')).toBe(true);
      // Desde la 5.ª la pierde antes de gastar los PP.
      expect(mine(b).moves[0]!.pp).toBe(generation < 5 ? 19 : 20);
    }
    // Obligado con Otra Vez a usar otro: en la 5.ª y la 6.ª también la pierde.
    const forced = (generation: number): Promise<Battle> => turn({ ...o(old('focusPunchFailure', generation)), theirs: [make('ninjask', 10, ['tackle']), make('jolteon', 10, ['encore'])], mine: [make('snorlax', 80, ['focus_punch', 'tackle']), make('blissey', 90, ['splash'])], double: true, tune: (d) => { d.updateBattler(ref('player'), { lastMoveId: 'tackle' as never }); d.updatePokemon('player', d.pokemon(ref('player', 1))!.uid, { currentHp: 0 }); d.active.player[1] = null; } }, attack());
    expect(said(await forced(6), 'STRINGID_PKMNLOSTFOCUS')).toBe(true);
    expect(said(await forced(9), 'STRINGID_PKMNLOSTFOCUS')).toBe(false);
  });

  it('B_CHECK_USER_FAILURE: el propio Insonorizar para su Canto Mortal (hasta la 4.ª)', async () => {
    const o = (features: FeatureConfig): Setup => ({ mine: [make('electrode', 50, ['perish_song'], { abilityId: 'soundproof' })], theirs: [make('exploud', 50, ['splash'], { abilityId: 'soundproof' })], features });
    expect(vol(await turn(o({})), 'player', 'perish')).toBe(3);
    expect(vol(await turn(o({})), 'opponent', 'perish')).toBeUndefined();
    expect(vol(await turn(o(old('checkUserFailure', 4))), 'player', 'perish')).toBeUndefined();
  });

  it('B_FAINT_MOVE_EFFECT_TIMING: en Champions, Desarme quita el objeto aunque caiga el que ataca', async () => {
    const o = (features: FeatureConfig): Setup => ({ mine: [make('sneasel', 50, ['knock_off'], { currentHp: 1 }), make('snorlax', 50, ['splash'])], theirs: [make('blissey', 100, ['splash'], { abilityId: 'rough_skin', heldItemId: 'leftovers' })], features });
    const modern = await turn(o({}));
    expect(mine(modern).currentHp).toBe(0);
    expect(theirs(modern).heldItemId).toBe('leftovers');
    expect(theirs(await turn(o(old('faintMoveEffectTiming', CHAMPIONS)))).heldItemId).toBeNull();
  });

  it('B_MOVE_EFFECTS_BEFORE_MOVES: Pico Cañón obligado con Otra Vez', async () => {
    const o = (features: FeatureConfig): Setup => ({ mine: [make('ninjask', 80, ['encore'])], theirs: [make('toucannon', 50, ['splash', 'beak_blast'])], features, tune: (d) => { d.updateBattler(ref('opponent'), { lastMoveId: 'beak_blast' as never }); d.updatePokemon('opponent', d.pokemon(ref('opponent'))!.uid, { moves: d.pokemon(ref('opponent'))!.moves }); } });
    const runs = async (features: FeatureConfig): Promise<Battle[]> => Promise.all(Array.from({ length: 12 }, (_, seed) => turn({ ...o(features), seed: seed + 1 })));
    // Si había elegido Salpicadura, no se ha calentado: hasta la 9.ª falla.
    const cold = (b: Battle): boolean => !b.events.slice(0, b.events.findIndex((e) => e.type === 'battle.move_used')).some((e) => e.type === 'battle.message' && e.key === 'STRINGID_HEATUPBEAK');
    const modern = (await runs({})).filter(cold);
    expect(modern.length).toBeGreaterThan(0);
    expect(modern.every((b) => said(b, 'STRINGID_BUTITFAILED'))).toBe(true);
    const champions = (await runs(old('moveEffectsBeforeMoves', CHAMPIONS))).filter(cold);
    expect(champions.length).toBeGreaterThan(0);
    expect(champions.every((b) => said(b, 'STRINGID_HEATUPBEAK') && !said(b, 'STRINGID_BUTITFAILED'))).toBe(true);
  });
});

describe('Potencia Bruta, Retirada y quien se va', () => {
  const golisopod = (hp: number, seed = 3): PokemonData => make('golisopod', 60, ['splash'], { abilityId: 'emergency_exit', currentHp: hp }, seed);
  const half = (mon: PokemonData): PokemonData => ({ ...mon, currentHp: Math.floor(mon.stats.hp / 2) + 1 });

  it('B_SHEER_FORCE_TIMING: con un movimiento al que afecta, Retirada no salta (hasta la 9.ª)', async () => {
    const o = (features: FeatureConfig, abilityId = 'sheer_force'): Setup => ({ mine: [make('nidoking', 50, ['flamethrower'], { abilityId, heldItemId: 'life_orb' })], theirs: [half(golisopod(200)), make('blissey', 100, ['splash'])], features });
    const modern = await turn(o({}));
    expect(modern.events.some((e) => e.type === 'battle.pokemon_sent_out')).toBe(false);
    // La Vidasfera no le hace daño.
    expect(mine(modern).currentHp).toBe(mine(modern).stats.hp);
    expect((await turn(o(old('sheerForceTiming', CHAMPIONS)))).events.some((e) => e.type === 'battle.pokemon_sent_out')).toBe(true);
    const plain = await turn(o({}, 'none'));
    expect(plain.events.some((e) => e.type === 'battle.pokemon_sent_out')).toBe(true);
    expect(mine(plain).currentHp).toBeLessThan(mine(plain).stats.hp);
  });

  it('B_EMERGENCY_EXIT: hasta la 9.ª solo se retira el más rápido; en Champions, todos', async () => {
    const out = async (features: FeatureConfig): Promise<number> => {
      const b = await turn({ double: true, features, mine: [make('nidoking', 55, ['surf']), make('snorlax', 50, ['splash'])], theirs: [half(golisopod(1)), half(golisopod(1, 9)), make('blissey', 100, ['splash']), make('chansey', 100, ['splash'])], tune: (d) => d.updatePokemon('player', d.pokemon(ref('player', 1))!.uid, { currentHp: 999 }) });
      return b.events.filter((e) => e.type === 'battle.pokemon_sent_out').length;
    };
    expect(await out({})).toBe(1);
    expect(await out(old('emergencyExit', CHAMPIONS))).toBe(2);
  });

  it('Retirada en un salvaje: huye', async () => {
    const b = await turn({ wild: true, mine: [make('nidoking', 50, ['surf'])], theirs: [half(golisopod(1))] });
    expect(b.state.outcome?.kind).toBe('opponent_fled');
  });

  it('B_QUEUED_SWITCH_TIMINGS: Ida y Vuelta contra un Botón Escape', async () => {
    const o = (features: FeatureConfig): Setup => ({ mine: [make('ninjask', 50, ['u_turn']), make('snorlax', 50, ['splash'])], theirs: [make('blissey', 100, ['splash'], { heldItemId: 'eject_button' }), make('chansey', 100, ['splash'])], features });
    const modern = await turn(o({}));
    expect(modern.state.phase).toBe('awaiting_actions');
    expect(modern.state.sides.opponent.active[0]?.pokemonUid).toBe(theirs(modern, 1).uid);
    const champions = await turn(o(old('queuedSwitchTimings', CHAMPIONS)));
    expect(champions.state.phase).toBe('awaiting_switch');
    expect(champions.state.sides.opponent.active[0]?.pokemonUid).toBe(theirs(champions, 1).uid);
  });

  it('si se van dos del jugador, elige dos veces', async () => {
    const b = await turn({
      double: true, features: old('emergencyExit', CHAMPIONS), theirs: [make('nidoking', 55, ['surf']), make('caterpie', 1, ['splash'])],
      mine: [half(golisopod(1)), half(golisopod(1, 9)), make('blissey', 100, ['splash']), make('chansey', 100, ['splash'])],
    });
    expect(b.state.phase).toBe('awaiting_switch');
    const one = b.engine.submitReplacement(b.state, 2);
    expect(one.ok && one.value.state.phase).toBe('awaiting_switch');
    const two = one.ok ? b.engine.submitReplacement(one.value.state, 3) : one;
    expect(two.ok && two.value.state.phase).toBe('awaiting_actions');
  });
});

describe('habilidades', () => {
  it('B_STANCE_CHANGE_FAIL: hasta la 6.ª cambia aunque luego no ataque', async () => {
    const o = (features: FeatureConfig): Setup => ({ mine: [make('aegislash', 50, ['tackle'], { abilityId: 'stance_change' })], theirs: [make('blissey', 100, ['splash'])], features, tune: (d) => d.addVolatile(ref('player'), 'flinch') });
    expect(mine(await turn(o({}))).speciesId).toBe('aegislash');
    expect(mine(await turn(o(old('stanceChangeFail', 6)))).speciesId).toBe('aegislash_blade');
  });

  it('B_WEATHER_FORMS: al perder Predicción vuelve a su forma (desde la 5.ª)', async () => {
    const o = (features: FeatureConfig): Setup => ({ mine: [make('ninjask', 50, ['gastro_acid'])], theirs: [make('castform', 50, ['splash'], { abilityId: 'forecast' })], features, weather: 'rain' });
    expect(theirs(await begin(o({}))).speciesId).toBe('castform_rainy');
    expect(theirs(await turn(o({}))).speciesId).toMatch(/^castform(_normal)?$/);
    expect(theirs(await turn(o(old('weatherForms', 4)))).speciesId).toBe('castform_rainy');
  });

  it('B_SYMBIOSIS_GEMS: el objeto del compañero llega antes o después del golpe', async () => {
    const o = (features: FeatureConfig): Setup => ({ double: true, features, mine: [make('snorlax', 50, ['tackle'], { heldItemId: 'normal_gem' }), make('oranguru', 50, ['splash'], { abilityId: 'symbiosis', heldItemId: 'life_orb' })], theirs: [make('blissey', 100, ['splash']), make('chansey', 100, ['splash'])] });
    const at = (b: Battle): boolean => b.events.findIndex((e) => e.type === 'battle.message' && e.key === 'STRINGID_SYMBIOSISITEMPASS') < b.events.findIndex((e) => e.type === 'battle.damage_dealt' && e.target.side === 'opponent');
    expect(at(await turn(o({})))).toBe(false);
    expect(mine(await turn(o({}))).heldItemId).toBe('life_orb');
    expect(at(await turn(o(old('symbiosisGems', 6))))).toBe(true);
  });

  it('B_MAGIC_GUARD: solo en la 4.ª lo libraba de la parálisis', async () => {
    const stuck = async (features: FeatureConfig): Promise<number> => {
      let n = 0;
      for (let seed = 1; seed <= 30; seed++) if (said(await turn({ seed, mine: [make('clefable', 50, ['splash'], { abilityId: 'magic_guard', status: { kind: 'paralysis' } })], theirs: [make('blissey', 100, ['splash'])], features }), 'fully_paralyzed')) n++;
      return n;
    };
    expect(await stuck({})).toBeGreaterThan(0);
    expect(await stuck(old('magicGuard', 4))).toBe(0);
  });

  it('B_BATTLE_BOND: hasta la 8.ª se convierte en Greninja Ash', async () => {
    const o = (features: FeatureConfig): Setup => ({ mine: [make('greninja_battle_bond', 60, ['surf'], { abilityId: 'battle_bond' })], theirs: [make('rattata', 5, ['splash']), make('blissey', 100, ['splash'])], features });
    expect((await turn(o({}))).events.filter((e) => e.type === 'battle.stat_changed')).toHaveLength(3);
    const classic = await turn(o(old('battleBond', 8)));
    expect(mine(classic).speciesId).toBe('greninja_ash');
    expect(said(classic, 'STRINGID_ATTACKERBECAMEASHSPECIES')).toBe(true);
  });

  it('B_DEFIANT_STICKY_WEB y B_MIRROR_ARMOR_STICKY_WEB', async () => {
    const enter = (features: FeatureConfig, abilityId: string, by: string): Promise<Battle> => turn({
      mine: [make('snorlax', 50, ['splash']), make('bisharp', 50, ['splash'], { abilityId })], theirs: [make('blissey', 100, ['splash'])], features,
      tune: (d) => { d.conditions.player = { ...d.conditions.player, stickyWeb: true }; d.setField('stickyWebBy:player', by); },
    }, { kind: 'switch', actor: ref('player'), partyIndex: 1 });
    // Puesta por su propio lado (tras Cambio de Campo): en la 8.ª, Tenacidad no salta.
    expect(popups(await enter({}, 'defiant', 'player:0'))).toContain('Defiant');
    expect(popups(await enter(old('defiantStickyWeb', 8), 'defiant', 'player:0'))).not.toContain('Defiant');
    expect(popups(await enter(old('defiantStickyWeb', 8), 'defiant', 'opponent:0'))).toContain('Defiant');
    const speeds = (b: Battle): number => b.state.sides.opponent.active[0]!.stages.speed;
    expect(speeds(await enter({}, 'mirror_armor', 'opponent:0'))).toBe(0);
    expect(speeds(await enter(old('mirrorArmorStickyWeb', 8), 'mirror_armor', 'opponent:0'))).toBe(-1);
    expect(speeds(await enter(old('mirrorArmorStickyWeb', 8), 'mirror_armor', 'opponent:1'))).toBe(0);
  });

  it('la Red Viscosa recuerda quién la puso, también tras Cambio de Campo', async () => {
    let b = await begin({ mine: [make('ninjask', 80, ['sticky_web', 'court_change'])], theirs: [make('blissey', 100, ['splash'])] });
    b = act(b, attack());
    expect(b.state.field?.['stickyWebBy:opponent']).toBe('player:0');
    b = act(b, attack(1));
    expect(b.state.field?.['stickyWebBy:player']).toBe('player:0');
    expect(b.state.field?.['stickyWebBy:opponent']).toBeUndefined();
  });

  it('B_FAINTING_KEEPS_FORM: en Champions, la Megaevolución sigue al debilitarse', async () => {
    const down = async (features: FeatureConfig): Promise<string> => String(mine(await turn({ mine: [make('venusaur_mega', 50, ['splash'], { currentHp: 1 }), make('snorlax', 50, ['splash'])], theirs: [make('ninjask', 80, ['tackle'])], features })).speciesId);
    expect(await down({})).toBe('venusaur');
    expect(await down(old('faintingKeepsForm', CHAMPIONS))).toBe('venusaur_mega');
  });
});

describe('clima y campo del mapa', () => {
  it('B_OVERWORLD_WEATHER_OVERRIDE: desde la 9.ª no se puede cambiar', async () => {
    const o = (features: FeatureConfig, move = 'sunny_day', abilityId = 'none'): Setup => ({ mine: [make('ninjask', 50, [move], { abilityId })], theirs: [make('blissey', 100, ['splash'])], features, weather: 'rain' });
    expect((await turn(o({}))).state.weather.weather).toBe('rain');
    expect((await turn(o(old('overworldWeatherOverride', 8)))).state.weather.weather).toBe('sun');
    expect((await begin(o({}, 'splash', 'drought'))).state.weather.weather).toBe('rain');
    expect((await begin(o({}, 'splash', 'desolate_land'))).state.weather.weather).toBe('rain');
    expect((await begin(o(old('overworldWeatherOverride', 8), 'splash', 'drought'))).state.weather.weather).toBe('sun');
  });

  it('B_OVERWORLD_SNOW y B_OVERWORLD_FOG', () => {
    const rules = (rule: BattleRule, generation: number): { features: FeatureConfig } => ({ features: old(rule, generation) });
    expect([battleWeatherFor('snow'), battleWeatherFor('snow', rules('overworldSnow', 8))]).toEqual(['snow', 'hail']);
    expect([battleWeatherFor('fog_horizontal'), battleWeatherFor('fog_diagonal', rules('overworldFog', 4))]).toEqual(['none', 'fog']);
    expect([battleTerrainFor('fog_horizontal'), battleTerrainFor('fog_diagonal', rules('overworldFog', 7))]).toEqual(['misty', null]);
    expect([battleTerrainFor('rain_thunderstorm'), battleTerrainFor('rain')]).toEqual(['electric', null]);
  });

  it('con niebla se falla más', async () => {
    const misses = async (weather: string): Promise<number> => {
      let n = 0;
      for (let seed = 1; seed <= 30; seed++) if ((await turn({ seed, weather, mine: [make('ninjask', 50, ['tackle'])], theirs: [make('blissey', 100, ['splash'])] })).events.some((e) => e.type === 'battle.move_missed')) n++;
      return n;
    };
    expect(await misses('none')).toBe(0);
    expect(await misses('fog')).toBeGreaterThan(3);
  });
});

describe('bolas y derrotas', () => {
  const ball: BattleAction = { kind: 'item', actor: ref('player'), itemId: 'poke_ball' as never, targetPartyIndex: null };

  it('B_SEMI_INVULNERABLE_CATCH: no se le lanza una bola a quien está bajo tierra', async () => {
    const hidden = async (features: FeatureConfig): Promise<boolean> => {
      const b = await turn({ wild: true, mine: [make('blissey', 100, ['splash'])], theirs: [make('sandslash', 50, ['dig'])], features });
      return b.engine.submitActions(b.state, [ball]).ok;
    };
    expect(await hidden({})).toBe(false);
    expect(await hidden(old('semiInvulnerableCatch', 3))).toBe(true);
  });

  it('B_TRY_CATCH_TRAINER_BALL: la bola apartada se pierde (hasta la 3.ª)', async () => {
    const spent = async (features: FeatureConfig): Promise<boolean> => {
      const b = await turn({ mine: [make('blissey', 100, ['splash'])], theirs: [make('sandslash', 50, ['splash'])], features }, ball);
      expect(said(b, 'STRINGID_TRAINERBLOCKEDBALL')).toBe(true);
      return b.events.some((e) => e.type === 'battle.capture_attempted' && e.spent === true);
    };
    expect(await spent({})).toBe(false);
    expect(await spent(old('tryCatchTrainerBall', 3))).toBe(true);
  });

  it('B_MULTI_BATTLE_WHITEOUT: con compañero, hasta la 3.ª se pierde al caer los del jugador', async () => {
    const lost = async (features: FeatureConfig): Promise<string | undefined> => {
      const moves = await dataWith(features).getAllMoves();
      const engine = new TurnBasedBattleEngine({ species, moves, items, typeChart, features } as never, new DefaultDamageCalculator(), new SeededRandom(1));
      const { state } = engine.start({ kind: 'trainer', format: 'double', playerParty: [make('caterpie', 2, ['splash']), make('blissey', 100, ['splash'])], opponentParty: [make('ninjask', 90, ['surf']), make('jolteon', 90, ['surf'])], opponentTrainer: trainer, playerPartner: trainer, playerOwners: [0, 1], initialWeather: { weather: 'none', turnsLeft: null } });
      const r = engine.submitActions(state, [attack()]);
      return r.ok ? r.value.state.outcome?.kind : 'error';
    };
    expect(await lost({})).toBeUndefined();
    expect(await lost(old('multiBattleWhiteout', 3))).toBe('lose');
  });

  it('B_MOVE_REARRANGEMENT_IN_BATTLE: SELECT cambia dos de sitio (hasta la 3.ª)', async () => {
    const swap = async (features: FeatureConfig, a = 0, b = 1): Promise<string[] | null> => {
      const s = await begin({ mine: [make('snorlax', 50, ['tackle', 'splash'])], theirs: [make('blissey', 100, ['splash'])], features });
      const r = s.engine.swapMoves(s.state, 0, a, b);
      return r.ok ? r.value.state.sides.player.party[0]!.moves.map((m) => String(m.moveId)) : null;
    };
    expect(await swap(old('moveRearrangementInBattle', 3))).toEqual(['splash', 'tackle']);
    expect(await swap(old('moveRearrangementInBattle', 3), 0, 3)).toBeNull();
    expect(await swap({})).toBeNull();
  });
});
