import type { SourceContext } from './SourceContext';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseJascPal } from './pal';
import type { PaletteCycle } from './tileset';

/** El juego de casillas de las salas de la Liga de Kanto, el único con luces que lleva un script. */
const LEAGUE_TILESET = 'gTileset_PokemonLeague';

/** `EliteFour` → `elite_four`. */
const snake = (name: string): string => name.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();

/**
 * Las luces que cambian por pasos en un juego de casillas (DoPokemonLeagueLightingEffect de field_specials.c): las del Alto Mando y las de
 * la sala del Campeón. Cada una, con lo que dura cada paso y sus paletas; la última paleta es con la que se queda al acabar.
 */
export const tileCycles = (source: SourceContext, secondary: string): Readonly<Record<string, PaletteCycle>> => {
  if (secondary !== LEAGUE_TILESET) return {};
  const code = source.read('src/field_specials.c');
  const palette = Number(/LoadPalette\(sEliteFourLightingPalettes\[0\], BG_PLTT_ID\((\d+)\)/.exec(code)?.[1] ?? 7);
  return Object.fromEntries([...code.matchAll(/static const u16 s(\w+)LightingPalettes\[\]\[16\]\s*=\s*\{([\s\S]*?)\};/g)].map((m) => {
    const colors = [...(m[2] ?? '').matchAll(/"([^"]+\.pal)"/g)].map((p) => parseJascPal(readFileSync(join(source.root, p[1] ?? ''), 'utf8')));
    const timers = new RegExp(`s${m[1] ?? ''}LightingTimers\\[\\]\\s*=\\s*\\{([^}]*)\\}`).exec(code)?.[1] ?? '';
    return [snake(m[1] ?? '').replace(/_room$/, ''), { palette, colors, steps: [...timers.matchAll(/\d+/g)].map(Number) }];
  }));
};
