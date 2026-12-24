import { describe, expect, it } from 'vitest';
import { FAST_FORWARD_SPEEDS, FastForwardToggle } from '../src/input/fastForwardToggle';
import { KEYBOARD_BUTTONS, MAX_OPTIONS_PER_PAGE, NAV_BUTTONS, choicePositions, navLayout, paginate, turnPage } from '../src/menus/optionsLayout';

// Extras propios de pokejs en OPCIONES (CLAUDE.md, sección 8): no se pueden perder.

describe('paginación del menú de opciones (L/R)', () => {
  it('con pocas opciones hay una sola página con SALIR al final', () => {
    expect(paginate(['a', 'b'], 'exit')).toEqual([['a', 'b', 'exit']]);
  });

  it('las 12 opciones (6 del original + 6 propias) van en 2 páginas de 6 + SALIR', () => {
    const rows = Array.from({ length: 12 }, (_, i) => `o${i}`);
    const pages = paginate(rows, 'exit');
    expect(MAX_OPTIONS_PER_PAGE).toBe(6);
    expect(pages).toHaveLength(2);
    for (const p of pages) {
      expect(p).toHaveLength(7);
      expect(p[p.length - 1]).toBe('exit');
    }
  });

  it('R avanza y L retrocede, dando la vuelta', () => {
    expect(turnPage(0, 2, 'r')).toBe(1);
    expect(turnPage(1, 2, 'r')).toBe(0);
    expect(turnPage(0, 3, 'l')).toBe(2);
    expect(turnPage(0, 1, 'r')).toBe(0);
  });
});

describe('botones de la última línea', () => {
  it('PREVIOUS, NEXT y, el último, CONTINUE, con su texto', async () => {
    expect([...NAV_BUTTONS]).toEqual(['previous', 'next', 'continue']);
    const { default: ui } = await import('../src/text/ui-en.json');
    expect(NAV_BUTTONS.map((b) => (ui as Record<string, string>)[`options.${b}`])).toEqual(['PREVIOUS', 'NEXT', 'CONTINUE']);
  });

  it('KEYBOARD acaba en RESET y CONFIRM, y los botones no se solapan', async () => {
    const { default: ui } = await import('../src/text/ui-en.json');
    expect(KEYBOARD_BUTTONS.slice(-2)).toEqual(['reset', 'confirm']);
    expect((ui as Record<string, string>)['options.confirm']).toBe('CONFIRM');
    const widths = [48, 24, 30, 42];
    const pos = navLayout(widths);
    expect(pos[0]).toEqual({ x: 8, right: false });
    expect(pos[3]).toEqual({ x: 198, right: true });
    for (let k = 0; k < 3; k++) expect(pos[k]!.x + widths[k]!).toBeLessThan(pos[k + 1]!.right ? 198 - widths[k + 1]! : pos[k + 1]!.x);
  });
});

describe('posiciones de los valores', () => {
  it('con 2 valores: el primero en 104 y el último alineado a 198 (option_menu.c)', () => {
    expect(choicePositions([20, 24])).toEqual([{ x: 104, right: false }, { x: 198, right: true }]);
  });

  it('con 3 valores el del medio queda centrado entre los otros dos, como en el original', () => {
    const w = [24, 18, 26];
    const [, mid] = choicePositions(w);
    const original = Math.floor((104 + w[0]! + (198 - w[2]!)) / 2 - w[1]! / 2);
    expect(Math.abs((mid?.x ?? 0) - original)).toBeLessThanOrEqual(1);
  });

  it('los 5 valores del avance rápido no se solapan', () => {
    const widths = FAST_FORWARD_SPEEDS.map((s) => 6 * String(`x${s}`).length);
    const pos = choicePositions(widths);
    for (let k = 0; k < widths.length - 1; k++) {
      const end = pos[k]!.x + widths[k]!;
      const nextStart = pos[k + 1]!.right ? pos[k + 1]!.x - widths[k + 1]! : pos[k + 1]!.x;
      expect(end).toBeLessThanOrEqual(nextStart);
    }
  });
});

describe('avance rápido', () => {
  it('se elige entre x1, x2, x4, x10 y x20', () => {
    expect([...FAST_FORWARD_SPEEDS]).toEqual([1, 2, 4, 10, 20]);
  });

  it('Bloq Mayús en Windows/Linux (keydown + keyup por pulsación) alterna una vez cada pulsación', () => {
    const t = new FastForwardToggle(false);
    t.capsLock('down');
    t.capsLock('up');
    expect(t.active).toBe(true);
    t.capsLock('down');
    t.capsLock('up');
    expect(t.active).toBe(false);
  });

  it('Bloq Mayús en macOS (solo keydown al activar y solo keyup al desactivar) también alterna', () => {
    const t = new FastForwardToggle(true);
    t.capsLock('down');
    expect(t.active).toBe(true);
    t.capsLock('up');
    expect(t.active).toBe(false);
  });

  it('el botón táctil FF alterna y avisa a quien escucha', () => {
    const t = new FastForwardToggle(false);
    const seen: boolean[] = [];
    const stop = t.onChange((a) => seen.push(a));
    t.toggle();
    t.toggle();
    stop();
    t.toggle();
    expect(seen).toEqual([true, false]);
  });
});

describe('AUDIO (silenciar todo)', () => {
  it('por defecto con sonido; desactivado apaga música y efectos sin cambiar sus opciones', async () => {
    const { channelVolumes, DEFAULT_AUDIO } = await import('../src/menus/audioOption');
    expect(DEFAULT_AUDIO).toBe(true);
    expect(channelVolumes({ audio: true, music: true, sounds: true })).toEqual({ music: 1, sfx: 1 });
    expect(channelVolumes({ audio: false, music: true, sounds: true })).toEqual({ music: 0, sfx: 0 });
    expect(channelVolumes({ audio: true, music: false, sounds: true })).toEqual({ music: 0, sfx: 1 });
  });
});
