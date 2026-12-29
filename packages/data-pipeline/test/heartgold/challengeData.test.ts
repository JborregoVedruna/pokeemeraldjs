import type { ChallengeData } from '@pokejs/core';
import { afterAll, describe, expect, it } from 'vitest';
import { boardPictures, boardTexts, squeeze } from '../../src/heartgold/challengeBoards';
import { challengePictures, extractChallenges, tableBytes } from '../../src/heartgold/challengeData';
import { miniGame } from './miniGame';
import { cleanUp, narcOf, sourceOf, u16, u32 } from './nitro';
import { decodeOwnRgba } from '../../src/lib/png';

afterAll(cleanUp);
const source = sourceOf(miniGame());
const TEXTS: Readonly<Record<number, readonly string[]>> = { 27: ['Ana'], 724: ['Hi!', 'I won!', 'I lost!'], 735: ['Normal', 'Fighting'] };
/** El Frente en miniatura; `lost`, un objeto que el juego no tiene. */
const extract = (lost = ''): ChallengeData => extractChallenges({ source, machines: new Map(), hasItem: (id) => id !== lost, classNames: ['', 'Lyra', 'Youngster'], texts: (bank) => TEXTS[bank] ?? [], fit: (raw) => `<${raw}>`, spriteNumber: (name) => name.length });

describe('los datos del Frente Batalla', () => {
  const data = extract();

  it('los rivales, con su clase, su dibujo, lo que dicen y sus equipos', () => {
    expect(data.trainers).toEqual([
      { trainerClass: 'YOUNGSTER', classNumber: 2, name: 'ANA', gender: 'male', sprite: 'trainers/hg_youngster.png', object: 'SPRITE_GSMAMA'.length, lines: ['<Hi!>', '<I won!>', '<I lost!>'], sets: [1, 2] },
      // Sin dibujo en la tabla, el de por defecto; sin nombre ni frases, vacíos.
      { trainerClass: 'LYRA', classNumber: 1, name: '', gender: 'female', sprite: 'trainers/hg_pkmn_trainer_lyra.png', object: 'SPRITE_GSRIVEL'.length, lines: ['<>', '<>', '<>'], sets: [1] },
    ]);
  });

  it('los equipos se cuentan desde 1, con el esfuerzo repartido y el objeto si existe', () => {
    expect(data.sets).toEqual([null, { species: 'pidgey', moves: ['tackle'], evs: { hp: 255, attack: 255 }, nature: 'adamant', item: 'potion' }, { species: 'rattata', moves: ['cut', 'tackle'], evs: {}, nature: 'hardy' }]);
    expect(extract('potion').sets[1]).not.toHaveProperty('item');
    expect(data.hallSets).toHaveLength(3);
  });

  it('las tablas de cada instalación', () => {
    expect(data.rounds).toEqual([{ trainers: [0, 99], last: [100, 119] }]);
    expect(data.factory).toMatchObject({ swaps: [1, 2], rentals50: [{ trainers: 99, sets: [1, 150], iv: 4, better: true }], rentals100: [{ trainers: 355, sets: [1, 2], iv: 31, better: false }] });
    expect(data.hall).toMatchObject({ ivs: [8], ranks: [[1, 2]], matron: [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10]], cellClasses: [[1, 2, 1, 2]], classes: [2, 1], prizes: [[10, 1], [30, 3]], types: [['normal', 'flying'], ['fire', 'fire']] });
    expect(data.hall.cells).toHaveLength(17);
    expect(data.arcade).toMatchObject({ thresholds: [3, 6, 9, 12], odds: [[10, 20, 30, 40]], streaks: [1, 2, 3, 4, 5, 6, 7], rounds: [1, 1], delays: [16, 8], berries: [['potion'], ['potion'], ['potion']] });
    // Lo que alquila el Castillo, con el rango que lo deja ver; lo que el juego no tiene no sale.
    expect(data.castleItems.map((i) => [i.price, i.rank])).toEqual([[5, 1], [10, 2], [1, 3]]);
    expect(extract('potion').castleItems).toHaveLength(2);
    expect(data.castleBerries).toEqual([{ item: 'potion', price: 2, rank: 1 }]);
    expect(data.typeNames.slice(0, 2)).toEqual([['normal', 'NORMAL'], ['fighting', 'FIGHTING']]);
  });

  it('una tabla que no está se dice, y la última llega hasta el final', () => {
    expect(tableBytes('uno:\n\t.byte 0x1, 0xff\n\ndos:\n\t.byte 0x3\n', 'uno')).toEqual([1, 255]);
    expect(tableBytes('uno:\n\t.byte 0x1\n\ndos:\n\t.byte 0x3\n', 'dos')).toEqual([3]);
    expect(() => tableBytes('', 'nada')).toThrow('No está la tabla nada');
  });

  it('cada dibujo sale una vez; el que falta, no', () => {
    const paths = challengePictures(source, { ...data, trainers: [...data.trainers, data.trainers[0]!, { ...data.trainers[0]!, sprite: 'x.png', classNumber: 99 }] }).map((p) => p.path);
    expect(paths).toEqual(['trainers/hg_youngster.png', 'trainers/hg_pkmn_trainer_lyra.png']);
  });
});

describe('las pantallas del Frente', () => {
  it('quitar columnas y filas de un dibujo', () => {
    const rgba = Uint8Array.from({ length: 3 * 2 * 4 }, (_, i) => Math.floor(i / 4));
    const out = squeeze({ width: 3, height: 2, rgba }, [[1, 2]], [[0, 1]]);
    expect([out.width, out.height, [...out.rgba].filter((_, i) => i % 4 === 0)]).toEqual([2, 1, [3, 5]]);
  });

  /** Dibujos sueltos: 40 celdas de un cuadro de 8 × 8 y 36 animaciones de dos pasos. */
  const cells = (count: number): Buffer => Buffer.concat([Buffer.alloc(0x18), u16(count, 0), u32(24, 0), Buffer.alloc(12), ...Array.from({ length: count }, (_, i) => Buffer.concat([u16(1, 0), u32(i * 6)])), ...Array.from({ length: count }, () => u16(0, 0, 0))]);

  it('sin sus dibujos sueltos salen la tabla y la ruleta, cada una en su medida de GBA', () => {
    const sizes = Object.fromEntries(boardPictures(source).map(({ path, png }) => {
      const { width, height } = decodeOwnRgba(png);
      return [path.replace(/challenge\/|\.png/g, ''), [width, height]];
    }));
    expect(sizes).toEqual({ hall: [240, 160], hall_on: [240, 160], hall_off: [240, 160], arcade_closed: [240, 160], arcade: [240, 160] });
  });

  it('con ellos, los cursores', () => {
    const tiles = Buffer.concat([Buffer.alloc(0x30), Buffer.alloc(0x400, 0x11)]);
    const palette = Buffer.concat([Buffer.alloc(0x28), u16(...Array.from({ length: 256 }, () => 31))]);
    const objects = Array.from({ length: 57 }, (_, i) => (i === 14 ? cells(3) : i === 54 ? palette : tiles));
    const own = sourceOf({ ...miniGame(), 'files/a/1/8/4': narcOf(...objects.slice(0, 55)) });
    expect(boardPictures(own).map((p) => p.path)).toEqual(expect.arrayContaining(['challenge/hall_cursor.png', 'challenge/hall_wide.png']));
    // Y si no hay nada, nada.
    expect(boardPictures(sourceOf({ ...miniGame(), 'files/a/1/8/3': narcOf(Buffer.alloc(1)) }))).toEqual([]);
  });

  it('los textos de la tabla, los que haya', () => {
    const bank = Object.assign([] as string[], { 24: 'The {STRVAR_1 15, 0, 0} and {STRVAR_1 51, 1, 0}', 32: 'Wait!' });
    expect(boardTexts(bank, (raw) => raw.toUpperCase())).toEqual({ 'hallBoard.confirm': 'THE {STR_VAR_1} AND {STR_VAR_2}', 'hallBoard.boss': 'WAIT!' });
  });
});
