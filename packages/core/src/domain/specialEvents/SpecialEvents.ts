import type { GameConfig } from '../config/GameConfig';
import type { ItemId } from '../items/Item';
import type { PlayerState } from '../player/PlayerState';

/**
 * Un evento especial del juego, de los que en su día se repartían fuera de él (Regalo Misterioso, distribuciones…). El motor
 * los enseña en EVENTOS, en el menú principal, apagados; los que se encienden pasan en la partida en la que se entre.
 *
 * Cada juego dice cuáles tiene y cómo pasa cada uno: con un guion que lo entrega (`script`), con unas flags que se ponen al
 * entrar (`flags`), o con las dos cosas.
 */
export interface SpecialEvent {
  readonly id: string;
  /** La clave de su nombre en los textos del juego. */
  readonly name: string;
  /** La clave de lo que se cuenta al encenderlo (dónde hay que ir). */
  readonly hint?: string;
  /** El guion que lo entrega: el que corre el repartidor con `trywondercardscript`. */
  readonly script?: string;
  /** Flags que se ponen al entrar en la partida con el evento encendido. */
  readonly flags?: readonly string[];
  /** Ya ha pasado: con alguna de estas flags… */
  readonly doneFlags?: readonly string[];
  /** …o con alguno de estos objetos en la mochila. Sin ninguna de las dos cosas, el evento se repite siempre. */
  readonly doneItems?: readonly string[];
}

/** ¿Ha pasado ya en esta partida? */
export const eventDone = (event: SpecialEvent, player: PlayerState): boolean =>
  (event.doneFlags ?? []).some((flag) => player.hasFlag(flag)) || (event.doneItems ?? []).some((item) => player.inventory.quantityOf(item as ItemId) > 0);

/** Los eventos encendidos que aún no han pasado, en el orden del juego. */
const pendingEvents = (config: GameConfig, player: PlayerState, active: ReadonlySet<string>): readonly SpecialEvent[] =>
  (config.specialEvents ?? []).filter((event) => active.has(event.id) && !eventDone(event, player));

/** El guion que le toca entregar al repartidor (ValidateSavedWonderCard, GetSavedRamScriptIfValid), o `null` si no hay nada para el jugador. */
export const waitingEvent = (config: GameConfig, player: PlayerState, active: ReadonlySet<string>): string | null =>
  pendingEvents(config, player, active).find((event) => event.script)?.script ?? null;

/** Pone las flags de los eventos encendidos. Devuelve el mismo jugador si no hay nada que poner. */
export const startEvents = (config: GameConfig, player: PlayerState, active: ReadonlySet<string>): PlayerState =>
  pendingEvents(config, player, active)
    .flatMap((event) => event.flags ?? [])
    .reduce((next, flag) => (next.hasFlag(flag) ? next : next.setFlag(flag)), player);
