import { type FeatureConfig } from '../config/Features';
import { gen, type BattleRule } from '../config/BattleRules';
import type { PokemonData } from '../pokemon/PokemonInstance';
import type { Species } from '../pokemon/Species';

/** Lo que miran las Poké Balls y la captura del lugar y del jugador; se fija al empezar el combate. */
export interface CaptureContext {
  /** Dónde aparece: nadando o pescando (Buceo Ball), bajo el agua, y pescando (Cebo Ball). */
  readonly water?: boolean;
  readonly fishing?: boolean;
  /** Buceando: lo único que miraba la Buceo Ball hasta la 3.ª generación. */
  readonly underwater?: boolean;
  /** De tarde, de noche o en una cueva (Ocaso Ball). */
  readonly dark?: boolean;
  /** La especie salvaje ya se ha capturado (Acopio Ball). */
  readonly owned?: boolean;
  readonly badges?: number;
  /** Especies capturadas y tamaño de la Pokédex que se mira para la captura crítica. */
  readonly caught?: number;
  readonly dexSize?: number;
  readonly charm?: boolean;
}

export interface BallThrow {
  readonly ballId: string;
  /** El multiplicador propio de la bola (Super Ball ×1,5…). */
  readonly base: number;
  readonly wild: PokemonData;
  readonly wildSpecies: Species;
  /** Los tipos del salvaje en este momento. */
  readonly wildTypes: readonly string[];
  readonly player: PokemonData | null;
  /** Turnos completos que lleva el combate (battleTurnCounter). */
  readonly turns: number;
  readonly context: CaptureContext;
  /** Para elegir la generación de cada bola (`gen`). */
  readonly rules?: { readonly features?: FeatureConfig };
}

/** ComputeBallData (con los valores de la última generación): multiplicador y bono fijo de cada bola. */
export const ballModifier = (t: BallThrow): { readonly multiplier: number; readonly flatBonus: number } => {
  const { wild, wildSpecies, player, context } = t;
  const since = (rule: BattleRule): number => gen(t.rules, rule);
  const of = (multiplier: number, flatBonus = 0) => ({ multiplier, flatBonus });
  if (wildSpecies.ultraBeast && t.ballId !== 'master_ball') return of(t.ballId === 'beast_ball' ? 5 : 410 / 4096);
  switch (t.ballId) {
    case 'net_ball':
      return of(t.wildTypes.includes('water') || t.wildTypes.includes('bug') ? (since('netBallModifier') >= 7 ? 3.5 : 3) : 1);
    case 'nest_ball':
      if (since('nestBallModifier') < 5) return of(wild.level < 30 ? Math.max(1, (40 - wild.level) / 10) : 1);
      return of(wild.level < (since('nestBallModifier') === 5 ? 31 : 30) ? (41 - wild.level) / 10 : 1);
    case 'dive_ball':
      return of((since('diveBallModifier') >= 4 ? context.water : context.underwater) ? 3.5 : 1);
    case 'dusk_ball':
      return of(context.dark ? (since('duskBallModifier') >= 7 ? 3 : 3.5) : 1);
    case 'timer_ball':
      return of(Math.min(4, since('timerBallModifier') >= 5 ? (4096 + t.turns * 1229) / 4096 : (10 + t.turns) / 10));
    case 'quick_ball':
      return of(t.turns === 0 ? (since('quickBallModifier') >= 5 ? 5 : 4) : 1);
    case 'repeat_ball':
      return of(context.owned ? (since('repeatBallModifier') >= 7 ? 3.5 : 3) : 1);
    case 'level_ball':
      return of(!player ? 1 : player.level >= 4 * wild.level ? 8 : player.level > 2 * wild.level ? 4 : player.level > wild.level ? 2 : 1);
    case 'lure_ball':
      return of(context.fishing ? (since('lureBallModifier') >= 8 ? 4 : since('lureBallModifier') === 7 ? 5 : 3) : 1);
    case 'moon_ball':
      return of(wildSpecies.evolutions.some((e) => JSON.stringify(e).includes('"moon_stone"')) ? 4 : 1);
    case 'love_ball': {
      const opposite = !!player && player.speciesId === wild.speciesId && player.gender !== wild.gender && player.gender !== 'genderless' && wild.gender !== 'genderless';
      return of(opposite ? 8 : 1);
    }
    case 'fast_ball':
      return of(wildSpecies.baseStats.speed >= 100 ? 4 : 1);
    case 'heavy_ball': {
      const steps = since('heavyBallModifier') >= 7 ? [[1000, -20], [2000, 0], [3000, 20]] as const
        : since('heavyBallModifier') >= 4 ? [[2048, -20], [3072, 20], [4096, 30]] as const : [[1024, -20], [2048, 0], [3072, 20], [4096, 30]] as const;
      return of(1, steps.find(([under]) => wildSpecies.weightHg < under)?.[1] ?? (since('heavyBallModifier') >= 7 ? 30 : 40));
    }
    case 'dream_ball':
      return of(since('dreamBallModifier') >= 8 && (wild.status.kind === 'sleep' || String(wild.abilityId) === 'comatose') ? 4 : 1);
    case 'beast_ball':
      return of(410 / 4096);
    default:
      return of(t.base);
  }
};

/** FinalizeCapture: lo que hace la bola con el recién capturado (Sana Ball, Amigo Ball). */
export const caughtInBall = (mon: PokemonData, ballId: string, fullPp: (mon: PokemonData) => PokemonData['moves'], rules?: BallThrow['rules']): Partial<PokemonData> => {
  if (ballId === 'heal_ball') return { currentHp: mon.stats.hp, status: { kind: 'none' }, moves: fullPp(mon) };
  if (ballId === 'friend_ball') return { friendship: gen(rules, 'friendBallModifier') >= 8 ? 150 : 200 };
  return {};
};
