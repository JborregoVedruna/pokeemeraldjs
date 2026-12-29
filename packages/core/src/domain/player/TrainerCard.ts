import { CONTEST_CATEGORIES } from '../contest/ContestEngine';
import { MUSEUM_CONTEST_WINNERS_START } from '../contest/ContestWinner';
import type { GameConfig } from '../config/GameConfig';
import type { PokedexSummary } from '../pokedex/Pokedex';
import type { PlayerState } from './PlayerState';

/** El número que se guarda de un huevo en las fotos de la ficha. */
export const CARD_PHOTO_EGG = 0xffff;

/**
 * Estrellas de la ficha de entrenador (CountPlayerTrainerStars de trainer_card.c), hasta cuatro: entrar en el Salón de la
 * Fama (`config.trainerCard.starFlags`), la Pokédex regional completa, los cinco cuadros del museo y todos los símbolos
 * del Frente. O, según el juego, la Pokédex nacional completa y los récords de los minijuegos.
 */
export const trainerStars = (player: PlayerState, config: GameConfig, dex: PokedexSummary): number => {
  const symbols = config.frontier?.symbolFlags?.flat().filter(Boolean) ?? [];
  const paintings = (player.data.contestWinners ?? []).slice(MUSEUM_CONTEST_WINNERS_START).filter((w) => w?.species).length;
  const records = Object.entries(config.trainerCard.recordStar ?? {});
  return [
    ...config.trainerCard.starFlags.map((f) => player.hasFlag(f)),
    dex.regionalComplete,
    ...(config.trainerCard.nationalStar ? [dex.nationalComplete] : []),
    records.length > 0 && records.every(([id, least]) => (player.data.minigameRecords?.[id] ?? 0) >= least),
    paintings >= CONTEST_CATEGORIES.length,
    symbols.length > 0 && symbols.every((f) => player.hasFlag(f)),
  ].filter(Boolean).length;
};

/** Cuántas medallas caben a la vez en la ficha. */
const BADGES_PER_PAGE = 8;

/** Las flags de todas las medallas que se enseñan y se cuentan, en orden. */
export const cardBadges = (config: Pick<GameConfig, 'flags' | 'trainerCard'>): readonly string[] => config.trainerCard.badges ?? config.flags.badges;

/** Cuántas medallas se tienen. */
export const badgeCount = (player: Pick<PlayerState, 'hasFlag'>, config: Pick<GameConfig, 'flags' | 'trainerCard'>): number =>
  cardBadges(config).filter((flag) => player.hasFlag(flag)).length;

/**
 * Las medallas de la ficha por páginas de ocho: de cada una, si se tiene. La primera sale siempre; las demás, cuando se consigue alguna de ellas
 * (como las de la segunda región en HeartGold).
 */
export const badgePages = (player: Pick<PlayerState, 'hasFlag'>, config: Pick<GameConfig, 'flags' | 'trainerCard'>): { readonly first: number; readonly owned: readonly boolean[] }[] => {
  const all = cardBadges(config).map((flag) => player.hasFlag(flag));
  // `first`: el número de la primera medalla de la página, que es también su sitio en la hoja de dibujos.
  const pages = Array.from({ length: Math.max(1, Math.ceil(all.length / BADGES_PER_PAGE)) }, (_, i) => ({ first: i * BADGES_PER_PAGE, owned: all.slice(i * BADGES_PER_PAGE, (i + 1) * BADGES_PER_PAGE) }));
  return pages.filter(({ first, owned }) => first === 0 || owned.some(Boolean));
};
