import type { GameDefinition } from '../index';
import type { EmeraldIntroData } from './EmeraldIntroData';
import { emeraldProfessor } from './EmeraldNewGame';
import { emeraldTitle } from './EmeraldTitle';
import { playTruckSequence } from './EmeraldTruck';

/**
 * Pokémon Esmeralda hecho con el motor (core + adapters-phaser): todo lo propio de Esmeralda que se le pasa
 * al motor. Es el proyecto de ejemplo de cómo crear un juego; al acabar la migración será su propio paquete
 * (`pokeemerald`), por eso solo usa la API pública del motor (`../index`) y el motor nunca importa de aquí
 * (lo comprueba `test/architecture.test.ts`).
 */
export type { EmeraldIntroData } from './EmeraldIntroData';

/** La definición de Esmeralda a partir de sus datos de presentación (`data/intro.json`). */
export const emeraldGame = (intro: EmeraldIntroData): GameDefinition => ({
  title: emeraldTitle(intro),
  professor: emeraldProfessor(intro),
  ...(intro.starter ? { starterScreen: intro.starter } : {}),
  afterNewGame: (game) => playTruckSequence(game, intro.truck),
});

/** Carga `intro.json` de `dataBaseUrl` y devuelve la definición; sin datos, el juego arranca sin presentación. */
export const loadEmeraldGame = async (dataBaseUrl: string): Promise<GameDefinition> => {
  try {
    const response = await fetch(`${dataBaseUrl}intro.json`);
    if (!response.ok) return {};
    return emeraldGame((await response.json()) as EmeraldIntroData);
  } catch {
    return {};
  }
};
