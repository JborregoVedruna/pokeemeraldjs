import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Fronteras de la arquitectura (CLAUDE.md, secciones 2 y 5):
 * - core es TypeScript puro: ni Phaser, ni DOM, ni el adaptador;
 * - el motor (adapters-phaser) no conoce ningún juego: nunca importa de `src/emerald/` ni de `src/firered/`;
 * - `src/emerald/` y `src/firered/` son proyectos que usan el motor: solo importan su API pública (`../index`), core y Phaser,
 *   para poder sacarlo a su propio paquete sin tocarlo.
 */

const ROOT = join(__dirname, '..', '..');
const tsFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsFiles(path);
    return path.endsWith('.ts') ? [path] : [];
  });
const importsOf = (file: string): string[] => [...readFileSync(file, 'utf8').matchAll(/^\s*(?:import|export)\b[^'"]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1] ?? '');
const rel = (file: string): string => relative(ROOT, file).split(sep).join('/');

describe('arquitectura', () => {
  it('core no importa Phaser, Astro ni el adaptador, ni usa el DOM', () => {
    const bad = tsFiles(join(ROOT, 'core', 'src')).flatMap((f) => {
      const source = readFileSync(f, 'utf8');
      const imports = importsOf(f).filter((i) => /^(phaser|astro)|@pokejs\/(adapters-phaser|web)/.test(i));
      const dom = /\b(window|document|localStorage)\./.test(source) ? ['DOM'] : [];
      return [...imports, ...dom].map((x) => `${rel(f)}: ${x}`);
    });
    expect(bad).toEqual([]);
  });

  it('el motor no importa nada de los juegos', () => {
    const engine = tsFiles(join(ROOT, 'adapters-phaser', 'src')).filter((f) => !/\/src\/(emerald|firered)\//.test(rel(f)));
    const bad = engine.flatMap((f) => importsOf(f).filter((i) => /emerald|firered/.test(i)).map((i) => `${rel(f)}: ${i}`));
    expect(bad).toEqual([]);
  });

  it.each(['emerald', 'firered'])('%s/ solo usa la API pública del motor, core y Phaser', (game) => {
    const allowed = (i: string): boolean => i === '../index' || i.startsWith('./') || i === '@pokejs/core' || i === 'phaser';
    const bad = tsFiles(join(ROOT, 'adapters-phaser', 'src', game)).flatMap((f) => importsOf(f).filter((i) => !allowed(i)).map((i) => `${rel(f)}: ${i}`));
    expect(bad).toEqual([]);
  });
});
