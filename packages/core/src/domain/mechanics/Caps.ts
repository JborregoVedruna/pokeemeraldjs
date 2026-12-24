import { feature, featureNumber, featureOn } from '../config/Features';
import type { GameConfig } from '../config/GameConfig';
import { MAX_LEVEL } from '../pokemon/GrowthRate';
import { MAX_EV_TOTAL } from '../pokemon/Stats';
import type { PlayerState } from '../player/PlayerState';

/** Un tope según lo avanzada que va la historia: vale el del primero cuya flag falta. */
export interface Milestone {
  readonly flag: string;
  readonly value: number;
}
const reached = (list: readonly Milestone[] | undefined, player: PlayerState, max: number): number => list?.find((m) => !player.hasFlag(m.flag))?.value ?? max;

/** GetCurrentLevelCap */
export const levelCap = (config: GameConfig, player: PlayerState): number => {
  const from = feature(config, 'caps.levelFrom');
  return from === 'milestones' ? reached(config.caps?.level, player, MAX_LEVEL) : from === 'variable' ? featureNumber(config, 'caps.levelVariable', player) : MAX_LEVEL;
};

/** GetCurrentEVCap: el tope de la suma de los seis EV. */
export const evCap = (config: GameConfig, player: PlayerState): number => {
  switch (feature(config, 'caps.evsFrom')) {
    case 'milestones': return reached(config.caps?.evs, player, MAX_EV_TOTAL);
    case 'variable': return featureNumber(config, 'caps.evVariable', player);
    case 'noGain': return 0;
    default: return MAX_EV_TOTAL;
  }
};

/** Qué pasa con la experiencia al llegar al tope. */
export interface ExpCap {
  readonly level: number;
  readonly gain: 'normal' | 'none' | 'reduced';
  /** Por debajo del tope se gana más cuanto más lejos. */
  readonly more: boolean;
}
/** GetSoftLevelCapExpValue: por debajo del tope puede ganar más; al llegar, nada o cada vez menos. */
export const cappedExp = (level: number, exp: number, cap: ExpCap): number => {
  if (cap.gain === 'normal') return exp;
  if (level < cap.level) return cap.more ? exp + Math.floor(exp / [16, 8, 4, 2, 1][Math.min(4, cap.level - level)]!) : exp;
  return cap.gain === 'none' ? 0 : Math.floor(exp / [4, 8, 16, 32, 64][Math.min(4, level - cap.level)]!);
};

/** Lo que el combate tiene que saber del jugador, para `BattleState.field`. Solo lo que se sale de lo normal. */
export const battleProgress = (config: GameConfig, player: PlayerState, kind: 'wild' | 'trainer'): Readonly<Record<string, number | string>> => {
  const gain = feature(config, 'caps.expGain');
  const evs = evCap(config, player);
  const noBag = featureNumber(config, 'battle.noBagVariable', player);
  const wildAi = kind === 'wild' ? featureNumber(config, 'wild.extraAiFlags', player) : 0;
  return {
    ...(gain !== 'normal' ? { expCapGain: gain, levelCap: levelCap(config, player), ...(feature(config, 'caps.moreExpBelow') ? { expCapMore: 1 } : {}) } : {}),
    ...(evs !== MAX_EV_TOTAL ? { evCap: evs } : {}),
    ...(featureOn(config, 'expShare.teamFlag', player) ? { expShareTeam: 1 } : {}),
    ...(noBag === 2 || (noBag === 1 && kind === 'trainer') ? { noBag: 1 } : {}),
    ...(kind === 'trainer' && featureOn(config, 'battle.noWhiteoutFlag', player) ? { noWhiteout: 1 } : {}),
    ...(player.inventory.quantityOf('exp_charm' as never) > 0 ? { expCharm: 1 } : {}),
    ...(wildAi ? { wildAiFlags: wildAi } : {}),
  };
};

/** Overworld_ResetBattleFlagsAndVars: al perder se apagan. */
export const resetBattleFeatures = (config: GameConfig, player: PlayerState): PlayerState => {
  if (!feature(config, 'battle.resetAfterWhiteout')) return player;
  const flags = (['wild.forceDoubleFlag', 'wild.smartFlag', 'wild.noCatchingFlag', 'wild.noRunningFlag', 'battle.noWhiteoutFlag'] as const).map((id) => feature(config, id));
  const vars = (['wild.extraAiFlags', 'battle.noBagVariable'] as const).map((id) => feature(config, id));
  const cleared = flags.reduce<PlayerState>((p, f) => (f && f !== '*' ? p.clearFlag(f) : p), player);
  return vars.reduce<PlayerState>((p, v) => (typeof v === 'string' ? p.setVar(v, 0) : p), cleared);
};
