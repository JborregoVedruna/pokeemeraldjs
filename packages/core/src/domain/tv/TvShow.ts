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

/** Una página de un programa: el texto (etiqueta del juego) y sus STR_VAR_1..3, o un texto ya hecho (la frase del jugador). */
export interface TvShowPage {
  readonly label: string;
  readonly strVars: readonly string[];
  readonly text?: string;
}

/** Lo que necesitan los guiones: los grupos de textos del juego y nombres de especie. */
export interface TvShowContext {
  readonly groups: Readonly<Record<string, readonly string[]>>;
  readonly speciesName: (speciesId: string) => string;
  /** Random() % n del original (los guiones eligen al azar qué páginas salen). */
  readonly random?: (n: number) => number;
  /** Una palabra del sistema de frases (CopyEasyChatWord). */
  readonly word?: (word: number) => string;
  /** gStdStrings[n] (categorías y rangos de concurso…). */
  readonly stdString?: (n: number) => string;
  /** Nombre de un movimiento. */
  readonly moveName?: (moveId: string) => string;
}

/** Las palabras de un programa (guardadas como "w0,w1,…"). */
export const showWords = (show: TvShow): number[] => String(show.data['words'] ?? '').split(',').filter((w) => w !== '').map(Number);

const EMPTY_WORD = 0xffff;

/** ConvertEasyChatWordsToString(words, columnas, filas): cada fila en su línea, sin los huecos. */
const phrase = (words: readonly number[], ctx: TvShowContext, columns: number, rows: number): string =>
  Array.from({ length: rows }, (_, r) => words.slice(r * columns, r * columns + columns).filter((w) => w !== EMPTY_WORD).map((w) => ctx.word?.(w) ?? '').filter(Boolean).join(' ')).join('\n');

/** GetRandomWordFromShow: desde una palabra al azar, la primera que no está vacía (de las 6 del programa). */
const randomWord = (words: readonly number[], ctx: TvShowContext): string => {
  const slots = Array.from({ length: 6 }, (_, i) => words[i] ?? EMPTY_WORD);
  if (slots.every((w) => w === EMPTY_WORD)) return '';
  let i = (ctx.random ?? (() => 0))(6);
  while (slots[i % 6] === EMPTY_WORD) i++;
  return ctx.word?.(slots[i % 6] ?? EMPTY_WORD) ?? '';
};

/** La carta al club de fans (DoTVShowPokemonFanClubLetter): la frase una o dos veces, comentarios y una nota de 70 a 100. */
const fanClubLetterShow = (show: TvShow, _player: PlayerState, ctx: TvShowContext): TvShowPage[] => {
  const group = ctx.groups['sTVFanClubTextGroup'] ?? [];
  const rnd = ctx.random ?? (() => 0);
  const words = showWords(show);
  const vars = [String(show.data['playerName'] ?? ''), ctx.speciesName(String(show.data['species'] ?? '')), ''];
  const pages: TvShowPage[] = [];
  const page = (i: number): void => void pages.push({ label: group[i] ?? '', strVars: [...vars] });
  const letter = (): void => void pages.push({ label: '', strVars: [...vars], text: phrase(words, ctx, 2, 2) });
  page(0);
  letter();
  page(1);
  const r = rnd(4) + 1;
  let state = r === 1 ? 2 : r + 2;
  if (state === 2) {
    page(2);
    letter();
    page(3);
    state = 3 + rnd(3) + 1;
  }
  vars[2] = randomWord(words, ctx);
  page(state);
  vars[2] = String(rnd(0x1f) + 0x46);
  page(7);
  return pages.filter((p) => p.label || p.text);
};

/** Lo que pasó hace poco (DoTVShowRecentHappenings): la frase y uno de tres comentarios. */
const recentHappeningsShow = (show: TvShow, _player: PlayerState, ctx: TvShowContext): TvShowPage[] => {
  const group = ctx.groups['sTVRecentHappeninssTextGroup'] ?? [];
  const words = showWords(show);
  const vars = [String(show.data['playerName'] ?? ''), '', randomWord(words, ctx)];
  const state = 1 + (ctx.random ?? (() => 0))(3) + 1;
  return [
    { label: group[0] ?? '', strVars: vars },
    { label: '', strVars: vars, text: phrase(words, ctx, 2, 2) },
    { label: group[1] ?? '', strVars: vars },
    { label: group[state] ?? '', strVars: vars },
    { label: group[5] ?? '', strVars: vars },
  ].filter((p) => p.label || p.text);
};

/** Opiniones del club de fans (DoTVShowPokemonFanClubOpinions): la pregunta que se hizo y las dos respuestas. */
const fanClubOpinionsShow = (show: TvShow, _player: PlayerState, ctx: TvShowContext): TvShowPage[] => {
  const group = ctx.groups['sTVFanClubOpinionsTextGroup'] ?? [];
  const words = showWords(show);
  const name = String(show.data['playerName'] ?? '');
  const species = ctx.speciesName(String(show.data['species'] ?? ''));
  const asked = Number(show.data['questionAsked'] ?? 0);
  return [
    { label: group[0] ?? '', strVars: [name, species, String(show.data['nickname'] ?? '') || species] },
    { label: group[asked + 1] ?? '', strVars: [name, species, ctx.word?.(words[0] ?? EMPTY_WORD) ?? ''] },
    { label: group[4] ?? '', strVars: [name, species, ctx.word?.(words[1] ?? EMPTY_WORD) ?? ''] },
  ].filter((p) => p.label);
};

/**
 * La dama de concursos (DoTVShowLilycoveContestLady): el concurso y, según cómo le fue (pokeblockState), si ganó, si
 * perdió o si perdió de mala manera, con el mote de su Pokémon y quién le dio el mejor Pokécubo.
 */
const contestLadyShow = (show: TvShow, _player: PlayerState, ctx: TvShowContext): TvShowPage[] => {
  const group = ctx.groups['sTVLilycoveContestLadyTextGroup'] ?? [];
  const state = String(show.data['pokeblockState'] ?? 'bad');
  const next = state === 'good' ? 1 : state === 'normal' ? 2 : 3;
  const contest = String(show.data['contestName'] ?? '');
  const nickname = String(show.data['nickname'] ?? '');
  const player = next === 3 ? '' : String(show.data['playerName'] ?? '');
  return [
    { label: group[0] ?? '', strVars: [contest, '', ''] },
    { label: group[next] ?? '', strVars: [contest, nickname, player] },
  ].filter((p) => p.label);
};

/**
 * El perfil de "Bravo Trainer" del concurso (DoTVShowBravoTrainerPokemonProfile): el jugador, la categoría y el rango;
 * el Pokémon y su mote (si lo tiene); si ganó o en qué puesto quedó, con la primera palabra; la categoría con la
 * segunda; el movimiento con el que actuó (si hubo) y la despedida.
 */
const bravoTrainerShow = (show: TvShow, _player: PlayerState, ctx: TvShowContext): TvShowPage[] => {
  const group = ctx.groups['sTVBravoTrainerTextGroup'] ?? [];
  const words = showWords(show);
  const d = show.data;
  const player = String(d['playerName'] ?? '');
  const species = ctx.speciesName(String(d['species'] ?? ''));
  const nickname = String(d['nickname'] ?? '');
  const category = ctx.stdString?.(Number(d['category'] ?? 0)) ?? '';
  const rank = ctx.stdString?.(5 + Number(d['rank'] ?? 0)) ?? '';
  const place = Number(d['place'] ?? 3);
  const move = String(d['move'] ?? '');
  const word = (i: number): string => ctx.word?.(words[i] ?? EMPTY_WORD) ?? '';
  const pages: TvShowPage[] = [];
  const page = (i: number, vars: string[]): void => void pages.push({ label: group[i] ?? '', strVars: vars });
  page(0, [player, category, rank]);
  if (species === nickname) page(8, [species, category, rank]);
  else page(1, [species, nickname, category]);
  page(2, [player, nickname, category]);
  page(place === 0 ? 3 : 4, [player, word(0), String(place + 1)]);
  page(5, [player, category, word(1)]);
  if (move) page(6, [species, ctx.moveName?.(move) ?? move, word(1)]);
  page(7, [player, species, word(1)]);
  return pages.filter((p) => p.label);
};

/**
 * El programa de la Torre (DoTVShowBravoTrainerBattleTower): la entrada; si llegó al final del desafío, el nivel y los
 * combates, y ganó o perdió el último; si no, contra quién perdió; lo satisfecho que quedó, su palabra y la despedida.
 */
const bravoTowerShow = (show: TvShow, _player: PlayerState, ctx: TvShowContext): TvShowPage[] => {
  const group = ctx.groups['sTVBravoTrainerBattleTowerTextGroup'] ?? [];
  const d = show.data;
  const player = String(d['playerName'] ?? '');
  const opponent = String(d['opponentName'] ?? '');
  const species = ctx.speciesName(String(d['species'] ?? ''));
  const defeated = ctx.speciesName(String(d['defeatedSpecies'] ?? ''));
  const fights = Number(d['numFights'] ?? 0);
  const satisfied = Number(d['response'] ?? 0) === 0;
  const word = ctx.word?.(showWords(show)[0] ?? EMPTY_WORD) ?? '';
  const pages: TvShowPage[] = [];
  const page = (i: number, vars: string[]): void => void pages.push({ label: group[i] ?? '', strVars: vars });
  // BRAVOTOWER_STATE_*: 0 entrada, 1 récord, 2 perdió, 3 ganó, 4 perdió el último, 5/6 satisfecho o no, 11 respuesta,
  // 12/13 su palabra, 14 despedida.
  page(0, [player, species, '']);
  if (fights >= 7) {
    page(1, [String(d['levelText'] ?? ''), String(fights), '']);
    page(Number(d['won'] ?? 0) === 1 ? 3 : 4, [opponent, defeated, '']);
  } else {
    page(2, [opponent, String(fights + 1), '']);
  }
  page(satisfied ? 5 : 6, [opponent, '', '']);
  page(11, [word, '', '']);
  page(satisfied ? 12 : 13, [word, player, opponent]);
  page(14, [player, species, '']);
  return pages.filter((p) => p.label);
};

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

/** Noticias del brote masivo (DoTVShowPokemonNewsMassOutbreak): la ruta y la especie. */
const massOutbreakShow = (show: TvShow, _player: PlayerState, ctx: TvShowContext): TvShowPage[] => {
  const label = ctx.groups['sTVMassOutbreakTextGroup']?.[0] ?? '';
  return label ? [{ label, strVars: [String(show.data['mapName'] ?? ''), ctx.speciesName(String(show.data['species'] ?? '')), ''] }] : [];
};

/** Programas que sabe emitir el motor: tipo -> páginas del guion. Cada fase añade los suyos. */
export const TV_SHOW_SCRIPTS: Record<string, (show: TvShow, player: PlayerState, ctx: TvShowContext) => readonly TvShowPage[]> = {
  name_rater_show: nameRaterShow,
  fan_club_letter: fanClubLetterShow,
  recent_happenings: recentHappeningsShow,
  pkmn_fan_club_opinions: fanClubOpinionsShow,
  lilycove_contest_lady: contestLadyShow,
  bravo_trainer_pokemon_profile: bravoTrainerShow,
  bravo_trainer_battle_tower_profile: bravoTowerShow,
  mass_outbreak: massOutbreakShow,
};

/** Las páginas que cuenta un programa de televisión, según su clase. */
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
export const activeShowIndex = (shows: readonly TvShow[], random: (n: number) => number, ready: (show: TvShow) => boolean = () => true): number | null => {
  if (shows.length === 0) return null;
  const start = random(shows.length);
  for (let k = 0; k < shows.length; k++) {
    const j = (start - k + shows.length) % shows.length;
    const show = shows[j];
    if (show?.active && TV_SHOW_SCRIPTS[show.kind] && ready(show)) return j;
  }
  return null;
};
