import type { PadButton, VirtualPad } from '@pokejs/adapters-phaser';

/**
 * Conecta los botones [data-pad] de la consola con el mando virtual.
 * Usa pointer events (ratón, dedo y lápiz) y admite varios dedos a la vez.
 */
export const bindTouchControls = (root: ParentNode, pad: VirtualPad): (() => void) => {
  const disposers: (() => void)[] = [];
  root.querySelectorAll<HTMLElement>('[data-pad]').forEach((el) => {
    const button = el.dataset['pad'] as PadButton;
    const down = (e: PointerEvent): void => {
      e.preventDefault();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* algunos navegadores rechazan la captura; el botón sigue funcionando */
      }
      el.classList.add('is-pressed');
      navigator.vibrate?.(8);
      pad.press(button);
    };
    const up = (): void => {
      el.classList.remove('is-pressed');
      pad.release(button);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    disposers.push(() => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('lostpointercapture', up);
    });
  });
  // Si la pestaña pierde el foco, no dejamos botones "pegados".
  const blur = (): void => pad.releaseAll();
  window.addEventListener('blur', blur);
  disposers.push(() => window.removeEventListener('blur', blur));
  return () => disposers.forEach((d) => d());
};
