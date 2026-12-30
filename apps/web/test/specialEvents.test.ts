import { describe, expect, it } from 'vitest';
import { KANTO, hasKanto, readSave, startGame, type Game, type Spot } from './harness';

const player = (g: Game) => g.app.session.requirePlayer();
/** Lo que lleva en Objetos Clave (el Saco Bayas de Kanto viene solo al cargar). */
const keyItems = (g: Game): string[] => player(g).data.inventory.key_items.map((i) => String(i.itemId)).filter((id) => id !== 'berry_pouch');

/** Un Centro Pokémon de cada juego, con el guion de su repartidor y los eventos que trae. */
const GAMES = [
  { game: 'Esmeralda', base: '', save: '04-rustboro', map: 'RustboroCity_PokemonCenter_2F', man: 'CableClub_EventScript_MysteryGiftMan', port: 'LILYCOVE', cave: 'AlteringCave', ids: ['eon_ticket', 'mystic_ticket', 'aurora_ticket', 'old_sea_map', 'surf_pichu', 'altering_cave'] },
  ...(hasKanto ? [{ game: 'Rojo Fuego', base: KANTO, save: '04-rustboro', map: 'PewterCity_PokemonCenter_2F_Frlg', man: 'CableClub_EventScript_MysteryGiftMan_Frlg', port: 'VERMILION', cave: 'SixIsland_AlteringCave_Frlg', ids: ['mystic_ticket', 'aurora_ticket', 'surf_pichu', 'altering_cave'] }] : []),
];

describe.each(GAMES)('los eventos especiales de $game', ({ base, save, map, man, port, cave, ids }) => {
  const spot: Spot = { mapId: map, position: { x: 1, y: 4 }, facing: 'up' };
  /** Entra en el Centro Pokémon con esos eventos encendidos, sin haber recibido nada y con dos en el equipo. */
  const enter = async (active: readonly string[]): Promise<Game> => {
    const game = await startGame(null, {}, 7, {}, base);
    await game.app.commands.dispatch({ type: 'events.activate', ids: active });
    const { inventory, party } = (readSave(save) as unknown as { player: ReturnType<typeof player>['data'] }).player;
    await game.moveTo(save, spot, { flags: [], vars: {}, party: party.slice(0, 2), inventory: { ...inventory, key_items: [] } });
    game.said.length = 0;
    return game;
  };
  const waiting = (g: Game): boolean => [...g.app.session.objects.values()].some((o) => o.event.scriptId === man && o.visible);

  it('el juego trae los suyos, y con todos apagados no viene nadie', async () => {
    const game = await enter([]);
    expect(((await game.app.queries.gameConfig()).specialEvents ?? []).map((e) => e.id)).toEqual(ids);
    expect(waiting(game)).toBe(false);
    await game.app.scripts.run(man);
    expect([keyItems(game), player(game).data.party.length]).toEqual([[], 2]);
  });

  it('encendidos, el repartidor los da de uno en uno, una sola vez', async () => {
    const tickets = ids.filter((id) => !['surf_pichu', 'altering_cave'].includes(id));
    const game = await enter([...tickets, 'surf_pichu']);
    expect(waiting(game)).toBe(true);
    for (const [i, ticket] of tickets.entries()) {
      await game.app.scripts.run(man);
      expect(keyItems(game)).toEqual(tickets.slice(0, i + 1));
      expect([ticket, game.said.join(' ').includes(port)]).toEqual([ticket, true]);
    }
    expect(player(game).data.flags).toEqual(expect.arrayContaining(['FLAG_ENABLE_SHIP_NAVEL_ROCK', 'FLAG_ENABLE_SHIP_BIRTH_ISLAND']));
    // El huevo de Pichu, que ya sabe Surf.
    await game.app.scripts.run(man);
    const egg = player(game).data.party[2]!;
    expect([String(egg.speciesId), egg.isEgg, egg.fatefulEncounter, egg.met?.mapSection]).toEqual(['pichu', true, true, 'METLOC_FATEFUL_ENCOUNTER']);
    expect(egg.moves.map((m) => String(m.moveId))).toContain('surf');
    // Ya no queda nada: da las gracias, y a la próxima no está.
    await game.app.scripts.run(man);
    expect([keyItems(game), player(game).data.party.length]).toEqual([tickets, 3]);
    await game.moveTo(save, spot, { flags: player(game).data.flags, inventory: player(game).data.inventory });
    expect(waiting(game)).toBe(false);
  });

  it('con el equipo lleno, el huevo espera', async () => {
    const game = await enter(['surf_pichu']);
    const [one] = player(game).data.party;
    game.app.session.player = player(game).with({ party: Array.from({ length: 6 }, () => one!) });
    await game.app.scripts.run(man);
    expect([player(game).data.party.every((m) => !m.isEgg), player(game).hasFlag('FLAG_MYSTERY_GIFT_DONE')]).toEqual([true, false]);
  });

  it('el rumor de la Cueva Cambiante cambia, cada vez, quién sale en ella', async () => {
    const game = await enter(['altering_cave']);
    const seen: string[] = [];
    for (let i = 0; i < 10; i++) {
      const vars = player(game).data.vars;
      await game.moveTo(save, { mapId: cave, position: { x: 5, y: 5 }, facing: 'up' }, { vars });
      seen.push(String(game.app.session.requireMap().encounterTable('land')?.slots[0]?.speciesId));
      await game.app.scripts.run(man);
    }
    // Nueve tablas distintas, y vuelta a empezar.
    expect([seen[0], seen[1], new Set(seen).size]).toEqual(['zubat', 'mareep', 9]);
  });
});
