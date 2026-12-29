import { describe, expect, it } from 'vitest';
import gameConfig from '../../../packages/pokefirered/public/data/game_config.json';
import { LineSlotsGame, SeededRandom, type LineSlotsRules, type RandomSource } from '../src';

const RULES = (gameConfig as unknown as { gameCorner: { lineSlots: LineSlotsRules } }).gameCorner.lineSlots;
const PRIZE = Object.fromEntries(RULES.prizes.map((p, i) => [p.id, i])) as Record<string, number>;
/** Un azar que da siempre esos números, por orden. */
const fixed = (...values: number[]): RandomSource => ({ nextInt: (max: number) => (values.shift() ?? 0) % max }) as unknown as RandomSource;
const start = (random: RandomSource, coins = 100, machine = 0): LineSlotsGame => new LineSlotsGame(RULES, machine, coins, 9999, random);
/** El número del sorteo que hace buscar ese premio. */
const rollFor = (prize: number): number => (prize === 0 ? 0 : RULES.odds[0]![prize - 1]!);

describe('la tragaperras de líneas de Rojo Fuego', () => {
  it('las reglas del original: rodillos, líneas y premios', () => {
    expect(RULES.symbols).toEqual(['7', 'rocket', 'pikachu', 'psyduck', 'cherries', 'magnemite', 'shellder']);
    expect(RULES.reels.map((r) => r.length)).toEqual([21, 21, 21]);
    expect(RULES.lines.map((l) => l.minBet)).toEqual([3, 2, 1, 2, 3]);
    expect(RULES.prizes.map((p) => p.payout)).toEqual([0, 2, 6, 8, 15, 100, 300]);
    expect(RULES.prizes.map((p) => p.symbols)).toEqual([[], [4], [4], [5, 6], [2, 3], [1], [0]]);
    expect(RULES.odds.map((o) => o.length)).toEqual([6, 6, 6, 6, 6, 6]);
    expect(RULES.odds[0]).toEqual([0x1fa1, 0x2eab, 0x3630, 0x39f3, 0x3bd4, 0x3bfc]);
  });

  it('las fichas: de una en una, el máximo, lo que quede y al levantarse', () => {
    const game = start(fixed(), 5);
    expect([game.addCoin(), game.bet, game.coins, game.ready]).toEqual([true, 1, 4, false]);
    expect([game.betMax(), game.bet, game.coins, game.ready]).toEqual([true, 3, 2, true]);
    expect([game.addCoin(), game.betMax()]).toEqual([false, false]);
    game.quit();
    expect([game.bet, game.coins]).toEqual([0, 5]);
    const poor = start(fixed(), 2);
    poor.betMax();
    expect([poor.bet, poor.coins, poor.ready]).toEqual([2, 0, true]);
  });

  it.each(RULES.prizes.map((p, i) => [p.id, i] as const))('buscando «%s», lo que sale nunca es de otro premio mayor', (_id, prize) => {
    let hits = 0;
    for (let at = 0; at < 21 * 21; at++) {
      const game = start(fixed(rollFor(prize), at), 100);
      game.betMax();
      game.startSpin();
      expect(game.aim).toBe(prize);
      for (const [reel, next] of [at % 21, Math.floor(at / 21), (at * 5) % 21].entries()) {
        const stopped = game.stopReel(reel, next);
        // Como mucho deja correr cuatro casillas.
        expect((next - stopped + 21) % 21).toBeLessThanOrEqual(4);
      }
      const result = game.settle();
      if (result.prize === prize) hits++;
      expect(result.payout > 0).toBe(result.lines.length > 0);
    }
    expect(hits).toBeGreaterThan(0);
  });

  it('el premio grande se busca hasta que se gana algo', () => {
    const game = start(fixed(rollFor(PRIZE['7']!), 0, 0), 100);
    game.startSpin();
    expect(game.aim).toBe(PRIZE['7']);
    game.startSpin();
    expect(game.aim).toBe(PRIZE['7']);
    game.bet = 3;
    // Los tres sietes están en la casilla 0: en la fila de arriba con el rodillo en la 20.
    game.positions.fill(20);
    // Y de paso salen otros dos premios pequeños abajo y en diagonal: se suman.
    expect(game.settle()).toEqual({ prize: PRIZE['7'], payout: 308, lines: [1, 3, 4] });
    expect([game.aim, game.jackpots, game.payout, game.bet]).toEqual([0, 1, 308, 0]);
  });

  it('cada línea cuenta desde su apuesta, y las cerezas solo en el primer rodillo', () => {
    const at = (bet: number, ...positions: number[]) => {
      const game = start(fixed(), 100);
      game.bet = bet;
      positions.forEach((p, i) => { game.positions[i] = p; });
      return game.settle();
    };
    // Tres sietes en el centro.
    expect(at(1, 19, 19, 19)).toEqual({ prize: PRIZE['7'], payout: 300, lines: [2] });
    // Arriba, con una sola ficha no cuenta.
    expect(at(1, 20, 20, 20).payout).toBe(0);
    // Una cereza en el centro del primero y, según el segundo, otra al lado.
    expect(at(1, 0, 6, 0)).toEqual({ prize: PRIZE['cherries2'], payout: 2, lines: [2] });
    expect(at(1, 0, 0, 0)).toEqual({ prize: PRIZE['cherries3'], payout: 6, lines: [2] });
  });

  it('se cobra ficha a ficha, sin pasar de las que caben', () => {
    const game = start(fixed(), 9998);
    game.payout = 5;
    game.collect(1);
    expect([game.coins, game.payout]).toEqual([9999, 4]);
    game.collect();
    expect([game.coins, game.payout]).toEqual([9999, 0]);
    game.payout = 3;
    game.coins = 10;
    game.quit();
    expect([game.coins, game.payout]).toEqual([13, 0]);
  });

  it('una máquina que no existe es la primera, y unas reglas vacías no revientan', () => {
    const lost = start(fixed(rollFor(2)), 10, 99);
    lost.startSpin();
    expect(lost.aim).toBe(2);
    const empty = new LineSlotsGame({ ...RULES, reels: [[], [], []], odds: [] }, 0, 3, 9, fixed());
    empty.startSpin();
    expect([empty.symbolAt(0, 0), empty.symbolAt(7, 0), empty.stopReel(0, 5)]).toEqual([0, 0, 0]);
  });

  it('a la larga sale de todo en las seis máquinas, que son generosas: busca los sietes un 6 % de las veces', () => {
    const seen = new Set<number>();
    for (let machine = 0; machine < 6; machine++) {
      const random = new SeededRandom(machine + 1);
      const game = new LineSlotsGame(RULES, machine, 0, 1e9, random);
      let [paid, staked] = [0, 0];
      for (let i = 0; i < 4000; i++) {
        game.coins = 3;
        game.betMax();
        staked += 3;
        game.startSpin();
        for (const reel of [0, 1, 2]) game.stopReel(reel, random.nextInt(21));
        const { prize, payout } = game.settle();
        game.collect();
        seen.add(prize);
        paid += payout;
      }
      expect(paid / staked).toBeGreaterThan(1);
      expect(paid / staked).toBeLessThan(6);
      expect(game.spins).toBe(4000);
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});
