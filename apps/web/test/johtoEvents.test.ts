import { describe, expect, it } from 'vitest';
import { JOHTO, hasJohto, startGame, type Game, type Spot } from './harness';

const player = (g: Game) => g.app.session.requirePlayer();
const spot = (mapId: string, x: number, y: number): Spot => ({ mapId, position: { x, y }, facing: 'up' });
/** Una tienda con su repartidor. */
const MART = spot('AzaleaPokemart', 3, 6);
const MAN = 'Script_0144_001';
const SAVE = 'johto/19-elite-four';

/** Entra en la tienda con esos eventos encendidos y dos en el equipo. */
const enter = async (active: readonly string[], answers = {}): Promise<Game> => {
  const game = await startGame(SAVE, answers, 7, {}, JOHTO);
  await game.app.commands.dispatch({ type: 'events.activate', ids: active });
  await game.moveTo(SAVE, MART, { party: player(game).data.party.slice(0, 2) });
  game.said.length = 0;
  return game;
};
const waiting = (g: Game): boolean => [...g.app.session.objects.values()].some((o) => o.event.scriptId === MAN && o.visible);
/** Recoge un regalo y lo pone el primero del equipo. */
const collect = async (id: string, answers = {}): Promise<Game> => {
  const game = await enter([id], answers);
  await game.app.scripts.run(MAN);
  const { party } = player(game).data;
  game.app.session.player = player(game).with({ party: [party[party.length - 1]!, ...party.slice(0, -1)] });
  game.said.length = 0;
  return game;
};
/** Va a un sitio con el equipo, las flags y la mochila que lleva. */
const go = async (game: Game, to: Spot): Promise<void> => {
  const { party, flags, vars, inventory } = player(game).data;
  await game.moveTo(SAVE, to, { party, flags, vars, inventory });
};

describe.skipIf(!hasJohto)('los eventos especiales de HeartGold', () => {
  it('apagados no viene nadie; encendidos, el repartidor da cada cosa una vez', async () => {
    const off = await enter([]);
    expect(waiting(off)).toBe(false);
    const ids = ((await off.app.queries.gameConfig()).specialEvents ?? []).map((e) => e.id);
    expect(ids).toEqual(['enigma_stone', 'colored_pichu', 'celebi', 'shaymin', 'arceus', 'origin_arceus']);
    const game = await enter(ids);
    expect(waiting(game)).toBe(true);
    // La piedra y los cuatro que caben; el último espera a que haya sitio.
    for (let i = 0; i < 7; i++) await game.app.scripts.run(MAN);
    const { party, flags, inventory } = player(game).data;
    expect(JSON.stringify(inventory)).toContain('enigma_stone');
    expect(party.slice(2).map((m) => [String(m.speciesId), m.level, m.shiny, m.fatefulEncounter ?? false, m.met?.mapSection])).toEqual([
      ['pichu', 30, true, true, 'METLOC_FATEFUL_ENCOUNTER'], ['celebi', 50, false, true, 'METLOC_FATEFUL_ENCOUNTER'],
      ['shaymin', 50, false, true, 'METLOC_FATEFUL_ENCOUNTER'], ['arceus', 100, false, true, 'METLOC_FATEFUL_ENCOUNTER'],
    ]);
    expect([flags.includes('FLAG_EVENT_GIFT_ARCEUS'), flags.includes('FLAG_EVENT_GIFT_ORIGIN_ARCEUS')]).toEqual([true, false]);
  });

  it('el Pichu de color hace salir a Pichu Picoreja en el Encinar', async () => {
    const game = await collect('colored_pichu');
    await go(game, spot('IlexForest', 13, 51));
    await game.app.scripts.run('Script_D36R0101_012');
    const pichu = player(game).data.party.find((m) => String(m.speciesId) === 'pichu_spiky_eared');
    expect([pichu?.level, pichu?.gender, pichu?.nature, String(pichu?.heldItemId), pichu?.moves.map((m) => String(m.moveId))])
      .toEqual([30, 'female', 'naughty', 'zap_plate', ['helping_hand', 'volt_tackle', 'swagger', 'pain_split']]);
  });

  it('Celebi lleva al pasado: por la Ruta 22 se llega a donde se esconde Giovanni', async () => {
    const game = await collect('celebi');
    await go(game, spot('IlexForest', 13, 51));
    await game.app.scripts.run('Script_D36R0101_012');
    expect(String(game.app.session.requireMap().id)).toBe('TohjoFallsHiddenRoom');
    expect(game.said.join(' ')).toContain('Team Rocket will be born again');
  });

  it.each(['arceus', 'origin_arceus'])('con %s se llega a las Ruinas Sinjoh, y allí sale el Pokémon que se elija', async (id) => {
    const game = await collect(id);
    await go(game, spot('RuinsOfAlph', 25, 31));
    await game.app.scripts.run('Script_D24R0101_007');
    expect(String(game.app.session.requireMap().id)).toBe('SinjohRuinsMystriStage');
    // El pedestal de Dialga; al acabar se vuelve a las Ruinas Alfa.
    await game.app.scripts.run('Script_D51R0201_004');
    const dialga = player(game).data.party.at(-1);
    expect([String(dialga?.speciesId), dialga?.level, String(dialga?.heldItemId)]).toEqual(['dialga', 1, 'adamant_orb']);
    expect(String(game.app.session.requireMap().id)).toMatch(/^RuinsOfAlph/);
  });

  it('la Piedra Misteriosa es el Rocío Bondad, y Latios aparece en Ciudad Plateada', async () => {
    const game = await enter(['enigma_stone']);
    await game.app.scripts.run(MAN);
    await go(game, spot('PewterMuseumOfScience', 12, 7));
    await game.app.scripts.run('Script_T03R0101_016');
    const { inventory } = player(game).data;
    expect([JSON.stringify(inventory).includes('soul_dew'), JSON.stringify(inventory).includes('enigma_stone')]).toEqual([true, false]);
    await go(game, spot('Pewter', 20, 20));
    expect([...game.app.session.objects.values()].filter((o) => o.event.scriptId === 'Script_T03_010').some((o) => o.visible)).toBe(true);
  });

  it('Shaymin consigue la Gracídea en la floristería', async () => {
    const game = await collect('shaymin');
    await game.app.scripts.run('Script_T25R0601_001');
    expect(JSON.stringify(player(game).data.inventory)).toContain('gracidea');
  });
});
