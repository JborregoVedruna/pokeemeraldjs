import type { PadButton } from '../input/VirtualPad';
import type { MenuContext } from './ui';

/** Otra cantidad con la cruceta (AdjustQuantityAccordingToDPadInput): arriba y abajo de uno en uno, dando la vuelta; a los lados, de diez en diez. */
export const stepQuantity = (quantity: number, max: number, button: PadButton): number => {
  if (button === 'up') return quantity >= max ? 1 : quantity + 1;
  if (button === 'down') return quantity <= 1 ? max : quantity - 1;
  if (button === 'right') return Math.min(max, quantity + 10);
  if (button === 'left') return Math.max(1, quantity - 10);
  return quantity;
};

/** Una cantidad que se elige cifra a cifra, y la cifra en la que se está (0, las unidades). */
export interface AmountEntry {
  readonly amount: number;
  readonly digit: number;
}

/** Lo que hace la cruceta con ella: a los lados, otra cifra; arriba y abajo, uno más o uno menos en esa, sin salirse de 0 a `max`. */
export const stepAmount = ({ amount, digit }: AmountEntry, max: number, button: PadButton): AmountEntry => {
  const last = String(max).length - 1;
  if (button === 'left') return { amount, digit: digit === last ? 0 : digit + 1 };
  if (button === 'right') return { amount, digit: digit === 0 ? last : digit - 1 };
  const step = button === 'up' ? 10 ** digit : button === 'down' ? -(10 ** digit) : 0;
  return { amount: Math.min(max, Math.max(0, amount + step)), digit };
};

/**
 * Elegir cuántos.
 * @param show Enseña la cantidad cada vez que cambia.
 * @returns Cuántos, o 0 si se cancela con B.
 */
export const askQuantity = async (ctx: MenuContext, max: number, show: (quantity: number) => void): Promise<number> => {
  let quantity = 1;
  for (;;) {
    show(quantity);
    const button = await ctx.input.nextRepeating();
    if (button === 'a' || button === 'b') {
      ctx.sound('select');
      return button === 'a' ? quantity : 0;
    }
    const next = stepQuantity(quantity, max, button);
    if (next !== quantity) ctx.sound('select');
    quantity = next;
  }
};
