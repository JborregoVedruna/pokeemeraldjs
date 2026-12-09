import type { GameConfig } from '../config/GameConfig';
import type { EasyChatWord } from '../easychat/EasyChat';

/**
 * Personaje que cambia de papel según el ID del jugador (en Esmeralda, el anciano del Centro Pokémon de
 * Mauville: mauville_old_man.c). Los papeles son funcionalidades del motor; lo de cada juego (la canción por
 * defecto, los adornos del comerciante, las historias, las frases de Giddy y qué `special` de sus scripts
 * hace cada acción) llega en `GameConfig.rotatingNpc`.
 */

/** Los papeles, en el orden de sus constantes (MAUVILLE_MAN_* en Esmeralda). */
export const ROTATING_NPC_ROLES = ['bard', 'hipster', 'trader', 'storyteller', 'giddy'] as const;
export type RotatingNpcRole = (typeof ROTATING_NPC_ROLES)[number];

/** Lo que los scripts pueden pedirle (cada juego asocia sus `special` a estas acciones). */
export type RotatingNpcAction =
  | 'current_role'
  | 'bard_song_changed' | 'bard_play_song' | 'bard_save_lyrics'
  | 'hipster_taught_word' | 'hipster_teach_word' | 'hipster_set_taught'
  | 'trader_traded' | 'trader_pick_offer' | 'trader_player_has_none' | 'trader_pick_own' | 'trader_category_full' | 'trader_trade'
  | 'storyteller_free_slot' | 'storyteller_recorded' | 'storyteller_pick_story' | 'storyteller_tell' | 'storyteller_update' | 'storyteller_record_random'
  | 'giddy_another_tale' | 'giddy_line';

/** Estado guardado del personaje (union OldMan de global.h en Esmeralda). */
export interface RotatingNpcState {
  readonly kind: RotatingNpcRole;
  /** Bardo: letra actual (6 palabras del sistema de frases), la nueva que se está escribiendo y si ya la cambió. */
  readonly lyrics?: readonly EasyChatWord[];
  readonly newLyrics?: readonly EasyChatWord[];
  readonly songChanged?: boolean;
  /** Hipster: si ya enseñó una palabra. */
  readonly taughtWord?: boolean;
  /** Comerciante: sus cuatro adornos (y de quién eran) y si ya se intercambió. */
  readonly traderItems?: readonly { readonly name: string; readonly decoration: string }[];
  readonly traded?: boolean;
  /** Cuentacuentos: historias guardadas (estadística, valor y entrenador) y si ya grabó una hoy. */
  readonly tales?: readonly { readonly stat: string; readonly value: number; readonly trainer: string }[];
  readonly recorded?: boolean;
  /** Giddy: cuántas frases lleva, las palabras al azar (null = pregunta fija) y el orden de las preguntas. */
  readonly taleCounter?: number;
  readonly randomWords?: readonly (EasyChatWord | null)[];
  readonly questionOrder?: readonly number[];
  readonly questionNum?: number;
}

/** SetMauvilleOldMan: el papel sale de la última cifra de los 16 bits bajos del ID del jugador. */
export const rotatingNpcRoleFor = (trainerId: number): RotatingNpcRole => ROTATING_NPC_ROLES[Math.floor(((trainerId & 0xffff) % 10) / 2)] ?? 'bard';

/** El personaje recién llegado, con los datos por defecto de su papel (SetupBard, TraderSetup…). */
export const newRotatingNpc = (trainerId: number, config: GameConfig['rotatingNpc']): RotatingNpcState => {
  const kind = rotatingNpcRoleFor(trainerId);
  switch (kind) {
    case 'bard':
      return { kind, lyrics: [...config.bardLyrics], songChanged: false };
    case 'hipster':
      return { kind, taughtWord: false };
    case 'trader':
      return { kind, traderItems: config.traderItems.map((t) => ({ ...t })), traded: false };
    case 'storyteller':
      return { kind, tales: [], recorded: false };
    case 'giddy':
      return { kind, taleCounter: 0 };
  }
};

/** ResetMauvilleOldManFlag (cada día): puede volver a cantar, enseñar, intercambiar o grabar. */
export const resetRotatingNpcDaily = (man: RotatingNpcState): RotatingNpcState => {
  switch (man.kind) {
    case 'bard':
      return { ...man, songChanged: false };
    case 'hipster':
      return { ...man, taughtWord: false };
    case 'trader':
      return { ...man, traded: false };
    case 'storyteller':
      return { ...man, recorded: false };
    default:
      return man;
  }
};

/** Letra de la canción en dos estrofas de tres palabras (PrepareSongText): "a b\nc". */
export const bardSongPages = (words: readonly string[]): string[] => [0, 3].map((i) => `${words[i] ?? ''} ${words[i + 1] ?? ''}\n${words[i + 2] ?? ''}`);
