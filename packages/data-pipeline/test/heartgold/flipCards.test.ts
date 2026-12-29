import { describe, expect, it } from 'vitest';
import { decodeIndexed, decodeOwnRgba } from '../../src/lib/png';
import { flipCardsPictures, flipCardsTexts, readFlipCards } from '../../src/heartgold/flipCards';
import { sourceOf } from './nitro';
import { single } from './translate.kit';

const DIR = 'files/application/voltorb_flip/voltorb_flip_000000';
/** Un NCER con cuarenta dibujos de una pieza de 8 × 8 en su origen. */
const cells = (): Buffer => {
  const count = 40;
  const out = Buffer.alloc(0x18 + 0x18 + count * 8 + 6);
  out.writeUInt16LE(count, 0x18);
  out.writeUInt32LE(0x18, 0x1c);
  return out;
};
const palette = (): Buffer => {
  const out = Buffer.alloc(0x28 + 512);
  for (let i = 0; i < 256; i++) out.writeUInt16LE((i * 77) & 0x7fff, 0x28 + i * 2);
  return out;
};
const screen = (): Buffer => {
  const out = Buffer.alloc(0x24 + 32 * 24 * 2);
  out.writeUInt16LE(256, 0x18);
  out.writeUInt16LE(192, 0x1a);
  for (let i = 0; i < 32 * 24; i++) out.writeUInt16LE(i % 256, 0x24 + i * 2);
  return out;
};

describe('Voltorb Flip', () => {
  it('lee los tableros, de diez en diez; sin el fichero, nada', () => {
    const rows = Array.from({ length: 20 }, (_, i) => `    { ${6 + Math.floor(i / 10)},  3, 1, 3, ${i} }, //  24`).join('\n');
    const rules = readFlipCards(sourceOf({ 'src/voltorb_flip/voltorb_flip_game.c': `const BoardConfig sBoardConfigs[80] = {\n    // Lv. 1\n${rows}\n};\n` }))!;
    expect([rules.levels.length, rules.levels[0]!.length, rules.levels[1]![2]]).toEqual([2, 10, { bombs: 7, twos: 3, threes: 1, maxFreePerLine: 3, maxFree: 12 }]);
    expect(rules.sounds['flip']).toBe('seq_se_gs_paneru_mekuru');
    expect(readFlipCards(sourceOf({}))).toBeUndefined();
  });

  it('los textos, con el nombre del jugador en su sitio', () => {
    const bank = Array.from({ length: 44 }, (_, i) => `t${i}`);
    bank[40] = '{STRVAR_1 3, 1, 0} received {STRVAR_1 53, 0, 0}';
    const texts = flipCardsTexts(bank, (raw) => raw.toUpperCase());
    expect([texts['flipCards.play'], texts['flipCards.received'], texts['flipCards.down']]).toEqual(['T15', '{PLAYER} RECEIVED {STRVAR_1 53, 0, 0}', 'T43']);
    expect(flipCardsTexts([], String)).toEqual({});
  });

  it('los dibujos salen con las medidas de GBA', () => {
    /** Las casillas: cada una de un color distinto de cero. */
    const decode = (file: Buffer): ReturnType<typeof decodeIndexed> => {
      const [width, height] = [file.readUInt16LE(0), file.readUInt16LE(2)];
      return { header: { width, height }, pixels: Uint8Array.from({ length: width * height }, (_, i) => 1 + (i % 15)) } as never;
    };
    const size = (width: number, height: number): Buffer => Buffer.from(Uint16Array.of(width, height).buffer);
    const source = sourceOf({ [`${DIR}02.png`]: size(256, 64), [`${DIR}11.png`]: size(8, 64), [`${DIR}04.NSCR`]: screen(), [`${DIR}00.NCLR`]: palette(), [`${DIR}10.NCLR`]: palette(), [`${DIR}12.NCER`]: cells() } as never);
    const pictures = flipCardsPictures(source, decode as never);
    const sizes = Object.fromEntries(pictures.map(({ path, png }) => {
      const { width, height } = decodeOwnRgba(png);
      return [path.slice('flip_cards/'.length, -4), [width, height]];
    }));
    expect(sizes).toEqual({ table: [240, 160], cards: [11 * 24, 24], marks: [32, 8], points: [80, 8], bombs: [80, 16], effects: [13 * 72, 72], cursors: [84, 28], buttons: [116, 24], frame: [62, 28], memo: [54, 78], toggles: [9 * 24, 24] });
    // El tapete no deja huecos.
    const table = decodeOwnRgba(pictures[0]!.png);
    expect(table.rgba.filter((_, i) => i % 4 === 3).every((a) => a === 255)).toBe(true);
    expect(flipCardsPictures(sourceOf({}), decode as never)).toEqual([]);
  });

  it('las órdenes de las fichas', () => {
    expect(single('CasinoGame 0, 1')).toBe('playslotmachine 0');
    expect(single('CheckGiveCoins VAR_SPECIAL_RESULT, 500')).toBe('copyvar VAR_0x8009 500; specialvar VAR_RESULT CheckAddCoins');
    expect(single('CheckCoinsImmediate VAR_SPECIAL_RESULT, 3')).toContain('checkcoins VAR_RESULT; copyvar VAR_0x8011 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010; setvar VAR_RESULT 0; call_if_ge VAR_0x8011 3');
  });
});
