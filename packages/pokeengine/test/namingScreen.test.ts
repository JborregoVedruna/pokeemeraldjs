import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { keyboardRowLayout } from '../src/overworld/namingLayout';
import { layeredFile } from '../files/layers.mjs';

const EMERALD = fileURLToPath(new URL('../../pokeemerald/public', import.meta.url));

const data = (name: string): Record<string, unknown> =>
  JSON.parse(readFileSync(layeredFile(EMERALD, `data/${name}`)!, 'utf8')) as Record<string, unknown>;

// Pantalla de nombre (naming_screen.c): las teclas deben caer centradas bajo el cursor (sPageColumnXPos + 38).
describe('pantalla de nombre', () => {
  const ui = data('ui.json') as { charmap: Record<string, number>; fonts: Record<string, { widths: number[] }>; keypadIcons?: Record<string, unknown> };
  const width = (ch: string): number => ui.fonts['normal']?.widths[ui.charmap[ch] ?? -1] ?? 6;
  const texts = data('naming_screen-en.json') as Record<string, string>;
  const layout = data('naming_screen.json') as { keyboard: Record<string, { rows: string[]; columns: number; columnX: number[] }> };

  it('{CLEAR n} avanza n píxeles tras el ancho de cada letra', () => {
    expect(keyboardRowLayout('{CLEAR 11}A{CLEAR 6}B', () => 6)).toEqual([{ ch: 'A', x: 11 }, { ch: 'B', x: 23 }]);
  });

  it('cada tecla queda dentro del cuadro rojo de su columna', () => {
    for (const [page, kb] of Object.entries(layout.keyboard)) {
      kb.rows.forEach((row, r) => {
        const text = texts[`keyboard_${page}_${r}`];
        expect(text, `${page} ${r}`).toBeDefined();
        const keys = keyboardRowLayout(text ?? '', width).filter((k) => k.ch !== ' ');
        expect(keys.map((k) => k.ch).join('')).toBe(row.replace(/ /g, ''));
        for (const key of keys) {
          const column = [...row].indexOf(key.ch);
          // Ventana de teclas en x = 24; cursor de 16 px centrado en columnX + 38.
          const center = 24 + key.x + width(key.ch) / 2;
          expect(Math.abs(center - ((kb.columnX[column] ?? 0) + 38)), `${page} ${key.ch}`).toBeLessThanOrEqual(3);
        }
      });
    }
  });

  it('los textos de control traen los iconos de botones del original', () => {
    expect(texts['controls']).toContain('{A_BUTTON}');
    for (const icon of ['DPAD_NONE', 'A_BUTTON', 'B_BUTTON']) expect(ui.keypadIcons?.[icon], icon).toBeDefined();
  });
});
