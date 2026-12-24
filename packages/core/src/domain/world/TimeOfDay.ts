/** Partes del día (enum TimeOfDay de rtc.h). */
export const TIMES_OF_DAY = ['morning', 'day', 'evening', 'night'] as const;
export type TimeOfDay = (typeof TIMES_OF_DAY)[number];

/** Horas de cada parte del día: [inicio, fin) en horas; inicio = fin = 0 si no existe (como en la 3.ª gen.). */
export type TimesOfDay = Readonly<Record<TimeOfDay, readonly [number, number]>>;

/** IsBetweenHours de rtc.c: el intervalo puede pasar por la medianoche. */
const between = (hour: number, [begin, end]: readonly [number, number]): boolean =>
  begin === end ? false : end < begin ? hour >= begin || hour < end : hour >= begin && hour < end;

/** Parte del día para una hora (0-23). */
export const timeOfDay = (hour: number, times: TimesOfDay): TimeOfDay =>
  TIMES_OF_DAY.find((t) => between(hour, times[t])) ?? 'day';

/** Multiplicador de cada canal (de 0 a 256: 256 deja el color igual), como los tintes de gTimeOfDayBlend. */
export type TimeTint = readonly [number, number, number];

/** El tinte de cada parte del día (la de día no tiñe). */
export type TimeTints = Readonly<Partial<Record<TimeOfDay, TimeTint>>>;

const NO_TINT: TimeTint = [256, 256, 256];

/**
 * UpdateTimeOfDay (OW_ENABLE_DNS, overworld.c): el tinte del mapa a una hora y minuto. Se pasa de uno a otro poco a
 * poco: de noche a mañana en la primera mitad de la mañana, de mañana a día en la segunda, de día a tarde en la tarde y
 * de tarde a noche en la primera hora de la noche. Con TimeMixPalettes, mezclar dos tintes es mezclar sus factores
 * (`peso` 256 → el de partida, 0 → el de llegada).
 */
export const timeTint = (hours: number, minutes: number, times: TimesOfDay, tints: TimeTints): TimeTint => {
  const tint = (t: TimeOfDay): TimeTint => tints[t] ?? NO_TINT;
  const [morningBegin, morningEnd] = times.morning;
  const middle = morningBegin + Math.floor((morningEnd - morningBegin) / 2);
  const [eveningBegin, eveningEnd] = times.evening;
  const [nightBegin] = times.night;
  // TIME_BLEND_WEIGHT(begin, end).
  const weight = (begin: number, end: number): number => {
    const span = (end - begin) * 60;
    return 256 - (span === 0 ? 0 : Math.trunc((256 * ((hours - begin) * 60 + minutes)) / span));
  };
  const mix = (start: TimeTint, end: TimeTint, w: number): TimeTint =>
    [0, 1, 2].map((i) => end[i]! + (((start[i]! - end[i]!) * w) >> 8)) as unknown as TimeTint;
  if (between(hours, [morningBegin, middle])) return mix(tint('night'), tint('morning'), weight(morningBegin, middle));
  if (between(hours, [middle, morningEnd])) return mix(tint('morning'), tint('day'), weight(middle, morningEnd));
  if (between(hours, [eveningBegin, eveningEnd])) return mix(tint('day'), tint('evening'), weight(eveningBegin, eveningEnd));
  if (between(hours, [nightBegin, nightBegin + 1])) return mix(tint('evening'), tint('night'), weight(nightBegin, nightBegin + 1));
  if (between(hours, times.night)) return tint('night');
  return tint('day');
};
