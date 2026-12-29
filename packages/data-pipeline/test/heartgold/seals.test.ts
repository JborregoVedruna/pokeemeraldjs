import { afterAll, describe, expect, it } from 'vitest';
import { SEALS, SEAL_BANKS, readSealTable, sealFiles, sealTexts, trainerCapsule } from '../../src/heartgold/seals';
import { decodeOwnRgba } from '../../src/lib/png';
import { cleanUp, narcOf, rgb, sourceOf, u16, u32 } from './nitro';
import { single } from './translate.kit';

afterAll(cleanUp);

const TABLE = 'src/seal_data.c';
const list = '{ 0x0000, 0x0000, 0x0000, 0x00, 0x0000 },\n{ 0x0004, 0x0001, 0x0000, 0x01, 0x0010 },\n{ 0x0008, 0x0002, 0x0000, 0x01, 0x0010 },';
const TRAINERS = 'files/application/custom_ball/edit/gs_cb_data.narc';

/** Los colores: cada uno, un rojo distinto. */
const palette = Buffer.concat([Buffer.alloc(0x28), u16(...Array.from({ length: 256 }, (_, i) => i & 31))]);
/** Casillas de 16 colores, cada una de su color, y dos todas del color `n`. */
const tiles = Buffer.concat([Buffer.alloc(0x30), ...Array.from({ length: 40 }, (_, n) => Buffer.alloc(32, (n % 16) * 0x11))]);
const small = (n: number): Buffer => Buffer.concat([Buffer.alloc(0x30), Buffer.alloc(64, n * 0x11)]);
/** Un fondo de 256 × 256: cada columna, de un color. */
const screen = Buffer.alloc(0x24 + 32 * 32 * 2);
screen.writeUInt16LE(256, 0x18);
screen.writeUInt16LE(256, 0x1a);
for (let i = 0; i < 1024; i++) screen.writeUInt16LE(1 + (i % 32), 0x24 + i * 2);
/** Dos dibujos de una pieza de 8 × 8 en el centro. */
const cells = Buffer.concat([Buffer.alloc(0x18), u16(2, 0), u32(24, 0), Buffer.alloc(12), u16(1, 0), u32(0), u16(1, 0), u32(6), u16(0, 0, 0), u16(0, 0, 0)]);
/** Un fichero de partículas con un emisor que echa una, y su dibujo. */
const particles = (): Buffer => {
  const emitter = Buffer.alloc(88);
  emitter.writeInt32LE(4096, 16);
  emitter.writeUInt16LE(rgb(31, 0, 0), 34);
  emitter.writeInt16LE(4096, 48);
  emitter.writeInt32LE(4096 * 4, 44);
  emitter.writeUInt16LE(1, 60);
  emitter.writeUInt16LE(4, 62);
  emitter.set([0, 0, 0, 0, 1, 31, 0, 0], 64);
  const sprite = Buffer.concat([Buffer.from(' TPS'), u32(4, 64, 96, 8, 0, 0, 104), Buffer.alloc(64, 1), u16(0, rgb(31, 31, 31), 0, 0)]);
  return Buffer.concat([Buffer.alloc(8), u16(1, 1), Buffer.alloc(20), emitter, sprite]);
};

describe('los sellos de HeartGold', () => {
  it('la tabla y las cápsulas de los entrenadores', () => {
    const one = Buffer.alloc(24);
    one.set([38, 147, 77, 0, 9, 9, 37, 190, 70]);
    const source = sourceOf({ [TABLE]: list, [TRAINERS]: narcOf(Buffer.concat([one, Buffer.alloc(24)])) });
    expect(readSealTable(source)).toEqual([{ picture: 0, particles: 0 }, { picture: 4, particles: 0 }, { picture: 8, particles: 0 }]);
    // Desde el centro de la cápsula, y sin los huecos vacíos.
    expect(trainerCapsule(source, 1)).toEqual({ id: 0, seals: [{ id: 38, x: -43, y: 7 }, { id: 37, x: 0, y: 0 }] });
    expect([trainerCapsule(source, 0), trainerCapsule(source, 2), trainerCapsule(source, 9), trainerCapsule(sourceOf({}), 1)]).toEqual([null, null, null, null]);
  });

  it('los nombres y los textos de la pantalla', () => {
    const banks: Record<string, string[]> = { [SEAL_BANKS.one]: ['-', 'Heart', ''], [SEAL_BANKS.many]: ['-', 'Hearts'], [SEAL_BANKS.screen]: ['EDIT', 'QUIT'], [SEAL_BANKS.none]: [...Array<string>(79).fill(''), 'NONE'] };
    expect(sealTexts((id) => banks[id] ?? [], (raw) => raw.toLowerCase())).toEqual({ 'seals.1': 'heart', 'sealsMany.1': 'hearts', 'seals.edit': 'edit', 'seals.quit': 'quit', 'seals.none': 'none' });
    expect(sealTexts(() => [], (raw) => raw)).toEqual({ 'seals.none': '' });
  });

  it('los dibujos de la pantalla y lo que suelta cada sello', () => {
    const files: Buffer[] = Array.from({ length: 39 }, () => Buffer.alloc(4));
    for (const n of [1, 2, 3, 5, 6]) files[n] = palette;
    for (const n of [7, 9]) files[n] = tiles;
    for (const n of [10, 13]) files[n] = screen;
    for (const n of [17, 32]) files[n] = small(3);
    [files[0], files[4], files[8]] = [small(1), small(4), small(8)];
    for (const n of [19, 34, 38]) files[n] = cells;
    const found = sealFiles(sourceOf({ [TABLE]: list, 'files/a/0/8/7': narcOf(...files), 'files/a/0/9/5': narcOf(particles()) }));
    const pictures = Object.fromEntries((found?.pictures ?? []).map(({ path, png }) => [path, decodeOwnRgba(png)]));
    // Los dos sellos sueltan lo mismo: una sola lámina.
    expect(Object.entries(pictures).map(([path, { width, height }]) => (path.includes('effect') ? path : [path, width, height]))).toEqual([
      ['seals/table.png', 240, 160], ['seals/backdrop.png', 240, 160], ['seals/icons.png', 384, 24], ['seals/capsules.png', 128, 64], ['seals/hands.png', 128, 64], 'seals/effect_0.png',
    ]);
    /** El rojo de un punto, de 0 a 31. */
    const red = (path: string, x: number, y: number): number => (pictures[path]!.rgba[(y * pictures[path]!.width + x) * 4] ?? 0) >> 3;
    // A la mesa le faltan cinco columnas del borde y once de en medio; abajo, lisa. Al fondo, dieciséis.
    expect([red('seals/table.png', 0, 0), red('seals/table.png', 51, 0), red('seals/table.png', 52, 0), red('seals/table.png', 100, 150), red('seals/backdrop.png', 0, 0)]).toEqual([1, 8, 9, 3, 3]);
    // Cada sello, con sus casillas.
    expect([red('seals/icons.png', 12, 12), red('seals/icons.png', 36, 12), red('seals/icons.png', 60, 12)]).toEqual([1, 4, 8]);
    const { effects } = found!;
    expect(effects).toMatchObject({ letters: [50, 77], delays: [0, 8, 14, 20] });
    expect(Object.keys(effects.effects)).toEqual(['1', '2']);
    expect(effects.effects[1]).toBe(effects.effects[2]);
    expect(effects.effects[1]?.frames).toBeGreaterThan(0);
    expect(sealFiles(sourceOf({}))).toBeNull();
    expect(SEALS.capsules).toBe(12);
  });

  it('las órdenes de los guiones', () => {
    expect(single('GetSealQuantity VAR_SPECIAL_x8005, VAR_SPECIAL_RESULT')).toContain('copyvar VAR_0x8004 VAR_0x8005; specialvar VAR_RESULT CountSeals');
    expect(single('GiveOrTakeSeal VAR_SPECIAL_x8006, 3')).toContain('copyvar VAR_0x8004 VAR_0x8006; copyvar VAR_0x8005 3; special GiveSeals');
    expect(single('GiveRandomSeal VAR_SPECIAL_x8000, VAR_SPECIAL_x8001, VAR_SPECIAL_x8002')).toBe('special GiveRandomSeals; copyvar VAR_0x8000 VAR_0x8004; copyvar VAR_0x8001 VAR_0x8005; copyvar VAR_0x8002 VAR_0x8006');
    expect(single('BufferSealName 1, 5')).toContain('copyvar VAR_RESULT 5; copyvar VAR_0x8012');
    expect(single('BufferSealNamePlural 1, 5')).toContain('copyvar VAR_0x8004 5; special BufferSealName');
  });
});
