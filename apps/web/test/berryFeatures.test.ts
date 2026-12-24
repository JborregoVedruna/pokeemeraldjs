import { BerryStage, CLASSIC_BERRY_RULES, advanceTree, berryFor, berryRules, plantTree, stageMinutes, tryMutation, waterTree, type BerryInfo, type BerryRules, type FeatureConfig } from '@pokejs/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { dataWith, startGame, type Answers, type Game } from './harness';

/** Nunca sale nada (malas hierbas, plagas, mutaciones), o sale siempre. */
const never = { nextInt: (n: number) => n - 1 } as never;
const always = { nextInt: () => 0 } as never;
let oran: BerryInfo;
let chesto: BerryInfo;
const rules = (over: Partial<BerryRules>): BerryRules => ({ ...CLASSIC_BERRY_RULES, ...over });

const ORAN_TREE = '2';
/** Mirando a una planta de la Ruta 102, con lo que haga falta en la mochila. */
const atTree = async (features: FeatureConfig, answers: Answers = {}, items: [string, 'items' | 'berries' | 'key_items', number][] = []): Promise<Game & { tree: () => ReturnType<typeof treeOf>; messages: string[] }> => {
  const messages: string[] = [];
  const g = await startGame('01-littleroot', { showMessage: async (pages) => { messages.push(...pages); return messages.length < 40; }, ...answers }, 5, features);
  const map = await (await dataWith(features)).getMap('Route102' as never);
  const event = map.data.events.find((e) => 'berryTreeId' in e && String(e.berryTreeId) === ORAN_TREE)!;
  await g.moveTo('01-littleroot', { mapId: 'Route102', position: { x: event.at.x, y: event.at.y + 1 }, facing: 'up' });
  let inventory = g.app.session.requirePlayer().inventory;
  for (const [id, pocket, n] of items) {
    const added = inventory.add(pocket, id as never, n);
    if (added.ok) inventory = added.value;
  }
  g.app.session.player = g.app.session.requirePlayer().withInventory(inventory);
  return Object.assign(g, { tree: () => treeOf(g), messages });
};
const treeOf = (g: Game) => g.app.session.requirePlayer().data.berryTrees?.[ORAN_TREE];
const setTree = (g: Game, over: Record<string, unknown> | null): void => {
  const player = g.app.session.requirePlayer();
  const trees = { ...player.data.berryTrees };
  if (over === null) delete trees[ORAN_TREE];
  else trees[ORAN_TREE] = { item: 'oran_berry', stage: BerryStage.Planted, minutesUntilNextStage: 180, berryYield: 0, watered: 0, regrowthCount: 0, stopGrowth: false, ...over };
  g.app.session.player = player.with({ berryTrees: trees });
};

describe('Bayas opcionales', () => {
  beforeAll(async () => {
    const { berries, mutations, pests } = await (await dataWith({})).getBerries();
    oran = berries.find((b) => b.item === 'oran_berry')!;
    chesto = berries.find((b) => b.item === 'chesto_berry')!;
    expect(mutations).toContainEqual(['oran_berry', 'pecha_berry', 'qualot_berry']);
    expect(pests).toMatchObject({ blue: 'volbeat', red: 'ledyba' });
  });

  it('apagado, todo como siempre; y cada generación con sus horas y su cosecha', () => {
    expect(berryRules({})).toEqual(CLASSIC_BERRY_RULES);
    expect(berryFor(oran, CLASSIC_BERRY_RULES)).toMatchObject({ growthHours: 12, minYield: 2, maxYield: 3, color: 'blue' });
    expect(berryFor(oran, rules({ growthRate: 'gen5', yieldRate: 'gen6oras' }))).toMatchObject({ growthHours: 24, minYield: 4, maxYield: 20 });
    expect(berryFor(chesto, rules({ colors: 'gen6xy' })).color).toBe('purple');
  });

  it('seis etapas: tronco y capullos, sin tardar más', () => {
    const six = rules({ sixStages: true });
    let tree = plantTree(oran, BerryStage.Planted, true, never, six);
    const seen = [tree.stage];
    for (let i = 0; i < 6; i++) {
      tree = advanceTree(oran, tree, stageMinutes(oran, six), never, six)!;
      seen.push(tree.stage);
    }
    expect(seen).toEqual([1, 2, 3, 6, 7, 4, 5]);
    expect(stageMinutes(oran, six) * 6).toBe(stageMinutes(oran) * 4);
  });

  it('las plantas que no se secan esperan a que se recojan', () => {
    const immortal = rules({ immortal: true });
    const tree = plantTree(oran, BerryStage.Planted, true, never, immortal);
    expect(advanceTree(oran, tree, 60 * 24 * 365, never)).toBeNull();
    const grown = advanceTree(oran, tree, 60 * 24 * 365, never, immortal);
    expect(grown?.stage).toBe(BerryStage.Berries);
    expect(advanceTree(oran, grown!, 60 * 24 * 365, never, immortal)).toBe(grown);
  });

  it('la tierra se seca: regarla seca da más bayas o, si se puede regar siempre, seca las quita', () => {
    const berry = berryFor(oran, rules({ yieldRate: 'gen6oras' }));
    const moist = rules({ moisture: true });
    const dry = advanceTree(berry, plantTree(berry, BerryStage.Planted, true, never, moist), 4 * 60, never, { ...moist })!;
    expect(dry.moisture).toBe(0);
    expect(waterTree(dry, moist, berry)).toMatchObject({ moisture: 100, berryYield: 1 });
    const kept = rules({ moisture: true, alwaysWaterable: true });
    const planted = plantTree(berry, BerryStage.Planted, true, never, kept);
    expect(planted.berryYield).toBe(20);
    expect(advanceTree(berry, planted, 6 * 60, never, kept)!.berryYield).toBe(12);
  });

  it('los abonos: crece antes, se seca antes, aguanta más o da más', () => {
    const mulch = rules({ mulch: true });
    const minutes = (id: string): number => plantTree(oran, BerryStage.Planted, true, never, mulch, { mulch: id }).minutesUntilNextStage;
    expect([minutes('growth_mulch'), minutes('damp_mulch'), minutes('rich_mulch')]).toEqual([135, 270, 180]);
    const rich = plantTree(berryFor(oran, rules({ yieldRate: 'gen4' })), BerryStage.Berries, true, never, mulch, { mulch: 'rich_mulch' });
    expect(rich.berryYield).toBe(4);
    expect(plantTree(oran, BerryStage.Planted, true, never, CLASSIC_BERRY_RULES, { mulch: 'growth_mulch' }).minutesUntilNextStage).toBe(180);
  });

  it('malas hierbas y plagas, cada dos horas', () => {
    const wild = rules({ weeds: true, pests: true });
    const sprout = plantTree(oran, BerryStage.Sprouted, true, never, wild);
    expect(advanceTree(oran, sprout, 119, always, wild)).not.toHaveProperty('weeds');
    expect(advanceTree(oran, sprout, 120, always, wild)).toMatchObject({ weeds: true, pests: true });
    expect(advanceTree(oran, sprout, 120, always)).not.toHaveProperty('weeds');
  });

  it('las mutaciones salen de dos bayas vecinas', () => {
    const table = [['oran_berry', 'pecha_berry', 'qualot_berry']] as const;
    const on = rules({ mutations: true });
    expect(tryMutation('pecha_berry', ['oran_berry'], table, undefined, always, on)).toBe('qualot_berry');
    expect(tryMutation('pecha_berry', ['oran_berry'], table, undefined, never, on)).toBeNull();
    expect(tryMutation('pecha_berry', ['oran_berry'], table, undefined, always, CLASSIC_BERRY_RULES)).toBeNull();
  });

  it('en el mapa: quitar la mala hierba y luchar con la plaga antes de regar', async () => {
    let rival = '';
    const g = await atTree({ 'berries.weeds': true, 'berries.pests': true }, { showBattle: async (s) => { rival = String(s.sides.opponent.party[0]?.speciesId); } });
    setTree(g, { stage: BerryStage.Sprouted, weeds: true });
    await g.send({ type: 'player.interact' });
    expect(g.tree()?.weeds).toBeFalsy();
    expect(g.messages.join()).toContain('pulled out the weed');
    setTree(g, { stage: BerryStage.Sprouted, pests: true });
    await g.send({ type: 'player.interact' });
    expect(rival).toBe('volbeat');
    expect(g.tree()?.pests).toBeFalsy();
  });

  it('en el mapa: abonar la tierra y plantar; apagado, el abono no sirve', async () => {
    const items: [string, 'items', number][] = [['growth_mulch', 'items', 2]];
    const off = await atTree({}, {}, items);
    setTree(off, null);
    await off.send({ type: 'player.interact' });
    expect(off.tree()).toBeUndefined();
    const g = await atTree({ 'berries.mulch': true }, { choose: async () => 0, chooseFromList: async ({ rows }) => rows.findIndex((r) => /Mulch|Oran/.test(r.label)) }, [...items, ['oran_berry', 'berries', 1]]);
    setTree(g, null);
    await g.send({ type: 'player.interact' });
    expect(g.app.session.requirePlayer().inventory.quantityOf('growth_mulch' as never)).toBe(1);
    expect(g.tree()).toMatchObject({ item: 'oran_berry', stage: BerryStage.Planted, mulch: 'growth_mulch' });
    const mulch = async (features: FeatureConfig): Promise<string> => (await (await dataWith(features)).getItem('growth_mulch' as never)).description;
    expect(await mulch({ 'berries.mulch': true })).toContain('Speeds up');
    expect(await mulch({})).toContain('unsuitable');
  });

  it('en el mapa: recoger también la baya de la mutación', async () => {
    const g = await atTree({ 'berries.mutations': true });
    setTree(g, { stage: BerryStage.Berries, berryYield: 3, mutation: 'qualot_berry' });
    const before = g.app.session.requirePlayer().inventory.quantityOf('oran_berry' as never);
    await g.send({ type: 'player.interact' });
    const { inventory } = g.app.session.requirePlayer();
    expect(inventory.quantityOf('oran_berry' as never)).toBe(before + 3);
    expect(inventory.quantityOf('qualot_berry' as never)).toBe(1);
  });

  it('los textos de seis etapas solo salen con ellas', async () => {
    const say = async (features: FeatureConfig): Promise<string> => {
      const g = await atTree(features);
      setTree(g, { stage: BerryStage.Sprouted });
      await g.send({ type: 'player.interact' });
      return g.messages[0] ?? '';
    };
    expect(await say({})).toContain('has sprouted');
    expect(await say({ 'berries.sixStages': true })).toContain('is sprouting');
  });

  it('desde la mochila: la regadera y una baya, mirando a la tierra', async () => {
    const g = await atTree({}, {}, [['wailmer_pail', 'key_items', 1], ['pecha_berry', 'berries', 1]]);
    setTree(g, { stage: BerryStage.Planted });
    await g.send({ type: 'item.use', itemId: 'wailmer_pail' as never, targetUid: null });
    expect(g.tree()?.watered).toBe(1);
    setTree(g, null);
    await g.send({ type: 'item.use', itemId: 'pecha_berry' as never, targetUid: null });
    expect(g.tree()).toMatchObject({ item: 'pecha_berry', stage: BerryStage.Planted });
    expect(g.app.session.requirePlayer().inventory.quantityOf('pecha_berry' as never)).toBe(0);
  });
});

describe('Bayas de siempre', () => {
  it('mirando a la tierra se elige una baya y se planta', async () => {
    const g = await atTree({}, { chooseFromList: async ({ rows }) => rows.findIndex((r) => /Oran/.test(r.label)) }, [['oran_berry', 'berries', 1]]);
    setTree(g, null);
    await g.send({ type: 'player.interact' });
    expect(g.tree()).toMatchObject({ item: 'oran_berry', stage: BerryStage.Planted });
    expect(g.app.session.requirePlayer().inventory.quantityOf('oran_berry' as never)).toBe(0);
  });
});
