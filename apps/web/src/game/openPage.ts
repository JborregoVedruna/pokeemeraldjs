import { showGamePicker } from './gamePicker';
import { requestedGame } from './games';

/**
 * Lo que enseña la página: la portada para elegir juego o, si la dirección ya dice cuál, ese juego. El motor solo se descarga al jugar.
 * @param page El documento, con `[data-game-picker]`, `[data-game-screen]`, `[data-game-root]` y `[data-load-error]`.
 */
export const openPage = async (page: ParentNode, search: string, baseUrl: string, devMode: boolean): Promise<void> => {
  const find = (name: string): HTMLElement | null => page.querySelector<HTMLElement>(`[data-${name}]`);
  const game = requestedGame(search, devMode);
  if (!game) {
    const picker = find('game-picker');
    if (picker) showGamePicker(picker);
    return;
  }
  find('game-screen')?.removeAttribute('hidden');
  const root = find('game-root');
  if (!root) return;
  try {
    const { bootstrap } = await import('./bootstrap');
    await bootstrap(root, baseUrl, game);
  } catch (error) {
    console.error('[pokejs] No se pudo cargar el juego:', error);
    find('load-error')?.removeAttribute('hidden');
  }
};
