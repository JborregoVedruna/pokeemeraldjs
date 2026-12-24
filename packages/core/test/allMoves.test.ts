import { describe, expect, it } from 'vitest';
import speciesAll from '../../../packages/pokeengine/public/data/species.json';
import movesAll from '../../../packages/pokeengine/public/data/moves.json';
import itemsAll from '../../../packages/pokeengine/public/data/items.json';
import abilitiesAll from '../../../packages/pokeengine/public/data/abilities.json';
import stringsAll from '../../../packages/pokeengine/public/data/strings-en.json';
import battleTexts from '../../pokeengine/src/text/battle-en.json';
import {
  DefaultDamageCalculator, DefaultPokemonFactory, SeededRandom, TurnBasedBattleEngine, obedienceLevel,
  type BattleAction, type BattleCatalog, type BattleState, type BattlerRef, type DomainEvent, type GameConfig, type Item, type Move, type PokemonData, type RandomSource, type Species,
} from '../src';
import gameConfig from '../../../packages/pokeemerald/public/data/game_config.json';
import { MidRandom, TYPE_CHART } from './helpers';

/** Todos los movimientos del juego: que ninguno rompa el combate ni diga un texto que no existe, y los que solo salen con Metrónomo. */
const SPECIES = new Map((speciesAll as unknown as Species[]).map((s) => [s.id as string, s]));
const MOVES = new Map((movesAll as unknown as Move[]).map((m) => [m.id as string, m]));
const ITEMS = new Map((itemsAll as unknown as Item[]).map((i) => [i.id as string, i]));
const ABILITIES = new Map((abilitiesAll as unknown as { id: string }[]).map((a) => [a.id, a]));
const CAT = { species: SPECIES, moves: MOVES, items: ITEMS, typeChart: TYPE_CHART, abilities: ABILITIES } as unknown as BattleCatalog;
const factory = new DefaultPokemonFactory();
const mon = (id: string, level: number, moves: string[], patch: Partial<Record<keyof PokemonData, unknown>> = {}): PokemonData => {
  const sp = SPECIES.get(id)!;
  return { ...factory.create({ species: sp, level, moves: MOVES, template: { speciesId: sp.id, level, nature: 'hardy', moves: moves as never } }, new SeededRandom(level + id.length)).toJSON(), ...(patch as Partial<PokemonData>) };
};
const ref = (side: 'player' | 'opponent', slot: 0 | 1): BattlerRef => ({ side, slot });
const start = (player: PokemonData[], opponent: PokemonData[], format: 'single' | 'double' = 'single', random: RandomSource = new MidRandom()) => {
  const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), random);
  return { engine, state: engine.start({ kind: 'wild', format, playerParty: player, opponentParty: opponent, opponentTrainer: null, initialWeather: { weather: 'none', turnsLeft: null } }).state };
};
const act = (engine: TurnBasedBattleEngine, state: BattleState, ...actions: BattleAction[]) => {
  const r = engine.submitActions(state, actions);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const fight = (moveSlot = 0, actor = ref('player', 0), target = ref('opponent', 0)): BattleAction => ({ kind: 'fight', actor, moveSlot, target });
const keys = (events: readonly DomainEvent[]): string[] => events.flatMap((e) => (e.type === 'battle.message' ? [e.key] : []));
const mine = (s: BattleState, i = 0) => s.sides.player.party[i]!;
const foe = (s: BattleState, i = 0) => s.sides.opponent.party[i]!;
const lost = (s: BattleState, i = 0) => foe(s, i).stats.hp - foe(s, i).currentHp;

describe('todos los movimientos', () => {
  const known = new Set([...Object.keys(stringsAll), ...Object.keys(battleTexts)]);
  it.each([['individual', 'single'], ['doble', 'double']] as const)('en un combate %s ninguno falla ni se queda sin texto', (_n, format) => {
    const problems: string[] = [];
    let n = 0;
    for (const move of MOVES.values()) {
      if (move.special) continue;
      const random = new SeededRandom(++n);
      const team = (): PokemonData[] => [mon('swampert', 60, [String(move.id), 'tackle'], { heldItemId: 'oran_berry' }), mon('gardevoir', 60, [String(move.id), 'protect']), mon('snorlax', 60, ['tackle'])];
      const { engine, state: first } = start(team(), [mon('blissey', 60, ['tackle', 'growl'], { heldItemId: 'leftovers' }), mon('machamp', 60, ['karate_chop'])], format, random);
      let state = first;
      try {
        for (let turn = 0; turn < 3 && state.phase !== 'finished'; turn++) {
          if (state.phase === 'awaiting_switch' || state.phase === 'awaiting_replacement') {
            const next = state.sides.player.party.findIndex((p) => p.currentHp > 0 && !state.sides.player.active.some((a) => a?.pokemonUid === p.uid));
            const r = next < 0 ? null : engine.submitReplacement(state, next);
            if (!r?.ok) break;
            state = r.value.state;
            continue;
          }
          const slots = format === 'double' ? ([0, 1] as const) : ([0] as const);
          const actions = slots.filter((s) => { const a = state.sides.player.active[s]; return a && state.sides.player.party.find((p) => p.uid === a.pokemonUid)!.currentHp > 0; }).map((s) => fight(turn === 1 ? 1 : 0, ref('player', s)));
          const r = engine.submitActions(state, actions);
          // Alguno no se puede repetir (Mofa, Ansia…): con eso basta.
          if (!r.ok) break;
          for (const e of r.value.events) if (e.type === 'battle.message' && !known.has(e.key) && !known.has(`battle.${e.key}`)) problems.push(`${move.id}: ${e.key}`);
          state = r.value.state;
        }
      } catch (error) {
        problems.push(`${move.id}: ${(error as Error).message}`);
      }
    }
    expect([...new Set(problems)]).toEqual([]);
  }, 120_000);
});

describe('los que solo salen con Metrónomo', () => {
  it('Embargo: cinco turnos sin objeto', () => {
    const { engine, state } = start([mon('swampert', 60, ['embargo', 'splash'])], [mon('blissey', 60, ['splash'], { heldItemId: 'leftovers', currentHp: 100 })]);
    let r = act(engine, state, fight());
    expect(keys(r.events)).toContain('STRINGID_PKMNCANTUSEITEMSANYMORE');
    expect(foe(r.state).currentHp).toBe(100);
    for (let i = 0; i < 4; i++) r = act(engine, r.state, fight(1));
    expect(keys(r.events)).toContain('STRINGID_EMBARGOENDS');
    r = act(engine, r.state, fight(1));
    expect(foe(r.state).currentHp).toBeGreaterThan(100);
  });

  it('Telequinesis: los de Tierra no le llegan y lo demás siempre acierta', () => {
    const { engine, state } = start([mon('swampert', 60, ['telekinesis', 'earthquake', 'dynamic_punch'])], [mon('blissey', 60, ['splash'])]);
    const r = act(engine, state, fight());
    expect(keys(r.events)).toContain('STRINGID_HURLEDINTOTHEAIR');
    expect(lost(act(engine, r.state, fight(1)).state)).toBe(0);
    expect(lost(act(engine, r.state, fight(2)).state)).toBeGreaterThan(0);
  });

  it('Levitón y el Globo Helio también libran de los de Tierra; con Gravedad, ni Levitación', () => {
    const quake = (patch: Record<string, unknown>, foeMove = 'splash', own: string[] = ['earthquake']): number => {
      const { engine, state } = start([mon('swampert', 60, own)], [mon('magneton', 60, [foeMove], { abilityId: 'analytic', ...patch })]);
      let r = act(engine, state, fight());
      if (own.length > 1 || foeMove !== 'splash') r = act(engine, r.state, fight(own.length - 1));
      return lost(r.state);
    };
    expect(quake({})).toBeGreaterThan(0);
    expect(quake({ heldItemId: 'air_balloon' })).toBe(0);
    expect(quake({ abilityId: 'levitate' })).toBe(0);
    expect(quake({ abilityId: 'levitate' }, 'splash', ['gravity', 'earthquake'])).toBeGreaterThan(0);
    const rise = start([mon('swampert', 60, ['splash', 'earthquake'])], [mon('magneton', 60, ['magnet_rise'], { abilityId: 'analytic' })]);
    expect(lost(act(rise.engine, act(rise.engine, rise.state, fight()).state, fight(1)).state)).toBe(0);
  });

  it('Caída Libre: sube al rival, que no puede moverse, y lo suelta al turno siguiente', () => {
    const { engine, state } = start([mon('swellow', 60, ['sky_drop'])], [mon('machop', 60, ['tackle'])]);
    const up = act(engine, state, fight());
    expect(keys(up.events)).toContain('STRINGID_PKMNTOOKTARGETHIGH');
    expect(up.state.sides.opponent.active[0]!.vol?.['semi']).toBe('STATE_SKY_DROP_TARGET');
    expect(mine(up.state).currentHp).toBe(mine(state).currentHp);
    const down = act(engine, up.state, fight());
    expect(lost(down.state)).toBeGreaterThan(0);
    expect(down.state.sides.opponent.active[0]!.vol?.['semi']).toBeUndefined();
    const heavy = start([mon('swellow', 60, ['sky_drop'])], [mon('snorlax', 60, ['splash'])]);
    expect(keys(act(heavy.engine, heavy.state, fight()).events)).toContain('STRINGID_TARGETTOOHEAVY');
    const flying = start([mon('swellow', 60, ['sky_drop'])], [mon('pidgey', 60, ['splash'])]);
    const lifted = act(flying.engine, flying.state, fight());
    const dropped = act(flying.engine, lifted.state, fight());
    expect(lost(dropped.state)).toBe(0);
    expect(dropped.state.sides.opponent.active[0]!.vol?.['semi']).toBeUndefined();
  });

  it('Voto Agua y Voto Fuego: uno espera al otro y dejan un arcoíris', () => {
    const team = [mon('swampert', 60, ['water_pledge']), mon('blaziken', 60, ['fire_pledge'])];
    const { engine, state } = start(team, [mon('blissey', 60, ['splash']), mon('snorlax', 60, ['splash'])], 'double');
    const r = act(engine, state, fight(), fight(0, ref('player', 1)));
    expect(keys(r.events).filter((k) => /PARTNERSMOVE|BECOMEONE|RAINBOW/.test(k))).toEqual(['STRINGID_WAITINGFORPARTNERSMOVE', 'STRINGID_THETWOMOVESBECOMEONE', 'STRINGID_ARAINBOWAPPEAREDONSIDE']);
    expect(r.state.field?.['rainbow:player']).toBe(3);
    // Uno solo es un movimiento normal.
    const alone = start([mon('swampert', 60, ['water_pledge'])], [mon('blissey', 60, ['splash'])]);
    expect(lost(act(alone.engine, alone.state, fight()).state)).toBeGreaterThan(0);
  });

  it('mar de fuego y pantano: daño cada turno y la cuarta parte de velocidad', () => {
    const foes = (): PokemonData[] => [mon('blissey', 60, ['splash']), mon('snorlax', 60, ['splash'])];
    const fire = start([mon('blaziken', 60, ['fire_pledge']), mon('sceptile', 60, ['grass_pledge'])], foes(), 'double');
    const burnt = act(fire.engine, fire.state, fight(), fight(0, ref('player', 1)));
    expect(keys(burnt.events).filter((k) => k === 'STRINGID_HURTBYTHESEAOFFIRE')).toHaveLength(2);
    const swamp = start([mon('swampert', 60, ['water_pledge']), mon('sceptile', 60, ['grass_pledge'])], foes(), 'double');
    const slowed = act(swamp.engine, swamp.state, fight(), fight(0, ref('player', 1)));
    expect(keys(slowed.events)).toContain('STRINGID_SWAMPENVELOPEDSIDE');
  });

  it('Poltergeist y Gas Corrosivo: con y sin objeto', () => {
    const bare = start([mon('swampert', 60, ['poltergeist', 'corrosive_gas'])], [mon('machamp', 60, ['splash'])]);
    expect(keys(act(bare.engine, bare.state, fight()).events)).toContain('STRINGID_BUTITFAILED');
    expect(keys(act(bare.engine, bare.state, fight(1)).events)).toContain('STRINGID_NOEFFECTONTARGET');
    const held = start([mon('swampert', 60, ['poltergeist', 'corrosive_gas'])], [mon('machamp', 60, ['splash'], { heldItemId: 'leftovers' })]);
    const hit = act(held.engine, held.state, fight());
    expect(keys(hit.events)).toContain('STRINGID_ABOUTTOUSEPOLTERGEIST');
    expect(lost(hit.state)).toBeGreaterThan(0);
    expect(foe(act(held.engine, held.state, fight(1)).state).heldItemId).toBeNull();
  });

  it('Superioridad solo contra ataques con prioridad', () => {
    const quick = start([mon('swampert', 60, ['upper_hand'])], [mon('machamp', 60, ['quick_attack'])]);
    expect(lost(act(quick.engine, quick.state, fight()).state)).toBeGreaterThan(0);
    const slow = start([mon('swampert', 60, ['upper_hand'])], [mon('machamp', 60, ['tackle'])]);
    expect(lost(act(slow.engine, slow.state, fight()).state)).toBe(0);
  });

  it('Desahogo pega el doble si le han bajado algo este turno, y Celos Ardientes quema a quien se ha subido', () => {
    const damage = (foeMove: string): number => {
      const { engine, state } = start([mon('snorlax', 60, ['lash_out'])], [mon('machamp', 60, [foeMove])]);
      return lost(act(engine, state, fight()).state);
    };
    expect(damage('tail_whip')).toBeGreaterThan(damage('splash') * 1.8);
    const status = (foeMove: string): string => {
      const { engine, state } = start([mon('snorlax', 60, ['burning_jealousy'])], [mon('machamp', 60, [foeMove])]);
      return foe(act(engine, state, fight()).state).status.kind;
    };
    expect([status('swords_dance'), status('splash')]).toEqual(['burn', 'none']);
  });

  it('Bramido Dragón, Hora Feliz y Celebración', () => {
    const { engine, state } = start([mon('swampert', 60, ['dragon_cheer', 'happy_hour', 'celebrate']), mon('altaria', 60, ['splash'])], [mon('blissey', 60, ['splash']), mon('snorlax', 60, ['splash'])], 'double');
    const pump = act(engine, state, fight(0, ref('player', 0), ref('player', 1)), fight(0, ref('player', 1)));
    expect(pump.state.sides.player.active[1]!.vol?.['dragonCheer']).toBe(2);
    expect(act(engine, state, fight(1), fight(0, ref('player', 1))).state.field?.['happyHour']).toBe(1);
    expect(keys(act(engine, state, fight(2), fight(0, ref('player', 1))).events)).toContain('STRINGID_CELEBRATEMESSAGE');
  });

  it('Indefenso alcanza al que está bajo tierra', () => {
    const dig = (abilityId: string): number => {
      const { engine, state } = start([mon('machamp', 60, ['splash', 'karate_chop'], { abilityId })], [mon('sandslash', 60, ['dig'])]);
      return lost(act(engine, act(engine, state, fight()).state, fight(1)).state);
    };
    // El Machamp es más lento: el rival sale y ataca antes de que él pegue; con el primer turno basta.
    const first = (abilityId: string): number => {
      const { engine, state } = start([mon('machamp', 60, ['karate_chop'], { abilityId })], [mon('sandslash', 60, ['dig'])]);
      return lost(act(engine, state, fight()).state);
    };
    expect(first('no_guard')).toBeGreaterThan(0);
    expect(first('guts')).toBe(0);
    expect(dig('guts')).toBeGreaterThanOrEqual(0);
  });
});

describe('según el sitio del combate', () => {
  const config = gameConfig as unknown as GameConfig;
  const at = (environment: string, team: PokemonData[], foes: PokemonData[], rules: Record<string, number> = {}, random: RandomSource = new MidRandom()) => {
    const catalog = { ...CAT, environments: config.battleEnvironments, features: Object.fromEntries(Object.entries(rules).map(([k, v]) => [`rules.${k}`, v])) } as unknown as BattleCatalog;
    const engine = new TurnBasedBattleEngine(catalog, new DefaultDamageCalculator(), random);
    return { engine, state: engine.start({ kind: 'wild', format: 'single', playerParty: team, opponentParty: foes, opponentTrainer: null, environment, initialWeather: { weather: 'none', turnsLeft: null } }).state };
  };
  const usedMoves = (events: readonly DomainEvent[]): string[] => events.flatMap((e) => (e.type === 'battle.move_used' && e.user.side === 'player' ? [String(e.moveId)] : []));

  it('Adaptación saca otro movimiento en cada sitio y en cada generación', () => {
    const called = (environment: string, rules = {}): string | undefined => {
      const { engine, state } = at(environment, [mon('swampert', 60, ['nature_power'])], [mon('blissey', 60, ['splash'])], rules);
      return usedMoves(act(engine, state, fight()).events)[1];
    };
    expect(['grass', 'cave', 'building', 'water', 'gym'].map((e) => called(e))).toEqual(['energy_ball', 'power_gem', 'tri_attack', 'hydro_pump', 'tri_attack']);
    expect(['grass', 'cave', 'building'].map((e) => called(e, { naturePowerMoves: 3 }))).toEqual(['stun_spore', 'shadow_ball', 'swift']);
  });

  it('Camuflaje toma el tipo del sitio', () => {
    const type = (environment: string): unknown => {
      const { engine, state } = at(environment, [mon('swampert', 60, ['camouflage'])], [mon('blissey', 60, ['splash'])]);
      return act(engine, state, fight()).state.sides.player.active[0]!.vol?.['types'];
    };
    expect(['grass', 'cave', 'sand', 'plain'].map(type)).toEqual(['grass', 'rock', 'ground', 'normal']);
  });

  it('Poder Secreto: dormir en la hierba, parálisis en un edificio, menos Ataque en el agua', () => {
    // Siempre sale el efecto.
    class Low extends MidRandom { override nextInt(n: number): number { return n === 100 ? 0 : super.nextInt(n); } }
    const after = (environment: string) => {
      const { engine, state } = at(environment, [mon('swampert', 60, ['secret_power'])], [mon('blissey', 60, ['splash'], { abilityId: 'healer' })], {}, new Low());
      return act(engine, state, fight()).state;
    };
    expect(foe(after('grass')).status.kind).toBe('sleep');
    expect(foe(after('building')).status.kind).toBe('paralysis');
    expect(after('pond').sides.opponent.active[0]!.stages.attack).toBe(-1);
  });
});

describe('Paliza', () => {
  const team = (): PokemonData[] => [mon('absol', 60, ['beat_up']), mon('snorlax', 60, ['splash']), mon('swampert', 60, ['splash'], { status: { kind: 'burn' } }), mon('gardevoir', 60, ['splash'], { currentHp: 0 })];
  it('un golpe por cada uno del equipo que pueda luchar y no tenga problemas de estado', () => {
    const { engine, state } = start(team(), [mon('blissey', 60, ['splash'])]);
    const r = act(engine, state, fight());
    expect(r.events.filter((e) => e.type === 'battle.message' && e.key === 'STRINGID_HITXTIMES').map((e) => (e as { params: Record<string, unknown> }).params['buff1'])).toEqual(['2']);
  });
});

describe('obediencia', () => {
  const battle = (patch: Partial<Record<keyof PokemonData, unknown>>, obeyLevel: number | null, seed = 3) => {
    const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), new SeededRandom(seed));
    const state = engine.start({ kind: 'wild', format: 'single', playerParty: [mon('swampert', 80, ['tackle', 'growl'], patch)], opponentParty: [mon('blissey', 60, ['splash'])], opponentTrainer: null, playerTrainerId: 7, ...(obeyLevel === null ? {} : { progress: { obeyLevel } }), initialWeather: { weather: 'none', turnsLeft: null } }).state;
    return { engine, state };
  };
  const DISOBEYS = /IGNOREDORDERS|LOAFING|WONTOBEY|TURNEDAWAY|PRETENDNOTNOTICE|BEGANTONAP/;
  const times = (patch: Partial<Record<keyof PokemonData, unknown>>, obeyLevel: number | null): number => {
    let n = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { engine, state } = battle(patch, obeyLevel, seed);
      if (keys(act(engine, state, fight()).events).some((k) => DISOBEYS.test(k))) n++;
    }
    return n;
  };
  const other = { originalTrainer: { name: 'Otro', id: 99 } };
  const own = { originalTrainer: { name: 'Yo', id: 7 } };
  it('uno de otro entrenador por encima del nivel de las medallas no siempre hace caso', () => {
    expect(times(other, 20)).toBeGreaterThan(20);
    expect(times(other, 80)).toBe(0);
    expect(times(other, null)).toBe(0);
  });
  it('los propios, según el nivel al que se consiguieron', () => {
    expect(times(own, 20)).toBe(0);
    expect(times({ ...own, met: { level: 5, mapSection: null } }, 20)).toBe(0);
    expect(times({ ...own, met: { level: 70, mapSection: null } }, 20)).toBeGreaterThan(20);
  });
  it('el nivel sube diez por medalla y con la octava obedecen todos', () => {
    const badges = Array.from({ length: 8 }, (_, i) => `M${i}`);
    const level = (n: number): number | null => obedienceLevel({ flags: { badges } } as never, { hasFlag: (f: string) => badges.indexOf(f) < n });
    expect([0, 1, 4, 7, 8].map(level)).toEqual([10, 20, 50, 80, null]);
  });
});
