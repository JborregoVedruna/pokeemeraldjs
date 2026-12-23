import type { PlayerState } from '../player/PlayerState';
import type { Item } from './Item';

/** Un billete que abre un destino del barco: el objeto, las flags que pone y las que dicen que ya no hace falta. */
export interface EventTicketConfig {
  readonly item: string;
  readonly flags: readonly string[];
  readonly unlessFlags: readonly string[];
}

export type EventTicketResult = 'given' | 'already' | 'no_room';

/**
 * Da un billete de evento con sus flags (lo que hacen los scripts gift_*.inc del Regalo Misterioso): nada si ya lo tuvo,
 * ya visitó su isla o no le cabe en la mochila.
 */
export const giveEventTicket = (player: PlayerState, ticket: EventTicketConfig, item: Item): { readonly player: PlayerState; readonly result: EventTicketResult } => {
  if (ticket.unlessFlags.some((f) => player.hasFlag(f)) || player.inventory.quantityOf(item.id) > 0) return { player, result: 'already' };
  const added = player.inventory.add(item.pocket, item.id, 1);
  if (!added.ok) return { player, result: 'no_room' };
  return { player: ticket.flags.reduce((p, f) => p.setFlag(f), player.withInventory(added.value)), result: 'given' };
};
