import { afterAll, describe, expect, it } from 'vitest';
import { hasWardrobe, readWardrobe, wardrobePictures, wardrobeTexts } from '../../src/heartgold/wardrobe';
import { decodeOwnRgba } from '../../src/lib/png';
import { cleanUp, narcOf, rgb, sourceOf } from './nitro';
import { single } from './translate.kit';

afterAll(cleanUp);

describe('la Caja Moda', () => {
  const source = sourceOf({ 'src/field/fashion_case_gifts.c': 'static const u8 sGiftAccessories[] = { 47, 56 };\nu8 f(void) { u8 data[14]; }' });
  const bank = (id: string): string[] => ({ '0216': Array.from({ length: 62 }, (_, i) => `A${i}`), '0217': ['un A0'], '0218': ['B0', 'B1'], '0040': Array.from({ length: 96 }, (_, i) => `t${i}`) })[id] ?? [];

  it('cuántos caben, cuáles se regalan y cuántos fondos hay', () => {
    expect([hasWardrobe(source), hasWardrobe(sourceOf({ x: '' }))]).toEqual([true, false]);
    const made = readWardrobe(source, bank);
    expect(made).toMatchObject({ backdrops: 2, giftBackdrops: 14, gifts: [47, 56] });
    expect([made.limits.length, made.limits[60], made.limits[61]]).toEqual([62, 9, 1]);
  });

  it('sus nombres y sus avisos', () => {
    expect(wardrobeTexts(bank, (raw) => raw)).toMatchObject({ 'wardrobe.accessory.61': 'A61', 'wardrobe.article.0': 'un A0', 'wardrobe.backdrop.1': 'B1', 'wardrobe.received': 't32', 'wardrobe.no_room': 't95' });
  });

  it.each([
    ['GiveAccessory 97, 1', 'wardrobe give 0 97 1'], ['GiveContestBackground 0', 'wardrobe give_backdrop 0 0'], ['CanGiveAccessory 97, 1, VAR_SPECIAL_RESULT', 'wardrobe room VAR_RESULT 97 1'],
    ['CheckGiftAccessoriesFull VAR_SPECIAL_RESULT', 'wardrobe gifts_full VAR_RESULT'], ['CheckHasAllBackdrops VAR_SPECIAL_RESULT', 'wardrobe backdrops_full VAR_RESULT'],
    ['GetRandomGiftAccessory VAR_SPECIAL_x8004', 'wardrobe random_gift VAR_0x8004'], ['GetRandomMissingBackdrop VAR_SPECIAL_x8004', 'wardrobe random_backdrop VAR_0x8004'],
    ['BufferFashionName 1, VAR_SPECIAL_x8004', 'wardrobe name 0 VAR_0x8004 1'], ['BufferBackgroundName 0, VAR_SPECIAL_x8004', 'wardrobe backdrop_name 0 VAR_0x8004 0'],
    ['FollowMonAddMood 5', 'followermood 5'], ['GetShinyLeafCount VAR_SPECIAL_x8006, VAR_SPECIAL_RESULT', 'mon token_count VAR_RESULT VAR_0x8006'], ['TryGiveShinyLeafCrown VAR_SPECIAL_x8006', 'mon give_crown 0 VAR_0x8006'],
    ['OpenDressUp VAR_TEMP_x4002, VAR_SPECIAL_x8005, VAR_SPECIAL_x8007', 'wardrobe dress VAR_0x8005 VAR_TEMP_2 VAR_0x8007'], ['FashionEntryIsSaved 3, VAR_SPECIAL_RESULT', 'wardrobe has_photo VAR_RESULT 3'],
    ['OpenAccessoryPortrait 3, VAR_SPECIAL_RESULT', 'wardrobe show_photo VAR_RESULT 3'], ['PromptEasyChatOneWord 0, VAR_SPECIAL_RESULT, VAR_SPECIAL_x8004', 'wardrobe title VAR_RESULT 0'],
    ['FashionEntrySetMailWord VAR_SPECIAL_x8004', ''], ['BufferEasyChatWord 0, VAR_SPECIAL_x8004', ''],
    ['ShowCertificate 2', 'mon show_bond 0 VAR_0x8006'],
  ])('%s', (line, expected) => {
    expect(single(line)).toBe(expected);
  });

  it('los dibujos: cada accesorio con su paleta, en medio de su cuadro, y los fondos en fila', () => {
    const palette = Buffer.alloc(0x28 + 96);
    // El color 1 de la segunda paleta, rojo; y el de los fondos, verde.
    palette.writeUInt16LE(rgb(31, 0, 0), 0x28 + 17 * 2);
    const green = Buffer.alloc(0x28 + 32);
    green.writeUInt16LE(rgb(0, 31, 0), 0x28 + 2);
    const piece = Buffer.alloc(0x30 + 128, 0x11);
    piece.writeUInt16LE(2, 0x18);
    piece.writeUInt16LE(2, 0x1a);
    const tiles = Buffer.alloc(0x30 + 32, 0x11);
    tiles.writeUInt32LE(3, 0x1c);
    const screen = Buffer.alloc(0x24 + 14 * 16 * 2);
    screen.writeUInt16LE(112, 0x18);
    screen.writeUInt16LE(128, 0x1a);
    const files = Array.from({ length: 236 }, () => Buffer.alloc(4));
    [files[0], files[1], files[134], files[135], files[136], files[235]] = [palette, piece, tiles, green, screen, Buffer.from([1])];
    const art = wardrobePictures(sourceOf({ 'files/a/0/2/6': narcOf(...files) }), { limits: [9], backdrops: 1, giftBackdrops: 0, gifts: [], fanfare: '' });
    expect(art.map(({ path }) => path)).toEqual(['fashion/accessories.png', 'fashion/backdrops.png']);
    const [pieces, scenes] = art.map(({ png }) => decodeOwnRgba(png)) as [ReturnType<typeof decodeOwnRgba>, ReturnType<typeof decodeOwnRgba>];
    const at = ({ width, rgba }: typeof pieces, x: number, y: number): number[] => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
    expect([pieces.width, pieces.height, at(pieces, 23, 24)[3], at(pieces, 24, 24)]).toEqual([640, 64, 0, [255, 0, 0, 255]]);
    expect([scenes.width, scenes.height, at(scenes, 111, 127)]).toEqual([112, 128, [0, 255, 0, 255]]);
    expect(wardrobePictures(source, { limits: [], backdrops: 0, giftBackdrops: 0, gifts: [], fanfare: '' })).toEqual([]);
  });
});
