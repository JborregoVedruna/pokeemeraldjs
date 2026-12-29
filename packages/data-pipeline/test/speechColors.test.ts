import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { OriginalSource } from '../src/lib/OriginalSource';
import { speechColorsConfig } from '../src/lib/speechColors';

/** Un decompilado con esa tabla y una paleta en la que el color n es (n, 0, 0). */
const original = (table: string): OriginalSource => {
  const root = mkdtempSync(join(tmpdir(), 'speech-'));
  const pal = join(root, 'graphics/text_window/stdpal_0.pal');
  mkdirSync(dirname(pal), { recursive: true });
  writeFileSync(pal, ['JASC-PAL', '0100', '16', ...Array.from({ length: 16 }, (_, i) => `${i} 0 0`)].join('\n'));
  return { read: () => table, path: (file: string) => join(root, file) } as unknown as OriginalSource;
};
const IDS = ['OBJ_EVENT_GFX_BOY', 'OBJ_EVENT_GFX_LASS', 'OBJ_EVENT_GFX_LASS_FRLG', 'OBJ_EVENT_GFX_HOOH', 'OBJ_EVENT_GFX_SIGN'];

describe('la tabla de voces de los personajes', () => {
  it('da la voz por nombre y por número, con los nombres de expansion', () => {
    const table = `static const u8 sTextColorTable[] = {
      [OBJ_EVENT_GFX_LASS / 2] = COLORS(NPC_TEXT_COLOR_FEMALE, NPC_TEXT_COLOR_MALE), // OBJ_EVENT_GFX_BOY
      [OBJ_EVENT_GFX_HO_OH / 2] = COLORS(NPC_TEXT_COLOR_MON, NPC_TEXT_COLOR_NEUTRAL), // OBJ_EVENT_GFX_SIGN
      [OBJ_EVENT_GFX_LOST / 2] = COLORS(NPC_TEXT_COLOR_MALE, NPC_TEXT_COLOR_MALE),
    };`;
    expect(speechColorsConfig(original(table), IDS)).toEqual({
      voices: { lass: 'female', 1: 'female', lass_frlg: 'female', 2: 'female', boy: 'male', 0: 'male', hooh: 'mon', 3: 'mon' },
      codes: ['male', 'female', 'mon', 'neutral'],
      inks: { male: { fg: 8 << 16, shadow: 3 << 16 }, female: { fg: 4 << 16, shadow: 3 << 16 } },
    });
  });

  it('sin la tabla, avisa', () => {
    expect(() => speechColorsConfig(original(''), IDS)).toThrow('sin la tabla');
  });
});
