import { describe, expect, it } from 'vitest';
import { arcDown, backgroundPalettes, circleInward, cycleSizes, fadeFrames, fadeLevel, spiralUpward, spray } from '../src/battle/evolutionEffects';

describe('escena de evolución', () => {
  it('las siluetas se alternan cada vez más deprisa y acaban en la nueva', () => {
    const sizes = [...cycleSizes()];
    expect(sizes[0]).toEqual({ before: 246, after: 26 });
    expect(sizes.every((s) => s.before >= 16 && s.before <= 256 && s.after >= 16 && s.after <= 256)).toBe(true);
    // Tantos cambios como velocidades (de 10 a 128, de 2 en 2): el último deja a la primera a la vista, como en el original.
    const turns = sizes.filter((s, i) => i > 0 && s.before === 256 && sizes[i - 1]!.before !== 256).length;
    expect(turns).toBe(30);
  });

  it('los destellos suben hasta arriba, caen hasta los pies o se cierran sobre el Pokémon', () => {
    const up = [...spiralUpward(0)];
    expect(up[0]).toMatchObject({ x: 168, y: 88 });
    expect(Math.min(...up.map((p) => p.y))).toBeLessThan(12);
    expect([...arcDown(0)].at(-1)!.y).toBeGreaterThan(80);
    expect([...circleInward(0, 8)]).toHaveLength(14);
    expect([...spray(() => 0.5)]).toHaveLength(128);
  });

  it('el fondo pasa por todas sus etapas y acaba', () => {
    const shown = [...backgroundPalettes([[0, 12, 1, 6], [13, 36, 5, 2], [13, 24, 1, 2], [37, 49, 1, 6]])];
    expect(shown.slice(0, 20).every((p) => p === null)).toBe(true);
    expect(new Set(shown).has(35)).toBe(true);
    expect(shown.at(-1)).toBe(48);
    expect(shown.length).toBeGreaterThan(600);
    expect(shown.length).toBeLessThan(800);
  });

  it('los fundidos van de 0 a 16', () => {
    expect(fadeLevel(0)).toBe(0);
    expect(fadeLevel(fadeFrames(10) - 1, 10)).toBe(16);
  });
});
