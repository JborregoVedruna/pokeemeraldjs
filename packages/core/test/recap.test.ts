import { describe, expect, it, vi } from 'vitest';
import {
  addTrade, addWild, arrivedLine, boughtLine, boxesLine, effortOf, EMPTY_GAME_CONFIG, fieldMoveLine, gaveItemLine, groupLine, ItemId, pcItemLine, placeLeft, readingFrames, registerTexts, soldLine, trainerLines, usedItemLine, wildsLine, WorldMap,
  type BattleState, type Item, type MapEvent, type PlayerState, type PokemonData, type RecapConfig, type RecapScene, type WorldMapData,
} from '../src';
import type { IDataRepositoryPort } from '../src/application/ports/driven/IDataRepositoryPort';
import type { IRendererPort } from '../src/application/ports/driven/IRendererPort';
import type { RecapPress, RecapScreen } from '../src/application/ports/driven/IScriptPresenterPort';
import { RecapPlayer } from '../src/application/recap/RecapPlayer';
import { RecapService } from '../src/application/recap/RecapService';
import { GameSession } from '../src/application/session/GameSession';
import { makePlayer, MOVES, POTION, ROUTE_101, species } from './helpers';

const CONFIG: RecapConfig = {
  scenes: 2, steps: 5,
  places: [
    { inside: 'House', outside: 'Town', name: 'n.house', text: 't.left' },
    { inside: 'Gym', outside: 'Town', name: 'n.gym', text: 't.tough', when: { flag: 'BADGE', text: 't.done' } },
    { inside: 'Slots', outside: 'Town', name: 'n.slots', text: 't.played', afterSlots: true },
  ],
  arrivals: ['SEEN_TOWN'], storyItems: [{ item: 'flute' }, { item: 'map', map: 'House' }], quietMaps: ['Tower'], quietSpecies: ['snorlax'],
  clearFlag: 'CLEAR', itemsFlag: 'ITEMS', classes: { leader: 'LEADER', elite: 'ELITE', champion: 'CHAMP', story: ['RIVAL'] },
  fieldMoves: { CUT: 'm.cut', FIELD_MOVE_DIG: 'm.dig', TELEPORT: 'm.teleport' }, home: 'Town',
};
const mapOf = (id: string, events: readonly MapEvent[] = []): WorldMap => new WorldMap({ ...ROUTE_101.data, id, regionName: id.toUpperCase(), events } as unknown as WorldMapData);
const mon = (id: string, uid = id, more: Partial<PokemonData> = {}): PokemonData => ({ uid, speciesId: id, currentHp: 30, stats: { hp: 30 }, moves: [], heldItemId: null, ...more }) as unknown as PokemonData;
const item = (id: string, more: Partial<Item> = {}): Item => ({ ...POTION, id: ItemId(id), name: id, ...more });
const TM = item('tm_cut', { effect: { kind: 'teach_move', moveId: 'cut' } } as unknown as Partial<Item>);
const ROPE = item('rope', { effect: { kind: 'escape' } } as unknown as Partial<Item>);
const [PIKACHU, DITTO] = [mon('pikachu'), mon('ditto')];

/** Un servicio en marcha, en la casa. */
const start = async (flags: readonly string[] = [], recap: RecapConfig | null = CONFIG, patch: Partial<PlayerState['data']> = {}) => {
  const session = new GameSession();
  let now = 0;
  const go = (id: string, x = 3): void => {
    session.currentMap = mapOf(id);
    session.player = (session.player ?? makePlayer({ x, y: 4 }, 'down', [], { flags, name: 'RED', ...patch }));
    session.player = session.player.with({ location: { ...session.player.data.location, mapId: id as never } });
  };
  go('House');
  session.mode = 'overworld';
  const data = {
    getGameConfig: async () => ({ ...EMPTY_GAME_CONFIG, rivalName: { male: 'BLUE', female: 'BLUE' }, ...(recap ? { recap } : {}) }),
    getTrainer: async (id: string) => (id === 'none' ? Promise.reject(new Error('no')) : { trainerClass: id, name: id === 'RIVAL' ? '{RIVAL}' : 'ANN' }),
  } as unknown as IDataRepositoryPort;
  const service = new RecapService(session, data, { now: () => now });
  await Promise.resolve();
  await Promise.resolve();
  service.reset();
  const walk = (to: string): void => {
    const from = String(session.currentMap?.id);
    go(to);
    service.changedMap(from, to);
  };
  const keys = (): string[][] => service.scenes().map((s) => s.steps.map((step) => (step.kind === 'line' ? step.line.key.replace('gText_QuestLog_', '') : step.kind)));
  return { session, service, walk, keys, wait: (frames: number) => void (now += (frames * 1000) / 60) };
};

/** Un combate acabado. */
const battle = (kind: 'wild' | 'trainer', theirs = DITTO, own: readonly PokemonData[] = [PIKACHU]): BattleState =>
  ({ kind, sides: { player: { active: own.map((p) => ({ pokemonUid: p.uid })), party: own }, opponent: { active: [{ pokemonUid: theirs.uid }, null], party: [theirs] } } }) as unknown as BattleState;

describe('las frases del resumen', () => {
  const player = makePlayer({ x: 0, y: 0 }, 'down', [], { name: 'RED' });
  const key = (line: { readonly key: string } | null): string => line?.key.replace('gText_QuestLog_', '') ?? '';

  it('los salvajes, según cuántos se vencen y se capturan', () => {
    let w = { map: 'Town', defeated: null, defeats: 0, caught: null, catches: 0 } as Parameters<typeof wildsLine>[0];
    w = addWild(w, 'ditto', false);
    expect(key(wildsLine(w, 'RED'))).toBe('DefeatedWildMon');
    w = addWild(addWild(w, 'pikachu', false), 'magikarp', true);
    expect(wildsLine(w, 'RED')).toMatchObject({ key: 'gText_QuestLog_DefeatedWildMonsAndCaughtWildMon', vars: { DYNAMIC_1: { id: 'pikachu' }, DYNAMIC_2: 2, DYNAMIC_3: { id: 'magikarp' }, DYNAMIC_5: 'RED' } });
    expect(key(wildsLine({ ...w, defeats: 0, catches: 3 }, 'RED'))).toBe('CaughtWildMons');
    expect(addWild({ ...w, defeats: 255, catches: 255 }, 'ditto', true)).toMatchObject({ defeats: 255, catches: 255 });
    expect(addWild({ ...w, defeats: 255 }, 'ditto', false).defeats).toBe(255);
  });

  it('lo que se tarda en leer y lo que costó ganar', () => {
    expect([19, 20, 35, 36, 45, 46].map((n) => readingFrames('x'.repeat(n)))).toEqual([95, 127, 127, 191, 191, 255]);
    expect(readingFrames(`${'x'.repeat(19)}\n`)).toBe(95);
    expect([[90, 90], [60, 90], [59, 90], [30, 90], [29, 90]].map(([hp = 0, max = 0]) => effortOf(hp, max))).toEqual([0, 0, 1, 1, 2]);
  });

  it('los objetos: a quién, sin nadie, clave, cuerda, MT y MO, con o sin olvidar', () => {
    expect(key(usedItemLine(player, POTION, 'Town', PIKACHU))).toBe('UsedItemOnMonAtThisLocation');
    expect(key(usedItemLine(player, POTION, 'Town'))).toBe('UsedTheItem');
    expect(key(usedItemLine(player, item('bike', { pocket: 'key_items' }), 'Town'))).toBe('UsedTheKeyItem');
    expect(usedItemLine(player, ROPE, 'Cave')).toMatchObject({ key: 'gText_QuestLog_UsedEscapeRope', vars: { STR_VAR_2: { of: 'map', id: 'Cave' } } });
    expect(key(usedItemLine(player, TM, 'Town', PIKACHU))).toBe('MonLearnedMoveFromTM');
    expect(usedItemLine(player, { ...TM, id: ItemId('hm01') }, 'Town', PIKACHU, 'growl')).toMatchObject({ key: 'gText_QuestLog_MonReplacedMoveWithHM', vars: { STR_VAR_3: { of: 'move', id: 'growl' } } });
    expect((['party', 'bag', 'pc'] as const).flatMap((from) => [null, 'berry'].map((taken) => key(gaveItemLine(player, PIKACHU, 'potion', taken, from))))).toEqual([
      'GaveMonHeldItem', 'SwappedHeldItemsOnMon', 'GaveMonHeldItem2', 'SwappedHeldItemsOnMon', 'GaveMonHeldItemFromPC', 'SwappedHeldItemFromPC']);
    expect([true, false].map((stored) => key(pcItemLine(player, 'potion', stored)))).toEqual(['StoredItemInPC', 'WithdrewItemFromPC']);
  });

  it('las cajas: de dónde a dónde y con quién se cambia', () => {
    const name = (box: number): string => `BOX${box}`;
    const say = (from: number | null, to: number | null, swapped: PokemonData | null = null) => boxesLine(PIKACHU, from, to, swapped, name);
    expect(say(null, null)).toBeNull();
    expect([say(null, 1), say(1, null), say(1, 1), say(1, 2), say(1, 1, DITTO), say(1, 2, DITTO)].map(key)).toEqual(
      ['DepositedMonInPC', 'WithdrewMonFromPC', 'MovedMonWithinBox', 'MovedMonToNewBox', 'SwitchedMonsWithinBox', 'SwitchedMonsBetweenBoxes']);
    // El de la caja va primero, se deje el del equipo o se coja.
    expect(say(null, 1, DITTO)?.vars).toMatchObject({ DYNAMIC_0: 'BOX1', DYNAMIC_1: { id: 'ditto' }, DYNAMIC_2: { id: 'pikachu' } });
    expect(say(1, null, DITTO)?.vars).toMatchObject({ DYNAMIC_1: { id: 'pikachu' }, DYNAMIC_2: { id: 'ditto' } });
    expect(groupLine(0, 1, name).vars['DYNAMIC_1']).toBe('BOX1');
    expect(groupLine(0, 0, name).vars['DYNAMIC_1']).toMatchObject({ of: 'text' });
  });

  it('la tienda: uno o varios, y lo que suman', () => {
    const one = addTrade(null, 'potion', 1, 300);
    const more = addTrade(one, 'ball', 2, 200);
    expect(more).toEqual({ item: 'ball', quantity: 3, total: 700, several: true });
    expect(addTrade(more, 'ball', 5000, 5000)).toMatchObject({ quantity: 999, total: 999_999 });
    expect([boughtLine('Town', one), boughtLine('Town', more), soldLine(player, 'Town', one), soldLine(player, 'Town', more)].map(key)).toEqual(['BoughtItem', 'BoughtItemsIncludingItem', 'SoldNumOfItem', 'SoldItemsIncludingItem']);
    expect(soldLine(player, 'Town', one).vars['DYNAMIC_3']).toMatchObject({ of: 'text' });
    expect(soldLine(player, 'Town', { ...one, quantity: 4 }).vars['DYNAMIC_3']).toBe(4);
  });

  it('los movimientos y los sitios', () => {
    expect(fieldMoveLine(CONFIG, PIKACHU, 'DIVE', 'Town')).toBeNull();
    expect(fieldMoveLine(CONFIG, PIKACHU, 'TELEPORT', 'Town')?.vars['STR_VAR_3']).toEqual({ of: 'text', id: 'gText_QuestLog_Home' });
    expect(fieldMoveLine(CONFIG, PIKACHU, 'TELEPORT', 'Route')?.vars['STR_VAR_3']).toEqual({ of: 'text', id: 'gText_PokemonCenter' });
    expect([placeLeft(CONFIG.places, 'House', 'Town')?.name, placeLeft(CONFIG.places, 'House', 'Cave')]).toEqual(['n.house', null]);
  });

  it('los entrenadores, por su clase, y el campeón en tres frases', () => {
    const game = { rivalName: { male: 'BLUE', female: 'BLUE' }, recap: CONFIG };
    const say = (trainerClass: string, name = 'ANN', own: readonly PokemonData[] = [PIKACHU]) => trainerLines(game as never, player, 'Town', { trainerClass, name } as never, battle('trainer', DITTO, own));
    expect(['LEADER', 'ELITE', 'BUG'].map((c) => key(say(c)[0] ?? null))).toEqual(['TookOnGymLeadersMonWithMonAndWon', 'TookOnEliteFoursMonWithMonAndWon', 'TookOnTrainersMonWithMonAndWon']);
    expect(say('RIVAL', '{RIVAL}')[0]?.vars['DYNAMIC_1']).toBe('BLUE');
    // En un doble, el que sigue en pie; el esfuerzo es de los dos.
    const pair = say('BUG', 'ANN', [mon('pikachu', 'a', { currentHp: 0 }), mon('ditto', 'b', { currentHp: 15 })])[0];
    expect(pair?.vars).toMatchObject({ DYNAMIC_3: { id: 'ditto' }, DYNAMIC_4: { id: 'gText_QuestLog_Somehow' } });
    expect(say('BUG', 'ANN', [])[0]?.vars['DYNAMIC_3']).toEqual({ of: 'species', id: '' });
    const champion = say('CHAMP', '{RIVAL}');
    expect(champion.map(key)).toEqual(['PlayerBattledChampionRival', 'PlayerSentOutMon1RivalSentOutMon2', 'WonTheMatchAsAResult']);
    expect(champion[1]?.vars).toMatchObject({ DYNAMIC_0: 'BLUE', DYNAMIC_1: { id: 'ditto' }, DYNAMIC_2: 'RED', DYNAMIC_3: { id: 'pikachu' } });
    expect(champion[2]?.vars['DYNAMIC_0']).toMatchObject({ id: 'gText_QuestLog_Coolly' });
  });
});

describe('grabar lo que se hace', () => {
  it('un juego sin resumen no graba nada', async () => {
    const { service, walk, keys } = await start(['CLEAR', 'ITEMS'], null);
    walk('Town');
    service.obtained('flute');
    service.movedItem('potion', true);
    service.battleEnded(battle('wild'), 'win');
    await service.backFromBattle();
    service.usedFieldMove(PIKACHU, 'CUT', {} as never);
    expect(await service.during(async () => ({ ok: true }), () => expect.unreachable())).toEqual({ ok: true });
    expect(keys()).toEqual([]);
  });

  it('salir de un sitio abre una escena, y lo que se anda después queda grabado con su tiempo', async () => {
    const { service, walk, wait, session } = await start();
    const renderer = { play: vi.fn(async () => undefined), playSequence: vi.fn(async () => undefined), moveObject: vi.fn(async () => undefined), name: 'x', isWorldFrozen: () => true };
    const tapped = service.tap(renderer as unknown as IRendererPort);
    const step = { type: 'player.moved' } as never;
    await tapped.play(step);
    walk('Town');
    wait(10);
    await tapped.play(step);
    wait(500);
    await tapped.playSequence([{ type: 'player.turned' }, { type: 'inventory.changed' }] as never);
    await tapped.moveObject(2, []);
    session.mode = 'cutscene';
    await tapped.moveObject(3, []);
    expect(service.scenes()[0]?.steps.map((s) => [s.kind, s.after])).toEqual([['line', 0], ['player', 10], ['player', 120], ['object', 0]]);
    expect(service.scenes()[0]?.stage).toMatchObject({ map: 'Town', facing: 'down' });
    // Todo sigue llegando a la pantalla de verdad.
    expect([renderer.play.mock.calls.length, renderer.playSequence.mock.calls.length, renderer.moveObject.mock.calls.length, tapped.isWorldFrozen?.(), (tapped as unknown as typeof renderer).name]).toEqual([2, 1, 2, true, 'x']);
  });

  it('los sitios: la medalla cambia la frase, el casino solo si se ha jugado, y dos veces seguidas del mismo no', async () => {
    const { service, walk, keys } = await start(['BADGE']);
    walk('Gym');
    walk('Town');
    expect(keys()).toEqual([['t.done']]);
    walk('Gym');
    walk('Town');
    expect(keys()).toEqual([['t.done']]);
    walk('Slots');
    walk('Town');
    expect(keys()).toHaveLength(1);
    walk('Slots');
    service.playedSlots();
    walk('Town');
    expect(keys()).toEqual([['t.done'], ['t.played']]);
    // Solo caben las últimas.
    walk('House');
    walk('Cave');
    walk('Town');
    expect(keys()).toEqual([['t.played'], ['t.left']]);
  });

  it('un mapa de paso queda dentro de la escena, y en uno callado se corta', async () => {
    const { walk, keys, service } = await start();
    walk('Town');
    walk('Route');
    walk('Tower');
    service.obtained('flute');
    expect(keys()).toEqual([['t.left', 'map']]);
  });

  it('llegar por primera vez se cuenta una vez', async () => {
    const { walk, keys, session } = await start();
    walk('Route');
    session.player = session.requirePlayer().setFlag('SEEN_TOWN');
    walk('Town');
    expect(keys()).toEqual([['t.left', 'ArrivedInLocation']].map(() => expect.arrayContaining(['ArrivedInLocation'])));
    walk('Route');
    expect(keys().flat().filter((k) => k === 'ArrivedInLocation')).toHaveLength(1);
    expect(arrivedLine('Town').vars).toEqual({ STR_VAR_1: { of: 'map', id: 'Town' } });
  });

  it('los objetos y el orden del equipo no abren escena hasta su flag, pero sí se cuentan en una abierta', async () => {
    const all = (service: RecapService): void => {
      service.usedItem(POTION, PIKACHU);
      service.gaveItem(PIKACHU, 'potion', null, 'bag');
      service.tookItem(PIKACHU, 'potion');
      service.reordered(PIKACHU, DITTO);
      service.rested();
      service.movedMon(PIKACHU, null, 0);
    };
    const early = await start();
    all(early.service);
    expect(early.keys()).toEqual([]);
    early.service.movedItem('potion', true);
    all(early.service);
    // Con cinco, se llena; lo demás ya no abre otra.
    expect(early.keys()).toEqual([['StoredItemInPC', 'UsedItemOnMonAtThisLocation', 'GaveMonHeldItem2', 'TookHeldItemFromMon', 'SwitchMon1WithMon2', 'MonsWereFullyRestoredAtCenter', 'DepositedMonInPC']]);
    const late = await start(['CLEAR', 'ITEMS']);
    late.service.reordered(PIKACHU, DITTO);
    late.service.movedMon(PIKACHU, 0, 0);
    late.service.movedMon(PIKACHU, null, null);
    late.service.movedGroup(0, 1);
    expect(late.keys()).toEqual([['SwitchMon1WithMon2', 'MovedMonWithinBox', 'SwitchedMultipleMons']]);
  });

  it('una escena llena se acaba', async () => {
    const { service, walk, keys } = await start();
    walk('Town');
    const tapped = service.tap({ play: async () => undefined } as unknown as IRendererPort);
    for (let i = 0; i < 9; i++) await tapped.play({ type: 'player.moved' } as never);
    expect(keys()[0]).toHaveLength(5);
  });

  it('los objetos de la historia solo abren escena, y los que piden mapa, en él', async () => {
    const { service, walk, keys } = await start();
    service.obtained('potion');
    walk('Route');
    service.obtained('map');
    expect(keys()).toEqual([]);
    service.obtained('flute');
    service.obtained('flute');
    expect(keys()).toEqual([['ObtainedItemInLocation']]);
    walk('House');
    service.obtained('map');
    expect(keys()).toHaveLength(2);
  });

  it('la tienda se cuenta al salir', async () => {
    const { service, keys } = await start();
    service.leftShop();
    service.traded('bought', 'potion', 1, 300);
    service.traded('bought', 'ball', 1, 200);
    service.traded('sold', 'berry', 1, 10);
    expect(keys()).toEqual([]);
    service.leftShop();
    service.leftShop();
    expect(keys()).toEqual([['BoughtItemsIncludingItem', 'SoldNumOfItem']]);
  });

  it('los salvajes se suman hasta que pasa otra cosa; los únicos no cuentan', async () => {
    const { service, keys, session } = await start(['CLEAR']);
    const meet = async (id: string, outcome: string): Promise<void> => {
      service.battleEnded(battle('wild', mon(id)), outcome);
      await service.backFromBattle();
    };
    await meet('snorlax', 'win');
    expect(keys()).toEqual([]);
    await meet('ditto', 'win');
    await meet('pikachu', 'caught');
    expect(service.scenes()[0]?.steps).toMatchObject([{ kind: 'wilds', wilds: { map: 'House', defeated: 'ditto', defeats: 1, caught: 'pikachu', catches: 1 } }]);
    await meet('ditto', 'flee');
    service.movedItem('potion', true);
    await meet('ditto', 'win');
    expect(keys()).toEqual([['wilds'], ['StoredItemInPC', 'wilds']]);
    const early = await start();
    early.service.battleEnded(battle('wild'), 'win');
    await early.service.backFromBattle();
    expect([early.keys(), session.mode]).toEqual([[], 'overworld']);
  });

  it('los entrenadores: los de la historia abren escena, los demás tras pasarse el juego; perder corta', async () => {
    const { service, keys, session, walk } = await start();
    const beat = async (trainerId: string, outcome = 'win', more: object = {}): Promise<void> => {
      session.pendingTrainerBattle = { trainerId, ...more } as never;
      service.battleEnded(battle('trainer'), outcome);
      await service.backFromBattle();
    };
    await beat('BUG');
    await beat('none');
    await beat('LEADER', 'win', { frontier: true });
    expect(keys()).toEqual([]);
    await beat('LEADER');
    // Tras el entrenador, la escena ha acabado.
    service.tookItem(PIKACHU, 'potion');
    expect(keys()).toEqual([['TookOnGymLeadersMonWithMonAndWon']]);
    walk('Town');
    await beat('BUG', 'lose');
    service.tookItem(PIKACHU, 'potion');
    expect(keys()).toEqual([['TookOnGymLeadersMonWithMonAndWon'], ['t.left']]);
    await beat('CHAMP');
    expect(keys().at(-1)).toHaveLength(3);
  });

  it('un viaje se cuenta donde empezó y acaba la escena; si falla, nada', async () => {
    const { service, walk, keys, session } = await start(['ITEMS']);
    const tapped = service.tap({ play: async () => undefined, moveObject: async () => undefined } as unknown as IRendererPort);
    const travel = (ok: boolean) => async (): Promise<{ ok: boolean }> => {
      await tapped.play({ type: 'player.moved' } as never);
      await tapped.moveObject('player', []);
      if (ok) walk('Town');
      return { ok };
    };
    await service.during(travel(false), () => expect.unreachable());
    await service.during(travel(true), (from) => service.usedItem(ROPE, undefined, undefined, from));
    const [scene] = service.scenes();
    expect(scene).toMatchObject({ stage: { map: 'House' }, steps: [{ line: { vars: { STR_VAR_2: { id: 'House' } } } }] });
    // Un movimiento no abre escena; en una abierta, sí se cuenta. Y salir así de un sitio no se cuenta aparte.
    await service.during(async () => ({ ok: true }), (from) => service.usedFieldMove(PIKACHU, 'CUT', from));
    expect(keys()).toEqual([['UsedEscapeRope']]);
    service.movedItem('potion', false);
    await service.during(travel(true), (from) => service.usedFieldMove(PIKACHU, 'FIELD_MOVE_DIG', from));
    service.usedFieldMove(PIKACHU, 'DIVE', {} as never);
    await tapped.play({ type: 'player.moved' } as never);
    expect(keys()).toEqual([['UsedEscapeRope'], ['WithdrewItemFromPC', 'm.dig']]);
    expect(session.requirePlayer().data.recap).toBeUndefined();
  });

  it('la foto del mapa lleva a quien se ve, lo cambiado, el tiempo y la oscuridad; al cargar siguen las escenas de la partida', async () => {
    const { service, session } = await start();
    session.objects.set(1, { x: 5, y: 6, facing: 'left', visible: true } as never);
    session.objects.set(2, { x: 1, y: 1, facing: 'up', visible: false } as never);
    session.tileOverrides.set('2,3', { x: 2, y: 3, metatile: 9 } as never);
    session.weather = 'rain';
    session.flashLevel = 4;
    service.movedItem('potion', true);
    const scenes = service.scenes();
    expect(scenes[0]?.stage).toMatchObject({ actors: [{ id: 1, x: 5, y: 6, facing: 'left' }], tiles: [{ x: 2, y: 3 }], weather: 'rain', flash: 4 });
    session.player = session.requirePlayer().with({ recap: scenes });
    service.reset();
    expect(service.scenes()).toEqual(scenes);
  });
});

describe('enseñar lo grabado', () => {
  const STAGE = { map: 'House', at: { x: 1, y: 2 }, facing: 'left', mode: 'walk', actors: [{ id: 1, x: 7, y: 7, facing: 'up' }] } as const;
  const person = (localId: number): MapEvent => ({ kind: 'npc', localId, at: { x: 0, y: 0 }, facing: 'down', script: null }) as unknown as MapEvent;
  const SCENE: RecapScene = {
    stage: STAGE,
    steps: [
      { after: 4, kind: 'player', event: { type: 'player.moved' } as never }, { after: 0, kind: 'object', target: 1, steps: [] },
      { after: 0, kind: 'line', line: { key: 'say', vars: { A: { of: 'map', id: 'House' }, B: { of: 'species', id: 'pikachu' }, C: { of: 'item', id: 'potion' }, D: { of: 'move', id: 'tackle' }, E: { of: 'trainer', id: 'x' }, F: { of: 'text', id: 'word' }, G: 7 } } },
      { after: 0, kind: 'map', stage: { ...STAGE, map: 'Town', tiles: [], weather: 'rain', flash: 2 } },
      { after: 0, kind: 'wilds', wilds: { map: 'nowhere', defeated: 'pikachu', defeats: 1, caught: null, catches: 0 } },
    ],
  };
  registerTexts('en', { say: '{A} {B} {C} {D} {E} {F} {G}', word: 'W', gText_QuestLog_DefeatedWildMon: '{DYNAMIC_5} beat {DYNAMIC_1} in {DYNAMIC_0}', gText_QuestLog_SavedGameAtLocation: '{PLAYER} saved at {STR_VAR_1}' });

  /** La pantalla, con lo que se pulsa en cada escena (y sin nada, esperando). */
  const stage = (scenes: readonly RecapScene[] | undefined, presses: readonly (RecapPress | null)[] = [], opens = true) => {
    const log: string[] = [];
    let n = 0;
    const screen: RecapScreen = {
      header: (left) => void log.push(`header ${left}`), describe: (t) => void log.push(`say ${t}`),
      press: () => { const p = presses[n++]; return p ? Promise.resolve(p) : new Promise(() => undefined); },
      close: async (o) => void log.push(`close ${o.mapName}`),
    };
    const maps: WorldMap[] = [];
    const renderer = {
      openRecap: () => (opens ? screen : null), showMap: async (m: WorldMap, p: PlayerState) => { maps.push(m); log.push(`map ${m.id} ${p.data.location.position.x},${p.data.location.position.y} ${p.facing}`); },
      fadeIn: async () => void log.push('in'), fadeOut: async () => void log.push('out'), delay: async () => undefined,
      play: async () => void log.push('walk'), moveObject: async (id: number) => void log.push(`move ${id}`),
    } as unknown as IRendererPort;
    const data = {
      getMap: async (id: string) => (id === 'nowhere' ? Promise.reject(new Error('no')) : mapOf(id, [person(1), person(2)])), getSpecies: async (id: string) => species(id),
      getItem: async () => POTION, getMove: async () => MOVES.get('tackle'), getTrainer: async () => ({ name: 'ANN' }),
    } as unknown as IDataRepositoryPort;
    const player = makePlayer({ x: 3, y: 4 }, 'down', [], { name: 'RED', ...(scenes ? { recap: scenes } : {}) });
    return { log, maps, play: () => new RecapPlayer(renderer, data).play(player) };
  };

  it('sin escenas o sin pantalla no enseña nada', async () => {
    for (const s of [stage(undefined), stage([]), stage([SCENE], [], false)]) expect(await s.play()).toBeNull();
  });

  it('una escena entera: el mapa como estaba, los pasos, las frases con sus nombres y dónde se guardó', async () => {
    const { log, maps, play } = stage([SCENE]);
    const finish = await play();
    expect(log).toEqual(expect.arrayContaining(['map House 1,2 left', 'header 1', 'walk', 'move 1', 'map Town 1,2 left']));
    expect(log.filter((l) => l.startsWith('say') && l !== 'say null')).toEqual([`say HOUSE ${species('pikachu').name} Potion ${MOVES.get('tackle')?.name} ANN W 7`, `say RED beat ${species('pikachu').name} in nowhere`]);
    // Solo están los que había, en su sitio, y no sale el cartel.
    expect(maps[0]?.data).toMatchObject({ showMapName: false, events: [{ localId: 1, at: { x: 7, y: 7 }, facing: 'up' }] });
    expect(maps[1]?.data).toMatchObject({ weather: 'rain', flashLevel: 2 });
    log.length = 0;
    const resume = vi.fn(() => void log.push('music'));
    await finish?.(resume);
    expect(log).toEqual(['header 0', 'in', `say RED saved at ${String(makePlayer({ x: 0, y: 0 }, 'down').mapId).toUpperCase()}`, 'say null', 'music', 'close false']);
  });

  it('con A se pasa a la siguiente; con B se deja y sale el cartel', async () => {
    const next = stage([SCENE, SCENE], ['next', null]);
    await next.play();
    expect(next.log.filter((l) => /header|walk/.test(l))).toEqual(['header 2', 'header 1', 'walk']);
    const stop = stage([SCENE, SCENE], ['stop']);
    const finish = await stop.play();
    expect(stop.log.filter((l) => l.startsWith('header'))).toEqual(['header 2']);
    stop.log.length = 0;
    await finish?.(() => undefined);
    expect(stop.log).toEqual(['header 0', 'in', 'close true']);
  });
});
