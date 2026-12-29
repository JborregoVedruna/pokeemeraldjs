import { describe, expect, it } from 'vitest';
import { stepAmount, stepQuantity, type AmountEntry } from '../src/menus/quantity';

describe('elegir cantidades', () => {
  it('de una en una dando la vuelta, y de diez en diez sin darla', () => {
    expect([stepQuantity(5, 5, 'up'), stepQuantity(1, 5, 'down'), stepQuantity(3, 20, 'right'), stepQuantity(15, 20, 'right'), stepQuantity(15, 20, 'left'), stepQuantity(3, 20, 'left'), stepQuantity(3, 20, 'start')]).toEqual([1, 5, 13, 20, 5, 1, 3]);
  });

  it('cifra a cifra: a los lados se cambia de cifra y la cantidad no se sale', () => {
    const press = (entry: AmountEntry, ...buttons: ('up' | 'down' | 'left' | 'right' | 'start')[]): AmountEntry => buttons.reduce((e, b) => stepAmount(e, 2500, b), entry);
    const zero = { amount: 0, digit: 0 };
    expect(press(zero, 'up', 'left', 'up', 'up')).toEqual({ amount: 21, digit: 1 });
    // De la última cifra se pasa a la primera, y al revés.
    expect([press(zero, 'right').digit, press(zero, 'left', 'left', 'left', 'left').digit]).toEqual([3, 0]);
    expect([press(zero, 'right', 'up', 'up', 'up').amount, press(zero, 'down').amount, press({ amount: 7, digit: 2 }, 'start')]).toEqual([2500, 0, { amount: 7, digit: 2 }]);
  });
});
