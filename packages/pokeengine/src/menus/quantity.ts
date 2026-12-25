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
