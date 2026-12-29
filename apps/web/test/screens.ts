import type { SeededRandom } from '@pokejs/core';
import type { Answers } from './harness';

/** El fallo de una pantalla: las cuentas no cuadran. */
const check = (ok: boolean, what: string): void => {
  if (!ok) throw new Error(what);
};

/**
 * Las pantallas con reglas detrás (tiendas, cajas, adornos, concursos, licuadora, minería, casino, recordador), usadas al azar como lo haría
 * alguien: tocando lo que se ve en ellas. En cada una se comprueba lo que no puede fallar nunca.
 */
export const screensAtRandom = (random: SeededRandom): Answers => {
  const below = (n: number): number => (n > 0 ? random.nextInt(n) : 0);
  const some = async (times: number, act: () => Promise<void>): Promise<void> => {
    for (let i = 0; i < times; i++) await act();
  };
  return {
    runMartBuy: (shop) => some(4, async () => {
      if (shop.rows.length === 0) return;
      const row = below(shop.rows.length);
      const ask = shop.ask(row);
      const [money, had] = [shop.money(), shop.inBag(shop.rows[row]!.itemId)];
      if (ask.max < 1) return;
      const quantity = ask.single ? 1 : 1 + below(Math.min(ask.max, 20));
      check(shop.confirmText(row, quantity).length > 0, 'la tienda no pregunta nada');
      const { ok, messages } = await shop.buy(row, quantity);
      check(messages.length > 0, 'la tienda no dice nada');
      if (ok) check(shop.money() === money - ask.unitPrice * quantity, `se ha cobrado mal: ${money} → ${shop.money()} por ${quantity} a ${ask.unitPrice}`);
      else check(shop.money() === money && shop.inBag(shop.rows[row]!.itemId) === had, 'no se ha vendido, pero algo ha cambiado');
    }),
    runMartSell: (shop) => some(3, async () => {
      const [item, owned] = ([['oran_berry', 50], ['potion', 1], ['bicycle', 1], ['nugget', 1]] as const)[below(4)]!;
      const ask = shop.ask(item, owned);
      if (ask.max < 1) return check(ask.message.length > 0, 'no dice por qué no lo compra');
      const money = shop.money();
      check(shop.confirmText(item, 1).length > 0, 'la tienda no pregunta nada');
      const { ok } = await shop.sell(item, 1);
      check(shop.money() === (ok ? Math.min(999_999, money + ask.unitPrice) : money), `se ha pagado mal: ${money} → ${shop.money()}`);
    }),
    runPokemonStorage: async (pc) => {
      const everyone = (): number => pc.party().length + (pc.holding() ? 1 : 0) + (pc.heldArea()?.filter(Boolean).length ?? 0) + Array.from({ length: pc.boxCount }, (_, b) => pc.boxMons(b).filter(Boolean).length).reduce((a, b) => a + b, 0);
      const spot = () => (random.nextInt(2) ? { area: 'party' as const, index: below(6) } : { area: 'box' as const, box: below(2), index: below(30) });
      if (pc.mode === 'select') {
        const chosen = spot();
        const mon = chosen.area === 'party' ? pc.party()[chosen.index] : pc.boxMons(chosen.box)[chosen.index];
        if (mon && (pc.selectable?.(mon) ?? true)) pc.select?.(chosen);
        return;
      }
      let total = everyone();
      /** El rectángulo que se lleva en la mano: se deja en otro igual. */
      let area = { column: 0, row: 0, columns: 1, rows: 1 };
      await some(25, async () => {
        const what = below(12);
        if (what === 0) await pc.withdraw(below(2), below(30));
        else if (what === 1) await pc.store(below(6), below(2));
        else if (what === 2 && !pc.holding()) await pc.pickUp(spot());
        else if (what === 3 && pc.holding()) await pc.place(spot());
        else if (what === 4 && random.nextInt(4) === 0) { if ((await pc.release(spot())).ok) total--; }
        else if (what === 5) pc.mark(spot(), below(16));
        else if (what === 6 && !pc.holding() && !pc.heldArea()) pc.grabArea((area = { column: below(3), row: below(3), columns: 1 + below(3), rows: 1 + below(2) }));
        else if (what === 7 && pc.heldArea()) pc.placeArea({ ...area, column: below(4), row: below(4) });
        else if (what === 8) await pc.takeItem(spot());
        else if (what === 9) await pc.giveItem(spot(), 'oran_berry');
        else if (what === 10) {
          const theme = pc.wallpaperThemes()[0]!;
          pc.setWallpaper(pc.current(), theme.wallpapers[below(theme.wallpapers.length)]!.id);
          pc.rename(pc.current(), 'AZAR');
          check(pc.boxName(pc.current()) === 'AZAR', 'la caja no cambia de nombre');
        } else pc.setCurrent(below(pc.boxCount));
        check(everyone() === total, `en el PC había ${total} Pokémon y hay ${everyone()}`);
        check(pc.party().length >= 1 && pc.party().length <= 6, `equipo de ${pc.party().length}`);
      });
      // No se puede salir con uno en la mano.
      for (let i = 0; i < 30 && pc.holding(); i++) await pc.place({ area: 'box', box: 5, index: i });
      for (let i = 0; i < 14 && pc.heldArea(); i++) { pc.setCurrent(i); pc.placeArea({ ...area, column: 0, row: 0 }); }
    },
    runDecorationMenu: async (room) => {
      check(room.menuDescriptions().length > 0, 'el menú de adornos no se explica');
      for (const { id, owned, capacity, name } of room.categories()) {
        check(owned <= capacity && name.length > 0, `${id}: ${owned}/${capacity}`);
        const items = room.items(id);
        if (items.length === 0) continue;
        const index = below(items.length);
        if (room.checkPlace(id, index) === null) await room.place(id, index);
        const toss = room.checkToss(id, index);
        check(toss.message.length > 0, 'no dice si se puede tirar');
        if (toss.ok) {
          room.toss(id, index);
          check(room.items(id).length === items.length - 1, 'se ha tirado y sigue ahí');
        }
      }
      room.checkAny();
      if (room.checkPutAway() === null) await room.putAway();
    },
    pickDecorationSpot: async ({ start }) => (random.nextInt(4) === 0 ? null : start),
    runMoveRelearner: async (view, choose) => {
      check(view.moves.length > 0, 'no hay nada que recordar');
      await choose(random.nextInt(4) === 0 ? -1 : below(view.moves.length), { message: async () => undefined, ask: async () => random.nextInt(2) === 0, chooseMoveToForget: async () => random.nextInt(5) });
    },
    runContest: async (contest) => {
      const { game } = contest;
      for (let round = 0; round < 5; round++) {
        const moves = await contest.aiMoves();
        game.setChosenMoves(moves.map((m, i) => m ?? game.contestants[i]!.moves[below(game.contestants[i]!.moves.length)] ?? null));
        for (let turn = 0; turn < 4; turn++) game.doAppeal(turn);
        game.finishRound();
        if (!game.nextRound()) break;
      }
      contest.finish();
      check([...game.finalStandings().place].sort().join() === '0,1,2,3', 'el concurso no tiene cuatro puestos');
      await contest.markSeen();
    },
    runBerryBlender: async (blender) => {
      const ready = await blender.start('oran_berry');
      if (!ready) return;
      const { game, berries } = ready;
      let frames = 0;
      while (!game.finished && frames < 60 * 60 * 10) game.step(game.proximity(game.arrowPos, 0) === (random.nextInt(5) ? 2 : 1) || (++frames % 97 === 0));
      check(game.finished, 'la licuadora no acaba');
      while (!game.slowDown()) { /* hasta que se para */ }
      const { block } = blender.finish(game, berries) as unknown as { block?: unknown };
      void block;
      check(['yes', 'no_berries', 'case_full'].includes(blender.playAgain()), 'no se sabe si se puede repetir');
    },
    playMining: async (mine) => {
      for (let i = 0; i < 200 && !mine.game.collapsed && !mine.game.complete; i++) mine.game.hit(random.nextInt(2) ? 'hammer' : 'pickaxe' as never, below(12), below(8));
      if (mine.itemName(0)) await mine.take(0);
    },
    playSlotMachine: async (game) => {
      for (let spin = 0; spin < 20 && game.coins > 3; spin++) {
        if (game.bet === 0) for (let i = 0; i <= below(3); i++) game.addCoin();
        game.startSpin();
        for (const reel of [0, 1, 2]) game.stopReel(reel, below(game.symbolsPerReel));
        game.settle();
        check(game.coins >= 0 && game.coins <= game.maxCoins, `${game.coins} fichas`);
      }
      game.quit();
    },
    playFlipCards: async (game) => {
      for (let hand = 0; hand < 20 && !game.full; hand++) {
        game.deal();
        check(game.level >= 1 && game.level <= game.rules.levels.length, `el nivel ${game.level}`);
        // Se levantan cartas al azar hasta la bomba, hasta encontrarlo todo o hasta cansarse.
        let outcome: 'quit' | 'won' | 'lost' = 'quit';
        for (let n = 0; n < 6 && outcome === 'quit'; n++) if (game.flip(below(25)) === 0) outcome = 'lost'; else if (game.cleared) outcome = 'won';
        const before = game.coins + game.payout;
        game.collect();
        check(game.coins === Math.min(game.maxCoins, before), 'levantar cartas paga mal');
        game.finish(outcome);
      }
    },
    playLineSlots: async (game) => {
      for (let spin = 0; spin < 20 && game.coins > 3; spin++) {
        if (random.nextInt(2)) game.betMax();
        else for (let i = 0; i <= below(3); i++) game.addCoin();
        const before = game.coins;
        game.startSpin();
        for (const [reel, strip] of game.rules.reels.entries()) game.stopReel(reel, below(strip.length));
        const { payout } = game.settle();
        game.collect();
        check(game.coins === Math.min(game.maxCoins, before + payout), 'la tragaperras de líneas paga mal');
      }
      game.quit();
    },
    playRoulette: async (game, { hour }) => {
      for (let ball = 0; ball < 18 && game.canPlay(); ball++) {
        const kind = (['color', 'poke', 'single'] as const)[below(3)]!;
        const pick = { kind, color: below(game.rules.colors.length), poke: below(game.rules.pokes.length) } as never;
        if (game.isSpent(pick)) continue;
        const before = game.coins;
        const { won, payout, slot } = game.throwBall(pick, below(360), hour());
        check(game.inSelection(slot, pick) === won && game.coins === Math.min(game.maxCoins, before - game.minBet + payout), 'la ruleta paga mal');
        if (game.roundOver) game.clearBoard();
      }
    },
  };
};
