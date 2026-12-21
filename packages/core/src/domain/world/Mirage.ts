import type { PlayerState } from '../player/PlayerState';

/**
 * IsMirageIslandPresent (time_events.c): algún Pokémon del equipo tiene los 16 bits bajos de la personalidad iguales a
 * la mitad alta del número de la isla (las dos variables de 16 bits que cambian cada día).
 */
export const isMiragePresent = (player: PlayerState, mirage: { readonly highVar: string } | undefined): boolean => {
  if (!mirage) return false;
  const rnd = player.getVar(mirage.highVar) & 0xffff;
  return player.data.party.some((m) => (m.personality & 0xffff) === rnd);
};
