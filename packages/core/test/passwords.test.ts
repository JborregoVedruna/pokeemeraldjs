import { describe, expect, it } from 'vitest';
import { bonusWallpaperId, decodePassword, encodePassword, passwordBank, passwordPhrase, passwordReward, wallpaperName, wallpaperThemes, type EasyChatData, type PasswordRules, type WallpaperRules } from '../src';

/** La lectura del original, paso a paso (PrimoPassword_DecodeWallpaper), para comparar. */
const original = (idx: readonly number[], trainerId: number, count: number): number | null => {
  const out: number[] = [];
  for (let k = 0; k < 4; k++) {
    const delta = k === 0 ? idx[0]! : idx[k]! >= idx[k - 1]! ? idx[k]! - idx[k - 1]! : count - (idx[k - 1]! - idx[k]!);
    if (idx[k]! < 0 || delta > 0xff) return null;
    out[k] = delta;
  }
  /** PrimoPassword_RotateBitsRight. */
  const right = (size: number, amount: number): void => {
    for (let n = 0; n < amount; n++) {
      const carry = out[size - 1]! & 1;
      for (let i = size - 1; i > 0; i--) out[i] = (out[i]! >> 1) | ((out[i - 1]! & 1) << 7);
      out[0] = (out[0]! >> 1) | (carry << 7);
    }
  };
  right(4, 5);
  for (let k = 0; k < 3; k++) out[k] = out[k]! ^ ((out[3]! >> 4) | (out[3]! & 0xf0));
  right(3, out[3]! & 0xf);
  out[1] = out[1]! ^ out[0]!;
  out[2] = out[2]! ^ out[0]!;
  return trainerId === out[1]! * 256 + out[2]! && out[0]! >> 4 === 6 && out[3] === (((out[0]! + out[1]!) * out[2]!) & 0xff) ? out[0]! & 0xf : null;
};

const COUNT = 351;
const group = (id: number, key: string, texts: readonly string[]) => ({ id, key, name: key, words: texts.map((text, i) => ({ word: id * 512 + i, text })) });
/** 300 palabras en dos grupos, y una repetida en los dos. */
const DATA: EasyChatData = {
  maskBits: 9, screens: {}, mysteryGiftPhrase: [],
  groups: [group(1, 'one', ['HAPPY', ...Array.from({ length: 149 }, (_, i) => `A${i}`)]), group(2, 'two', ['HAPPY', ...Array.from({ length: 150 }, (_, i) => `B${i}`)]), group(3, 'other', ['NO'])],
};
const RULES: PasswordRules = { groups: ['one', 'two'], title: 't', hint: 'h', noSave: 'n', rewards: [] };

describe('las contraseñas', () => {
  it('cada premio y cada entrenador tienen la suya, y el original la lee igual', () => {
    const seen = new Set<string>();
    for (const id of [0, 1, 255, 256, 12345, 43210, 65535]) for (let reward = 0; reward < 16; reward++) {
      const places = encodePassword(reward, id, COUNT);
      expect(places.every((place) => place >= 0 && place < COUNT)).toBe(true);
      expect([decodePassword(places, id, COUNT), original(places, id, COUNT)]).toEqual([reward, reward]);
      expect(decodePassword(places, id ^ 1, COUNT)).toBeNull();
      seen.add(places.join());
    }
    expect(seen.size).toBe(7 * 16);
  });

  it('con palabras al azar contesta lo mismo que el original', () => {
    let n = 7;
    const next = (): number => (n = (n * 1103515245 + 12345) & 0x7fffffff) % COUNT;
    for (let i = 0; i < 3000; i++) {
      const places = [next(), next(), next(), next()];
      expect(decodePassword(places, 777, COUNT)).toBe(original(places, 777, COUNT));
    }
    // Ni con una palabra que no está, ni con menos de cuatro, ni con la primera demasiado lejos.
    expect([decodePassword([-1, 2, 3, 4], 777, COUNT), decodePassword([1, 2, 3], 777, COUNT), decodePassword([300, 301, 302, 303], 777, COUNT)]).toEqual([null, null, null]);
  });

  it('se escribe con las palabras de sus grupos, da igual de cuál se cojan', () => {
    expect(passwordBank(RULES, DATA)).toHaveLength(300);
    const wordOf = (text: string, from = DATA.groups): number => from.flatMap(({ words }) => words).find((word) => word.text === text)!.word;
    for (let id = 0; id < 400; id++) {
      const phrase = passwordPhrase(RULES, DATA, 9, id);
      for (const groups of [DATA.groups, [...DATA.groups].reverse()]) expect(passwordReward(RULES, DATA, phrase.map((text) => wordOf(text, groups)), id)).toBe(9);
    }
    // Un hueco vacío o una palabra de otro grupo no valen.
    expect(passwordReward(RULES, DATA, [0xffff, 512, 513, 514], 1)).toBeNull();
    expect(passwordReward(RULES, DATA, [512, 513, 514, wordOf('NO')], 1)).toBeNull();
  });
});

describe('los fondos de caja de regalo', () => {
  const rules: WallpaperRules = { sets: [{ name: 'S1', wallpapers: ['A', 'B'] }, { name: 'S2', wallpapers: ['C'] }], friendsName: 'FRIENDS', bonus: { name: 'BONUS', wallpapers: ['HEART', 'SOUL'] }, walda: { letters: '', length: 15, defaultPhrase: '' } };
  const walda = { phrase: '', colors: [0, 0], iconId: 0, patternId: 0, unlocked: true } as const;

  it('van detrás del de Walda, y solo se ven los que se tienen', () => {
    expect([bonusWallpaperId(rules, 0), wallpaperName(rules, 2), wallpaperName(rules, 3), wallpaperName(rules, 4), wallpaperName(rules, 5), wallpaperName(rules, 6)]).toEqual([4, 'C', 'FRIENDS', 'HEART', 'SOUL', '']);
    expect(wallpaperThemes(rules, {}).map(({ name }) => name)).toEqual(['S1', 'S2']);
    expect(wallpaperThemes(rules, { walda, bonusWallpapers: [1] }).slice(2)).toEqual([{ name: 'FRIENDS', wallpapers: [{ id: 3, name: 'FRIENDS' }] }, { name: 'BONUS', wallpapers: [{ id: 5, name: 'SOUL' }] }]);
    // Un juego sin ellos no los nombra.
    const { bonus: _, ...plain } = rules;
    expect([wallpaperThemes(plain, { bonusWallpapers: [0] }).length, wallpaperName(plain, 4)]).toEqual([2, '']);
  });
});
