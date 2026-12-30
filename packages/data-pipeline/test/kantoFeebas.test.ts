import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Dónde sale esa especie en la pantalla ÁREA de cada juego. */
const areas = (game: string, species: string): number => {
  const { wild } = JSON.parse(readFileSync(join(__dirname, `../../${game}/public/data/pokedex_screen.json`), 'utf8')) as { wild: { species: string[] }[] };
  return wild.filter((zone) => zone.species.includes(species)).length;
};

describe.skipIf(!existsSync(join(__dirname, '../../pokefirered/public/data/pokedex_screen.json')))('Feebas en la pantalla ÁREA (sFeebasData)', () => {
  it('sale en Hoenn y no en Kanto', () => {
    expect(areas('pokeemerald', 'feebas')).toBeGreaterThan(0);
    expect(areas('pokefirered', 'feebas')).toBe(0);
  });
});
