/** Partes del día (enum TimeOfDay de rtc.h). */
export type TimeOfDay = 'morning' | 'day' | 'evening' | 'night';

/** Horas de cada parte del día: [inicio, fin) en horas; inicio = fin = 0 si no existe (como en la 3.ª gen.). */
export type TimesOfDay = Readonly<Record<TimeOfDay, readonly [number, number]>>;

/** IsBetweenHours de rtc.c: el intervalo puede pasar por la medianoche. */
const between = (hour: number, [begin, end]: readonly [number, number]): boolean =>
  begin === end ? false : end < begin ? hour >= begin || hour < end : hour >= begin && hour < end;

/** Parte del día para una hora (0-23). */
export const timeOfDay = (hour: number, times: TimesOfDay): TimeOfDay =>
  (['morning', 'day', 'evening', 'night'] as const).find((t) => between(hour, times[t])) ?? 'day';
