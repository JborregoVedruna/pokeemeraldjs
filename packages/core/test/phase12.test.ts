import { TEST_BASE_CONFIG } from './emeraldConfig';
import { describe, expect, it } from 'vitest';
import {
  DataNotFoundError,
  EC_EMPTY_WORD,
  EMPTY_GAME_CONFIG,
  InMemoryEventPublisher,
  InMemorySaveStorage,
  ItemId,
  MapId,
  SeededRandom,
  SpeciesId,
  Collision,
  EasyChatFlow,
  WorldMap,
  canFish,
  planFishing,
  GameSession,
  TvService,
  adjustFriendship,
  availableGroups,
  createDomainServices,
  createGameApplication,
  evolutionTarget,
  initTrendyPhrases,
  trendyPhraseVariant,
  isTrendyPhraseBoring,
  markCaught,
  markSeen,
  phraseText,
  pokedexRatingIndex,
  pokedexSummary,
  pokerusAfterBattle,
  pokerusRules,
  pokerusDaysPassed,
  timeOfDay,
  trainerStars,
  trySetTrendyPhrase,
  type TrendyPhrase,
  type EasyChatData,
  type EvolutionContext,
  type GameConfig,
  type IAudioPort,
  type IDataRepositoryPort,
  type IRendererPort,
  type Item,
  type PokemonData,
  type RandomSource,
  type ScriptRun,
  type FishingRules,
  type MapTile,
  type Species,
} from '../src';
import { CATALOG, MOVES, ROUTE_101, SPECIES, makePlayer, makePokemon } from './helpers';

// ---------------------------------------------------------------- datos de prueba (propios)

const species = (id: string, patch: Partial<Species> = {}): Species => ({ ...SPECIES.get(id)!, ...patch });
const CATALOG_SPECIES: Species[] = [
  species('zigzagoon', { regionalDex: 1 }),
  species('wurmple', { regionalDex: 2 }),
  species('poochyena', { regionalDex: 3, mythical: true }),
  species('bulbasaur'),
];

const ctx: EvolutionContext = {
  timeOfDay: 'day', region: 'REGION_TEST', mapSection: 'MAPSEC_A', mapId: 'MapA', party: [],
  bagCount: () => 0, moveType: () => undefined, holdEffect: (id) => (id === 'stop_stone' ? 'prevent_evolve' : undefined),
};

const EASY_CHAT: EasyChatData = {
  maskBits: 9,
  groups: [
    { id: 0, key: 'pokemon', name: 'POKéMON', words: [{ word: 0, text: 'ZIGZAGOON', speciesId: 'zigzagoon' }, { word: 1, text: 'WURMPLE', speciesId: 'wurmple' }] },
    { id: 1, key: 'trainer', name: 'TRAINER', words: [{ word: 512, text: 'HELLO' }, { word: 513, text: 'BYE' }] },
    { id: 2, key: 'trendy', name: 'TRENDY', words: [{ word: 1024, text: 'COOL' }, { word: 1025, text: 'HOT' }] },
    { id: 3, key: 'late', name: 'LATE', words: [{ word: 1536, text: 'END' }] },
  ],
  screens: { '0': { words: 4, columns: 2, title: 'PROFILE' }, '9': { words: 2, columns: 2, title: 'TRENDY' }, '20': { words: 4, columns: 2, title: 'Q' } },
  mysteryGiftPhrase: [512, 513, 512, 513],
};

// ---------------------------------------------------------------- Pokédex y ficha

describe('Pokédex', () => {
  it('cuenta vistos y capturados de la regional y la nacional; los singulares no puntúan', () => {
    let player = makePlayer({ x: 0, y: 0 }, 'down');
    player = markSeen(player, ['zigzagoon', 'wurmple', 'bulbasaur']);
    player = markCaught(markCaught(player, 'zigzagoon'), 'poochyena');
    const dex = pokedexSummary(player, CATALOG_SPECIES, 2);
    expect(dex.regional).toEqual({ seen: 3, caught: 2 });
    expect(dex.national).toEqual({ seen: 4, caught: 2 });
    // Ni en la nacional cuentan los singulares.
    expect([dex.ratingCaught, dex.nationalRatingCaught]).toEqual([1, 1]);
    expect(dex.regionalComplete).toBe(false);
    expect(pokedexSummary(markCaught(player, 'wurmple'), CATALOG_SPECIES, 2).regionalComplete).toBe(true);
    // Una forma alternativa (p. ej. Zigzagoon de Galar) cuenta como su especie base.
    const withForm = [...CATALOG_SPECIES, species('zigzagoon', { id: SpeciesId('zigzagoon_galar'), baseSpecies: SpeciesId('zigzagoon'), formKind: 'galar' })];
    const galar = pokedexSummary(markCaught(makePlayer({ x: 0, y: 0 }, 'down'), 'zigzagoon_galar'), withForm, 2);
    expect(galar.national).toEqual({ seen: 1, caught: 1 });
    expect(galar.regional).toEqual({ seen: 1, caught: 1 });
    expect(pokedexRatingIndex(0, 200, 21)).toBe(0);
    expect(pokedexRatingIndex(105, 200, 21)).toBe(10);
    expect(pokedexRatingIndex(200, 200, 21)).toBe(20);
  });

  it('las estrellas de la ficha: logros por flag y la Pokédex regional completa', () => {
    const config: GameConfig = { ...TEST_BASE_CONFIG, trainerCard: { starFlags: ['FLAG_HOF'] }, frontier: { symbolFlags: [['FLAG_TOWER_SILVER', 'FLAG_TOWER_GOLD']] } as unknown as NonNullable<GameConfig['frontier']> };
    const player = makePlayer({ x: 0, y: 0 }, 'down', [], { flags: ['FLAG_HOF'] });
    const done = pokedexSummary(markCaught(markCaught(player, 'zigzagoon'), 'wurmple'), CATALOG_SPECIES, 2);
    expect(trainerStars(player, config, done)).toBe(2);
    // Los cinco cuadros del museo y todos los símbolos del Frente.
    const symbols = config.frontier?.symbolFlags?.flat() ?? [];
    const winner = { species: 'zigzagoon', personality: 0, isShiny: false, monName: 'Z', trainerName: 'T', rank: 3, category: 0 };
    const painted = player.with({ contestWinners: Array.from({ length: 13 }, () => winner) });
    expect(trainerStars(painted, config, done)).toBe(3);
    expect(trainerStars(painted.with({ flags: ['FLAG_HOF', ...symbols] }), config, done)).toBe(4);
    expect(trainerStars(painted.with({ flags: ['FLAG_HOF', ...symbols.slice(1)] }), config, done)).toBe(3);
  });
});

// ---------------------------------------------------------------- evolución, amistad, Pokérus

describe('Evolución y amistad', () => {
  it('por nivel, con condiciones de personalidad, amistad, objeto equipado y piedra', () => {
    const wurmple = species('wurmple', {
      evolutions: [
        { into: SpeciesId('silcoon'), method: { kind: 'level', level: 7 }, conditions: [{ kind: 'personality', part: 'upper_mod10', op: 'gt', value: 4 }] },
        { into: SpeciesId('cascoon'), method: { kind: 'level', level: 7 }, conditions: [{ kind: 'personality', part: 'upper_mod10', op: 'lt', value: 5 }] },
      ],
    });
    const mon = (personality: number, level = 7): PokemonData => ({ ...makePokemon('wurmple', level), personality });
    expect(evolutionTarget(mon(9 << 16), wurmple, { kind: 'level_up' }, ctx)).toBe('silcoon');
    expect(evolutionTarget(mon(1 << 16), wurmple, { kind: 'level_up' }, ctx)).toBe('cascoon');
    expect(evolutionTarget(mon(9 << 16, 6), wurmple, { kind: 'level_up' }, ctx)).toBeNull();
    // La Piedra Eterna lo impide (salvo piedras).
    expect(evolutionTarget({ ...mon(9 << 16), heldItemId: 'stop_stone' }, wurmple, { kind: 'level_up' }, ctx)).toBeNull();

    const friendly = species('zigzagoon', { evolutions: [{ into: SpeciesId('linoone'), method: { kind: 'level', level: 0 }, conditions: [{ kind: 'min_friendship', value: 220 }, { kind: 'time', time: 'night' }] }] });
    const zig = makePokemon('zigzagoon', 10);
    expect(evolutionTarget({ ...zig, friendship: 230 }, friendly, { kind: 'level_up' }, ctx)).toBeNull();
    expect(evolutionTarget({ ...zig, friendship: 230 }, friendly, { kind: 'level_up' }, { ...ctx, timeOfDay: 'night' })).toBe('linoone');

    const pika = SPECIES.get('pikachu')!;
    expect(evolutionTarget(makePokemon('pikachu', 5), pika, { kind: 'item', itemId: 'thunder_stone' }, ctx)).toBe('raichu');
    expect(evolutionTarget(makePokemon('pikachu', 5), pika, { kind: 'item', itemId: 'fire_stone' }, ctx)).toBeNull();
  });

  it('la amistad sube al subir de nivel (menos cuanto más alta) y baja al debilitarse', () => {
    const mon = { ...makePokemon('zigzagoon', 5), friendship: 70 };
    expect(adjustFriendship(mon, 'grow_level').friendship).toBe(75);
    expect(adjustFriendship({ ...mon, friendship: 150 }, 'grow_level').friendship).toBe(153);
    expect(adjustFriendship({ ...mon, friendship: 250 }, 'grow_level').friendship).toBe(252);
    expect(adjustFriendship(mon, 'faint_small').friendship).toBe(69);
    // Donde se conoció: +1 extra.
    expect(adjustFriendship({ ...mon, met: { level: 5, mapSection: 'MAPSEC_A' } }, 'walking', { mapSection: 'MAPSEC_A' }).friendship).toBe(72);
  });

  it('la parte del día según las horas del juego', () => {
    const times = { morning: [4, 10], day: [10, 20], evening: [0, 0], night: [20, 4] } as const;
    expect(timeOfDay(5, times)).toBe('morning');
    expect(timeOfDay(12, times)).toBe('day');
    expect(timeOfDay(23, times)).toBe('night');
    expect(timeOfDay(2, times)).toBe('night');
  });

  it('Pokérus: contagio tras el combate, se extiende a los vecinos y se cura con los días', () => {
    const always: RandomSource = { nextInt: () => 0, range: (min) => min, chance: () => true, nextUint32: () => 0 };
    const rules = pokerusRules({});
    const party = [makePokemon('zigzagoon', 5), makePokemon('wurmple', 5), makePokemon('poochyena', 5)];
    const infected = pokerusAfterBattle(party, rules, always);
    expect(infected.map((m) => m.pokerus?.daysLeft ?? 0)).toEqual([2, 2, 0]);
    const later = pokerusDaysPassed(infected, 5);
    expect(later[0]?.pokerus).toEqual({ strain: 1, daysLeft: 0 });
    expect(pokerusAfterBattle(party, { ...rules, enabled: false }, always)).toEqual(party);
  });
});

// ---------------------------------------------------------------- sistema de frases y Dewford

describe('Sistema de frases', () => {
  it('solo se ven los Pokémon vistos, los grupos con su flag y las palabras de moda desbloqueadas', () => {
    const rules = { groupFlags: { late: 'FLAG_LATE' }, seenGroups: ['pokemon'], nationalGroup: 'national', trendyGroup: 'trendy' };
    const player = markSeen(makePlayer({ x: 0, y: 0 }, 'down', [], { easyChat: { trendyUnlocked: [1025] } }), ['wurmple']);
    const groups = availableGroups(EASY_CHAT, rules, player, '');
    expect(groups.map((g) => g.key)).toEqual(['pokemon', 'trainer', 'trendy']);
    expect(groups[0]?.words.map((w) => w.text)).toEqual(['WURMPLE']);
    expect(groups[2]?.words.map((w) => w.text)).toEqual(['HOT']);
    expect(phraseText(EASY_CHAT, [512, EC_EMPTY_WORD, 1024])).toBe('HELLO COOL');
  });

  it('frase de moda: la primera se acepta; luego, según lo de moda que esté', () => {
    const random = new SeededRandom(5);
    const trends = initTrendyPhrases(random, { first: [512, 513], second: [[1024], [1025]] });
    expect(trends).toHaveLength(5);
    expect(trends[0]!.trendiness >= trends[1]!.trendiness).toBe(true);
    const first = trySetTrendyPhrase(trends, [1536, 0], true, random);
    expect(first.accepted).toBe(true);
    expect(first.trends[0]?.words).toEqual([1536, 0]);
    // La misma frase otra vez no cambia nada.
    expect(trySetTrendyPhrase(first.trends, [1536, 0], false, random).accepted).toBe(false);
    const boring: TrendyPhrase[] = [
      { words: [1, 2], trendiness: 40, maxTrendiness: 40, gainingTrendiness: false, rand: 0 },
      { words: [3, 4], trendiness: 39, maxTrendiness: 50, gainingTrendiness: true, rand: 0 },
    ];
    expect(isTrendyPhraseBoring(boring)).toBe(true);
    expect(trendyPhraseVariant(boring)).toBe(3);
  });
});

// ---------------------------------------------------------------- aplicación

const quietAudio: IAudioPort = { playMusic: () => {}, stopMusic: () => {}, playSfx: () => {}, playSound: () => {}, playFanfare: async () => {}, playCry: async () => {}, setVolume: () => {} };

describe('Fase 12: sistema de frases y televisión', () => {
  let answer: readonly number[] | null = null;
  const presenter = new Proxy({} as IRendererPort, {
    get: (_t, prop) => {
      if (prop === 'composeEasyChat') return async () => answer;
      return async () => true;
    },
  });
  const config: GameConfig = {
    ...TEST_BASE_CONFIG,
    easyChat: {
      ...EMPTY_GAME_CONFIG.easyChat,
      seenGroups: ['pokemon'], trendyGroup: 'trendy', profileFlag: 'FLAG_CHAT', types: { profile: 0, trendyPhrase: 9, questionnaire: 20 },
      trendyPhrase: { specials: { BufferTrendyPhraseString: 'buffer_phrase' }, firstChangeFlag: 'FLAG_TREND_CHANGED', mixRecordFlag: '', firstGroup: 'trainer', secondGroups: ['trendy'], randomWordGroups: ['trainer'] },
    },
    tv: { ...EMPTY_GAME_CONFIG.tv, playersHouse: { male: 'Route101', female: 'Route101' }, movieFlag: 'FLAG_MOVIE' },
  };
  const repo = { getEasyChat: async () => EASY_CHAT, getGameConfig: async () => config } as unknown as IDataRepositoryPort;
  const session = (flags: readonly string[] = []) => {
    const s = new GameSession();
    s.player = makePlayer({ x: 1, y: 1 }, 'down', [], { flags });
    s.currentMap = ROUTE_101;
    return s;
  };

  it('perfil: se guarda la frase y se activa su flag; cancelar devuelve 0', async () => {
    const s = session();
    const flow = new EasyChatFlow(s, repo, presenter, new SeededRandom(1));
    answer = null;
    expect((await flow.run('easy_chat.screen', 0)).temps).toEqual({ VAR_RESULT: 0 });
    answer = [512, 513, EC_EMPTY_WORD, EC_EMPTY_WORD];
    expect((await flow.run('easy_chat.screen', 0)).temps).toEqual({ VAR_RESULT: 1 });
    expect(s.requirePlayer().data.easyChat?.profile).toEqual(answer);
    expect(s.requirePlayer().hasFlag('FLAG_CHAT')).toBe(true);
    // Un tipo que el motor no sabe guardar no abre la pantalla.
    expect((await flow.run('easy_chat.screen', 5)).temps).toEqual({ VAR_RESULT: 0 });
  });

  it('cuestionario: la frase del Regalo Misterioso devuelve 2 en VAR_0x8004', async () => {
    const s = session();
    const flow = new EasyChatFlow(s, repo, presenter, new SeededRandom(1));
    answer = [...EASY_CHAT.mysteryGiftPhrase];
    expect((await flow.run('easy_chat.screen', 20)).temps).toEqual({ VAR_RESULT: 1, VAR_0x8004: 2 });
    answer = [512, 512, 512, 512];
    expect((await flow.run('easy_chat.screen', 20)).temps['VAR_0x8004']).toBe(0);
    expect(s.requirePlayer().data.easyChat?.questionnaire).toEqual([512, 512, 512, 512]);
  });

  it('frase de moda: la primera se acepta y pasa a ser la actual', async () => {
    const s = session();
    const flow = new EasyChatFlow(s, repo, presenter, new SeededRandom(1));
    answer = [1536, 512];
    const out = await flow.run('easy_chat.screen', 9);
    expect(out.temps).toEqual({ VAR_RESULT: 1, VAR_0x8004: 1 });
    expect(out.strVars[1]).toBe('END HELLO');
    expect(s.requirePlayer().data.trendyPhrases?.[0]?.words).toEqual([1536, 512]);
    expect(s.requirePlayer().hasFlag('FLAG_TREND_CHANGED')).toBe(true);
    const buffered = await flow.trendy('buffer_phrase', { temps: { VAR_0x8004: 0 } } as unknown as ScriptRun);
    expect(buffered.strVars[0]).toBe('END HELLO');
  });

  it('televisión: noticias de casa según la flag de la película y sin programas → 255', async () => {
    const tv = new TvService(session(), repo, presenter, new SeededRandom(1));
    expect((await tv.run('tv.player_house_news', {}, 'VAR_RESULT')).temps).toEqual({ VAR_RESULT: 1 });
    const withMovie = new TvService(session(['FLAG_MOVIE']), repo, presenter, new SeededRandom(1));
    expect((await withMovie.run('tv.player_house_news', {}, 'VAR_RESULT')).temps).toEqual({ VAR_RESULT: 2 });
    expect((await tv.run('tv.random_show', {}, 'VAR_0x8004')).temps).toEqual({ VAR_0x8004: 255 });
    // En casa del jugador siempre es mamá.
    expect((await tv.run('tv.parent_string', {}, null)).strVars).toEqual({ 0: 'MOM' });
  });
});

describe('Fase 12: objetos que suben de nivel y evolucionan', () => {
  const renderer = new Proxy({} as IRendererPort, {
    get: (_t, prop) => {
      if (prop === 'choose' || prop === 'chooseFromList') return async () => 0;
      return async () => true;
    },
  });
  const RARE_CANDY: Item = { id: ItemId('rare_candy'), name: 'Rare Candy', pocket: 'items', price: 0, usage: 'field', effect: { kind: 'level_up' }, description: '', icon: '' };
  const PROTEIN: Item = { id: ItemId('protein'), name: 'Protein', pocket: 'items', price: 0, usage: 'field', effect: { kind: 'ev_boost', stat: 'attack', amount: 10, limit: 100 }, description: '', icon: '' };
  const items = new Map<string, Item>([...CATALOG.items, ['rare_candy', RARE_CANDY], ['protein', PROTEIN]]);
  const IVYSAUR: Species = { ...SPECIES.get('bulbasaur')!, id: SpeciesId('ivysaur'), name: 'Ivysaur', evolutions: [] };
  const allSpecies = new Map<string, Species>([...SPECIES, ['ivysaur', IVYSAUR]]);
  const data: IDataRepositoryPort = {
    getSpecies: async (id) => allSpecies.get(id) ?? Promise.reject(new DataNotFoundError('species', id)),
    getAllSpecies: async () => allSpecies as never,
    getMove: async (id) => MOVES.get(id) ?? Promise.reject(new DataNotFoundError('move', id)),
    getAllMoves: async () => MOVES as never,
    getAbility: async (id) => Promise.reject(new DataNotFoundError('ability', id)),
    getItem: async (id) => items.get(id) ?? Promise.reject(new DataNotFoundError('item', id)),
    getAllItems: async () => items as never,
    getTrainer: async (id) => Promise.reject(new DataNotFoundError('trainer', id)),
    getTypeChart: async () => CATALOG.typeChart,
    getMap: async (id) => (id === ROUTE_101.id ? ROUTE_101 : Promise.reject(new DataNotFoundError('map', id))),
    getNewGameFlags: async () => [],
    getHealLocations: async () => [],
    getRegionMap: async () => Promise.reject(new DataNotFoundError('region_map', '')),
    getGameConfig: async () => TEST_BASE_CONFIG,
    getMatchCall: async () => Promise.reject(new DataNotFoundError('match_call', '')),
    getEasyChat: async () => EASY_CHAT,
    getDecorations: async () => ({ decorations: [], capacity: {} }),
    getBerries: async () => ({ berries: [], initialTrees: [] }),
    getScripts: async () => ({ labels: {}, mapScripts: {} }),
  };
  const start = async (starter: string, level: number) => {
    const random = new SeededRandom(9);
    const app = createGameApplication(
      { renderer, audio: quietAudio, data, storage: new InMemorySaveStorage(), events: new InMemoryEventPublisher(), random, clock: { now: () => 0, isoNow: () => '' } },
      createDomainServices(CATALOG, random, { encountersEnabled: false }),
    );
    await app.commands.dispatch({
      type: 'game.new',
      options: { playerName: 'Test', gender: 'male', mapId: MapId('Route101'), position: { x: 10, y: 10 }, facing: 'up', starter: { speciesId: SpeciesId(starter), level }, items: [{ itemId: ItemId('rare_candy'), quantity: 1 }, { itemId: ItemId('protein'), quantity: 1 }] },
    });
    return app;
  };

  it('el Caramelo Raro sube un nivel y, al llegar, evoluciona y lo registra en la Pokédex', async () => {
    const app = await start('bulbasaur', 15);
    const uid = app.session.requirePlayer().data.party[0]!.uid;
    expect((await app.commands.dispatch({ type: 'item.use', itemId: ItemId('rare_candy'), targetUid: uid })).ok).toBe(true);
    const mon = app.session.requirePlayer().data.party[0]!;
    expect(mon.level).toBe(16);
    expect(mon.speciesId).toBe('ivysaur');
    expect(app.session.requirePlayer().data.pokedex.caught).toContain('ivysaur');
    expect(app.session.requirePlayer().inventory.quantityOf(ItemId('rare_candy'))).toBe(0);
  });

  it('las vitaminas suben los EV y la amistad', async () => {
    const app = await start('zigzagoon', 20);
    const before = app.session.requirePlayer().data.party[0]!;
    expect((await app.commands.dispatch({ type: 'item.use', itemId: ItemId('protein'), targetUid: before.uid })).ok).toBe(true);
    const after = app.session.requirePlayer().data.party[0]!;
    expect(after.evs.attack).toBe(before.evs.attack + 10);
    expect(after.friendship).toBeGreaterThan(before.friendship);
  });
});

// ---------------------------------------------------------------- pesca

describe('Pesca', () => {
  const RULES: FishingRules = { ...EMPTY_GAME_CONFIG.fishing, biteOdds: { old: 25, good: 50, super: 75 }, stickyAbilities: ['sticky'], stickyMode: 'double' };
  const fixed = (value: number, roll = value): RandomSource => ({ nextInt: (n) => Math.min(n - 1, value), range: (min, max) => Math.min(max, Math.max(min, roll)), chance: () => true, nextUint32: () => 0 });
  const pond = (): WorldMap => {
    const tiles: MapTile[] = [];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) tiles.push({ collision: Collision.Passable, elevation: y < 2 ? 3 : 1, behavior: y < 2 ? 'normal' : x === 3 ? 'waterfall' : 'deep_water' });
    return new WorldMap({
      ...ROUTE_101.data, id: MapId('Pond'), name: 'Pond', width: 4, height: 4, tiles, warps: [], connections: [], events: [], music: null,
      encounters: [{ method: 'fishing_old', rate: 30, slots: [{ speciesId: SpeciesId('magikarp'), minLevel: 5, maxLevel: 5, weight: 100 }] }],
    });
  };

  it('solo se pesca mirando al agua (no a una cascada ni buceando)', () => {
    const map = pond();
    expect(canFish(makePlayer({ x: 1, y: 1 }, 'down'), map)).toBe(true);
    expect(canFish(makePlayer({ x: 1, y: 1 }, 'up'), map)).toBe(false);
    expect(canFish(makePlayer({ x: 3, y: 1 }, 'down'), map)).toBe(false);
    expect(canFish(makePlayer({ x: 1, y: 2 }, 'down', [], { movementMode: 'underwater' }), map)).toBe(false);
  });

  it('pica según la caña; sin Pokémon en el agua, nunca; la primera ronda tiene de 4 a 10 puntos', () => {
    // range devuelve 30: con la Caña Vieja (25 %) no pica; con la Buena (50 %) sí.
    expect(planFishing('old', RULES, fixed(30), { hasMons: true, stickyLead: false }).bite).toBe(false);
    expect(planFishing('old', RULES, fixed(30), { hasMons: true, stickyLead: true }).bite).toBe(true);
    expect(planFishing('good', RULES, fixed(30), { hasMons: true, stickyLead: false }).bite).toBe(true);
    expect(planFishing('super', RULES, fixed(0), { hasMons: false, stickyLead: false })).toEqual({ rod: 'super', dots: [4], bite: false, reelFrames: 30 });
    // Con la Supercaña y el azar al máximo hay que jugar 6 rondas como mínimo.
    const long = planFishing('super', RULES, fixed(99, 1), { hasMons: true, stickyLead: false });
    expect(long.dots.length).toBe(6);
    expect(long.dots[0]).toBe(10);
    expect(planFishing('old', RULES, fixed(0), { hasMons: true, stickyLead: false }).dots).toEqual([4]);
  });

  it('con la caña: si se engancha empieza un combate con un Pokémon de su grupo; si no, solo el mensaje', async () => {
    const ROD: Item = { id: ItemId('old_rod'), name: 'Old Rod', pocket: 'key_items', price: 0, usage: 'field', effect: { kind: 'fishing', rod: 'old' }, description: '', icon: '', reusable: true };
    const shown: string[] = [];
    let result: 'hooked' | 'got_away' = 'hooked';
    const renderer = new Proxy({} as IRendererPort, {
      get: (_t, prop) => {
        if (prop === 'showMessage') return async (pages: readonly string[]) => { shown.push(...pages); return true; };
        if (prop === 'playFishing') return async () => result;
        return async () => true;
      },
    });
    const map = pond();
    const data = {
      getSpecies: async (id: string) => SPECIES.get(id) ?? Promise.reject(new DataNotFoundError('species', id)),
      getAllSpecies: async () => SPECIES,
      getAllMoves: async () => MOVES,
      getAllItems: async () => new Map([...CATALOG.items, ['old_rod', ROD]]),
      getMove: async (id: string) => MOVES.get(id) ?? Promise.reject(new DataNotFoundError('move', id)),
      getAbility: async (id: string) => Promise.reject(new DataNotFoundError('ability', id)),
      getItem: async (id: string) => (id === 'old_rod' ? ROD : CATALOG.items.get(id) ?? Promise.reject(new DataNotFoundError('item', id))),
      getTypeChart: async () => CATALOG.typeChart,
      getMap: async () => map,
      getNewGameFlags: async () => [],
      getHealLocations: async () => [],
      getGameConfig: async () => TEST_BASE_CONFIG,
      getEasyChat: async () => EASY_CHAT,
      getDecorations: async () => ({ decorations: [], capacity: {} }),
      getBerries: async () => ({ berries: [], initialTrees: [] }),
      getScripts: async () => ({ labels: {}, mapScripts: {} }),
      getMatchCall: async () => Promise.reject(new DataNotFoundError('match_call', '')),
      getRegionMap: async () => Promise.reject(new DataNotFoundError('region_map', '')),
      getTrainer: async (id: string) => Promise.reject(new DataNotFoundError('trainer', id)),
    } as unknown as IDataRepositoryPort;
    const random = new SeededRandom(4);
    const app = createGameApplication(
      { renderer, audio: quietAudio, data, storage: new InMemorySaveStorage(), events: new InMemoryEventPublisher(), random, clock: { now: () => 0, isoNow: () => '' } },
      createDomainServices(CATALOG, random, { encountersEnabled: false }),
    );
    expect((await app.commands.dispatch({
      type: 'game.new',
      options: { playerName: 'Test', gender: 'male', mapId: MapId('Pond'), position: { x: 1, y: 1 }, facing: 'down', starter: { speciesId: SpeciesId('zigzagoon'), level: 10 }, items: [{ itemId: ItemId('old_rod'), quantity: 1 }] },
    })).ok).toBe(true);
    result = 'got_away';
    const first = await app.commands.dispatch({ type: 'item.use', itemId: ItemId('old_rod'), targetUid: null });
    expect(first.ok).toBe(true);
    expect(shown).toEqual([EMPTY_GAME_CONFIG.fishing.texts.gotAway]);
    expect(app.session.mode).toBe('overworld');
    result = 'hooked';
    expect((await app.commands.dispatch({ type: 'item.use', itemId: ItemId('old_rod'), targetUid: null })).ok).toBe(true);
    expect(app.session.mode).toBe('battle');
    expect(app.session.battle?.sides.opponent.party[0]?.speciesId).toBe('magikarp');
    // Mirando a tierra no se puede.
    const app2Player = app.session.requirePlayer();
    expect(canFish(app2Player.with({ location: { ...app2Player.data.location, facing: 'up' } }), map)).toBe(false);
  });
});

describe('Cuerda Huida', () => {
  it('saca de una cueva a la última entrada y se gasta; fuera no se puede usar', async () => {
    const ROPE: Item = { id: ItemId('escape_rope'), name: 'ESCAPE ROPE', pocket: 'items', price: 0, usage: 'field', effect: { kind: 'escape' }, description: '', icon: '' };
    const CAVE = new WorldMap({ ...ROUTE_101.data, id: MapId('Cave'), name: 'Cave', mapType: 'underground', allowEscaping: true, music: null, warps: [], connections: [], events: [] });
    const OUTSIDE = new WorldMap({ ...ROUTE_101.data, music: null, events: [] });
    const maps = new Map<string, WorldMap>([['Cave', CAVE], ['Route101', OUTSIDE]]);
    const renderer = new Proxy({} as IRendererPort, { get: () => async () => true });
    const data = {
      getSpecies: async (id: string) => SPECIES.get(id) ?? Promise.reject(new DataNotFoundError('species', id)),
      getAllSpecies: async () => SPECIES,
      getAllMoves: async () => MOVES,
      getAllItems: async () => new Map([...CATALOG.items, ['escape_rope', ROPE]]),
      getMove: async (id: string) => MOVES.get(id) ?? Promise.reject(new DataNotFoundError('move', id)),
      getAbility: async (id: string) => Promise.reject(new DataNotFoundError('ability', id)),
      getItem: async (id: string) => (id === 'escape_rope' ? ROPE : CATALOG.items.get(id) ?? Promise.reject(new DataNotFoundError('item', id))),
      getTypeChart: async () => CATALOG.typeChart,
      getMap: async (id: string) => maps.get(id) ?? Promise.reject(new DataNotFoundError('map', id)),
      getNewGameFlags: async () => [],
      getHealLocations: async () => [],
      getGameConfig: async () => TEST_BASE_CONFIG,
      getEasyChat: async () => EASY_CHAT,
      getDecorations: async () => ({ decorations: [], capacity: {} }),
      getBerries: async () => ({ berries: [], initialTrees: [] }),
      getScripts: async () => ({ labels: {}, mapScripts: {} }),
      getMatchCall: async () => Promise.reject(new DataNotFoundError('match_call', '')),
      getRegionMap: async () => Promise.reject(new DataNotFoundError('region_map', '')),
      getTrainer: async (id: string) => Promise.reject(new DataNotFoundError('trainer', id)),
    } as unknown as IDataRepositoryPort;
    const random = new SeededRandom(2);
    const app = createGameApplication(
      { renderer, audio: quietAudio, data, storage: new InMemorySaveStorage(), events: new InMemoryEventPublisher(), random, clock: { now: () => 0, isoNow: () => '' } },
      createDomainServices(CATALOG, random, { encountersEnabled: false }),
    );
    expect((await app.commands.dispatch({
      type: 'game.new',
      options: { playerName: 'Test', gender: 'male', mapId: MapId('Route101'), position: { x: 10, y: 10 }, facing: 'up', starter: { speciesId: SpeciesId('zigzagoon'), level: 5 }, items: [{ itemId: ItemId('escape_rope'), quantity: 2 }] },
    })).ok).toBe(true);
    const use = () => app.commands.dispatch({ type: 'item.use', itemId: ItemId('escape_rope'), targetUid: null });
    expect((await use()).ok).toBe(false);
    const player = app.session.requirePlayer();
    app.session.player = player.with({ escape: { mapId: 'Route101', x: 5, y: 6 } });
    app.session.currentMap = CAVE;
    app.session.player = app.session.requirePlayer().moveTo(MapId('Cave'), player.position, 'up');
    expect((await use()).ok).toBe(true);
    const after = app.session.requirePlayer();
    expect([after.mapId, after.position.x, after.position.y]).toEqual(['Route101', 5, 6]);
    expect(after.inventory.quantityOf(ItemId('escape_rope'))).toBe(1);
  });
});
