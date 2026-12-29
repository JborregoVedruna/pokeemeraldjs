import { describe, expect, it } from 'vitest';
import { collectGift, isSaving, moveSavings, savingsLimit, saveWinnings, waitingGift, type PlayerState, type SavingsConfig } from '../src';
import { makePlayer, makePokemon } from './helpers';

const CONFIG: SavingsConfig = {
  active: 'SAVING', balance: 'SAVED', max: 10_000, share: 4, bought: 'BOUGHT', waiting: ['G1', 'G2'], notice: 'CALL',
  once: [{ item: 'potion', quantity: 1, at: 900, cost: 600 }, { item: 'repel', quantity: 1, at: 2000, cost: 100 }, { item: 'scarf', quantity: 1, at: 9000, cost: 0 }],
  repeated: { every: 3000, gifts: [{ item: 'occa_berry', quantity: 5, cost: 100 }, { item: 'yache_berry', quantity: 5, cost: 100 }] },
};
const player = (money: number, vars: Record<string, number> = {}, flags = ['SAVING']): PlayerState => makePlayer({ x: 1, y: 1 }, 'down', [makePokemon('snorlax', 5)], { flags }).with({ money, vars });
/** Un azar que siempre da ese número. */
const always = (n: number) => ({ nextInt: () => n }) as never;
const vars = (p: PlayerState, ...names: string[]): number[] => names.map((n) => p.getVar(n));

describe('los ahorros', () => {
  it('se guarda la cuarta parte de lo ganado, sin pasarse del máximo', () => {
    const p = saveWinnings(player(1000), CONFIG, 402, always(0));
    expect([p.data.money, ...vars(p, 'SAVED')]).toEqual([900, 100]);
    const near = saveWinnings(player(5000, { SAVED: 9990, BOUGHT: 7 }), CONFIG, 4000, always(0));
    expect([near.data.money, ...vars(near, 'SAVED')]).toEqual([4990, 10_000]);
  });

  it('si no guarda, si se pierde dinero o si el juego no lo tiene, no cambia nada', () => {
    for (const [config, flags, earned] of [[CONFIG, [], 400], [undefined, ['SAVING'], 400], [CONFIG, ['SAVING'], -400]] as const) {
      const p = player(1000, {}, [...flags]);
      expect(saveWinnings(p, config, earned, always(0))).toBe(p);
    }
    expect([isSaving(player(0), CONFIG), isSaving(player(0, {}, []), CONFIG), isSaving(player(0, { SAVED: 10_000 }), CONFIG), isSaving(player(0), undefined)]).toEqual([true, false, false, false]);
  });

  it('al llegar a cada cantidad compra lo suyo una sola vez, y avisa', () => {
    const p = saveWinnings(player(9000, { SAVED: 800 }), CONFIG, 400, always(0));
    expect([...vars(p, 'SAVED', 'BOUGHT', 'G1', 'G2'), p.hasFlag('CALL')]).toEqual([300, 1, 1, 0, true]);
    expect(waitingGift(p, CONFIG)?.item).toBe('potion');
    // Lo ya comprado no se repite.
    expect(vars(saveWinnings(p.setVar('SAVED', 1000), CONFIG, 0, always(0)), 'BOUGHT', 'G2')).toEqual([1, 0]);
    // Con dinero de sobra, varios a la vez, hasta que no caben; y con todo lleno, ninguno.
    const rich = saveWinnings(player(0, { SAVED: 9900 }), CONFIG, 0, always(0));
    expect(vars(rich, 'SAVED', 'BOUGHT', 'G1', 'G2')).toEqual([9200, 3, 1, 2]);
    expect(saveWinnings(rich, CONFIG, 0, always(0))).toBe(rich);
  });

  it('cada tres mil, uno al azar', () => {
    const p = saveWinnings(player(9000, { SAVED: 5990, BOUGHT: 3 }), CONFIG, 80, always(1));
    expect(vars(p, 'SAVED', 'G1')).toEqual([5910, 5]);
    expect(waitingGift(p, CONFIG)).toMatchObject({ item: 'yache_berry', quantity: 5 });
    // Sin pasar de un múltiplo, nada; y puede no haber de estos, ni aviso.
    expect(vars(saveWinnings(player(9000, { SAVED: 5000, BOUGHT: 3 }), CONFIG, 80, always(1)), 'G1')).toEqual([0]);
    const { repeated: _r, notice: _n, ...plain } = CONFIG;
    expect(vars(saveWinnings(player(9000, { SAVED: 5990, BOUGHT: 3 }), plain, 80, always(1)), 'G1')).toEqual([0]);
    const quiet = saveWinnings(player(9000, { SAVED: 900 }), plain, 0, always(0));
    expect([...vars(quiet, 'G1'), quiet.hasFlag('CALL')]).toEqual([1, false]);
  });

  it('se mete y se saca lo que cabe', () => {
    const p = player(9000, { SAVED: 4000 });
    expect([savingsLimit(p, CONFIG, false), savingsLimit(p, CONFIG, true)]).toEqual([6000, 1000]);
    const totals = (q: PlayerState): number[] => [q.data.money, q.getVar('SAVED')];
    expect(totals(moveSavings(p, CONFIG, 500, false))).toEqual([8500, 4500]);
    expect(totals(moveSavings(p, CONFIG, 5000, true))).toEqual([10_000, 3000]);
    expect(totals(moveSavings(p, CONFIG, -5, true))).toEqual([9000, 4000]);
  });

  it('los regalos se recogen por orden', () => {
    const p = collectGift(player(0, { G1: 1, G2: 5 }), CONFIG);
    expect(vars(p, 'G1', 'G2')).toEqual([5, 0]);
    expect(waitingGift(collectGift(p, CONFIG), CONFIG)).toBeNull();
    expect(waitingGift(p, { ...CONFIG, waiting: [] })).toBeNull();
  });
});
