import type { BattlerRef } from '../../../battle/BattleTypes';
import type { DomainEvent } from '../../../events/DomainEvent';
import type { CoachTexts } from '../../BattleEngine';
import type { BattleDraft } from './BattleDraft';

/** Lo que ya ha dicho (FIRST_BATTLE_MSG_FLAG_*). */
export const COACH = { damage: 1, stats: 2, hp: 4 } as const;

/** ¿Va el combate guiado por el profesor? */
export const coached = (draft: BattleDraft): boolean => draft.field['coach'] !== undefined;

/** Los comentarios del profesor para este combate. */
const texts = (draft: BattleDraft): CoachTexts => JSON.parse(String(draft.field['coach'])) as CoachTexts;

/** Dice una frase la primera vez que toca. */
export const coachOnce = (draft: BattleDraft, what: keyof typeof COACH, light?: BattlerRef): void => {
  if (!coached(draft) || (draft.fieldNum('coachSaid') & COACH[what]) !== 0) return;
  draft.setField('coachSaid', draft.fieldNum('coachSaid') | COACH[what]);
  draft.emit({ type: 'battle.coach', battleId: draft.id, lines: [{ key: texts(draft)[what], ...(light ? { light } : {}) }] });
};

/** Al empezar: qué es un combate y cómo se gana (PrintOakText_ForPetesSake). */
export const coachStart = (draft: BattleDraft): void => {
  if (!coached(draft)) return;
  const [first, second, third] = texts(draft).start;
  draft.emit({ type: 'battle.coach', battleId: draft.id, lines: [{ key: first }, { key: second, light: { side: 'opponent', slot: 0 } }, { key: third }] });
};

/**
 * Tras cada suceso: la primera vez que se hace daño al rival y la primera que se le baja una característica. (En expansion lo de
 * las características compara mal al combatiente y no llega a salir; aquí, como en Rojo Fuego.)
 */
export const coachAfter = (draft: BattleDraft, event: DomainEvent): void => {
  if (event.type === 'battle.damage_dealt' && event.target.side === 'opponent') coachOnce(draft, 'damage');
  else if (event.type === 'battle.stat_changed' && event.delta < 0 && event.target.side === 'opponent') coachOnce(draft, 'stats');
};

/** Los que solo se miran: sin críticos (1) y, si además son exactos, sin fallos ni efectos por suerte en el rival (2). */
export const DEMO_RULES = { watched: 1, exact: 2 } as const;

/**
 * ¿Acierta siempre? En el combate guiado, los ataques del jugador hasta haber dicho las dos cosas; en una demostración exacta, todos
 * (ShouldSkipFRLGAccuracyCheck).
 */
export const surelyHits = (draft: BattleDraft, side: string, damaging: boolean): boolean =>
  draft.fieldNum('demo') === DEMO_RULES.exact
  || (damaging && coached(draft) && side === 'player' && (draft.fieldNum('coachSaid') & (COACH.damage | COACH.stats)) !== (COACH.damage | COACH.stats));

/** IsCriticalHit: no hay críticos hasta que se ha hecho daño una vez, ni en los combates que solo se miran. */
export const noCrits = (draft: BattleDraft): boolean => draft.fieldNum('demo') > 0 || (coached(draft) && (draft.fieldNum('coachSaid') & COACH.damage) === 0);

/** SetMoveEffect con BATTLE_TYPE_POKEDUDE: al rival no le sale nada que dependa de la suerte. */
export const spared = (draft: BattleDraft, side: string): boolean => draft.fieldNum('demo') === DEMO_RULES.exact && side === 'opponent';
