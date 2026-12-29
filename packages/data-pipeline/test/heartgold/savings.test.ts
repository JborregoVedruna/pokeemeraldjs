import { describe, expect, it } from 'vitest';
import { readSavings } from '../../src/heartgold/savings';
import { sourceOf } from './nitro';
import { single } from './translate.kit';

const CODE = [
  '#define BERRY_THRESHOLD  3000', 'static const MomGiftBerryEntry sGiftBerryTable[NUM_BERRY_GIFTS] = {', '    { ITEM_OCCA_BERRY - ITEM_CHERI_BERRY,   5, 100 },', '};',
  'static const MomGiftNormalEntry sGiftNormalTable[NUM_NORMAL_GIFTS] = {', '    { ITEM_SUPER_POTION, 900,   600  },', '    { ITEM_REPEL,        4000,  270  },', '};',
].join('\n');

describe('los ahorros de mamá', () => {
  it('lee lo que compra; sin su fichero, nada', () => {
    expect(readSavings(sourceOf({}), new Map())).toBeNull();
    expect(readSavings(sourceOf({ 'src/mom_gift.c': CODE }), new Map())).toMatchObject({
      share: 4, max: 999999, once: [{ item: 'super_potion', quantity: 1, at: 900, cost: 600 }, { item: 'repel', quantity: 1, at: 4000, cost: 270 }],
      repeated: { every: 3000, gifts: [{ item: 'occa_berry', quantity: 5, cost: 100 }] },
    });
    // Sin las tablas, no compra nada.
    expect(readSavings(sourceOf({ 'src/mom_gift.c': '' }), new Map())).toMatchObject({ once: [], repeated: { every: 0, gifts: [] } });
  });

  it('las órdenes del guion', () => {
    expect(single('CheckBankBalance VAR_SPECIAL_RESULT, 1')).toBe('setvar VAR_RESULT 0; call_if_ge VAR_MOM_SAVINGS 1 {setvar VAR_RESULT 1; return}');
    expect(single('BankOrWalletIsFull 0, VAR_SPECIAL_RESULT')).toContain('call_if_ge VAR_MOM_SAVINGS 999999');
    expect(single('BankOrWalletIsFull 1, VAR_SPECIAL_RESULT')).toBe('checkmoney 999999');
    expect(single('BankTransaction 1, VAR_SPECIAL_RESULT')).toContain('copyvar VAR_0x8004 1; specialvar VAR_RESULT BankTransaction');
    expect([single('ShowSavingsBox 1, 1'), single('HideSavingsBox')].map((l) => /VAR_0x8004 (\d); special SavingsBox/.exec(l)?.[1])).toEqual(['1', '0']);
    expect(single('MomGiftCheck VAR_TEMP_x4000')).toBe('setvar VAR_TEMP_0 0; call_if_ne VAR_MOM_GIFT_1 0 {setvar VAR_TEMP_0 1; return}');
    expect(single('PeekMomGift VAR_SPECIAL_x8004, VAR_SPECIAL_x8005')).toMatch(/^specialvar \w+ PeekMomGift$/);
    expect(single('PopMomGift')).toBe('special PopMomGift');
  });
});
