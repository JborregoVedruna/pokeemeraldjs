import type { TvShow } from './TvShow';

/**
 * Noticias Pokémon y brotes masivos (tv.c, mass_outbreak.c): las noticias (PokeNews) avisan de un día especial (las
 * rebajas de Slateport, el día de servicio del Casino, las de la azotea de Lilycove, el maestro de la licuadora) unos
 * días antes; el brote masivo sale en la tele y, al verlo, durante unos días aparece un Pokémon en una ruta.
 */

/** Una noticia guardada (PokeNews): su tipo (POKENEWS_*, 1…), los días que faltan y su estado. */
export interface PokeNews {
  readonly kind: number;
  readonly dayCountdown: number;
  /** POKENEWS_STATE_INACTIVE (0), _UPCOMING (1), _ACTIVE (2). */
  readonly state: number;
}

/** Un brote (sPokeOutbreakSpeciesList): la especie, sus movimientos, nivel, probabilidad, días y el mapa. */
export interface MassOutbreakData {
  readonly species: string;
  readonly moves: readonly string[];
  readonly level: number;
  readonly probability: number;
  readonly duration: number;
  readonly mapId: string;
}

/** El brote en curso (gSaveBlock1Ptr->outbreak*). */
export interface ActiveOutbreak extends MassOutbreakData {
  readonly daysLeft: number;
}

export const POKENEWS_STATE = { inactive: 0, upcoming: 1, active: 2 } as const;
export const POKE_NEWS_COUNT = 16;

/** TryPutRandomPokeNewsOnAir: tras terminar el juego, 1 de cada 100 combates salvajes, una noticia de un tipo nuevo. */
export const tryAddPokeNews = (news: readonly PokeNews[], kinds: number, countdown: number, roll: (n: number) => number): PokeNews[] | null => {
  if (news.length >= POKE_NEWS_COUNT || roll(100) !== 0) return null;
  const kind = roll(kinds) + 1;
  if (news.some((n) => n.kind === kind)) return null;
  return [...news, { kind, dayCountdown: countdown, state: POKENEWS_STATE.upcoming }];
};

/** UpdatePokeNewsCountdown: cada día; las pasadas se borran y, tras terminar el juego, vuelven a avisarse. */
export const updatePokeNews = (news: readonly PokeNews[], days: number, gameClear: boolean): PokeNews[] =>
  news.flatMap((n) => {
    if (n.dayCountdown < days) return [];
    const state = n.state === POKENEWS_STATE.inactive && gameClear ? POKENEWS_STATE.upcoming : n.state;
    return [{ ...n, state, dayCountdown: n.dayCountdown - days }];
  });

/** FindAnyPokeNewsOnTheAir: la primera que se avisa y a la que le quedan menos de countdown - 1 días. */
export const newsOnTheAir = (news: readonly PokeNews[], countdown: number): number =>
  news.findIndex((n) => n.state === POKENEWS_STATE.upcoming && n.dayCountdown < countdown - 1);

/** IsPokeNewsActive (sin ShouldApplyPokeNewsEffect): la de ese tipo está en su día. */
export const isPokeNewsActive = (news: readonly PokeNews[], kind: number): boolean => news.find((n) => n.kind === kind)?.state === POKENEWS_STATE.active;

/** TryStartRandomMassOutbreak: tras terminar el juego, sin otro programa de brote, 1 de cada 200 combates salvajes. */
export const randomOutbreakShow = (shows: readonly TvShow[], outbreaks: readonly MassOutbreakData[], roll: (n: number) => number): TvShow | null => {
  if (outbreaks.length === 0 || shows.some((s) => s.kind === 'mass_outbreak') || roll(200) !== 0) return null;
  const index = roll(outbreaks.length);
  const o = outbreaks[index];
  if (!o) return null;
  // PrepareTvShowForRandomOutbreak: el índice (desde 1), la especie y el mapa; sale en la tele al día siguiente.
  return { kind: 'mass_outbreak', active: true, data: { outbreakIndex: index + 1, species: o.species, mapId: o.mapId, daysBeforeOutbreak: 1 } };
};

/** UpdateTimeBeforeMassOutbreak: sin brote en curso, el programa activo cuenta los días que le faltan. */
export const updateOutbreakShows = (shows: readonly TvShow[], days: number, outbreakActive: boolean): TvShow[] => {
  if (outbreakActive) return [...shows];
  let done = false;
  return shows.map((s) => {
    if (done || s.kind !== 'mass_outbreak' || !s.active) return s;
    done = true;
    return { ...s, data: { ...s.data, daysBeforeOutbreak: Math.max(0, Number(s.data['daysBeforeOutbreak'] ?? 0) - days) } };
  });
};

/** GetRandomActiveShowIdx: el programa del brote solo sale cuando ya no le faltan días y no hay otro brote. */
export const outbreakShowReady = (show: TvShow, outbreakActive: boolean): boolean =>
  Number(show.data['daysBeforeOutbreak'] ?? 0) === 0 && !outbreakActive;

/** UpdateMassOutbreakDaysLeft (clock.c). */
export const updateOutbreak = (outbreak: ActiveOutbreak | null | undefined, days: number): ActiveOutbreak | null =>
  !outbreak ? null : outbreak.daysLeft <= days ? { ...outbreak, daysLeft: 0 } : { ...outbreak, daysLeft: outbreak.daysLeft - days };

/** DoMassOutbreakEncounterTest: brote en curso en este mapa y RandomPercentage(probabilidad). */
export const outbreakEncounter = (outbreak: ActiveOutbreak | null | undefined, mapId: string, roll: (n: number) => number): boolean =>
  !!outbreak && outbreak.daysLeft > 0 && outbreak.mapId === mapId && roll(100) < outbreak.probability;
