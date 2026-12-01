import { describe, expect, it } from 'vitest';
import {
  BerryService,
  BerryStage,
  GameSession,
  InMemoryEventPublisher,
  ItemId,
  MapId,
  ScriptEngine,
  SeededRandom,
  WorldMap,
  advanceTree,
  berryItemName,
  plantTree,
  waterTree,
  type BerryInfo,
  type IDataRepositoryPort,
  type IScriptPresenterPort,
  type Item,
} from '../src';
import { makePlayer } from './helpers';

const ORAN: BerryInfo = { item: 'oran_berry', name: 'Oran', minYield: 2, maxYield: 3, growthHours: 12, sprite: 'berry_trees/oran.png' };
const ORAN_ITEM: Item = {
  id: ItemId('oran_berry'), name: 'ORAN BERRY', pocket: 'berries', price: 20, usage: 'both',
  effect: { kind: 'heal_hp', amount: 10 }, description: '', icon: '',
};

describe('Árboles de bayas (dominio)', () => {
  it('crecen una etapa cada 3 horas (12 h en total) y dan bayas', () => {
    const random = new SeededRandom(1);
    let tree = plantTree(ORAN, BerryStage.Planted, true, random);
    tree = advanceTree(ORAN, tree, 179, random) ?? tree;
    expect(tree.stage).toBe(BerryStage.Planted);
    tree = advanceTree(ORAN, tree, 1, random) ?? tree;
    expect(tree.stage).toBe(BerryStage.Sprouted);
    tree = advanceTree(ORAN, tree, 9 * 60, random) ?? tree;
    expect(tree.stage).toBe(BerryStage.Berries);
    expect(tree.berryYield >= 2 && tree.berryYield <= 3).toBe(true);
  });

  it('sin regar da el mínimo; regando las 4 etapas puede dar el máximo', () => {
    const random = new SeededRandom(3);
    let dry = plantTree(ORAN, BerryStage.Planted, true, random);
    dry = advanceTree(ORAN, dry, 12 * 60, random) ?? dry;
    expect(dry.berryYield).toBe(2);
    let wet = plantTree(ORAN, BerryStage.Planted, true, random);
    for (let i = 0; i < 4; i++) wet = advanceTree(ORAN, waterTree(wet) ?? wet, 180, random) ?? wet;
    expect(wet.stage).toBe(BerryStage.Berries);
    expect(wet.berryYield).toBe(3);
  });

  it('los árboles iniciales no crecen hasta verlos, y uno abandonado mucho tiempo desaparece', () => {
    const random = new SeededRandom(1);
    const frozen = plantTree(ORAN, BerryStage.Berries, false, random);
    expect(advanceTree(ORAN, frozen, 10_000, random)).toBe(frozen);
    const free = plantTree(ORAN, BerryStage.Planted, true, random);
    expect(advanceTree(ORAN, free, 180 * 71, random)).toBe(null);
  });

  it('plural del nombre', () => {
    expect(berryItemName('ORAN BERRY', 1)).toBe('ORAN BERRY');
    expect(berryItemName('ORAN BERRY', 3)).toBe('ORAN BERRIES');
  });
});

describe('BerryService (specials de BerryTreeScript)', () => {
  const setup = () => {
    const session = new GameSession();
    session.player = makePlayer({ x: 0, y: 0 }, 'down', [], {
      berryTrees: { '2': plantTree(ORAN, BerryStage.Berries, false, new SeededRandom(1)) },
      inventory: { items: [], poke_balls: [], tm_hm: [], berries: [{ itemId: ORAN_ITEM.id, quantity: 1 }], key_items: [] },
    });
    const map = new WorldMap({
      id: MapId('Route101'), name: 'Route101', width: 2, height: 2,
      tiles: Array.from({ length: 4 }, () => ({ collision: 0, elevation: 3, behavior: 'normal' }) as const),
      warps: [], connections: [], encounters: [], music: null, weather: null, tiledAsset: '',
      events: [{ kind: 'npc', localId: 1, at: { x: 1, y: 1 }, graphicsId: 'berry_tree', facing: 'down', scriptId: 'BerryTreeScript', berryTreeId: 2 }],
    });
    session.currentMap = map;
    session.resetObjects(map, session.requirePlayer());
    const drawn: string[] = [];
    const presenter = {
      updateBerryTree: async (t: number, tree: { item: string; stage: number } | null) => drawn.push(`${t}:${tree ? tree.stage : 'none'}`),
      chooseFromList: async () => 0,
      delay: async () => {},
      showFieldMoveMon: async () => {},
      playEvolution: async () => true,
  playTrade: async () => {},
  playSlotMachine: async () => {},
  showBerryPowder: async () => {},
  playRoulette: async () => {},
      composeEasyChat: async () => null,
  playFishing: async (plan: { bite: boolean }) => (plan.bite ? 'hooked' : 'no_nibble'),
    } as unknown as IScriptPresenterPort;
    const repository = {
      getBerries: async () => ({ berries: [ORAN], initialTrees: [] }),
      getItem: async (id: string) => (id === 'oran_berry' ? ORAN_ITEM : Promise.reject(new Error(id))),
    } as unknown as IDataRepositoryPort;
    const service = new BerryService(session, repository, presenter, new SeededRandom(1), new InMemoryEventPublisher(), { now: () => 0, isoNow: () => '' });
    const engine = new ScriptEngine({ labels: {}, mapScripts: {} });
    return { session, service, engine, drawn };
  };

  it('recoger las bayas: van a la mochila y el árbol queda en tierra', async () => {
    const { session, service, engine, drawn } = setup();
    let run = engine.start('BerryTreeScript', 1);
    run = await service.handle('data', run, engine);
    expect(run.temps['VAR_0x8004']).toBe(BerryStage.Berries);
    expect(run.strVars[0]).toBe('ORAN BERRIES');
    run = await service.handle('pick', run, engine);
    expect(run.temps['VAR_0x8004']).toBe(1);
    await service.handle('remove', run, engine);
    const player = session.requirePlayer();
    expect(player.inventory.quantityOf(ORAN_ITEM.id) >= 3).toBe(true);
    expect(player.data.berryTrees?.['2']).toBe(undefined);
    expect(drawn).toEqual(['1:5', '1:none']);
  });

  it('plantar una baya elegida en la mochila', async () => {
    const { session, service, engine } = setup();
    session.player = session.requirePlayer().with({ berryTrees: {} });
    let run = engine.start('BerryTreeScript', 1);
    run = await service.handle('choose', run, engine);
    expect(run.selectedItem).toBe('ITEM_ORAN_BERRY');
    run = await service.handle('plant', run, engine);
    expect(session.requirePlayer().data.berryTrees?.['2']?.stage).toBe(BerryStage.Planted);
    expect(run.strVars[0]).toBe('ORAN BERRY');
  });
});
