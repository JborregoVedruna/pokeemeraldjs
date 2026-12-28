import { describe, expect, it } from 'vitest';
import { GameSession, InMemoryEventPublisher, PlayerPcFlow, PokemonStorageFlow, helpEntries, helpMapPlace, helpTopics, type HelpData, type HelpState } from '../src';
import { makePlayer } from './helpers';

const data: HelpData = {
  topics: [
    { id: 'how_to_do', entries: { walk: {}, map: { item: 'town_map' }, dex: { flags: ['FLAG_DEX', 'FLAG_OTHER'] }, count: { caught: 3 } } },
    { id: 'terms', entries: {}, basics: { flag: 'FLAG_MON', entries: ['hp', 'exp'] } },
  ],
  places: { bag: { how_to_do: ['walk', 'map', 'dex', 'count'], terms: ['item', 'hp'] }, gym: { terms: ['badge'] } },
  maps: [
    { place: 'surfing', surfing: true },
    { place: 'cave', maps: ['Cave'] },
    { place: 'cave', maps: ['Ruins'], flag: 'FLAG_RUINS' },
    { place: 'shop', indoors: true, maps: ['Shop'] },
    { place: 'indoors', indoors: true },
    { place: 'overworld' },
  ],
};
const player = makePlayer({ x: 0, y: 0 }, 'down');
const [how, terms] = data.topics as [HelpData['topics'][0], HelpData['topics'][0]];
const asked = (state: Partial<HelpState>, topic = how): readonly string[] => helpEntries(data, 'bag', topic, { player, caught: 0, ...state });

describe('la ayuda: qué sale en cada sitio', () => {
  it('solo los temas que tiene el sitio, en su orden', () => {
    expect(helpTopics(data, 'bag').map((t) => t.id)).toEqual(['how_to_do', 'terms']);
    expect(helpTopics(data, 'gym').map((t) => t.id)).toEqual(['terms']);
    expect([helpTopics(data, 'nowhere'), helpTopics(data, null)]).toEqual([[], []]);
    expect(helpEntries(data, 'gym', how, { player, caught: 0 })).toEqual([]);
  });

  it('cada pregunta sale cuando se cumple lo que pide', () => {
    expect(asked({})).toEqual(['walk']);
    expect(asked({ caught: 2 })).toEqual(['walk']);
    expect(asked({ caught: 3 })).toEqual(['walk', 'count']);
    // Con una de las flags basta.
    expect(asked({ player: player.setFlag('FLAG_OTHER') })).toEqual(['walk', 'dex']);
    const bag = player.inventory.add('key_items' as never, 'town_map' as never, 1);
    expect(bag.ok && asked({ player: player.withInventory(bag.value) })).toEqual(['walk', 'map']);
  });

  it('sin partida solo salen las que no piden nada', () => {
    expect(asked({ player: null, caught: 9 })).toEqual(['walk']);
  });

  it('lo básico va detrás, una sola vez, desde que está su flag', () => {
    expect(asked({}, terms)).toEqual(['item', 'hp']);
    expect(asked({ player: player.setFlag('FLAG_MON') }, terms)).toEqual(['item', 'hp', 'exp']);
  });

  it('el sitio de cada mapa: la primera regla que cuadra', () => {
    const at = (mapId: string, indoors = false, surfing = false, who: typeof player | null = player): string | null => helpMapPlace(data, { mapId, indoors, surfing }, who);
    expect([at('Cave', false, true), at('Cave'), at('Shop', true), at('House', true), at('Shop'), at('Town')]).toEqual(['surfing', 'cave', 'shop', 'indoors', 'overworld', 'overworld']);
    expect([at('Ruins'), at('Ruins', false, false, null), at('Ruins', false, false, player.setFlag('FLAG_RUINS'))]).toEqual(['overworld', 'overworld', 'cave']);
    expect(helpMapPlace({ ...data, maps: [] }, { mapId: 'Town', indoors: false, surfing: false }, player)).toBeNull();
  });
});

describe('la ayuda dentro del PC', () => {
  /** Abre un PC que se cierra a la primera y apunta qué ayuda había en cada menú. */
  const visit = async (picks: number[], open: (deps: never) => Promise<void>, decorationMenu?: () => Promise<void>) => {
    const session = new GameSession();
    session.player = player;
    session.helpPlace = 'pc.misc';
    const places: (string | null)[] = [];
    const menus: string[][] = [];
    const presenter = {
      showMessage: async () => false,
      choose: async (_p: unknown, options: readonly string[]) => { places.push(session.helpPlace); menus.push([...options]); return picks.shift() ?? -1; },
      chooseFromList: async () => -1,
      chooseQuantity: async () => 0,
    };
    await open({ session, presenter, repository: {}, audio: {}, events: new InMemoryEventPublisher(), ...(decorationMenu ? { decorationMenu } : {}) } as never);
    return { session, places, menus };
  };

  it('el almacenamiento y los objetos ponen la suya, y al salir vuelve la de antes', async () => {
    const storage = await visit([], (deps) => new PokemonStorageFlow(deps).run());
    expect(storage.places[0]).toBe('pc.pokemon');
    expect(storage.session.helpPlace).toBe('pc.misc');
    const items = await visit([0], (deps) => new PlayerPcFlow(deps).run(false));
    expect(items.places.slice(0, 2)).toEqual(['pc.misc', 'pc.items']);
    expect(items.session.helpPlace).toBe('pc.misc');
    const bedroom = await visit([0], (deps) => new PlayerPcFlow(deps).run(true));
    expect(bedroom.places[1]).toBe('pc.bedroom_items');
  });

  it('DECORACIÓN solo está en el cuarto, si el juego la tiene', async () => {
    const without = await visit([], (deps) => new PlayerPcFlow(deps).run(true));
    const having = await visit([], (deps) => new PlayerPcFlow(deps).run(true), async () => undefined);
    const outside = await visit([], (deps) => new PlayerPcFlow(deps).run(false), async () => undefined);
    expect([without, having, outside].map((v) => v.menus[0]?.length)).toEqual([3, 4, 3]);
  });
});
