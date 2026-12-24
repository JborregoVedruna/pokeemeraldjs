import type { GameDefinition } from '@pokejs/pokeengine';
import type { EmeraldIntroData } from './EmeraldIntroData';
import { emeraldProfessor } from './EmeraldNewGame';
import { emeraldTitle } from './EmeraldTitle';
import { playTruckSequence } from './EmeraldTruck';
import { runRayquazaScene } from './RayquazaScene';

/**
 * Pokémon Esmeralda hecho con el motor: todo lo propio de Esmeralda que se le pasa. Es también el proyecto de ejemplo de cómo crear
 * un juego: solo usa la API pública de `@pokejs/pokeengine`, y el motor nunca importa de aquí (lo comprueba
 * `pokeengine/test/architecture.test.ts`).
 */
export type { EmeraldIntroData } from './EmeraldIntroData';

/** Los huecos de decoración de los dormitorios, vacíos al empezar (FLAG_DECORATION_1 a _14). */
const EMPTY_DECORATIONS = Array.from({ length: 14 }, (_, i) => `FLAG_DECORATION_${i + 1}`);

/** La definición de Esmeralda a partir de sus datos de presentación (`data/intro.json`). */
export const emeraldGame = (intro: EmeraldIntroData): GameDefinition => ({
  title: emeraldTitle(intro),
  professor: emeraldProfessor(intro),
  ...(intro.starter ? { starterScreen: intro.starter } : {}),
  // NewGameInitData y WarpToTruck: 3000 de dinero, la mochila vacía y en el camión de la mudanza. Desde ahí la historia la llevan los scripts.
  start: { mapId: 'InsideOfTruck', position: { x: 2, y: 2 }, facing: 'down', money: 3000, flags: EMPTY_DECORATIONS },
  // Script_DoRayquazaScene: con VAR_0x8004 a 0, solo la pelea de Groudon y Kyogre.
  scenes: { rayquaza: (ctx, variant) => runRayquazaScene(ctx, variant !== 0) },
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
