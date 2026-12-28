import { describe, expect, it } from 'vitest';
import speciesAll from '../../../packages/pokeengine/public/data/species.json';
import movesAll from '../../../packages/pokeengine/public/data/moves.json';
import itemsAll from '../../../packages/pokeengine/public/data/items.json';
import abilitiesAll from '../../../packages/pokeengine/public/data/abilities.json';
import { DefaultDamageCalculator, DefaultPokemonFactory, SeededRandom, TurnBasedBattleEngine, type BattleAction, type BattleCatalog, type BattleState, type Item, type Move, type PokemonData, type Species, type TrainerAiFlag } from '../src';
import { TYPE_CHART } from './helpers';

/** La IA con cada movimiento del juego y en situaciones al azar: siempre decide algo que se puede hacer, y no elige lo que no va a servir. */
const SPECIES = new Map((speciesAll as unknown as Species[]).map((s) => [s.id as string, s]));
const MOVES = new Map((movesAll as unknown as Move[]).map((m) => [m.id as string, m]));
const CAT = { species: SPECIES, moves: MOVES, items: new Map((itemsAll as unknown as Item[]).map((i) => [i.id as string, i])), typeChart: TYPE_CHART, abilities: new Map((abilitiesAll as unknown as { id: string }[]).map((a) => [a.id, a])) } as unknown as BattleCatalog;
const factory = new DefaultPokemonFactory();
const SMART: readonly TrainerAiFlag[] = ['check_bad_move', 'try_to_faint', 'check_viability'];
const POOL = ['swampert', 'gardevoir', 'machamp', 'snorlax', 'gengar', 'skarmory', 'jolteon', 'breloom', 'milotic', 'sableye'];
const ITEMS = [null, 'leftovers', 'oran_berry', 'choice_band', 'light_clay', 'focus_sash', 'damp_rock', 'toxic_orb'];
const STATUS = ['none', 'none', 'burn', 'poison', 'paralysis', 'sleep'] as const;
const STATS = ['attack', 'defense', 'spAttack', 'spDefense', 'speed', 'accuracy', 'evasion'] as const;
const WEATHER = ['none', 'none', 'sun', 'rain', 'sandstorm', 'hail'] as const;
const TERRAIN = [undefined, undefined, 'electric', 'grassy', 'misty', 'psychic'];

/** Un combate a medias inventado con la semilla: el rival tiene `move` y Placaje. */
const situation = (move: string, seed: number, format: 'single' | 'double', flags: readonly TrainerAiFlag[]) => {
  const random = new SeededRandom(seed);
  const any = <T>(list: readonly T[]): T => list[random.nextInt(list.length)]!;
  const mon = (uid: string, moves: string[]): PokemonData => {
    const species = SPECIES.get(any(POOL))!;
    const data = factory.create({ species, level: 50, moves: MOVES, template: { speciesId: species.id, level: 50, nature: 'hardy', moves: moves as never } }, random).toJSON();
    const kind = any(STATUS);
    return { ...data, uid: uid as never, heldItemId: any(ITEMS) as never, currentHp: Math.max(1, Math.floor((data.stats.hp * (1 + random.nextInt(4))) / 4)), status: (kind === 'sleep' ? { kind, turnsLeft: 2 } : { kind }) as never };
  };
  const known = [...MOVES.values()].filter((m) => !m.special).map((m) => String(m.id));
  const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), random);
  const { state } = engine.start({
    kind: 'trainer', format, canEscape: false, initialWeather: { weather: any(WEATHER) as never, turnsLeft: 4 },
    playerParty: [0, 1, 2].map((i) => mon(`p${i}`, ['tackle', any(known), any(known)])),
    opponentParty: [0, 1, 2].map((i) => mon(`o${i}`, [move, 'tackle'])),
    opponentTrainer: { id: 'T', trainerClass: 'X', name: 'RIVAL', gender: 'male', party: [], items: [], aiFlags: flags, doubleBattle: format === 'double', baseReward: 0, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '' } as never,
  });
  const tuned = JSON.parse(JSON.stringify(state)) as { field: Record<string, unknown>; sides: Record<'player' | 'opponent', { active: ({ stages: Record<string, number>; turnsActive?: number } | null)[]; conditions: Record<string, unknown> }> };
  const terrain = any(TERRAIN);
  if (terrain) Object.assign((tuned.field ??= {}), { terrain, terrainTurns: 3 });
  for (const side of ['player', 'opponent'] as const) {
    for (const a of tuned.sides[side].active) if (a) for (const s of STATS) if (random.nextInt(3) === 0) a.stages[s] = random.nextInt(9) - 4;
    if (random.nextInt(3) === 0) Object.assign(tuned.sides[side].conditions, any([{ reflectTurns: 3 }, { lightScreenTurns: 3 }, { spikes: 1 }, { stealthRock: true }, { tailwindTurns: 2 }]));
  }
  return { engine, state: tuned as unknown as BattleState };
};

describe.each([['individual', 'single'], ['doble', 'double']] as const)('en un combate %s', (_name, format) => {
  it('con cualquier movimiento decide, y al prepararse no cambia nada', () => {
    const problems: string[] = [];
    const chosen = new Set<string>();
    let n = 0;
    for (const move of MOVES.values()) {
      if (move.special) continue;
      for (let k = 0; k < (format === 'double' ? 2 : 6); k++) {
        const { engine, state } = situation(String(move.id), ++n, format, SMART);
        const before = JSON.stringify(state);
        const slots = format === 'double' ? [0, 1] : [0];
        const actions: BattleAction[] = slots.map((slot) => ({ kind: 'fight', actor: { side: 'player', slot }, moveSlot: 0, target: { side: 'opponent', slot: 0 } }));
        try {
          const r = engine.submitActions(state, actions);
          if (!r.ok) throw new Error(r.error.message);
          for (const e of r.value.events) if (e.type === 'battle.move_used' && e.user.side === 'opponent') chosen.add(String(e.moveId));
        } catch (error) {
          problems.push(`${move.id} (${n}): ${(error as Error).message}`);
        }
        if (JSON.stringify(state) !== before) problems.push(`${move.id} (${n}): cambia el estado que recibe`);
      }
    }
    expect(problems).toEqual([]);
    // Los elige de verdad, no se queda siempre con Placaje.
    expect(chosen.size).toBeGreaterThan(format === 'double' ? 450 : 700);
  }, 180_000);
});
