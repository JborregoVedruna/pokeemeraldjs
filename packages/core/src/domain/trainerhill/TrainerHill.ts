/**
 * La Colina Entrenador (trainer_hill.c): retos por pisos con dos entrenadores cada uno, contra el reloj. Los datos de
 * cada modo (pisos, entrenadores con sus frases de Easy Chat y sus Pokémon) llegan del juego (trainer_hill.json).
 */

/** Un Pokémon de un entrenador de la Colina (struct BattleTowerPokemon). */
export interface TrainerHillMon {
  readonly speciesId: string;
  readonly heldItemId?: string;
  readonly moves: readonly string[];
  readonly evs: Readonly<Record<string, number>>;
  readonly ivs: Readonly<Record<string, number>>;
  /** Hueco de habilidad (0 o 1) de su especie. */
  readonly abilityNum: number;
  /** De ella sale su naturaleza (personality % 25). */
  readonly personality: number;
  readonly nickname: string;
}

/** Un entrenador de un piso, ya como ficha (clase, retrato, música) y con sus cuatro frases en palabras de Easy Chat. */
export interface TrainerHillTrainerData {
  readonly id: string;
  readonly trainerClass: string;
  readonly name: string;
  readonly gender: 'male' | 'female';
  readonly sprite: string;
  readonly encounterMusic: string | null;
  readonly speech: {
    readonly before: readonly number[];
    readonly win: readonly number[];
    readonly lose: readonly number[];
    readonly after: readonly number[];
  };
  readonly mons: readonly TrainerHillMon[];
}

export interface TrainerHillFloorData {
  readonly trainerNum1: number;
  readonly trainerNum2: number;
  readonly trainers: readonly TrainerHillTrainerData[];
}

export interface TrainerHillModeData {
  readonly mode: string;
  readonly numTrainers: number;
  readonly numFloors: number;
  readonly floors: readonly TrainerHillFloorData[];
}

export interface TrainerHillData {
  readonly modes: readonly TrainerHillModeData[];
  /** sPrizeListSets: dos juegos de listas de seis premios (el primero para menos de 12 minutos). */
  readonly prizeListSets: readonly (readonly (readonly string[])[])[];
  /** HILL_MAX_TIME, en fotogramas. */
  readonly maxTime: number;
  /** El fondo del tablón de tiempos (records_window). */
  readonly recordsWindow?: string | null;
}

/** El reto guardado en la partida (gSaveBlock1Ptr->trainerHill y lo de frontier que usa). */
export interface TrainerHillState {
  readonly mode: number;
  /** Fotogramas acumulados del reto en curso. */
  readonly timer: number;
  /** Tiempo de juego (ms) desde el que corre el reloj, o null si está parado (SetTrainerHillVBlankCounter). */
  readonly runningSince: number | null;
  readonly bestTime: number;
  /** El mejor tiempo de cada modo (trainerHillTimes). */
  readonly times: readonly number[];
  readonly spokeToOwner: boolean;
  readonly checkedFinalTime: boolean;
  readonly receivedPrize: boolean;
  readonly hasLost: boolean;
  readonly savedGame: boolean;
}

/** ResetTrainerHillResults: todos los tiempos al máximo. */
export const initialTrainerHillState = (maxTime: number, modes: number): TrainerHillState => ({
  mode: 0,
  timer: 0,
  runningSince: null,
  bestTime: 0,
  times: Array.from({ length: modes }, () => maxTime),
  spokeToOwner: false,
  checkedFinalTime: false,
  receivedPrize: false,
  hasLost: false,
  savedGame: false,
});

/** Fotogramas que marca el reloj ahora (60 por segundo), sin pasar del máximo. */
export const trainerHillTimer = (state: TrainerHillState, playTimeMs: number, maxTime: number): number => {
  const running = state.runningSince === null ? 0 : Math.floor((Math.max(0, playTimeMs - state.runningSince) * 60) / 1000);
  return Math.min(maxTime, state.timer + running);
};

/** BufferChallengeTime / PrintOnTrainerHillRecordsWindow: minutos, segundos y centésimas (× 168 / 100). */
export const trainerHillTimeParts = (frames: number, maxTime: number): { readonly minutes: number; readonly seconds: number; readonly fraction: number } => {
  let total = Math.min(frames, maxTime);
  const minutes = Math.floor(total / 3600);
  total %= 3600;
  const seconds = Math.floor(total / 60);
  total %= 60;
  return { minutes, seconds, fraction: Math.floor((total * 168) / 100) };
};

/**
 * GetPrizeItemId: el juego de listas sale de la suma de los números de entrenador / 256; la lista, del XOR de sus 5
 * bits bajos (todas si se terminó el juego y hay 8 entrenadores; si no, solo la primera mitad), +1 en el modo experto;
 * el premio, del tiempo (menos de 12, 13, 14, 16, 18 minutos o más).
 */
export const trainerHillPrize = (data: TrainerHillData, modeIndex: number, timer: number, gameClear: boolean, expertMode: number): string | null => {
  const mode = data.modes[modeIndex];
  if (!mode) return null;
  const sets = data.prizeListSets;
  const sum = mode.floors.reduce((s, f) => s + f.trainerNum1 + f.trainerNum2, 0);
  const set = sets[Math.floor(sum / 256) % Math.max(1, sets.length)] ?? [];
  const lists = set.length;
  let xor = 0;
  for (const f of mode.floors) xor ^= (f.trainerNum1 & 0x1f) ^ (f.trainerNum2 & 0x1f);
  const allowTms = gameClear && mode.numTrainers === mode.numFloors * 2;
  let list = xor % (allowTms ? lists : Math.max(1, Math.floor(lists / 2)));
  if (modeIndex === expertMode) list = (list + 1) % lists;
  const minutes = Math.floor(timer / 3600);
  const slot = minutes < 12 ? 0 : minutes < 13 ? 1 : minutes < 14 ? 2 : minutes < 16 ? 3 : minutes < 18 ? 4 : 5;
  return set[list]?.[slot] ?? null;
};

/**
 * FrontierSpeechToString: las seis palabras en dos líneas de tres; si no caben (más de 204 píxeles), en tres de dos con
 * espera tras la segunda. `fits` mide una línea en el texto de la pantalla.
 */
export const trainerHillSpeech = (words: readonly string[], fits: (line: string) => boolean): string[] => {
  const join = (list: readonly string[]): string => list.filter(Boolean).join(' ');
  const wide = [join(words.slice(0, 3)), join(words.slice(3, 6))];
  if (wide.every(fits)) return wide.filter(Boolean);
  return [join(words.slice(0, 2)), join(words.slice(2, 4)), join(words.slice(4, 6))].filter(Boolean);
};
