import { TilePosition, type DecorationController } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, startGame, type Answers, type Game } from './harness';
import { orders } from './orders';

const SAVE = '17b-secret-base';
const placed = (game: Game) => game.app.session.requirePlayer().data.secretBase?.decorations ?? [];
/** La base vacía, con todos los adornos que hay en el PC. */
const base = async (answers: Answers = {}, decorations: readonly object[] = []): Promise<Game> => {
  const game = await startGame(SAVE, answers);
  const { data: before } = game.app.session.requirePlayer();
  const all = (await data.getDecorations()).decorations.map((d) => d.id);
  await game.moveTo(SAVE, before.location as never, { decorations: all, secretBase: { ...before.secretBase, decorations } });
  return game;
};

describe('decorar la base', () => {
  // Los muñecos y los cojines van encima de una mesa.
  it.each([['los que van en el suelo o en la pared', false], ['los muñecos y los cojines', true]] as const)('%s: cada uno se pone en algún sitio y, al guardarlo, la base queda como estaba', async (_name, onDesk) => {
    const { decorations } = await data.getDecorations();
    const desks = onDesk ? [{ id: 'heavy_desk', x: 9, y: 4 }] : [];
    const never: string[] = [];
    let spot: { x: number; y: number } | null = null;
    let menu: ((room: DecorationController) => Promise<void>) | null = null;
    const game = await base({
      // Al salir vuelve el menú del PC: se cierra.
      choose: async () => -1,
      showMessage: async () => true,
      runDecorationMenu: async (room) => menu?.(room),
      pickDecorationSpot: async () => { const at = spot; spot = null; return at as never; },
    }, desks);
    await orders(game, ['special', 'DoSecretBasePCTurnOffEffect']);
    const open = (what: (room: DecorationController) => Promise<void>): Promise<void> => (menu = what, orders(game, ['special', 'ShowSecretBaseDecorationMenu']));
    const { width, height } = game.app.session.requireMap().data;
    const tiles = (): string => JSON.stringify([...game.app.session.tileOverrides].sort());
    await open(async () => undefined);
    const clean = tiles();
    for (const d of decorations.filter((x) => x.num > 0 && (x.permission === 'sprite') === onDesk)) {
      await open(async (room) => {
        const index = room.items(d.category).findIndex((i) => i.id === d.id);
        for (let i = 0; i < width * height && placed(game).length === desks.length; i++) {
          spot = { x: i % width, y: Math.floor(i / width) };
          await room.place(d.category, index);
          game.calls.length = 0;
        }
        // Puesto ya no se puede tirar ni volver a poner.
        if (placed(game).length > desks.length) expect([room.checkPlace(d.category, index), room.checkToss(d.category, index).ok]).toEqual([expect.any(String), false]);
      });
      const own = placed(game)[desks.length];
      if (!own) { never.push(d.id); continue; }
      expect(own.id).toBe(d.id);
      await open(async (room) => {
        expect(room.checkPutAway()).toBeNull();
        spot = { x: own.x, y: own.y };
        await room.putAway();
      });
      expect(placed(game)).toEqual(desks);
      expect(tiles()).toBe(clean);
    }
    expect(never).toEqual([]);
  }, 120_000);

  it('guardar una mesa se lleva lo que tiene encima; donde no hay nada, lo dice; y sobre el PC se deja', async () => {
    const spots = [{ x: 0, y: 0 }, { x: 9, y: 4 }, { x: 8, y: 6 }];
    const game = await base({
      choose: async () => -1,
      showMessage: async () => true,
      runDecorationMenu: (room) => room.putAway(),
      pickDecorationSpot: async () => (spots.shift() ?? null) as never,
    }, [{ id: 'heavy_desk', x: 9, y: 4 }, { id: 'pikachu_doll', x: 9, y: 4 }, { id: 'red_brick', x: 3, y: 4 }]);
    await orders(game, ['special', 'ShowSecretBaseDecorationMenu']);
    expect(placed(game).map((p) => p.id)).toEqual(['heavy_desk', 'red_brick']);
    spots.push({ x: 9, y: 4 });
    await orders(game, ['special', 'ShowSecretBaseDecorationMenu']);
    expect(placed(game).map((p) => p.id)).toEqual(['red_brick']);
  });

  it('pisar las alfombras, los globos y la puerta hace lo suyo', async () => {
    const mats = ['red_balloon', 'blue_balloon', 'yellow_balloon', 'mud_ball', 'jump_mat', 'spin_mat', 'glitter_mat', 'c_low_note_mat', 'breakable_door', 'sand_ornament'];
    for (const id of mats) {
      const game = await base({}, [{ id, x: 4, y: 5 }]);
      for (const [x, y, direction] of [[4, 4, 'down'], [4, 6, 'up'], [3, 5, 'right']] as const) {
        game.app.session.player = game.app.session.requirePlayer().moveTo(game.app.session.requireMap().id, TilePosition.of(x, y), direction);
        const before = game.calls.length;
        await game.walk(direction);
        await new Promise((r) => setTimeout(r, 0));
        expect([id, game.calls.length > before]).toEqual([id, true]);
        await game.send({ type: 'player.interact' });
      }
    }
  });

  it('dejar la base: desde dentro se sale a la entrada, desde fuera se cierra', async () => {
    const inside = await base();
    inside.app.session.player = inside.app.session.requirePlayer().with({ dynamicWarp: { mapConstant: 'Route111', warpId: null, x: 20, y: 60 } });
    await orders(inside, ['special', 'GetSecretBaseNearbyMapName'], ['special', 'DoSecretBasePCTurnOffEffect'], ['special', 'InitSecretBaseDecorationSprites'], ['special', 'MoveOutOfSecretBase']);
    expect([inside.app.session.requirePlayer().data.secretBase, inside.app.session.requirePlayer().data.location.mapId]).toEqual([null, 'Route111']);
    const outside = await base();
    await outside.moveTo(SAVE, { mapId: 'Route111', position: { x: 20, y: 60 }, facing: 'up' });
    await orders(outside, ['special', 'MoveOutOfSecretBaseFromOutside']);
    expect(outside.app.session.requirePlayer().data.secretBase).toBeNull();
  });
});
