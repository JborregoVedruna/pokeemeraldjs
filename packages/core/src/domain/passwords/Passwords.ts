import { wordText, type EasyChatData, type EasyChatGroup, type EasyChatWord } from '../easychat/EasyChat';

/**
 * Contraseñas de cuatro palabras del chat fácil que dan un premio (primo_password.c): dentro van el premio y el número del
 * entrenador, así que las de una partida no valen en otra.
 */
export interface PasswordRules {
  /** Los grupos del chat fácil con cuyas palabras se escriben. Entre todos tienen que sumar 256 al menos. */
  readonly groups: readonly string[];
  /** La clave del título de la pantalla en la que se escriben. */
  readonly title: string;
  /** La clave de lo que se dice al pedir una en EVENTOS (dónde se escribe), con sus palabras de dos en dos (`{first}` y `{second}`), y de lo que se dice si aún no hay partida. */
  readonly hint: string;
  readonly noSave: string;
  /** La clave del nombre de cada premio, por su número. */
  readonly rewards: readonly string[];
}

/** Cuántas palabras tiene una contraseña, y lo que hace falta para poder escribirlas todas. */
export const PASSWORD_WORDS = 4;
export const PASSWORD_BANK = 256;
/** Lo que va delante del premio, para saber que la contraseña es buena. */
const MARK = 6;
/** Cuánto se giran los cuatro bytes. */
const SPIN = 5;

/** Gira unos bytes seguidos hacia la derecha, de bit en bit (PrimoPassword_RotateBitsRight); en negativo, hacia la izquierda. */
const rotate = (bytes: readonly number[], amount: number): number[] => {
  const bits = bytes.flatMap((byte) => Array.from({ length: 8 }, (_, i) => (byte >> (7 - i)) & 1));
  const turned = bits.map((_, i) => bits[(((i - amount) % bits.length) + bits.length) % bits.length] ?? 0);
  return bytes.map((_, i) => turned.slice(i * 8, i * 8 + 8).reduce((byte, bit) => byte * 2 + bit, 0));
};
/** Con qué se tapan los tres primeros bytes: los cuatro bits de arriba de la clave, dos veces. */
const maskOf = (key: number): number => (key >> 4) | (key & 0xf0);
/** La comprobación de unos datos. */
const checkOf = (head: number, high: number, low: number): number => ((head + high) * low) & 0xff;

/** Qué palabras, por su lugar en una lista de `count`, dan ese premio a ese entrenador. */
export const encodePassword = (reward: number, trainerId: number, count: number): number[] => {
  const [head, high, low] = [(MARK << 4) | reward, (trainerId >> 8) & 0xff, trainerId & 0xff];
  const key = checkOf(head, high, low);
  // Al revés que al leerla: se mezcla, se gira, se tapa y se vuelve a girar con la clave detrás.
  const hidden = rotate([head, high ^ head, low ^ head], -(key & 0xf)).map((byte) => byte ^ maskOf(key));
  const steps = rotate([...hidden, key], -SPIN);
  // Cada palabra dice lo lejos que está de la anterior.
  let at = 0;
  return steps.map((step) => (at = (at + step) % count));
};

/** El premio que da una contraseña a ese entrenador, o `null` si no vale (PrimoPassword_DecodeWallpaper y _DecodeCheck2). */
export const decodePassword = (places: readonly number[], trainerId: number, count: number): number | null => {
  const steps = places.map((place, i) => (i === 0 ? place : (place - (places[i - 1] ?? 0) + count) % count));
  // Una palabra que no está en la lista, o demasiado lejos de la anterior.
  if (places.length !== PASSWORD_WORDS || places.some((place) => place < 0) || steps.some((step) => step > 0xff)) return null;
  const [a = 0, b = 0, c = 0, key = 0] = rotate(steps, SPIN);
  const [head = 0, mixedHigh = 0, mixedLow = 0] = rotate([a, b, c].map((byte) => byte ^ maskOf(key)), key & 0xf);
  const [high, low] = [mixedHigh ^ head, mixedLow ^ head];
  const good = high * 256 + low === (trainerId & 0xffff) && head >> 4 === MARK && key === checkOf(head, high, low);
  return good ? head & 0xf : null;
};

/** Los grupos con los que se escriben las contraseñas de un juego. */
export const passwordGroups = (rules: PasswordRules, data: EasyChatData): EasyChatGroup[] => data.groups.filter(({ key }) => rules.groups.includes(key));

/** Las palabras que valen, sin repetir: hay algunas en varios grupos, y da igual en cuál se elijan. */
export const passwordBank = (rules: PasswordRules, data: EasyChatData): string[] =>
  [...new Set(passwordGroups(rules, data).flatMap(({ words }) => words.map(({ text }) => text)))];

/** Las palabras de la contraseña de un premio para ese entrenador. */
export const passwordPhrase = (rules: PasswordRules, data: EasyChatData, reward: number, trainerId: number): string[] => {
  const bank = passwordBank(rules, data);
  return encodePassword(reward, trainerId, bank.length).map((place) => bank[place] ?? '');
};

/** El premio de unas palabras escritas, o `null`. */
export const passwordReward = (rules: PasswordRules, data: EasyChatData, words: readonly EasyChatWord[], trainerId: number): number | null => {
  const bank = passwordBank(rules, data);
  return decodePassword(words.map((word) => bank.indexOf(wordText(data, word))), trainerId, bank.length);
};
