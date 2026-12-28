import { describe, expect, it } from 'vitest';
import {
  DefaultDamageCalculator,
  ItemId,
  SeededRandom,
  TurnBasedBattleEngine,
  battleItemWorks,
  experienceGain,
  type BattleAction,
  type BattleSetup,
  type BattleState,
  type DomainEvent,
  type PokemonData,
  type RandomSource,
} from '../src';
import { CATALOG, MidRandom, makePokemon, species } from './helpers';

const PLAYER = { side: 'player', slot: 0 } as const;
const OPPONENT = { side: 'opponent', slot: 0 } as const;

const engineWith = (random: RandomSource = new MidRandom()) => new TurnBasedBattleEngine(CATALOG, new DefaultDamageCalculator(), random);

const wildSetup = (player: PokemonData[], wild: PokemonData[]): BattleSetup => ({
  kind: 'wild', format: 'single', playerParty: player, opponentParty: wild, opponentTrainer: null,
  initialWeather: { weather: 'none', turnsLeft: null },
});

const fight = (moveSlot = 0): BattleAction => ({ kind: 'fight', actor: PLAYER, moveSlot, target: OPPONENT });

const submit = (engine: TurnBasedBattleEngine, state: BattleState, action: BattleAction) => {
  const r = engine.submitActions(state, [action]);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};

const types = (events: readonly DomainEvent[]) => events.map((e) => e.type);

describe('BattleEngine: inicio', () => {
  it('arranca en espera de acciones con los dos combatientes en el campo', () => {
    const { state, events } = engineWith().start(wildSetup([makePokemon('charmander', 5)], [makePokemon('zigzagoon', 3)]));
    expect(state.phase).toBe('awaiting_actions');
    expect(state.turn).toBe(1);
    expect(types(events)).toEqual(['battle.started', 'battle.message', 'battle.pokemon_sent_out', 'battle.pokemon_sent_out', 'battle.awaiting_action']);
  });

  it('las acciones legales incluyen movimientos con PP, cambios y huir', () => {
    const engine = engineWith();
    const { state } = engine.start(wildSetup([makePokemon('charmander', 5), makePokemon('squirtle', 5)], [makePokemon('zigzagoon', 3)]));
    const legal = engine.legalActions(state, PLAYER);
    expect(legal.filter((a) => a.kind === 'fight').length).toBe(state.sides.player.party[0]!.moves.length);
    expect(legal.some((a) => a.kind === 'switch' && a.partyIndex === 1)).toBe(true);
    expect(legal.some((a) => a.kind === 'run')).toBe(true);
  });
});

describe('BattleEngine: turno', () => {
  it('el más rápido actúa primero y el daño baja los PS', () => {
    const engine = engineWith();
    const pikachu = makePokemon('pikachu', 20, ['tackle']);
    const snorlax = makePokemon('snorlax', 20, ['tackle']);
    const { state } = engine.start(wildSetup([pikachu], [snorlax]));
    const t = submit(engine, state, fight());
    const used = t.events.filter((e): e is Extract<DomainEvent, { type: 'battle.move_used' }> => e.type === 'battle.move_used');
    expect(used[0]?.user.side).toBe('player');
    expect(used[1]?.user.side).toBe('opponent');
    expect(t.state.sides.opponent.party[0]!.currentHp).toBeLessThan(snorlax.currentHp);
    expect(t.state.sides.player.party[0]!.moves[0]!.pp).toBe(pikachu.moves[0]!.pp - 1);
    expect(t.state.turn).toBe(2);
    expect(t.events.at(-1)?.type).toBe('battle.awaiting_action');
  });

  it('la prioridad gana a la Velocidad', () => {
    const engine = engineWith();
    const slow = makePokemon('snorlax', 20, ['quick_attack']);
    const fast = makePokemon('pikachu', 20, ['tackle']);
    const { state } = engine.start(wildSetup([slow], [fast]));
    const t = submit(engine, state, fight());
    const first = t.events.find((e) => e.type === 'battle.move_used') as Extract<DomainEvent, { type: 'battle.move_used' }>;
    expect(first.user.side).toBe('player');
  });

  it('Onda Trueno paraliza, pero no afecta a los de tipo Tierra', () => {
    const engine = engineWith();
    const { state } = engine.start(wildSetup([makePokemon('pikachu', 20, ['thunder_wave'])], [makePokemon('squirtle', 20, ['growl'])]));
    const t = submit(engine, state, fight());
    expect(t.state.sides.opponent.party[0]!.status.kind).toBe('paralysis');
    expect(t.events.some((e) => e.type === 'battle.status_applied')).toBe(true);

    const { state: s2 } = engine.start(wildSetup([makePokemon('pikachu', 20, ['thunder_wave'])], [makePokemon('geodude', 20, ['growl'])]));
    const t2 = submit(engine, s2, fight());
    expect(t2.state.sides.opponent.party[0]!.status.kind).toBe('none');
  });

  it('Danza Espada sube dos etapas el Ataque del usuario y Gruñido baja el del rival', () => {
    const engine = engineWith();
    const { state } = engine.start(wildSetup([makePokemon('charmander', 20, ['swords_dance'])], [makePokemon('zigzagoon', 20, ['growl'])]));
    const t = submit(engine, state, fight());
    expect(t.state.sides.player.active[0]!.stages.attack).toBe(2 - 1);
    expect(t.state.sides.opponent.active[0]!.stages.attack).toBe(0);
  });

  it('Movimiento Sísmico hace tanto daño como el nivel', () => {
    const engine = engineWith();
    const target = makePokemon('snorlax', 30, ['growl']);
    const { state } = engine.start(wildSetup([makePokemon('zigzagoon', 17, ['seismic_toss'])], [target]));
    const t = submit(engine, state, fight());
    expect(target.currentHp - t.state.sides.opponent.party[0]!.currentHp).toBe(17);
  });

  it('Forcejeo cuando no quedan PP, con retroceso', () => {
    const engine = engineWith();
    const tired = makePokemon('zigzagoon', 20, ['tackle'], {});
    const noPp = { ...tired, moves: tired.moves.map((m) => ({ ...m, pp: 0 })) };
    const { state } = engine.start(wildSetup([noPp], [makePokemon('snorlax', 20, ['growl'])]));
    const legal = engine.legalActions(state, PLAYER).filter((a) => a.kind === 'fight');
    expect(legal).toEqual([{ kind: 'fight', actor: PLAYER, moveSlot: -1, target: OPPONENT }]);
    const t = submit(engine, state, legal[0]!);
    expect(t.state.sides.player.party[0]!.currentHp).toBeLessThan(noPp.currentHp);
  });

  it('rechaza acciones ilegales', () => {
    const engine = engineWith();
    const { state } = engine.start(wildSetup([makePokemon('charmander', 5)], [makePokemon('zigzagoon', 3)]));
    expect(engine.submitActions(state, [fight(7)]).ok).toBe(false);
    expect(engine.submitActions(state, [{ kind: 'switch', actor: PLAYER, partyIndex: 0 }]).ok).toBe(false);
  });
});

describe('BattleEngine: fin del combate', () => {
  it('al debilitar al salvaje se gana experiencia y termina con victoria', () => {
    const engine = engineWith();
    const hero = makePokemon('charmander', 10, ['ember']);
    const wild = makePokemon('zigzagoon', 4, ['growl'], { currentHp: 1 });
    const { state } = engine.start(wildSetup([hero], [wild]));
    const t = submit(engine, state, fight());
    expect(t.state.phase).toBe('finished');
    expect(t.state.outcome).toEqual({ kind: 'win' });
    const exp = t.events.find((e) => e.type === 'battle.exp_gained') as Extract<DomainEvent, { type: 'battle.exp_gained' }>;
    expect(exp.amount).toBe(experienceGain({ baseExpYield: species('zigzagoon').baseExpYield, defeatedLevel: 4, receiverLevel: 10 }));
    expect(t.state.sides.player.party[0]!.evs.speed).toBe(species('zigzagoon').evYield.speed);
    expect(types(t.events)).toContain('battle.pokemon_fainted');
    expect(t.events.at(-1)?.type).toBe('battle.ended');
  });

  it('subir de nivel recalcula stats y aprende movimientos', () => {
    const engine = engineWith();
    const hero = makePokemon('charmander', 5, ['scratch']);
    const boss = makePokemon('snorlax', 40, ['growl'], { currentHp: 1 });
    const { state } = engine.start(wildSetup([hero], [boss]));
    const t = submit(engine, state, fight());
    const after = t.state.sides.player.party[0]!;
    expect(after.level).toBeGreaterThan(5);
    expect(after.stats.attack).toBeGreaterThan(hero.stats.attack);
    expect(types(t.events)).toContain('battle.level_up');
    expect(after.moves.length).toBeGreaterThan(1);
  });

  it('si cae tu Pokémon y te quedan más, hay que elegir sustituto', () => {
    const engine = engineWith();
    const weak = makePokemon('magikarp', 5, ['splash'], { currentHp: 1 });
    const backup = makePokemon('squirtle', 10, ['tackle']);
    const { state } = engine.start(wildSetup([weak, backup], [makePokemon('snorlax', 30, ['tackle'])]));
    const t = submit(engine, state, fight());
    expect(t.state.phase).toBe('awaiting_replacement');
    expect(engine.submitReplacement(t.state, 0).ok).toBe(false);
    const replaced = engine.submitReplacement(t.state, 1);
    expect(replaced.ok).toBe(true);
    if (replaced.ok) {
      expect(replaced.value.state.phase).toBe('awaiting_actions');
      expect(replaced.value.state.sides.player.active[0]!.pokemonUid).toBe(backup.uid);
    }
  });

  it('pierdes si no te quedan Pokémon', () => {
    const engine = engineWith();
    const { state } = engine.start(wildSetup([makePokemon('magikarp', 5, ['splash'], { currentHp: 1 })], [makePokemon('snorlax', 30, ['tackle'])]));
    const t = submit(engine, state, fight());
    expect(t.state.outcome).toEqual({ kind: 'lose' });
  });

  it('huir siempre funciona si eres más rápido', () => {
    const engine = engineWith();
    const { state } = engine.start(wildSetup([makePokemon('pikachu', 20)], [makePokemon('snorlax', 5)]));
    const t = submit(engine, state, { kind: 'run', actor: PLAYER });
    expect(t.state.outcome).toEqual({ kind: 'fled' });
  });

  it('capturar con una Poké Ball a un salvaje débil de nivel bajo', () => {
    const engine = engineWith();
    const wild = makePokemon('zigzagoon', 2, ['growl'], { currentHp: 1 });
    const { state } = engine.start(wildSetup([makePokemon('charmander', 5)], [wild]));
    const t = submit(engine, state, { kind: 'item', actor: PLAYER, itemId: ItemId('poke_ball'), targetPartyIndex: null });
    expect(t.state.outcome).toEqual({ kind: 'caught', pokemonUid: wild.uid });
    expect(t.state.sides.opponent.party[0]!.caughtBall).toBe('poke_ball');
    expect(types(t.events)).toContain('battle.capture_attempted');
  });

  it('qué objetos servirían de algo: según a quién, y el Muñeco Poké solo con salvajes', () => {
    const { state } = engineWith().start(wildSetup([makePokemon('charmander', 20, ['scratch'], { currentHp: 5 }), makePokemon('pikachu', 20)], [makePokemon('magikarp', 5, ['splash'])]));
    const works = (effect: object, targetPartyIndex: number | null, more: object = {}, s = state): boolean => battleItemWorks(s, { effect } as never, { slot: 0, targetPartyIndex, ...more }, CATALOG);
    const potion = { kind: 'heal_hp', amount: 20 };
    expect([null, 0, 1, 5].map((i) => works(potion, i))).toEqual([true, true, false, false]);
    expect(works({ kind: 'revive' }, 0)).toBe(false);
    expect(works({ kind: 'battle_escape' }, null)).toBe(true);
    expect(works({ kind: 'battle_escape' }, null, {}, { ...state, kind: 'trainer' })).toBe(false);
    const { player } = state.sides;
    const confused = { ...state, sides: { ...state.sides, player: { ...player, active: player.active.map((b) => b && { ...b, vol: { ...b.vol, confusion: 3 } }) } } } as typeof state;
    // La confusión, solo la del que está en el campo.
    expect([0, 1].map((i) => works({ kind: 'cure_volatile', what: 'confusion' }, i, {}, confused))).toEqual([true, false]);
  });

  it('una Poción sobre un Pokémon con los PS al máximo no se permite (no se gasta)', () => {
    const engine = engineWith();
    const { state } = engine.start(wildSetup([makePokemon('charmander', 20, ['scratch'])], [makePokemon('magikarp', 5, ['splash'])]));
    const r = engine.submitActions(state, [{ kind: 'item', actor: PLAYER, itemId: ItemId('potion'), targetPartyIndex: 0 }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('battle.item_no_effect');
  });

  it('una Poción cura al Pokémon activo', () => {
    const engine = engineWith();
    const hurt = makePokemon('charmander', 20, ['scratch']);
    const damaged = { ...hurt, currentHp: 10 };
    const { state } = engine.start(wildSetup([damaged], [makePokemon('magikarp', 5, ['splash'])]));
    const t = submit(engine, state, { kind: 'item', actor: PLAYER, itemId: ItemId('potion'), targetPartyIndex: 0 });
    expect(t.state.sides.player.party[0]!.currentHp).toBe(30);
  });
});

describe('BattleEngine: determinismo', () => {
  it('misma semilla, mismo combate', () => {
    const run = () => {
      const engine = engineWith(new SeededRandom(42));
      let { state } = engine.start(wildSetup([makePokemon('charmander', 12)], [makePokemon('zigzagoon', 12)]));
      const all: DomainEvent[] = [];
      for (let i = 0; i < 20 && state.phase === 'awaiting_actions'; i++) {
        const t = submit(engine, state, fight());
        all.push(...t.events);
        state = t.state;
      }
      return JSON.stringify(all);
    };
    expect(run()).toBe(run());
  });
});
