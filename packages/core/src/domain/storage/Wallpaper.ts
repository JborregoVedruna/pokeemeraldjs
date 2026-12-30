/**
 * Fondos de las cajas del PC y el fondo de Walda (walda_phrase.c reimplementado).
 *
 * Walda (Rustboro) se ríe con frases de `length` letras hechas solo con las letras de
 * `letters`: cada letra aporta 5 bits a 9 bytes de datos; si los bits sobrantes cuadran y
 * los dos bytes de control coinciden con el ID del jugador, la frase da un fondo propio
 * (colores, icono y dibujo) para las cajas: el grupo "FRIENDS".
 */

export interface WallpaperRules {
  /** Grupos de fondos del menú (SCENERY 1…) con los fondos de cada uno, en orden de id. */
  readonly sets: readonly { readonly name: string; readonly wallpapers: readonly string[] }[];
  /** Nombre del grupo del fondo de Walda. */
  readonly friendsName: string;
  /** Fondos que se consiguen de uno en uno, y cómo se llama su grupo. */
  readonly bonus?: { readonly name: string; readonly wallpapers: readonly string[] };
  readonly walda: {
    /** Las 32 letras válidas (índice = valor de 5 bits). */
    readonly letters: string;
    readonly length: number;
    /** Frase que se queda si se deja en blanco la primera vez. */
    readonly defaultPhrase: string;
  };
}

export interface WaldaState {
  readonly phrase: string;
  readonly colors: readonly [number, number];
  readonly iconId: number;
  readonly patternId: number;
  readonly unlocked: boolean;
}

/** Id del fondo de Walda (tras los normales). */
export const friendsWallpaperId = (rules: WallpaperRules): number => rules.sets.reduce((n, s) => n + s.wallpapers.length, 0);

/** El id del fondo de regalo número `n`: van detrás del de Walda. */
export const bonusWallpaperId = (rules: WallpaperRules, n: number): number => friendsWallpaperId(rules) + 1 + n;

/** Los grupos de fondos que puede poner el jugador: los normales, el de Walda y los de regalo que tenga. */
export const wallpaperThemes = (rules: WallpaperRules, player: { readonly walda?: WaldaState; readonly bonusWallpapers?: readonly number[] }): { readonly name: string; readonly wallpapers: readonly { readonly id: number; readonly name: string }[] }[] => {
  let id = 0;
  const themes = rules.sets.map((set) => ({ name: set.name, wallpapers: set.wallpapers.map((name) => ({ id: id++, name })) }));
  if (player.walda?.unlocked === true) themes.push({ name: rules.friendsName, wallpapers: [{ id: friendsWallpaperId(rules), name: rules.friendsName }] });
  // Los de regalo, en su orden, se tengan en el que se tengan.
  const owned = (rules.bonus?.wallpapers ?? []).flatMap((name, n) => (player.bonusWallpapers?.includes(n) ? [{ id: bonusWallpaperId(rules, n), name }] : []));
  if (rules.bonus && owned.length > 0) themes.push({ name: rules.bonus.name, wallpapers: owned });
  return themes;
};

/** Fondo por defecto de cada caja (ResetPokemonStorageSystem: caja i -> fondo i % total). */
export const defaultWallpaper = (rules: WallpaperRules, box: number): number => box % Math.max(1, friendsWallpaperId(rules));

/** Nombre de un fondo por su id. */
export const wallpaperName = (rules: WallpaperRules, id: number): string => {
  if (id === friendsWallpaperId(rules)) return rules.friendsName;
  let n = id;
  for (const set of rules.sets) {
    if (n < set.wallpapers.length) return set.wallpapers[n] ?? '';
    n -= set.wallpapers.length;
  }
  // Tras los normales va el de Walda, y después los de regalo.
  return rules.bonus?.wallpapers[n - 1] ?? '';
};

/** El bit que ocupa ese lugar, contando desde el más alto de cada byte. */
const getBit = (data: Uint8Array, bit: number): boolean => ((data[bit >> 3] ?? 0) & (0x80 >> (bit % 8))) !== 0;
/** Pone o quita un bit. */
const setBit = (data: Uint8Array, bit: number, on: boolean): void => {
  const mask = 0x80 >> (bit % 8);
  data[bit >> 3] = on ? (data[bit >> 3] ?? 0) | mask : (data[bit >> 3] ?? 0) & ~mask & 0xff;
};
/** Junta varios bits seguidos en un número. */
const getBits = (data: Uint8Array, offset: number, count: number): number => {
  let bits = 0;
  for (let i = 0; i < count; i++) bits = (bits << 1) | (getBit(data, offset + i) ? 1 : 0);
  return bits;
};
/** Rota todos los bits hacia la izquierda (RotateWaldaPhraseBitsLeft). */
const rotateLeft = (data: Uint8Array, size: number, shifts: number): void => {
  for (let s = 0; s < shifts; s++) {
    let carry = ((data[0] ?? 0) & 0x80) >> 7;
    for (let j = size - 1; j >= 0; j--) {
      const next = ((data[j] ?? 0) & 0x80) >> 7;
      data[j] = (((data[j] ?? 0) << 1) | carry) & 0xff;
      carry = next;
    }
  }
};

const BITS_PER_LETTER = 5;
const DATA_BYTES = 9;
/** En qué bit empieza cada letra de la frase. */
const toBitOffset = (i: number): number => 3 + 8 * i;

/**
 * Fondo que da la frase a este jugador (TryCalculateWallpaper) o null si a Walda no le hace gracia.
 */
export const waldaWallpaper = (
  rules: WallpaperRules['walda'],
  phrase: string,
  trainerId: number,
): { readonly colors: readonly [number, number]; readonly iconId: number; readonly patternId: number } | null => {
  const chars = [...phrase];
  if (chars.length !== rules.length) return null;
  const ids = new Uint8Array(rules.length);
  for (let i = 0; i < chars.length; i++) {
    const id = rules.letters.indexOf(chars[i] ?? '');
    if (id < 0) return null;
    ids[i] = id;
  }
  const data = new Uint8Array(DATA_BYTES);
  const copy = (setOffset: number, getOffset: number, count: number): void => {
    for (let i = 0; i < count; i++) setBit(data, setOffset + i, getBit(ids, getOffset + i));
  };
  for (let i = 0; i < rules.length - 1; i++) copy(BITS_PER_LETTER * i, toBitOffset(i), BITS_PER_LETTER);
  copy(BITS_PER_LETTER * (rules.length - 1), toBitOffset(rules.length - 1), 2);
  if (getBits(data, 0, 3) !== getBits(ids, toBitOffset(rules.length - 1) + 2, 3)) return null;
  rotateLeft(data, DATA_BYTES, 21);
  // KEY es el último byte tras la primera rotación.
  const key = data[8] ?? 0;
  rotateLeft(data, DATA_BYTES - 1, key & 0xf);
  const mask = ((key >> 4) | ((key >> 4) << 4)) & 0xff;
  for (let i = 0; i < DATA_BYTES - 1; i++) data[i] = (data[i] ?? 0) ^ mask;
  const [bgLo = 0, bgHi = 0, fgLo = 0, fgHi = 0, icon = 0, pattern = 0, checkHi = 0, checkLo = 0] = data;
  const tid = trainerId & 0xffff;
  if (checkHi !== (bgLo ^ fgLo ^ icon ^ (tid >> 8))) return null;
  if (checkLo !== (bgHi ^ fgHi ^ pattern ^ (tid & 0xff))) return null;
  return { colors: [bgLo | (bgHi << 8), fgLo | (fgHi << 8)], iconId: icon, patternId: pattern };
};

/** Resultado de escribir una frase (DoWaldaNamingScreen): 0 cambiada, 1 la misma, 2 vacía. */
export const waldaPhraseInput = (current: string, input: string): 0 | 1 | 2 => {
  if (input === '') return 2;
  if (input === current) return 1;
  return 0;
};
