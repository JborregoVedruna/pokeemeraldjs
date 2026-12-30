import { describe, expect, it } from 'vitest';
import { KANTO, hasKanto, startGame, type Answers, type Game, type Spot } from './harness';
import { orders, type Order } from './orders';

const player = (g: Game) => g.app.session.requirePlayer();
/** Cambia algo de la partida en marcha. */
const patch = (g: Game, data: Record<string, unknown>): void => { g.app.session.player = player(g).with(data as never); };
const spot = (mapId: string, x: number, y: number, facing: Spot['facing'] = 'up'): Spot => ({ mapId, position: { x, y }, facing });
/** Los artículos de un bolsillo. */
const bag = (g: Game, pocket = 'items'): string[] => ((player(g).data.inventory as unknown as Record<string, { itemId: string; quantity: number }[]>)[pocket] ?? []).map((i) => `${i.itemId}×${i.quantity}`);
/** Hace unas órdenes y lee variables temporales al acabar, guardándolas antes en unas de verdad. */
const read = async (g: Game, list: Order[], from = 'VAR_RESULT'): Promise<number> => {
  await orders(g, ...list, ['copyvar', 'VAR_PRUEBA', from]);
  return player(g).getVar('VAR_PRUEBA');
};
/** Una acción genérica del motor que Esmeralda no llama con ningún guion. */
const action = async (g: Game, name: string, temps: Record<string, number> = {}): Promise<{ temps: Record<string, number>; strVars: readonly string[] }> => {
  const scripts = g.app.scripts as unknown as { fieldSpecial(name: string, run: unknown, silent: boolean): Promise<{ temps: Record<string, number>; strVars: readonly string[] }> };
  return scripts.fieldSpecial(name, { label: 'Prueba', index: 0, temps, strVars: [], callStack: [], done: false }, false);
};

describe('suelos que se rompen', () => {
  /** En el segundo piso del Pilar Celeste, ya con el suelo roto. */
  const pillar = async (x: number, y: number, facing: Spot['facing'], mode = 'walk') => {
    const game = await startGame('21h-sky-pillar-top');
    await game.moveTo('21h-sky-pillar-top', spot('SkyPillar_2F', x, y, facing), { movementMode: mode, vars: { ...player(game).data.vars, VAR_SKY_PILLAR_STATE: 2 } });
    game.calls.length = 0;
    return game;
  };
  it('andando se cae al piso de abajo nada más pisarlos', async () => {
    const game = await pillar(10, 4, 'down');
    await game.walk('down');
    expect(game.at()).toBe('SkyPillar_1F 10,5');
  });

  it('con la bici de carreras a tope se pasa, y detrás quedan los agujeros', async () => {
    const game = await pillar(12, 10, 'up', 'mach_bike');
    await game.walk('up', 'up', 'up', 'up', 'up', 'up', 'up');
    expect(game.at()).toBe('SkyPillar_2F 12,3');
    expect(game.calls.filter((c) => c === 'setMetatiles')).toHaveLength(2);
    // El que se vuelve a pisar ya no aguanta.
    await game.goTo(12, 5);
    expect(game.at()).toMatch(/^SkyPillar_1F/);
  });
});

describe('la base secreta', () => {
  it('empujando contra la entrada de la propia se entra, y en la de otro no', async () => {
    const game = await startGame('17b-secret-base');
    const save = player(game).data;
    await game.moveTo('17b-secret-base', spot('Route111', 24, 37));
    await game.walk('up');
    expect(game.at()).toMatch(/^SecretBase_YellowCave2/);
    // Solo hacia arriba y con el jugador parado delante de la suya.
    expect(await game.app.scripts.tryEnterSecretBase('down')).toBe(false);
    await game.moveTo('17b-secret-base', spot('Route111', 24, 37), { secretBase: { ...save.secretBase, baseId: 181 } });
    expect(await game.app.scripts.tryEnterSecretBase('up')).toBe(false);
  });
});

describe('los billetes de las islas de evento', () => {
  it('se dan una vez, y si no hay sitio se dice', async () => {
    const game = await startGame('27-harbor-tickets');
    const give = async (n: number) => (await action(game, 'event_ticket.give', { VAR_0x8004: n })).temps['VAR_RESULT'];
    patch(game, { inventory: { ...player(game).data.inventory, key_items: [] }, flags: player(game).data.flags.filter((f) => !/ENABLE_SHIP|TICKET|SEA_MAP/.test(f)) });
    expect([await give(0), await give(0)]).toEqual([0, 1]);
    expect(player(game).hasFlag('FLAG_ENABLE_SHIP_SOUTHERN_ISLAND')).toBe(true);
    expect(bag(game, 'key_items')).toEqual(['eon_ticket×1']);
    // Uno que no existe no hace nada.
    expect(await give(99)).toBeUndefined();
  });
});

describe('el regalo semanal de Pueblo Oromar', () => {
  it('se cuentan los días que faltan', async () => {
    const game = await startGame('21l-pacifidlog');
    const left = () => read(game, [['specialvar', 'VAR_RESULT', 'GetDaysUntilPacifidlogTMAvailable']]);
    patch(game, { clockStartDay: 0 });
    expect(await left()).toBe(0);
    await orders(game, ['special', 'SetPacifidlogTMReceivedDay']);
    expect(await left()).toBe(7);
    game.wait(3 * 24 * 60);
    expect(await left()).toBe(4);
    game.wait(4 * 24 * 60);
    expect(await left()).toBe(0);
  });
});

describe('lo que un guion hace con el jugador', () => {
  it('subirse a la bici, echarse al agua, salir de ella y parar la música', async () => {
    const game = await startGame('04-rustboro');
    await action(game, 'player.mount_bike');
    expect(player(game).data.movementMode).toBe('acro_bike');
    // Ya montado, se queda igual.
    await action(game, 'player.mount_bike');
    await action(game, 'player.start_surfing');
    expect(player(game).data.movementMode).toBe('surf');
    const { y } = player(game).position;
    await action(game, 'player.stop_surfing');
    expect([player(game).data.movementMode, player(game).position.y]).toEqual(['walk', y - 1]);
    await orders(game, ['special', 'Script_FadeOutMapMusic']);
    expect(game.calls).toContain('play');
  });

  it('perder sin combate lleva al último Centro Pokémon', async () => {
    const game = await startGame('04-rustboro');
    await game.moveTo('04-rustboro', spot('Route104', 20, 20));
    await orders(game, ['special', 'SetCB2WhiteOut'], ['setvar', 'VAR_PRUEBA', 5]);
    expect(game.at()).not.toMatch(/^Route104 /);
    // El guion no sigue.
    expect(player(game).getVar('VAR_PRUEBA')).toBe(0);
  });

  it('caer por un agujero solo si hay adónde', async () => {
    const game = await startGame('04-rustboro');
    await game.moveTo('04-rustboro', spot('SkyPillar_1F', 10, 4));
    await action(game, 'player.fall');
    expect(game.at()).toBe('SkyPillar_1F 10,4');
    await game.moveTo('04-rustboro', spot('SkyPillar_2F', 10, 4));
    await action(game, 'player.fall');
    expect(game.at()).toBe('SkyPillar_1F 10,4');
    // Y con la orden del guion, al mapa que diga ella.
    await orders(game, ['warphole', 'SkyPillar_3F']);
    expect(game.at()).toBe('SkyPillar_3F 10,4');
  });
});

describe('monedero y polvo de bayas con el botón registrado', () => {
  it('se dice cuánto hay, y no si ya está pasando algo', async () => {
    const game = await startGame('04-rustboro');
    patch(game, { coins: 321, berryPowder: 45 });
    expect((await game.app.scripts.sayItemCount('coins')).ok).toBe(true);
    expect((await game.app.scripts.sayItemCount('berry_powder')).ok).toBe(true);
    expect(game.said.join(' ')).toMatch(/321[\s\S]*45/);
    game.app.session.mode = 'battle';
    expect((await game.app.scripts.sayItemCount('coins')).ok).toBe(false);
  });
});

describe('el Zahorí', () => {
  it('encima del objeto se da la vuelta entera; al lado, se mira hacia él; lejos, nada', async () => {
    const game = await startGame('04-rustboro');
    const at = async (x: number, y: number): Promise<string> => {
      await game.moveTo('04-rustboro', spot('AbandonedShip_HiddenFloorRooms', x, y, 'down'));
      game.said.length = 0;
      expect((await game.app.scripts.useItemfinder()).ok).toBe(true);
      return `${player(game).facing} ${game.said.join(' ').replace(/\s+/g, ' ')}`;
    };
    const [over, near, far] = [await at(42, 10), await at(42, 12), await at(30, 2)];
    expect(over).toMatch(/^down .+/);
    expect(near).toMatch(/^up .+/);
    expect(new Set([over, near, far].map((t) => t.replace(/^\w+ /, ''))).size).toBe(3);
  });
});

describe('la Zona Safari de Hoenn', () => {
  const inside = async (answers: Answers = {}, safari = {}) => {
    const game = await startGame('19b-safari-zone', answers);
    patch(game, { safari: { ...player(game).data.safari!, ...safari } });
    return game;
  };
  /** Cambia las reglas de la zona del juego. */
  const tuned = async (game: Game, rules: object): Promise<void> => {
    const config = await game.app.scripts.gameConfig();
    // Los guiones leen la configuración una vez y se la quedan.
    Object.assign(game.app.scripts, { config: { ...config, safari: { ...config.safari!, ...rules } }, engine: null });
  };
  it('en el comedero de delante se pone un Pokécubo del estuche', async () => {
    const game = await inside({ choosePokeblock: async () => 0 });
    const block = { color: 'red', flavors: [20, 0, 0, 0, 0], feel: 10 };
    patch(game, { pokeblocks: [block, { ...block, color: 'blue' }] });
    expect(await read(game, [['special', 'OpenPokeblockCaseOnFeeder']])).toBe(0);
    expect(player(game).data.pokeblocks).toHaveLength(1);
    expect(player(game).data.safari!.feeders).toHaveLength(1);
    // Sin ninguno, se vuelve sin nada.
    patch(game, { pokeblocks: [] });
    expect(await read(game, [['special', 'OpenPokeblockCaseOnFeeder']])).toBe(0xffff);
  });

  it('al dar el último paso se acaba y se sale', async () => {
    const game = await inside({}, { steps: 1 });
    for (let i = 0; i < 6 && player(game).data.safari; i++) await game.walk('down', 'up');
    expect(player(game).data.safari ?? null).toBeNull();
    expect(game.at()).toMatch(/^Route121_SafariZoneEntrance/);
  });

  it('un guion entra en la zona que diga, y sale por la suya', async () => {
    const game = await inside();
    const zones = [{ number: 7, balls: 12, steps: 40, exit: { map: 'LittlerootTown', warp: 0 } }];
    await tuned(game, { zones });
    expect(await read(game, [['getactivesafari']])).toBe(1);
    await orders(game, ['safari_zone_exit', 0], ['safari_zone_enter', 7]);
    expect(player(game).data.safari).toMatchObject({ zone: 7, balls: 12, steps: 40, caught: 0 });
    expect(await read(game, [['getactivesafari']])).toBe(7);
    await orders(game, ['safari_zone_exit', 1]);
    expect(game.at()).toMatch(/^LittlerootTown/);
    expect(await read(game, [['getactivesafari']])).toBe(0);
  });

  it('en una de la que no se escapa, ni Cuerda Huida ni Excavar', async () => {
    const game = await inside();
    const rope = () => game.app.scripts.useEscapeRope('escape_rope' as never, 'ROPE', 'items', true);
    await tuned(game, { noEscape: true });
    expect((await rope()).ok).toBe(false);
  });

  it('en una en la que se lucha con el equipo, un combate normal', async () => {
    const wild = async (rules: object): Promise<number> => {
      const game = await inside();
      await tuned(game, rules);
      // El combate lee la configuración del repositorio.
      const config = await game.app.scripts.gameConfig();
      (game.app.scripts as unknown as { repository: { getGameConfig(): Promise<object> } }).repository.getGameConfig = async () => config;
      void orders(game, ['setwildbattle', 'SPECIES_PIKACHU', 5], ['dowildbattle']).catch(() => undefined);
      for (let i = 0; i < 50 && !game.app.session.battle; i++) await new Promise((ok) => setTimeout(ok, 5));
      return Number(game.app.session.battle!.field?.['safariBalls'] ?? 0);
    };
    expect([(await wild({})) > 0, await wild({ ownTeam: true })]).toEqual([true, 0]);
  });

  it('al caer todos queda apuntado; si la zona echa, se vuelve a su entrada', async () => {
    const stays = await inside();
    await orders(stays, ['special', 'SetCB2WhiteOut']);
    expect([player(stays).getVar('VAR_SAFARI_WARP_STATE'), stays.at().startsWith('Route121')]).toEqual([6, false]);
    const leaves = await inside();
    await tuned(leaves, { leavesOnWhiteout: true });
    await orders(leaves, ['special', 'SetCB2WhiteOut']);
    expect(leaves.at()).toMatch(/^Route121_SafariZoneEntrance/);
    expect(player(leaves).data.safari ?? null).toBeNull();
  });
});

describe('la Pirámide Batalla', () => {
  it('los objetos del equipo van a su mochila si caben, y se pueden quitar de uno en uno', async () => {
    const game = await startGame('23k-battle-pyramid', { choosePartyMon: async () => 1 });
    const holding = (...items: (string | null)[]) => patch(game, { party: player(game).data.party.map((m, i) => ({ ...m, heldItemId: items[i] ?? null })) });
    holding('leftovers', 'leftovers', 'quick_claw');
    expect(await read(game, [['specialvar', 'VAR_RESULT', 'DoBattlePyramidMonsHaveHeldItem']])).toBe(1);
    expect(await read(game, [['special', 'TryStoreHeldItemsInPyramidBag']])).toBe(0);
    expect(player(game).data.party.slice(0, 3).map((m) => m.heldItemId)).toEqual([null, null, null]);
    const { frontier } = player(game).data;
    expect(Object.entries(frontier!.extra!).filter(([k]) => k.startsWith('pyramidBag')).map(([, v]) => v)).toContainEqual(expect.arrayContaining([['leftovers', 2], ['quick_claw', 1]]));
    // Con la mochila llena no cambia nada.
    const key = Object.keys(frontier!.extra!).find((k) => k.startsWith('pyramidBag'))!;
    patch(game, { frontier: { ...frontier, extra: { ...frontier!.extra, [key]: Array.from({ length: 10 }, (_, i) => [`x${i}`, 1]) } } });
    holding('leftovers', 'quick_claw');
    expect(await read(game, [['special', 'TryStoreHeldItemsInPyramidBag']])).toBe(1);
    await orders(game, ['special', 'BattlePyramidChooseMonHeldItems'], ['special', 'ChooseItemsToTossFromPyramidBag']);
    expect(player(game).data.party.slice(0, 2).map((m) => m.heldItemId)).toEqual(['leftovers', null]);
    expect(game.calls).toContain('tossPyramidItems');
  });
});

describe('el Frente Batalla', () => {
  it('el Apostador dice qué reto busca y luego qué tal ha ido', async () => {
    const game = await startGame('23-battle-frontier');
    for (const challenge of [0, 5, 11]) {
      game.app.session.player = player(game).setVar('VAR_FRONTIER_GAMBLER_CHALLENGE', challenge);
      await orders(game, ['special', 'ShowFrontierGamblerLookingMessage'], ['waitmessage'], ['special', 'ShowFrontierGamblerGoMessage'], ['waitmessage']);
      expect(player(game).getVar('VAR_FRONTIER_GAMBLER_SET_CHALLENGE')).toBe(challenge);
    }
    expect(new Set(game.said).size).toBeGreaterThanOrEqual(6);
  });

  it('cuando toca el Ás, sale su dibujo y su nombre', async () => {
    const game = await startGame('23c-battle-tower-anabel');
    await orders(game, ['setvar', 'VAR_FRONTIER_FACILITY', 0], ['setvar', 'VAR_0x8004', 22], ['special', 'CallFrontierUtilFunc']);
    expect(player(game).getVar('VAR_OBJ_GFX_ID_0')).toBe(70);
    await orders(game, ['setvar', 'VAR_0x8004', 20], ['setvar', 'VAR_0x8005', 0], ['special', 'CallFrontierUtilFunc'], ['msgbox', 'BattleFrontier_BattleTowerBattleRoom_Text_AnabelTalentShallBeShown']);
    expect(game.said.length).toBeGreaterThan(0);
  });
});

describe('el tiempo raro de Kyogre y Groudon', () => {
  const after = async (location: number, spotAt: Spot) => {
    const game = await startGame('22-ever-grande');
    await game.moveTo('22-ever-grande', spotAt, { vars: { ...player(game).data.vars, VAR_ABNORMAL_WEATHER_LOCATION: location, VAR_ABNORMAL_WEATHER_STEP_COUNTER: 998 } });
    await game.goTo(29, 14);
    return player(game);
  };
  it('a los mil pasos se acaba: en su ruta, con su escena; en otra, sin más', async () => {
    expect((await after(1, spot('Route116', 24, 14))).getVar('VAR_ABNORMAL_WEATHER_LOCATION')).toBe(0);
    expect((await after(5, spot('Route116', 24, 14))).getVar('VAR_ABNORMAL_WEATHER_LOCATION')).toBe(0);
  });
});

describe('la pesca de Feebas', () => {
  it('solo sale en sus seis casillas de la Ruta 119, y no siempre', async () => {
    const game = await startGame('21r-route119-waterfall');
    const fish = (at: { x: number; y: number }) => (game.app.scripts as unknown as { rareFishing(at: unknown): Promise<{ slot: { speciesId: string }; level: number } | null> }).rareFishing(at);
    const { width, height } = game.app.session.requireMap().data;
    const spots = new Set<string>();
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let n = 0; n < 6; n++) {
      const found = await fish({ x, y });
      if (!found) continue;
      spots.add(`${x},${y}`);
      expect(found.slot.speciesId).toBe('feebas');
      expect(found.level).toBeGreaterThanOrEqual(20);
      expect(found.level).toBeLessThanOrEqual(25);
    }
    expect(spots.size).toBeGreaterThan(0);
    expect(spots.size).toBeLessThanOrEqual(6);
  });
});

describe('dentro de la Pirámide Batalla', () => {
  /** En el primer piso, con el reto empezado. */
  const floor = async (answers: Answers = {}, features = {}) => {
    const game = await startGame('23k-battle-pyramid', answers, 7, features);
    await game.goTo(7, 12);
    await game.send({ type: 'player.interact' });
    for (let i = 0; i < 20 && !/PyramidFloor/.test(game.at()); i++) await game.walk('up');
    return game;
  };
  it('desde el menú START se descansa o se deja, si se dice que sí', async () => {
    const said: string[] = [];
    let yes = false;
    const game = await floor({ softReset: async () => { said.push('reinicio'); }, showMessage: async (_pages, opts) => (opts?.ask === 'yesno' ? yes : null) as never });
    yes = false;
    await game.app.scripts.pyramidMenu('rest');
    expect(said).toEqual([]);
    yes = true;
    await game.app.scripts.pyramidMenu('rest');
    expect([said, player(game).data.frontier?.challengePaused]).toEqual([['reinicio'], true]);
    await game.app.scripts.pyramidMenu('retire');
    expect(game.said.length).toBeGreaterThan(2);
  });

  it('con los encuentros al azar, sale cualquiera del tema del piso, con su movimiento', async () => {
    const game = await floor({}, { 'pyramid.randomEncounters': true });
    if (!/PyramidFloor/.test(game.at())) await game.moveTo('23k-battle-pyramid', spot('BattleFrontier_BattlePyramidFloor', 5, 5));
    const met = await Promise.all(Array.from({ length: 8 }, () => game.app.scripts.pyramidEncounter(true)));
    expect(met.every((m) => m !== null && m.mon.moves.length > 0)).toBe(true);
    expect(new Set(met.map((m) => m!.mon.speciesId)).size).toBeGreaterThan(1);
    // Fuera de ella, nada.
    await game.moveTo('23k-battle-pyramid', spot('Route116', 20, 14));
    expect(await game.app.scripts.pyramidEncounter(true)).toBeNull();
    expect(await game.app.scripts.pyramidExitStep()).toBe(false);
  });
});

describe('el huevo que se abre andando', () => {
  it('se avisa con su escena', async () => {
    const game = await startGame('11b-route117-daycare');
    const [first] = player(game).data.party;
    const day = game.app.scripts as unknown as { daycare: { step(): Promise<{ hatchIndex: number | null }> } };
    patch(game, { party: [first, { ...first, uid: 'huevo', isEgg: true, friendship: 0 }] });
    day.daycare.step = async () => ({ hatchIndex: 1 });
    expect(await game.app.scripts.daycareStep()).toBe(true);
    expect(player(game).data.party[1]!.isEgg).toBeFalsy();
    game.app.session.mode = 'battle';
    expect(await game.app.scripts.daycareStep()).toBe(false);
  });
});

describe('un concurso sin escena', () => {
  it('se juega solo hasta el final, y sus datos se leen con los guiones', async () => {
    const game = await startGame('20b-contest-reception', { runContest: undefined } as unknown as Answers);
    await orders(game, ['setvar', 'VAR_CONTEST_CATEGORY', 0], ['setvar', 'VAR_CONTEST_RANK', 0], ['setvar', 'VAR_CONTEST_TYPE', 0], ['setvar', 'VAR_0x8004', 0], ['special', 'TryEnterContestMon']);
    expect(await read(game, [['special', 'GetContestPlayerId']], 'VAR_0x8004')).toBeGreaterThanOrEqual(0);
    await orders(game, ['special', 'GiveMonContestRibbon'], ['special', 'SaveMuseumContestPainting']);
    expect(await read(game, [['specialvar', 'VAR_RESULT', 'GiveMonArtistRibbon']])).toBeLessThanOrEqual(1);
  });
});

describe('los combates que acaban la Zona Safari', () => {
  it.each([['no_safari_balls', 'SafariZoneEntrance'], ['caught', 'SafariZoneEntrance']])('sin bolas (%s), se vuelve a la entrada', async (kind, where) => {
    const game = await startGame('19b-safari-zone');
    patch(game, { safari: { ...player(game).data.safari!, balls: 0 } });
    await game.app.scripts.afterBattle({ kind } as never);
    expect(game.at()).toMatch(new RegExp(where));
    expect(player(game).data.safari ?? null).toBeNull();
  });
});

describe.skipIf(!hasKanto)('los encargos de Pueblo Recreo', () => {
  it('a los 250 pasos sin enseñarlo, pide otro', async () => {
    const game = await startGame('kanto/09-celadon', {}, 7, {}, KANTO);
    const set = (vars: Record<string, number>) => patch(game, { vars: { ...player(game).data.vars, ...vars } });
    const step = async () => { await game.walk('left', 'left', 'right', 'right'); };
    set({ VAR_RESORT_GORGEOUS_REQUESTED_MON: 25, VAR_RESORT_GOREGEOUS_STEP_COUNTER: 10, VAR_MASSAGE_COOLDOWN_STEP_COUNTER: 0 });
    await step();
    expect(player(game).getVar('VAR_RESORT_GOREGEOUS_STEP_COUNTER')).toBeGreaterThan(10);
    expect(player(game).getVar('VAR_MASSAGE_COOLDOWN_STEP_COUNTER')).toBeGreaterThan(0);
    set({ VAR_RESORT_GOREGEOUS_STEP_COUNTER: 249 });
    await step();
    expect(player(game).getVar('VAR_RESORT_GORGEOUS_REQUESTED_MON')).toBe(0xffff);
  });
});

describe.skipIf(!hasKanto)('las escaleras mecánicas de Rojo Fuego', () => {
  it('se mueven mientras se sube, y se llega a la otra planta', async () => {
    const game = await startGame('kanto/09-celadon', {}, 7, {}, KANTO);
    await game.moveTo('kanto/09-celadon', spot('CeladonCity_PokemonCenter_1F_Frlg', 2, 6, 'left'));
    await game.walk('left');
    // Arriba, la primera vez, la azafata acompaña dos casillas para enseñar la planta.
    expect(game.at()).toBe('CeladonCity_PokemonCenter_2F_Frlg 2,4');
    expect(game.calls.filter((c) => c === 'setMetatiles').length).toBeGreaterThan(2);
    await game.goTo(1, 6);
    expect(game.at()).toBe('CeladonCity_PokemonCenter_1F_Frlg 2,6');
  });
});
