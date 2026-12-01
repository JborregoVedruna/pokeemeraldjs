import type { PlayerState } from '../player/PlayerState';

/**
 * Un programa de televisión guardado (TVShow de global.tv.h). `kind` es el tipo
 * (TVSHOW_* sin prefijo, en minúsculas) y `data` lo que necesita su guion.
 * Solo se emiten los activos; al verlos se desactivan.
 */
export interface TvShow {
  readonly kind: string;
  readonly active: boolean;
  readonly data: Readonly<Record<string, string | number>>;
}

/** Una página de un programa: el texto (etiqueta del juego) y sus STR_VAR_1..3. */
export interface TvShowPage {
  readonly label: string;
  readonly strVars: readonly string[];
}

/** Lo que necesitan los guiones: los grupos de textos del juego y nombres de especie. */
export interface TvShowContext {
  readonly groups: Readonly<Record<string, readonly string[]>>;
  readonly speciesName: (speciesId: string) => string;
}

/** Huecos que caben en la tele (TV_SHOWS_COUNT - 1: el último es el de mezcla de registros). */
export const TV_SHOW_SLOTS = 24;

/**
 * Valor de un carácter en la codificación del juego (charmap.txt): la suma de un nombre
 * decide algunos guiones. Letras A-Z 0xBB…, a-z 0xD5…, dígitos 0xA1…, espacio 0x00.
 */
const gameCharCode = (c: string): number => {
  const code = c.charCodeAt(0);
  if (c >= 'A' && c <= 'Z') return 0xbb + (code - 65);
  if (c >= 'a' && c <= 'z') return 0xd5 + (code - 97);
  if (c >= '0' && c <= '9') return 0xa1 + (code - 48);
  if (c === ' ') return 0x00;
  if (c === 'é') return 0x1b;
  return code & 0xff;
};

/** El Evaluanombres (DoTVShowTheNameRaterShow de tv.c): las páginas que llega a mostrar. */
const nameRaterShow = (show: TvShow, _player: PlayerState, ctx: TvShowContext): TvShowPage[] => {
  const group = ctx.groups['sTVNameRaterTextGroup'] ?? [];
  const trainer = String(show.data['trainerName'] ?? '');
  const nickname = String(show.data['nickname'] ?? '');
  const species = ctx.speciesName(String(show.data['species'] ?? ''));
  const random = Number(show.data['random'] ?? 0);
  const page = (i: number, strVars: string[]): TvShowPage => ({ label: group[i] ?? '', strVars });
  const opening = [trainer, species, nickname];
  // GetRandomNameRaterStateFromName: suma de las letras del mote & 7, +1.
  const reading = ([...nickname].reduce((sum, c) => sum + gameCharCode(c), 0) & 7) + 1;
  return [
    page(0, opening),
    page(reading, opening),
    // Primera y segunda letra del mote (GetNicknameSubstring).
    page(9 + random, [nickname, [...nickname][0] ?? '', [...nickname][1] ?? '']),
    page(18, [nickname, [...nickname][0] ?? '', [...nickname][1] ?? '']),
  ].filter((p) => p.label);
};

/** Programas que sabe emitir el motor: tipo -> páginas del guion. Cada fase añade los suyos. */
export const TV_SHOW_SCRIPTS: Record<string, (show: TvShow, player: PlayerState, ctx: TvShowContext) => readonly TvShowPage[]> = {
  name_rater_show: nameRaterShow,
};

export const tvShowPages = (show: TvShow, player: PlayerState, ctx: TvShowContext): readonly TvShowPage[] =>
  TV_SHOW_SCRIPTS[show.kind]?.(show, player, ctx) ?? [];

/** Guarda un programa nuevo (en un hueco libre o en el del programa inactivo más antiguo). */
export const addTvShow = (shows: readonly TvShow[], show: TvShow): TvShow[] => {
  const next = [...shows, show];
  while (next.length > TV_SHOW_SLOTS) {
    const old = next.findIndex((s) => !s.active);
    next.splice(old >= 0 ? old : 0, 1);
  }
  return next;
};

/**
 * GetRandomActiveShowIdx: empieza en un programa al azar y busca hacia atrás
 * uno activo que se sepa emitir. null si no hay ninguno.
 */
export const activeShowIndex = (shows: readonly TvShow[], random: (n: number) => number): number | null => {
  if (shows.length === 0) return null;
  const start = random(shows.length);
  for (let k = 0; k < shows.length; k++) {
    const j = (start - k + shows.length) % shows.length;
    const show = shows[j];
    if (show?.active && TV_SHOW_SCRIPTS[show.kind]) return j;
  }
  return null;
};
