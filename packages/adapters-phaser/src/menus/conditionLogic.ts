import type { Condition } from '@pokejs/core';

export interface GraphPoint {
  readonly x: number;
  readonly y: number;
}

/** CONDITION_GRAPH_CENTER_X/Y (menu_specialized.h). */
const CENTER_X = 155;
const CENTER_Y = Math.floor((121 + 56) / 2) + 3;
/** sConditionToLineLength (menu_specialized.c): de 4 a 35 píxeles según la condición (0–255). */
const LINE_LENGTH: readonly number[] = (() => {
  const runs: [number, number][] = [[4, 1], [5, 1], [6, 1], [7, 1], [8, 1], [9, 2], [10, 2], [11, 2], [12, 2], [13, 4], [14, 4], [15, 4], [16, 6], [17, 6], [18, 6], [19, 8], [20, 8], [21, 8], [22, 10], [23, 10], [24, 10], [25, 12], [26, 12], [27, 14], [28, 14], [29, 16], [30, 16], [31, 17], [32, 18], [33, 19], [34, 20], [35, 1]];
  return runs.flatMap(([v, n]) => Array<number>(n).fill(v));
})();
/**
 * ConditionGraph_CalcPositions: los cinco vértices del pentágono (carisma arriba y los demás a 51/256 de vuelta,
 * en el sentido de TOUGH → SMART → CUTE → BEAUTY), con los ajustes de un píxel del original.
 */
export const conditionGraphPoints = (c: Condition): GraphPoint[] => {
  const length = (v: number): number => LINE_LENGTH[Math.max(0, Math.min(255, v))] ?? 4;
  const values = [c.cool, c.tough, c.smart, c.cute, c.beauty];
  const out: GraphPoint[] = Array.from({ length: 5 }, () => ({ x: CENTER_X, y: CENTER_Y }));
  out[0] = { x: CENTER_X, y: CENTER_Y - length(values[0] ?? 0) };
  let sinIdx = 64;
  let posIdx = 0;
  for (let i = 1; i < 5; i++) {
    sinIdx += 51;
    if (--posIdx < 0) posIdx = 4;
    if (posIdx === 2) sinIdx++;
    const len = length(values[i] ?? 0);
    const sin = (k: number): number => Math.trunc(Math.sin(((k & 0xff) / 256) * Math.PI * 2) * 256);
    let x = CENTER_X + ((len * sin(64 + sinIdx)) >> 8);
    const y = CENTER_Y - ((len * sin(sinIdx)) >> 8);
    if (posIdx <= 2 && (len !== 32 || posIdx !== 2)) x++;
    out[posIdx] = { x, y };
  }
  return out;
};

/** El gráfico vacío: todos los vértices en el centro. */
export const EMPTY_GRAPH: readonly GraphPoint[] = Array.from({ length: 5 }, () => ({ x: CENTER_X, y: CENTER_Y }));

const STEPS = 10;
/** ConditionGraph_SetNewPositions: el paso `step` (0 a 9) de un gráfico a otro. */
export const graphStep = (from: readonly GraphPoint[], to: readonly GraphPoint[], step: number): GraphPoint[] => from.map((p, i) => {
  const end = to[i] ?? p;
  if (step >= STEPS - 1) return end;
  const along = (a: number, b: number): number => ((a << 8) + Math.trunc(((b - a) << 8) / STEPS) * step) >> 8;
  return { x: along(p.x, end.x), y: along(p.y, end.y) };
});

/** GET_NUM_CONDITION_SPARKLES: brillos además del primero, de 0 a 9 (con el lustre al máximo). */
export const sparkleCount = (sheen: number): number => (sheen >= 255 ? 9 : Math.floor(sheen / 29));

/** Dónde va cada brillo, desde el centro del Pokémon. */
export const SPARKLE_AT = [[0, -35], [20, -28], [33, -10], [33, 10], [20, 28], [0, 35], [-20, 28], [-33, 10], [-33, -10], [-20, -28]] as const;
const SPARKLE_TIME = 7 * 5;

/** Qué imagen enseña el brillo `i` en el fotograma `f` (null: ninguna): salen uno tras otro y, con los diez, todos a la vez. */
export const sparkleFrame = (count: number, i: number, f: number): number | null => {
  const all = count === SPARKLE_AT.length - 1;
  const round = count * 16 + 1 + SPARKLE_TIME;
  const cycle = round + (all ? SPARKLE_TIME : 0) + 60;
  // Con los diez se empieza por la vez en que salen todos.
  const t = (f + (all ? round : 0)) % cycle;
  const at = t >= round ? (all ? t - round : -1) : t - (i * 16 + 1);
  return at >= 0 && at < SPARKLE_TIME ? Math.floor(at / 5) : null;
};
