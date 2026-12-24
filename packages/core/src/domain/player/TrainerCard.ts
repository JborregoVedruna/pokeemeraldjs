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
