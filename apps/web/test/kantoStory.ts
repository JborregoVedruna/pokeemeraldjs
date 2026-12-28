import { MapId, type PokemonData, type SaveData } from '@pokejs/core';
import { dataWith, KANTO, readSave, startGame, type Answers, type Game, type Spot } from './harness';

/** Quien juega la historia de Kanto: va de sitio en sitio con la misma partida, sin recorrer los caminos. */
export interface Journey {
  /** El juego en curso: otro tras los créditos, que reinician. */
  readonly game: Game;
  has(flag: string): boolean;
  value(name: string): number;
  carries(item: string): boolean;
  /** Aparece en una casilla, como quien llega andando. */
  arrive(mapId: string, x: number, y: number, facing?: Spot['facing'], mode?: 'walk' | 'surf'): Promise<void>;
  /** Habla con quien está en (x, y), poniéndose a ese lado y mirándolo. */
  talk(mapId: string, x: number, y: number, from?: Spot['facing']): Promise<void>;
  /** Pisa la casilla (x, y) viniendo en esa dirección. */
  step(mapId: string, x: number, y: number, going: Spot['facing']): Promise<void>;
  /** El equipo con el que se juega: fuerte, sano y siempre el mismo. `times`: cuántas veces sus características (1, las suyas). */
  strengthen(times?: number): void;
  save(): Promise<SaveData>;
  /** Los créditos reinician el juego: se vuelve a arrancar y se carga lo que guardó el Salón de la Fama. */
  afterCredits(): Promise<void>;
}

const SLOT = 'camino';
const AWAY = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' } as const;

/** El equipo de una partida de prueba, del nivel 100; el original es de quien juega. */
const party = (id: number): readonly PokemonData[] =>
  (readSave('26c-elite-four') as { player: { party: PokemonData[] } }).player.party.map((m) => ({ ...m, originalTrainer: { name: 'Leo', id } }));

/** Dónde empieza cada juego. */
const KANTO_START = { base: KANTO, mapId: 'PalletTown_PlayersHouse_2F_Frlg', position: { x: 6, y: 6 }, facing: 'up', rivalName: 'BLUE' } as const;
export type JourneyStart = { readonly base: string; readonly mapId: string; readonly position: { readonly x: number; readonly y: number }; readonly facing: Spot['facing']; readonly rivalName: string };

/** Empieza una partida nueva en el cuarto del protagonista; si no se dice otra cosa, de Rojo Fuego. */
export const beginJourney = async (answers: Answers = {}, start: JourneyStart = KANTO_START): Promise<Journey> => {
  let game = await startGame(null, answers, 7, {}, start.base);
  const player = () => game.app.session.requirePlayer();
  await game.send({ type: 'game.new', options: { playerName: 'Leo', rivalName: start.rivalName, gender: 'male', mapId: MapId(start.mapId), position: start.position, facing: start.facing, starter: null, money: 3000 } });
  const load = async (data: unknown): Promise<void> => {
    await game.send({ type: 'game.import_save', slot: SLOT, data });
    if (!(await game.send({ type: 'game.load', slot: SLOT }))) throw new Error('No se carga la partida');
    await game.send({ type: 'world.tick' });
  };
  const journey: Journey = {
    get game() {
      return game;
    },
    has: (flag) => player().hasFlag(flag),
    value: (name) => player().getVar(name),
    carries: (item) => Object.values(player().data.inventory).some((pocket) => pocket.some((s) => String(s.itemId) === item)),
    arrive: async (mapId, x, y, facing = 'up', mode = 'walk') => {
      const saved = await journey.save();
      await load({ ...saved, player: { ...saved.player, movementMode: mode, location: { ...saved.player.location, mapId: MapId(mapId), position: { x, y }, facing } } });
    },
    talk: async (mapId, x, y, from = 'down') => {
      const [dx, dy] = AWAY[from];
      await journey.arrive(mapId, x + dx, y + dy, OPPOSITE[from]);
      await game.send({ type: 'player.interact' });
    },
    step: async (mapId, x, y, going) => {
      const [dx, dy] = AWAY[going];
      await journey.arrive(mapId, x - dx, y - dy, going);
      await game.walk(going);
    },
    strengthen: (times = 4) => {
      // Mucha más vida y fuerza, y sin estados que dependan de la suerte: aquí no se prueba la estrategia.
      const strong = party(player().data.trainerId).map((m) => ({
        ...m,
        ...(times > 1 ? { abilityId: 'purifying_salt' as never } : {}),
        stats: Object.fromEntries(Object.entries(m.stats).map(([k, v]) => [k, v * times])) as unknown as typeof m.stats,
        currentHp: m.stats.hp * times,
        moves: m.moves.filter((x) => String(x.moveId) !== 'explosion'),
      }));
      game.app.session.player = player().with({ party: strong });
    },
    save: async () => {
      await game.send({ type: 'game.save', slot: SLOT });
      const saved = await game.app.queries.exportSave(SLOT);
      if (!saved) throw new Error('No se ha podido guardar');
      return saved;
    },
    afterCredits: async () => {
      const saved = await game.app.queries.exportSave(SLOT);
      game = await startGame(null, answers, 7, {}, start.base);
      await load(saved);
    },
  };
  return journey;
};

/** Un trozo de la historia. */
export interface Chapter {
  readonly title: string;
  play(j: Journey): Promise<void>;
  /** Lo que tiene que quedar: una flag, `VARIABLE=valor` u `objeto:id`. */
  readonly leaves: readonly string[];
  /** La partida de prueba que se guarda al llegar, antes de jugarlo: su nombre, dónde y qué hay. */
  readonly save?: { readonly name: string; readonly at: readonly [mapId: string, x: number, y: number, facing: Spot['facing']]; readonly about: string };
}

/** Lo que falta de lo que un capítulo tenía que dejar. */
export const missing = (j: Journey, leaves: readonly string[]): string[] => leaves.filter((l) => {
  const [name = '', value] = l.split('=');
  if (l.startsWith('objeto:')) return !j.carries(l.slice(7));
  return value === undefined ? !j.has(l) : j.value(name) !== Number(value);
});

const LAB = 'PalletTown_ProfessorOaksLab_Frlg';
const CELIO = 'OneIsland_PokemonCenter_1F_Frlg';
const JOYFUL = 'TwoIsland_JoyfulGameCorner_Frlg';
/** Un gimnasio: hablar con quien lo lleva. */
const gym = (title: string, mapId: string, x: number, y: number, badge: number, tm: string, name: string, more: Partial<Chapter> = {}): Chapter => ({
  title, play: (j) => j.talk(mapId, x, y), leaves: [`FLAG_BADGE0${badge}_GET`, `objeto:${tm}`],
  save: { name, at: [mapId, x, y + 1, 'up'], about: `Delante de ${title}.` }, ...more,
});

/** Rojo Fuego, de Pueblo Paleta al Casco Zafiro. */
export const CHAPTERS: readonly Chapter[] = [
  { title: 'Oak no deja salir del pueblo', play: (j) => j.step('PalletTown_Frlg', 12, 1, 'up'), leaves: ['VAR_MAP_SCENE_PALLET_TOWN_PROFESSOR_OAKS_LAB=2'] },
  { title: 'el inicial', play: (j) => j.talk(LAB, 8, 4), leaves: ['FLAG_SYS_POKEMON_GET', 'VAR_MAP_SCENE_PALLET_TOWN_PROFESSOR_OAKS_LAB=3'] },
  { title: 'el rival en el laboratorio', play: (j) => j.step(LAB, 6, 8, 'down'), leaves: ['VAR_MAP_SCENE_PALLET_TOWN_PROFESSOR_OAKS_LAB=4'] },
  { title: 'el paquete de la tienda', play: (j) => j.arrive('ViridianCity_Mart_Frlg', 4, 7), leaves: ['objeto:parcel'], save: { name: '01-pallet', at: ['PalletTown_Frlg', 12, 8, 'down'], about: 'Pueblo Paleta, tras ganar al rival: hay que ir a la tienda de Ciudad Verde.' } },
  { title: 'la Pokédex', play: (j) => j.talk(LAB, 6, 3), leaves: ['FLAG_SYS_POKEDEX_GET', 'objeto:poke_ball'] },
  { title: 'el mapa', play: (j) => j.talk('PalletTown_RivalsHouse_Frlg', 5, 4), leaves: ['objeto:town_map'] },
  { title: 'el anciano enseña a capturar', play: (j) => j.step('ViridianCity_Frlg', 20, 8, 'up'), leaves: ['VAR_MAP_SCENE_VIRIDIAN_CITY_OLD_MAN=2', 'objeto:teachy_tv'], save: { name: '02-viridian', at: ['ViridianCity_Frlg', 24, 27, 'up'], about: 'Ciudad Verde, con la Pokédex (el anciano ya deja pasar).' } },
  { title: 'el rival en la Ruta 22', play: (j) => j.step('Route22_Frlg', 33, 5, 'left'), leaves: ['VAR_MAP_SCENE_ROUTE22=2'] },
  gym('Brock', 'PewterCity_Gym_Frlg', 6, 5, 1, 'tm_rock_tomb', '03-gym-brock'),
  { title: 'las Zapatillas de Correr', play: (j) => j.step('PewterCity_Frlg', 46, 22, 'right'), leaves: ['FLAG_SYS_B_DASH'] },
  { title: 'el fósil del Monte Moon', play: async (j) => { await j.step('MtMoon_B2F_Frlg', 14, 11, 'up'); await j.talk('MtMoon_B2F_Frlg', 13, 7); }, leaves: ['FLAG_GOT_FOSSIL_FROM_MT_MOON', 'objeto:dome_fossil'], save: { name: '04-mt-moon-fossils', at: ['MtMoon_B2F_Frlg', 14, 13, 'up'], about: 'Monte Moon, antes de Miguel y los fósiles.' } },
  { title: 'el rival en Ciudad Celeste', play: (j) => j.step('CeruleanCity_Frlg', 23, 6, 'up'), leaves: ['VAR_MAP_SCENE_CERULEAN_CITY_RIVAL=1'], save: { name: '05-cerulean', at: ['CeruleanCity_Frlg', 23, 10, 'up'], about: 'Ciudad Celeste, un poco antes del rival.' } },
  { title: 'el Puente Pepita', play: (j) => j.step('Route24_Frlg', 11, 15, 'up'), leaves: ['VAR_MAP_SCENE_ROUTE24=1', 'objeto:nugget'] },
  { title: 'Bill', play: async (j) => { await j.talk('Route25_SeaCottage_Frlg', 10, 6); await j.game.goTo(4, 6); await j.game.walk('up'); await j.game.send({ type: 'player.interact' }); await j.talk('Route25_SeaCottage_Frlg', 7, 5); }, leaves: ['objeto:ss_ticket', 'FLAG_SYS_PC_LANETTE'] },
  gym('Misty', 'CeruleanCity_Gym_Frlg', 8, 6, 2, 'tm_water_pulse', '06-gym-misty'),
  { title: 'el recluta de la casa robada', play: (j) => j.step('CeruleanCity_Frlg', 33, 5, 'up'), leaves: ['FLAG_GOT_TM28_FROM_ROCKET', 'objeto:tm_dig'] },
  { title: 'el club de fans', play: (j) => j.talk('VermilionCity_PokemonFanClub_Frlg', 5, 4), leaves: ['objeto:bike_voucher'] },
  { title: 'el S.S. Anne: el rival y el capitán', play: async (j) => { await j.step('SSAnne_2F_Corridor_Frlg', 31, 6, 'up'); await j.talk('SSAnne_CaptainsOffice_Frlg', 5, 4); }, leaves: ['VAR_MAP_SCENE_S_S_ANNE_2F_CORRIDOR=1', 'objeto:hm_cut'], save: { name: '07-vermilion', at: ['VermilionCity_Frlg', 23, 30, 'down'], about: 'Ciudad Carmín, delante del S.S. Anne con el billete.' } },
  { title: 'el barco zarpa', play: async (j) => { await j.arrive('SSAnne_Exterior_Frlg', 32, 7); await j.game.goTo(32, 5); await j.game.walk('up'); }, leaves: ['VAR_MAP_SCENE_VERMILION_CITY=3'] },
  gym('Lt. Surge', 'VermilionCity_Gym_Frlg', 5, 2, 3, 'tm_shock_wave', '08-gym-surge', {
    // Primero, los interruptores de los cubos: cada visita los cambia de sitio.
    play: async (j) => {
      await j.arrive('VermilionCity_Gym_Frlg', 5, 18);
      for (let can = 0; can < 200 && !j.has('FLAG_FOUND_BOTH_VERMILION_GYM_SWITCHES'); can++) {
        await j.game.goTo(1 + (can % 5) * 2, 11 + (Math.floor(can / 5) % 3) * 2);
        await j.game.walk('up');
        await j.game.send({ type: 'player.interact' });
      }
      await j.talk('VermilionCity_Gym_Frlg', 5, 2);
    },
    leaves: ['FLAG_FOUND_BOTH_VERMILION_GYM_SWITCHES', 'FLAG_BADGE03_GET', 'objeto:tm_shock_wave'],
    save: { name: '08-gym-surge', at: ['VermilionCity_Gym_Frlg', 5, 18, 'up'], about: 'Gimnasio de Ciudad Carmín, a la entrada (con los cubos por mirar).' },
  }),
  { title: 'la bicicleta', play: (j) => j.talk('CeruleanCity_BikeShop_Frlg', 9, 3, 'left'), leaves: ['FLAG_GOT_BICYCLE', 'objeto:bicycle'] },
  { title: 'el Escondite Rocket', play: async (j) => {
    await j.talk('CeladonCity_GameCorner_Frlg', 11, 2);
    await j.talk('CeladonCity_GameCorner_Frlg', 11, 1);
    await j.talk('RocketHideout_B4F_Frlg', 4, 2);
    await j.talk('RocketHideout_B4F_Frlg', 3, 2);
    await j.talk('RocketHideout_B4F_Frlg', 19, 4);
    await j.talk('RocketHideout_B4F_Frlg', 20, 5);
  }, leaves: ['FLAG_OPENED_ROCKET_HIDEOUT', 'objeto:lift_key', 'objeto:silph_scope'], save: { name: '09-celadon', at: ['CeladonCity_GameCorner_Frlg', 10, 12, 'up'], about: 'Casino de Ciudad Azulona, antes de encontrar el Escondite Rocket.' } },
  { title: 'el té', play: (j) => j.talk('CeladonCity_Condominiums_1F_Frlg', 2, 9), leaves: ['objeto:tea'] },
  gym('Erika', 'CeladonCity_Gym_Frlg', 6, 4, 4, 'tm_giga_drain', '10-gym-erika'),
  { title: 'la Torre Pokémon', play: async (j) => {
    await j.step('PokemonTower_2F_Frlg', 16, 6, 'left');
    await j.step('PokemonTower_6F_Frlg', 11, 15, 'down');
    for (const [x, y] of [[9, 10], [13, 8], [9, 6], [11, 4]] as const) await j.talk('PokemonTower_7F_Frlg', x, y);
    await j.talk('LavenderTown_VolunteerPokemonHouse_Frlg', 3, 3);
  }, leaves: ['VAR_MAP_SCENE_POKEMON_TOWER_2F=1', 'VAR_MAP_SCENE_POKEMON_TOWER_6F=1', 'objeto:poke_flute'], save: { name: '11-pokemon-tower', at: ['PokemonTower_2F_Frlg', 17, 9, 'up'], about: 'Torre Pokémon, antes del rival, con el Scope Silph.' } },
  { title: 'Snorlax', play: (j) => j.talk('Route12_Frlg', 14, 70), leaves: ['FLAG_HIDE_ROUTE_12_SNORLAX'] },
  { title: 'el té para los guardias', play: (j) => j.step('Route5_SouthEntrance_Frlg', 4, 5, 'down'), leaves: ['VAR_MAP_SCENE_ROUTE5_ROUTE6_ROUTE7_ROUTE8_GATES=1'] },
  gym('Koga', 'FuchsiaCity_Gym_Frlg', 7, 13, 5, 'tm_toxic', '12-gym-koga'),
  { title: 'la Zona Safari: Surf y Fuerza', play: async (j) => { await j.talk('SafariZone_SecretHouse_Frlg', 6, 5); await j.talk('SafariZone_West_Frlg', 28, 14); await j.talk('FuchsiaCity_WardensHouse_Frlg', 3, 5); }, leaves: ['objeto:hm_surf', 'objeto:hm_strength'] },
  { title: 'Silph S.A.', play: async (j) => { await j.step('SilphCo_7F_Frlg', 2, 5, 'up'); await j.step('SilphCo_11F_Frlg', 6, 15, 'up'); await j.talk('SilphCo_11F_Frlg', 9, 9); }, leaves: ['VAR_MAP_SCENE_SILPH_CO_7F=1', 'VAR_MAP_SCENE_SILPH_CO_11F=1', 'objeto:master_ball'], save: { name: '13-silph-co', at: ['SilphCo_11F_Frlg', 6, 18, 'up'], about: 'Silph S.A., planta 11, antes de Giovanni.' } },
  gym('Sabrina', 'SaffronCity_Gym_Frlg', 14, 11, 6, 'tm_calm_mind', '14-gym-sabrina'),
  { title: 'la Llave Secreta', play: (j) => j.talk('PokemonMansion_B1F_Frlg', 5, 7), leaves: ['objeto:secret_key'] },
  gym('Blaine', 'CinnabarIsland_Gym_Frlg', 5, 4, 7, 'tm_fire_blast', '15-gym-blaine'),
  { title: 'con Bill a la Isla Prima', play: (j) => j.arrive('CinnabarIsland_Frlg', 20, 5, 'down'), leaves: ['VAR_MAP_SCENE_CINNABAR_ISLAND=2', 'objeto:tri_pass', 'objeto:meteorite'] },
  { title: 'los moteros de la Isla Tera', play: async (j) => {
    await j.arrive(JOYFUL, 5, 7);
    await j.talk(JOYFUL, 5, 5);
    await j.arrive('ThreeIsland_Frlg', 8, 30);
    await j.game.goTo(8, 27);
    await j.game.goTo(8, 26);
    await j.game.walk('up');
  }, leaves: ['VAR_MAP_SCENE_THREE_ISLAND=4'], save: { name: '16-one-island', at: [CELIO, 9, 8, 'down'], about: 'Isla Prima, con el Tri-Ticket y el meteorito de Celio.' } },
  { title: 'Lostelle y el meteorito', play: async (j) => { await j.talk('ThreeIsland_BerryForest_Frlg', 4, 8); await j.talk(JOYFUL, 5, 5); }, leaves: ['FLAG_RESCUED_LOSTELLE', 'objeto:moon_stone'] },
  { title: 'Celio acaba y se vuelve a Kanto', play: async (j) => { await j.arrive('ThreeIsland_Port_Frlg', 12, 8, 'down'); await j.step(CELIO, 12, 7, 'left'); }, leaves: ['FLAG_SEVII_DETOUR_FINISHED', 'VAR_MAP_SCENE_ONE_ISLAND_POKEMON_CENTER_1F=3'] },
  gym('Giovanni', 'ViridianCity_Gym_Frlg', 2, 2, 8, 'tm_earthquake', '17-gym-giovanni'),
  { title: 'el rival, camino de la Liga', play: (j) => j.step('Route22_Frlg', 33, 5, 'left'), leaves: ['VAR_MAP_SCENE_ROUTE22=4'] },
  { title: 'el Alto Mando', play: async (j) => {
    for (const [room, y] of [['Loreleis', 5], ['Brunos', 5], ['Agathas', 5], ['Lances', 8]] as const) {
      j.strengthen();
      await j.arrive(`PokemonLeague_${room}Room_Frlg`, 6, y + 4);
      await j.talk(`PokemonLeague_${room}Room_Frlg`, 6, y);
    }
  }, leaves: ['VAR_MAP_SCENE_POKEMON_LEAGUE=4'], save: { name: '18-elite-four', at: ['IndigoPlateau_PokemonCenter_1F_Frlg', 5, 5, 'up'], about: 'Meseta Añil, delante de la puerta del Alto Mando.' } },
  { title: 'el Campeón, el Salón de la Fama y los créditos', play: async (j) => { await j.arrive('PokemonLeague_ChampionsRoom_Frlg', 6, 18); if (j.game.over) await j.afterCredits(); }, leaves: ['FLAG_SYS_GAME_CLEAR'] },
  { title: 'la Pokédex Nacional', play: async (j) => {
    const player = j.game.app.session.requirePlayer();
    const caught = [...(await dataWith({}, KANTO).getAllSpecies()).keys()].slice(0, 300);
    j.game.app.session.player = player.with({ pokedex: { ...player.data.pokedex, seen: caught, caught } });
    await j.talk(LAB, 6, 3);
  }, leaves: ['VAR_MAP_SCENE_PALLET_TOWN_OAK=3', 'VAR_MAP_SCENE_PALLET_TOWN_PROFESSOR_OAKS_LAB=8'], save: { name: '19-champion', at: ['PalletTown_Frlg', 16, 15, 'up'], about: 'Tras los créditos, delante del laboratorio: Oak da la Pokédex Nacional con 60 capturados.' } },
  { title: 'el Rubí del Monte Ascuas', play: async (j) => { await j.talk(CELIO, 15, 6); await j.step('MtEmber_Exterior_Frlg', 38, 43, 'up'); await j.talk('MtEmber_Exterior_Frlg', 41, 40); await j.talk('MtEmber_RubyPath_B5F_Frlg', 7, 7); await j.talk(CELIO, 15, 6); }, leaves: ['FLAG_GOT_RUBY', 'objeto:rainbow_pass'] },
  { title: 'Lorelei en la Cueva Glacial', play: (j) => j.step('FourIsland_IcefallCave_Back_Frlg', 12, 18, 'up'), leaves: ['FLAG_HIDE_ICEFALL_CAVE_ROCKETS'], save: { name: '20-four-island', at: ['FourIsland_IcefallCave_Back_Frlg', 12, 21, 'up'], about: 'Cueva Glacial, antes de Lorelei y los Rocket.' } },
  { title: 'el Zafiro robado', play: (j) => j.talk('SixIsland_DottedHole_SapphireRoom_Frlg', 7, 7), leaves: ['FLAG_LEARNED_YES_NAH_CHANSEY'] },
  { title: 'el Almacén Rocket', play: async (j) => {
    await j.talk('FiveIsland_Meadow_Frlg', 12, 21);
    await j.talk('FiveIsland_RocketWarehouse_Frlg', 27, 16);
    await j.talk('FiveIsland_RocketWarehouse_Frlg', 25, 11, 'left');
    await j.talk('FiveIsland_RocketWarehouse_Frlg', 25, 11, 'left');
  }, leaves: ['FLAG_UNLOCKED_ROCKET_WAREHOUSE'], save: { name: '21-rocket-warehouse', at: ['FiveIsland_Meadow_Frlg', 12, 23, 'up'], about: 'Isla Penta, delante del Almacén Rocket con las dos contraseñas.' } },
];
