import { type FriendshipContext, soothingItems } from '../../domain/pokemon/Friendship';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { GameSession } from '../session/GameSession';

/** Lo que hace falta para cambiar la amistad: la zona en la que se está y los objetos que la aumentan. */
export const friendshipContext = async (session: GameSession, data: Pick<IDataRepositoryPort, 'getAllItems'>): Promise<FriendshipContext> => {
  // Sin catálogo de objetos (pruebas mínimas), ninguno la aumenta.
  const items = typeof data.getAllItems === 'function' ? await data.getAllItems().catch(() => null) : null;
  return { mapSection: session.currentMap?.data.regionMapSection ?? null, soothing: soothingItems(items?.values() ?? []) };
};
