import type { GameDefinition } from '@pokejs/pokeengine';
import { BLACK, PRESSED, playScreen } from '@pokejs/pokeengine';
import type { FireRedData } from './FireRedData';
import { runOakSpeech } from './OakSpeech';

/**
 * Pokémon Rojo Fuego hecho con el motor, para probar en Kanto lo que solo tiene ese juego: la película, la portada y los
 * créditos (compilados del original, cc/frlgScreensEngine.ts) y la presentación de Oak. Como `pokeemerald`, solo usa la API pública
 * del motor.
 */
export type { FireRedData } from './FireRedData';

/** Las pantallas compiladas, por el orden de HostScreen (cc/glue/frlgScreens.c). */
const ENGINE = 'screens';
const SCREENS = { intro: 0, title: 1, creditsMale: 2, creditsFemale: 3 } as const;
/** El rótulo de cada página de los créditos y los nombres (sTextColor_Header y _Regular). */
const CREDITS_COLORS = { 1: { fg: 0xffffff, shadow: 0x626262 }, 5: { fg: 0xffbd73, shadow: 0x626262 } } as const;

/** Los huecos de decoración de los dormitorios, vacíos al empezar (FLAG_DECORATION_1 a _14). */
const EMPTY_DECORATIONS = Array.from({ length: 14 }, (_, i) => `FLAG_DECORATION_${i + 1}`);

/** Con qué nombre se guardan sus partidas: las suyas, aparte de las de Esmeralda. */
const SAVES = 'firered';

/** La definición de Rojo Fuego a partir de sus datos de presentación (`data/firered.json`). */
export const fireRedGame = (data: FireRedData): GameDefinition => ({
  saves: SAVES,
  title: {
    intro: async (ctx, fade) => {
      fade.set(BLACK, 0);
      await playScreen(ctx, { engine: ENGINE, screen: SCREENS.intro });
      fade.set(BLACK, 1);
    },
    screen: async (ctx, fade) => {
      fade.set(BLACK, 0);
      const end = await playScreen(ctx, { engine: ENGINE, screen: SCREENS.title });
      fade.set(BLACK, 1);
      return end === null || end === PRESSED ? 'pressed' : 'timeout';
    },
    mainMenuBackground: data.mainMenuBackground,
  },
  newGame: (ctx) => runOakSpeech(ctx, data.oak),
  ...(data.exhibits ? { exhibits: data.exhibits } : {}),
  start: { mapId: data.start.mapId, position: { x: data.start.x, y: data.start.y }, facing: data.start.facing, money: 3000, flags: EMPTY_DECORATIONS },
  // Con la fuente de 14 de alto, como en Rojo Fuego: con la de Esmeralda no caben los seis renglones en la banda.
  credits: async (ctx, view) => {
    await playScreen(ctx, { engine: ENGINE, screen: view.gender === 'female' ? SCREENS.creditsFemale : SCREENS.creditsMale, colors: CREDITS_COLORS, font: 'short' });
  },
});

/** Carga `firered.json` de `dataBaseUrl` y devuelve la definición; sin datos, el juego arranca sin presentación. */
export const loadFireRedGame = async (dataBaseUrl: string): Promise<GameDefinition> => {
  try {
    const response = await fetch(`${dataBaseUrl}firered.json`);
    if (!response.ok) return { saves: SAVES };
    return fireRedGame((await response.json()) as FireRedData);
  } catch {
    return { saves: SAVES };
  }
};
