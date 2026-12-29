/** De quién es la voz de un texto: un hombre, una mujer, un Pokémon o nadie (carteles y avisos del juego). */
export type Voice = 'male' | 'female' | 'mon' | 'neutral';

/** Los colores de un texto: la letra y su sombra. */
export interface SpeechInk {
  readonly fg: number;
  readonly shadow: number;
}

/** El color del texto según quién habla. Sin esto en la configuración de un juego, todo sale del mismo color. */
export interface SpeechColorsConfig {
  /** La voz de cada dibujo de personaje, por su nombre y por su número (los que se deciden con una variable). */
  readonly voices: Readonly<Record<string, Voice>>;
  /** Las voces por el número que usa la orden `textcolor` de los guiones. */
  readonly codes: readonly Voice[];
  /** El color de cada voz; la que falte sale con el de siempre. */
  readonly inks: Readonly<Partial<Record<Voice, SpeechInk>>>;
}

/** Lo que un guion ha pedido con `textcolor`: la voz de ahora y la de antes (null: la de quien habla). */
export interface SpeechChoice {
  readonly now: Voice | null;
  readonly before: Voice | null;
}

/** El argumento de `textcolor` que vuelve a la voz de antes. */
export const PREVIOUS_VOICE = 'PREVIOUS';

/** Lo que queda tras una orden `textcolor`: un número cambia la voz (uno sin voz, vuelve a la de quien habla) y `PREVIOUS_VOICE` recupera la de antes. */
export const chooseVoice = (config: SpeechColorsConfig, choice: SpeechChoice | undefined, code: string | number | undefined): SpeechChoice =>
  code === PREVIOUS_VOICE
    ? { now: choice?.before ?? null, before: choice?.before ?? null }
    : { now: config.codes[Number(code)] ?? null, before: choice?.now ?? null };

/** El color de lo que se dice: el que ha pedido el guion o, si no, el del personaje con quien se habla. `null`: el de siempre. */
export const speechInk = (config: SpeechColorsConfig, choice: SpeechChoice | undefined, graphics: string | number | null): SpeechInk | null => {
  const voice = choice?.now ?? (graphics === null ? 'neutral' : config.voices[String(graphics)] ?? 'neutral');
  return config.inks[voice] ?? null;
};
