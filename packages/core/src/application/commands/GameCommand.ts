import type { BattleAction } from '../../domain/battle/BattleTypes';
import type { GameMenu } from '../../domain/events/DomainEvent';
import type { BagSort } from '../../domain/items/BagSort';
import type { ItemId, Pocket } from '../../domain/items/Item';
import type { PokemonUid } from '../../domain/pokemon/PokemonInstance';
import type { PokedexView } from '../../domain/pokedex/PokedexList';
import type { DexNavArea } from '../../domain/dexnav/DexNav';
import type { Direction } from '../../domain/world/Direction';
import type { NewGameInput } from '../use-cases/NewGameUseCase';

/**
 * Comandos de entrada. Teclado, gamepad, controles táctiles de Astro o
 * la propia UI de Phaser emiten exactamente los mismos comandos.
 */
export type GameCommand =
  | { readonly type: 'player.move'; readonly direction: Direction; readonly running: boolean; /** Bici Acrobática: B pulsado (saltitos). */ readonly hop?: boolean; /** A pulsado: despacio, si se busca con el DexNav. */ readonly creep?: boolean; /** Movimiento forzado sin girarse (rodar cuesta abajo). */ readonly slide?: boolean; /** Paso forzado por la casilla. */ readonly forced?: { readonly frames: number; readonly still: boolean; readonly spin?: true } }
  | { readonly type: 'player.interact' }
  /** Buscar a uno con el DexNav, desde su pantalla o con R (el registrado). */
  | { readonly type: 'dexnav.search'; readonly species: string; readonly area: DexNavArea }
  | { readonly type: 'dexnav.search_registered' }
  /** Latido del mundo (lo envía la escena cada poco): los NPC deambulan o miran alrededor. */
  /** `brake`: B pulsado (frena en la bajada del Camino de Bicis). */
  | { readonly type: 'world.tick'; readonly brake?: boolean }
  | { readonly type: 'ui.cancel' }
  | { readonly type: 'ui.open_menu'; readonly menu: GameMenu }
  /** Cómo se deja la Pokédex al cerrarla (el modo y el orden de la lista). */
  | { readonly type: 'pokedex.set_view'; readonly view: PokedexView }
  /** Si el mapa del POKéNAV se deja ampliado (gSaveBlock2Ptr->regionMapZoom). */
  | { readonly type: 'pokenav.set_zoom'; readonly zoomed: boolean }
  /** RETIRARSE del menú START en la Zona Safari (SafariZoneRetirePrompt). */
  | { readonly type: 'safari.retire' }
  /** El menú START de la Pirámide: DESCANSAR (guardar y salir) o RETIRARSE. */
  | { readonly type: 'pyramid.menu'; readonly action: 'rest' | 'retire' }
  | { readonly type: 'ui.close_menu'; readonly menu: GameMenu }
  | { readonly type: 'battle.submit_actions'; readonly actions: readonly BattleAction[] }
  | { readonly type: 'battle.replace'; readonly partyIndex: number }
  /** ESTILO CAMBIO: cambiar (índice) o no (null) cuando el rival va a sacar a otro. */
  | { readonly type: 'battle.catch'; readonly itemId: ItemId | null }
  /** Cambia de sitio dos movimientos del Pokémon de ese hueco (hasta la 3.ª generación). */
  | { readonly type: 'battle.swap_moves'; readonly slot: number; readonly a: number; readonly b: number }
  | { readonly type: 'battle.shift'; readonly partyIndex: number | null }
  | { readonly type: 'item.register'; readonly itemId: ItemId }
  /** Tirar objetos de la mochila (TIRAR): no se pueden tirar los objetos clave. */
  | { readonly type: 'item.toss'; readonly itemId: ItemId; readonly quantity: number; /** De la Mochila de la Pirámide guardada. */ readonly pyramid?: boolean }
  /** SELECT en la mochila: lleva el objeto `from` delante del que está en `to`. En la Pirámide, su lista única. */
  | { readonly type: 'item.move'; readonly pocket: Pocket | 'pyramid'; readonly from: number; readonly to: number }
  /** START en la mochila: ordena el bolsillo. */
  | { readonly type: 'item.sort'; readonly pocket: Pocket; readonly by: BagSort }
  | { readonly type: 'item.use_registered' }
  /** Volar a una zona marcada en el mapa. */
  | { readonly type: 'map.fly'; readonly section: string }
  | { readonly type: 'item.use'; readonly itemId: ItemId; readonly targetUid: PokemonUid | null; readonly forgetMoveIndex?: number | null; readonly moveIndex?: number | null; readonly secondUid?: PokemonUid | null; readonly choice?: number | null }
  /** Enseña el movimiento que deja pendiente un cambio de forma (FormChangeTeachMove). */
  | { readonly type: 'party.form_move'; readonly forgetMoveIndex?: number | null }
  | { readonly type: 'party.reorder'; readonly from: number; readonly to: number }
  /** OBJETO > DAR / QUITAR desde el equipo. */
  | { readonly type: 'party.give_item'; readonly partyIndex: number; readonly itemId: string }
  | { readonly type: 'party.take_item'; readonly partyIndex: number }
  /** Movimiento de campo desde el menú del equipo (FIELD_MOVE_*); `targetIndex` para Ovoescudo/Batido. */
  | { readonly type: 'party.field_move'; readonly partyIndex: number; readonly fieldMove: string; readonly targetIndex?: number | null }
  /** Qué eventos especiales están encendidos (EVENTOS del menú principal); se dice antes de entrar en la partida. */
  | { readonly type: 'events.activate'; readonly ids: readonly string[] }
  | { readonly type: 'game.new'; readonly options: NewGameInput }
  | { readonly type: 'game.save'; readonly slot: string }
  | { readonly type: 'game.load'; readonly slot: string }
  | { readonly type: 'game.delete_save'; readonly slot: string }
  /** Partida exportada (JSON ya leído) que se guarda en una ranura. */
  | { readonly type: 'game.import_save'; readonly slot: string; readonly data: unknown };

export type GameCommandType = GameCommand['type'];
export type GameCommandOf<T extends GameCommandType> = Extract<GameCommand, { type: T }>;
