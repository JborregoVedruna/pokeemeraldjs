import speciesAll from '../../../packages/pokeengine/public/data/species.json';
import movesAll from '../../../packages/pokeengine/public/data/moves.json';
import itemsAll from '../../../packages/pokeengine/public/data/items.json';
import abilitiesAll from '../../../packages/pokeengine/public/data/abilities.json';
import {
  DefaultDamageCalculator, DefaultPokemonFactory, SeededRandom, TurnBasedBattleEngine,
  type BattleAction, type BattleCatalog, type BattleSetup, type BattleState, type DomainEvent, type GimmickKind, type Item, type Move, type PokemonData, type RandomSource, type Species,
} from '../src';
import { MidRandom, TYPE_CHART } from './helpers';

export const SPECIES = new Map((speciesAll as unknown as Species[]).map((s) => [s.id as string, s]));
export const MOVES = new Map((movesAll as unknown as Move[]).map((m) => [m.id as string, m]));
export const ITEMS = new Map((itemsAll as unknown as Item[]).map((i) => [i.id as string, i]));
export const CAT = { species: SPECIES, moves: MOVES, items: ITEMS, typeChart: TYPE_CHART, abilities: new Map((abilitiesAll as unknown as { id: string }[]).map((a) => [a.id, a])) } as unknown as BattleCatalog;
const factory = new DefaultPokemonFactory();
/** Cómo está un Pokémon al empezar. */
export interface Look { readonly held?: string; readonly ability?: string; readonly hp?: number; readonly status?: string; readonly level?: number }
/** Un Pokémon con esos movimientos y, si hace falta, con objeto, habilidad, parte de los PS o un estado. */
export const mon = (id: string, moves: string[], { held, ability = 'none', hp = 1, status, level = 60 }: Look = {}): PokemonData => {
  const sp = SPECIES.get(id)!;
  const made = factory.create({ species: sp, level, moves: MOVES, template: { speciesId: sp.id, level, nature: 'hardy', moves: moves as never } }, new SeededRandom(60 + id.length)).toJSON();
  return { ...made, abilityId: ability, heldItemId: held ?? null, currentHp: Math.max(1, Math.floor(made.stats.hp * hp)), ...(status ? { status: status === 'sleep' ? { kind: 'sleep', turnsLeft: 3 } : { kind: status } } : {}) } as PokemonData;
};
/** Juega unos turnos: cada uno, los movimientos del jugador (uno por puesto) o las acciones que se digan (`act`). */
export const play = (player: PokemonData[], opponent: PokemonData[], { turns = 1, double = false, random = new MidRandom() as RandomSource, slots = [0, 0] as readonly number[], act = null as ((state: BattleState, turn: number) => BattleAction[] | null) | null, catalog = CAT, kind = 'wild' as BattleState['kind'], setup = {} as Partial<BattleSetup>, gimmick = null as GimmickKind | null } = {}) => {
  const engine = new TurnBasedBattleEngine(catalog, new DefaultDamageCalculator(), random);
  const first = engine.start({ kind, format: double ? 'double' : 'single', playerParty: player, opponentParty: opponent, opponentTrainer: kind === 'trainer' ? { id: 'T', trainerClass: 'LASS', name: 'ANA', gender: 'female', party: [], items: [], aiFlags: [], doubleBattle: double, baseReward: 0, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '' } as never : null, initialWeather: { weather: 'none', turnsLeft: null }, ...(gimmick ? { gimmicks: [gimmick] } : {}), ...setup });
  let state: BattleState = first.state;
  const events: DomainEvent[] = [...first.events];
  for (let t = 0; t < turns && state.phase === 'awaiting_actions'; t++) {
    const actions: BattleAction[] = act?.(state, t) ?? (double ? [0, 1] : [0]).map((slot) => ({ kind: 'fight', actor: { side: 'player', slot: slot as 0 | 1 }, moveSlot: slots[slot] ?? 0, target: { side: 'opponent', slot: slot as 0 | 1 }, ...(gimmick && t === 0 && slot === 0 ? { gimmick } : {}) }));
    const r = engine.submitActions(state, actions);
    if (!r.ok) throw new Error(r.error.message);
    state = r.value.state;
    events.push(...r.value.events);
  }
  return {
    engine, state, events, me: state.sides.player.party[0]!, foe: state.sides.opponent.party[0]!, mine: state.sides.player.active[0]!, theirs: state.sides.opponent.active[0]!,
    said: events.flatMap((e) => (e.type === 'battle.message' ? [e.key] : [])),
  };
};
/** Quien no hace nada. */
export { MidRandom };
export const calm = ['splash'];
/** Un azar que siempre sale igual: `at`, entre 0 y 1. */
export class Always extends MidRandom {
  constructor(private readonly at: number) { super(); }
  override nextInt(maxExclusive: number): number { return Math.min(maxExclusive - 1, Math.floor(maxExclusive * this.at)); }
  override chance(percent: number): boolean { return this.at * 100 < percent; }
}
