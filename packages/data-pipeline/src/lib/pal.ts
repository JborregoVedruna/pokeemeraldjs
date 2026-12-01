import type { Rgb } from './png';

/** Lee una paleta JASC-PAL (formato .pal de pokeemerald). */
export const parseJascPal = (text: string): Rgb[] => {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines[0] !== 'JASC-PAL') throw new Error('Paleta no JASC-PAL');
  const count = Number(lines[2]);
  return lines.slice(3, 3 + count).map((l) => {
    const [r = 0, g = 0, b = 0] = l.split(/\s+/).map(Number);
    return [r, g, b] as const;
  });
};
