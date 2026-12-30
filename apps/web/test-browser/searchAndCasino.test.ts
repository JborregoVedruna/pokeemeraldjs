import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouletteGame, SlotMachineGame, type PadButton } from '@pokejs/pokeengine';
import { openMenu, sees } from './kanto';
import { at, orders, playThrough } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => { s.destroy(); vi.restoreAllMocks(); });

const tap = async (...buttons: PadButton[]): Promise<void> => { for (const b of buttons) { await s.press(b); await s.run(20); } };
const coins = (): number => s.app.session.requirePlayer().data.coins ?? 0;

describe('el buscador de la Pokédex', () => {
  /** La Pokédex con tres capturados, ya en el buscador (SELECT). */
  const open = async (): Promise<void> => {
    const all = ['treecko', 'grovyle', 'torchic'];
    s = await at('26i-pokedex', { player: (p) => ({ ...p, pokedex: { seen: all, caught: all } }) });
    await openMenu(s, 'POKéDEX');
    await s.run(120);
    await tap('select');
    await s.run(120);
  };

  it('por la letra: sale quien toca, o se avisa de que no hay nadie', async () => {
    await open();
    // NOMBRE, y la lista entera de letras, arriba y abajo hasta los topes.
    await tap('a', 'a', ...Array<PadButton>(11).fill('down'), ...Array<PadButton>(11).fill('up'), 'b');
    // ABC no la tiene ninguno de los tres: abajo hasta OK.
    await tap('a', 'down', 'a', ...Array<PadButton>(5).fill('down'), 'a');
    await s.run(200);
    await sees(s, 'No matching');
    await tap('a');
    // Con la letra quitada salen todos, en una lista nueva.
    await tap(...Array<PadButton>(5).fill('up'), 'a', 'up', 'a', ...Array<PadButton>(5).fill('down'), 'a');
    await s.run(200);
    await sees(s, 'Search completed');
    await tap('a');
    await s.run(150);
    expect(s.texts().join(' ')).toMatch(/GROVYLE|Grovyle|TREECKO|Treecko/);
    expect(s.errors).toEqual([]);
  });

  it('el orden se cambia sin buscar, y CANCEL sale', async () => {
    await open();
    await tap('right', 'a', 'a', 'down', 'a', 'down', 'down', 'a');
    await s.run(150);
    expect(s.texts().length).toBeGreaterThan(0);
    await tap('select');
    await s.run(120);
    await tap('right', 'right', 'a');
    await s.run(120);
    expect(s.errors).toEqual([]);
  });
});

describe('el casino', () => {
  /** Las tiradas de tiempo de rodillo que se digan, una detrás de otra. */
  const reelTimes = (...list: { spins: number; explodes: boolean }[]): void => {
    const real = SlotMachineGame.prototype.startSpin;
    vi.spyOn(SlotMachineGame.prototype, 'startSpin').mockImplementation(function (this: SlotMachineGame) {
      const reelTime = list.shift();
      return { ...real.call(this), ...(reelTime ? { reelTime } : {}) };
    });
  };

  it('las tragaperras: tiempo de rodillo, el que explota, y sin fichas para apostar se dice', async () => {
    s = await at('09-mauville', { player: (p) => ({ ...p, coins: 7 }) });
    reelTimes({ spins: 3, explodes: false }, { spins: 0, explodes: true }, { spins: 0, explodes: false });
    // Ni premios ni tiradas gratis: con buena suerte, las fichas no se acabarían nunca.
    const real = SlotMachineGame.prototype.settle;
    vi.spyOn(SlotMachineGame.prototype, 'settle').mockImplementation(function (this: SlotMachineGame) {
      const before = this.coins;
      const result = real.call(this);
      Object.assign(this, { coins: before, bet: 0 });
      return { ...result, payout: 0, replay: false, matches: [], lines: [], bonus: null };
    });
    const bet: PadButton[] = ['up', 'a', 'a', 'a', 'a', 'down', 'a'];
    let i = 0;
    const read = await playThrough(s, 'las tragaperras', orders(s, ['playslotmachine', 0]), () => (i > 400 && i % 5 === 0 ? 'b' : bet[i++ % bet.length]!), { limit: 60_000 });
    // Con menos de tres no se puede apostar de golpe; sin ninguna, se acaba.
    expect([...read].join(' ')).toMatch(/run out/);
    expect(coins()).toBe(0);
  });

  it('las tragaperras: con el máximo de fichas se avisa, y se sale con B', async () => {
    const maxCoins = 9999;
    s = await at('09-mauville', { player: (p) => ({ ...p, coins: maxCoins }) });
    // Un premio que devuelve lo apostado.
    const real = SlotMachineGame.prototype.settle;
    vi.spyOn(SlotMachineGame.prototype, 'settle').mockImplementation(function (this: SlotMachineGame) {
      const result = real.call(this);
      this.coins = maxCoins;
      return result;
    });
    let spun = 0;
    const read = await playThrough(s, 'las tragaperras', orders(s, ['playslotmachine', 0]), () => (++spun < 60 ? (spun % 5 === 1 ? 'up' : 'a') : spun % 3 === 0 ? 'b' : 'a'), { limit: 30_000 });
    expect([...read].join('\n')).toMatch(/9,?999/);
  });

  it('la ruleta: un Pokémon saca la bola de una casilla ocupada, y al quedarse sin fichas se acaba', async () => {
    s = await at('09-mauville', { player: (p) => ({ ...p, coins: 3 }) });
    const real = RouletteGame.prototype.throwBall;
    let thrown = 0;
    vi.spyOn(RouletteGame.prototype, 'throwBall').mockImplementation(function (this: RouletteGame, ...args) {
      const result = real.apply(this, args);
      // Desde la cuarta bola se va a cero: con buena suerte la partida no se acabaría nunca.
      if (thrown >= 3) this.coins = 0;
      return { ...result, landing: 'helped' as never, helper: (thrown++ % 2) as never };
    });
    // A las preguntas, que sí; en el tablero, cada vez otra casilla.
    const board: PadButton[] = ['a', 'right', 'a', 'down'];
    let i = 0;
    const read = await playThrough(s, 'la ruleta', orders(s, ['setvar', 'VAR_0x8004', 0], ['special', 'PlayRoulette']), (texts) => (texts.includes('YES') ? 'a' : board[i++ % board.length]!), { limit: 120_000 });
    expect([thrown > 1, coins()]).toEqual([true, 0]);
    expect([...read].join('\n').length).toBeGreaterThan(20);
  });
});
