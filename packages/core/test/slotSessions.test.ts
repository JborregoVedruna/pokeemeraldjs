import { describe, expect, it } from 'vitest';
import gameConfig from '../../../packages/pokeemerald/public/data/game_config.json';
import { SeededRandom, SlotMachineGame, type SlotMachineRules } from '../src';

/** Miles de tiradas con las tragaperras de verdad: con cada apuesta, cada máquina y parando los rodillos en cualquier sitio. */
const RULES = gameConfig.gameCorner.slots as unknown as SlotMachineRules;
const MAX = 9999;

const session = (machine: number, bet: number, seed: number, spins: number) => {
  const random = new SeededRandom(seed);
  const game = new SlotMachineGame(RULES, machine, 5000, MAX, random);
  const seen = { bonus: new Set<string>(), matches: new Set<string>(), reelTime: 0, extra: 0, replays: 0, paid: 0, bet: 0 };
  for (let i = 0; i < spins && game.coins >= bet; i++) {
    const before = game.coins + game.bet;
    while (game.bet < bet) expect(game.addCoin()).toBe(true);
    const staked = game.bet;
    const { reelTime, speed } = game.startSpin();
    expect(speed).toBeGreaterThan(0);
    if (reelTime) seen.reelTime++;
    for (const reel of [0, 1, 2]) {
      const stop = game.stopReel(reel, random.nextInt(game.symbolsPerReel));
      // La máquina gira como mucho cuatro casillas de más.
      expect(stop.extraTurns).toBeGreaterThanOrEqual(0);
      expect(stop.extraTurns).toBeLessThanOrEqual(4);
      expect(stop.position).toBeLessThan(game.symbolsPerReel);
      seen.extra += stop.extraTurns;
    }
    const result = game.settle();
    expect(game.coins).toBe(Math.min(MAX, before - staked + result.payout));
    expect(result.payout > 0 || result.replay || result.lines.length === 0).toBe(true);
    if (result.bonus) seen.bonus.add(result.bonus);
    if (result.replay) { seen.replays++; expect(game.bet).toBe(staked); } else expect(game.bet).toBe(0);
    result.matches.forEach((m) => seen.matches.add(m));
    seen.paid += result.payout;
    seen.bet += staked;
  }
  return { game, seen };
};

describe('sesiones enteras en la tragaperras', () => {
  it.each([1, 2, 3])('apostando %i: las cuentas cuadran en cada tirada y sale de todo', (bet) => {
    const matches = new Set<string>();
    const bonus = new Set<string>();
    let [extra, reelTime, replays] = [0, 0, 0];
    for (let machine = 0; machine < 6; machine++)
      for (let seed = 1; seed <= 6; seed++) {
        const { game, seen } = session(machine, bet, seed * 31 + machine, 400);
        seen.matches.forEach((m) => matches.add(m));
        seen.bonus.forEach((b) => bonus.add(b));
        extra += seen.extra;
        reelTime += seen.reelTime;
        replays += seen.replays;
        expect(game.jackpots === 0 || seen.bonus.has('big')).toBe(true);
      }
    expect(matches.size).toBeGreaterThanOrEqual(6);
    expect([...bonus].sort()).toEqual(['big', 'reg']);
    expect(Math.min(extra, reelTime, replays)).toBeGreaterThan(0);
  }, 60_000);

  it('levantarse devuelve la apuesta, y no se apuesta lo que no se tiene', () => {
    const game = new SlotMachineGame(RULES, 0, 2, MAX, new SeededRandom(1));
    expect(() => game.startSpin()).toThrow('no hay apuesta');
    expect([game.addCoin(), game.addCoin(), game.addCoin(), game.betMax()]).toEqual([true, true, false, false]);
    game.quit();
    expect([game.coins, game.bet]).toEqual([2, 0]);
  });
});
