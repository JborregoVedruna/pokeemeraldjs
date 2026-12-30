import { afterAll, describe, expect, it } from 'vitest';
import { bonusWallpaperNames, bonusWallpapers, PASSWORDS } from '../../src/heartgold/passwords';
import texts from '../../src/heartgold/game-en.json';
import { decodeOwnRgba } from '../../src/lib/png';
import { cleanUp, narcOf, rgb, sourceOf, u16 } from './nitro';
import { single } from './translate.kit';

afterAll(cleanUp);

/** Los textos propios del juego. */
const TEXTS: Readonly<Record<string, string>> = texts;

describe('las contraseñas de Primo', () => {
  it('cada premio tiene su nombre, y hay textos para pedirlas', () => {
    expect(PASSWORDS.rewards).toHaveLength(11);
    for (const key of [PASSWORDS.title, PASSWORDS.hint, PASSWORDS.noSave, ...PASSWORDS.rewards]) expect([key, typeof TEXTS[`strings.${key}`]]).toEqual([key, 'string']);
    expect(TEXTS[`strings.${PASSWORDS.hint}`]).toMatch(/\{first\}[^]*\{second\}/);
  });

  it('sus órdenes: escribir dos palabras y mirar si dan un fondo o un huevo', () => {
    expect(single('PromptEasyChat VAR_SPECIAL_RESULT, VAR_SPECIAL_x8000, VAR_SPECIAL_x8001')).toEqual('password write VAR_RESULT VAR_0x8000 VAR_0x8001');
    const four = 'VAR_0x8000 VAR_0x8001 VAR_0x8002 VAR_0x8003';
    const said = 'VAR_SPECIAL_RESULT, VAR_SPECIAL_x8000, VAR_SPECIAL_x8001, VAR_SPECIAL_x8002, VAR_SPECIAL_x8003';
    expect(single(`PrimoPasswordCheck1 ${said}`)).toEqual(`password check VAR_RESULT ${four} 0 7; password wallpaper VAR_RESULT VAR_RESULT`);
    expect(single(`PrimoPasswordCheck2 ${said}`)).toEqual(`password check VAR_RESULT ${four} 8 10`);
  });
});

describe('los fondos de caja de regalo', () => {
  it('ocho, de 160 × 144, cada uno con sus colores, detrás del de Walda', () => {
    // El dibujo `n` es liso, y su color dice cuál es.
    const files: Buffer[] = Array.from({ length: 64 }, () => Buffer.alloc(4));
    for (let n = 16; n < 24; n++) {
      files[0x10 + n] = Buffer.concat([Buffer.alloc(0x30), Buffer.alloc(32, 0x11)]);
      files[0x28 + n] = Buffer.concat([Buffer.alloc(0x28), u16(0, rgb(n, 0, 0), ...Array<number>(14).fill(0))]);
    }
    const screen = Buffer.alloc(0x24 + 21 * 20 * 2);
    screen.writeUInt16LE(168, 0x18);
    screen.writeUInt16LE(160, 0x1a);
    files[0xf] = screen;
    const pictures = bonusWallpapers(sourceOf({ 'files/a/0/1/9': narcOf(...files) }));
    expect(pictures.map(({ path }) => path)).toEqual(Array.from({ length: 8 }, (_, i) => `storage/wallpaper_${17 + i}.png`));
    const drawn = pictures.map(({ png }) => decodeOwnRgba(png));
    expect(drawn.every(({ width, height }) => width === 160 && height === 144)).toBe(true);
    expect(new Set(drawn.map(({ rgba }) => rgba[0])).size).toBe(8);
  });

  it('sin los ficheros, ninguno; y sus nombres salen del banco de las cajas', () => {
    expect(bonusWallpapers(sourceOf({ a: '' }))).toEqual([]);
    expect(bonusWallpaperNames((id) => Array.from({ length: 70 }, (_, i) => `${id}-${i}`))).toEqual(Array.from({ length: 8 }, (_, i) => `0024-${51 + i}`));
  });
});
