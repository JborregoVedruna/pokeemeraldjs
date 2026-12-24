import type { BardVoiceData } from '../npc/BardSong';
import type { PlayerState } from '../player/PlayerState';

/** Una palabra del sistema de frases: (grupo << maskBits) | índice. */
export type EasyChatWord = number;
/** Hueco vacío de una frase (EC_EMPTY_WORD). */
export const EC_EMPTY_WORD: EasyChatWord = 0xffff;

export interface EasyChatGroup {
  readonly id: number;
  /** Nombre interno (pokemon, trainer, trendy_saying…) y el que ve el jugador. */
  readonly key: string;
  readonly name: string;
  readonly words: readonly { readonly word: EasyChatWord; readonly text: string; readonly speciesId?: string }[];
}

/** Pantalla de un tipo (EASY_CHAT_TYPE_*): cuántas palabras, en cuántas columnas y su título. */
export interface EasyChatScreen {
  readonly words: number;
  readonly columns: number;
  readonly title: string;
}

/** Datos del sistema de frases (data/easy_chat.json). */
export interface EasyChatData {
  /** Los fonemas con que canta cada palabra el bardo. */
  readonly bard?: BardVoiceData;
  readonly maskBits: number;
  readonly groups: readonly EasyChatGroup[];
  readonly screens: Readonly<Record<string, EasyChatScreen>>;
  /** Frase que activa el Regalo Misterioso en el cuestionario de las tiendas. */
  readonly mysteryGiftPhrase: readonly EasyChatWord[];
}

/** Reglas de desbloqueo de los grupos (IsEasyChatGroupUnlocked), del juego. */
export interface EasyChatRules {
  /** Grupo -> flag que lo desbloquea. */
  readonly groupFlags: Readonly<Record<string, string>>;
  /** Grupos de Pokémon: solo los vistos; el nacional, además, con la Pokédex nacional. */
  readonly seenGroups: readonly string[];
  readonly nationalGroup: string;
  /** Grupo de frases de moda: cada palabra se desbloquea por separado. */
  readonly trendyGroup: string;
}

/** El texto de una palabra del chat fácil (CopyEasyChatWord); la vacía no tiene. */
export const wordText = (data: EasyChatData, word: EasyChatWord): string => {
  if (word === EC_EMPTY_WORD) return '';
  const group = data.groups.find((g) => g.id === word >> data.maskBits);
  return group?.words.find((w) => w.word === word)?.text ?? '';
};

/** Frase en texto (ConvertEasyChatWordsToString): palabras separadas por espacios, saltando huecos. */
export const phraseText = (data: EasyChatData, words: readonly EasyChatWord[]): string =>
  words.map((w) => wordText(data, w)).filter(Boolean).join(' ');

/** Grupos y palabras que el jugador puede usar ahora. */
export const availableGroups = (
  data: EasyChatData,
  rules: EasyChatRules,
  player: PlayerState,
  nationalDexFlag: string,
): EasyChatGroup[] => {
  const seen = new Set(player.data.pokedex.seen as readonly string[]);
  const trendy = new Set(player.data.easyChat?.trendyUnlocked ?? []);
  return data.groups
    .filter((g) => {
      const flag = rules.groupFlags[g.key];
      if (flag && !player.hasFlag(flag)) return false;
      if (g.key === rules.nationalGroup && !(nationalDexFlag && player.hasFlag(nationalDexFlag))) return false;
      return true;
    })
    .map((g) => {
      if (rules.seenGroups.includes(g.key)) return { ...g, words: g.words.filter((w) => w.speciesId && seen.has(w.speciesId)) };
      if (g.key === rules.trendyGroup) return { ...g, words: g.words.filter((w) => trendy.has(w.word)) };
      return g;
    })
    .filter((g) => g.words.length > 0);
};

/** ¿Son la misma frase, palabra por palabra? */
export const samePhrase = (a: readonly EasyChatWord[], b: readonly EasyChatWord[]): boolean =>
  a.length === b.length && a.every((w, i) => w === b[i]);
