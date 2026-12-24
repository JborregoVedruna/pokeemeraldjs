import type { BattlerRef } from '../../../battle/BattleTypes';
import type { Move } from '../../../pokemon/Move';
import { isExplosion, stagesOf, type AiMind } from './AiMind';
import { DECENT, GOOD, WEAK, BEST, majorOf, targetsSelf, type AiViability } from './AiViability';

/**
 * Las formas de ser de la IA que no usa ningún entrenador de Esmeralda (AI_FLAG_TRY_TO_2HKO, _HP_AWARE, _PREFER_BATON_PASS y
 * _POWERFUL_STATUS de battle_ai_main.c): las llevan los salvajes listos de nivel alto y los entrenadores que las pidan.
 */

/** Sube o baja características (IsStatRaisingMove / IsStatLoweringMove). */
const raises = (move: Move): boolean => move.category === 'status' && targetsSelf(move) && move.secondaryEffects.some((e) => stagesOf(e).some(([, n]) => n > 0));
const lowers = (move: Move): boolean => move.category === 'status' && !targetsSelf(move) && move.secondaryEffects.some((e) => stagesOf(e).some(([, n]) => n < 0));

/** AI_TryTo2HKO */
export const tryTo2hko = (mind: AiMind, move: Move, foe: BattlerRef): number => {
  const hits = mind.hits(mind.me, foe, move);
  return hits === 1 ? BEST : hits === 2 ? DECENT : 0;
};

const NOT_HEALTHY: ReadonlySet<string> = new Set(['restore_hp', 'rest', 'destiny_bond', 'flail', 'endure', 'morning_sun', 'synthesis', 'moonlight', 'shore_up', 'roost', 'memento', 'grudge']);
const NOT_HURT: ReadonlySet<string> = new Set(['bide', 'conversion', 'light_screen', 'reflect', 'mist', 'focus_energy', 'conversion_2', 'safeguard', 'stat_change_half_hp', 'belly_drum']);
const NOT_DYING: ReadonlySet<string> = new Set([...NOT_HURT, 'lock_on', 'psych_up', 'reflect_damage', 'weather']);
const NOT_ON_HURT_FOE: ReadonlySet<string> = new Set(['stat_change', 'mist', 'focus_energy', 'pain_split', 'perish_song', 'safeguard']);

/** AI_HPAware: qué movimientos pegan con los PS que le quedan a cada uno. */
export const hpAware = (mind: AiMind, move: Move, foe: BattlerRef): number => {
  const kind = move.effect.kind;
  const hp = mind.hpPercent(mind.me);
  const boom = isExplosion(move);
  let score = 0;
  if (hp > 70) score -= boom || NOT_HEALTHY.has(kind) ? 2 : 0;
  else {
    if (raises(move) || lowers(move) || (boom && hp > 30)) score -= 2;
    if ((hp > 30 ? NOT_HURT : NOT_DYING).has(kind)) score -= 2;
  }
  if (mind.kills(mind.me, foe, move)) return score + DECENT;
  const theirs = mind.hpPercent(foe);
  if (theirs <= 30) return score - (move.category === 'status' ? 2 : 0);
  if (theirs <= 70) score -= (NOT_ON_HURT_FOE.has(kind) ? 2 : 0) + (majorOf(move) === 'poison' ? 2 : 0);
  return score;
};

/** AI_PreferBatonPass: prepararse y relevar. */
export const preferBatonPass = (mind: AiMind, move: Move, foe: BattlerRef): number => {
  const { me, view } = mind;
  if (mind.bench(me) === 0 || move.category !== 'status' || !mind.hasEffect(me, 'baton_pass') || mind.trapped(me)) return 0;
  const rooted = view.num(me, 'ingrain') > 0;
  const ringed = view.num(me, 'aquaRing') > 0;
  let score = 0;
  if (raises(move)) score += view.turn <= 1 ? GOOD : mind.hpPercent(me) < 60 ? -10 : WEAK;
  switch (move.effect.kind) {
    case 'ingrain':
      return score + (rooted ? 0 : DECENT);
    case 'aqua_ring':
      return score + (ringed ? 0 : DECENT);
    case 'protect':
      return score + (mind.incoming(me)?.effect.kind === 'protect' ? -2 : DECENT);
    case 'baton_pass': {
      const stages = Object.values(view.battler(me)?.stages ?? {});
      return score + (rooted || ringed ? DECENT : 0) - (mind.seeded(me) ? 3 : 0) + stages.reduce((n, s) => n + Math.sign(s), 0);
    }
    default:
      void foe;
      return score;
  }
};

const FIELD_STATUS: ReadonlySet<string> = new Set(['tailwind', 'trick_room', 'magic_room', 'wonder_room', 'gravity', 'safeguard', 'mist', 'terrain', 'weather']);
const ROOMS: ReadonlySet<string> = new Set(['trick_room', 'magic_room', 'wonder_room']);
/** POWERFUL_STATUS_MOVE: más que debilitar. */
const POWERFUL = 10;

/** AI_PowerfulStatus: antes que nada, lo que cambia el campo o su lado. */
export const powerfulStatus = (mind: AiMind, viability: AiViability, move: Move, foe: BattlerRef): number => {
  const kind = move.effect.kind;
  if (move.category !== 'status' || mind.partner?.move.effect.kind === kind) return 0;
  if (['light_screen', 'reflect', 'aurora_veil'].includes(kind)) return viability.shouldScreen(kind, foe) ? POWERFUL : 0;
  if (['spikes', 'stealth_rock', 'sticky_web', 'toxic_spikes'].includes(kind)) return viability.shouldSetHazards(move, foe) ? POWERFUL : 0;
  if (!FIELD_STATUS.has(kind) || (ROOMS.has(kind) && mind.hasEffect(foe, kind)) || (kind === 'tailwind' && mind.view.fieldNum('trickRoom') > 0)) return 0;
  return mind.tools.moves.wouldWork(mind.view, mind.me, targetsSelf(move) ? mind.me : foe, move) ? POWERFUL : 0;
};
