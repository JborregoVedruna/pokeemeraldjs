/** Los intercambios con gente del juego (NARC a/1/1/2, `struct NPCTrade`). */
import type { InGameTrade } from '@pokejs/core';
import type { HeartGoldSource } from './source';

const NARC = 'a/1/1/2';
const SIZE = 0x54;
/** El banco con los motes y, detrás, los dueños. */
export const TRADE_BANK = '0200';
/** La carta de GBA que se pone en lugar de las de DS, que el catálogo no tiene. */
const LETTER = 'wood_mail';

/** Los intercambios, por su número. `species` e `item`: los nombres del motor, por su número en HeartGold. */
export const readTrades = (source: HeartGoldSource, texts: readonly string[], species: ReadonlyMap<number, string>, item: ReadonlyMap<number, string>): InGameTrade[] => {
  const entries = source.narc(NARC).filter((e) => e.length >= SIZE);
  return entries.map((entry, i) => {
    const at = (n: number): number => entry.readUInt32LE(n * 4);
    const held = at(15);
    const personality = at(14);
    const letter = /_mail$/.test(item.get(held) ?? '');
    return {
      nickname: (texts[i] ?? '').toUpperCase(), species: species.get(at(0)) ?? '',
      ivs: { hp: at(1), attack: at(2), defense: at(3), speed: at(4), spAttack: at(5), spDefense: at(6) },
      abilityNum: personality & 1, otId: at(8) & 0xffff, otName: (texts[i + entries.length] ?? '').toUpperCase(), personality,
      heldItem: held ? (item.get(held)?.replace(/^\w+_mail$/, LETTER) ?? null) : null, ...(letter ? { letter: 'mail.letter' } : {}), conditions: [9, 10, 11, 12, 13].map(at), sheen: at(17), requestedSpecies: species.get(at(19)) ?? '',
    } as unknown as InGameTrade;
  });
};
