import type { FishingPlan, FishingResult } from '../../../domain/world/Fishing';
import type { SlotMachineGame } from '../../../domain/gamecorner/SlotMachine';
import type { RouletteGame } from '../../../domain/gamecorner/Roulette';

/** Lo que la escena del Casino necesita además de la partida. */
export interface GameCornerView {
  /** Sonidos y fanfarrias (ids de audio). */
  readonly sounds: Readonly<Record<string, string>>;
  /** Nombres de los Pokémon del tablero de la ruleta (por columna). */
  readonly pokeNames: readonly string[];
  /** Hora local (la ruleta la usa al lanzar la bola). */
  readonly hour: () => number;
}
import type { EasyChatGroup } from '../../../domain/easychat/EasyChat';
import type { RegionMapData, RegionMapPosition } from '../../../domain/world/RegionMap';
import type { MovementStep } from '../../../domain/scripting/Movement';
import type { Direction } from '../../../domain/world/Direction';
import type { MapObjectEvent, MetatileChange } from '../../../domain/world/WorldMap';
import type { TilePositionData } from '../../../domain/world/TilePosition';

/** Petición de la pantalla del sistema de frases. */
export interface EasyChatRequest {
  readonly title: string;
  readonly columns: number;
  /** Frase inicial (un número de palabra por hueco). */
  readonly words: readonly number[];
  readonly groups: readonly EasyChatGroup[];
}

/** Fila de una lista (tienda, PC…): texto, columna derecha (precio, cantidad) y descripción. */
export interface ListRow {
  readonly label: string;
  readonly value?: string;
  readonly description?: string;
  readonly disabled?: boolean;
}

export interface ListRequest {
  readonly title?: string;
  readonly rows: readonly ListRow[];
  readonly cancellable?: boolean;
  readonly initial?: number;
}

export interface QuantityRequest {
  readonly max: number;
  /** Precio por unidad: si se indica, se muestra el total. */
  readonly unitPrice?: number;
}

/** Lo necesario para dibujar el mapa de la región con el jugador. */
export interface RegionMapView {
  readonly data: RegionMapData;
  readonly position: RegionMapPosition | null;
  readonly gender: 'male' | 'female';
}

/** El jugador o un objeto del mapa por su local id. */
export type PresenterTarget = 'player' | number;

/**
 * Driven port de presentación de scripts (diálogos y escenas). Lo implementa
 * el renderer: cada promesa se resuelve cuando termina la animación o el
 * jugador responde.
 */
export interface IScriptPresenterPort {
  /** Muestra las páginas y espera a que el jugador avance. Con ask = 'yesno' devuelve la respuesta. */
  /** `waitForButton: false` deja la última página escrita sin esperar a A (para que siga un menú). */
  showMessage(pages: readonly string[], options: { readonly ask: 'none' | 'yesno'; readonly waitForButton?: boolean }): Promise<boolean>;
  closeMessage(): Promise<void>;
  /** Menú de opciones; devuelve el índice elegido. */
  /**
   * Menú de opciones. Con `prompt` vacío se mantiene el mensaje que ya está en pantalla.
   * Devuelve el índice elegido, o -1 si se cancela (solo si `cancellable`).
   */
  choose(prompt: string, options: readonly string[], settings?: { readonly cancellable?: boolean; readonly initial?: number }): Promise<number>;
  /** Lista con desplazamiento. Devuelve el índice elegido o -1 si se cancela. */
  chooseFromList(request: ListRequest): Promise<number>;
  /** Elegir una cantidad entre 1 y `max`. Devuelve 0 si se cancela. */
  chooseQuantity(request: QuantityRequest): Promise<number>;
  /** Redibuja un árbol de bayas (null = solo tierra). */
  updateBerryTree(target: number, tree: { readonly item: string; readonly stage: number } | null): Promise<void>;
  /** Mapa de la región a pantalla completa hasta pulsar A o B. */
  showRegionMap(view: RegionMapView): Promise<void>;
  /** Abre el POKéNAV y espera a que el jugador lo cierre. */
  openPokenav(): Promise<void>;
  /** Ventana con el dinero del jugador (null la oculta). */
  showMoney(amount: number | null): Promise<void>;
  /** Cuadro de las fichas del Casino (null = quitarlo). */
  showCoins(amount: number | null): Promise<void>;
  /** Cuadro del polvo de bayas (null = quitarlo). */
  showBerryPowder(amount: number | null): Promise<void>;
  /**
   * Pantalla para escribir un nombre (motes). Resuelve con el texto escrito
   * (vacío si se deja en blanco o se cancela).
   */
  askText(prompt: string, options: { readonly initial: string; readonly maxLength: number }): Promise<string>;
  moveObject(target: PresenterTarget, steps: readonly MovementStep[]): Promise<void>;
  /** Muestra/oculta un objeto; para mostrar uno que no existía hace falta su evento. */
  setObjectVisible(target: number, visible: boolean, event: MapObjectEvent | null): Promise<void>;
  setObjectPosition(target: PresenterTarget, position: TilePositionData, facing: Direction): Promise<void>;
  faceObject(target: PresenterTarget, direction: Direction): Promise<void>;
  delay(ms: number): Promise<void>;
  /** El Pokémon que usa un movimiento de campo aparece un momento en pantalla (FLDEFF_FIELD_MOVE_SHOW_MON). */
  showFieldMoveMon(speciesId: string): Promise<void>;
  /**
   * Escena de evolución (evolution_scene.c). Con `canStop`, B la detiene: devuelve
   * false si se ha cancelado.
   */
  playEvolution(fromSpeciesId: string, toSpeciesId: string, canStop: boolean): Promise<boolean>;
  /** Escena de un intercambio: se va un Pokémon y llega el otro. */
  playTrade(sentSpeciesId: string, receivedSpeciesId: string): Promise<void>;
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
  /** Ruleta (roulette.c): apuesta y bolas hasta que el jugador deja de jugar o no le llega. */
  playRoulette(game: RouletteGame, view: GameCornerView): Promise<void>;
  /** Clima en pantalla (lluvia, tormenta de arena, niebla…; 'none' lo quita). */
  setWeather(weather: string): Promise<void>;
  /** Oscuridad alrededor del jugador (0 = luz normal … 8 = a oscuras); `animate` la abre poco a poco. */
  setFlashLevel(level: number, animate: boolean): Promise<void>;
  /** Cambia casillas del mapa dibujado (setmetatile): metatile nuevo y si tiene capa superior. */
  setMetatiles(changes: readonly (MetatileChange & { readonly above: boolean })[]): Promise<void>;
}
