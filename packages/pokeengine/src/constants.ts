/** Resolución nativa de GBA y tamaño de metatile. */
export const SCREEN_WIDTH = 240;
export const SCREEN_HEIGHT = 160;
export const TILE_SIZE = 16;

/** Duración de un paso andando / corriendo (16 y 8 frames a 60 fps en el original). */
export const WALK_STEP_MS = 266;
export const RUN_STEP_MS = 133;

export const SCENE_KEYS = {
  boot: 'BootScene',
  overworld: 'OverworldScene',
  battle: 'BattleScene',
  menu: 'MenuScene',
  evolution: 'EvolutionScene',
  help: 'HelpScene',
  recap: 'RecapScene',
} as const;
export type SceneKey = (typeof SCENE_KEYS)[keyof typeof SCENE_KEYS];

/** Claves del registry de Phaser usadas para inyectar dependencias en las escenas. */
export const REGISTRY_KEYS = {
  commandBus: 'pokejs.commandBus',
  assetsBaseUrl: 'pokejs.assetsBaseUrl',
  catalog: 'pokejs.catalog',
  pad: 'pokejs.pad',
  /** IAudioPort: las escenas lanzan los efectos al animar (golpes, Poké Ball…). */
  audio: 'pokejs.audio',
  /** GameApplication: los menús del canvas leen la partida y envían comandos. */
  app: 'pokejs.app',
  /** GameDefinition: lo propio del juego (título, profesor, inicial…). */
  game: 'pokejs.game',
  /** HelpDesk: en qué pantalla se está, para la ayuda de L y R. */
  help: 'pokejs.help',
} as const;

/** Duración de un giro en el sitio y del "andar contra la pared". */
export const TURN_MS = 100;

/** Capas de profundidad: suelo < personajes (ordenados por Y) < capa superior del mapa < interfaz. */
export const DEPTH = {
  ground: 0,
  actors: 100,
  overhead: 10_000,
  ui: 20_000,
} as const;

/** Aviso (de `game.events`) para callar la lluvia del mapa (true) o que vuelva a sonar (false). */
export const QUIET_WEATHER = 'pokejs.quietWeather';
