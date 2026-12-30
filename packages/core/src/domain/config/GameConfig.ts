import type { Trainer } from '../trainer/Trainer';
import type { CoachTexts } from '../services/BattleEngine';
import type { BattleTransitionConfig } from '../battle/BattleTransition';
import type { FormItemRules } from '../pokemon/Fusion';
import type { GimmickKind } from '../battle/BattleTypes';
import type { Direction } from '../world/Direction';
import type { SpecialAction } from '../scripting/SpecialActions';
import type { RematchConfig } from '../trainer/Rematch';
import type { MailConfig } from '../items/Mail';
import type { FishingRules } from '../world/Fishing';
import type { MetatileChange } from '../world/WorldMap';
import type { TimesOfDay } from '../world/TimeOfDay';
import type { EasyChatRules } from '../easychat/EasyChat';
import type { SlotMachineRules } from '../gamecorner/SlotMachine';
import type { RouletteRules } from '../gamecorner/Roulette';
import type { PasswordRules } from '../passwords/Passwords';
import type { WallpaperRules } from '../storage/Wallpaper';
import type { RotatingNpcAction } from '../npc/RotatingNpc';
import type { TrendyPhraseAction } from '../easychat/TrendyPhrase';

/** Una casilla nueva: metatile y si se puede pisar. */
export interface MetatileSet {
  readonly metatile: number;
  readonly impassable: boolean;
}

/** Ver `specials.metatileRemaps`. */
export interface MetatileRemap {
  readonly area?: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
  readonly rules?: readonly { readonly from: number; readonly to: MetatileSet; readonly ifAbove?: number; readonly elseTo?: MetatileSet }[];
  /** Casillas que se ponen siempre (todas a `set`). */
  readonly fixed?: { readonly coords: readonly { readonly x: number; readonly y: number }[]; readonly set: MetatileSet };
  readonly select?: { readonly variable: string; readonly coords: readonly { readonly x: number; readonly y: number }[]; readonly selected: number; readonly other: number };
}

/** Intercambio con un personaje (sIngameTrades de src/data/trade.h). */
export interface InGameTrade {
  readonly nickname: string;
  readonly species: string;
  readonly ivs: { readonly hp: number; readonly attack: number; readonly defense: number; readonly speed: number; readonly spAttack: number; readonly spDefense: number };
  readonly abilityNum: number;
  readonly otId: number;
  readonly otName: string;
  readonly personality: number;
  readonly heldItem: string | null;
  /** Si trae una carta, la clave de lo que dice. */
  readonly letter?: string;
  readonly conditions: readonly number[];
  readonly sheen: number;
  readonly requestedSpecies: string;
}

/** Un valor distinto según el género del jugador. */
export interface GenderedText {
  readonly male: string;
  readonly female: string;
}

/** Opción de un menú de special: se muestra solo si `flag` está activa y/o `unlessFlag` no lo está. */
export interface MenuOptionConfig {
  /** Texto (o una clave gText_* de los textos del juego); admite {PLAYER}. */
  readonly text: string;
  readonly flag?: string;
  readonly unlessFlag?: string;
  /** Solo si se lleva este objeto en la mochila. */
  readonly item?: string;
  /** Solo si la variable vale esto (gSpecialVar_0x8004 en CreateLilycoveSSTidalMultichoice). */
  readonly whenVar?: { readonly name: string; readonly value: number };
  /** Lo que devuelve en VAR_RESULT al elegirla (sin poner, su posición en el menú). */
  readonly value?: number;
  /** Flag que se pone al mostrarla (FLAG_SHOWN_EON_TICKET…). */
  readonly setFlag?: string;
}

/** Scripts comunes que lanza el motor al interactuar con el agua (vacío = ninguno). */
export interface FieldScripts {
  readonly surf?: string;
  readonly waterfall?: string;
  readonly waterfallBlocked?: string;
  readonly rockClimb?: string;
  /** Con un remolino delante, navegando. */
  readonly whirlpool?: string;
  /** Con un árbol de los que se sacuden delante. */
  readonly shakeTree?: string;
  readonly defog?: string;
  readonly dive?: string;
  /** EventScript_SprayWoreOff: al acabarse el Repelente (aviso y, si quedan, usar otro). */
  readonly repelWoreOff?: string;
  /** El del veneno que debilita (o se cura) al andar, hasta la 4.ª generación. */
  readonly fieldPoison?: string;
  readonly emerge?: string;
  /** Desde el menú del equipo: cortar el árbol de delante o la hierba, romper la roca, Fuerza, Destello… */
  readonly cutTree?: string;
  readonly cutGrass?: string;
  readonly rockSmash?: string;
  readonly strength?: string;
  readonly flash?: string;
  readonly sweetScentFail?: string;
  /** El Mapa (EventScript_RegionMap) y el Enlace a la Caja (EventScript_AccessPokemonBoxLink), desde la mochila. */
  readonly townMap?: string;
  readonly boxLink?: string;
  /** El objeto que enseña una colección (`specials.collection`). */
  readonly collection?: string;
}

export interface FieldConfig {
  readonly scripts: FieldScripts;
  /** Flag que activa Fuerza (permite empujar rocas) y flag de Destello usado en el mapa. */
  readonly strengthFlag: string;
  readonly flashFlag: string;
  /** Flauta Blanca y Flauta Negra tocadas: más o menos encuentros hasta cambiar de mapa. */
  readonly fluteFlags?: { readonly up: string; readonly down: string };
  /** Flags que se borran al cambiar de mapa (exactas y por prefijo). */
  readonly clearOnMapChange: { readonly flags: readonly string[]; readonly prefixes: readonly string[] };
  /** Objetos (graphicsId) sobre los que actúa cada movimiento de campo usado desde el equipo. */
  readonly fieldMoveTargets: Readonly<Record<string, readonly string[]>>;
  /** Sonido de Destello. */
  readonly flashSound: string;
  /** Los sonidos de cruzar un remolino y de sacudir un árbol. */
  readonly whirlpoolSound?: string;
  readonly shakeTreeSound?: string;
  /** Gráficos de objetos que se pueden empujar con Fuerza. */
  readonly pushableGraphics: readonly string[];
  /** Sonido al empujar con Fuerza. */
  readonly pushSound: string;
  /** Cubos de basura con dos interruptores (SetVermilionTrashCans): cuántos y cuántos por fila. */
  readonly trashCans?: { readonly count: number; readonly columns: number };
  /** El teletransportador de una casa (AnimateTeleporterHousing y AnimateTeleporterCable): sus metatiles. */
  readonly teleporter?: {
    readonly lights: readonly number[]; readonly glow: readonly number[]; readonly idleLight: number; readonly door: number;
    readonly ball: readonly [number, number]; readonly cable: readonly [number, number];
  };
  /** Hielo fino en el que cada casilla tiene su flag y, al romperse, `fallVar` a 1 hace caer (STEP_CB_ICEFALL_CAVE). */
  readonly flaggedIce?: {
    readonly tiles: readonly { readonly x: number; readonly y: number; readonly flag: string }[]; readonly fallVar: string;
    readonly crackedMetatile: number; readonly brokenMetatile: number; readonly crackSound: string; readonly breakSound: string; readonly delayFrames: number;
  };
  /** Con ella puesta, ni cartel del sitio ni vista previa. */
  readonly hidePopupFlag?: string;
  /** Se navega por debajo de los puentes (los de encima del agua, de elevación 0, 1 o 15), y desde ellos no se sale al agua. */
  readonly surfUnderBridges?: boolean;
  /** Solo hay una bici, siempre a la misma velocidad (MovePlayerOnStandardBike). */
  readonly singleBike?: boolean;
  /** Mientras está puesta, no se puede bajar de la bici (FLAG_SYS_CYCLING_ROAD). */
  readonly cyclingRoadFlag?: string;
  /** El script de cada mueble, máquina o cartel, si no son los de `BEHAVIOR_SCRIPTS` (GetInteractedMetatileScript). */
  readonly behaviorScripts?: import('../world/TileBehavior').BehaviorScripts;
  /** Escaleras mecánicas: las tres etapas de cada trozo (SetEscalatorMetatile) y su sonido. */
  readonly escalator?: { readonly strips: readonly { readonly metatiles: readonly number[]; readonly impassable: boolean }[]; readonly sound: string };
  /** Sonidos de las escaleras que cambian de mapa, de las baldosas que llevan a otro sitio y de girar en las flechas. */
  readonly warpSounds?: { readonly stairs: string; readonly spin: string; readonly spinTile: string; readonly fall: string };
  /** Música mientras se hace Surf y nivel de oscuridad de los mapas que piden Destello. */
  readonly surfMusic: string;
  /** Las zonas que no cambian de música al ir en bici o haciendo Surf (Overworld_MusicCanOverrideMapMusic). */
  readonly ownMusicSections?: readonly string[];
  /** Los carteles en braille salen en el cuadro de diálogo, en vez de en su ventana. */
  readonly brailleInDialog?: boolean;
  /** Música partida en dos (MUS_ROUTE118 de GetCurrLocationDefaultMusic): a la izquierda de `x`, `west`; si no, `east`. */
  readonly splitMusic?: Readonly<Record<string, { readonly x: number; readonly west: string; readonly east: string }>>;
  /** Música de un lugar mientras una variable vale 0 (IsInfiltratedWeatherInstitute de GetLocationMusic). */
  readonly locationMusic?: readonly { readonly maps: readonly string[]; readonly zeroVar: string; readonly music: string }[];
  readonly darkFlashLevel: number;
  /** Destinos de Vuelo: nombre, flag de visitado y lugar de curación (HEAL_LOCATION_*) al que se llega. */
  readonly flyDestinations: readonly { readonly name: string; readonly section?: string; readonly visitedFlag: string; readonly healLocation: string; readonly femaleHealLocation?: string }[];
  /** Tipos de mapa (mapType) desde los que se puede volar o usar Teletransporte. */
  readonly flyMapTypes: readonly string[];
  /**
   * Suelo agrietado (STEP_CB_CRACKED_FLOOR de field_tasks.c): la variable que hace caer
   * (0 = caer por el agujero) y en qué agujero se convierte cada metatile agrietado.
   */
  readonly crackedFloor?: { readonly variable: string; readonly holes: Readonly<Record<string, number>>; readonly defaultHole: number };
  /**
   * Puzle de casillas giratorias (rotating_tile_puzzle.c): el primer metatile de las flechas de colores (normal y
   * de la Casa Trampa) y el ancho de fila de metatiles. Cada fila es un color: 4 flechas (derecha, abajo,
   * izquierda, arriba) y el resto de casillas.
   */
  readonly rotatingTilePuzzle?: { readonly tileStart: number; readonly trickHouseTileStart: number; readonly rowWidth: number };
  /**
   * Hielo fino (SootopolisGymIcePerStepCallback de field_tasks.c): pisar hielo fino suma 1 a `stepVar` y a los
   * `delayFrames` fotogramas lo agrieta (`crackedMetatile`, `crackSound`) y lo marca en la variable de su fila
   * (`rowVars[y]`, un bit por columna desde `left`); pisar hielo agrietado pone `stepVar` a 0 y lo rompe.
   */
  readonly thinIce?: {
    readonly stepVar: string;
    readonly crackedMetatile: number;
    readonly brokenMetatile: number;
    readonly crackSound: string;
    readonly breakSound: string;
    readonly delayFrames: number;
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
    readonly rowVars: readonly string[];
  };
  /**
   * Troncos flotantes (PacifidlogBridgePerStepCallback): los dos metatiles de cada tronco según el lado que se pisa
   * (arriba/abajo de uno vertical, izquierda/derecha de uno horizontal), flotando, medio hundidos y hundidos.
   */
  readonly logBridge?: {
    readonly floating: LogMetatiles;
    readonly half: LogMetatiles;
    readonly submerged: LogMetatiles;
    readonly sound: string;
    readonly delayFrames: number;
  };
  /** Puentes de Fortree (FortreeBridgePerStepCallback): metatile levantado -> bajado y el sonido al pisarlos. */
  readonly swayingBridge?: { readonly pairs: readonly (readonly [raised: number, lowered: number])[]; readonly sound: string };
  /** Teletransporte que conserva los objetos (DoMossdeepGymWarp): sonido al irse y al llegar. */
  /** El mapa donde, con esa flag puesta, los guiones mueven dos puertas a la vez: la otra, en VAR_0x8004 y VAR_0x8005. */
  readonly twinDoor?: { readonly map: string; readonly flag: string };
  readonly teleportWarp?: { readonly enterSound: string; readonly exitSound: string };
  /** Repelentes que se ofrecen al acabarse uno (sprays.c: los NUM_SPRAY_STRENGTH seguidos desde ITEM_REPEL). */
  readonly sprays?: readonly string[];
  /** Los cebos (los tres seguidos desde ITEM_LURE). */
  readonly lures?: readonly string[];
  /**
   * Derrota (DoWhiteOut y, con OW_WHITEOUT_CUTSCENE >= GEN_4, FieldCB_RushInjuredPokemonToCenter): el script que se
   * lanza antes (EventScript_WhiteOut) y, si hay escena, el texto sobre negro (al Centro o a casa) y el script de quien
   * cura (la enfermera o la madre).
   */
  readonly whiteout?: {
    readonly beforeScript?: string;
    readonly cutscene?: { readonly centerText: string; readonly homeText: string; /** Si se ha rendido contra un entrenador. */ readonly centerForfeitText?: string; readonly homeForfeitText?: string; readonly centerScript: string; readonly homeScript: string; /** De quién habla la madre en su script (STR_VAR_1). */ readonly professor?: string };
  };
  /**
   * Gritos de ambiente (UpdateAmbientCry / ChooseAmbientCrySpecies de overworld.c): la habilidad que acorta la espera a
   * la mitad y los mapas en los que solo suenan los de agua (salvo con el special `unlessSpecial`, la isla Espejismo).
   */
  /**
   * Tinte del mapa según la hora (OW_ENABLE_DNS): el de cada parte del día (gTimeOfDayBlend) y los tipos de mapa con
   * luz natural (MapHasNaturalLight).
   */
  readonly dayNight?: { readonly tints: import('../world/TimeOfDay').TimeTints; readonly mapTypes: readonly string[] };
  /**
   * Máquinas de bolas que brillan, por efecto de campo (FldEff_PokecenterHeal, FldEff_HallOfFameRecord): dónde salen
   * las bolas y los monitores (en la pantalla), si suena la sintonía de curar, si cuentan los huevos
   * (OW_IGNORE_EGGS_ON_HEAL <= GEN_3) y el sonido de cada bola.
   */
  readonly ballMachines?: Readonly<Record<string, BallMachine>>;
  /** FLAG_HIDE_MAP_NAME_POPUP: con ella puesta, al entrar en un mapa no sale el cartel de su nombre. */
  readonly hideMapNameFlag?: string;
  /** Zonas en las que el cartel del nombre no se repite al pasar de un mapa a otro. */
  readonly quietSections?: readonly string[];
  /** FLAG_DONT_TRANSITION_MUSIC: con ella puesta, al entrar en un mapa no cambia la música. */
  readonly dontTransitionMusicFlag?: string;
  /**
   * Puzles que se resuelven con un movimiento de campo en una casilla (braille_puzzles.c: Excavar en la Cámara
   * Sellada, Golpe Roca en las Ruinas del Desierto, Destello en la Tumba Antigua): sale el Pokémon, cambian los
   * metatiles, suena el golpe y se pone la flag.
   */
  readonly fieldMovePuzzles?: readonly FieldMovePuzzle[];
  /** Sitios donde usar un objeto o un movimiento de campo lanza un guion (en vez de lo de siempre). */
  readonly spotReactions?: readonly SpotReaction[];
  /** Puzles de dar la vuelta (ShouldDoBrailleRegicePuzzle): se miran en cada paso y con su special. */
  readonly lapPuzzles?: readonly import('../world/LapPuzzle').LapPuzzleConfig[];
  /** Rocas que cambian de sitio al tocarlas y piden llegar por el camino más corto (DoDeoxysRockInteraction). */
  readonly stepPuzzles?: readonly import('../world/StepLimitPuzzle').StepLimitPuzzleConfig[];
  /** Pokémon que juegan al escondite entre la hierba (faraway_island.c). */
  readonly hideAndSeek?: readonly import('../world/HideAndSeek').HideAndSeekConfig[];
  /** Objetos que estallan en trozos, por el `dofieldeffect` que los rompe (FldEff_DestroyDeoxysRock). */
  readonly shatters?: Readonly<Record<string, ShatterEffect>>;
  readonly ambientCries?: { readonly halveAbility: string; readonly waterOnly: readonly { readonly map: string; readonly unlessMirage: boolean }[] };
  /** HealPlayerParty cura también las cajas del PC (OW_PC_HEAL >= GEN_8: guardar en el PC ya no cura). */
  readonly healBoxes?: boolean;
  /** Bici: música mientras se va en bici (MUS_CYCLING). */
  readonly bikeMusic?: string;
  /**
   * Ceniza (STEP_CB_ASH, AshGrassPerStepCallback de field_tasks.c): al pisar hierba con ceniza pasa a la hierba
   * limpia de `cleared` (la de su metatile o la de por defecto) y, con `item` en la mochila, `variable` suma 1 (hasta `max`).
   */
  readonly ashGrass?: {
    readonly cleared: Readonly<Record<string, number>>;
    readonly defaultCleared: number;
    readonly item: string;
    readonly variable: string;
    readonly max: number;
    /** Efecto de campo al pisarla (su nombre en field_effects/index.json): la casilla cambia cuando aparece. */
    readonly fieldEffect?: { readonly name: string; readonly delayFrames: number };
  };
}

/** Un objeto que tiembla y estalla en cuatro trozos: el mapa se pone blanco y la cámara deja de temblar poco a poco. */
export interface ShatterEffect {
  /** Sonido al empezar a temblar y al estallar. */
  readonly rumbleSound: string;
  readonly burstSound: string;
  /** Fotogramas que tiembla antes de estallar. */
  readonly rumbleFrames: number;
  /** Los trozos (su nombre en field_effects/index.json): un fotograma por trozo, de arriba a la izquierda a abajo a la derecha. */
  readonly fragments: string;
}

/** Metatiles de un tronco: arriba y abajo (vertical), izquierda y derecha (horizontal). */
export interface LogMetatiles {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/**
 * Lo que distingue a un juego concreto y el motor no debe saber de memoria:
 * iniciales, nombres, flags del sistema y los `special` de sus scripts que solo
 * necesitan datos. Lo genera el data-pipeline (data/game_config.json).
 */
/** Crianza (daycare.c, include/config/pokemon.h): reglas y textos (claves de strings-en.json). */
export interface BreedingConfig {
  /** FLAG_PENDING_DAYCARE_EGG: el hombre de la guardería tiene un huevo para el jugador. */
  readonly pendingEggFlag: string;
  readonly eggCycleLength: number;
  readonly hatchLevel: number;
  readonly incubatorAbilities: readonly string[];
  readonly scatterbugForm: string;
  /** Script del motor al eclosionar (EventScript_EggHatch). */
  readonly hatchScript?: string;
  /** Objeto que mejora la probabilidad de huevo (ITEM_OVAL_CHARM). */
  readonly ovalCharm: string;
  /** sBreedingSpecialMoveItemTable: la cría aprende `move` si un padre lleva `item`. */
  readonly specialMoveItems?: readonly { readonly offspring: string; readonly item: string; readonly move: string }[];
  /** sIncenseBabyTable: las crías que antes de la 9.ª generación pedían un incienso. */
  readonly incenseBabies?: import('../breeding/Daycare').BreedingRules['incenseBabies'] & {};
  readonly texts: {
    /** sCompatibilityMessages, de más a menos compatibles. */
    readonly compatibility: readonly string[];
    readonly hatched: string;
    readonly nicknamePrompt: string;
    /** Nombre que muestra un huevo (gText_EggNickname). */
    readonly eggName: string;
  };
}

/** Una ventana de récords (ver `specials.recordBoards`). */
export interface RecordBoard {
  readonly title: string;
  readonly top: number;
  readonly height: number;
  readonly numberPad: number;
  readonly rows: readonly { readonly text: string; readonly record: string; readonly textY: number; readonly numberY: number }[];
}

/** Un salvaje de la Pirámide (PyramidWildMon). */
export interface PyramidWildMon {
  readonly species: string;
  readonly lvl: number;
  /** 0, 1 o 2 (ABILITY_RANDOM). */
  readonly abilityNum: number;
  readonly moves: readonly string[];
}

/** Un objeto (o todos los de un bolsillo) que, mirando a quien tiene el script `facing`, lanza `script`. */
export interface ItemTarget {
  readonly item?: string;
  readonly pocket?: string;
  readonly facing: string;
  /** En la tierra de las bayas: solo si no hay nada plantado, o solo si lo hay. */
  readonly soil?: 'empty' | 'growing';
  readonly script: string;
  /** Se gasta al usarlo. */
  readonly consume?: boolean;
}

/** Una casilla que se enciende y se apaga delante del jugador (`specials.frontMetatile`). */
export interface FrontMetatile {
  readonly variable: string;
  readonly metatiles: Readonly<Record<string, number>>;
  readonly other: Readonly<Record<string, number>>;
  readonly flicker?: { readonly times: number; readonly frames: number };
}

export interface GameConfig {
  /** Las funciones opcionales que enciende el juego (catálogo en Features.ts); lo que falta, como en el catálogo. */
  readonly features?: import('./Features').FeatureConfig;
  /** El minijuego de minería (StartMining). */
  readonly mining?: import('../minigames/Mining').MiningConfig;
  /** Las apariciones masivas, que cambian de sitio cada día. */
  readonly swarms?: import('../world/Swarms').SwarmsConfig;
  /** Las letras de los Unown salvajes. */
  readonly letterWilds?: import('../world/LetterWilds').LetterWildsConfig;
  /** Las tarjetas de rascar (`scratch_cards.play`). */
  readonly scratchCards?: import('../gamecorner/ScratchCards').ScratchCardsRules;
  /** Los puzles de piezas (`tile_puzzle.open`). */
  readonly tilePuzzle?: import('../puzzle/TilePuzzle').TilePuzzleRules;
  /** Los carteles dibujados que enseña `plaque.show`, por su número: la ruta de cada uno. */
  readonly plaques?: readonly string[];
  /** Elegir equipo antes de combatir: la música de su pantalla y sus sonidos (MUS_BXPY_BACKGROUND, SE_BXPY_*). */
  readonly bringPick?: { readonly music: string; readonly sounds: { readonly move: string; readonly error: string; readonly page: string; readonly remove: string } };
  /** El DexNav (`dexnav.*`). */
  readonly dexNav?: import('../dexnav/DexNav').DexNavConfig;
  /** Los salvajes que se ven en el mapa (`visibleWild.*`). */
  readonly visibleWild?: import('../world/VisibleWild').VisibleWildConfig;
  /** Los sitios de pesca raros (CheckFeebasAtCoords): en `spots` de las casillas de agua del mapa, media de las veces sale ese. */
  readonly rareFishing?: { readonly map: string; readonly species: string; readonly minLevel: number; readonly maxLevel: number; readonly spots: number; readonly total: number; readonly odds: number; /** Las primeras, a las que no se llega. */ readonly unreachable: number };
  /** Enemigos naturales (IsNaturalEnemy): a quién ataca cada especie si salen los dos salvajes juntos. */
  readonly naturalEnemies?: Readonly<Record<string, string>>;
  /** El Amuleto Iris: cuántas veces más se tira para que un salvaje sea variocolor (I_SHINY_CHARM_ADDITIONAL_ROLLS). */
  readonly shinyCharm?: { readonly item: string; readonly rolls: number };
  /** Quien sigue al jugador por el mapa (followers.*, followerNpc.*). */
  readonly followers?: import('../world/Follower').FollowersConfig;
  /** El menú de información del combate (L al elegir acción). */
  readonly battleInfo?: import('../battle/BattleInfo').BattleInfoConfig;
  /** Los eventos especiales que se encienden en EVENTOS, en el menú principal. Sin ellos, el menú no lo enseña. */
  readonly specialEvents?: readonly import('../specialEvents/SpecialEvents').SpecialEvent[];
  /** Los billetes que abren destinos del barco (acción `event_ticket.give`). */
  readonly eventTickets?: readonly import('../items/EventTicket').EventTicketConfig[];
  /** Los objetos que se usan con algo que hay delante. */
  readonly itemTargets?: readonly ItemTarget[];
  /** Crianza y guardería. */
  readonly breeding?: BreedingConfig;
  /** Pokémon iniciales (SPECIES_*) en el orden en que se ofrecen, y su nivel. */
  readonly starters: readonly string[];
  readonly starterLevel: number;
  /** Combate salvaje que empieza nada más elegir inicial (null = ninguno). */
  readonly starterBattle: { readonly species: string; readonly level: number } | null;
  /** Variables del juego que el motor rellena (inicial elegido, caja de destino, especie enviada al PC). */
  readonly vars: { readonly starterMon: string; readonly pcBoxToSendMon: string; readonly transferredSpecies: string };
  /** Música y sonidos que el motor pone por su cuenta. */
  readonly audio: {
    readonly wildBattle: string;
    /** BattleSetup_StartLegendaryBattle: la música del combate según la especie y la de los demás legendarios. */
    readonly legendaryBattle?: { readonly bySpecies: Readonly<Record<string, string>>; readonly default: string };
    /** En esos mapas, y desde que se tiene la flag, unos temas de combate se cambian por otros (BattleSetup_GetWildBattleMusic: los de Kanto en HeartGold). */
    readonly regionalBattle?: { readonly flag: string; readonly maps: readonly string[]; readonly themes: Readonly<Record<string, string>> };
    readonly wildVictory: string;
    readonly trainerVictory: string;
    readonly caught: string;
    /** La melodía corta al quedarse dentro de la bola, antes de la de captura. */
    readonly caughtIntro?: string;
    readonly obtainItem: string;
    readonly heal: string;
    readonly shop: string;
    /** Escena de evolución, fanfarria al terminar y la de aprender un movimiento. */
    readonly evolutionIntro?: string;
    readonly evolution?: string;
    readonly evolved?: string;
    readonly levelUp?: string;
  };
  /** Nombre del rival según el género del jugador. */
  readonly rivalName: GenderedText;
  /** Lugar de curación (HEAL_LOCATION_*) de casa, al que se vuelve tras perder sin otro guardado. */
  readonly playerHome: GenderedText;
  /** Objetos con los que empieza el PC del jugador. */
  readonly newGamePcItems: readonly { readonly item: string; readonly quantity: number }[];
  /** Objeto que regalan las tiendas por cada 10 Balls (null = ninguno). */
  readonly martBonusItem: string | null;
  /** Nombre del PC de almacenamiento ("SOMEONE'S PC"…) y los que lo sustituyen al activar una flag. */
  /** Contraseñas que dan un premio al escribirlas; EVENTOS las dice. */
  readonly passwords?: PasswordRules;
  /** Fondos de las cajas del PC y la frase de Walda. */
  readonly wallpapers: WallpaperRules;
  /** Cómo salen las especies y los objetos al azar de los guiones (getrandomspecies, getrandomitem), por su número. */
  readonly randomSpecies?: readonly import('../pokemon/RandomPools').RandomSpeciesOption[];
  readonly randomItems?: readonly import('../pokemon/RandomPools').RandomItemOption[];
  /** Los árboles que dan frutos cada día (apricorn_tree.c), por su número (`MapObjectEvent.fruitTreeId`). */
  readonly fruitTrees?: readonly import('../berries/FruitTrees').FruitTree[];
  /** Lo que las tiendas solo venden cuando se cumple algo (shop_criteria.c). */
  readonly shopCriteria?: import('../items/ShopCriteria').ShopCriteria;
  /** Los códigos que puede escribir el jugador (EnterCode): cuántas letras caben y qué número da cada uno (GetCodeFeedback). */
  readonly secretCodes?: { readonly length: number; readonly codes: Readonly<Record<string, number>> };
  readonly storageName: { readonly default: string; readonly alternatives: readonly { readonly flag: string; readonly name: string }[] };
  /** Flags del sistema que usa el motor. */
  readonly flags: {
    /** El Pase del Frente (en el menú START sustituye a la ficha de entrenador). */
    readonly frontierPass?: string;
    readonly pokenav: string;
    /** El MATCH CALL ya está en el POKéNAV (FLAG_ADDED_MATCH_CALL_TO_POKENAV). */
    readonly matchCall?: string;
    /** Tener la Pokédex (se ve en el menú). */
    readonly pokedex: string;
    /** Reloj puesto en hora (StartWallClock). */
    readonly clockSet?: string;
    readonly gameClear: string;
    /** Flags de medalla en orden (la primera es la medalla 1). */
    readonly badges: readonly string[];
    /** Se ha conseguido una cinta (FLAG_SYS_RIBBON_GET) y ya se avisó de que la caja estaba llena. */
    readonly ribbonGet?: string;
    readonly boxFullShown?: string;
  };
  /** Los movimientos de las MO: no se pueden olvidar al aprender otro (salvo con `moves.forgetHidden`). */
  readonly unforgettableMoves: readonly string[];
  /** Los topes de nivel y de EV de cada momento de la historia (`caps.*`). */
  readonly caps?: { readonly level: readonly import('../mechanics/Caps').Milestone[]; readonly evs: readonly import('../mechanics/Caps').Milestone[] };
  /** Los que enseñan por Puntos de Batalla: lo de cada uno, por su número, con lo que cuesta (`mon tutor_*`). */
  readonly moveTutors?: Readonly<Record<string, readonly { readonly move: string; readonly cost: number }[]>>;
  /** Los movimientos que enseña algún tutor (gTutorMoves). */
  readonly tutorMoves?: readonly string[];
  /** Movimientos de campo: movimiento que hay que conocer y flag que lo desbloquea (null = siempre). */
  readonly fieldMoves: Readonly<Record<string, { readonly move: string; readonly unlockFlag: string | null; /** Solo con esta función opcional encendida. */ readonly feature?: import('./Features').FeatureId }>>;
  /**
   * Casillas con script que el motor no trae de serie (el PC de la base secreta…): comportamiento -> script y hacia
   * dónde hay que mirar (GetInteractedMetatileScript).
   */
  readonly behaviorScripts?: Readonly<Record<string, { readonly script: string; readonly facing?: Direction }>>;
  /** Bases secretas (secret_base.c); sin ellas, los huecos no hacen nada. */
  /** Concursos: la bandera de fin de juego (rivales de después), el gráfico del jugador y las variables del rango y la categoría. */
  readonly contest?: {
    readonly gameClearFlag: string;
    readonly playerGfx: { readonly male: number; readonly female: number };
    readonly rankVar: string;
    readonly categoryVar: string;
  };
  /**
   * Licuadora de bayas (berry_blender.c): la bandera que esconde al Maestro (si no está, con un rival juega él), la
   * variable del contador diario (VAR_DAILY_BLENDER) y los nombres de los rivales por cuántos son (claves de texto).
   */
  readonly blender?: {
    readonly masterHideFlag: string;
    readonly dailyVar: string;
    readonly names: { readonly master: string; readonly mister: string; readonly groups: Readonly<Record<string, readonly string[]>> };
  };
  /** El objeto clave que tiene que llevar el jugador para usar cada mecánica en combate (HasPlayerUnlockedGimmick). */
  readonly gimmicks?: Readonly<Partial<Record<GimmickKind, { readonly item: string }>>>;
  /** Fusiones y objetos que preguntan la forma (party_menu.c). */
  readonly formItems?: FormItemRules;
  /** Zona Safari (safari_zone.c): las reglas de la del juego (bolas, pasos, salida…), la Safari Ball y los scripts que lanza el motor. */
  readonly safari?: import('../safari/SafariZones').SafariRules & {
    readonly flag: string;
    readonly ball: string;
    /** sSafariZones: todas las que hay, si el juego tiene varias; en cuál se entra lo dice el guion (`safari_enter`). */
    readonly zones?: readonly import('../safari/SafariZones').SafariRules[];
    /** Al caer todos dentro: la variable que lo cuenta y su valor (SAFARI_WARP_WHITEOUT), y lo que se lee si se vuelve a la entrada. */
    readonly whiteout?: { readonly variable: string; readonly value: number; readonly text: string };
    readonly scripts: { readonly timesUp: string; readonly retire: string; readonly outOfBalls: string; readonly outOfBallsMidBattle: string };
    /** La que se monta a gusto del jugador. En ella no se cuentan los pasos: solo se acaba al salir o al quedarse sin bolas. */
    readonly areas?: import('../safari/SafariAreas').SafariAreasConfig;
  };
  /** Un concurso de capturas, si el juego lo tiene. */
  readonly catchContest?: import('../catchContest/CatchContest').CatchContestConfig;
  /** Cmd_pickup: lo que recoge Recogida al ganar (tanto por ciento por tramos de diez niveles) y lo de Recogemiel. */
  readonly pickup?: { readonly items: readonly { readonly item: string; readonly percent: readonly number[] }[]; readonly honey: string };
  /** La dama de Lilycove (lady.c): gráfico por tipo, umbral de regalos, favores y preguntas. */
  readonly lady?: {
    readonly gfx: readonly number[];
    readonly threshold: number;
    readonly favors: readonly { readonly request: string; readonly items: readonly string[]; readonly prize: string }[];
    readonly quiz: readonly { readonly question: readonly number[]; readonly answer: number; readonly prize: string }[];
    /** La de concursos, por categoría (sContestLadyValues). */
    readonly contest?: readonly { readonly monGfx: number; readonly species: string; readonly monName: string; readonly categoryName: string; readonly contestName: string }[];
  };
  /** Ascensor de los grandes almacenes (MoveElevator, ShowDeptStoreElevatorFloorSelect). */
  readonly elevator?: {
    readonly tripLength: readonly number[];
    readonly lightCycles: readonly number[];
    readonly lightsAt: { readonly x: number; readonly y: number };
    readonly ascending: readonly (readonly number[])[];
    readonly descending: readonly (readonly number[])[];
    readonly startSound: string;
    readonly arriveSound: string;
    readonly floorWindow: { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
    readonly nowOn: string;
    readonly floorNames: Readonly<Record<string, string>>;
    /** El piso por el que se entra, según el mapa del que se viene, y la variable que lo lleva. */
    readonly floorVar?: string;
    readonly defaultFloor?: number;
    readonly floorOfMap?: Readonly<Record<string, number>>;
    /** Dónde empieza el menú de pisos. */
    readonly menuPositionOfMap?: Readonly<Record<string, { readonly scroll: number; readonly cursor: number }>>;
  };
  /** Los sitios con fantasmas (CheckSilphScopeInPokemonTower), el objeto que los descubre y cómo se llaman hasta entonces. */
  readonly ghosts?: { readonly maps: readonly string[]; readonly item: string; readonly name: string; /** El que sale siempre con esos IV y naturaleza (StartMarowakBattle). */ readonly fixed: { readonly gender: 'male' | 'female'; readonly nature: string; readonly ivs: number } };
  /** Lo que dice el profesor en el primer combate y el bit de trainerbattle_earlyrival que lo pide (RIVAL_BATTLE_TUTORIAL). */
  readonly coach?: CoachTexts;
  /** Servicios de algunos personajes (SideServices): encargos, masajes, tutores del inicial, premios por ganar la Liga… */
  readonly sideServices?: {
    readonly massageVar?: string;
    readonly request?: { readonly speciesVar: string; readonly rewardVar: string; readonly stepVar: string; readonly reward: string; readonly deluxeRewards: readonly string[]; /** Pasos hasta que se cansa de esperar. */ readonly steps: number };
    readonly trophies?: readonly { readonly wins: number; readonly flag: string }[];
    readonly starterMoves?: readonly { readonly species: string; readonly move: string; readonly flag: string }[];
    readonly slotMachines?: readonly number[];
  };
  /** Los bolsillos que se abren con un objeto clave en vez de salir en la mochila (tm_case.c y berry_pouch.c). */
  readonly bagCases?: readonly import('../items/BagCases').BagCase[];
  /** El fichero de famosos (el Memorín, fame_checker.c). */
  readonly dossier?: import('../player/Dossier').DossierConfig;
  /** Los fotógrafos y el álbum de fotos. */
  readonly photos?: import('../photos/Photos').PhotosConfig;
  /** Los sellos de las Poké Balls y sus cápsulas. */
  readonly seals?: import('../seals/Seals').SealsConfig;
  /** El aparato que da lecciones (el Poké Tele, teachy_tv.c). */
  readonly lessons?: import('./Lessons').LessonsConfig;
  /** El color del texto según quién habla (sTextColorTable); sin él, todo igual. */
  readonly speechColors?: import('./SpeechColors').SpeechColorsConfig;
  /** La ayuda que se abre con L o R en cualquier momento (help_system.c); lo que cuenta va en help.json. */
  readonly help?: import('./Help').HelpConfig;
  /** El resumen de la aventura al continuar la partida (quest_log.c). */
  readonly recap?: import('../recap/Recap').RecapConfig;
  /** Lo que se dice de cada opción del menú START en la barra de abajo (help_message.c): claves de texto. */
  readonly startMenuNotes?: Readonly<Record<string, string>>;
  /** Un `yesnobox` suelto, detrás de un texto que ya está puesto, saca su SÍ y NO; sin esto se da por contestado que sí. */
  readonly askAfterText?: true;
  /** La Torre Entrenador (trainer_tower.c). */
  readonly trainerTower?: {
    readonly lobbyMap: string;
    readonly floorMaps: readonly string[];
    /** El plano de cada piso según su clase: individual, doble y seguidos. */
    readonly layouts: readonly (readonly string[])[];
    readonly functions: Readonly<Record<string, number>>;
    readonly texts: { readonly intro: number; readonly playerLost: number; readonly playerWon: number; readonly after: number };
    readonly statusLost: number;
    readonly statusNormal: number;
    readonly aiFlags: Trainer['aiFlags'];
    readonly battleMusic: string;
    readonly records: { readonly title: string; readonly cleared: string; readonly time: string; readonly modes: readonly string[] };
  };
  /** Vistas previas de los sitios (sMapPreviewScreenData): cómo se ven, la flag de haber estado y, si no son los de siempre, los fotogramas que tardan en entrar y en irse (`fade`). */
  readonly mapPreviews?: readonly { readonly section: string; readonly style: 'fade_in' | 'cave' | 'basic'; readonly flag: string | null; readonly named: boolean; readonly image: string; readonly fade?: { readonly in: number; readonly out: number } }[];
  /** Los barcos rápidos entre puertos (seagallop.c): dónde deja cada uno, hacia dónde se ve ir y su número. */
  readonly ferry?: {
    readonly ports: readonly { readonly mapId: string; readonly x: number; readonly y: number }[];
    /** Por puerto de salida, los de llegada que quedan al este. */
    readonly eastbound: readonly (readonly number[])[];
    readonly numbers: readonly { readonly either?: readonly number[]; readonly both: readonly number[]; readonly number: number }[];
    readonly otherNumber: number;
    readonly sound: string;
    readonly sailor: { readonly mapId: string; readonly x: number };
  };
  /** El gran barco que zarpa (ss_anne.c): su objeto y la bocina. */
  readonly departingShip?: { readonly localId: number; readonly horn: string };
  /** El ordenador de la lotería que parpadea (LotteryCornerComputerEffect). */
  readonly lotteryComputer?: { readonly tiles: readonly { readonly x: number; readonly y: number; readonly normal: number; readonly flash: number }[]; readonly period: number; readonly flickers: number };
  /** Club de fans de Lilycove: un bit por miembro en `counterVar` y el temporizador para perder fans. */
  readonly fanClub?: {
    readonly counterVar: string;
    readonly timerVar: string;
    readonly firstMemberBit: number;
    readonly members: number;
    readonly trainerNames: readonly string[];
    readonly loseOrder: readonly number[];
    /** El orden en que se van ganando (de no decirse, el suyo). */
    readonly gainOrder?: readonly number[];
    /** Los guiones dicen el miembro desde 0 (si no, su bit). */
    readonly fromZero?: boolean;
    /** UpdateTrainerFanClubGameClear: el bit de "ya tiene fans", los primeros fans, los flags que se quitan y la variable de estado. */
    readonly gameClear?: { readonly gotFirstFansBit: number; readonly initialFans: readonly number[]; readonly clearFlags: readonly string[]; readonly stateVar: string; readonly state: number };
    /** TryGainNewFanFromCounter: el contador (bits bajos), lo que suma cada suceso (VAR_0x8004) y el estado del club en que se ganan fans. */
    readonly counter?: { readonly mask: number; readonly increments: readonly number[]; readonly stateVar: string; readonly state: number; readonly maxFans: number; readonly threshold: number };
  };
  /**
   * El tiempo anormal (field_specials.c): la ruta de cada ABNORMAL_WEATHER_* (1…), desde cuál es de Kyogre (cueva
   * Marina), las variables, las flags de Kyogre y Groudon derrotados, cuántos pasos dura, dónde no se acaba (dentro de
   * las cuevas y bajo el agua) y el script que lo termina.
   */
  readonly abnormalWeather?: {
    readonly maps: readonly string[];
    readonly marineStart: number;
    readonly terraCount: number;
    readonly marineCount: number;
    readonly locationVar: string;
    readonly stepVar: string;
    readonly shouldEndVar: string;
    readonly defeatedKyogreFlag: string;
    readonly defeatedGroudonFlag: string;
    readonly maxSteps: number;
    readonly keepMaps: readonly string[];
    readonly endScript: string;
  };
  /**
   * La Colina Entrenador (trainer_hill.c): la variable del reto, sus mapas (los pisos en orden, la entrada y la
   * azotea), el script de combate de sus entrenadores, la IA y música de sus combates, los TRAINER_HILL_FUNC_* de
   * CallTrainerHillFunction, los TRAINER_HILL_PLAYER_STATUS_*, el modo experto (su premio va una lista más allá) y
   * los textos del tablón de tiempos.
   */
  readonly trainerHill?: {
    readonly activeVar: string;
    readonly floorMaps: readonly string[];
    readonly entranceMap: string;
    readonly roofMap: string;
    readonly battleScript: string;
    readonly gameClearFlag: string;
    readonly aiFlags: readonly import('../trainer/Trainer').TrainerAiFlag[];
    readonly battleMusic: string;
    readonly expertMode: number;
    readonly statusLost: number;
    readonly statusNormal: number;
    readonly functions: Readonly<Record<
      'start' | 'getOwnerState' | 'givePrize' | 'checkFinalTime' | 'resumeTimer' | 'setLost' | 'getChallengeStatus'
      | 'getChallengeTime' | 'getAllFloorsUsed' | 'getInEreaderMode' | 'inChallenge' | 'postBattleText'
      | 'setAllTrainerFlags' | 'getGameSaved' | 'setGameSaved' | 'clearGameSaved' | 'getWon' | 'setMode', number>>;
    readonly records: { readonly title: string; readonly cleared: string; readonly time: string; readonly modes: readonly string[] };
  };
  /**
   * El Frente Batalla (frontier_util.c): FRONTIER_DATA_BATTLE_OUTCOME y los FRONTIER_UTIL_FUNC_* de CallFrontierUtilFunc
   * (en camelCase).
   */
  /** Las transiciones de entrada al combate (sin ellas, se entra directamente). */
  readonly battleTransitions?: BattleTransitionConfig;
  readonly frontier?: {
    readonly battleOutcomeData: number;
    readonly functions?: Readonly<Record<string, number>>;
    /** FRONTIER_DATA_* en camelCase. */
    readonly dataIds?: Readonly<Record<string, number>>;
    /** FRONTIER_FACILITY_* en orden (tower, dome, palace, arena, factory, pike, pyramid). */
    readonly facilities?: readonly string[];
    readonly modes?: Readonly<Record<string, number>>;
    readonly challengeStatus?: Readonly<Record<string, number>>;
    readonly brainStatus?: Readonly<Record<string, number>>;
    /** Sus mapas. */
    readonly places?: import('../frontier/FrontierPlaces').FrontierPlaces;
    readonly facilityVar?: string;
    readonly battleModeVar?: string;
    readonly challengeStatusVar?: string;
    readonly maxPoints?: number;
    readonly maxStreak?: number;
    readonly stagesPerChallenge?: number;
    readonly maxLevel50?: number;
    readonly maxLevelOpen?: number;
    readonly pikeRooms?: number;
    readonly partySizes?: { readonly singles: number; readonly doubles: number; readonly multis: number };
    /** Las flags de los símbolos de plata y oro de cada instalación. */
    readonly symbolFlags?: readonly (readonly [string, string])[];
    /** sBattlePointAwards[instalación][modo][desafío]. */
    readonly bpAwards?: readonly (readonly (readonly number[])[])[];
    /** gFrontierBrainInfo: el Ás de cada instalación (su entrenador, gráfico, bits y rachas de aparición, frases). */
    readonly brains?: readonly {
      readonly trainerId: string;
      readonly gfx: string;
      readonly gfxNum?: number;
      readonly female: boolean;
      readonly battledBit: readonly number[];
      readonly streakAppearances: readonly number[];
      readonly lost: readonly string[];
      readonly won: readonly string[];
    }[];
    readonly frontierBrainTrainer?: string;
    /** sFrontierTrainerIdRanges / Hard: por desafío, el primer y el último entrenador (por índice). */
    readonly trainerRanges?: readonly (readonly number[])[];
    readonly trainerRangesHard?: readonly (readonly number[])[];
    /** GetFrontierTrainerFixedIvs: hasta qué índice de entrenador, qué IV. */
    readonly fixedIvs?: readonly { readonly upTo: number; readonly iv: number }[];
    readonly highTierIndex?: number;
    readonly minLevelOpen?: number;
    readonly towerFunctions?: Readonly<Record<string, number>>;
    readonly towerData?: Readonly<Record<string, number>>;
    /** BufferBattleTowerElevatorFloors: las rachas que suben de piso. */
    readonly elevatorThresholds?: readonly number[];
    readonly multiPartnerFlag?: string;
    /** HideBattleTowerReporter: la variable del programa, el reportero del vestíbulo y su flag; la de cancelar. */
    readonly reporter?: { readonly var: string; readonly localId: string; readonly flag: string; readonly cancelFlag: string };
    /** FACILITY_BATTLE_*: el argumento de dofacilitytrainerbattle. */
    readonly facilityIds?: Readonly<Record<string, number>>;
    /** sPartnerTrainerTextTables: por clase de instalación, las etiquetas de sus cinco textos de candidato. */
    readonly partnerTexts?: Readonly<Record<string, readonly string[]>>;
    readonly partnerMsgIds?: Readonly<Record<string, number>>;
    /** El Palacio Batalla (battle_palace.c): funciones, datos y premios. */
    readonly palace?: {
      readonly functions: Readonly<Record<string, number>>;
      readonly data: Readonly<Record<string, number>>;
      readonly earlyPrizes: readonly string[];
      readonly latePrizes: readonly string[];
      readonly latePrizeAfter: number;
    };
    /** La Arena Batalla (battle_arena.c): funciones, datos y premios (misma forma que el Palacio). */
    readonly arena?: {
      readonly functions: Readonly<Record<string, number>>;
      readonly data: Readonly<Record<string, number>>;
      readonly earlyPrizes: readonly string[];
      readonly latePrizes: readonly string[];
      readonly latePrizeAfter: number;
    };
    /** La Fábrica Batalla (battle_factory.c). */
    readonly factory?: {
      readonly functions: Readonly<Record<string, number>>;
      readonly data: Readonly<Record<string, number>>;
      /** sInitialRentalMonRanges: por desafío, el primer y el último índice de Pokémon (8 del nivel 50 y 8 del abierto). */
      readonly rentalRanges: readonly (readonly number[])[];
      /** sFixedIVTable: por desafío, [normal, último combate]. */
      readonly fixedIvs: readonly (readonly number[])[];
      readonly styles: readonly string[];
      /** gBattleMoveEffects.battleFactoryStyle: efecto -> estilo. */
      readonly effectStyles: Readonly<Record<string, number>>;
      readonly requiredMoveCounts: readonly number[];
      /** El orden de los tipos (enum Type, con TYPE_NONE = 0). */
      readonly types: readonly string[];
      readonly pastRentalRanks: readonly number[];
    };
    /** El Domo Batalla (battle_dome.c): funciones, datos y las tablas del cuadro del torneo. */
    readonly dome?: {
      readonly functions: Readonly<Record<string, number>>;
      readonly data: Readonly<Record<string, number>>;
      readonly playerWon: number;
      readonly playerRetired: number;
      readonly idToOpponentId: readonly (readonly number[])[];
      readonly treeOpponentIds: readonly number[];
      readonly treeTrainerIds: readonly number[];
      readonly pairedTrainerIds: readonly number[];
      readonly lastMatchCardNum: readonly number[];
      readonly trainerRoundToLastMatchCard: readonly (readonly number[])[];
      /** sCompetitorRangeByMatch: [primero, cuántos, ronda] en treeTrainerIds. */
      readonly competitorRangeByMatch: readonly (readonly number[])[];
      /** sTrainerNamePositions: [ventana (0 izquierda, 1 derecha), y]. */
      readonly namePositions: readonly (readonly number[])[];
      readonly pokeballCoords: readonly (readonly number[])[];
      /** sTourneyTreeLineSections[participante][ronda]: [x, y, entrada del tilemap]. */
      readonly lineSections: readonly (readonly (readonly (readonly number[])[])[])[];
      readonly styleThresholds: readonly Readonly<Record<string, number>>[];
      readonly statTextOffsets: readonly number[];
      readonly playerClass?: string;
      readonly texts: { readonly twoGood: number; readonly oneGood: number; readonly twoBad: number; readonly oneBad: number; readonly balanced: number };
    };
    /**
     * El Salón de Clasificación (ShowRankingHallRecordsWindow), por RANKING_HALL_*: la instalación y el modo del récord,
     * las claves del nombre y del título (sRecordsWindowChallengeTexts) y la de la racha (sHallFacilityToRecordsText).
     */
    /**
     * Los salones: el maníaco (una instalación por día; mensaje según la mejor racha entre los dos niveles y sus
     * umbrales), el jugador de apuestas (un reto por día, su mensaje y el resultado de la apuesta) y la niña de las
     * naturalezas (un texto por naturaleza). Las etiquetas son de los scripts.
     */
    readonly lounges?: {
      readonly maniac: { readonly var: string; readonly count: number; readonly entries: readonly { readonly messages: readonly string[]; readonly thresholds: readonly number[]; readonly facility: string; readonly mode: string }[] };
      readonly gambler: {
        readonly challengeVar: string; readonly setVar: string; readonly stateVar: string; readonly count: number;
        readonly looking: readonly string[]; readonly go: readonly string[];
        readonly challenges: readonly { readonly facility: string; readonly mode: string }[];
        readonly states: { readonly placedBet: number; readonly won: number; readonly lost: number };
      };
      readonly natureGirl: Readonly<Record<string, string>>;
    };
    /** El Aprendiz (apprentice.c): funciones, mensajes, preguntas, los 16 aprendices, sus textos y menús. */
    readonly apprentice?: {
      readonly functions: Readonly<Record<string, number>>;
      readonly messages: Readonly<Record<string, number>>;
      readonly questions: Readonly<Record<string, number>>;
      readonly asks: Readonly<Record<string, number>>;
      readonly buffs: Readonly<Record<string, number>>;
      readonly questionIds: { readonly winSpeech: number; readonly whatItem: number; readonly whichMove: number; readonly whichFirst: number };
      readonly numWhichMoveQuestions: number;
      /** APPRENTICE_COUNT: los aprendices guardados. */
      readonly count: number;
      readonly apprentices: readonly { readonly name: string; readonly otId: number; readonly facilityClass: string; readonly species: readonly string[]; readonly speechLost: readonly number[] }[];
      readonly texts: {
        readonly firstMeeting: readonly (readonly string[])[];
        readonly whichMon: readonly (readonly string[])[];
        readonly heldItem: readonly (readonly string[])[];
        readonly whichMove: readonly (readonly string[])[];
        readonly whichMonFirst: readonly (readonly string[])[];
        readonly pickWinSpeech: readonly (readonly string[])[];
        readonly challenge: readonly string[];
      };
      readonly questionPossibilities: readonly number[];
      readonly initialIds: readonly number[];
      /** sApprenticeChallengeThreshold: con cuántas preguntas, en qué racha de la Torre sale. */
      readonly challengeThreshold: readonly number[];
      /** CreateApprenticeMenu: la esquina de cada menú y sus textos fijos (claves). */
      readonly menus: Readonly<Record<string, { readonly left: number; readonly top: number; readonly strings: readonly string[] }>>;
    };
    readonly rankingHall?: readonly { readonly facility: string; readonly mode: string; readonly name: string; readonly title: string; readonly streak: string }[];
    /** El Pike Batalla (battle_pike.c). */
    readonly pike?: {
      readonly functions: Readonly<Record<string, number>>;
      readonly data: Readonly<Record<string, number>>;
      /** PIKE_ROOM_* (singleBattle, healFull, npc, status, healPart, wildMons, hardBattle, doubleBattle, brain). */
      readonly rooms: Readonly<Record<string, number>>;
      readonly roomCount: number;
      /** sRoomTypeHints: la pista (PIKE_HINT_*) de cada tipo de sala. */
      readonly roomTypeHints: readonly number[];
      /** sNumMonsToHealBeforePikeQueen[puerta de la pista][puerta elegida]. */
      readonly healBeforeQueen: readonly (readonly number[])[];
      readonly wildMons: {
        readonly lvl50: readonly (readonly { readonly species: string; readonly levelDelta: number; readonly moves: readonly string[] }[])[];
        readonly open: readonly (readonly { readonly species: string; readonly levelDelta: number; readonly moves: readonly string[] }[])[];
      };
      readonly npcs: readonly { readonly gfx: string; readonly speech: readonly number[] }[];
      readonly npcSpeeches: readonly (readonly number[])[];
      readonly encounters: readonly { readonly rate: number; readonly species: readonly string[] }[];
      readonly curtainMetatile: number;
      readonly statusMons: Readonly<Record<string, number>>;
      readonly statuses: Readonly<Record<string, number>>;
      readonly objectGfx: Readonly<Record<string, number>>;
    };
    /** La Pirámide Batalla (battle_pyramid.c). */
    readonly pyramid?: {
      readonly functions: Readonly<Record<string, number>>;
      readonly data: Readonly<Record<string, number>>;
      readonly lightSet: number;
      readonly lightIncr: number;
      readonly locations: { readonly none: number; readonly floor: number; readonly top: number };
      readonly rounds: number;
      readonly maxTrainers: number;
      readonly floorTemplates: readonly { readonly numItems: number; readonly numTrainers: number; readonly itemPositions: number; readonly trainerPositions: number; readonly runMultiplier: number; readonly layoutOffsets: readonly number[] }[];
      readonly templateOptions: readonly (readonly number[])[];
      readonly templateOffsets: readonly number[];
      readonly borderedSquares: readonly (readonly number[])[];
      readonly pickupSlots: readonly (readonly number[])[];
      readonly pickupOffsets: readonly number[];
      readonly pickupItems: { readonly lvl50: readonly (readonly string[])[]; readonly open: readonly (readonly string[])[] };
      readonly textGroups: readonly (readonly [string, number])[];
      /** sPostBattleTexts[grupo][tipo][índice]: etiquetas de texto de los scripts. */
      readonly hintTexts: readonly (readonly (readonly string[])[])[];
      readonly hintTypes: readonly number[];
      readonly encounterMusic: Readonly<Record<string, string>>;
      /** El tema de cada ronda, si los salvajes salen al azar (`pyramid.randomEncounters`). */
      readonly wildRequirements?: readonly import('../frontier/PyramidRandom').PyramidRequirement[];
      readonly wildMons: { readonly lvl50: readonly (readonly PyramidWildMon[])[]; readonly open: readonly (readonly PyramidWildMon[])[] };
      readonly exitMetatile: number;
      readonly floorMetatile: number;
      readonly earlyPrizes: readonly string[];
      readonly latePrizes: readonly string[];
      readonly latePrizeAfter: number;
      readonly bagStart: readonly (readonly [string, number])[];
      readonly bagSize: number;
      readonly squares: readonly string[];
      readonly floorEncounters: readonly { readonly rate: number; readonly slots: readonly number[] }[];
    };
    /** Las funciones de cada Carpa (battle_tent.c) y sus premios. */
    readonly tentFunctions?: Readonly<Record<string, { readonly functions: Readonly<Record<string, number>>; readonly rewards: readonly string[] }>>;
    /** Las Carpas: su modo de nivel, combates por reto, nivel mínimo y la lista de cada instalación. */
    readonly tents?: { readonly lvlMode: number; readonly stages: number; readonly minLevel: number; readonly rosters: Readonly<Record<string, string>> };
    /** El Palacio Batalla: por naturaleza, las probabilidades acumuladas (ataque, defensa; con menos de la mitad de PS,
     * ataque, defensa), su frase al bajar de la mitad y a quién ataca en dobles (0 el más fuerte, 1 el más débil, 2 al azar). */
    readonly palaceNatures?: Readonly<Record<string, { readonly percents: readonly number[]; readonly flavor: string; readonly target: number }>>;
  };
  /** Pokémon errantes (roamer.c). */
  readonly roamers?: import('../world/Roamer').RoamersConfig;
  /**
   * El viaje en el S.S. Tidal (field_specials.c, field_special_scene.c): la flag del viaje, los pasos que dura y el
   * script al llegar; el ojo de buey (LookThroughPorthole) con el tramo de ruta de cada estado (GetSSTidalLocation).
   */
  readonly cruise?: {
    readonly flag: string;
    readonly stepVar: string;
    readonly maxSteps: number;
    readonly reachedScript: string;
    readonly stateVar: string;
    readonly porthole: {
      readonly flags: readonly string[];
      readonly y: number;
      readonly ship: string;
      readonly screen: readonly [number, number];
      /** Por estado: hacia dónde va, el estado al salir de las corrientes y los tramos (x = base + sign × pasos). */
      readonly routes: Readonly<Record<string, {
        readonly facing: 'left' | 'right';
        readonly exitState: number;
        readonly segments: readonly { readonly until: number; readonly mapId: string; readonly base: number; readonly sign: 1 | -1 }[];
      }>>;
    };
  };
  /**
   * Fin del juego (GameClear de post_battle_event_funcs.c y el Salón de la Fama de hall_of_fame.c): la flag, dónde se
   * continúa (por género), la cinta de campeón, las estadísticas y cuántos equipos guarda el Salón.
   */
  readonly gameClear?: {
    /**
     * A dónde se va al salir del Salón, con sus variables y flags: los créditos los pone el script de allí
     * (SetWarpsToRollCredits de hall_of_fame_frlg.c). Sin ello, los créditos van detrás y se vuelve al título.
     */
    readonly then?: { readonly map: string; readonly x: number; readonly y: number; readonly vars: Readonly<Record<string, number>>; readonly flags: readonly string[] };
    readonly flag: string;
    readonly continueAt: GenderedText;
    readonly ribbon: string;
    readonly ribbonFlag: string;
    readonly ribbonStat: string;
    readonly enteredStat: string;
    readonly firstTimeStat: string;
    readonly maxTeams: number;
    readonly music: string;
  };
  /** Lotería de los grandes almacenes (lottery_corner.c): el número del día en dos variables y los premios por dígitos. */
  readonly lottery?: { readonly lowVar: string; readonly highVar: string; readonly prizes: readonly string[] };
  /** Puertas giratorias (rotating_gate.c). */
  readonly rotatingGates?: import('../world/RotatingGates').RotatingGatesConfig & { readonly sound?: string };
  /** Tiempo que cambia cada día (sWeatherCycleRoute119…): nombre del ciclo -> el tiempo de cada etapa. */
  readonly weatherCycles?: Readonly<Record<string, readonly string[]>>;
  readonly secretBases?: SecretBasesConfig;
  /** Región del juego (condiciones IF_REGION de las evoluciones) y horas de cada parte del día. */
  readonly region: string;
  readonly timesOfDay: TimesOfDay;
  /** Televisión (tv.c): casa del jugador, flags, metatiles de la pantalla y textos de mamá/papá. */
  readonly tv: {
    /** TVSHOW_* por número (lo que llega en VAR_0x8005 a InterviewBefore / InterviewAfter). */
    readonly showKinds?: Readonly<Record<string, string>>;
    /** Pantallas de frases que escriben en la entrevista: EASY_CHAT_TYPE_INTERVIEW (4 palabras) y _FAN_CLUB (una). */
    readonly interviewEasyChat?: { readonly interview: number; readonly fanClub: number; readonly contest?: number; readonly tower?: number };
    readonly playersHouse: GenderedText;
    readonly latiFlag: string;
    readonly movieFlag: string;
    readonly startFlag: string;
    readonly watchFlag: string;
    readonly momOrDadVar: string;
    readonly houseNews: { readonly none: number; readonly lati: number; readonly movie: number };
    readonly screenOn: number;
    readonly screenOff: number;
    readonly mom: string;
    readonly dad: string;
    /** Los brotes masivos (sPokeOutbreakSpeciesList de mass_outbreak.c). */
    readonly outbreaks?: readonly import('../tv/TvNews').MassOutbreakData[];
    /**
     * Las noticias (PokeNews): cuántos tipos hay (POKENEWS_*), los días de aviso (POKENEWS_COUNTDOWN) y dónde se aplica
     * cada una (ShouldApplyPokeNewsEffect).
     */
    readonly pokeNews?: {
      readonly kinds: number;
      readonly countdown: number;
      /** Las que solo valen en un sitio; con `localIdName`, además, solo hablando con ese personaje. */
      readonly places: readonly { readonly kind: number; readonly mapId: string; readonly localIdName?: string }[];
      /** La de las rebajas en la tienda. */
      readonly sale: number;
      readonly gameCorner: number;
      readonly gameClearFlag: string;
    };
  };
  /**
   * Bicis: objetos de cada una (SwapRegisteredBike) y el reto del Camino Bici (field_specials.c):
   * variables del récord y del estado, la entrada norte (no se reinicia el reto al salir por ella)
   * y los textos de los resultados.
   */
  readonly bikes: {
    readonly items: { readonly mach: string; readonly acro: string };
    readonly cyclingRoad: {
      readonly stateVar: string;
      readonly recordTimeLow: string;
      readonly recordTimeHigh: string;
      readonly recordCollisions: string;
      readonly northEntrance: string;
      readonly texts: { readonly times: string; readonly timesMax: string; readonly seconds: string; readonly minuteMax: string };
    };
  };
  /**
   * Personaje que cambia de papel según el ID del jugador (ver `RotatingNpc`; en Esmeralda, el anciano de
   * Mauville). Canción del bardo por defecto, objetos del comerciante, historias del cuentacuentos
   * (estadística, mínimo y textos), frases de Giddy y qué acción hace cada `special` de los scripts.
   */
  readonly rotatingNpc: {
    readonly specials: Readonly<Record<string, RotatingNpcAction>>;
    readonly bardSongType: number;
    readonly bardLyrics: readonly number[];
    readonly traderItems: readonly { readonly name: string; readonly decoration: string }[];
    readonly stories: readonly { readonly stat: string; readonly minVal: number; readonly title: string; readonly action: string; readonly story: string }[];
    readonly storytellerTales: number;
    readonly giddy: {
      readonly maxTales: number;
      readonly adjectives: readonly string[];
      readonly questions: readonly string[];
      readonly is: string;
      readonly dontYouAgree: string;
      readonly groups: readonly string[];
    };
    /** Texto de la opción de salir de las listas (gText_Exit). */
    readonly exitText: string;
  };
  /** Intercambios con personajes (INGAME_TRADE_* en orden). */
  readonly inGameTrades: readonly InGameTrade[];
  /** Máximo de fichas del Casino (MAX_COINS). */
  readonly maxCoins: number;
  /** Pesca: probabilidades, tiempo para pulsar A y textos. */
  readonly fishing: FishingRules;
  /**
   * Casino (slot_machine.c, roulette.c): reglas de la tragaperras y la ruleta, variables de
   * uso diario, estadística de premios gordos y sonidos. null = el juego no tiene casino.
   */
  readonly gameCorner: {
    readonly slots: SlotMachineRules;
    readonly roulette: RouletteRules;
    /** La tragaperras de tres rodillos y cinco líneas: si está, se juega a ella en vez de a la otra. */
    readonly lineSlots?: import('../gamecorner/LineSlots').LineSlotsRules;
    /** El juego de levantar cartas: si está, las máquinas llevan a él y no a una tragaperras. */
    readonly flipCards?: import('../gamecorner/FlipCards').FlipCardsRules & { /** Sus sonidos (ver `FlipCardsSound`). */ readonly sounds: Readonly<Record<string, string>> };
    /** Variable de las tiradas del día (VAR_DAILY_SLOTS / VAR_DAILY_ROULETTE). */
    readonly dailySlotsVar: string;
    readonly dailyRouletteVar: string;
    /** Estadística de premios gordos de la tragaperras (GAME_STAT_SLOT_JACKPOTS). */
    readonly jackpotStat: string;
    /** Bit de VAR_0x8004 que marca la tarifa especial de la ruleta (ROULETTE_SPECIAL_RATE). */
    readonly specialRateBit: number;
    readonly sounds: Readonly<Record<'bet' | 'stop' | 'coin' | 'jackpot' | 'win' | 'tooBad' | 'reelTime' | 'explosion' | 'ball' | 'bounce' | 'boo' | 'select', string>>;
  } | null;
  /** Sucesos diarios: flags que se borran cada día (ClearDailyFlags). */
  readonly dailyFlagPrefix: string;
  /** Sistema de frases: desbloqueo de grupos, tipos de pantalla y frase de moda. */
  readonly easyChat: EasyChatRules & {
    /** Flag que se activa al crear el perfil (FLAG_SYS_CHAT_USED). */
    readonly profileFlag: string;
    /** EASY_CHAT_TYPE_* que el motor sabe guardar. */
    readonly types: { readonly profile: number; readonly trendyPhrase: number; readonly questionnaire: number; /** La frase al ganar del Aprendiz. */ readonly apprentice?: number };
    /** Frase de moda (ver `TrendyPhrase`; en Esmeralda, la de Dewford). */
    readonly trendyPhrase: {
      /** Qué acción hace cada `special` de los scripts. */
      readonly specials: Readonly<Record<string, TrendyPhraseAction>>;
      /** Primera frase propuesta (se acepta siempre) y frases recibidas por mezcla de registros. */
      readonly firstChangeFlag: string;
      readonly mixRecordFlag: string;
      /** Grupos de las frases iniciales: primera palabra y, al azar, uno de los de la segunda. */
      readonly firstGroup: string;
      readonly secondGroups: readonly string[];
      /** Grupos de la palabra al azar (acción `random_word`). */
      readonly randomWordGroups: readonly string[];
    };
  };
  /** Ficha de entrenador: flags de los logros que dan una estrella (además de la Pokédex regional). */
  readonly trainerCard: {
    readonly starFlags: readonly string[];
    /** Todas las medallas que se enseñan, si hay más que las de `flags.badges` (las que cuentan para obedecer): la ficha las pasa de ocho en ocho. */
    readonly badges?: readonly string[];
    /** También la dan la Pokédex nacional completa y estos récords (los dos a la vez), en vez de los cuadros y los símbolos. */
    readonly nationalStar?: boolean;
    readonly recordStar?: Readonly<Record<string, number>>;
    /** Las fotos del equipo en el reverso (UpdateTrainerCardPhotoIcons): el número de cada uno en su variable y el tono (0–3). */
    readonly photos?: { readonly vars: readonly string[]; readonly tintVar: string };
    /** Las variables de las pegatinas del reverso, en orden: 0 si no la hay, o su color. */
    readonly stickers?: readonly string[];
  };
  /**
   * Lo que hacen Poder Secreto, Adaptación y Camuflaje según el sitio del combate (gBattleEnvironmentInfo): cada valor, por la
   * generación desde la que vale. Poder Secreto: un estado, `flinch`, `confusion` o la característica que baja (`attack_down`…).
   */
  readonly battleEnvironments?: Readonly<Record<string, Readonly<Record<'secretPower' | 'naturePower' | 'camouflage', Readonly<Record<string, string>>> & { /** De qué movimiento es la animación de Poder Secreto. */ readonly secretPowerAnimation?: Readonly<Record<string, string>> }>>>;
  /** Las fotos de frente del jugador (assets/) en la ficha, el Salón de la Fama, la Pokédex… */
  readonly playerPics: GenderedText;
  /** El gráfico de mapa del jugador de pie (lo enseña el teleférico) y decorando su habitación. */
  readonly playerGraphics?: { readonly standing: GenderedText; readonly decorating: GenderedText };
  /**
   * Los fondos de combate propios: el de cada escena de un mapa (MAP_BATTLE_SCENE_*, en minúsculas) y las especies salvajes que
   * tienen el suyo. Una escena que no esté aquí sale con el de un edificio. `maps`: los sitios en los que siempre es el mismo (la Torre
   * Entrenador).
   */
  readonly battleScenes?: {
    readonly scenes: Readonly<Record<string, string>>; readonly legendaries: readonly string[];
    readonly maps?: Readonly<Record<string, string>>;
  };
  /** Teleférico: a dónde llega subiendo (VAR_0x8004 = 0) y bajando. */
  readonly cableCar?: { readonly up: { readonly map: string; readonly x: number; readonly y: number }; readonly down: { readonly map: string; readonly x: number; readonly y: number } };
  /**
   * Reporteros de la televisión (Gabby y Ty): los local id (LOCALID_*) de los dos según el número de entrevista y la
   * pantalla del sistema de frases de la entrevista.
   */
  readonly interviewers?: { readonly localIds: Readonly<Record<string, readonly [string, string]>>; readonly easyChatType: number };
  /** Cartas y BUZÓN (sin esto, no hay cartas). */
  readonly mail?: MailConfig;
  /** Revanchas de entrenadores (gRematchTable) y las llamadas del MATCH CALL (sin tabla, no hay revanchas). */
  /** Los objetos de las rocas (`rockSmash.items`). */
  readonly rockSmash?: import('../world/RockSmash').RockSmashConfig;
  /** Las escenas de cine en 3D que lanzan los guiones, por su número. */
  readonly films?: readonly import('../scene3d/Film').Film[];
  /** Lo que los guiones pueden poner encima del mapa en una escena: efectos, encuadres y quien baja del cielo. */
  readonly mapStage?: import('../scene3d/MapStage').MapStage;
  /** Los trajes que el jugador puede llevar puestos. */
  readonly outfits?: readonly import('../player/Outfit').Outfit[];
  /** Los árboles de los que caen Pokémon al sacudirlos. */
  /** Quién puede gritar con la voz del jugador y el guion en el que la aprende. */
  readonly voiceCry?: { readonly species: string; readonly script: string };
  readonly shakeTrees?: import('../world/ShakeTrees').ShakeTreesConfig;
  /** El teléfono con su agenda, a la que se llama y desde la que llaman. */
  readonly phone?: import('../phone/Phone').PhoneConfig;
  /** La radio del aparato, con sus emisoras y sus programas. */
  readonly radio?: import('../radio/Radio').RadioConfig;
  /** Quien guarda parte de lo que se gana, y lo que compra con ello. */
  readonly savings?: import('../savings/Savings').SavingsConfig;
  readonly rematch?: RematchConfig & {
    /** Flag del MATCH CALL (FLAG_HAS_MATCH_CALL): sin ella no se registra ni llama nadie. */
    readonly matchCallFlag: string;
    /**
     * Dónde no llaman (MapAllowsMatchCall, además de los mapas sin Vuelo): la zona y, si las hay, la flag que tiene que
     * estar y la que no.
     */
    readonly callBlocked?: readonly { readonly mapSec: string; readonly flag?: string; readonly unlessFlag?: string }[];
    /** Habilidad del primero que dobla la probabilidad de llamada (CheckMatchCallChance: Pararrayos). */
    readonly callChanceAbility?: string;
  };
  /** Mundo: scripts y flags de los movimientos de campo y objetos que se empujan. */
  readonly field: FieldConfig;
  /** Pokémon de la Pokédex regional que cuentan para completarla (valoración del profesor). */
  readonly regionalDexSize: number;
  /** Pokédex: nombre y tamaño de la regional, tamaño de la nacional y flag que la activa. */
  readonly pokedex: {
    readonly regionalName: string; readonly regionalSize: number; readonly nationalSize: number; readonly nationalFlag: string;
    /**
     * Lo que dice el profesor según cuántos Pokémon de la regional se tengan (GetProfOaksRatingMessageByCount): el texto del primer tramo al que
     * no se llega y el de haberlos atrapado todos. `uncounted`, el que no se cuenta.
     */
    readonly ratings?: { readonly steps: readonly { readonly below: number; readonly text: string }[]; readonly complete: string; readonly uncounted: string };
  };
  /** `special` de los scripts que se resuelven solo con datos. */
  readonly specials: {
    /**
     * Qué acción genérica del motor hace cada `special` de los scripts del juego (`SpecialAction`): así el
     * motor no conoce los nombres de las funciones del original.
     */
    readonly actions: Readonly<Record<string, SpecialAction>>;
    /** Sin efecto en el motor (cosas internas del original). */
    readonly ignored: readonly string[];
    /** Escriben un texto según el género del jugador en STR_VAR_n (0 = STR_VAR_1). */
    readonly genderedStrings: Readonly<Record<string, GenderedText & { readonly strVar: number }>>;
    /** Muestran un menú de opciones; la elección queda en VAR_RESULT. */
    /** `initial` −1: la última opción. */
    readonly menus: Readonly<Record<string, { readonly options: readonly MenuOptionConfig[]; readonly initial: number }>>;
    /** Cambian casillas según el valor de una variable (p. ej. abrir puertas). */
    readonly metatileTables: Readonly<Record<string, {
      readonly variable: string;
      readonly tables: Readonly<Record<string, readonly MetatileChange[]>>;
      readonly sound: string | null;
    }>>;
    /**
     * Cambian las casillas de una zona según el metatile que tienen ahora (las barreras del
     * gimnasio de Mauville): cada regla pasa de `from` a `to`; con `ifAbove`, solo si la
     * casilla de encima es ese metatile (si no, `elseTo`). `select` pulsa un interruptor:
     * la casilla número VAR toma `selected` y las demás `other`.
     */
    readonly metatileRemaps: Readonly<Record<string, MetatileRemap>>;
    /**
     * Cambian la casilla de delante del jugador según una variable (encender y apagar un PC): la que queda (`metatiles`) y la que había
     * (`other`). Si delante no hay ninguna de ellas, no pasa nada. Con `flicker`, va de una a otra tantas veces, cada tantos fotogramas,
     * antes de quedarse.
     */
    readonly frontMetatile: Readonly<Record<string, FrontMetatile>>;
    /**
     * `specialvar` que comprueban el estado: si se está en `mapId` (opcional) y no está
     * `unlessFlag`, el primer caso cuya flag esté activa fija su variable y devuelve 1.
     */
    readonly conditionals: Readonly<Record<string, {
      readonly mapId?: string;
      readonly unlessFlag?: string;
      readonly cases: readonly { readonly flag: string; readonly setVar?: { readonly name: string; readonly value: number } }[];
    }>>;
    /** `specialvar` que devuelven el local id de un personaje según el mapa (dependiente de la tienda…). */
    readonly mapLocalIds: Readonly<Record<string, Readonly<Record<string, string>>>>;
    /** Specials que devuelven siempre lo mismo en este juego (sin cable ni lector, opciones desactivadas…). */
    readonly constantResults?: Readonly<Record<string, number>>;
    /**
     * Specials que solo ponen, quitan o miran una flag (SetTrickHouseNuggetFlag,
     * FoundAbandonedShipRoom1Key…): 'check' deja en VAR_RESULT si está puesta.
     */
    /** Listas de ShowScrollableMultichoice (SCROLL_MULTI_* en VAR_0x8004 -> opciones). */
    readonly scrollableMultichoices?: Readonly<Record<string, readonly string[]>>;
    /** La ventana de cada lista (en casillas) y cuántas filas se ven a la vez. */
    readonly scrollableLayouts?: Readonly<Record<string, { readonly left: number; readonly top: number; readonly width: number; readonly height: number; readonly visible: number }>>;
    /**
     * Lo que acompaña a una lista mientras se elige: la descripción de cada opción (etiqueta de texto; en el cuadro de
     * diálogo o, con `window`, en esa ventana) y el icono de su objeto o adorno.
     */
    readonly scrollablePreviews?: Readonly<Record<string, {
      readonly descriptions: readonly string[];
      readonly icons?: readonly ({ readonly item?: string; readonly decor?: string } | null)[];
      readonly window?: { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
    }>>;
    /**
     * Specials que ponen en marcha un ciclo de casillas del mapa (DoPokemonLeagueLightingEffect: las luces de la Liga): qué ciclo de su juego de
     * casillas (y cuál en algunos mapas) y las flags que lo llevan: avanza con `run` y sin `pause`; si `stop` ya estaba puesta, no empieza;
     * y con `settle` se queda con su último dibujo.
     */
    readonly tileCycles?: Readonly<Record<string, {
      readonly cycle: string; readonly maps?: Readonly<Record<string, string>>;
      readonly run: string; readonly pause: string; readonly stop: string; readonly settle: string;
    }>>;
    /**
     * El menú de destinos de un barco (DrawSeagallopDestinationMenu): sus sitios (clave del texto) y, por página (VAR_0x8005), cuántos enseña
     * y por cuál empieza según de dónde se sale (VAR_0x8004), que no sale. Detrás, pasar a la otra página (`more`) y salir (`cancel`).
     */
    readonly travelMenu?: {
      readonly places: readonly string[]; readonly pages: readonly { readonly first: readonly number[]; readonly count: number }[];
      readonly other: string; readonly exit: string; readonly more: number; readonly cancel: number;
    };
    readonly flagSpecials?: Readonly<Record<string, { readonly flag: string; readonly action: 'set' | 'clear' | 'check' }>>;
    /**
     * Specials tras los que el script sigue en otra etiqueta (o en una según quién juegue): el original vuelve al mapa con un
     * gFieldCallback que vuelve a abrir el menú (ReshowPCMenuAfterHallOfFamePC: el mensaje y el menú del PC) o apaga el PC de la habitación.
     */
    readonly continueAt?: Readonly<Record<string, string | GenderedText>>;
    /**
     * Specials que ponen o quitan una flag según la hora (UpdateShoalTideFlag): `hours[h]` = 1 la pone a esa hora.
     * Con `fromOutdoors`, solo si el último warp salió de un mapa exterior.
     */
    readonly hourFlags?: Readonly<Record<string, { readonly flag: string; readonly hours: readonly number[]; readonly fromOutdoors: boolean }>>;
    /**
     * Récords de tamaño (pokemon_size_record.c): `compare` mira el Pokémon elegido (VAR_RESULT = COMPARE_SIZE_* y su
     * tamaño en STR_VAR_2) y `info` pone la especie, quién tiene el récord y el tamaño en STR_VAR_1..3.
     */
    readonly sizeRecords?: Readonly<Record<string, { readonly species: string; readonly variable: string; readonly action: 'compare' | 'info' }>>;
    /**
     * Ventanas de récords de minijuegos (ShowPokemonJumpRecords, ShowDodrioBerryPickingRecords): el título, la fila de
     * la ventana y su alto, lo que se suma al texto más ancho para el número, y cada fila (texto, récord de
     * `PlayerData.minigameRecords`, y la y del texto y del número).
     */
    readonly recordBoards?: Readonly<Record<string, RecordBoard>>;
    /** Quien tiene el récord de partida (gText_Marco). */
    readonly sizeRecordHolder?: string;
    /** IsMirageIslandPresent: el número de la isla (dos variables de 16 bits) que cambia cada día (UpdateMirageRnd). */
    readonly mirage?: { readonly highVar: string; readonly lowVar: string };
    /** Flags que se ponen cada día (SetShoalItemFlag: la sal y las conchas de la Cueva Cardumen vuelven a salir). */
    readonly dailySetFlags?: readonly string[];
    /** GetDaysUntilPacifidlogTMAvailable / SetPacifidlogTMReceivedDay: la variable con el día del regalo semanal. */
    readonly weeklyGiftDayVar?: string;
    /** Los objetos que van juntos en una caja y se entregan eligiendo de cuáles (`items.look`, `items.choose` e `items.total`). */
    readonly collection?: readonly string[];
    /** specialvar que devuelven si el jugador NO está en ese mapa (PlayerNotAtTrainerHillEntrance). */
    readonly notAtMap?: Readonly<Record<string, string>>;
    /** Specials que cambian el lugar de reaparición si es uno concreto. */
    readonly respawnResets: Readonly<Record<string, { readonly from: string; readonly to: string }>>;
    /**
     * Flags que se ponen al azar al entrar (SetMirageTowerVisibility): 1 de cada `chance`; siempre con `forceFlag`; y se
     * quitan si `unlessVar` ya no vale 0 (el evento está hecho).
     */
    readonly randomFlags?: Readonly<Record<string, { readonly flag: string; readonly chance: number; readonly forceFlag?: string; readonly unlessVar?: string }>>;
    /** Specials que ponen el tiempo de un ciclo (SetRoute119Weather -> route119_cycle). */
    readonly weatherCycles?: Readonly<Record<string, string>>;
    /** Specials que repiten un sonido VAR_0x8004 veces, una cada VAR_0x8005 fotogramas (LoopWingFlapSE): el sonido. */
    readonly soundLoops?: Readonly<Record<string, string>>;
    /** Specials que miran si hay un Pokémon de un tipo en el equipo (IsGrassTypeInParty -> grass): VAR_RESULT. */
    readonly partyHasType?: Readonly<Record<string, string>>;
    /** Specials que ponen una variable según el destino del warp dinámico (SetDeptStoreFloor…). */
    readonly dynamicWarpVars?: Readonly<Record<string, { readonly variable: string; readonly values: Readonly<Record<string, number>> }>>;
    /** Sacudidas de la pantalla con parámetros fijos (StartScreenShake de los derrumbes). */
    readonly cameraShakes?: Readonly<Record<string, { readonly vertical: number; readonly horizontal: number; readonly shakes: number; readonly delay: number; /** Sin poner, SE_M_STRENGTH; null, ninguno. */ readonly sound?: string | null }>>;
    /** Specials que miran el primer y el último Pokémon del equipo (CheckRelicanthWailord): VAR_RESULT = 1 si son esos. */
    readonly partyOrder?: Readonly<Record<string, { readonly first: string; readonly last: string }>>;
    /** Specials que empiezan el combate del Pokémon de setwildbattle como legendario con su música (StartRegiBattle). */
    readonly battleMusic?: Readonly<Record<string, string>>;
    /** Un objeto del mapa que baja (en píxeles por fotograma) hasta la altura del jugador (el jugador que cae con la torre). */
    readonly objectDescents?: Readonly<Record<string, { readonly localId: string; readonly pixelsPerFrame: number }>>;
    /**
     * Un sprite suelto que cae por la pantalla (x y alturas en píxeles de la pantalla de 240×160) y, al llegar abajo,
     * se deshace píxel a píxel en orden aleatorio (el fósil que se hunde en la arena).
     */
    readonly fallingSprites?: Readonly<Record<string, { readonly graphic: string; readonly x: number; readonly fromY: number; readonly toY: number; readonly pixelsPerFrame: number; readonly disintegratePixels: number; readonly disintegratePerFrame: number }>>;
    /** Combates que solo se miran (BATTLE_TYPE_CATCH_TUTORIAL): otro personaje captura a un salvaje. */
    readonly demoBattles: Readonly<Record<string, import('../battle/DemoBattle').DemoBattleConfig>>;
    /** La escena de la historia que pone `scene.play`: su nombre en `GameDefinition.scenes`. */
    readonly storyScene?: string;
  };
}

/** Configuración vacía: sin iniciales, sin specials propios. */
export const EMPTY_GAME_CONFIG: GameConfig = {
  starters: [],
  starterLevel: 5,
  starterBattle: null,
  vars: { starterMon: '', pcBoxToSendMon: '', transferredSpecies: '' },
  audio: { wildBattle: '', wildVictory: '', trainerVictory: '', caught: '', obtainItem: '', heal: '', shop: '' },
  rivalName: { male: '', female: '' },
  playerHome: { male: '', female: '' },
  newGamePcItems: [],
  martBonusItem: null,
  storageName: { default: 'PC', alternatives: [] },
  wallpapers: { sets: [], friendsName: 'FRIENDS', walda: { letters: '', length: 15, defaultPhrase: '' } },
  flags: { pokenav: '', pokedex: '', gameClear: '', badges: [] },
  unforgettableMoves: [],
  fieldMoves: {},
  trainerCard: { starFlags: [] },
  playerPics: { male: '', female: '' },
  tv: {
    playersHouse: { male: '', female: '' }, latiFlag: '', movieFlag: '', startFlag: '', watchFlag: '', momOrDadVar: 'VAR_TEMP_3',
    houseNews: { none: 0, lati: 1, movie: 2 }, screenOn: -1, screenOff: -1, mom: 'MOM', dad: 'DAD',
  },
  bikes: {
    items: { mach: 'mach_bike', acro: 'acro_bike' },
    cyclingRoad: {
      stateVar: '', recordTimeLow: '', recordTimeHigh: '', recordCollisions: '', northEntrance: '',
      texts: { times: ' time(s)', timesMax: '99 times +', seconds: ' seconds', minuteMax: '1 minute +' },
    },
  },
  inGameTrades: [],
  rotatingNpc: {
    specials: {}, bardSongType: -1, bardLyrics: [], traderItems: [], stories: [], storytellerTales: 4,
    giddy: { maxTales: 10, adjectives: [], questions: [], is: '', dontYouAgree: '', groups: [] }, exitText: 'EXIT',
  },
  maxCoins: 9999,
  gameCorner: null,
  fishing: {
    biteOdds: { old: 25, good: 50, super: 75 }, stickyAbilities: [], stickyMode: 'double', reelFrames: { old: 36, good: 33, super: 30 },
    texts: { bite: 'Oh! A bite!', hooked: 'A POKéMON\'s on the hook!', noNibble: 'Not even a nibble…', gotAway: 'It got away…' },
  },
  dailyFlagPrefix: '',
  easyChat: {
    groupFlags: {}, seenGroups: [], nationalGroup: '', trendyGroup: '', profileFlag: '',
    types: { profile: -1, trendyPhrase: -1, questionnaire: -1 },
    trendyPhrase: { specials: {}, firstChangeFlag: '', mixRecordFlag: '', firstGroup: '', secondGroups: [], randomWordGroups: [] },
  },
  region: '',
  timesOfDay: { morning: [4, 10], day: [10, 18], evening: [18, 20], night: [20, 4] },
  field: { scripts: {}, fieldMoveTargets: {}, flashSound: '', strengthFlag: '', flashFlag: '', clearOnMapChange: { flags: [], prefixes: [] }, pushableGraphics: [], pushSound: '', surfMusic: '', darkFlashLevel: 0, flyDestinations: [], flyMapTypes: [] },
  regionalDexSize: 0,
  pokedex: { regionalName: '', regionalSize: 0, nationalSize: 0, nationalFlag: '' },
  specials: { actions: {}, ignored: [], genderedStrings: {}, menus: {}, metatileTables: {}, metatileRemaps: {}, frontMetatile: {}, conditionals: {}, mapLocalIds: {}, respawnResets: {}, demoBattles: {} },
};

/** De un texto que cambia con el sexo del jugador, el que le toca. */
export const genderedValue = (text: GenderedText, gender: 'male' | 'female'): string => text[gender];

/** El nombre del rival (ExpandPlaceholder_RivalName): el que se le puso al empezar, si el juego lo pregunta, o el suyo. */
export const rivalNameOf = (config: Pick<GameConfig, 'rivalName'>, player: { readonly gender: 'male' | 'female'; readonly rivalName?: string }): string =>
  player.rivalName || genderedValue(config.rivalName, player.gender);

/** Nombre actual del PC de almacenamiento. */
export const storageName = (config: GameConfig, hasFlag: (flag: string) => boolean): string =>
  config.storageName.alternatives.find((a) => hasFlag(a.flag))?.name ?? config.storageName.default;

/** ¿Se borra esta flag al cambiar de mapa? */
export const clearedOnMapChange = (config: GameConfig, flag: string): boolean =>
  config.field.clearOnMapChange.flags.includes(flag) || config.field.clearOnMapChange.prefixes.some((p) => flag.startsWith(p));

/** Lo que el motor necesita saber de las bases secretas de un juego. */
export interface SecretBasesConfig {
  /** Por grupo (baseId / 10): el mapa de la base, el warp por el que se entra y la casilla delante del PC. */
  readonly groups: readonly { readonly map: string; readonly warpId: number; readonly pcX: number; readonly pcY: number }[];
  /**
   * Metatiles de las entradas, cerrada y abierta (sSecretBaseEntranceMetatiles), con el tipo de base que dan
   * (SECRET_BASE_RED_CAVE = 1 … SHRUB = 6) y si la animación de Poder Secreto va invertida (el árbol por la derecha).
   */
  readonly entrances: readonly { readonly closed: number; readonly open: number; readonly type: number; readonly flipX?: boolean }[];
  /** Metatiles del PC, del PC de registro y del suelo (para esconder el PC al entrar la primera vez). */
  readonly metatiles: { readonly pc: number; readonly pcOn?: number; readonly registerPc: number; readonly ground: number };
  /** DECOR_MAX_SECRET_BASE y DECOR_MAX_PLAYERS_HOUSE. */
  readonly maxDecorations: number;
  readonly maxRoomDecorations: number;
  /**
   * Scripts que lanza el motor: al mirar un hueco (CheckEntrance), al entrar en la base del jugador (Enter) y Poder
   * Secreto desde el equipo, por tipo de base (FieldCallback_SecretBase*).
   */
  readonly scripts: {
    readonly checkEntrance: string;
    readonly enter: string;
    /** El script al cerrar el menú de adornos (vuelve al menú del PC de la base). */
    readonly pcCancel?: string;
    readonly useSecretPower: Readonly<Record<string, string>>;
  };
  /** VAR_SECRET_BASE_INITIALIZED: con 1, al cargar la base el PC se ve como suelo (la primera entrada). */
  readonly initializedVar: string;
  /** FLAG_DECORATION_1…: los objetos de la base que son muñecos y cojines. */
  readonly decorationFlags: readonly string[];
  /**
   * Animaciones de Poder Secreto (FLDEFF_USE_SECRET_POWER_*): el efecto de campo (field_effects/index.json), su
   * sonido, en qué fotograma se abre la entrada y cuánto dura.
   */
  readonly fieldEffects: Readonly<Record<string, { readonly sprite: string; readonly sound: string; readonly toggleAt: number; readonly duration: number }>>;
  /** Lo que hacen los adornos al pisarlos o mirarlos (por metatile). */
  readonly decorationEffects?: DecorationEffectsConfig;
}

/** Efectos de los adornos de las bases secretas (fldeff_misc.c, SecretBasePerStepCallback). */
export interface DecorationEffectsConfig {
  /** Globos y bola de barro: metatile -> sonido (el metatile pasa a +1, +2 y +3). */
  readonly balloons: Readonly<Record<string, string>>;
  readonly breakableDoor: { readonly bottomOpen: number; readonly topOpen: number; readonly sound: string };
  /** Alfombras musicales: metatile -> nota. */
  readonly noteMats: Readonly<Record<string, string>>;
  readonly glitterMat: { readonly fieldEffect: string; readonly sound: string; readonly soundAt: number };
  readonly jumpMat: { readonly sound: string; readonly jumps: number };
  readonly spinMat: { readonly sound: string };
  readonly sandPillar: {
    /** El `dofieldeffect` que la lanza (FLDEFF_SAND_PILLAR). */
    readonly trigger: string;
    readonly fieldEffect: string;
    readonly sound: string;
    readonly topWall: number;
    readonly wallTopMid: number;
    readonly brokenTop: number;
    readonly ground: number;
    readonly brokenBase: number;
    readonly breakBaseAfter: number;
  };
  /** Escudos y televisores: metatile -> VAR_RESULT (y en los escudos, STR_VAR_1 y la clave de STR_VAR_2). */
  readonly shieldsAndTvs: Readonly<Record<string, { readonly result: number; readonly number?: number; readonly text?: string }>>;
}

/** Un monitor de una máquina de bolas: su dibujo, su centro en la pantalla y cómo parpadea. */
export interface BallMachineMonitor {
  readonly image: string;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly x: number;
  readonly y: number;
  /**
   * 'flicker': alterna sus dos dibujos cada 16 fotogramas (Centro Pokémon); 'blink': aparece y desaparece cada 16 (Salón de la Fama);
   * 'sequence': pasa una vez por los dibujos de `frames`, `hold` fotogramas cada uno, y se va.
   */
  readonly mode: 'flicker' | 'blink' | 'sequence';
  readonly frames?: readonly number[];
  readonly hold?: number;
  /** Brilla con las bolas (usa su paleta): cada fila de su hoja es un dibujo, con las 9 fases del brillo una al lado de otra. */
  readonly glows?: boolean;
  /** En qué punto de cada mapa está, si no es siempre el mismo respecto a la máquina: su centro se mide desde ahí. */
  readonly places?: Readonly<Record<string, readonly [number, number]>>;
}

/** Máquina de bolas que brillan (CreateGlowingPokeballsEffect de field_effect.c). */
export interface BallMachine {
  readonly firstBall: readonly [number, number];
  readonly monitors: readonly BallMachineMonitor[];
  /** sPlayHealSe: suena la sintonía de curar y se espera a que acabe. */
  readonly fanfare: boolean;
  readonly countEggs: boolean;
  readonly ballSound: string;
  /** Lo que se aparta cada bola de la primera, en puntos. Sin ello, dos columnas de tres, como en GBA. */
  readonly offsets?: readonly (readonly [number, number])[];
  /** Cada cuántos fotogramas se pone una bola (25 si no se dice). */
  readonly pace?: number;
  /** En qué punto de cada mapa está la máquina: las bolas y los monitores se miden desde ahí y no desde la esquina de la pantalla. En un mapa que no esté aquí no se ve nada. */
  readonly places?: Readonly<Record<string, readonly [number, number]>>;
}

/** Un sitio donde un objeto (`item`) o un movimiento de campo (`move`, FIELD_MOVE_*) lanza un guion, mirando hacia ahí. El objeto no se gasta. */
export interface SpotReaction {
  readonly item?: string;
  readonly move?: string;
  readonly mapId: string;
  readonly at: readonly [number, number];
  readonly facing: Direction;
  readonly script: string;
}

/** Un puzle de movimiento de campo (ShouldDoBraille*Effect + DoBraille*Effect). */
export interface FieldMovePuzzle {
  /** FIELD_MOVE_* con el que se resuelve. */
  readonly move: string;
  readonly mapId: string;
  readonly positions: readonly (readonly [number, number])[];
  /** Solo mirando hacia ahí. */
  readonly facing?: Direction;
  readonly flag: string;
  readonly metatiles: readonly { readonly x: number; readonly y: number; readonly metatile: number; readonly impassable: boolean }[];
  readonly sound: string;
}
