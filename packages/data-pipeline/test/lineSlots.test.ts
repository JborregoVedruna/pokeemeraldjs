import { describe, expect, it } from 'vitest';
import { lineSlotsRules } from '../src/lib/lineSlots';
import type { OriginalSource } from '../src/lib/OriginalSource';

const source = (code: string): OriginalSource => ({ read: () => code }) as unknown as OriginalSource;
const CODE = `
enum {
    ICON_7,
    ICON_ROCKET, // el del Team Rocket
    ICON_CHERRIES,
};
enum {
    PAYOUT_NONE,
    PAYOUT_CHERRIES2,
    PAYOUT_CHERRIES3,
    PAYOUT_ROCKET,
    PAYOUT_7,
    NUM_PAYOUT_TYPES
};
static const u8 sRowAttributes[NUM_MATCH_LINES][4] = {
    {0x00, 0x04, 0x08, 0x03}, // tl-br
    {0x01, 0x04, 0x07, 0x01}
};
static const u16 sReelBiasChances[][NUM_PAYOUT_TYPES] = {
    {
        [PAYOUT_NONE]      = 0x10,
        [PAYOUT_CHERRIES2] = 0x20,
        [PAYOUT_CHERRIES3] = 0x30,
        [PAYOUT_ROCKET]    = 0x40,
        [PAYOUT_7]         = 0x05,
    },
};
static const u8 sReelIconAnimByReelAndPos[NUM_REELS][REEL_LENGTH] = {
    {
        ICON_7,
        ICON_CHERRIES
    }, {
        ICON_ROCKET,
        ICON_7
    },
};
static const u16 sPayoutTable[] = {
    [PAYOUT_NONE]      =   0,
    [PAYOUT_CHERRIES2] =   2,
    [PAYOUT_ROCKET]    = 100,
    [PAYOUT_7]         = 300
};
static bool32 TestReelIconAttribute(s32 attr, s32 icon)
{
    switch (attr)
    {
    case PAYOUT_NONE:
        return icon ^ 4 ? TRUE : FALSE;
    case PAYOUT_CHERRIES2:
    case PAYOUT_CHERRIES3:
        return icon == ICON_CHERRIES ? TRUE : FALSE;
    case PAYOUT_ROCKET:
        return icon == ICON_ROCKET || icon == ICON_7 ? TRUE : FALSE;
    }
}
`;

describe('las reglas de la tragaperras de Rojo Fuego', () => {
  it('se leen de sus tablas', () => {
    expect(lineSlotsRules(source(CODE))).toEqual({
      symbols: ['7', 'rocket', 'cherries'],
      reels: [[0, 2], [1, 0]],
      lines: [{ cells: [0, 4, 8], minBet: 3 }, { cells: [1, 4, 7], minBet: 1 }],
      prizes: [
        { id: 'none', payout: 0, symbols: [] }, { id: 'cherries2', payout: 2, symbols: [2] }, { id: 'cherries3', payout: 0, symbols: [2] },
        { id: 'rocket', payout: 100, symbols: [1, 0] }, { id: '7', payout: 300, symbols: [] },
      ],
      odds: [[0x10, 0x20, 0x30, 0x40]], persistFrom: 3, bigFrom: 3, maxBet: 3,
    });
  });

  it('si falta algo, lo dice', () => {
    expect(() => lineSlotsRules(source(''))).toThrow('ICON_7');
    expect(() => lineSlotsRules(source(CODE.replace('sReelBiasChances', 'sOther')))).toThrow('sReelBiasChances');
  });
});
