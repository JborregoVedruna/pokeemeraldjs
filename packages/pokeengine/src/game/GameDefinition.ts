import type Phaser from 'phaser';
import type { MenuContext } from '../menus/ui';
import type { ScreenFade } from '../menus/screenFx';
import type { CreditsView, CustomAi } from '@pokejs/core';
import type { ProfessorIntroData } from '../menus/ProfessorIntro';
import type { NewGameProfile } from '../menus/TitleScreen';
import type { StarterScreenData } from '../menus/StarterScreen';

/**
 * Lo propio de un juego concreto que se le pasa al motor (`createPhaserGame({ game })`). El motor tiene las
 * pantallas y flujos genéricos (título → menú principal → partida nueva, presentación del profesor, elegir
 * inicial…) y cada juego los rellena con lo suyo. Ejemplo completo: `src/emerald/` (Pokémon Esmeralda).
 * Todo es opcional: sin nada, el juego arranca directamente en el menú principal.
 */
export interface GameDefinition {
  /**
   * El nombre con el que se guardan sus partidas, para que dos juegos servidos en la misma web no compartan ranuras. Sin él, las de
   * siempre.
   */
  readonly saves?: string;
  /** Arranque hasta el menú principal. */
  readonly title?: TitleSequence;
  /**
   * Presentación de la partida nueva: el profesor, los personajes que se pueden elegir (con sus sprites y
   * nombres), lo que pregunta y lo que dice. La pinta `runProfessorIntro`.
   */
  readonly professor?: ProfessorIntroData;
  /** La presentación entera de la partida nueva, si no es como la de `professor`. */
  readonly newGame?: (ctx: MenuContext) => Promise<NewGameProfile>;
  /** Dónde y con qué empieza la partida nueva. Sin esto solo se pueden cargar partidas. */
  readonly start?: NewGameStart;
  /** Los créditos del final, si no son los del motor. */
  readonly credits?: (ctx: MenuContext, view: CreditsView) => Promise<void>;
  /** Pantalla de elegir inicial (special ChooseStarter): fondo, Poké Balls y posiciones. */
  readonly starterScreen?: StarterScreenData;
  /**
   * Escenas de la historia a pantalla completa, por su nombre (`GameConfig.specials.storyScene`). `variant`: lo que el script pide de
   * ella. Acaba cuando se vuelve al mapa.
   */
  readonly scenes?: Readonly<Record<string, (ctx: MenuContext, variant: number) => Promise<void>>>;
  /**
   * Cómo decide la IA en combates concretos, por el nombre con el que la pide un guion (`setdynamicaifunc`, `setdynamicswitchaifunc` y
   * `setdynamicmonchoiceaifunc`): cambiar los puntos de cada movimiento, cuándo se retira o a quién saca. Vale para un solo combate.
   */
  readonly battleAi?: Readonly<Record<string, CustomAi>>;
  /**
   * Los dibujos que se enseñan en una exposición (los fósiles del museo de Ciudad Plateada: `kabutops` y `aerodactyl`), por su especie:
   * la dirección de cada imagen, de 64×64. Si falta alguno, se enseña solo su texto.
   */
  readonly exhibits?: Readonly<Record<string, string>>;
  /**
   * Lo que pasa justo después de crear la partida nueva, ya en el mapa (p. ej. el camión de Esmeralda).
   * Puede usar `runOverworldCutscene`. Sin esto, el mapa se muestra sin más.
   */
  readonly afterNewGame?: (game: Phaser.Game) => Promise<void>;
}

/** Dónde y con qué empieza una partida nueva (NewGameInitData). */
export interface NewGameStart {
  readonly mapId: string;
  readonly position: { readonly x: number; readonly y: number };
  readonly facing: 'up' | 'down' | 'left' | 'right';
  /** El dinero con el que empieza (por defecto, 0). */
  readonly money?: number;
  /** Las flags que ya están puestas, además de las de new_game.json. */
  readonly flags?: readonly string[];
}

/**
 * Arranque del juego. El motor repite: `intro` → `screen` → menú principal (CONTINUAR / NUEVA PARTIDA /
 * OPCIONES); si `screen` devuelve 'timeout' (se acabó su música sin pulsar nada), vuelve a `intro`.
 */
export interface TitleSequence {
  /** Lo de antes del título (copyright, película…). Empieza y acaba con `fade` en negro. */
  readonly intro?: (ctx: MenuContext, fade: ScreenFade) => Promise<void>;
  /** Pantalla de título: 'pressed' al pulsar A/START o 'timeout'. Acaba con `fade` cubriendo la pantalla. */
  readonly screen?: (ctx: MenuContext, fade: ScreenFade) => Promise<'pressed' | 'timeout'>;
  /** Color de fondo del menú principal ([r, g, b] de 8 bits). */
  readonly mainMenuBackground?: readonly [number, number, number];
}
