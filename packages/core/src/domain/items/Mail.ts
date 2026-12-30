/**
 * Cartas (mail.c, struct Mail): el mensaje de 9 palabras del sistema de frases, quién la escribió y el Pokémon que la
 * llevaba (su icono sale en algunas cartas). Una carta va con el Pokémon que la lleva o en el BUZÓN del PC.
 */
export interface MailMessage {
  /** Objeto de la carta (orange_mail…). */
  readonly itemId: string;
  /** Las palabras (números del sistema de frases; EC_EMPTY_WORD = hueco vacío). */
  readonly words: readonly number[];
  /** La clave de un mensaje ya escrito, en lugar de las palabras (la carta que trae un Pokémon prestado). */
  readonly letter?: string;
  readonly author: string;
  readonly authorId: number;
  /** Especie del Pokémon al que se dio la carta. */
  readonly species: string;
}

/** Cartas del juego y el BUZÓN del PC. */
export interface MailConfig {
  /** Objetos que son cartas (ITEM_*_MAIL). */
  readonly items: readonly string[];
  /** Palabras de una carta (MAIL_WORDS_COUNT). */
  readonly words: number;
  /** Cartas que caben en el BUZÓN del PC (MAIL_COUNT - PARTY_SIZE). */
  readonly pcSlots: number;
  /** Pantalla del sistema de frases para escribirlas (EASY_CHAT_TYPE_MAIL). */
  readonly easyChatType: number;
}

/** ¿Es una carta? (ItemIsMail). */
export const isMailItem = (config: MailConfig | undefined, itemId: string | null | undefined): boolean => !!itemId && !!config?.items.includes(itemId);
