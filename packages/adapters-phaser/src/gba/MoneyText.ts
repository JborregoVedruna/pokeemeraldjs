import { GLYPH_BASE } from './GbaFonts';

/** CHAR_SPACER: el hueco que usa el original para alinear cifras. */
export const SPACER = String.fromCodePoint(GLYPH_BASE + 0x77);

/**
 * PrintMoneyAmount (money.c): huecos delante para que las cifras queden a la derecha y "¥cantidad".
 * Con `x` = CalculateMoneyTextHorizontalPosition.
 */
export const moneyString = (amount: number): { text: string; x: number } => {
  const digits = String(Math.max(0, Math.floor(amount)));
  const spaces = Math.max(0, (digits.length > 8 ? 10 : 8) - digits.length);
  return { text: `${SPACER.repeat(spaces)}¥${digits}`, x: digits.length > 8 ? 34 : 26 };
};

/** Número alineado a la derecha con huecos (STR_CONV_MODE_RIGHT_ALIGN). */
export const rightAligned = (n: number, digits: number): string => String(n).padStart(digits, SPACER);
