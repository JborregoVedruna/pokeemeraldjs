import type { ChallengeFacility, ChallengeKept } from './Challenge';

/** Una línea de la pantalla de récords: la clave de su texto, sus variables y dónde va. Con `right`, `x` es su borde derecho. */
export interface RecordLine {
  readonly key: string;
  readonly vars?: Readonly<Record<string, string>>;
  readonly x: number;
  readonly y: number;
  readonly align?: 'right';
}

/** Lo que se sabe de unos récords: de qué instalación y modalidad son, lo guardado (uno por nivel) y, en la Mansión, de qué Pokémon. */
export interface RecordsView {
  readonly facility: ChallengeFacility;
  readonly mode: number;
  readonly kept: readonly ChallengeKept[];
  readonly species?: { readonly name: string; readonly streak: number; readonly record: number };
}

/** Dónde va cada columna dentro de la ventana, y lo que mide una fila. */
const COLUMNS = { left: 8, value: 64, right: 216 } as const;
const ROW = 16;
/** Los récords de cada modalidad: individual, doble y con pareja. */
const MODES = ['single', 'double', 'multi'] as const;

/** Las líneas de la pantalla de récords de una instalación (frontier_records_app.c), en la ventana de resultados de siempre. */
export const recordLines = ({ facility, mode, kept, species }: RecordsView): RecordLine[] => {
  const lines: RecordLine[] = [
    // El título: la instalación y, a la derecha, la modalidad.
    { key: `challenge.records_${facility}`, x: COLUMNS.left, y: 1 },
    { key: `challenge.records_${MODES[mode] ?? 'multi'}`, x: COLUMNS.right, y: 1, align: 'right' },
  ];
  // En el arcade se cuentan partidas ganadas; en las demás, combates seguidos.
  const streak = facility === 'arcade' ? 'challenge.records_cleared' : 'challenge.records_streak';
  /** La racha de ahora (o la última) y la mejor, con lo suyo a la derecha si lo hay. */
  const pair = (y: number, alive: boolean, now: readonly [number, (number | undefined)?], best: readonly [number, (number | undefined)?], side?: string): void => {
    ([[alive ? 'challenge.records_current' : 'challenge.records_prev', now], ['challenge.records_best', best]] as const).forEach(([label, [count, extra]], i) => {
      const at = y + i * ROW * 1.5;
      lines.push({ key: label, x: COLUMNS.left, y: at }, { key: streak, vars: { count: String(count) }, x: COLUMNS.value, y: at });
      if (side) lines.push({ key: side, vars: { [side === 'challenge.price' ? 'points' : 'count']: String(extra ?? 0) }, x: COLUMNS.right, y: at, align: 'right' });
    });
  };
  if (species) {
    // La Mansión lleva una cuenta por cada Pokémon: la racha de ahora solo cuenta para con quien se está jugando.
    lines.push({ key: 'challenge.records_species', vars: { name: species.name }, x: COLUMNS.left, y: 1 + ROW * 2 });
    pair(1 + ROW * 4, kept[0]?.alive === true && species.streak > 0, [species.streak], [species.record]);
    return lines;
  }
  kept.forEach((one, level) => {
    // La Fábrica tiene dos niveles, uno debajo de otro, con lo que se ha alquilado y cambiado; el Castillo, sus puntos.
    const top = 1 + ROW * (kept.length > 1 ? 1.5 + level * 4 : 3);
    const side = facility === 'factory' ? 'challenge.records_swaps' : facility === 'castle' ? 'challenge.price' : undefined;
    if (kept.length > 1) lines.push({ key: `challenge.records_level_${level}`, x: COLUMNS.left, y: top });
    if (facility === 'factory') lines.push({ key: 'challenge.records_trades', x: COLUMNS.right, y: top, align: 'right' });
    if (facility === 'castle') lines.push({ key: 'challenge.records_points', x: COLUMNS.right, y: top, align: 'right' });
    const amounts = facility === 'castle' ? [one.points, one.atRecord] as const : [one.swaps, one.atRecord] as const;
    pair(top + ROW * (kept.length > 1 ? 1 : 1.5), one.alive, [one.streak, amounts[0]], [one.record, amounts[1]], side);
  });
  return lines;
};
