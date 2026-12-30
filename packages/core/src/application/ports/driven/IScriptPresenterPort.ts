import type { NightLight } from '../../../domain/world/NightLights';
import type { FashionPhoto } from '../../../domain/fashion/Wardrobe';
import type { CameraSpot, MapDescent, MapStage } from '../../../domain/scene3d/MapStage';
import type { Film } from '../../../domain/scene3d/Film';
import type { FlipCardsGame } from '../../../domain/gamecorner/FlipCards';
import type { ScratchCard, ScratchCardsRules } from '../../../domain/gamecorner/ScratchCards';
import type { TilePuzzleGame, TilePuzzleRules } from '../../../domain/puzzle/TilePuzzle';
import type { LineSlotsGame } from '../../../domain/gamecorner/LineSlots';
import type { SpeechInk } from '../../../domain/config/SpeechColors';
import type { MiningController } from '../../../domain/minigames/Mining';
import type { BringPickView } from '../../../domain/battle/BringPick';
import type { DowsingState } from '../../../domain/world/Dowsing';
import type { BardPerformance } from '../../../domain/npc/BardSong';
import type { ContestController, ContestPainting } from '../../contest/ContestService';
import type { BerryBlenderController } from '../../blender/BerryBlenderService';
import type { Pokeblock } from '../../../domain/pokeblock/Pokeblock';
import type { ForgetMoveRequest } from '../../pokemon/MoveLearnFlow';
import type { PokemonData } from '../../../domain/pokemon/PokemonInstance';
import type { AreaObjectLook } from '../../../domain/safari/SafariAreas';
import type { MapMachine } from '../../../domain/world/MapMachines';
import type { PlacedSeal, SealsConfig } from '../../../domain/seals/Seals';
import type { BoxArea } from '../../../domain/storage/PokemonStorage';

/** La búsqueda del DexNav (DexNavUpdateSearchWindow): lo que ya se sabe del que se esconde. */
export interface DexNavSearchView {
  readonly species: string;
  /** Dónde está y qué se mueve ahí. */
  readonly at: TilePositionData;
  readonly effect: 'shaking_grass' | 'shaking_long_grass' | 'sand_hole' | 'water_surfacing' | 'cave_dust' | 'sparkle';
  /** Lo ha encontrado el modo detector: aún no se sabe qué es. `rare`: de los que solo salen así. */
  readonly concealed: boolean;
  readonly rare: boolean;
  /** Nunca se ha visto: su nombre y su icono no se enseñan. */
  readonly hideName: boolean;
  readonly caught: boolean;
  readonly level: number;
  readonly searchLevel: number;
  readonly chain: number;
  readonly move: string | null;
  readonly ability: string | null;
  readonly item: string | null;
  readonly stars: number;
  readonly arrow: 'up' | 'down' | 'left' | 'right' | null;
}

/** Un participante del cuadro del Domo, ya con sus textos. */
export interface DomeTreeTrainer {
  readonly name: string;
  /** Clase y nombre (la cabecera de su ficha). */
  readonly title: string;
  readonly sprite: string | null;
  readonly species: readonly string[];
  readonly player: boolean;
  /** Si su nombre sale en gris (eliminado antes de la ronda que enseña el cuadro). */
  readonly out: boolean;
  /** Claves de strings-en.json: potencial, estilo y estadísticas. */
  readonly potential: string;
  readonly style: string;
  readonly stats: string;
}

/** Un combate del cuadro: su título, quién ganó (clave y variables) y los dos participantes. */
export interface DomeTreeMatch {
  readonly title: string;
  readonly result: string;
  readonly vars: Readonly<Record<string, string>>;
  readonly trainers: readonly number[];
}

/** Todo lo que dibuja la pantalla del cuadro del Domo. */
export interface DomeTreeView {
  readonly mode: 'opponent' | 'tree' | 'previous' | 'static';
  readonly trainers: readonly DomeTreeTrainer[];
  readonly matches: readonly DomeTreeMatch[];
  /** Las casillas encendidas de las líneas de avance: [x, y, entrada del tilemap]. */
  readonly lines: readonly (readonly number[])[];
  readonly namePositions: readonly (readonly number[])[];
  readonly pokeballCoords: readonly (readonly number[])[];
  /** El participante de la ficha que se abre en `opponent`. */
  readonly opponent: number;
  /**
   * Solo en `static` (Task_HandleStaticTourneyTreeInput), tras el fundido: los nombres que pasan a gris (eliminados en la
   * ronda que acaba de terminar) y las líneas que se encienden (las de los que siguen).
   */
  readonly revealOut?: readonly number[];
  readonly revealLines?: readonly (readonly number[])[];
}
import type { FallingSprite } from '../../../domain/scripting/ScriptEngine';
import type { MoveLearnDialog } from '../../pokemon/MoveLearnFlow';
import type { FishingPlan, FishingResult } from '../../../domain/world/Fishing';
import type { BallMachine, ShatterEffect } from '../../../domain/config/GameConfig';
import type { HallOfFameMon, HallOfFameTeam } from '../../../domain/player/PlayerState';
import type { SlotMachineGame } from '../../../domain/gamecorner/SlotMachine';
import type { RouletteGame } from '../../../domain/gamecorner/Roulette';

/** Lo que la escena del Casino necesita además de la partida. */
/**
 * Pantalla de nombre del original (naming_screen.c): para quién es (sus plantillas: jugador, caja del PC,
 * Pokémon, frase de Walda, código, rival) y, si es un Pokémon, su especie y sexo (icono, título y símbolo).
 */
export interface NamingRequest {
  readonly kind: 'player' | 'box' | 'mon' | 'walda' | 'code' | 'rival';
  readonly speciesId?: string;
  readonly speciesName?: string;
  readonly gender?: 'male' | 'female' | 'genderless';
  readonly playerGender?: 'male' | 'female';
}

export interface GameCornerView {
  /** Sonidos y fanfarrias (ids de audio). */
  readonly sounds: Readonly<Record<string, string>>;
  /** Nombres de los Pokémon del tablero de la ruleta (por columna). */
  readonly pokeNames: readonly string[];
  /** Cómo se llama quien juega, para los avisos que lo nombran. */
  readonly playerName?: string;
  /** Hora local (la ruleta la usa al lanzar la bola). */
  readonly hour: () => number;
}
import type { EasyChatGroup } from '../../../domain/easychat/EasyChat';
import type { RegionMapData, RegionMapPosition } from '../../../domain/world/RegionMap';
import type { MovementStep } from '../../../domain/scripting/Movement';
import type { Direction } from '../../../domain/world/Direction';
import type { MachineClip, MachineRide } from '../../../domain/world/MapMachines';
import type { MapObjectEvent, MetatileChange } from '../../../domain/world/WorldMap';
import type { TilePositionData } from '../../../domain/world/TilePosition';

/** Una carta para leer (mail.c): su tipo, las palabras ya en texto ('' = hueco), quién la escribió y el Pokémon. */
export interface MailView {
  readonly itemId: string;
  readonly words: readonly string[];
  /** Los renglones de un mensaje ya escrito, en lugar de las palabras. */
  readonly lines?: readonly string[];
  readonly author: string;
  readonly species: string;
  /** El fondo de barras es azul o rojo según el sexo del jugador (sBgColors). */
  readonly playerGender: 'male' | 'female';
}

/** Petición de la pantalla del sistema de frases. */
export interface EasyChatRequest {
  readonly title: string;
  readonly columns: number;
  /** Frase inicial (un número de palabra por hueco). */
  readonly words: readonly number[];
  readonly groups: readonly EasyChatGroup[];
  /**
   * Concurso de preguntas de la dama de Lilycove (EASY_CHAT_TYPE_QUIZ_*): 'take' enseña la pregunta fija y deja
   * escribir la respuesta (una palabra: `words`); 'make' deja escribir la pregunta y la respuesta (`words` = pregunta
   * + respuesta) y no acepta sin las dos (con los avisos "Create a quiz!" / "Select the answer!").
   */
  readonly quiz?: { readonly mode: 'take' | 'make'; readonly question: readonly number[]; readonly createText: string; readonly selectAnswerText: string };
}

/** Fila de una lista (tienda, PC…): texto, columna derecha (precio, cantidad) y descripción. */
export interface ListRow {
  readonly label: string;
  readonly value?: string;
  readonly description?: string;
  readonly disabled?: boolean;
}

export interface ListRequest {
  /** Solo para mirar: sin SALIR, A no hace nada y B la cierra. */
  readonly readOnly?: boolean;
  /** Dónde va (en casillas) y cuántas filas se ven; si no, a la derecha y del ancho que haga falta. */
  readonly window?: { readonly left: number; readonly top: number; readonly width: number; readonly rows: number };
  readonly title?: string;
  readonly rows: readonly ListRow[];
  readonly cancellable?: boolean;
  readonly initial?: number;
}

/** Las casillas de la Mansión Batalla: su tipo (`null`, cualquiera), cómo se llama y su rango. */
export interface HallBoard {
  readonly cells: readonly { readonly type: string | null; readonly name: string; readonly rank: number }[];
  readonly initial: number;
  /** Este combate es contra quien manda allí: se mete en medio al elegir. */
  readonly boss: boolean;
  /** Con quién se juega. */
  readonly party: readonly PokemonData[];
}

/** El tablero del salón recreativo: lo que hay en cada casilla, cada cuántos fotogramas salta el cursor y si salta sin orden. */
export interface ArcadeBoard {
  readonly panels: readonly number[];
  readonly delay: number;
  readonly random: boolean;
}

export interface QuantityRequest {
  readonly max: number;
  /** Precio por unidad: si se indica, se muestra el total. */
  readonly unitPrice?: number;
}

/** Fila de la lista de compra (shop.c): nombre, precio ya formateado (o AGOTADO), descripción e icono. */
export interface MartBuyRow {
  readonly itemId: string;
  readonly label: string;
  readonly price: string;
  readonly description: string;
  readonly icon?: string;
}

/** Lo que pide la pantalla al elegir algo: un mensaje y cuántos se pueden comprar o vender (0 = solo el mensaje). */
export interface MartAsk {
  readonly message: string;
  readonly max: number;
  readonly unitPrice: number;
  /** Comprar directamente uno, sin preguntar cuántos (objetos importantes). */
  readonly single?: boolean;
}

/**
 * Pantalla de compra del original (BuyMenu de shop.c). La dibuja el presentador; las reglas (precios, dinero,
 * espacio, Premier Balls) y los textos los pone el núcleo.
 */
export interface MartBuyController {
  readonly rows: readonly MartBuyRow[];
  money(): number;
  inBag(itemId: string): number;
  ask(index: number): MartAsk;
  confirmText(index: number, quantity: number): string;
  /** Hace la compra y devuelve los mensajes (gracias, Premier Ball…); `ok` false si no se pudo. */
  buy(index: number, quantity: number): Promise<{ readonly ok: boolean; readonly messages: readonly string[] }>;
}

/** Vender desde la mochila (ITEMMENULOCATION_SHOP de item_menu.c). */
export interface MartSellController {
  money(): number;
  ask(itemId: string, owned: number): MartAsk;
  confirmText(itemId: string, quantity: number): string;
  sell(itemId: string, quantity: number): Promise<{ readonly ok: boolean; readonly messages: readonly string[] }>;
}

/** Lo que se hace en el PC de Pokémon (OPTION_* de pokemon_storage_system.c). */
/** 'select' = chooseboxmon (OPTION_SELECT_MON): elegir un Pokémon del equipo o del PC para un script. */
export type StorageMode = 'withdraw' | 'deposit' | 'move' | 'items' | 'select';

/** Un sitio del PC: un hueco del equipo o de una caja. */
export type StorageSpot = { readonly area: 'party'; readonly index: number } | { readonly area: 'box'; readonly box: number; readonly index: number };

/** Resultado de una acción del PC: si se hizo y los mensajes que hay que enseñar. */
export interface StorageResult {
  readonly ok: boolean;
  readonly messages: readonly string[];
}

/**
 * La pantalla del PC de Pokémon del original. La dibuja el presentador; las reglas (último Pokémon, cajas
 * llenas, curar al guardar…) y los textos los pone el núcleo.
 */
/** Una línea de `showTextWindow`: sin `x`, centrada en la ventana. */
export interface TextWindowLine {
  readonly text: string;
  readonly y: number;
  readonly x?: number;
  readonly align?: 'left' | 'right';
}

export interface StorageController {
  readonly mode: StorageMode;
  /** Con un Pokémon en la mano, B solo avisa (si no, lo deja donde está la mano). */
  readonly keepsHeldOnB?: boolean;
  readonly boxCount: number;
  current(): number;
  setCurrent(box: number): void;
  boxName(box: number): string;
  /** Fondo de la caja (WALLPAPER_*; 16 = el de los amigos de Walda). */
  wallpaper(box: number): number;
  /** Los 30 huecos de la caja (null = vacío). */
  boxMons(box: number): readonly (PokemonData | null)[];
  party(): readonly PokemonData[];
  /** El Pokémon que lleva la mano (MOVER). */
  holding(): PokemonData | null;
  withdraw(box: number, index: number): Promise<StorageResult>;
  store(partyIndex: number, box: number): Promise<StorageResult>;
  pickUp(spot: StorageSpot): Promise<StorageResult>;
  place(spot: StorageSpot): Promise<StorageResult>;
  /** `held`: el que lleva la mano. */
  release(spot: StorageSpot | 'held'): Promise<StorageResult>;
  /** MARCAR: las marcas del Pokémon. */
  mark(spot: StorageSpot | 'held', markings: number): void;
  /** Mover varios a la vez: coger los de un rectángulo de la caja actual, los que se llevan y dejarlos en otro. */
  grabArea(area: BoxArea): void;
  heldArea(): readonly (PokemonData | null)[] | null;
  placeArea(area: BoxArea): boolean;
  takeItem(spot: StorageSpot): Promise<StorageResult>;
  giveItem(spot: StorageSpot, itemId: string): Promise<StorageResult>;
  /** Temas de fondos (nombres) y sus fondos; el último puede ser el de los amigos. */
  wallpaperThemes(): readonly { readonly name: string; readonly wallpapers: readonly { readonly id: number; readonly name: string }[] }[];
  setWallpaper(box: number, id: number): void;
  rename(box: number, name: string): void;
  /** Modo 'select': el Pokémon no vale para lo que pide el script (se dibuja translúcido; IsBoxMonExcluded). */
  excluded?(mon: PokemonData): boolean;
  /** Modo 'select': si sale la opción ELEGIR (CanBoxMonBeSelected: en los modos estrictos, solo los válidos). */
  selectable?(mon: PokemonData): boolean;
  /** Modo 'select': el jugador eligió este Pokémon; la pantalla se cierra después. */
  select?(spot: StorageSpot): void;
}

/** Lo necesario para dibujar el mapa de la región con el jugador. */
export interface RegionMapView {
  readonly data: RegionMapData;
  readonly position: RegionMapPosition | null;
  readonly gender: 'male' | 'female';
}

/** Mapa de Vuelo: el mapa con el jugador y cada destino (sección, nombre y si ya se ha visitado). */
export interface FlyMapRequest {
  readonly view: RegionMapView;
  readonly destinations: readonly { readonly name: string; readonly section: string; readonly visited: boolean }[];
}

/** El jugador o un objeto del mapa por su local id. */
export type PresenterTarget = 'player' | number;

/** Una puerta giratoria: su centro (esquina de casillas), su dibujo y su orientación (0..3, de 90° en 90°). */
export interface RotatingGateView {
  readonly x: number;
  readonly y: number;
  readonly sheet: string;
  readonly size: number;
  readonly orientation: number;
}

/** Una categoría del menú de adornos: su nombre, cuántos se tienen y caben, y si no se puede usar aquí. */
export interface DecorationCategoryView {
  readonly id: string;
  readonly name: string;
  readonly owned: number;
  readonly capacity: number;
  /** En la habitación solo se colocan muñecos y cojines (el resto sale en gris al DECORAR). */
  readonly disabled: boolean;
}

/** Un adorno de la lista: dónde está puesto (bola roja en la base, azul en la habitación) y su descripción. */
export interface DecorationItemView {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly use: 'base' | 'room' | null;
}

/**
 * El PC de adornos (decoration.c): la pantalla pregunta y el controlador hace. `checkPlace`/`checkToss`/
 * `checkPutAway` devuelven el mensaje de por qué no (o null); `place` y `putAway` se juegan en el mapa (la pantalla
 * se esconde mientras tanto).
 */
export interface DecorationController {
  readonly isPlayerRoom: boolean;
  /** Descripción de cada opción del menú (DECORAR, GUARDAR, TIRAR, CANCELAR). */
  menuDescriptions(): readonly string[];
  categories(): readonly DecorationCategoryView[];
  items(category: string): readonly DecorationItemView[];
  /** null si se puede (DECORAR / TIRAR sin adornos: gText_NoDecorations). */
  checkAny(): string | null;
  checkPlace(category: string, index: number): string | null;
  place(category: string, index: number): Promise<void>;
  /** La pregunta de tirar (o el error si está en uso) y si se puede. */
  checkToss(category: string, index: number): { readonly ok: boolean; readonly message: string };
  /** Lo tira y devuelve el mensaje de que se tiró. */
  toss(category: string, index: number): string;
  checkPutAway(): string | null;
  putAway(): Promise<void>;
}

/** Lo que se ve al elegir sitio para un adorno (colocar) o qué guardar (cursor de caja). */
export interface DecorationSpotRequest {
  readonly mode: 'place' | 'put_away';
  /** El adorno que se coloca: sus metatiles (o su sprite) y su tamaño. */
  readonly decoration?: { readonly metatiles?: readonly number[]; readonly graphicsId?: string; readonly width: number; readonly height: number };
  /** Casilla inicial del cursor (esquina inferior izquierda del adorno). */
  readonly start: TilePositionData;
  /** El sprite del jugador decorando (brendan_decorating / may_decorating). */
  readonly playerGraphics: string;
}

/** Un movimiento de la lista del Recordador con lo que enseña su ventana de combate. */
export interface MoveRelearnerMove {
  readonly name: string;
  /** Nombre del tipo (gTypesInfo). */
  readonly typeName: string;
  /** physical / special / status (el icono de categoría). */
  readonly category: string;
  readonly pp: number;
  readonly power: number;
  readonly accuracy: number;
  readonly description: string;
  /** La vista de concurso (MoveRelearnerMenuLoadContestMoveDescription): categoría, efecto y corazones. */
  readonly contest?: { readonly categoryName: string; readonly description: string; readonly appeal: number; readonly jam: number };
}

/** Lo que pasa al elegir (o -1, al salir): true cierra la pantalla; una vista nueva la vuelve a dibujar. */
export type MoveRelearnerChoice = (index: number, ui: MoveLearnDialog) => Promise<boolean | MoveRelearnerView>;

/** La pantalla del Recordador: a quién se enseña, qué tipo de movimientos y la lista. */
export interface MoveRelearnerView {
  readonly monName: string;
  /** "level up move" (MoveRelearner_Text_LevelUpMoveLWR…), para "¿Qué … enseñar a X?". */
  readonly moveText: string;
  readonly moves: readonly MoveRelearnerMove[];
  /** Se abre por la vista de concurso (desde esa página de la ficha), o sin ella. */
  readonly contest?: 'first' | 'hidden';
  /** SELECT cambia de tipo de movimientos: la lista siguiente, o null si no hay otra. */
  readonly next?: () => Promise<MoveRelearnerView | null>;
}

/**
 * Driven port de presentación de scripts (diálogos y escenas). Lo implementa
 * el renderer: cada promesa se resuelve cuando termina la animación o el
 * jugador responde.
 */
/** Cómo se deja una puerta: abriéndose, cerrándose, abierta de golpe o cerrada de golpe. */
export type DoorLook = 'open' | 'close' | 'opened' | 'closed';
/** Una puerta del mapa que se abre, y la casilla que se pisa. */
export type DoorView = import('../../../domain/world/WorldMap').DoorArt & { readonly x: number; readonly y: number };
/** Caer por un agujero, hundirse en la arena o salir despedido de ella (Lavaridge), Excavar o la Cuerda Huida, Teletransporte y Vuelo. */
/** `hole`: cae por un agujero del suelo; `spin`: llega girando; las escaleras se llaman como su casilla. */
export type WarpEffect = 'hole' | 'spin' | 'escalator_up' | 'escalator_down' | 'stairs_up_right' | 'stairs_up_left' | 'stairs_down_right' | 'stairs_down_left' | 'fall' | 'ash' | 'geyser' | 'escape_rope' | 'teleport' | 'fly';

/** Lo que necesita la escena de un intercambio. */
export interface TradeView {
  readonly sent: PokemonData;
  readonly received: PokemonData;
  /** STR_VAR_1: con quién se cambia; STR_VAR_2: el que se va; STR_VAR_3: el que llega. */
  readonly names: Readonly<Record<'STR_VAR_1' | 'STR_VAR_2' | 'STR_VAR_3', string>>;
  readonly music?: string;
  readonly fanfare?: string;
}

/** Lo que necesita la escena de evolución. */
export interface EvolutionView {
  /** El Pokémon antes de evolucionar (por su variocolor, su sexo y su valor de personalidad). */
  readonly mon: PokemonData;
  /** Especie a la que evoluciona. */
  readonly into: string;
  readonly canStop: boolean;
  /** "¿Qué? ¡X está evolucionando!" */
  readonly text: readonly string[];
  readonly music: { readonly intro?: string; readonly loop?: string };
}

/** Un Pokémon de la elección del inicial: especie, nombre y categoría de la Pokédex. */
export interface StarterOption {
  readonly speciesId: string;
  readonly name: string;
  readonly category: string;
}

export interface MessageOptions {
  readonly ask: 'none' | 'yesno';
  readonly waitForButton?: boolean;
  /** Quién habla: su nombre sale en un recuadro encima del cuadro (field_name_box.c). */
  readonly speaker?: string;
  /** Es un cartel (gMsgIsSignPost): otro marco, y andar hacia otro lado lo cierra; entonces devuelve false. */
  readonly sign?: true;
  /** Solo la pregunta: el texto ya está puesto. */
  readonly alone?: true;
}

/** Lo que necesita la pantalla de vestir a un Pokémon: su retrato, cómo empieza la foto y lo que tiene el jugador. */
export interface DressUpController {
  readonly picture: string;
  readonly start: FashionPhoto;
  readonly accessories: readonly { readonly id: number; readonly count: number }[];
  readonly backdrops: readonly number[];
  /** Es la primera vez: se explica. */
  readonly tutorial: boolean;
}

/** Lo que pone un diploma. */
export interface DiplomaView {
  readonly playerName: string;
  readonly national: boolean;
  /** El Pokémon con el que se comparte: su nombre y su especie. */
  readonly bond?: { readonly name: string; readonly speciesId: string };
}

/** Lo que se pulsa durante el resumen de la aventura: pasar a la escena siguiente (A) o dejarlo (B). */
export type RecapPress = 'next' | 'stop';

/** La pantalla del resumen de la aventura, con el mapa debajo. */
export interface RecapScreen {
  /** La banda de arriba, con cuántas escenas quedan; con 0 (la partida de verdad), sin número. */
  header(remaining: number): void;
  /** Lo que se cuenta abajo; `null`, nada. */
  describe(text: string | null): void;
  /** Espera a que se pulse A o B. */
  press(): Promise<RecapPress>;
  /** Se van las bandas y vuelve el color. `mapName`: al final sale el cartel del mapa. */
  close(options: { readonly mapName: boolean }): Promise<void>;
}

/** El álbum de fotos, para su pantalla: qué hay y cómo se ordena. */
export interface PhotoAlbumController {
  photos(): readonly { readonly icon: number; readonly caption: string }[];
  swap(a: number, b: number): void;
  remove(index: number): void;
}

/** Los sellos y las cápsulas, para su pantalla. */
export interface SealCaseController {
  readonly config: SealsConfig;
  /** Las cápsulas, en orden: sus sellos y quién la lleva. */
  capsules(): readonly { readonly seals: readonly PlacedSeal[]; readonly wearer: { readonly icon: string | null } | null }[];
  /** Las clases de sello que hay y cuántos quedan de cada una para esa cápsula, contando los que ya lleva. */
  seals(capsule: number): readonly { readonly id: number; readonly name: string; readonly count: number }[];
  /** El Pokémon con el que se prueba una cápsula (quien la lleva o, si nadie, el primero del equipo): su dibujo y su Poké Ball. */
  preview(capsule: number): { readonly front: string; readonly ball: string } | null;
  save(capsule: number, seals: readonly PlacedSeal[]): void;
  shift(a: number, b: number): void;
  /** Se la quita al Pokémon que la lleva. */
  remove(capsule: number): void;
}

/** Las zonas del Safari, para el tablero en el que se cambian. */
export interface AreaBoardController {
  /** El nombre de cada clase de zona. */
  readonly kinds: readonly string[];
  /** Qué zona hay en cada hueco. */
  areas(): readonly number[];
  /** Cuántos objetos de cada clase hay en un hueco (los que no atraen a nadie, al final), o `null` si aún no se ponen. */
  counts(spot: number): readonly number[] | null;
  /** Pone otra zona en un hueco, o cambia dos de sitio. */
  put(spot: number, area: number): void;
  swap(a: number, b: number): void;
}

/** Los objetos que se pueden poner en la zona en la que se está. */
export interface AreaObjectsController {
  /** Cuántos más caben. */
  readonly left: number;
  /** Cada uno con lo que se dice de él, su dibujo y por qué no se puede poner aquí, si no se puede. */
  readonly objects: readonly { readonly id: number; readonly name: string; readonly about: string; readonly look: AreaObjectLook; readonly problem: 'full' | 'land' | 'water' | 'space' | null }[];
}

/** Un dibujo al lado de un menú: su fichero y el lado de su primer fotograma. */
export interface MenuPicture { readonly path: string; readonly size: number }

export interface IScriptPresenterPort {
  /** Muestra las páginas y espera a que el jugador avance. Con ask = 'yesno' devuelve la respuesta. */
  /** `waitForButton: false` deja la última página escrita sin esperar a A (para que siga un menú). */
  /** La canción del bardo: la letra se escribe mientras canta (y la música se calla). */
  showBardSong?(song: BardPerformance): Promise<void>;
  /** Una llamada del POKéNAV con su ventana (match_call.c); sin él, sale en el cuadro de diálogo. */
  showMatchCall?(pages: readonly string[]): Promise<void>;
  /** De qué color se escribe lo siguiente que se diga (null: el de siempre). Lo que ya está a la vista no cambia. */
  setSpeechInk?(ink: SpeechInk | null): void;
  showMessage(pages: readonly string[], options: MessageOptions): Promise<boolean>;
  /** waitbuttonpress: espera A o B con el mensaje que haya a la vista. */
  waitForButton?(): Promise<void>;
  closeMessage(): Promise<void>;
  /** Menú de opciones; devuelve el índice elegido. */
  /**
   * Menú de opciones. Con `prompt` vacío se mantiene el mensaje que ya está en pantalla.
   * Devuelve el índice elegido, o -1 si se cancela (solo si `cancellable`).
   */
  choose(
    prompt: string,
    options: readonly string[],
    settings?: {
      readonly cancellable?: boolean;
      readonly initial?: number;
      readonly window?: { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
      /** Texto de cada opción en el cuadro de diálogo mientras está marcada. */
      readonly descriptions?: readonly string[];
      /** Las filas que se ven a la vez (lista con desplazamiento, ShowScrollableMultichoice). */
      readonly visible?: number;
      /** El icono (ruta del asset) de cada opción, en su ventana de 4×4 en (2, 9) (servicio de canje del Frente). */
      readonly icons?: readonly (string | null)[];
      /** El dibujo de la opción marcada, en una ventana de 4×4 a la derecha del menú (MultichoiceDynamicEventShowSprite). */
      readonly pictures?: readonly (MenuPicture | null)[];
      /**
       * Menú con la esquina del original y el ancho de sus opciones (ScriptMenu_AdjustLeftCoordFromWidth: si no cabe,
       * se arrima a la derecha; el marco empieza una casilla más allá: CreateAndShowWindow del Aprendiz).
       */
      readonly anchor?: { readonly left: number; readonly top: number };
      /** Las descripciones van en esta ventana y no en el cuadro de diálogo (tutores del Frente). */
      readonly descriptionWindow?: { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
    },
  ): Promise<number>;
  /**
   * Pantalla de elección del inicial (la mochila del profesor): devuelve el índice elegido.
   * Opcional: sin ella se elige con un menú de opciones.
   */
  chooseStarter?(starters: readonly StarterOption[]): Promise<number>;
  /** El tablero de tipos de la Mansión Batalla: la casilla elegida. */
  chooseHallCell?(board: HallBoard): Promise<number>;
  /** El tablero del salón recreativo: el cursor salta solo y se para con A; la casilla en la que se queda. */
  spinArcadeBoard?(board: ArcadeBoard): Promise<number>;
  /** Lista con desplazamiento. Devuelve el índice elegido o -1 si se cancela. */
  chooseFromList(request: ListRequest): Promise<number>;
  /** Elegir una cantidad entre 1 y `max`. Devuelve 0 si se cancela. */
  chooseQuantity(request: QuantityRequest): Promise<number>;
  /** Pantalla de compra del original (opcional: sin ella, lista y cantidad en el cuadro de diálogo). */
  runMartBuy?(controller: MartBuyController): Promise<void>;
  /** Pantalla del PC de Pokémon del original (opcional: sin ella, listas en el cuadro de diálogo). */
  runPokemonStorage?(controller: StorageController): Promise<void>;
  /** Mochila en modo venta (opcional). */
  runMartSell?(controller: MartSellController): Promise<void>;
  /** Redibuja un árbol de bayas (null = solo tierra). */
  updateBerryTree(target: number, tree: { readonly item: string; readonly stage: number } | null): Promise<void>;
  /** Mapa de Vuelo del original (opcional): índice del destino elegido o -1. */
  chooseFlyDestination?(request: FlyMapRequest): Promise<number>;
  /** Mapa de la región a pantalla completa hasta pulsar A o B. */
  /** El mapa de la región. Con `fly`, R sobre un sitio visitado lo elige (devuelve su índice; si no, -1). */
  showRegionMap(view: RegionMapView, fly?: FlyMapRequest['destinations']): Promise<number>;
  /** Abre el POKéNAV y espera a que el jugador lo cierre. */
  openPokenav(): Promise<void>;
  /** Ventana con el dinero del jugador (null la oculta). */
  showMoney(amount: number | null): Promise<void>;
  /** Cuadro de las fichas del Casino (null = quitarlo). */
  showCoins(amount: number | null): Promise<void>;
  /** Una puerta del mapa se abre o se cierra (field_door.c), o se queda abierta o cerrada; se espera a que acabe. */
  drawDoor?(door: DoorView, look: DoorLook): Promise<void>;
  /** Lo que se ve al buscar con el DexNav (null = quitarlo). */
  showDexNavSearch?(view: DexNavSearchView | null): Promise<void>;
  /** Cuadro del polvo de bayas (null = quitarlo). */
  showBerryPowder(amount: number | null): Promise<void>;
  /**
   * Pantalla para escribir un nombre (motes). Resuelve con el texto escrito
   * (vacío si se deja en blanco o se cancela).
   */
  askText(prompt: string, options: { readonly initial: string; readonly maxLength: number; readonly naming?: NamingRequest }): Promise<string>;
  /**
   * Ficha del Pokémon en modo olvidar movimiento (SUMMARY_MODE_SELECT_MOVE): sus cuatro movimientos y el nuevo en
   * el quinto hueco; devuelve el hueco elegido (0..3) o MAX_MOVES (4) si sale con B o elige el nuevo.
   */
  chooseMoveToForget(request: ForgetMoveRequest): Promise<number>;
  /** El concurso (contest.c), de la primera actuación a la última; la clasificación queda en el controlador. */
  runContest?(controller: ContestController): Promise<void>;
  /** La pantalla de resultados (contest_util.c: ShowContestResults). */
  showContestResults?(controller: ContestController): Promise<void>;
  /** ScriptMenu_ShowPokemonPic y ShowContestEntryMonPic: un Pokémon de frente en una ventana de 8×8 casillas. */
  showMonPic?(view: { readonly species: string; readonly left: number; readonly top: number }): Promise<void>;
  hideMonPic?(): Promise<void>;
  /** OpenMuseumFossilPic: el dibujo de una exposición en una ventana de 8×8 casillas; cuál es lo sabe el juego (`GameDefinition.exhibits`). */
  showExhibit?(view: { /** La especie del cuadro (`kabutops`). */ readonly id: string; readonly left: number; readonly top: number }): Promise<void>;
  hideExhibit?(): Promise<void>;
  /** La licuadora de bayas (berry_blender.c), de elegir la baya a "¿Otra baya?". */
  runBerryBlender?(controller: BerryBlenderController): Promise<void>;
  /** Estuche de Pokécubos para elegir uno (FASE 20): el comedero del Safari o dárselo a la dama; -1 si se cierra sin elegir. */
  choosePokeblock?(pokeblocks: readonly Pokeblock[], mode?: 'feeder' | 'lady'): Promise<number>;
  /**
   * Elegir la mitad del equipo para un combate con pareja (ChooseHalfPartyForBattle): hasta `max` Pokémon en orden;
   * devuelve sus índices o null si se cancela.
   */
  /** `rules`: en el Frente, quién puede entrar (puestos), el mínimo y sin especies ni objetos repetidos. */
  chooseHalfParty(max: number, rules?: { readonly eligible?: readonly number[]; readonly min?: number; readonly distinct?: boolean }): Promise<number[] | null>;
  /** La vista previa de un sitio, con el mapa ya dibujado y en negro; al acabar, el mapa está a la vista. B la salta. */
  showMapPreview?(view: { readonly image: string; readonly name: string | null; readonly style: 'fade_in' | 'cave' | 'basic'; readonly frames: number; readonly fade?: { readonly in: number; readonly out: number } }): Promise<void>;
  /** Un barco rápido cruza la pantalla (seagallop.c): empieza y acaba en negro. */
  playFerry?(view: { readonly eastbound: boolean; readonly sound: string }): Promise<void>;
  /** Un barco del mapa se va hacia la izquierda, con su estela y su humo (ss_anne.c). */
  playShipDeparture?(localId: number): Promise<void>;
  /** El minijuego de minería, de la primera frase a la última. */
  playMining?(controller: MiningController): Promise<void>;
  /** Elegir equipo antes de combatir (bxpy_interface.c): los sitios de los elegidos en `view.player`, en orden. */
  bringPick?(view: BringPickView): Promise<readonly number[]>;
  /**
   * El cuadro del torneo del Domo (CB2_TourneyTree): en `opponent`, solo la ficha del próximo rival; en `tree`/`previous`,
   * el cuadro con su cursor (fichas de participantes y de combates); en `static`, el cuadro sin cursor (A o B para salir).
   */
  showDomeTree?(view: DomeTreeView): Promise<void>;
  /** ShowMapNamePopup: el cartel del nombre del mapa (en la Pirámide, `floor`: el piso 0–6 o 7 en la cima). */
  showMapName?(name: string, floor?: number): Promise<void>;
  /** El radio de luz de la Pirámide (pyramidLightRadius, en píxeles alrededor del jugador). */
  setLightRadius?(radius: number): Promise<void>;
  /**
   * Mezcla toda la pantalla hacia un color y vuelve (BlendPalettes: sube `step` niveles de 16 por fotograma y baja igual),
   * `times` veces (StatusInflictionScreenFlash del Pike: gris, 3 veces, de 2 en 2).
   */
  blendFlash?(color: number, times: number, step: number): Promise<void>;
  /** BattlePyramidStartMenu: el menú START con las opciones de la Pirámide. */
  openStartMenu?(variant: 'pyramid'): Promise<void>;
  /** DoDomeConfetti: el confeti de campeón en la sala del Domo (no espera a que acabe). */
  playDomeConfetti?(): Promise<void>;
  /** La pantalla de alquiler de la Fábrica (DoBattleFactorySelectScreen): los tres elegidos de los seis, en orden. */
  factorySelect?(mons: readonly PokemonData[]): Promise<number[]>;
  /** La pantalla de cambio de la Fábrica (DoBattleFactorySwapScreen): cuál se da y cuál se toma, o null si no cambia. */
  factorySwap?(party: readonly PokemonData[], opponent: readonly PokemonData[]): Promise<{ readonly player: number; readonly enemy: number } | null>;
  /** Una pantalla de las competiciones de Pokémon. Lo que se ha elegido en ella, o `null`. */
  athletics?(screen: import('./AthleticsScreens').AthleticsScreen): Promise<readonly number[] | null>;
  /** El menú del equipo para elegir un Pokémon (PARTY_ACTION_CHOOSE_MON): su índice o -1. */
  choosePartyMon?(): Promise<number>;
  /** La Mochila de la Pirámide para tirar objetos (PYRAMIDBAG_LOC_CHOOSE_TOSS). */
  tossPyramidItems?(): Promise<void>;
  /** showcontestpainting (contest_painting.c): el cuadro de un ganador; se cierra con A o B. */
  showContestPainting?(painting: ContestPainting): Promise<void>;
  /**
   * Una escena de la historia propia del juego (`GameDefinition.scenes`), a pantalla completa. `variant`: VAR_0x8004, lo que el
   * script pide de ella. Resuelve al volver al mapa.
   */
  playStoryScene?(view: { readonly id: string; readonly variant: number }): Promise<void>;
  /** Escena del teleférico (cable_car.c): `down` = de bajada. */
  playCableCar(down: boolean): Promise<void>;
  /** ShakeCamera: mueve la cámara ±vertical/±horizontal píxeles, `shakes` veces, cada `delay` fotogramas. */
  shakeCamera(shake: { readonly vertical: number; readonly horizontal: number; readonly shakes: number; readonly delay: number }): Promise<void>;
  /**
   * Efecto de los orbes (Task_OrbEffect de field_screen_effect.c): un círculo rojo o azul que crece desde (centerX,
   * centerY) de la pantalla y la cámara que tiembla. Resuelve cuando el círculo ha crecido; sigue hasta fadeOutOrbEffect.
   */
  startOrbEffect?(orb: { readonly blue: boolean; readonly centerX: number; readonly centerY: number }): Promise<void>;
  /**
   * FldEff_PokecenterHeal: una bola cada 25 fotogramas (`hooks.ball` al ponerla), 32 después la sintonía
   * (`hooks.fanfare`), el parpadeo de las bolas y del monitor; se resuelve al quitar las bolas.
   */
  playHealMachine?(count: number, machine: BallMachine, hooks: { ball(): void; fanfare(): void }): Promise<void>;
  /**
   * Salón de la Fama (hall_of_fame.c): los Pokémon del equipo uno a uno, la bienvenida con confeti y el jugador; `save`
   * guarda la partida (tras "Guardando… no apagues").
   */
  showHallOfFame?(view: HallOfFameView, hooks: { save(): Promise<void> }): Promise<void>;
  /**
   * Texto en braille (ScrCmd_braillemessage): una ventana centrada con los códigos de 6 puntos (−1 = salto de línea);
   * con `wait`, espera A o B y la cierra (braillemsgbox).
   */
  showBraille?(codes: readonly number[], options: { readonly wait: boolean; /** En el cuadro de diálogo, en vez de en su ventana. */ readonly dialog?: boolean }): Promise<void>;
  /** BrailleCursorToggle: la flecha que sube y baja detrás del cartel en braille, en esa casilla de la pantalla (en píxeles); `null` la quita. */
  brailleCursor?(at: { readonly x: number; readonly y: number } | null): void;
  /**
   * Pone en marcha un ciclo de casillas de ese mapa (las luces de la Liga), aunque aún no se haya dibujado. `state` dice en cada fotograma si avanza, espera o se queda ya con su
   * último dibujo; con `fresh` a falso no empieza: solo espera a quedarse con él.
   */
  playTileCycle?(cycle: string, map: string, state: () => 'run' | 'wait' | 'settle', fresh: boolean): void;
  /**
   * El ojo de buey del S.S. Tidal: el barco fijo en la pantalla mientras `step` mueve al jugador (true al acabar el
   * viaje); con A, se sale tras el paso en curso.
   */
  porthole?(view: { readonly ship: string; readonly facing: 'left' | 'right'; readonly screen: readonly [number, number] }, step: () => Promise<boolean>): Promise<void>;
  /** Un objeto registrado que se usa en una pantalla (el estuche de Pokécubos, los que cambian de forma, la Poké Flauta…). */
  useItemOnScreen?(itemId: string): Promise<void>;
  /** El diploma de la Pokédex (CB2_ShowDiploma): el nacional o el regional, hasta pulsar A o B. Con `bond`, el que se da por la amistad con un Pokémon. */
  showDiploma?(view: DiplomaView): Promise<void>;
  /**
   * special SaveGame (start_menu.c): el diálogo de guardar la partida; true si se guardó (SAVE_SUCCESS). `write` guarda
   * en la ranura elegida (el script corre dentro de un comando: no se puede usar el bus).
   */
  saveGame?(write: (slot: string) => Promise<boolean>): Promise<boolean>;
  /** La ventana de los Puntos de Batalla (ShowBattlePointsWindow, UpdateBattlePointsWindow) y cerrarla. */
  showBattlePoints?(points: number): Promise<void>;
  /** El cuadro de los ahorros: lo guardado y lo que se lleva encima (null = quitarlo). */
  showSavings?(view: { readonly saved: number; readonly held: number } | null): Promise<void>;
  /** Pide una cantidad grande, cifra a cifra, hasta `max`; 0 si se cancela. */
  chooseAmount?(max: number): Promise<number>;
  closeBattlePoints?(): Promise<void>;
  /** SetCameraPanning: la cámara desplazada esos píxeles respecto al jugador. */
  setCameraPanning?(x: number, y: number): Promise<void>;
  /**
   * El tablón de tiempos de la Colina Entrenador (PrintOnTrainerHillRecordsWindow): el título, cada modo con su mejor
   * tiempo ("TIME CLEARED" y minutos, segundos y centésimas); se cierra con A o B.
   */
  showTrainerHillRecords?(view: {
    readonly title: string;
    readonly cleared: string;
    readonly time: string;
    readonly modes: readonly string[];
    readonly times: readonly { readonly minutes: number; readonly seconds: number; readonly fraction: number }[];
  }): Promise<void>;
  /** closebraillemessage. */
  closeBraille?(): Promise<void>;
  /** El Salón de la Fama del PC (CB2_DoHallOfFamePC): los equipos guardados; se vuelve al menú del PC. */
  showHallOfFamePC?(view: HallOfFamePcView): Promise<void>;
  /** Créditos (credits.c), hasta "THE END". */
  showCredits?(view: CreditsView): Promise<void>;
  /** Reinicio del juego (DoSoftReset): de vuelta a la pantalla de título. */
  softReset?(): Promise<void>;
  /**
   * Ventana de récords (ShowPokemonJumpRecords…): centrada, del ancho del título o del texto más largo + `numberPad`
   * (en casillas pares); el título centrado arriba y cada fila con su número a la derecha. Espera A o B.
   */
  showRecordsBoard?(board: { readonly title: string; readonly top: number; readonly height: number; readonly numberPad: number; readonly rows: readonly { readonly text: string; readonly value: string; readonly textY: number; readonly numberY: number }[] }): Promise<void>;
  /** Suelta sobre el mapa las partículas de un emisor (`particles/sheets.json`); acaba cuando empiezan a verse. */
  playParticles?(group: string, emitter: string, mirrored: boolean): Promise<void>;
  /** Espera a que acaben las que hay. */
  waitParticles?(): Promise<void>;
  /** Quita las de un grupo. */
  clearParticles?(group: string): Promise<void>;
  /** Tinte del mapa según la hora (OW_ENABLE_DNS): multiplicador por canal de 0 a 256, o null sin tinte. */
  setTimeTint?(tint: readonly [number, number, number] | null): void;
  /** Enciende estas luces del mapa y apaga las demás (UpdateLightSprite). */
  setNightLights?(lights: readonly NightLight[]): void;
  /** FieldCB_RushInjuredPokemonToCenter: el texto blanco sobre la pantalla en negro tras perder (espera A). */
  showWhiteoutMessage?(pages: readonly string[]): Promise<void>;
  /** SpawnCameraObject: la cámara pasa a seguir a un objeto invisible en esa casilla. */
  spawnCameraObject?(at: TilePositionData, /** En esa casilla aunque la cámara vaya desplazada. */ exact?: boolean): Promise<void>;
  /** applymovement LOCALID_CAMERA: mueve ese objeto (y con él la cámara). */
  moveCameraObject?(steps: readonly MovementStep[]): Promise<void>;
  /** RemoveCameraObject: la cámara vuelve a seguir al jugador. */
  removeCameraObject?(): Promise<void>;
  /** FadeOutOrbEffect: la mezcla de color se apaga poco a poco y se quita el efecto. */
  fadeOutOrbEffect?(): Promise<void>;
  /**
   * Un efecto de campo animado en una casilla (la ceniza que se levanta…): aparece a los `delayFrames` fotogramas
   * y la promesa se cumple entonces (la animación sigue sola hasta acabar).
   */
  playFieldEffect(name: string, at: TilePositionData, delayFrames: number, options?: { readonly flipX?: boolean; /** Píxeles por debajo del centro de la casilla. */ readonly dy?: number }): Promise<void>;
  /**
   * La pantalla del Recordador de Movimientos (move_relearner.c): la lista a la derecha, los datos del movimiento a
   * la izquierda y los mensajes abajo. Cada vez que se elige un movimiento (índice) o se sale (-1), `onChoose`
   * recibe la interfaz de la pantalla (sus mensajes, el sí/no y la ficha para olvidar) y devuelve true para cerrarla.
   */
  runMoveRelearner(view: MoveRelearnerView, onChoose: MoveRelearnerChoice): Promise<void>;
  /** El PC de adornos (decoration.c): el menú encima del mapa. */
  runDecorationMenu(controller: DecorationController): Promise<void>;
  /**
   * Elegir sitio en el mapa (Task_SelectLocation): la cámara sigue al cursor (el adorno parpadeando o la caja de
   * GUARDAR) y el jugador se ve decorando; A devuelve la casilla y B null. La vista sigue hasta `endDecorationSpot`.
   */
  pickDecorationSpot(request: DecorationSpotRequest): Promise<TilePositionData | null>;
  endDecorationSpot(): Promise<void>;
  /** La mochila para darle o enseñarle un objeto a la dama de Lilycove (ITEMMENULOCATION_FAVOR_LADY / _QUIZ_LADY). */
  chooseBagItem(mode: 'favor_lady' | 'quiz_lady' | 'apprentice'): Promise<string | null>;
  /**
   * Una ventana con marco y líneas de texto (centradas, o desde `x` a la izquierda o terminando en `x` a la derecha):
   * la planta del ascensor, los récords de la licuadora…, hasta `closeTextWindow`.
   */
  showTextWindow(rect: { readonly left: number; readonly top: number; readonly width: number; readonly height: number }, lines: readonly TextWindowLine[]): Promise<void>;
  closeTextWindow(): Promise<void>;
  /** Dibuja las puertas giratorias del mapa (RotatingGate_InitPuzzleAndGraphics). */
  showRotatingGates(gates: readonly RotatingGateView[]): Promise<void>;
  /** Gira una puerta 90° (SpriteCallback_RotatingGate); `fast` al correr o en bici. */
  rotateGate(index: number, rotation: 'clockwise' | 'anticlockwise', fast: boolean): Promise<void>;
  /** Una máquina del mapa hace un viaje con el jugador encima. */
  rideMachine?(index: number, ride: MachineRide): Promise<void>;
  /** Pone una máquina en uno de sus sitios; antes, pasa una vez los dibujos de `clip`. */
  setMachine?(index: number, place: number, clip?: MachineClip): Promise<void>;
  /** Baja el objeto `pixelsPerFrame` píxeles por fotograma hasta que llega a la altura del jugador. */
  descendObject(target: number, pixelsPerFrame: number): Promise<void>;
  /** Un sprite suelto cae por la pantalla y se deshace (el fósil de la Torre Espejismo). */
  playFallingSprite(sprite: FallingSprite): Promise<void>;
  /** Leer una carta (ReadMail): hasta que se pulse A o B. */
  readMail(view: MailView): Promise<void>;
  /** Pone el fotograma `frame` de la hoja de un objeto inanimado (los colores de la roca del puzle). */
  setObjectFrame?(target: number, frame: number): Promise<void>;
  /** Lleva un objeto en línea recta a otra casilla en `frames` fotogramas (FldEff_MoveDeoxysRock). */
  slideObject?(target: number, to: TilePositionData, frames: number): Promise<void>;
  /** Un objeto tiembla con la cámara y estalla (FldEff_DestroyDeoxysRock); `onBurst`, al estallar. */
  shatterObject?(target: number, effect: ShatterEffect, onBurst: () => void): Promise<void>;
  /** SetMewAboveGrass: el objeto por delante de la hierba; con `emerging`, además, la hierba de la que sale. */
  setObjectAboveGrass?(target: number, options: { readonly emerging: boolean; readonly front: boolean }): Promise<void>;
  /** DestroyMewEmergingGrassSprite: quita la hierba de `setObjectAboveGrass`. */
  clearEmergingGrass?(): Promise<void>;
  moveObject(target: PresenterTarget, steps: readonly MovementStep[]): Promise<void>;
  /** Muestra/oculta un objeto; para mostrar uno que no existía hace falta su evento. */
  setObjectVisible(target: number, visible: boolean, event: MapObjectEvent | null): Promise<void>;
  setObjectPosition(target: PresenterTarget, position: TilePositionData, facing: Direction): Promise<void>;
  faceObject(target: PresenterTarget, direction: Direction): Promise<void>;
  delay(ms: number): Promise<void>;
  /** Pone la pantalla en gris y con sus bandas para el resumen de la aventura (quest_log.c). Sin esto, no se enseña. */
  openRecap?(): RecapScreen | null;
  /**
   * El Pokémon que usa un movimiento de campo cruza la pantalla y grita (FLDEFF_FIELD_MOVE_SHOW_MON); con `pose`, antes el
   * jugador se quita la gorra (SetPlayerAvatarFieldMove).
   */
  /** El jugador embiste el árbol que tiene delante y caen hojas; acaba cuando el árbol se queda quieto. */
  playTreeShake?(tree: { readonly x: number; readonly y: number }, facing: Direction): Promise<void>;
  /** Treparrocas: subirse a la pared, un tramo (también en diagonal) o el salto de llegada. */
  playRockClimb?(step: { readonly kind: 'mount' | 'ride' | 'dismount'; readonly to: { readonly x: number; readonly y: number }; readonly facing: Direction }): Promise<void>;
  /** La pose de usar un movimiento de campo, sin ningún Pokémon (el Buscapelea). */
  playPlayerPose?(): Promise<void>;
  /** El Zahorí que se lleva puesto (null: guardado). `sounds`: pita al cambiar de ritmo. */
  showDowsing?(view: { readonly state: DowsingState; readonly sounds: boolean } | null): Promise<void>;
  /** El dibujo de un objeto conseguido y, si `description`, lo que hace (null: se quita). */
  showItemDescription?(view: { readonly icon: string; readonly description: string | null } | null): Promise<void>;
  showFieldMoveMon(mon: PokemonData, options: { readonly pose: boolean }): Promise<void>;
  /**
   * Cómo se va o llega el jugador en los cambios de mapa especiales: `out` antes del fundido e `in` con el mapa nuevo a la
   * vista y el jugador oculto (lo vuelve a mostrar).
   */
  playWarpEffect?(effect: WarpEffect, phase: 'out' | 'in'): Promise<void>;
  /**
   * Escena de evolución (evolution_scene.c). Con `canStop`, B la detiene: devuelve false si se ha cancelado. La
   * pantalla sigue abierta (los mensajes y las preguntas salen en ella) hasta `closeEvolution`.
   */
  playEvolution(view: EvolutionView): Promise<boolean>;
  closeEvolution?(): Promise<void>;
  /** Escena de un intercambio (trade.c): se va un Pokémon y llega el otro. */
  playTrade(view: TradeView): Promise<void>;
  /** Escena de eclosión (egg_hatch.c): el huevo se mueve, se agrieta, estalla y aparece el Pokémon. */
  playEggHatch?(speciesId: string, shiny: boolean, personality: number, gender?: string): Promise<void>;
  /**
   * Pantalla del sistema de frases: el jugador elige palabras de los grupos para cada
   * hueco. Devuelve la frase (EC_EMPTY_WORD en los huecos vacíos) o null si cancela.
   */
  composeEasyChat(request: EasyChatRequest): Promise<readonly number[] | null>;
  /**
   * Minijuego de la pesca (fishing.c): la caña fuera, los puntos de cada ronda (A
   * antes de tiempo la recoge), "¡Ha picado!" y pulsar A dentro de `reelFrames`.
   * Devuelve si se ha enganchado. No muestra el mensaje final.
   */
  playFishing(plan: FishingPlan, texts: { readonly bite: string }): Promise<FishingResult>;
  /**
   * Tragaperras (slot_machine.c): la escena juega con `game` (meter fichas, STOP en cada
   * rodillo, REEL TIME y premios) hasta que el jugador se levanta o se queda sin fichas.
   */
  playSlotMachine(game: SlotMachineGame, view: GameCornerView): Promise<void>;
  /** La tragaperras de tres rodillos y cinco líneas (slot_machine.c de pokefirered), hasta que el jugador se levanta. */
  playLineSlots?(game: LineSlotsGame, view: GameCornerView): Promise<void>;
  /** Enseña una escena de cine en 3D, plano a plano, y deja la pantalla en negro. */
  playFilm?(film: Film): Promise<void>;
  /** Pone encima del mapa el efecto con ese número (`object`: sobre quién, si es de los que van sobre alguien); resuelve cuando se acaba o, si se repite, en cuanto se ve. */
  showMapEffect?(stage: MapStage, index: number, object?: number): Promise<void>;
  /** Quita el efecto que esté en el sitio de ese; si no hay ninguno con ese número, todos. */
  hideMapEffect?(stage: MapStage, index: number): Promise<void>;
  /** Lleva la cámara a mirar a otro sitio, o de vuelta al jugador (`null`). */
  panCamera?(spot: CameraSpot | null): Promise<void>;
  /** Alguien baja del cielo hasta donde está. */
  flyDown?(descent: MapDescent): Promise<void>;
  /** Vuelve a dibujar al jugador: se ha puesto o quitado un traje. */
  refreshPlayer?(): Promise<void>;
  /**
   * Con la escena de una foto ya puesta y la pantalla en negro, la enseña. Con `shutter`, el visor de la cámara y el disparo, y vuelve al negro sola. Si no, la
   * foto con su pie hasta que se pulsa algo: devuelve 0 si se deja, o -1 y 1 para la de antes y la de después (con `many`).
   */
  showPhoto?(view: { readonly shutter?: string; readonly caption?: string; readonly many?: boolean }): Promise<number>;
  /** El álbum de fotos, desde la número `at` y con la pantalla en negro: se cambian de sitio, se borran, y al elegir una se devuelve cuál (`null`, se cierra). */
  openPhotoAlbum?(album: PhotoAlbumController, at: number): Promise<number | null>;
  /** Las cápsulas de las Poké Balls (ball_capsule_editor.c), desde la número `at`. Devuelve cuál se le quiere poner a un Pokémon, o `null` al salir. */
  openSealCase?(box: SealCaseController, at: number): Promise<{ readonly capsule: number } | null>;
  /** Viste a un Pokémon (dress_up.c). Devuelve la foto que se guarda, o `null`. */
  openDressUp?(box: DressUpController): Promise<FashionPhoto | null>;
  /** Enseña una de esas fotos (accessory_portrait.c): el retrato del Pokémon y el título. */
  showFashionPhoto?(photo: FashionPhoto, view: { readonly picture: string; readonly title: string }): Promise<void>;
  /** El tablero de las zonas del Safari (safari_area_customizer), hasta que se sale. */
  openAreaBoard?(board: AreaBoardController): Promise<void>;
  /** La lista de objetos que se pueden poner (safari_decoration): cuál se elige, o `null`. */
  openAreaObjects?(list: AreaObjectsController): Promise<number | null>;
  /** Vuelve a poner lo que hay suelto por el mapa: ha cambiado. */
  refreshMachines?(machines: readonly MapMachine[]): Promise<void>;
  /** El juego de levantar cartas (voltorb_flip.c), mano tras mano hasta que el jugador se levanta. */
  playFlipCards?(game: FlipCardsGame, view: GameCornerView): Promise<void>;
  /** El puzle de piezas número `index`, hasta que se resuelve o se deja. Devuelve si se ha resuelto. */
  playTilePuzzle?(game: TilePuzzleGame, view: { readonly index: number; readonly sounds: TilePuzzleRules['sounds'] }): Promise<boolean>;
  /** Las tarjetas de rascar, una detrás de otra; lo que ha tocado queda en cada una (`prize`). */
  playScratchCards?(cards: readonly ScratchCard[], view: { readonly sounds: ScratchCardsRules['sounds']; readonly nameOf: (item: string) => string }): Promise<void>;
  /** Enseña un cartel dibujado (ruta en `assets/`) en medio de la pantalla hasta que se pulsa A o B. */
  showPlaque?(picture: string): Promise<void>;
  /** Ruleta (roulette.c): apuesta y bolas hasta que el jugador deja de jugar o no le llega. */
  playRoulette(game: RouletteGame, view: GameCornerView): Promise<void>;
  /** Clima en pantalla (lluvia, tormenta de arena, niebla…; 'none' lo quita). */
  setWeather(weather: string): Promise<void>;
  /** Oscuridad alrededor del jugador (0 = luz normal … 8 = a oscuras); `animate` la abre poco a poco. */
  setFlashLevel(level: number, animate: boolean): Promise<void>;
  /** Cambia casillas del mapa dibujado (setmetatile): metatile nuevo y si tiene capa superior. */
  setMetatiles(changes: readonly (MetatileChange & { readonly above: boolean })[]): Promise<void>;
}

/** Lo que muestra el Salón de la Fama al entrar el equipo. */
export interface HallOfFameView {
  readonly team: readonly HallOfFameMon[];
  readonly playerName: string;
  readonly trainerId: number;
  readonly playTimeMs: number;
  readonly gender: 'male' | 'female';
  /** IsNationalPokedexEnabled: el número de la Pokédex nacional (4 cifras) o el regional (3). */
  readonly nationalDex: boolean;
}

/** El Salón de la Fama del PC: los equipos (del más antiguo al más reciente) y cuántas veces se entró (GAME_STAT_ENTERED_HOF). */
export interface HallOfFamePcView {
  readonly teams: readonly HallOfFameTeam[];
  readonly entered: number;
  readonly nationalDex: boolean;
}

/** Lo que necesitan los créditos: el género del jugador y las especies capturadas (los Pokémon que salen). */
export interface CreditsView {
  readonly gender: 'male' | 'female';
  readonly caught: readonly string[];
  /** El inicial (GetStarterPokemon(VAR_STARTER_MON)): la última diapositiva. */
  readonly starter: string | null;
  /** gHasHallOfFameRecords: ya se había terminado antes, y con B se aceleran. */
  readonly replay: boolean;
}
