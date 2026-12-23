import type { DomainEvent } from '../../../events/DomainEvent';
import type { Move } from '../../../pokemon/Move';

/**
 * La Arena Batalla (battle_arena.c): tres turnos por enfrentamiento y, si siguen los dos en pie, el juicio de mente
 * (BattleArena_AddMindPoints), técnica (BattleArena_AddSkillPoints / DeductSkillPoints) y cuerpo (PS que quedan sobre
 * los del principio).
 */

/** BattleArena_AddMindPoints: Sorpresa, Protección/Detección y Aguante restan; los dañinos (salvo Contraataque,
 * Manto Espejo y Venganza) suman. */
export const arenaMindDelta = (move: Move): number => {
  const kind = move.effect.kind;
  if (kind === 'first_turn_only' || kind === 'protect' || kind === 'endure') return -1;
  if (move.category !== 'status' && kind !== 'reflect_damage' && kind !== 'bide') return 1;
  return 0;
};

/** Los mensajes de habilidad u objeto que quitan 3 puntos de técnica (BattleArena_DeductSkillPoints). */
const SKILL_DEDUCTIONS = new Set([
  'STRINGID_PKMNSXMADEYUSELESS', 'STRINGID_PKMNSXMADEITINEFFECTIVE', 'STRINGID_PKMNSXPREVENTSFLINCHING', 'STRINGID_PKMNSXBLOCKSY',
  'STRINGID_PKMNSXMADEYINEFFECTIVE', 'STRINGID_PKMNPROTECTEDBY', 'STRINGID_PKMNPREVENTSUSAGE', 'STRINGID_PKMNRESTOREDHPUSING',
  'STRINGID_PKMNPREVENTSROMANCEWITH', 'STRINGID_PKMNPREVENTSCONFUSIONWITH', 'STRINGID_PKMNRAISEDFIREPOWERWITH',
  'STRINGID_PKMNANCHORSITSELFWITH', 'STRINGID_PKMNSTAYEDAWAKEUSING',
]);

/**
 * BattleArena_AddSkillPoints a partir de lo que pasó al usarlo: no le afecta (sin fallar) −2, muy eficaz +2, poco
 * eficaz −1, protegido 0, fallo 0, ya tenía el estado −2 y, si no, +1. Con `used` false (no llegó a actuar), nada.
 */
export const arenaSkillDelta = (events: readonly DomainEvent[], used: boolean): number => {
  const keys = events.flatMap((e) => (e.type === 'battle.message' ? [e.key] : []));
  let delta = 0;
  for (const key of keys) if (SKILL_DEDUCTIONS.has(key)) delta -= 3;
  if (!used) return delta;
  if (events.some((e) => e.type === 'battle.move_missed')) return delta;
  if (keys.some((k) => /ALREADY|already/.test(k))) return delta - 2;
  if (keys.includes('doesnt_affect') || keys.includes('STRINGID_ITDOESNTAFFECT')) return delta - 2;
  if (keys.includes('super_effective')) return delta + 2;
  if (keys.includes('not_very_effective')) return delta - 1;
  if (keys.includes('protected')) return delta;
  return delta + 1;
};

/** Una categoría del juicio para el jugador: 2 si gana, 1 si empata, 0 si pierde (círculo, triángulo o cruz). */
export const arenaCategory = (player: number, opponent: number): number => (player > opponent ? 2 : player === opponent ? 1 : 0);
