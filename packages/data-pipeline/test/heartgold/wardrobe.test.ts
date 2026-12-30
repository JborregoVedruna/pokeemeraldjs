import { afterAll, describe, expect, it } from 'vitest';
import { hasWardrobe, readWardrobe, wardrobeTexts } from '../../src/heartgold/wardrobe';
import { cleanUp, sourceOf } from './nitro';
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
    ['ShowCertificate 2', 'mon show_bond 0 VAR_0x8006'],
  ])('%s', (line, expected) => {
    expect(single(line)).toBe(expected);
  });
});
