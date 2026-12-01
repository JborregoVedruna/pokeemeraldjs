import type { GameConfig } from '../config/GameConfig';
import type { PokedexSummary } from '../pokedex/Pokedex';
import type { PlayerState } from './PlayerState';

/**
 * Estrellas de la ficha de entrenador (CountPlayerTrainerStars de trainer_card.c):
 * una por cada logro del juego (flags de `config.trainerCard.starFlags`) y otra por
 * completar la Pokédex regional.
 */
export const trainerStars = (player: PlayerState, config: GameConfig, dex: PokedexSummary): number =>
  config.trainerCard.starFlags.filter((f) => player.hasFlag(f)).length + (dex.regionalComplete ? 1 : 0);
