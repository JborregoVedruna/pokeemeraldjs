import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { monPoses } from '../src/battle/monPoses';

const FILE = join(__dirname, '../../../packages/pokeengine/public/data/mon_animations.json');

describe('animaciones de los Pokémon', () => {
  const run = (id: string): number => {
    const steps = monPoses(id);
    if (!steps) return -1;
    let n = 0;
    for (const p of steps) {
      expect(Number.isFinite((p.x ?? 0) + (p.y ?? 0) + (p.sx ?? 1) + (p.sy ?? 1) + (p.turn ?? 0)), id).toBe(true);
      expect(Math.abs(p.x ?? 0) + Math.abs(p.y ?? 0), id).toBeLessThan(120);
      if (++n > 1000) break;
    }
    return n;
  };

  it.skipIf(!existsSync(FILE))('todas las que usan las especies existen y se acaban', () => {
    const data = JSON.parse(readFileSync(FILE, 'utf8')) as { species: Record<string, { front?: string; back?: string }>; backSets: Record<string, string[]> };
    const ids = new Set([...Object.values(data.species).map((s) => s.front ?? ''), ...Object.values(data.backSets).flat()]);
    for (const id of ids) {
      const frames = run(id);
      expect(frames, id).toBeGreaterThan(5);
      expect(frames, id).toBeLessThan(600);
    }
    for (const s of Object.values(data.species)) if (s.back) expect(data.backSets[s.back]).toHaveLength(3);
  });

  it('las demás de la tabla también existen y se acaban, y una inventada no', () => {
    // Las que hoy no usa ninguna especie, sacadas de la propia tabla (sMonAnimFunctions).
    const table = readFileSync(join(__dirname, '../src/battle/monPoses.ts'), 'utf8').split('const ANIMATIONS')[1]!;
    const ids = [...table.matchAll(/\b([A-Z][A-Z0-9_]+): /g)].map((m) => m[1]!);
    expect(ids.length).toBeGreaterThan(100);
    for (const id of ids) {
      const frames = run(id);
      expect(frames, id).toBeGreaterThan(5);
      expect(frames, id).toBeLessThan(1000);
    }
    expect(monPoses('NOTHING')).toBeNull();
  });

  it('el deslizamiento de lado va y vuelve a su sitio', () => {
    const poses = [...monPoses('H_SLIDE')!];
    expect(poses).toHaveLength(41);
    expect(poses[0]?.x).toBe(0);
    expect(Math.max(...poses.map((p) => p.x ?? 0))).toBe(5);
    expect(Math.min(...poses.map((p) => p.x ?? 0))).toBe(-6);
  });
});
