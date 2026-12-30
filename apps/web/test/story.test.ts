import { ItemId, MapId, TrainerId } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { badTexts, data, readSave, startGame, type Answers, type Game } from './harness';

const player = (game: Game) => game.app.session.requirePlayer().data;
/** Junto a un personaje, por su script: debajo de él y mirándolo. */
const facing = async (game: Game, save: string, mapId: string, at: { x: number; y: number }, patch?: Record<string, unknown>): Promise<void> => {
  await game.moveTo(save, { mapId, position: { x: at.x, y: at.y + 1 }, facing: 'up' }, patch);
};
const talk = (game: Game): Promise<boolean> => game.send({ type: 'player.interact' });

describe('la historia, de verdad', () => {
  it('partida nueva: del camión a la casa, con el reloj por poner', async () => {
    const game = await startGame(null);
    expect(await game.send({ type: 'game.new', options: { playerName: 'Leo', gender: 'male', mapId: MapId('InsideOfTruck'), position: { x: 2, y: 2 }, facing: 'down', starter: null, money: 3000 } })).toBe(true);
    await game.walk('right', 'right', 'right', 'right');
    expect(game.at()).toMatch(/^LittlerootTown/);
    expect(player(game).party).toHaveLength(0);
    expect(badTexts(game.said)).toEqual([]);
  });

  it.each([
    ['Petra', '05-gym-roxanne', 'RustboroCity_Gym', 5, 2, 'FLAG_BADGE01_GET', 'tm_rock_tomb'],
    ['Marcial', '07-gym-brawly', 'DewfordTown_Gym', 4, 3, 'FLAG_BADGE02_GET', 'tm_bulk_up'],
    ['Erico', '10-gym-wattson', 'MauvilleCity_Gym', 5, 2, 'FLAG_BADGE03_GET', 'tm_shock_wave'],
    ['Candela', '16c-gym-flannery', 'LavaridgeTown_Gym_1F', 13, 9, 'FLAG_BADGE04_GET', 'tm_overheat'],
    ['Norman', '16d-gym-norman', 'PetalburgCity_Gym', 4, 2, 'FLAG_BADGE05_GET', 'tm_facade'],
    ['Alana', '18c-gym-winona', 'FortreeCity_Gym', 15, 2, 'FLAG_BADGE06_GET', 'tm_aerial_ace'],
    ['Vito y Leti', '21c-gym-tate-liza', 'MossdeepCity_Gym', 23, 7, 'FLAG_BADGE07_GET', 'tm_calm_mind'],
    ['Plubio', '21j-gym-juan', 'SootopolisCity_Gym_1F', 8, 2, 'FLAG_BADGE08_GET', 'tm_water_pulse'],
  ] as const)('%s da su medalla y su MT', async (_name, save, map, x, y, badge, tm) => {
    const game = await startGame(null);
    // En algunas partidas las medallas van por adelantado, para que obedezcan los de nivel 100.
    const { flags } = (readSave(save) as { player: { flags: string[] } }).player;
    await facing(game, save, map, { x, y }, { flags: flags.filter((f) => f !== badge) });
    expect(player(game).flags).not.toContain(badge);
    await talk(game);
    expect(player(game).flags).toContain(badge);
    expect(player(game).inventory.tm_hm.map((s) => String(s.itemId))).toContain(tm);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('el Alto Mando y el Campeón, hasta los créditos', async () => {
    const game = await startGame('26c-elite-four');
    // Entre combate y combate, el equipo del principio y muy fuerte: aquí no se prueba la estrategia ni la suerte.
    const party = player(game).party.map((m) => ({ ...m, currentHp: m.stats.hp * 4, stats: Object.fromEntries(Object.entries(m.stats).map(([k, v]) => [k, v * 4])) as unknown as typeof m.stats }));
    // Se habla con quien haya en cada sala y se sale por la puerta de arriba.
    for (let room = 0; room < 20 && !game.over; room++) {
      const map = game.app.session.requireMap().data;
      game.app.session.player = game.app.session.requirePlayer().with({ party });
      const rival = map.events.find((e) => e.kind === 'npc' || e.kind === 'trainer');
      if (rival) {
        await game.goTo(rival.at.x, rival.at.y + 1);
        await game.walk('up');
        await talk(game);
      }
      if (game.over) break;
      const door = [...map.warps].sort((a, b) => a.at.y - b.at.y)[0];
      if (!door) break;
      await game.goTo(door.at.x, door.at.y);
      await game.walk('up');
    }
    expect(game.calls).toContain('showHallOfFame');
    expect(game.calls).toContain('showCredits');
    expect(game.over).toBe(true);
  });

  it('el Instituto Meteorológico regala a Castform', async () => {
    const game = await startGame(null);
    await facing(game, '18-route118', 'Route119_WeatherInstitute_2F', { x: 4, y: 6 }, { party: player(await startGame('18-route118')).party.slice(0, 3) });
    await talk(game);
    // Con el objeto que lleva en el original.
    expect(player(game).party.find((m) => String(m.speciesId) === 'castform')?.heldItemId).toBe('mystic_water');
  });

  it('Gabby y Ty luchan juntos', async () => {
    expect((await data.getTrainer(TrainerId('TRAINER_GABBY_AND_TY_1'))).party).toHaveLength(2);
  });
});

describe('moverse por el mundo', () => {
  const FLY: Answers = { chooseFlyDestination: async ({ destinations }) => destinations.findIndex((d) => d.visited && /SLATEPORT/i.test(d.name)) };

  it('Vuelo deja en la puerta del Centro Pokémon elegido', async () => {
    const game = await startGame('26g-field-moves', FLY);
    expect(await game.send({ type: 'party.field_move', partyIndex: 0, fieldMove: 'FIELD_MOVE_FLY' })).toBe(true);
    expect(game.at()).toMatch(/^SlateportCity /);
  });

  it('Teletransporte vuelve al último Centro Pokémon', async () => {
    const game = await startGame('26g-field-moves');
    const from = game.at();
    await game.send({ type: 'party.field_move', partyIndex: 1, fieldMove: 'FIELD_MOVE_TELEPORT' });
    expect(game.at()).not.toBe(from);
    expect(game.app.session.requireMap().data.mapType).toMatch(/town|city/i);
  });

  it.each([['Excavar', (game: Game) => game.send({ type: 'party.field_move', partyIndex: 2, fieldMove: 'FIELD_MOVE_DIG' })], ['la Cuerda Huida', (game: Game) => game.send({ type: 'item.use', itemId: ItemId('escape_rope'), targetUid: null })]] as const)('%s saca de una cueva por donde se entró', async (_name, use) => {
    const game = await startGame('26g-field-moves');
    await game.moveTo('26g-field-moves', { mapId: 'Route116', position: { x: 47, y: 9 }, facing: 'up' });
    await game.walk('up');
    expect(game.at()).toMatch(/^RusturfTunnel/);
    await use(game);
    expect(game.at()).toMatch(/^Route116 /);
  });

  it('las arenas del gimnasio de Lavacalda se tragan al jugador', async () => {
    const game = await startGame('26h-lavaridge');
    await game.walk('up');
    expect(game.at()).toMatch(/^LavaridgeTown_Gym_B1F/);
  });

  it('en el hielo se resbala hasta chocar, y se puede seguir', async () => {
    const game = await startGame('21m-shoal-cave-ice');
    await game.walk('down', 'down', 'up', 'up', 'right', 'right');
    expect(game.at()).toBe('ShoalCave_LowTideIceRoom 17,13');
    await game.walk('left', 'left');
    expect(game.at()).not.toBe('ShoalCave_LowTideIceRoom 17,13');
  });
});

describe('Pokémon y objetos', () => {
  it('la enfermera cura al equipo', async () => {
    const game = await startGame(null);
    const party = player(await startGame('22-ever-grande')).party.map((m) => ({ ...m, currentHp: 1, status: { kind: 'poison' } }));
    await game.moveTo('22-ever-grande', { mapId: 'EverGrandeCity_PokemonCenter_1F', position: { x: 7, y: 4 }, facing: 'up' }, { party });
    await talk(game);
    expect(player(game).party.every((m) => m.currentHp === m.stats.hp && m.status.kind === 'none')).toBe(true);
  });

  it('un Caramelo Raro sube de nivel y hace evolucionar', async () => {
    const game = await startGame('26e-evolution');
    const shroomish = player(game).party[0]!;
    await game.send({ type: 'item.use', itemId: ItemId('rare_candy'), targetUid: shroomish.uid });
    expect(player(game).party[0]).toMatchObject({ speciesId: 'breloom', level: 23 });
  });

  it('un intercambio de la historia', async () => {
    const game = await startGame('26f-trade', { runPokemonStorage: async (pc) => pc.select?.({ area: 'party', index: 1 }) });
    await talk(game);
    expect(player(game).party.map((m) => String(m.speciesId))).toContain('seedot');
  });

  it('se recoge un objeto escondido una sola vez', async () => {
    const game = await startGame('26-hidden-items');
    const count = (): number => Object.values(player(game).inventory).flat().reduce((n, s) => n + s.quantity, 0);
    const before = count();
    await talk(game);
    expect(count()).toBe(before + 1);
    await talk(game);
    expect(count()).toBe(before + 1);
  });

  it('una Master Ball captura a un salvaje de la hierba', async () => {
    const game = await startGame('26b-catch', { turn: () => [{ kind: 'item', actor: { side: 'player', slot: 0 }, itemId: ItemId('master_ball'), targetPartyIndex: null }] });
    const stored = (): number => player(game).boxes.flat().filter(Boolean).length;
    const [before, balls] = [stored(), game.app.session.requirePlayer().inventory.quantityOf(ItemId('master_ball'))];
    for (let i = 0; i < 200 && stored() === before; i++) await game.walk(i % 4 < 2 ? 'left' : 'right');
    // Con el equipo lleno, a la caja.
    expect(stored()).toBe(before + 1);
    expect(game.app.session.requirePlayer().inventory.quantityOf(ItemId('master_ball'))).toBe(balls - 1);
  });

  it('al perder se vuelve al último Centro Pokémon, con el equipo curado y menos dinero', async () => {
    const game = await startGame(null);
    const { player: saved } = readSave('05-gym-roxanne') as { player: { party: { level: number; stats: { hp: number } }[]; money: number } };
    const weak = { ...saved.party[0]!, currentHp: 1, stats: { hp: 20, attack: 5, defense: 5, spAttack: 5, spDefense: 5, speed: 5 } };
    await facing(game, '05-gym-roxanne', 'RustboroCity_Gym', { x: 5, y: 2 }, { party: [weak] });
    await talk(game);
    expect(player(game).badges ?? []).toEqual([]);
    expect(game.at()).toMatch(/PokemonCenter_1F|House_1F/);
    expect(player(game).party[0]!.currentHp).toBe(player(game).party[0]!.stats.hp);
    expect(player(game).money).toBeLessThan(saved.money);
  });

  it('en el PC, marcar y liberar al que lleva la mano, y mover varios', async () => {
    let asked = 0;
    const game = await startGame('04c-rustboro-pc', {
      runPokemonStorage: async (pc) => {
        if (asked++ > 0) return;
        const mons = (): (string | null)[] => pc.boxMons(0).map((m) => (m ? String(m.speciesId) : null));
        const [first, second] = mons();
        const area = { column: 0, row: 0, columns: 2, rows: 1 };
        pc.grabArea(area);
        expect(mons().slice(0, 2)).toEqual([null, null]);
        expect(pc.placeArea({ ...area, row: 4 })).toBe(true);
        expect([mons()[24], mons()[25], pc.heldArea()]).toEqual([first, second, null]);
        await pc.pickUp({ area: 'box', box: 0, index: 24 });
        pc.mark('held', 3);
        expect(pc.holding()?.markings).toBe(3);
        expect((await pc.release('held')).ok).toBe(true);
        expect([mons()[24], pc.holding()]).toEqual([null, null]);
      },
    });
    await talk(game);
    expect(asked).toBeGreaterThan(0);
  });

  it('las marcas y el zoom del POKéNAV se guardan', async () => {
    const game = await startGame('26j-pokenav');
    const [best] = game.app.pokenav.searchCondition('cool');
    game.app.pokenav.setMarkings(best!.loc, 5);
    await game.send({ type: 'pokenav.set_zoom', zoomed: true });
    await game.send({ type: 'game.save', slot: 's' });
    await game.send({ type: 'game.load', slot: 's' });
    expect(game.app.pokenav.searchCondition('cool')[0]?.mon.markings).toBe(5);
    expect(player(game).regionMapZoomed).toBe(true);
  });
});

describe('evoluciones con un gesto propio', () => {
  const only = (game: Game, mon: Record<string, unknown>): unknown[] => [{ ...player(game).party[0]!, nickname: null, ...mon }];
  const spot = { mapId: 'Route117', position: { x: 20, y: 8 }, facing: 'up' } as const;

  it('Milcery, al girar el jugador, según el lado y lo que lleva', async () => {
    const game = await startGame('26e-evolution');
    await game.moveTo('26e-evolution', spot, { party: only(game, { speciesId: 'milcery', heldItemId: 'strawberry_sweet' }) });
    // Es mediodía. El reloj de las pruebas avanza 10 ms cada vez que se mira.
    for (const direction of ['right', 'down', 'left', 'up', 'right'] as const) await game.walk(direction);
    expect(game.at()).toBe('Route117 20,8');
    for (let i = 0; i < 400 && player(game).party[0]!.speciesId === 'milcery'; i++) await game.send({ type: 'world.tick' });
    expect(player(game).party[0]).toMatchObject({ speciesId: 'alcremie', heldItemId: null });
  });

  it.each([['kubfu', 'dark_scroll', 'urshifu', 0], ['kubfu', 'water_scroll', 'urshifu_rapid_strike', 0], ['yamask_galar', 'tablet_curse', 'runerigus', 60], ['yamask_galar', 'tablet_curse', 'yamask_galar', 10]] as const)('%s con %s: %s', async (speciesId, trigger, into, missing) => {
    const game = await startGame('26e-evolution');
    const { stats } = player(game).party[0]!;
    await game.moveTo('26e-evolution', spot, { party: only(game, { speciesId, stats: { ...stats, hp: 100 }, currentHp: 100 - missing }) });
    await game.app.evolution.special({ kind: 'script', trigger }, true);
    expect(String(player(game).party[0]!.speciesId)).toBe(into);
  });
});
