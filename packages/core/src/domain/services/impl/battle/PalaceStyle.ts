import type { BattleAction, BattlerRef } from '../../../battle/BattleTypes';
import type { Move } from '../../../pokemon/Move';

/** Por naturaleza (gNaturesInfo): probabilidades acumuladas de ataque/defensa (normal y con poca vida), frase y objetivo. */
export type PalaceNatures = Readonly<Record<string, { readonly percents: readonly number[]; readonly flavor: string; readonly target: number }>>;

export const PALACE_ATTACK = 0;
export const PALACE_DEFENSE = 1;
export const PALACE_SUPPORT = 2;

/** GetBattlePalaceMoveGroup: el grupo de un movimiento según a quién apunta y si es de estado. */
export const palaceMoveGroup = (move: Move): number => {
  switch (move.target) {
    case 'user':
      return PALACE_DEFENSE;
    case 'depends':
    case 'opponents_field':
    case 'ally':
    case 'user_or_ally':
      return PALACE_SUPPORT;
    default:
      return move.category === 'status' ? PALACE_SUPPORT : PALACE_ATTACK;
  }
};

/** El grupo que pide la naturaleza (con `low`, la segunda pareja de porcentajes) para una tirada de 0 a 99. */
export const palaceGroupFor = (percents: readonly number[], low: boolean, roll: number): number => {
  const base = low ? 2 : 0;
  for (let i = base; i < base + 2; i++) if ((percents[i] ?? 0) > roll) return i - base;
  return PALACE_SUPPORT;
};

type Fight = Extract<BattleAction, { kind: 'fight' }>;

/**
 * ChooseMoveAndTargetInBattlePalace sin la IA: los ataques legales del grupo de la naturaleza (con PP) o, si no hay,
 * uno al azar según los grupos que tenga (con el fallo del original al contar los de apoyo) y, entonces, un 50 % de
 * no poder usarlo (`loaf`).
 */
export const palaceCandidates = (
  fights: readonly Fight[],
  moveOf: (f: Fight) => Move | undefined,
  ppOf: (f: Fight) => number,
  group: number,
): readonly Fight[] => fights.filter((f) => {
  const move = moveOf(f);
  return !!move && palaceMoveGroup(move) === group && ppOf(f) > 0;
});

/**
 * Lo que hace en el Palacio Batalla si no tiene un movimiento del estilo que le ha salido: otro cualquiera, o quedarse
 * quieto.
 */
export const palaceFallback = (
  fights: readonly Fight[],
  moveOf: (f: Fight) => Move | undefined,
  roll: (n: number) => number,
): { readonly action: Fight | null; readonly loaf: boolean } => {
  if (fights.length === 0) return { action: null, loaf: true };
  const count = [0, 0, 0];
  for (const f of fights) {
    const move = moveOf(f);
    if (move) count[palaceMoveGroup(move)]! += 1;
  }
  // El original mira dos veces el grupo de defensa (nunca el de apoyo).
  const multiple = (count[0]! >= 2 ? 1 : 0) + (count[1]! >= 2 ? 1 : 0);
  let action: Fight;
  if (multiple !== 1) action = fights[roll(fights.length)] ?? fights[0]!;
  else {
    const group = count[1]! >= 2 ? PALACE_DEFENSE : PALACE_ATTACK;
    const pool = fights.filter((f) => { const m = moveOf(f); return !!m && palaceMoveGroup(m) === group; });
    action = pool[roll(pool.length)] ?? fights[0]!;
  }
  return { action, loaf: roll(100) >= 50 };
};

/**
 * GetBattlePalaceTarget: en dobles, contra el rival con más o menos PS según la naturaleza (o al azar, también si tienen
 * los mismos PS).
 */
export const palaceTarget = (foes: readonly { readonly ref: BattlerRef; readonly hp: number }[], target: number, roll: (n: number) => number): BattlerRef | null => {
  const [a, b] = foes;
  if (!a) return null;
  if (!b) return a.ref;
  if (a.hp === b.hp || target === 2) return roll(2) === 0 ? a.ref : b.ref;
  if (target === 0) return a.hp > b.hp ? a.ref : b.ref;
  return a.hp < b.hp ? a.ref : b.ref;
};
