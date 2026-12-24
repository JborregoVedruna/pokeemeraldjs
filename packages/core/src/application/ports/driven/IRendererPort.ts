import type { BattleTransitionView } from '../../../domain/battle/BattleTransition';
import type { BattleEnvironment } from '../../../domain/battle/BattleEnvironment';
import type { BattleState } from '../../../domain/battle/BattleTypes';
import type { DomainEvent } from '../../../domain/events/DomainEvent';
import type { PlayerState } from '../../../domain/player/PlayerState';
import type { WorldMap } from '../../../domain/world/WorldMap';
import type { PokemonData } from '../../../domain/pokemon/PokemonInstance';
import type { InventoryData } from '../../../domain/items/Inventory';

/** Datos del jugador que la escena de combate necesita para sus menús. */
export interface BattleViewContext {
  readonly inventory: InventoryData;
  /** Dónde se combate (BATTLE_ENVIRONMENT_*); solo al empezar. */
  readonly environment?: BattleEnvironment;
  /** El fondo que se dibuja; sin decirlo, el del sitio. */
  readonly backdrop?: BattleEnvironment;
  /** El jugador (su dibujo de espaldas al empezar). */
  readonly playerGender?: 'male' | 'female';
  /** Otro personaje en su sitio (combates que solo se miran). */
  readonly playerBack?: string;
}

/** Lo que hace solo quien lucha en un combate que se mira: elegir el ataque, o retirar al suyo y capturar al salvaje. */
export type DemoBattleStep =
  | { readonly kind: 'attack'; readonly state: BattleState; readonly prompt?: string }
  /** `alone`: sin Pokémon propio, así que ya está él en escena. */
  | { readonly kind: 'catch'; readonly state: BattleState; readonly ball: string; readonly name: string; readonly prompt?: string; readonly caught?: string; readonly beforeThrow?: string | null; readonly alone?: boolean };

export type RenderMode = 'boot' | 'overworld' | 'battle' | 'menu';

/**
 * Driven port de presentación. Las operaciones devuelven promesas que se
 * resuelven cuando termina la animación, para que los casos de uso puedan
 * esperar (p. ej. no aceptar otro paso hasta completar la interpolación).
 */
import type { IScriptPresenterPort } from './IScriptPresenterPort';

export interface IRendererPort extends IScriptPresenterPort {
  setMode(mode: RenderMode): Promise<void>;
  showMap(map: WorldMap, player: PlayerState): Promise<void>;
  /** La transición de entrada al combate, sobre el mapa; al acabar, la pantalla está en negro. */
  /** ¿Hay un cuadro de texto o un menú delante? Entonces los personajes del mapa no se mueven (FreezeObjectEvents). */
  isWorldFrozen?(): boolean;
  battleTransition?(view: BattleTransitionView): Promise<void>;
  battleDemo?(step: DemoBattleStep): Promise<void>;
  showBattle(state: BattleState, context: BattleViewContext): Promise<void>;
  /** Estado autoritativo tras cada transición (menús: PP, equipo, objetos). */
  updateBattle(state: BattleState, context: BattleViewContext): Promise<void>;
  /** Reproduce un evento de dominio (movimiento, daño, mensaje...). */
  play(event: DomainEvent): Promise<void>;
  playSequence(events: readonly DomainEvent[]): Promise<void>;
  /** Texto en el cuadro del combate (aprender un movimiento a mitad de combate). */
  battleMessage(pages: readonly string[]): Promise<void>;
  /** Pregunta sí/no del combate (la última página lleva el cuadro SÍ/NO). */
  battleAsk(pages: readonly string[]): Promise<boolean>;
  /** Plegaria Vital: el equipo para elegir un debilitado (PARTY_ACTION_CHOOSE_FAINTED_MON); su índice. */
  battleChooseFainted(): Promise<number>;
  /** DisplayCaughtMonDexPage: la ficha de la Pokédex de un recién capturado; se cierra con cualquier botón. */
  battleDexPage?(speciesId: string, number: string, shiny: boolean): Promise<void>;
  /** Pantalla de nombre dentro del combate (Cmd_trygivecaughtmonnick). */
  battleAskName?(options: { readonly maxLength: number; readonly speciesId: string; readonly speciesName: string; readonly gender: 'male' | 'female' | 'genderless' }): Promise<string>;
  /** PARTY_ACTION_SEND_MON_TO_BOX: el del equipo que se manda al PC (los de `locked` saben una MO); su índice o -1. */
  battleChooseForBox?(party: readonly PokemonData[], locked: readonly number[]): Promise<number>;
  /** ShowPartyMenuToShowcaseMultiBattleParty: los tres del jugador y los tres del compañero, antes de luchar juntos (`frames`, lo que se quedan). */
  showMultiParties?(own: readonly PokemonData[], partner: readonly PokemonData[], frames: number): Promise<void>;
  /** Fundido a negro (o a blanco, con `white`) y de vuelta. */
  fadeOut(durationMs: number, white?: boolean): Promise<void>;
  fadeIn(durationMs: number, white?: boolean): Promise<void>;
}
