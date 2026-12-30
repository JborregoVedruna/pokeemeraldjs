import { EMPTY_FRONTIER } from '../src/domain/frontier/Frontier';
import { TEST_BASE_CONFIG } from './emeraldConfig';
import { describe, expect, it } from 'vitest';
import {
  DataNotFoundError,
  EMPTY_GAME_CONFIG,
  InMemoryEventPublisher,
  InMemorySaveStorage,
  ItemId,
  MapId,
  SeededRandom,
  SpeciesId,
  TilePosition,
  TrainerId,
  WorldMap,
  type Trainer,
  createDomainServices,
  createGameApplication,
  type DomainEvent,
  type IAudioPort,
  type IClockPort,
  type IDataRepositoryPort,
  type IRendererPort,
  type MatchCallData,
  type RegionMapData,
} from '../src';
import { CATALOG, MOVES, ROUTE_101, SPECIES } from './helpers';

/** Registro de lo que el presentador ha mostrado (para comprobar los scripts). */
const shown: string[] = [];

/** Respuestas del renderer de prueba al aprender movimientos (sí/no y hueco elegido en la ficha). */
const forgetAnswer = { ask: true, slot: 0 };
const noopRenderer: IRendererPort = {
  showMessage: async (pages, { ask, alone }) => {
    if (alone) shown.push('pregunta debajo');
    shown.push(`msg:${pages.join('|')}${ask === 'yesno' ? ' [sí/no]' : ''}`);
    return true;
  },
  closeMessage: async () => {},
  battleMessage: async (pages) => {
    shown.push(`battle:${pages.join('|')}`);
  },
  battleAsk: async (pages) => {
    shown.push(`battle:${pages.join('|')} [sí/no]`);
    return forgetAnswer.ask;
  },
  chooseMoveToForget: async () => forgetAnswer.slot,
  chooseHalfParty: async () => [0],
  battleChooseFainted: async () => 0,
  readMail: async () => {},
  shakeCamera: async () => {},
  descendObject: async () => {},
  playFieldEffect: async () => {},
  runMoveRelearner: async () => {},
  playFallingSprite: async () => {},
  playCableCar: async () => {},
  choose: async () => 0,
  chooseFromList: async () => -1,
  chooseQuantity: async () => 0,
  showMoney: async () => {},
  showCoins: async () => {},
  updateBerryTree: async (target, tree) => {
    shown.push(`berry:${target}:${tree ? `${tree.item}@${tree.stage}` : 'none'}`);
  },
  showRegionMap: async () => {
    shown.push('region_map');
    return -1;
  },
  openPokenav: async () => {
    shown.push('pokenav');
  },
  // La pantalla de nombre del original empieza vacía; la especie llega en `naming`.
  askText: async (prompt, { initial, naming }) => {
    shown.push(naming?.kind === 'mon' ? `name:${naming.speciesName}` : `name:${prompt}`);
    return naming?.kind === 'mon' && naming.speciesId === 'zigzagoon' ? 'Ziggy' : initial;
  },
  moveObject: async (target, steps) => {
    shown.push(`move:${String(target)}:${steps.length}`);
    for (const st of steps) if (st.kind === 'visibility') shown.push(`visible:${String(target)}:${st.visible}`);
  },
  setObjectVisible: async () => {},
  setObjectPosition: async () => {},
  faceObject: async (target, direction) => {
    shown.push(`face:${String(target)}:${direction}`);
  },
  delay: async () => {},
  showFieldMoveMon: async () => {},
  playEvolution: async () => true,
  playTrade: async () => {},
  playSlotMachine: async () => {},
  showBerryPowder: async () => {},
  playRoulette: async () => {},
  composeEasyChat: async () => null,
  playFishing: async (plan: { bite: boolean }) => (plan.bite ? 'hooked' : 'no_nibble'),
  setWeather: async (weather) => {
    shown.push(`weather:${weather}`);
  },
  setFlashLevel: async (level) => {
    shown.push(`flash:${level}`);
  },
  setMetatiles: async (changes) => {
    shown.push(`tiles:${changes.map((c) => `${c.x},${c.y}=${c.metatile}`).join(' ')}`);
  },
  setMode: async () => {},
  showMap: async () => {},
  showBattle: async () => {},
  updateBattle: async () => {},
  play: async () => {},
  playSequence: async () => {},
  fadeOut: async () => {},
  fadeIn: async () => {},
  runDecorationMenu: async () => {},
  pickDecorationSpot: async () => null,
  endDecorationSpot: async () => {},
  showRotatingGates: async () => {},
  rotateGate: async () => {},
  showTextWindow: async () => {},
  closeTextWindow: async () => {},
  chooseBagItem: async () => null,
};
/** Registro de lo que ha sonado. */
const heard: string[] = [];
const noopAudio: IAudioPort = {
  playMusic: (id) => heard.push(`music:${id}`),
  stopMusic: () => {},
  playSfx: (e) => heard.push(`sfx:${e}`),
  playSound: (id) => heard.push(`se:${id}`),
  playFanfare: async (id) => {
    heard.push(`fanfare:${id}`);
  },
  playCry: async (id) => {
    heard.push(`cry:${id}`);
  },
  setVolume: () => {},
};

/** Entrenadores de prueba (datos propios, no del juego). */
const trainer = (id: string, speciesId: string, level: number): Trainer => ({
  id: TrainerId(id), trainerClass: 'YOUNGSTER', name: 'TESTER', gender: 'male',
  party: [{ speciesId: SpeciesId(speciesId), level }], items: [], aiFlags: ['check_bad_move'], doubleBattle: false,
  baseReward: 4, sprite: '', introText: null, defeatText: null, encounterMusic: 'mus_encounter_male', battleMusic: 'mus_vs_trainer',
});
const TRAINERS = new Map([
  ['TRAINER_TEST', trainer('TRAINER_TEST', 'wurmple', 2)],
  ['TRAINER_STRONG', trainer('TRAINER_STRONG', 'zigzagoon', 60)],
]);

/** El youngster de la Ruta 101 convertido en entrenador (mira hacia abajo, alcance 3). */
const routeWithTrainer = (trainerId: string): WorldMap =>
  new WorldMap({
    ...ROUTE_101.data,
    events: ROUTE_101.data.events.map((e) =>
      e.kind === 'npc' && e.scriptId === 'Route101_EventScript_Youngster'
        ? { ...e, kind: 'trainer' as const, facing: 'down' as const, trainerId, sightRange: 3, scriptId: trainerId === 'TRAINER_STRONG' ? 'Test_StrongTrainer' : 'Test_Trainer' }
        : e,
    ),
  });
let route101: WorldMap = ROUTE_101;

/** Pueblo de prueba al sur de la Ruta 101: todo transitable salvo la casilla (10, 0). */
const LITTLEROOT = new WorldMap({
  id: MapId('LittlerootTown'), name: 'LittlerootTown', width: 20, height: 20,
  tiles: Array.from({ length: 400 }, (_, i) => ({ collision: i === 10 ? 1 : 0, elevation: 3, behavior: 'normal' }) as const),
  warps: [], connections: [{ direction: 'up', mapId: ROUTE_101.id, offset: 0 }], encounters: [], events: [], music: null, weather: null, tiledAsset: '',
});

const REGION_MAP: RegionMapData = {
  image: 'ui/region_map.png',
  origin: { x: 1, y: 2 },
  cellSize: 8,
  sections: {
    MAPSEC_ROUTE_101: { id: 'MAPSEC_ROUTE_101', name: 'ROUTE 101', x: 4, y: 10, width: 1, height: 1 },
    MAPSEC_ROUTE_104: { id: 'MAPSEC_ROUTE_104', name: 'ROUTE 104', x: 0, y: 6, width: 1, height: 4 },
  },
  aliases: { MAPSEC_PETALBURG_WOODS: 'MAPSEC_ROUTE_104' },
  playerIcons: { male: 'm.png', female: 'f.png' },
};

const MATCH_CALL: MatchCallData = {
  special: [
    {
      id: 'mom', kind: 'npc', name: 'MOM', desc: 'CALM & KIND', mapSec: 'MAPSEC_ROUTE_101', flag: null,
      texts: [
        { text: 'Mom1', requires: null, rematchStart: false, sets: null },
        { text: 'Mom2', requires: 'FLAG_BADGE05_GET', rematchStart: false, sets: null },
      ],
    },
    {
      id: 'roxanne', kind: 'leader', name: 'ROXANNE', desc: "ROCKIN' WHIZ", mapSec: null, flag: 'FLAG_ENABLE_ROXANNE_MATCH_CALL',
      texts: [
        { text: 'RoxPreparing', requires: null, rematchStart: true, sets: null },
        { text: 'RoxPostGame', requires: null, rematchStart: false, sets: null },
      ],
    },
  ],
  trainers: [{
    trainerId: 'TRAINER_CALVIN_1', name: 'CALVIN', trainerClass: 'YOUNGSTER', mapSec: 'MAPSEC_ROUTE_101', mapName: 'ROUTE 101',
    battleTexts: [{ topic: 'B_TOPIC_WILD', index: 0 }], generalText: { topic: 'B_TOPIC_WILD', index: 0 },
    routeSpecies: ['ZIGZAGOON'], partySpecies: ['POOCHYENA'],
  }],
  topics: { B_TOPIC_WILD: [{ text: 'Wild1', vars: ['trainer', 'route_species', null] }] },
  professor: { intro: 'Mom1', seenCaught: 'Mom1', ratings: ['Mom1'] },
  texts: {
    Mom1: 'Hola, {PLAYER}.',
    Mom2: '¡Cinco medallas!',
    RoxPreparing: 'Me estoy preparando.',
    RoxPostGame: 'Enhorabuena.',
    Wild1: 'Soy {STR_VAR_1}. Vi un {STR_VAR_2}.',
  },
};

/** Lo que una prueba enciende en la configuración del juego. */
let switched: { askAfterText?: true } = {};

const data: IDataRepositoryPort = {
  getSpecies: async (id) => SPECIES.get(id) ?? Promise.reject(new DataNotFoundError('species', id)),
  getAllSpecies: async () => SPECIES as never,
  getMove: async (id) => MOVES.get(id) ?? Promise.reject(new DataNotFoundError('move', id)),
  getAllMoves: async () => MOVES as never,
  getAbility: async (id) => Promise.reject(new DataNotFoundError('ability', id)),
  getItem: async (id) => CATALOG.items.get(id) ?? Promise.reject(new DataNotFoundError('item', id)),
  getAllItems: async () => CATALOG.items as never,
  getTrainer: async (id) => TRAINERS.get(id) ?? Promise.reject(new DataNotFoundError('trainer', id)),
  getTypeChart: async () => CATALOG.typeChart,
  getMap: async (id) => (id === ROUTE_101.id ? route101 : id === 'LittlerootTown' ? LITTLEROOT : Promise.reject(new DataNotFoundError('map', id))),
  getNewGameFlags: async () => ['FLAG_TEST'],
  getHealLocations: async () => [{ id: 'HEAL_LOCATION_LITTLEROOT_TOWN_MAYS_HOUSE_2F', mapId: 'Route101', x: 5, y: 10 }],
  getRegionMap: async () => REGION_MAP,
  getGameConfig: async () => ({
    ...TEST_BASE_CONFIG,
    flags: { pokenav: 'FLAG_SYS_POKENAV_GET', pokedex: '', gameClear: '', badges: [] },
    ...switched,
    regionalDexSize: 10,
    playerHome: { male: 'HEAL_LOCATION_TEST_HOME', female: 'HEAL_LOCATION_LITTLEROOT_TOWN_MAYS_HOUSE_2F' },
    audio: { ...EMPTY_GAME_CONFIG.audio, trainerVictory: 'mus_victory_trainer', wildBattle: 'mus_vs_wild', caught: 'mus_caught', obtainItem: 'mus_obtain_item' },
  }),
  getMatchCall: async () => MATCH_CALL,
  getEasyChat: async () => ({ maskBits: 9, groups: [], screens: {}, mysteryGiftPhrase: [] }),
  getDecorations: async () => ({ decorations: [], capacity: {} }),
  getBerries: async () => ({
    berries: [{ item: 'potion', name: 'Potion', minYield: 2, maxYield: 3, growthHours: 4, sprite: 'berry_trees/oran.png' }],
    initialTrees: [{ tree: 2, item: 'potion', stage: 5 }],
  }),
  // Scripts de prueba propios (no son del juego).
  getScripts: async () => ({
    labels: {
      Route101_EventScript_Youngster: {
        kind: 'script',
        commands: [
          { op: 'lock', args: [] },
          { op: 'faceplayer', args: [] },
          { op: 'msgbox', args: ['Test_Text_Question', 'MSGBOX_YESNO'] },
          { op: 'goto_if_eq', args: ['VAR_RESULT', 'NO', 'Test_End'] },
          { op: 'setflag', args: ['FLAG_TALKED'] },
          { op: 'applymovement', args: ['LOCALID_PLAYER', 'Test_Movement_StepBack'] },
          { op: 'waitmovement', args: [0] },
          { op: 'release', args: [] },
          { op: 'end', args: [] },
        ],
      },
      Route101_EventScript_Boy: {
        kind: 'script',
        commands: [
          { op: 'playbgm', args: ['MUS_HELP', 0] },
          { op: 'playse', args: ['SE_PIN'] },
          { op: 'setvar', args: ['VAR_0x8004', 0] },
          { op: 'special', args: ['ChangePokemonNickname'] },
          { op: 'playfanfare', args: ['MUS_OBTAIN_ITEM'] },
          { op: 'waitfanfare', args: [] },
          { op: 'fadedefaultbgm', args: [] },
          { op: 'end', args: [] },
        ],
      },
      Test_Trainer: {
        kind: 'script',
        commands: [
          { op: 'trainerbattle_single', args: ['TRAINER_TEST', 'Test_Text_Intro', 'Test_Text_Defeat', 'Test_AfterWin'] },
          { op: 'msgbox', args: ['Test_Text_Post', 'MSGBOX_AUTOCLOSE'] },
          { op: 'end', args: [] },
        ],
      },
      Test_StrongTrainer: {
        kind: 'script',
        commands: [{ op: 'trainerbattle_single', args: ['TRAINER_STRONG', 'Test_Text_Intro', 'Test_Text_Defeat'] }, { op: 'end', args: [] }],
      },
      Test_AfterWin: { kind: 'script', commands: [{ op: 'setflag', args: ['FLAG_AFTER_WIN'] }, { op: 'release', args: [] }, { op: 'end', args: [] }] },
      Test_Text_Intro: { kind: 'text', text: '¡Te reto!' },
      Test_Text_Defeat: { kind: 'text', text: 'He perdido…' },
      Test_Text_Post: { kind: 'text', text: 'Buen combate.' },
      // Una "puerta" cerrada al cargar el mapa, salvo que ya esté abierta (flag).
      Test_OnLoad: {
        kind: 'script',
        commands: [
          { op: 'goto_if_set', args: ['FLAG_DOOR_OPEN', 'Test_End'] },
          { op: 'setmetatile', args: [11, 17, 300, 'TRUE'] },
          { op: 'end', args: [] },
        ],
      },
      // La frase y, debajo, la pregunta suelta.
      Test_AskBelow: {
        kind: 'script',
        commands: [{ op: 'message', args: ['Test_Text_Post'] }, { op: 'yesnobox', args: [20, 8] }, { op: 'end', args: [] }],
      },
      Test_End: { kind: 'script', commands: [{ op: 'end', args: [] }] },
      Test_Text_Question: { kind: 'text', text: '¿Te gusta la hierba alta, {PLAYER}?' },
      Test_Movement_StepBack: { kind: 'movement', steps: ['walk_down'] },
      Test_OnFrame: { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_TEST_STATE', 1] }, { op: 'setflag', args: ['FLAG_FRAME_RAN'] }, { op: 'end', args: [] }] },
    },
    mapScripts: {
      Route101: { onTransition: null, onLoad: 'Test_OnLoad', onResume: null, onFrame: [{ variable: 'VAR_TEST_STATE', value: 0, script: 'Test_OnFrame' }], onWarpInto: [] },
    },
  }),
};

const setup = () => {
  let now = 1_000_000;
  const clock: IClockPort & { advance(ms: number): void } = {
    now: () => now,
    isoNow: () => new Date(now).toISOString(),
    advance: (ms) => {
      now += ms;
    },
  };
  const events = new InMemoryEventPublisher();
  const seen: DomainEvent[] = [];
  events.subscribeAll((e) => seen.push(e));
  const random = new SeededRandom(7);
  const app = createGameApplication(
    { renderer: noopRenderer, audio: noopAudio, data, storage: new InMemorySaveStorage(), events, random, clock },
    createDomainServices(CATALOG, random, { encountersEnabled: false }),
  );
  return { app, clock, seen };
};

const newGame = (app: ReturnType<typeof setup>['app']) =>
  app.commands.dispatch({
    type: 'game.new',
    options: {
      playerName: 'Test', gender: 'female', mapId: MapId('Route101'), position: { x: 10, y: 18 }, facing: 'up',
      starter: { speciesId: SpeciesId('zigzagoon'), level: 5 },
      items: [{ itemId: ItemId('potion'), quantity: 2 }],
    },
  });

describe('Aplicación', () => {
  it('una partida nueva aplica las flags iniciales, el inicial y los objetos', async () => {
    const { app } = setup();
    expect((await newGame(app)).ok).toBe(true);
    const player = app.queries.player();
    expect(player?.flags).toContain('FLAG_TEST');
    expect(player?.party[0]?.speciesId).toBe('zigzagoon');
    expect(player?.inventory.items).toEqual([{ itemId: 'potion', quantity: 2 }]);
  });

  it('guardar acumula el tiempo de juego y se puede listar y borrar', async () => {
    const { app, clock } = setup();
    await newGame(app);
    clock.advance(65_000);
    expect(app.queries.playTimeMs()).toBe(65_000);
    expect((await app.commands.dispatch({ type: 'game.save', slot: 'slot-1' })).ok).toBe(true);
    const saves = await app.queries.listSaves();
    expect(saves).toHaveLength(1);
    expect(saves[0]?.playTimeMs).toBe(65_000);
    clock.advance(5_000);
    expect(app.queries.playTimeMs()).toBe(70_000);
    await app.commands.dispatch({ type: 'game.delete_save', slot: 'slot-1' });
    expect(await app.queries.listSaves()).toHaveLength(0);
  });

  it('cargar recupera el estado guardado', async () => {
    const { app } = setup();
    await newGame(app);
    await app.commands.dispatch({ type: 'game.save', slot: 'a' });
    await app.commands.dispatch({ type: 'player.move', direction: 'up', running: false });
    await app.commands.dispatch({ type: 'player.move', direction: 'up', running: false });
    // Empieza mirando hacia arriba: las dos pulsaciones son dos pasos.
    expect(app.queries.player()?.location.position.y).toBe(16);
    expect((await app.commands.dispatch({ type: 'game.load', slot: 'a' })).ok).toBe(true);
    expect(app.queries.player()?.location.position).toEqual({ x: 10, y: 18 });
  });

  it('reordenar el equipo cambia quién va primero', async () => {
    const { app, seen } = setup();
    await newGame(app);
    // Segundo Pokémon para poder reordenar
    const player = app.session.requirePlayer();
    const second = { ...player.data.party[0]!, uid: 'otro' as never, speciesId: SpeciesId('wurmple') };
    app.session.player = player.with({ party: [...player.data.party, second] });
    expect((await app.commands.dispatch({ type: 'party.reorder', from: 1, to: 0 })).ok).toBe(true);
    expect(app.queries.player()?.party.map((p) => p.speciesId)).toEqual(['wurmple', 'zigzagoon']);
    expect(seen.some((e) => e.type === 'party.changed')).toBe(true);
  });

  it('con un menú abierto el jugador no se mueve', async () => {
    const { app } = setup();
    await newGame(app);
    await app.commands.dispatch({ type: 'ui.open_menu', menu: 'party' });
    await app.commands.dispatch({ type: 'player.move', direction: 'up', running: false });
    await app.commands.dispatch({ type: 'player.move', direction: 'up', running: false });
    expect(app.queries.player()?.location.position).toEqual({ x: 10, y: 18 });
    await app.commands.dispatch({ type: 'ui.close_menu', menu: 'party' });
    await app.commands.dispatch({ type: 'player.move', direction: 'up', running: false });
    expect(app.queries.player()?.location.position.y).toBe(17);
  });

  it('usar una Poción fuera de combate cura y descuenta de la mochila', async () => {
    const { app, seen } = setup();
    await newGame(app);
    const player = app.session.requirePlayer();
    const hurt = { ...player.data.party[0]!, currentHp: 3 };
    app.session.player = player.with({ party: [hurt] });
    expect((await app.commands.dispatch({ type: 'item.use', itemId: ItemId('potion'), targetUid: hurt.uid })).ok).toBe(true);
    expect(app.queries.player()?.party[0]?.currentHp).toBe(Math.min(hurt.stats.hp, 23));
    expect(app.queries.player()?.inventory.items).toEqual([{ itemId: 'potion', quantity: 1 }]);
    expect(seen.some((e) => e.type === 'inventory.changed' && e.inventory.items[0]?.quantity === 1)).toBe(true);
  });

  it('los scripts de mapa ON_FRAME se ejecutan al entrar (una vez, al cambiar su variable)', async () => {
    const { app } = setup();
    await newGame(app);
    expect(app.queries.player()?.flags).toContain('FLAG_FRAME_RAN');
    expect(app.queries.player()?.vars['VAR_TEST_STATE']).toBe(1);
  });

  it('hablar con un NPC ejecuta su script: se gira, pregunta, activa una flag y mueve al jugador', async () => {
    const { app } = setup();
    await newGame(app);
    shown.length = 0;
    const youngster = app.session.requireMap().data.events.find((e) => e.kind === 'npc' && 'scriptId' in e && e.scriptId === 'Route101_EventScript_Youngster');
    if (!youngster || youngster.kind !== 'npc') throw new Error('falta el NPC de prueba');
    // El jugador, justo debajo del NPC y mirando hacia él.
    const p = app.session.requirePlayer();
    app.session.player = p.moveTo(p.mapId, TilePosition.of(youngster.at.x, youngster.at.y + 1), 'up');
    expect((await app.commands.dispatch({ type: 'player.interact' })).ok).toBe(true);
    expect(shown).toEqual([`face:${youngster.localId}:down`, 'msg:¿Te gusta la hierba alta, Test? [sí/no]', 'move:player:1']);
    expect(app.queries.player()?.flags).toContain('FLAG_TALKED');
    expect(app.queries.player()?.location.position).toEqual({ x: youngster.at.x, y: youngster.at.y + 2 });
  });

  it('los scripts hacen sonar música, efectos y fanfarrias, y permiten poner mote', async () => {
    const { app } = setup();
    await newGame(app);
    expect(heard).toContain('music:mus_route101');
    heard.length = 0;
    shown.length = 0;
    const boy = app.session.requireMap().data.events.find((e) => e.kind === 'npc' && 'scriptId' in e && e.scriptId === 'Route101_EventScript_Boy');
    if (!boy || boy.kind !== 'npc') throw new Error('falta el NPC de prueba');
    const p = app.session.requirePlayer();
    app.session.player = p.moveTo(p.mapId, TilePosition.of(boy.at.x + 1, boy.at.y), 'left');
    expect((await app.commands.dispatch({ type: 'player.interact' })).ok).toBe(true);
    expect(heard).toEqual(['music:mus_help', 'se:se_pin', 'fanfare:mus_obtain_item', 'music:mus_route101']);
    expect(shown).toContain('name:ZIGZAGOON');
    expect(app.queries.player()?.party[0]?.nickname).toBe('Ziggy');
  });

  describe('entrenadores', () => {
    /** Lucha con el primer movimiento hasta que acabe el combate. */
    const fightToTheEnd = async (app: ReturnType<typeof setup>['app']) => {
      for (let turn = 0; turn < 60 && app.session.mode === 'battle'; turn++) {
        const battle = app.session.requireBattle();
        if (battle.phase === 'awaiting_replacement') {
          const next = battle.sides.player.party.findIndex((p) => p.currentHp > 0);
          await app.commands.dispatch({ type: 'battle.replace', partyIndex: next });
          continue;
        }
        await app.commands.dispatch({
          type: 'battle.submit_actions',
          actions: [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: 0, target: { side: 'opponent', slot: 0 } }],
        });
      }
    };
    const standBelowYoungster = (app: ReturnType<typeof setup>['app'], dy: number, facing: 'up' | 'down') => {
      const p = app.session.requirePlayer();
      app.session.player = p.moveTo(p.mapId, TilePosition.of(16, 8 + dy), facing);
    };

    it('hablar con un entrenador: presentación, combate, premio y script de victoria; después solo charla', async () => {
      route101 = routeWithTrainer('TRAINER_TEST');
      try {
        const { app } = setup();
        await newGame(app);
        heard.length = 0;
        shown.length = 0;
        const moneyBefore = app.session.requirePlayer().data.money;
        standBelowYoungster(app, 1, 'up');
        await app.commands.dispatch({ type: 'player.interact' });
        expect(shown).toContain('msg:¡Te reto!');
        expect(app.session.mode).toBe('battle');
        expect(app.session.requireBattle()).toMatchObject({ kind: 'trainer', canEscape: false });
        expect(app.session.requireBattle().sides.opponent.trainer?.defeatText).toBe('He perdido…');
        expect(heard).toContain('music:mus_vs_trainer');
        await fightToTheEnd(app);
        expect(app.session.mode).toBe('overworld');
        const player = app.session.requirePlayer();
        expect(player.hasFlag('FLAG_DEFEATED_TRAINER_TEST')).toBe(true);
        expect(player.hasFlag('FLAG_AFTER_WIN')).toBe(true);
        // 4 × nivel del último Pokémon (2) × dinero de la clase (4).
        expect(player.data.money - moneyBefore).toBe(32);
        expect(heard).toContain('music:mus_victory_trainer');

        shown.length = 0;
        await app.commands.dispatch({ type: 'player.interact' });
        expect(shown).toContain('msg:Buen combate.');
        expect(app.session.mode).toBe('overworld');
      } finally {
        route101 = ROUTE_101;
      }
    });

    it('un entrenador que te ve se acerca con una "!" y te reta', async () => {
      route101 = routeWithTrainer('TRAINER_TEST');
      try {
        const { app } = setup();
        await newGame(app);
        standBelowYoungster(app, 4, 'up');
        shown.length = 0;
        heard.length = 0;
        await app.commands.dispatch({ type: 'player.move', direction: 'up', running: false });
        // Exclamación, dos pasos hasta quedar al lado, y el jugador se gira hacia él.
        expect(shown.slice(0, 3)).toEqual(['move:1:1', 'move:1:2', 'face:player:up']);
        expect(heard[0]).toBe('music:mus_encounter_male');
        expect(app.session.mode).toBe('battle');
      } finally {
        route101 = ROUTE_101;
      }
    });

    it('al perder se pierde dinero según las medallas y el nivel y se reaparece curado en el último lugar de curación', async () => {
      route101 = routeWithTrainer('TRAINER_STRONG');
      try {
        const { app } = setup();
        await newGame(app);
        const moneyBefore = app.session.requirePlayer().data.money;
        standBelowYoungster(app, 1, 'up');
        await app.commands.dispatch({ type: 'player.interact' });
        expect(app.session.mode).toBe('battle');
        await fightToTheEnd(app);
        const player = app.session.requirePlayer();
        expect(app.session.mode).toBe('overworld');
        // Sin medallas: 8 por el nivel más alto (sWhiteOutBadgeMoney), no la mitad del dinero.
        const top = Math.max(...player.data.party.map((p) => p.level));
        expect(player.data.money).toBe(moneyBefore - 8 * top);
        expect(player.position.toJSON()).toEqual({ x: 5, y: 10 });
        expect(player.data.party.every((p) => p.currentHp === p.stats.hp)).toBe(true);
        expect(player.hasFlag('FLAG_DEFEATED_TRAINER_STRONG')).toBe(false);
      } finally {
        route101 = ROUTE_101;
      }
    });
  });

  it('los NPC con movimiento deambulan dentro de su rango sin pisar al jugador', async () => {
    route101 = new WorldMap({
      ...ROUTE_101.data,
      events: ROUTE_101.data.events.map((e) =>
        e.kind === 'npc' && e.scriptId === 'Route101_EventScript_Youngster' ? { ...e, movement: { kind: 'wander' as const, axes: 'both' as const }, range: { x: 1, y: 1 } } : e,
      ),
    });
    try {
      const { app, clock } = setup();
      await newGame(app);
      const p = app.session.requirePlayer();
      app.session.player = p.moveTo(p.mapId, TilePosition.of(16, 9), 'up');
      const seen = new Set<string>();
      for (let i = 0; i < 60; i++) {
        clock.advance(2200);
        await app.commands.dispatch({ type: 'world.tick' });
        const npc = [...app.session.objects.values()].find((o) => o.event.scriptId === 'Route101_EventScript_Youngster');
        if (!npc) throw new Error('falta el NPC');
        expect(Math.abs(npc.x - 16) <= 1 && Math.abs(npc.y - 8) <= 1).toBe(true);
        expect(npc.x === 16 && npc.y === 9).toBe(false);
        seen.add(`${npc.x},${npc.y}`);
      }
      expect(seen.size > 1).toBe(true);
    } finally {
      route101 = ROUTE_101;
    }
  });

  it('quien tiene un cercado pasea por él aunque el suelo sea macizo, sin salirse ni pisar a otro', async () => {
    // Un cercado de dos casillas macizas, con otro personaje en la de al lado.
    const pen = { left: 0, top: 0, right: 1, bottom: 0 };
    const kid = ROUTE_101.data.events.find((e) => e.kind === 'npc' && e.scriptId === 'Route101_EventScript_Youngster');
    if (kid?.kind !== 'npc') throw new Error('falta el NPC');
    /** Por dónde pasa en sesenta ratos, con o sin alguien en la segunda casilla. */
    const walk = async (taken: boolean): Promise<string[]> => {
      route101 = new WorldMap({
        ...ROUTE_101.data,
        tiles: ROUTE_101.data.tiles.map((tile, i) => (i < 2 ? { ...tile, collision: 1 } : tile)),
        events: [
          { ...kid, localId: 90, at: { x: 0, y: 0 }, movement: { kind: 'wander', axes: 'both' }, pen },
          ...(taken ? [{ ...kid, localId: 91, at: { x: 1, y: 0 } }] : []),
        ],
      });
      const { app, clock } = setup();
      await newGame(app);
      const seen = new Set<string>();
      for (let i = 0; i < 60; i++) {
        clock.advance(2200);
        await app.commands.dispatch({ type: 'world.tick' });
        const npc = app.session.objects.get(90);
        seen.add(`${npc?.x},${npc?.y}`);
      }
      return [...seen].sort();
    };
    try {
      expect(await walk(false)).toEqual(['0,0', '1,0']);
      expect(await walk(true)).toEqual(['0,0']);
    } finally {
      route101 = ROUTE_101;
    }
  });

  it('al cruzar a un mapa conectado no se puede aparecer dentro de un muro', async () => {
    const { app } = setup();
    await newGame(app);
    const p = app.session.requirePlayer();
    app.session.player = p.moveTo(p.mapId, TilePosition.of(10, 19), 'down');
    await app.commands.dispatch({ type: 'player.move', direction: 'down', running: false });
    expect(app.session.requirePlayer().mapId).toBe('Route101');
    app.session.player = app.session.requirePlayer().moveTo(p.mapId, TilePosition.of(11, 19), 'down');
    await app.commands.dispatch({ type: 'player.move', direction: 'down', running: false });
    expect(app.session.requirePlayer().mapId).toBe('LittlerootTown');
    expect(app.session.requirePlayer().position.toJSON()).toEqual({ x: 11, y: 0 });
  });

  it('setmetatile en ON_LOAD cambia la casilla al cargar el mapa (y deja de poder pisarse)', async () => {
    const { app } = setup();
    await newGame(app);
    const map = app.session.effectiveMap();
    expect(map.data.tileOverrides).toEqual([{ x: 11, y: 17, metatile: 300, impassable: true }]);
    expect(map.tileAt(TilePosition.of(11, 17)).collision).toBe(1);
    const p = app.session.requirePlayer();
    app.session.player = p.moveTo(p.mapId, TilePosition.of(11, 18), 'up');
    await app.commands.dispatch({ type: 'player.move', direction: 'up', running: false });
    expect(app.session.requirePlayer().position.toJSON()).toEqual({ x: 11, y: 18 });
  });

  it('una casilla de clima hace llover, y el combate empieza con lluvia', async () => {
    const withTrainer = routeWithTrainer('TRAINER_TEST');
    route101 = new WorldMap({ ...withTrainer.data, events: [...withTrainer.data.events, { kind: 'weather_trigger', at: { x: 16, y: 10 }, weather: 'rain' }] });
    try {
      const { app } = setup();
      await newGame(app);
      const p = app.session.requirePlayer();
      // Debajo del youngster (que mira hacia abajo, alcance 3) pero aún fuera de su vista.
      app.session.player = p.moveTo(p.mapId, TilePosition.of(15, 10), 'right');
      shown.length = 0;
      await app.commands.dispatch({ type: 'player.move', direction: 'right', running: false });
      expect(app.session.weather).toBe('rain');
      expect(shown).toContain('weather:rain');
      // Ahora sí la ve: combate con lluvia.
      expect(app.session.mode).toBe('battle');
      expect(app.session.requireBattle().weather.weather).toBe('rain');
    } finally {
      route101 = ROUTE_101;
    }
  });

  it('POKéNAV: posición en el mapa de Hoenn y MATCH CALL con textos según la historia', async () => {
    route101 = new WorldMap({ ...ROUTE_101.data, regionMapSection: 'MAPSEC_ROUTE_101', mapType: 'route' });
    try {
      const { app } = setup();
      await newGame(app);
      expect(await app.pokenav.view()).toBe(null);
      app.session.player = app.session.requirePlayer().setFlag('FLAG_SYS_POKENAV_GET').setFlag('FLAG_MATCH_CALL_CALVIN_1');
      const view = await app.pokenav.view();
      expect(view?.map.position?.section.id).toBe('MAPSEC_ROUTE_101');
      expect(view?.contacts.map((c) => c.name).join(',')).toBe('MOM,CALVIN');
      expect((await app.pokenav.call('mom')).pages.join(' ')).toBe('Hola, Test.');
      app.session.player = app.session.requirePlayer().setFlag('FLAG_BADGE05_GET').setFlag('FLAG_ENABLE_ROXANNE_MATCH_CALL');
      expect((await app.pokenav.call('mom')).pages.join(' ')).toBe('¡Cinco medallas!');
      expect((await app.pokenav.call('roxanne')).pages.join(' ')).toBe('Me estoy preparando.');
      expect((await app.pokenav.call('trainer:TRAINER_CALVIN_1')).pages.join(' ')).toBe('Soy CALVIN. Vi un ZIGZAGOON.');
    } finally {
      route101 = ROUTE_101;
    }
  });
});

// Arreglos de la FASE 23 (tanda 3–4): un script que hace warp + waitstate termina ahí (no sigue en la etiqueta de
// abajo), el jugador se vuelve visible al llegar a otro mapa y, oculto, sigue oculto al volver de un combate.
describe('scripts: warp, waitstate y la visibilidad del jugador', () => {
  const setupWith = (script: { op: string; args: unknown[] }[], extra: { labels?: Record<string, unknown>; mapScripts?: Record<string, unknown> } = {}) => {
    const scriptData = {
      ...data,
      getScripts: async () => ({
        labels: {
          Route101_EventScript_Boy: { kind: 'script', commands: script },
          Test_Movement_Hide: { kind: 'movement', steps: ['set_invisible'] },
          ...(extra.labels ?? {}),
        },
        mapScripts: extra.mapScripts ?? {},
      }),
    } as IDataRepositoryPort;
    const random = new SeededRandom(7);
    const app = createGameApplication(
      { renderer: noopRenderer, audio: noopAudio, data: scriptData, storage: new InMemorySaveStorage(), events: new InMemoryEventPublisher(), random, clock: { now: () => 0, isoNow: () => '' } },
      createDomainServices(CATALOG, random, { encountersEnabled: false }),
    );
    return app;
  };
  const talkToBoy = async (app: ReturnType<typeof setupWith>) => {
    const boy = app.session.requireMap().data.events.find((e) => e.kind === 'npc' && 'scriptId' in e && e.scriptId === 'Route101_EventScript_Boy');
    if (!boy || boy.kind !== 'npc') throw new Error('falta el NPC de prueba');
    const p = app.session.requirePlayer();
    app.session.player = p.moveTo(p.mapId, TilePosition.of(boy.at.x + 1, boy.at.y), 'left');
    await app.commands.dispatch({ type: 'player.interact' });
  };

  it('tras warp y waitstate el script no sigue (WarpToLobbyWon de las Carpas no cae en PauseChallenge)', async () => {
    const app = setupWith([
      { op: 'warp', args: ['Route101', 10, 18] },
      { op: 'waitstate', args: [] },
      { op: 'setflag', args: ['FLAG_FELL_THROUGH'] },
      { op: 'end', args: [] },
    ]);
    await newGame(app);
    await talkToBoy(app);
    expect(app.session.requirePlayer().hasFlag('FLAG_FELL_THROUGH')).toBe(false);
    expect(app.session.requirePlayer().position.toJSON()).toEqual({ x: 10, y: 18 });
  });

  it('el jugador oculto antes del warp aparece en el mapa nuevo', async () => {
    const app = setupWith([
      { op: 'applymovement', args: ['LOCALID_PLAYER', 'Test_Movement_Hide'] },
      { op: 'waitmovement', args: [0] },
      { op: 'warp', args: ['Route101', 10, 18] },
      { op: 'waitstate', args: [] },
      { op: 'end', args: [] },
    ]);
    await newGame(app);
    shown.length = 0;
    await talkToBoy(app);
    expect(shown.filter((x) => x.startsWith('visible:player'))).toEqual(['visible:player:false', 'visible:player:true']);
    expect(app.session.playerInvisible).toBe(false);
  });

  it('el ON_WARP del mapa nuevo ve las VAR_0x800x del script que hizo el warp y mueve objetos (sala previa de la Fábrica)', async () => {
    const app = setupWith([
      { op: 'setvar', args: ['VAR_0x8006', 1] },
      { op: 'warp', args: ['Route101', 10, 18] },
      { op: 'waitstate', args: [] },
      { op: 'end', args: [] },
    ], {
      labels: {
        Test_OnWarp: { kind: 'script', commands: [
          { op: 'setvar', args: ['VAR_TEMP_1', 1] },
          { op: 'goto_if_ne', args: ['VAR_0x8006', 1, 'Test_End'] },
          { op: 'setobjectxy', args: [1, 3, 4] },
          { op: 'end', args: [] },
        ] },
        Test_End: { kind: 'script', commands: [{ op: 'end', args: [] }] },
      },
      mapScripts: { Route101: { onTransition: null, onLoad: null, onResume: null, onFrame: [], onWarpInto: [{ variable: 'VAR_TEMP_1', value: 0, script: 'Test_OnWarp' }] } },
    });
    await newGame(app);
    await talkToBoy(app);
    const obj = app.session.objects.get(1);
    expect(obj && [obj.x, obj.y]).toEqual([3, 4]);
  });

  it('tras un script (de un objeto o una coordenada) que lleva a otro mapa, corre el ON_FRAME del nuevo (salas del Pike)', async () => {
    const app = setupWith([
      { op: 'warpsilent', args: ['Route101', 10, 18] },
      { op: 'waitstate', args: [] },
      { op: 'end', args: [] },
    ], {
      labels: { Test_OnFrame: { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_TEMP_0', 1] }, { op: 'setflag', args: ['FLAG_ENTERED_ROOM'] }, { op: 'end', args: [] }] } },
      mapScripts: { Route101: { onTransition: null, onLoad: null, onResume: null, onFrame: [{ variable: 'VAR_TEMP_0', value: 0, script: 'Test_OnFrame' }], onWarpInto: [] } },
    });
    await newGame(app);
    const p = app.session.requirePlayer();
    app.session.player = p.with({ flags: p.data.flags.filter((f) => f !== 'FLAG_ENTERED_ROOM') });
    app.session.scriptTemps = { ...app.session.scriptTemps, VAR_TEMP_0: 1 };
    await talkToBoy(app);
    expect(app.session.requirePlayer().hasFlag('FLAG_ENTERED_ROOM')).toBe(true);
  });

  it('LoadPlayerParty devuelve el equipo de antes del reto del Frente', async () => {
    const app = setupWith([
      { op: 'special', args: ['LoadPlayerParty'] },
      { op: 'end', args: [] },
    ]);
    await newGame(app);
    const p = app.session.requirePlayer();
    const full = p.data.party;
    app.session.player = p.with({ party: full.slice(0, 1), frontier: { ...(p.data.frontier ?? EMPTY_FRONTIER), savedParty: [...full, ...full] } });
    await talkToBoy(app);
    expect(app.session.requirePlayer().data.party.length).toBe(full.length * 2);
  });

  it('el jugador oculto sigue oculto al volver de un combate', async () => {
    const app = setupWith([
      { op: 'applymovement', args: ['LOCALID_PLAYER', 'Test_Movement_Hide'] },
      { op: 'waitmovement', args: [0] },
      { op: 'end', args: [] },
    ]);
    await newGame(app);
    await talkToBoy(app);
    expect(app.session.playerInvisible).toBe(true);
  });
});

describe('una pregunta de sí o no sin texto propio', () => {
  /** Lo que ve el presentador al jugar la frase y su pregunta. */
  const asked = async (): Promise<string[]> => {
    const { app } = setup();
    await newGame(app);
    shown.length = 0;
    await app.scripts.run('Test_AskBelow', null);
    return [...shown];
  };

  it('con askAfterText se hace debajo de la frase que ya está escrita', async () => {
    switched = { askAfterText: true };
    try {
      expect(await asked()).toEqual(['msg:Buen combate.', 'pregunta debajo', 'msg: [sí/no]']);
    } finally {
      switched = {};
    }
  });

  it('sin la opción no se avisa de nada', async () => {
    expect(await asked()).toEqual(['msg:Buen combate.', 'msg: [sí/no]']);
  });
});
