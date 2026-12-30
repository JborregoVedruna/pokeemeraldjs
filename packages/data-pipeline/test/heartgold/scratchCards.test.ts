import { describe, expect, it } from 'vitest';
import { readScratchCards, SCRATCH_VARS, scratchCardsPictures, scratchCardsTexts } from '../../src/heartgold/scratchCards';
import { RECORD_TEXTS } from '../../src/heartgold/translate';
import { single, translate } from './translate.kit';
import type { HeartGoldSource } from '../../src/heartgold/source';

/** Un decompilado con esos ficheros. */
const sourceOf = (files: Readonly<Record<string, string | Buffer>>): HeartGoldSource => ({
  exists: (path: string) => path in files, text: (path: string) => String(files[path]), binary: (path: string) => files[path] as Buffer,
}) as unknown as HeartGoldSource;

describe('las tarjetas de rascar del Frente', () => {
  it('lee los premios, sin el relleno ni lo que no hay', () => {
    const table = 'gScratchOffCardsPrizeItems:\n\t.byte 0xA9, 0x00, 0x02, 0x01\n\t.byte 0x05, 0x00, 0x00, 0x00\n\ngOther:\n\t.byte 0x01, 0x00\n';
    const rules = readScratchCards(sourceOf({ 'asm/scratch_off_cards_data.s': table }), (n) => ({ 0xa9: 'pomeg_berry', 0x102: 'rare' })[n]);
    expect(rules).toMatchObject({ cards: 3, grand: { item: 'nugget', count: 1 }, prizes: ['pomeg_berry', 'rare'], count: 3, variables: SCRATCH_VARS });
    expect(readScratchCards(sourceOf({}), String)).toBeUndefined();
    expect(readScratchCards(sourceOf({ 'asm/scratch_off_cards_data.s': '' }), String)?.prizes).toEqual([]);
  });

  it('los textos salen de su banco', () => {
    const bank = Array.from({ length: 13 }, (_, i) => `t${i}{YESNO 0}`);
    expect(scratchCardsTexts(bank, (raw) => raw)).toEqual({ 'scratchCards.stop': 't6', 'scratchCards.lost': 't11', 'scratchCards.select': 't12' });
    expect(scratchCardsTexts([], String)['scratchCards.lost']).toBe('');
  });

  it('las órdenes del guion', () => {
    expect(single('ScratchOffCard')).toMatch(/special PlayScratchCards.*waitstate/);
    expect(single('GetScratchOffPrize 1, VAR_TEMP_x4002, VAR_TEMP_x4003')).toMatch(new RegExp(`copyvar \\S+ ${SCRATCH_VARS.items[1]}.*copyvar \\S+ ${SCRATCH_VARS.counts[1]}`));
  });

  it('sin sus ficheros no hay dibujos', () => {
    expect(scratchCardsPictures(sourceOf({}))).toEqual([]);
  });
});

describe('los récords del Frente', () => {
  it('un mensaje con la racha y la mejor; de la Fábrica, uno por nivel', () => {
    const { labels } = translate('scr_seq_0264_000:\n\tOpenFrontierRecords VAR_SPECIAL_x8001, VAR_SPECIAL_x8000, VAR_SPECIAL_x8003\n');
    // Cada instalación tiene su guion de ayuda: Torre, Fábrica, Castillo, Sala y Arcade.
    const helpers = Object.entries(labels).filter(([name]) => name.includes('_Extra')).map(([, label]) => JSON.stringify(label));
    expect(helpers).toHaveLength(5);
    expect(helpers.map((one) => RECORD_TEXTS.filter((text) => one.includes(`"${text}"`)))).toEqual([[RECORD_TEXTS[0]], [RECORD_TEXTS[1], RECORD_TEXTS[2]], ...Array(3).fill([RECORD_TEXTS[0]])]);
    expect(helpers.every((one) => one.includes('kept_streak') && one.includes('"record"'))).toBe(true);
  });
});
