/** Saca HeartGold del decompilado y lo deja en `packages/pokeheartgold/public`, con aspecto de GBA. */
import { giftScripts } from './gifts';
import { ROOMS, extractRoom, isRoomMap, readRooms } from './rooms';
import type { RoomScript } from './roomScripts';
import { translateRooms } from './roomTranslate';
import { itemsByNumber } from './itemVars';
import type { GameConfig, HealLocation, WorldMapData } from '@pokejs/core';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { CharacterSpriteIndex } from '../extractors/characters';
import { distribute, filesIn } from '../lib/distribute';
import { decodeIndexed, decodeOwnRgba, encodeRgba } from '../lib/png';
import { mergeBank, samplesOf, songNames, type SoundBank } from './audio';
import { extractCharacters, type Picture } from './characters';
import { ballMachines } from './ballMachines';
import { healScripts, visitScripts, clockScripts } from './common';
import { gameConfig } from './config';
import { dexAreas } from './dex';
import { badgePictures } from './badges';
import { readEncounters, readLetterWilds, readSwarms } from './encounters';
import { TRAINER_HOUSE, trainerHouseName, trainerHouseTexts, trainerHouseTrainer } from './trainerHouse';
import { apricornScripts } from './apricorns';
import { VOICE_TEXT, fieldMoveScripts } from './fieldMoves';
import { readShakeTrees } from './headbutt';
import { Pickups, graphicsOf, type EventFile } from './events';
import { frameOf, isOutside, reachable, type Frame } from './frame';
import texts from './game-en.json';
import { radioConfig, readRadio } from './radio';
import { filmFiles } from './films';
import { readIntroMovie } from './introMovie';
import { mapStageFiles } from './mapStage';
import { SEALS, sealFiles, sealTexts } from './seals';
import { PHOTO_BANK, photoPictures, photoTexts, readPhotos } from './photos';
import { FLIP_BANK, flipCardsPictures, flipCardsTexts } from './flipCards';
import { readScratchCards, SCRATCH_BANK, scratchCardsPictures, scratchCardsTexts } from './scratchCards';
import { PLAQUE_BANK, plaquePictures, PUZZLE_BANK, tilePuzzlePictures, tilePuzzleTexts } from './tilePuzzle';
import { JUDGING, readBugContest } from './bugContest';
import { readSavings } from './savings';
import { readPhone, type PhoneData } from './phone';
import { phoneConfig } from './phoneConfig';
import { isPhoneTrainer, phoneBank, safariCallFlag } from './phoneScripts';
import { athleticsTexts, extractAthletics } from './athletics';
import { hasAthletics } from './athleticsScripts';
import { athleticsPictures } from './athleticsPictures';
import { brainShowcases, roomParticles } from './challengeShows';
import { bonusWallpaperNames, bonusWallpapers } from './passwords';
import { boardPictures, boardTexts } from './challengeBoards';
import { SAFARI_MAP, hasSafari, safariAreas, safariPictures, safariTexts } from './safariZone';
import { itemId, readMachines, speciesId } from './ids';
import { extractItems, type ItemEntry } from './items';
import { eventFile, extractMap, startsOf } from './maps';
import { placeHas, type Place } from './matrix';
import { TALK_FILE, followerPictures, followerScripts, followerTalkTexts, readFollowerTalk } from './followerTalk';
import { hasWardrobe, readWardrobe, wardrobePictures, wardrobeTexts } from './wardrobe';
import { Messages, fitText } from './messages';
import { bounds, cut } from './pictures';
import { starterTable, titlePictures } from './presentation';
import { ScriptRefs, scriptLabel } from './refs';
import { healLocations, readSpawns, regionMap, regionPictures, regionalDex } from './region';
import { Scenery } from './scenery';
import { buildScripts, type AnyLabel, type ScriptFile } from './scripts';
import { shopScripts } from './shops';
import { SoundArchive, extractSoundtrack } from './sound';
import { HeartGoldSource } from './source';
import { TRADE_BANK, readTrades } from './trades';
import { CLASS_NAME_BANK } from './ids';
import { challengePictures, extractChallenges } from './challengeData';
import { extractTrainers } from './trainers';
import { UNKNOWN_TEXT, flagName, variableName } from './translate';
import { HeartGoldWorld } from './world';

/** De dónde se lee y dónde se escribe. */
export interface HeartGoldDirs {
  /** El decompilado (pret/pokeheartgold). */
  readonly source: string;
  readonly out: string;
  readonly engine: string;
  /** El juego del que salen los guiones comunes y lo que HeartGold no tiene en GBA. */
  readonly base: string;
  /** El juego del que salen los dibujos de la presentación que ya son de GBA (el foco del profesor y las Poké Balls del inicial). */
  readonly intro: string;
  readonly game: string;
}

/** Los bancos de texto de los nombres. */
const BANKS = { items: '0222', sections: '0279', oak: '0219' } as const;
/** Las carpetas de la base que valen tal cual. */
const SHARED_ASSETS = /^assets\/(battle|field_effects|field_props|fly_map|hall_of_fame|trainer_card|characters)\/(?!index\.json)/;
const SHARED_DATA = ['battle_transitions', 'battle_setting', 'contest', 'hall_of_fame', 'match_call', 'pokedex_screen', 'trainer_card', 'map_popup'];
/** Dónde van las Poké Balls del inicial, de izquierda a derecha. */
const STARTER_SPOTS = [[60, 64], [120, 88], [180, 64]] as const;
const MOM = 'obj_T20R0201_gsmama';
const INTRO_ASSETS = ['birch_bg', 'birch_platform', 'starter_balls', 'starter_circle'];
const START = { mapId: 'NewBarkPlayerHouse2F', x: 6, y: 6, facing: 'down' } as const;
/** Cuánto se le añade por abajo a Oak, que se pinta centrado. */
const OAK_RAISE = 26;

/** Los guiones comunes que el motor llama por su nombre, según la casilla que se mira. */
const ENGINE_SCRIPTS = [
  'Common_EventScript_ShowPokemartSign', 'Common_EventScript_ShowPokemonCenterSign', 'Common_EventScript_OutOfCenterPartyHeal',
  ...['Blueprint', 'BookShelf', 'EmptyTrashCan', 'PC', 'PictureBookShelf', 'PokemonCenterBookShelf', 'Questionnaire', 'RegionMap', 'RunningShoesManual', 'ShopShelf', 'TV', 'Vase'].map((n) => `EventScript_${n}`),
];

const TEXTS: Readonly<Record<string, string>> = texts;
/** Lee un JSON. */
const json = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

/** Todo lo que hace falta leído una sola vez. */
class HeartGoldExtraction {
  private readonly source: HeartGoldSource;
  private readonly world: HeartGoldWorld;
  private readonly refs: ScriptRefs;
  private readonly messages: Messages;
  private readonly machines: ReadonlyMap<string, string>;
  private readonly pickups: Pickups;
  private readonly glyphs: ReadonlyMap<string, number>;
  /** La agenda del Pokégear. */
  private readonly phone: PhoneData | null;
  private readonly sections: ReadonlyMap<string, string>;
  private warnings = 0;

  constructor(private readonly dirs: HeartGoldDirs, private readonly log: (message: string) => void) {
    this.source = new HeartGoldSource(dirs.source);
    this.world = new HeartGoldWorld(this.source);
    this.refs = new ScriptRefs(this.source);
    this.messages = new Messages(this.source);
    this.machines = readMachines(this.source);
    this.pickups = new Pickups(this.source, this.machines);
    this.phone = readPhone(this.source);
    const ui = json<{ charmap: Record<string, number>; fonts: { normal: { widths: number[] } } }>(join(dirs.engine, 'data/ui.json'));
    this.glyphs = new Map(Object.entries(ui.charmap).map(([c, i]) => [c, ui.fonts.normal.widths[i] ?? 6]));
    const names = this.messages.bank(BANKS.sections);
    this.sections = new Map([...this.source.constants('include/constants/map_sections.h')].filter(([n]) => n.startsWith('MAPSEC_')).map(([n, i]) => [n, (names[i] ?? '').toUpperCase()]));
  }

  /** Apunta algo que no se ha podido sacar. */
  private warn(message: string): void {
    this.warnings++;
    this.log(`  aviso: ${message}`);
  }

  /** Escribe un fichero de la salida, con su carpeta. */
  private write(path: string, data: Buffer | string): void {
    const target = join(this.dirs.out, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, data);
  }

  /** Escribe un JSON de `data/`. */
  private save(name: string, data: unknown): void {
    this.write(`data/${name}.json`, JSON.stringify(data));
  }

  /** Escribe unos dibujos. */
  private pictures(pictures: readonly Picture[]): void {
    for (const { path, png } of pictures) this.write(`assets/${path}`, png);
  }

  /** Un JSON del juego del que se parte. */
  private base<T>(name: string): T {
    return json<T>(join(this.dirs.base, `data/${name}.json`));
  }

  /** Los eventos de un mapa del original; vacío si no tiene. */
  private events(constant: string): EventFile {
    const header = this.world.byConstant.get(constant);
    return header ? this.source.json<EventFile>(eventFile(header)) : {};
  }

  /** El marco de un sitio: qué casillas se ven y se pisan. */
  private frame(place: Place): Frame {
    const header = this.world.byNumber.get(place.header);
    const file = header ? this.events(header.constant) : {};
    return frameOf(this.world, place, isOutside(this.world, place) ? new Set() : reachable(this.world, place, startsOf(file)));
  }

  /** Los mapas, o una parte (`n` de cada `of`), para sacarlos a la vez en varios procesos. */
  maps(n: number, of: number, only: string | null = null): void {
    const context = {
      world: this.world, scenery: new Scenery(this.world), refs: this.refs, pickups: this.pickups, encounters: readEncounters(this.source), sections: this.sections,
      music: (name: string) => (name.startsWith('SEQ_') ? name.toLowerCase() : null), warn: (m: string) => this.warn(m),
    };
    const places = [...this.world.places.values()].filter((place, i) => i % of === n && (only === null || place.name === only));
    for (const place of places) {
      const { data, tiled, sheet, animations, machineSheets } = extractMap(context, place);
      for (const { path, width, height, rgba } of machineSheets) this.write(`assets/${path}`, encodeRgba(width, height, rgba));
      this.save(`maps/${place.name}`, data);
      this.write(`assets/maps/${place.name}.tmj`, JSON.stringify(tiled));
      this.write(`assets/tilesets/${place.name}.png`, encodeRgba(sheet.width, sheet.height, sheet.rgba));
      if (animations.length > 0) this.write(`assets/tilesets/${place.name}.json`, JSON.stringify({ animations }));
    }
    this.log(`[maps] ${places.length} mapas`);
  }

  /** Todo menos los mapas, que ya tienen que estar sacados. */
  rest(): void {
    const { source, world, dirs } = this;
    const mapsDir = join(dirs.out, 'data/maps');
    // Las salas del Frente se hacen aquí: las de otra vez no cuentan.
    const maps = existsSync(mapsDir) ? readdirSync(mapsDir).filter((file) => !isRoomMap(file.replace('.json', ''))).map((file) => json<WorldMapData>(join(mapsDir, file))) : [];
    if (maps.length < world.places.size) this.warn(`solo hay ${maps.length} mapas de ${world.places.size}`);

    // Lo de la base que vale igual.
    for (const path of filesIn(dirs.base)) if (SHARED_ASSETS.test(path)) this.write(path, readFileSync(join(dirs.base, path)));
    for (const name of SHARED_DATA) this.save(name, this.base(name));

    const engineItems = json<ItemEntry[]>(join(dirs.engine, 'data/items.json'));
    const moves = new Map(json<{ id: string; name: string }[]>(join(dirs.engine, 'data/moves.json')).map((m) => [m.id, m.name]));
    const { items, pictures: icons } = extractItems({ source, machines: this.machines, engine: engineItems, names: this.messages.bank(BANKS.items), moveName: (id) => moves.get(id) ?? id });
    this.save('items', items);
    this.pictures(icons);
    const itemIds = new Set(items.map((i) => i.id));
    const hasItem = (id: string): boolean => itemIds.has(id);
    this.log(`[items] ${items.length} objetos`);

    const rooms = this.rooms();
    const used = new Set([...maps, ...rooms.maps].flatMap((m) => m.events.flatMap((e) => ('graphicsId' in e && typeof e.graphicsId === 'string' ? [e.graphicsId] : []))));
    // También quienes solo salen en las fotos.
    for (const { subject } of readPhotos(source, () => null, () => undefined)?.spots ?? []) if (subject) used.add(subject);
    // Y los que solo salen en las competiciones.
    const athletics = hasAthletics(source) ? extractAthletics({ source, machines: this.machines, hasItem, texts: (n) => this.messages.bank(n), fit: (raw) => fitText(raw, this.glyphs) }) : null;
    if (athletics) {
      this.save('athletics', athletics);
      for (const { picture } of [...athletics.rivals.courses, ...athletics.rivals.supreme].flat()) used.add(picture);
    }
    const characters = extractCharacters(source, json<CharacterSpriteIndex>(join(dirs.base, 'assets/characters/index.json')), used, (m) => this.warn(m));
    this.pictures(characters.pictures);
    this.write('assets/characters/index.json', JSON.stringify(characters.index));
    this.log(`[characters] ${characters.pictures.length} dibujos`);

    const fit = (raw: string): string => fitText(raw, this.glyphs);
    const people = extractTrainers({ source, machines: this.machines, classNames: this.messages.bank(CLASS_NAME_BANK), fit, hasItem, phones: new Set((this.phone?.entries ?? []).filter(isPhoneTrainer).map((e) => e.trainerId)) });
    // Quien espera en la Casa del Entrenador es un entrenador guay.
    const host = trainerHouseTrainer(source, trainerHouseName(this.messages.bank(TRAINER_HOUSE.bank)), people.trainers.find((t) => t.sprite === 'trainers/hg_ace_trainer_m.png'));
    this.save('trainers', [...people.trainers, ...(host ? [host] : [])]);
    this.save('battle_partners', people.partners);
    this.save('trainer_slides-en', people.slides);
    this.pictures(people.pictures);
    this.log(`[trainers] ${people.trainers.length} entrenadores`);

    const challenges = extractChallenges({
      source, machines: this.machines, hasItem, classNames: this.messages.bank(CLASS_NAME_BANK), texts: (bank) => this.messages.bank(String(bank).padStart(4, '0')), fit,
      spriteNumber: (name) => characters.numbers.get(name) ?? 0,
    });
    // Cómo se presenta cada jefe, y las partículas de las salas.
    const brains = brainShowcases(source);
    this.save('challenges', { ...challenges, brainShowcases: brains.names });
    this.pictures([...challengePictures(source, challenges), ...brains.pictures]);
    const particles = roomParticles(source);
    this.pictures(particles.pictures);
    if (particles.pictures.length > 0) this.write('assets/particles/sheets.json', JSON.stringify(particles.sheets));
    this.log(`[challenges] ${challenges.trainers.length} rivales`);

    const heals = this.region(maps);
    const config = this.config(heals);
    this.scripts(maps, heals, { ...people.labels, ...rooms.labels, ...trainerHouseTexts((n) => this.messages.bank(n), fit) }, hasItem, characters.numbers, config);
    this.screens(characters.pictures);
    this.sound();
    this.log(`Listo (${this.warnings} avisos).`);
  }

  /** Las salas del Frente Batalla, hechas mapas, y sus guiones. */
  private rooms(): { readonly maps: readonly WorldMapData[]; readonly labels: Readonly<Record<string, AnyLabel>> } {
    const { source } = this;
    const named = (file: string, prefix: string): ReadonlyMap<number, string> => new Map([...source.constants(file)].filter(([name]) => name.startsWith(prefix)).reverse().map(([name, n]) => [n, name]));
    const [sounds, sprites, variables] = [named('include/constants/sndseq.h', 'SEQ_'), named('include/constants/sprites.h', 'SPRITE_'), named('include/constants/vars.h', 'VAR_')];
    const scripts = readRooms(source);
    const maps = ROOMS.map((room) => {
      const { data, tiled, sheet } = extractRoom(source, room, scripts.get(room.script) as RoomScript, (n) => graphicsOf(sprites.get(n) ?? ''));
      this.save(`maps/${data.name}`, data);
      this.write(`assets/maps/${data.name}.tmj`, JSON.stringify(tiled));
      this.write(`assets/tilesets/${data.name}.png`, encodeRgba(sheet.width, sheet.height, sheet.rgba));
      return data;
    });
    const labels = translateRooms(scripts, { sound: (n) => sounds.get(n) ?? '', sprite: (n) => sprites.get(n) ?? '', saved: (n) => variableName(variables.get(n) ?? `VAR_UNK_${n.toString(16).toUpperCase()}`) });
    this.log(`[rooms] ${maps.length} salas del Frente`);
    return { maps, labels };
  }

  /** El mapa de la región, los sitios donde se despierta y la Pokédex. */
  private region(maps: readonly WorldMapData[]): HealLocation[] {
    const { source, world } = this;
    const places = new Map([...world.places.values()].map((p) => [world.byNumber.get(p.header)?.constant ?? '', p]));
    const heals = healLocations(world, readSpawns(source).filter((s) => places.has(s.inside) && places.has(s.outside)), (c) => this.events(c), (c) => this.frame(places.get(c) as Place));
    this.save('heal_locations', heals);
    const region = regionMap(world, this.sections, { johto: TEXTS['region.johto'] ?? '', kanto: TEXTS['region.kanto'] ?? '' });
    this.save('region_map', region);
    this.pictures(regionPictures(source, decodeIndexed));
    const national = new Map([...source.constants('include/constants/species.h')].filter(([n, i]) => n.startsWith('SPECIES_') && i > 0 && i <= 493).map(([n, i]) => [i, speciesId(n)]));
    this.save('regional_dex', regionalDex(source.narc('poketool/johtozukan.narc')[0] ?? Buffer.alloc(0), national));
    this.save('pokedex_screen', { ...this.base<Record<string, unknown>>('pokedex_screen'), wild: dexAreas(maps), landmarks: {}, layout: [], regionMaps: true });
    return heals;
  }

  /** `game_config.json`, los textos del juego y lo demás que solo cambia un poco. */
  private config(heals: readonly HealLocation[]): GameConfig {
    const { source, world } = this;
    const itemNames = new Map([...itemsByNumber(source)].map(([n, name]) => [n, itemId(name, this.machines)]));
    const national = new Map([...source.constants('include/constants/species.h')].filter(([n]) => n.startsWith('SPECIES_')).reverse().map(([n, i]) => [i, speciesId(n)]));
    const dex = json<Record<string, number>>(join(this.dirs.out, 'data/regional_dex.json'));
    const plain = gameConfig(this.base<GameConfig>('game_config'), {
      source, spawns: readSpawns(source).filter((s) => heals.some((h) => h.id === `HEAL_LOCATION_${s.outside.replace('MAP_', '')}`)),
      place: (constant) => {
        const section = world.byConstant.get(constant)?.fields['mapsec'] ?? '';
        return { name: this.sections.get(section) ?? '', section };
      },
      sections: [...this.sections.keys()], trades: readTrades(source, this.messages.bank(TRADE_BANK), national, itemNames), dexSize: Math.max(...Object.values(dex)),
      swarms: readSwarms(source, (constant) => {
        const header = world.byConstant.get(constant);
        return { mapId: (header && world.places.get(header.number)?.name) ?? null, section: header?.fields['mapsec'] ?? '', bank: (header?.fields['wildEncounterBank'] ?? '').replace(/^ENCDATA_/, '') };
      }),
      letterWilds: readLetterWilds(source, (constant) => world.places.get(world.byConstant.get(constant)?.number ?? -1)?.name ?? null), friends: this.messages.bank('0445'), scratchCards: readScratchCards(source, (n) => itemNames.get(n)),
      kantoMaps: world.headers.filter((h) => h.fields['regionNo'] === 'MAP_REGION_KANTO').flatMap((h) => world.places.get(h.number)?.name ?? []),
      // Los ficheros nombran cada mapa por su código (`R29`).
      shakeTrees: readShakeTrees(source, (code) => {
        const header = world.headers.find((h) => h.code === code);
        const place = header && world.places.get(header.number);
        return place ? { name: place.name, origin: this.frame(place) } : null;
      }, (m) => this.warn(m)),
    });
    // La agenda del Pokégear, con los nombres que salen en ella.
    const classes = source.constants('include/constants/trainer_class.h');
    const mapName = (constant: string): string | null => {
      const header = world.byConstant.get(constant);
      return header ? world.places.get(header.number)?.name ?? null : null;
    };
    const phone = this.phone && phoneConfig({
      data: this.phone, headers: world.headers,
      mapName,
      message: (bank, i) => fitText(this.messages.bank(bank)[i] ?? '', this.glyphs), className: (c) => this.messages.bank(CLASS_NAME_BANK)[classes.get(c) ?? -1] ?? '',
    }, this.base<GameConfig>('game_config').breeding?.pendingEggFlag ?? '');
    // Con su explicación en el menú, como las demás opciones.
    const radioData = readRadio(source);
    const radio = radioData && radioConfig({ data: radioData, headers: world.headers, mapName, bank: (n) => this.messages.bank(n), encounters: readEncounters(source), national: plain.pokedex.nationalFlag });
    // Los ahorros de mamá avisan por teléfono: sin él, tampoco.
    const savings = readSavings(source, this.machines);
    // El concurso de bichos se juzga en el parque.
    const park = world.places.get(world.byConstant.get(JUDGING.map)?.number ?? -1);
    const corner = park && this.frame(park);
    const contest = park && corner ? readBugContest(source, plain.pokedex.nationalFlag, { map: park.name, x: JUDGING.x - corner.x, y: JUDGING.z - corner.z }, (name) => this.refs.resolve(name)?.label ?? name) : null;
    if (contest) Object.assign(plain, { catchContest: contest });
    // Los fotógrafos, con las casillas de cada mapa.
    const photos = readPhotos(source, (constant, x, z) => {
      const named = world.places.get(world.byConstant.get(constant)?.number ?? -1);
      // Alguna se hace un poco más allá, ya en el mapa de al lado.
      const spot = named && [named, ...world.places.values()].find((p) => p.matrix === named.matrix && placeHas(p, x, z));
      return spot ? { name: spot.name, origin: this.frame(spot) } : null;
    }, (m) => this.warn(m));
    if (photos) Object.assign(plain, { photos });
    // Los sellos de las Poké Balls: sus dibujos y lo que sueltan van aparte.
    const seals = sealFiles(source);
    if (seals) {
      Object.assign(plain, { seals: SEALS });
      this.pictures(seals.pictures);
      this.write('assets/seals/effects.json', JSON.stringify(seals.effects));
    }
    // La Zona Safari a gusto del jugador; sin contar los pasos. Sus guiones son los comunes del banco 0262.
    const reserve = world.places.get(world.byConstant.get(SAFARI_MAP)?.number ?? -1);
    if (reserve && hasSafari(source)) {
      const script = (n: number): string => scriptLabel('0262', n);
      const areas = safariAreas(source, reserve.name, world.byConstant.get(SAFARI_MAP)?.fields['mapsec'] ?? '', { place: script(0), remove: script(1) }, safariCallFlag);
      // De la de base, solo lo que comparte: ni otras zonas ni su salida.
      const { zones: _zones, whiteout: _whiteout, exit: _exit, number: _number, ...base } = plain.safari ?? {};
      Object.assign(plain, { safari: { ...base, balls: 30, steps: 0, baitAndRocks: true, scripts: { timesUp: script(2), outOfBalls: script(3), outOfBallsMidBattle: script(5), retire: script(6) }, areas } });
      this.pictures(safariPictures(source));
    }
    // Las máquinas donde se ponen las Poké Balls. Si no se encuentran, se queda lo de la base.
    const balls = ballMachines(world, (p) => this.frame(p));
    for (const { path, width, height, rgba } of balls.sheets) this.write(`assets/${path}`, encodeRgba(width, height, rgba));
    Object.assign(plain, { field: { ...plain.field, ballMachines: { ...plain.field.ballMachines, ...balls.machines } } });
    // Las dos pantallas propias del Frente Batalla.
    this.pictures(boardPictures(source));
    // Los fondos de caja que dan las contraseñas de Primo.
    this.pictures(bonusWallpapers(source));
    Object.assign(plain, { wallpapers: { ...plain.wallpapers, bonus: { name: TEXTS['wallpapers.bonus'] ?? '', wallpapers: bonusWallpaperNames((n) => this.messages.bank(n)) } } });
    // Los dibujos de las pruebas.
    if (hasAthletics(source)) this.pictures(athleticsPictures(source));
    const config = phone ? { ...plain, ...(savings ? { savings } : {}), ...(radio ? { radio: radio.config } : {}), phone: phone.config } : plain;
    this.save('game_config', config);
    // Los textos de Voltorb Flip; los que en DS hablaban de tocar la pantalla están en los propios.
    const flip = flipCardsTexts(this.messages.bank(FLIP_BANK), (raw) => fitText(raw, this.glyphs));
    const own = Object.entries(TEXTS).filter(([k]) => k.startsWith('strings.')).map(([k, v]) => [k.slice(8), v] as const);
    this.save('strings-en', { ...this.base<Record<string, string>>('strings-en'), ...flip, ...(plain.scratchCards ? scratchCardsTexts(this.messages.bank(SCRATCH_BANK), (raw) => fitText(raw, this.glyphs)) : {}), ...tilePuzzleTexts(this.messages.bank(PUZZLE_BANK), (raw) => fitText(raw, this.glyphs)), ...photoTexts(this.messages.bank(PHOTO_BANK), (raw) => fitText(raw, this.glyphs)), ...(reserve && hasSafari(source) ? safariTexts((n) => this.messages.bank(n), (raw) => fitText(raw, this.glyphs)) : {}), ...(seals ? sealTexts((n) => this.messages.bank(n), (raw) => fitText(raw, this.glyphs)) : {}), ...(hasAthletics(source) ? athleticsTexts((n) => this.messages.bank(n), (raw) => fitText(raw, this.glyphs)) : {}), ...(source.exists(`files/${TALK_FILE}`) ? followerTalkTexts((n) => this.messages.bank(n), (raw) => fitText(raw, this.glyphs)) : {}), ...(hasWardrobe(source) ? wardrobeTexts((n) => this.messages.bank(n), (raw) => fitText(raw, this.glyphs)) : {}), ...boardTexts(this.messages.bank('0441'), (raw) => fitText(raw, this.glyphs)), ...Object.fromEntries(own), ...phone?.texts, ...radio?.texts });

    // Lo que hace el que sigue al jugador al hablarle, y la Caja Moda.
    const talk = readFollowerTalk(source, [...this.sections.keys()], national);
    if (talk) this.save('follower_talk', talk);
    if (hasWardrobe(source)) {
      const wardrobe = readWardrobe(source, (n) => this.messages.bank(n));
      this.save('wardrobe', wardrobe);
      this.pictures(wardrobePictures(source, wardrobe));
    }
    this.pictures(followerPictures(source));
    this.save('new_game', { flags: [...source.text('files/fielddata/script/scr_seq/scr_seq_0149.s').matchAll(/\bSetFlag (\w+)/g)].map((m) => flagName(m[1] ?? '')) });
    this.save('battle_setting', { ...this.base<Record<string, unknown>>('battle_setting'), playerBacks: { male: 'ethan', female: 'lyra' } });
    const interfaceData = json<Record<string, unknown> & { trainerBacks: Record<string, unknown> }>(join(this.dirs.engine, 'data/battle_interface.json'));
    const back = (id: string): unknown => ({ image: `trainer_back_${id}`, idle: 0, throw: [[1, 20], [0, 1]] });
    this.save('battle_interface', { ...interfaceData, trainerBacks: { ...interfaceData.trainerBacks, ...Object.fromEntries(['ethan', 'lyra', 'silver', 'lance'].map((id) => [id, back(id)])) } });
    const transitions = this.base<Record<string, unknown> & { mugshots: Record<string, unknown> }>('battle_transitions');
    this.save('battle_transitions', { ...transitions, mugshots: { ...transitions.mugshots, playerPic: { male: 'trainers/ethan.png', female: 'trainers/lyra.png' } } });
    const popup = this.base<Record<string, unknown>>('map_popup');
    this.save('map_popup', { ...popup, sections: Object.fromEntries([...this.sections.keys()].map((id) => [id, /_CITY$/.test(id) ? 'brick' : /_(CAVE|TUNNEL|ROAD|ISLANDS|PATH|TOMB|MOUNTAIN)$/.test(id) ? 'stone' : 'wood'])) });
    return config;
  }

  /** Los guiones. */
  private scripts(extracted: readonly WorldMapData[], heals: readonly HealLocation[], trainers: Readonly<Record<string, AnyLabel>>, hasItem: (id: string) => boolean, sprites: ReadonlyMap<string, number>, config: GameConfig): void {
    const { source, world, refs, messages, machines, pickups, glyphs } = this;
    const base = this.base<ScriptFile>('scripts');
    const standard = (name: string): string => refs.resolve(name)?.label ?? name;
    const maps = [...world.places.values()].flatMap((place) => {
      const header = world.byNumber.get(place.header);
      const { x, z } = this.frame(place);
      return header ? [{ name: place.name, header, origin: { x, z } }] : [];
    });
    const missing = new Map<string, number>();
    const own: Record<string, AnyLabel> = { ...trainers, ...shopScripts(source, machines, hasItem, { mart: standard('std_pokemart'), special: standard('std_special_mart') }), ...healScripts(base.labels, standard('std_nurse_joy'), MOM), ...clockScripts(), ...fieldMoveScripts(), ...apricornScripts(source), ...giftScripts(), ...followerScripts(base.labels), [UNKNOWN_TEXT]: { kind: 'text', text: '…' } };
    // De la base, lo que nombran la configuración y los mapas, y lo que llama el motor por su nombre.
    const events = extracted.flatMap((m) => m.events.flatMap((e) => ('scriptId' in e && e.scriptId ? [String(e.scriptId)] : [])));
    const named = [...JSON.stringify(config).matchAll(/"(\w+)"/g)].map((m) => m[1] ?? '');
    const roots = [...new Set([...ENGINE_SCRIPTS, ...events, ...named])].filter((n) => n in base.labels);
    const file = buildScripts({ source, refs, messages, machines, pickups, maps, base, roots, own, glyphs, ...(this.phone ? { contacts: this.phone.entries.map((e) => e.id), phone: phoneBank(this.phone) } : {}), missing: (op) => missing.set(op, (missing.get(op) ?? 0) + 1) }, sprites);
    const visits = visitScripts(heals, file.mapScripts, extracted);
    this.save('scripts', { ...file, labels: { ...file.labels, ...visits.labels, ...(VOICE_TEXT in file.labels ? { [VOICE_TEXT]: { kind: 'text', text: texts['voice.speak'] } } : {}) }, mapScripts: visits.mapScripts });
    this.log(`[scripts] ${Object.keys(file.labels).length} marcas; ${missing.size} órdenes sin traducir: ${[...missing].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([op, n]) => `${op} (${n})`).join(', ')}`);
  }

  /** La portada, la bienvenida de Oak y la mesa del inicial. */
  private screens(characters: readonly Picture[]): void {
    const { source } = this;
    this.pictures(titlePictures(source, decodeIndexed));
    this.pictures(badgePictures(source));
    this.pictures(flipCardsPictures(source, decodeIndexed));
    this.pictures(scratchCardsPictures(source));
    this.pictures([...tilePuzzlePictures(source, decodeIndexed), ...plaquePictures(source, this.messages.bank(PLAQUE_BANK))]);
    this.pictures(photoPictures(source));
    for (const { path, data } of [...filmFiles(source), ...mapStageFiles(source, encodeRgba)]) this.write(`assets/${path}`, data instanceof Buffer ? data : JSON.stringify(data));
    for (const name of INTRO_ASSETS) this.write(`assets/intro/${name.replace('birch', 'professor')}.png`, readFileSync(join(this.dirs.intro, `assets/intro/${name}.png`)));
    // Los retratos de DS son del doble de alto: Oak es el de Rojo Fuego (con sitio debajo para que pise el foco), y los protagonistas, los de los combates.
    const oakPicture = decodeOwnRgba(readFileSync(join(this.dirs.base, 'assets/oak/oak.png')));
    const raised = cut(oakPicture, 0, 0, oakPicture.width, oakPicture.height + OAK_RAISE);
    this.pictures([{ path: 'intro/oak.png', png: encodeRgba(raised.width, raised.height, raised.rgba) }, { path: 'intro/starter_table.png', png: starterTable(STARTER_SPOTS) }]);
    // Las cabezas del mapa.
    for (const [gender, id] of [['male', 'hero'], ['female', 'heroine']] as const) {
      const sheet = characters.find((c) => c.path === `characters/${id}.png`);
      if (!sheet) continue;
      const frame = cut(decodeOwnRgba(sheet.png), 0, 0, 32, 32);
      const box = bounds(frame);
      const head = cut(frame, box ? Math.round((box.left + box.right + 1) / 2) - 8 : 8, box?.top ?? 0, 16, 16);
      this.pictures([{ path: `ui/region_map_${gender}.png`, png: encodeRgba(16, 16, head.rgba) }]);
    }
    const oak = this.messages.bank(BANKS.oak);
    const say = (i: number, from = 0, to?: number): string => fitText((oak[i] ?? '').replace(/\{STRVAR_1 3, 0, 0\}/g, '{PLAYER}').replace(/\{YESNO \d+\}/g, '').trim().split('\\r').slice(from, to).join('\\r'), this.glyphs);
    // La película de introducción: sus dibujos y su guion gráfico.
    const movie = readIntroMovie(source);
    for (const { path, data } of movie?.files ?? []) this.write(`assets/${path}`, data instanceof Buffer ? data : JSON.stringify(data));
    this.save('heartgold', {
      ...(movie ? { movie: movie.board } : {}),
      title: { logo: 'intro/title_logo.png', glow: 'intro/title_glow.png', mon: 'pokemon/ho_oh/front.png', music: 'seq_gs_pokemon_theme', texts: { version: TEXTS['title.version'], pressStart: TEXTS['title.pressStart'] } },
      mainMenuBackground: [120, 56, 40],
      oak: {
        music: 'seq_gs_starting2', background: 'intro/professor_bg.png', platform: 'intro/professor_platform.png', portrait: 'intro/oak.png', species: 'marill', characters: { male: 'trainers/ethan.png', female: 'trainers/lyra.png' },
        names: { male: (TEXTS['names.male'] ?? '').split('|'), female: (TEXTS['names.female'] ?? '').split('|') },
        texts: { welcome: say(6), thisIsAPokemon: say(34), mainSpeech: say(35), andYouAre: say(36), chooseCharacter: say(37), whatsYourName: say(40), soItsPlayer: say(41), yourePlayer: say(43, 0, 1), areYouReady: say(43, 1) },
      },
      starter: { background: 'intro/starter_table.png', texts: { inTrouble: TEXTS['starter.inTrouble'], confirm: TEXTS['starter.confirm'] }, balls: 'intro/starter_balls.png', circle: 'intro/starter_circle.png', ballCoords: STARTER_SPOTS, cursorCoords: STARTER_SPOTS.map(([x, y]) => [x, y - 32]), labelCoords: [[0, 9], [16, 10], [8, 4]], monPosition: [120, 64] },
      start: START,
    });
  }

  /** La música y los efectos que se nombran en los datos. */
  private sound(): void {
    const { dirs } = this;
    const data = filesIn(join(dirs.out, 'data')).filter((f) => !/^(match_call|contest|strings-en|items)\.json$/.test(f)).map((f) => readFileSync(join(dirs.out, 'data', f), 'utf8')).join('\n');
    const { own, shared } = songNames(data);
    const archive = new SoundArchive(readFileSync(join(dirs.source, 'files/data/sound/gs_sound_data.sdat')));
    const track = extractSoundtrack(archive, own, (name) => this.warn(`sin canción ${name}`));
    for (const song of track.songs) this.write(`assets/audio/songs/${song.id}.json`, JSON.stringify(song));
    for (const { name, wav } of track.waves) this.write(`assets/audio/samples/${name}.wav`, wav);
    // De la base, solo lo que se oye: lo suyo que no tiene el motor.
    const base = json<SoundBank>(join(dirs.base, 'assets/audio/bank.json'));
    const audio = join(dirs.base, 'assets/audio');
    const extra = filesIn(join(audio, 'songs')).map((f) => f.replace(/\.json$/, ''));
    const kept = extra.filter((id) => shared.includes(id));
    const groups = kept.map((id) => json<{ voicegroup: string }>(join(audio, `songs/${id}.json`)).voicegroup);
    for (const id of kept) this.write(`assets/audio/songs/${id}.json`, readFileSync(join(audio, `songs/${id}.json`)));
    for (const sample of samplesOf(base, groups)) {
      const file = join(audio, `samples/${sample}.wav`);
      if (existsSync(file)) this.write(`assets/audio/samples/${sample}.wav`, readFileSync(file));
    }
    const gone = new Set(extra.filter((id) => !kept.includes(id)));
    this.write('assets/audio/bank.json', JSON.stringify(mergeBank(base, track, base.songs.filter((id) => !gone.has(id)))));
    this.log(`[sound] ${track.songs.length} canciones y ${track.waves.length} muestras; de la base, ${kept.length}`);
  }
}

/**
 * Saca HeartGold. Sin nada, entero; `--part=n/m`, solo una parte de los mapas (para sacarlos en varios procesos a la vez); `--map=Nombre`, solo ese mapa, y `--rest`, todo
 * lo demás con los mapas ya sacados, que es cuando se reparte.
 * @returns El código de salida.
 */
export const extractHeartGold = (args: readonly string[], log: (message: string) => void, dirs: HeartGoldDirs): number => {
  log(`pokeheartgold: ${dirs.source}`);
  for (const [name, dir, file] of [['pokeheartgold (POKEHEARTGOLD_PATH)', dirs.source, 'src'], ['Rojo Fuego (npm run data:extract:firered)', dirs.base, 'data/scripts.json']] as const) {
    if (existsSync(join(dir, file))) continue;
    log(`No está ${name} en ${dir}.`);
    return 1;
  }
  const part = /^--part=(\d+)\/(\d+)$/.exec(args.find((a) => a.startsWith('--part=')) ?? '');
  const rest = args.includes('--rest');
  if (args.every((a) => !/^--(part|rest|map)/.test(a))) rmSync(dirs.out, { recursive: true, force: true });
  const extraction = new HeartGoldExtraction(dirs, log);
  const only = args.find((a) => a.startsWith('--map='))?.slice('--map='.length) ?? null;
  if (only) {
    extraction.maps(0, 1, only);
    return 0;
  }
  if (part) {
    extraction.maps(Number(part[1]) - 1, Number(part[2]));
    return 0;
  }
  if (!rest) extraction.maps(0, 1);
  extraction.rest();
  const shared = distribute({ from: dirs.out, engine: dirs.engine, game: dirs.game, reference: false, complete: true, own: (path) => path.startsWith('assets/pokejs/') });
  for (const w of shared.warnings) log(`  aviso: ${w}`);
  log(`Repartido en ${dirs.game}: ${shared.written} ficheros cambiados y ${shared.removed} borrados.`);
  return 0;
};
