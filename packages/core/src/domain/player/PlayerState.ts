import type { PokedexView } from '../pokedex/PokedexList';
import type { ContestWinner } from '../contest/ContestWinner';
import type { Pokeblock, PokeblockFeeder } from '../pokeblock/Pokeblock';
import type { RotatingNpcState } from '../npc/RotatingNpc';
import type { RematchState } from '../trainer/Rematch';
import type { MailMessage } from '../items/Mail';
import type { InterviewersState } from '../tv/Interviewers';
import type { TrendyPhrase } from '../easychat/TrendyPhrase';
import type { TvShow } from '../tv/TvShow';
import type { Direction } from '../world/Direction';
import { TilePosition, type TilePositionData } from '../world/TilePosition';
import type { MapId } from '../world/WorldMap';
import { Inventory, type InventoryData, type ItemStack } from '../items/Inventory';
import { MAX_PARTY_SIZE, PokemonInstance, type PokemonData } from '../pokemon/PokemonInstance';
import type { SpeciesId } from '../pokemon/Species';
import type { Fusions } from '../pokemon/Fusion';
import type { BerryTrees } from '../berries/BerryTree';
import type { WaldaState } from '../storage/Wallpaper';
import { err, ok, domainError, type Result } from '../../shared/Result';
import type { DaycareData } from '../breeding/Daycare';
import type { PlacedDecoration, SecretBaseState } from '../secretbase/SecretBase';

/** Estadísticas de partida que lleva el motor (como gSaveBlock1Ptr->gameStats). */
/** Un Pokémon del Salón de la Fama (struct HallofFameMon). */
export interface HallOfFameMon {
  readonly speciesId: SpeciesId;
  readonly level: number;
  /** El mote (null: el nombre de la especie). */
  readonly nickname: string | null;
  readonly personality: number;
  /** ID del entrenador original (los 16 bits bajos se muestran). */
  readonly otId: number;
  readonly shiny: boolean;
  readonly isEgg: boolean;
  /** El género (el original lo saca de la personalidad al dibujarlo). */
  readonly gender?: 'male' | 'female' | 'genderless';
}

/** Un equipo del Salón de la Fama (struct HallofFameTeam). */
export interface HallOfFameTeam {
  readonly mons: readonly HallOfFameMon[];
}

export type GameStat = 'steps' | 'total_battles' | 'wild_battles' | 'trainer_battles' | 'pokemon_captures' | (string & {});

/** Cómo se mueve el jugador; las bicis son las del juego (Carrera y Acrobática). */
export type MovementMode = 'walk' | 'run' | 'mach_bike' | 'acro_bike' | 'surf' | 'underwater';

/** ¿Va en una de las dos bicis? */
export const isOnBike = (mode: MovementMode): boolean => mode === 'mach_bike' || mode === 'acro_bike';

export interface PlayerLocation {
  readonly mapId: MapId;
  readonly position: TilePositionData;
  readonly facing: Direction;
}

/** Snapshot serializable de todo el progreso del jugador. */
/** La dama de Lilycove: 0 preguntas, 1 favores, 2 concursos (LILYCOVE_LADY_*); estados 0 lista, 1 hecho, 2 premio. */
export interface LadyState {
  readonly id: number;
  readonly favor?: {
    readonly state: number;
    readonly favorId: number;
    readonly bestItem: string;
    readonly itemId: string | null;
    readonly playerName: string;
    readonly likedItem: boolean;
    readonly numItemsGiven: number;
  };
  readonly quiz?: {
    readonly state: number;
    readonly question: readonly number[];
    readonly correctAnswer: number;
    readonly playerAnswer: number;
    readonly prize: string | null;
    readonly questionId: number;
    readonly prevQuestionId: number;
    readonly playerName: string;
    readonly playerTrainerId: number;
    readonly waitingForChallenger: boolean;
  };
  /** La de concursos (LadyContest): la categoría, los Pokécubos que le dieron y quién dio el de más brillo. */
  readonly contest?: {
    readonly givenPokeblock: boolean;
    readonly playerName: string;
    readonly numGoodPokeblocksGiven: number;
    readonly numOtherPokeblocksGiven: number;
    readonly maxSheen: number;
    readonly category: number;
  };
}

export interface PlayerStateData {
  readonly name: string;
  readonly gender: 'male' | 'female';
  readonly trainerId: number;
  /** Cómo se llama el rival, si el juego deja ponerle nombre. */
  readonly rivalName?: string;
  readonly location: PlayerLocation;
  readonly movementMode: MovementMode;
  readonly party: readonly PokemonData[];
  /** Cajas del PC de almacenamiento (14 de 30 en el original), sin huecos. */
  /** Huecos de cada caja (null = vacío; sin los vacíos del final). */
  readonly boxes: readonly (readonly (PokemonData | null)[])[];
  /** Caja abierta por última vez: ahí van las capturas con el equipo lleno. */
  readonly currentBox?: number;
  readonly boxNames?: readonly string[];
  /** Fondo de cada caja (id de WallpaperRules; sin valor = el de por defecto). */
  readonly boxWallpapers?: readonly number[];
  /** El ánimo del Pokémon que lo sigue (MON_DATA_MOOD), de −127 a 127. Con otro Pokémon detrás, vuelve a cero. */
  readonly followerMood?: { readonly uid: string; readonly value: number };
  /** Los accesorios y los fondos para vestir a los Pokémon. */
  readonly wardrobe?: import('../fashion/Wardrobe').WardrobeState;
  /** La voz que ha aprendido un Pokémon: grita con ella (SAVE_CHATOT). */
  readonly voiceCry?: import('../audio/VoiceCry').VoiceCry;
  /** Los fondos de caja de regalo que tiene (WallpaperRules.bonus). */
  readonly bonusWallpapers?: readonly number[];
  /** Frase de Walda y el fondo que ha dado (walda_phrase.c). */
  readonly walda?: WaldaState;
  /** Árboles de bayas por número de árbol (BERRY_TREE_*). */
  readonly berryTrees?: BerryTrees;
  /** Último momento (reloj de la aplicación, ms) en que crecieron los árboles. */
  readonly berryClockMs?: number;
  /** Objetos guardados en el PC del jugador. */
  readonly pcItems?: readonly ItemStack[];
  /** Los Pokémon unidos a otro en una fusión, por hueco (gPokemonStorage.fusions). */
  readonly fusions?: Fusions;
  readonly inventory: InventoryData;
  readonly money: number;
  /** FLAG_* activados. */
  readonly flags: readonly string[];
  /** VAR_* con su valor. */
  readonly vars: Readonly<Record<string, number>>;
  readonly pokedex: {
    readonly seen: readonly SpeciesId[];
    readonly caught: readonly SpeciesId[];
    /** El modo y el orden con que se cerró la Pokédex (gSaveBlock2Ptr->pokedex.mode y .order). */
    readonly view?: PokedexView;
  };
  /** El mapa del POKéNAV se quedó ampliado. */
  readonly regionMapZoomed?: boolean;
  readonly badges: readonly string[];
  readonly repelStepsLeft: number;
  /** De qué son esos pasos (el bit REPEL_LURE_MASK de VAR_REPEL_STEP_COUNT): sin él, de un repelente. */
  readonly lastSpray?: 'repel' | 'lure';
  /** Con `items.lastSprayVariable`: cuál fue el último, para ofrecerlo el primero. */
  readonly lastSprayItem?: string;
  readonly playTimeMs: number;
  /** La hora del mundo, si corre solo mientras se juega (`clock.playTime`). */
  readonly worldClockMs?: number;
  /** Lugar de curación (HEAL_LOCATION_*) al que se vuelve tras perder; lo fija setrespawn. */
  readonly respawn?: string;
  /** Récords de minijuegos (p. ej. `pokemonJump.jumpsInRow`); los que faltan valen 0. */
  readonly minigameRecords?: Readonly<Record<string, number>>;
  /** El DexNav: la cadena, el registrado y los niveles de búsqueda. */
  readonly dexNav?: import('../dexnav/DexNav').DexNavData;
  /** El personaje que acompaña al jugador (gSaveBlock3Ptr->NPCfollower). */
  readonly npcFollower?: import('../world/Follower').NpcFollowerData | null;
  /** Pokémon errantes (gSaveBlock1Ptr->roamer). */
  readonly roamers?: readonly import('../world/Roamer').RoamerData[];
  /** El Frente Batalla (gSaveBlock2Ptr->frontier). */
  readonly frontier?: import('../frontier/Frontier').FrontierState;
  /** El combate de una instalación que ha pedido guardar, para verlo en el Pase (RecordedBattleSave). */
  readonly battleRecord?: import('../battle/BattleRecord').BattleRecord;
  /** El reto de la Colina Entrenador y sus mejores tiempos (trainer_hill.c). */
  readonly trainerHill?: import('../trainerhill/TrainerHill').TrainerHillState;
  /** Los retos de la Torre Entrenador (trainer_tower.c). */
  readonly trainerTower?: import('../trainertower/TrainerTower').TrainerTowerState;
  /** Salón de la Fama (hall_of_fame.c): los equipos campeones, del más antiguo al más reciente. */
  readonly hallOfFame?: readonly HallOfFameTeam[];
  /** Salida de Excavar / Cuerda Huida: delante de la última entrada desde el exterior (escapeWarp). */
  readonly escape?: { readonly mapId: string; readonly x: number; readonly y: number };
  /** Estadísticas de partida (GAME_STAT_*): pasos, combates, capturas… */
  readonly stats?: Readonly<Record<string, number>>;
  /** Sistema de frases: perfil, palabras de moda desbloqueadas y respuesta del cuestionario. */
  readonly easyChat?: {
    readonly profile?: readonly number[];
    readonly trendyUnlocked?: readonly number[];
    readonly questionnaire?: readonly number[];
  };
  /** Frases de moda (la primera es la actual). */
  readonly trendyPhrases?: readonly TrendyPhrase[];
  /** Programas de televisión guardados. */
  readonly tv?: {
    readonly shows?: readonly TvShow[];
    /** Las noticias Pokémon (gSaveBlock1Ptr->pokeNews). */
    readonly pokeNews?: readonly import('../tv/TvNews').PokeNews[];
    /** El brote masivo en curso (gSaveBlock1Ptr->outbreak*). */
    readonly outbreak?: import('../tv/TvNews').ActiveOutbreak | null;
  };
  /** Día (desde 1970) en que empezó a contar el reloj del juego (gLocalTime.days = 0). */
  readonly clockStartDay?: number;
  /** Último día (desde 1970) en que se aplicaron los sucesos diarios. */
  readonly lastDailyUpdate?: number;
  /** gSaveBlock1Ptr->weatherCycleStage: avanza uno por día (UpdateWeatherPerDay) y elige el tiempo de los ciclos. */
  readonly weatherCycleStage?: number;
  /** En la Zona Safari: bolas y pasos que quedan (gNumSafariBalls, gSafariZoneStepCounter), capturas y Pokécubos usados. */
  readonly safari?: {
    /** En cuál está, si el juego tiene varias (sActiveSafari). */
    readonly zone?: number;
    readonly balls: number;
    readonly steps: number;
    readonly caught: number;
    readonly pokeblocksUsed: number;
    /** sPokeblockFeeders: los comederos con un Pokécubo puesto (se vacían al entrar y salir). */
    readonly feeders?: readonly PokeblockFeeder[];
  };
  /** El concurso de capturas en marcha (`GameConfig.catchContest`). */
  readonly catchContest?: import('../catchContest/CatchContest').CatchContestState;
  /** gSaveBlock1Ptr->berryBlenderRecords: la velocidad máxima (RPM × 100) con 2, 3 y 4 jugadores. */
  readonly blenderRecords?: readonly number[];
  /** Estuche de Pokécubos (gSaveBlock1Ptr->pokeblocks; se llena con la licuadora, FASE 20). */
  readonly pokeblocks?: readonly Pokeblock[];
  /**
   * Cuadros de los ganadores (gSaveBlock1Ptr->contestWinners, 13 huecos: 8 del salón de concursos y 5 del museo, uno
   * por categoría). Sin guardar, los del salón son los de gDefaultContestWinners.
   */
  readonly contestWinners?: readonly (ContestWinner | null)[];
  /** La dama de Lilycove (gSaveBlock1Ptr->lady): su tipo y el estado de su favor o su concurso de preguntas. */
  readonly lady?: LadyState;
  /** El personaje que cambia de papel (`RotatingNpc`). */
  readonly rotatingNpc?: RotatingNpcState;
  /** Destino de los warps MAP_DYNAMIC (setdynamicwarp): mapa (MAP_*) y warp o casilla. */
  readonly dynamicWarp?: { readonly mapConstant: string; readonly warpId: number | null; readonly x: number | null; readonly y: number | null };
  /** Objeto clave registrado (botón SELECT). */
  readonly registeredItem?: string | null;
  /** Los árboles de frutos de los que ya se ha cogido hoy (gSaveBlock3Ptr->apricornTrees). */
  readonly pickedTrees?: readonly number[];
  /** Polvo de bayas (del Machaca Bayas) y mejores velocidades por número de jugadores (2..5). */
  readonly berryPowder?: number;
  /** Revanchas de entrenadores: quién la quiere y el contador de pasos (trainerRematches). */
  readonly rematch?: RematchState;
  /** La batería del Buscapelea y su búsqueda. */
  readonly vsSeeker?: { readonly battery: number; readonly searching: number | null };
  /** Lo que sabe de los famosos (`GameConfig.dossier`), por persona. */
  readonly dossier?: Readonly<Record<string, import('./Dossier').DossierEntry>>;
  /** Las fotos de su álbum (`GameConfig.photos`). */
  readonly photos?: readonly import('../photos/Photos').Photo[];
  /** Sus sellos y sus cápsulas (`GameConfig.seals`). */
  readonly sealCase?: import('../seals/Seals').SealCase;
  /** Cómo ha montado su Zona Safari (`GameConfig.safari.areas`). */
  readonly safariAreas?: import('../safari/SafariAreas').SafariAreasState;
  /** Lo suyo de las competiciones de Pokémon (`athletics`) y la batidora de zumo. */
  readonly athletics?: import('../athletics/AthleticsRules').AthleticsState;
  readonly juice?: import('../athletics/Juice').JuiceBlender;
  /** Las letras de Unown que ha tenido (0, la A; 26, el !; 27, el ?). */
  readonly unownLetters?: readonly number[];
  /** Lo último que se ha hecho, para contarlo al continuar (`GameConfig.recap`), de lo más antiguo a lo más reciente. */
  readonly recap?: readonly import('../recap/Recap').RecapScene[];
  /** Lleva puesto el Zahorí (`dowsing.flag`). */
  readonly dowsing?: boolean;
  /** Objetos conseguidos alguna vez, si su descripción sale solo la primera (`items.showDescription`). */
  readonly knownItems?: readonly string[];
  /** BUZÓN del PC: las cartas guardadas con su mensaje. */
  readonly mailbox?: readonly MailMessage[];
  /** Los reporteros de la televisión (Gabby y Ty): entrevistas y su programa. */
  readonly interviewers?: InterviewersState;
  readonly berryCrushRecords?: readonly number[];
  /** Fichas del Casino (COINS; como mucho config.maxCoins). */
  readonly coins?: number;
  /** Adornos que tiene el jugador (ids de decorations.json; se repiten si hay varios). */
  readonly decorations?: readonly string[];
  /** Su base secreta (null o ausente: no tiene). */
  readonly secretBase?: SecretBaseState | null;
  /** Adornos puestos en su habitación (muñecos y cojines; DECOR_MAX_PLAYERS_HOUSE). */
  readonly roomDecorations?: readonly PlacedDecoration[];
  /** Guardería de la Ruta 117 (daycare.c): los Pokémon que hay y el contador del ciclo de huevo. */
  readonly daycare?: DaycareData;
  /** La guardería de uno solo (route5DayCareMon). */
  readonly singleDaycare?: DaycareData;
}

/** Agregado raíz del progreso del jugador (inmutable). */
export class PlayerState {
  private constructor(readonly data: PlayerStateData) {}

  /** El jugador de una partida. Falla si su equipo tiene más de seis. */
  static fromJSON(data: PlayerStateData): PlayerState {
    if (data.party.length > MAX_PARTY_SIZE) {
      throw new RangeError(`El equipo no puede superar ${MAX_PARTY_SIZE} Pokémon`);
    }
    return new PlayerState(migrateLegacyFields(data));
  }

  /** La casilla en la que está. */
  get position(): TilePosition {
    return TilePosition.fromJSON(this.data.location.position);
  }
  /** El mapa en el que está. */
  get mapId(): MapId {
    return this.data.location.mapId;
  }
  /** Hacia dónde mira. */
  get facing(): Direction {
    return this.data.location.facing;
  }
  /** Su equipo, ya como Pokémon con sus reglas. */
  get party(): readonly PokemonInstance[] {
    return this.data.party.map((p) => PokemonInstance.create(p));
  }
  /** Su mochila. */
  get inventory(): Inventory {
    return Inventory.fromJSON(this.data.inventory);
  }

  /** El primero del equipo que puede combatir (los huevos no). */
  firstAblePokemon(): PokemonInstance | undefined {
    // Los huevos no combaten.
    return this.party.find((p) => !p.isFainted && !p.data.isEgg);
  }

  /** ¿Se ha quedado sin Pokémon que puedan combatir? */
  isWhitedOut(): boolean {
    return this.party.every((p) => p.isFainted || p.data.isEgg);
  }

  /** Lo pone en otra casilla, quizá de otro mapa. */
  moveTo(mapId: MapId, position: TilePosition, facing: Direction): PlayerState {
    return this.with({ location: { mapId, position: position.toJSON(), facing } });
  }

  /** Lo gira. */
  face(facing: Direction): PlayerState {
    return this.with({ location: { ...this.data.location, facing } });
  }

  /** Le cambia el equipo. Falla con más de seis. */
  withParty(party: readonly PokemonInstance[]): Result<PlayerState> {
    if (party.length > MAX_PARTY_SIZE) {
      return err(domainError('party.full', `El equipo no puede superar ${MAX_PARTY_SIZE} Pokémon`));
    }
    return ok(this.with({ party: party.map((p) => p.toJSON()) }));
  }

  /** Le cambia la mochila. */
  withInventory(inventory: Inventory): PlayerState {
    return this.with({ inventory: inventory.toJSON() });
  }

  /** ¿Tiene puesta esa flag? (FlagGet). */
  hasFlag(flag: string): boolean {
    return this.data.flags.includes(flag);
  }

  /** Pone una flag (FlagSet). */
  setFlag(flag: string): PlayerState {
    return this.hasFlag(flag) ? this : this.with({ flags: [...this.data.flags, flag] });
  }

  /** Quita una flag (FlagClear). */
  clearFlag(flag: string): PlayerState {
    return this.hasFlag(flag) ? this.with({ flags: this.data.flags.filter((f) => f !== flag) }) : this;
  }

  /** Una de las estadísticas de la partida, como los pasos dados (GetGameStat). */
  stat(name: GameStat): number {
    return this.data.stats?.[name] ?? 0;
  }

  /** Le suma a una estadística de la partida (IncrementGameStat). */
  incrementStat(name: GameStat, by = 1): PlayerState {
    return this.with({ stats: { ...this.data.stats, [name]: this.stat(name) + by } });
  }

  /** El valor de una variable del juego; 0 si no se ha tocado (VarGet). */
  getVar(name: string): number {
    return this.data.vars[name] ?? 0;
  }

  /** Le da valor a una variable del juego (VarSet). */
  setVar(name: string, value: number): PlayerState {
    return this.with({ vars: { ...this.data.vars, [name]: value } });
  }

  /** Otro jugador igual con esos datos cambiados. */
  with(patch: Partial<PlayerStateData>): PlayerState {
    return PlayerState.fromJSON({ ...this.data, ...patch });
  }

  /** Otro jugador con esos datos y ninguno más: para quitar los que son opcionales. */
  keep(data: PlayerStateData): PlayerState {
    return PlayerState.fromJSON(data);
  }

  /** Los datos, para guardarlos. */
  toJSON(): PlayerStateData {
    return this.data;
  }
}

/** Los campos que cambiaron de nombre al generalizarlos: el de las partidas antiguas y el de ahora. */
const RENAMED = { oldMan: 'rotatingNpc', dewfordTrends: 'trendyPhrases', lilycoveLady: 'lady' } as const;

/**
 * Una partida guardada con los nombres antiguos, con los de ahora. Si estuviera un campo con los dos, vale el nuevo.
 * @returns La misma si no tenía ninguno.
 */
export const migrateLegacyFields = (data: PlayerStateData): PlayerStateData => {
  const old = data as unknown as Record<string, unknown>;
  const found = Object.entries(RENAMED).filter(([before]) => old[before] !== undefined);
  if (found.length === 0) return data;
  const next = { ...old };
  for (const [before, now] of found) {
    next[now] ??= old[before];
    delete next[before];
  }
  return next as unknown as PlayerStateData;
};
