import type { GameApplication } from '@pokejs/core';
import { SAVE_SLOT } from '../menus/settings';

/**
 * Cada juego tiene una sola partida, pero antes hubo tres ranuras: si la de siempre está vacía y hay partida en otra, se copia la
 * más reciente, para que siga saliendo en CONTINUAR. No se borra ninguna.
 * @param ignored Ranuras que no son del jugador (la de las partidas de prueba).
 */
export const adoptOldSave = async ({ queries, commands }: Pick<GameApplication, 'queries' | 'commands'>, ignored: readonly string[]): Promise<void> => {
  const saves = (await queries.listSaves()).filter((save) => !ignored.includes(save.slot));
  if (saves.some((save) => save.slot === SAVE_SLOT)) return;
  const [latest] = [...saves].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const data = latest ? await queries.exportSave(latest.slot) : null;
  if (data) await commands.dispatch({ type: 'game.import_save', slot: SAVE_SLOT, data });
};
