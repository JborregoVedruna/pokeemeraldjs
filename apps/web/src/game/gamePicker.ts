const FORWARD = new Set(['ArrowRight', 'ArrowDown']);
const BACK = new Set(['ArrowLeft', 'ArrowUp']);

/**
 * Enseña la portada: marca el primer juego y las flechas pasan de uno a otro (INTRO o un toque lo abren, que son enlaces).
 * @param root La portada, con un enlace `[data-game]` por juego.
 * @returns Función que deja de escuchar el teclado.
 */
export const showGamePicker = (root: HTMLElement): (() => void) => {
  root.removeAttribute('hidden');
  const links = [...root.querySelectorAll<HTMLElement>('[data-game]')];
  links[0]?.focus({ preventScroll: true });
  const onKey = (event: KeyboardEvent): void => {
    const step = FORWARD.has(event.key) ? 1 : BACK.has(event.key) ? -1 : 0;
    if (!step || links.length === 0) return;
    event.preventDefault();
    const at = links.indexOf(document.activeElement as HTMLElement);
    links[at < 0 ? 0 : (at + step + links.length) % links.length]!.focus();
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
};
