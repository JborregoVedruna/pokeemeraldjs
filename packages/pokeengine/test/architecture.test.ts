import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Fronteras de la arquitectura (CLAUDE.md, secciones 2 y 5): `core` ← `pokeengine` ← cada juego ← `web`.
 * - core es TypeScript puro: ni Phaser, ni DOM, ni el motor;
 * - el motor depende de core y de Phaser y no conoce ningún juego ni a quien lo sirve;
 * - un juego solo depende del motor, por su entrada pública.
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
  it('core no importa Phaser, Astro ni el motor, ni usa el DOM', () => {
    const bad = tsFiles(join(ROOT, 'core', 'src')).flatMap((f) => {
      const source = readFileSync(f, 'utf8');
      const imports = importsOf(f).filter((i) => /^(phaser|astro)|@pokejs\/(pokeengine|pokeemerald|pokefirered|pokeheartgold|web)/.test(i));
      const dom = /\b(window|document|localStorage)\./.test(source) ? ['DOM'] : [];
      return [...imports, ...dom].map((x) => `${rel(f)}: ${x}`);
    });
    expect(bad).toEqual([]);
  });

  it('el motor solo depende de core y de Phaser', () => {
    const bad = tsFiles(join(ROOT, 'pokeengine', 'src')).flatMap((f) => importsOf(f).filter((i) => !i.startsWith('.') && i !== '@pokejs/core' && i !== 'phaser').map((i) => `${rel(f)}: ${i}`));
    expect(bad).toEqual([]);
    const { dependencies } = JSON.parse(readFileSync(join(ROOT, 'pokeengine', 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    expect(Object.keys(dependencies).sort()).toEqual(['@pokejs/core', 'phaser']);
  });

  it('el motor no nombra a ninguno de los juegos en sus imports ni en sus carpetas', () => {
    expect(tsFiles(join(ROOT, 'pokeengine', 'src')).map(rel).filter((f) => /emerald|firered|heartgold/i.test(f))).toEqual([]);
  });

  it.each(['pokeemerald', 'pokefirered', 'pokeheartgold'])('%s solo depende del motor', (game) => {
    const bad = tsFiles(join(ROOT, game, 'src')).flatMap((f) => importsOf(f).filter((i) => i !== '@pokejs/pokeengine' && !i.startsWith('./')).map((i) => `${rel(f)}: ${i}`));
    expect(bad).toEqual([]);
    const { dependencies } = JSON.parse(readFileSync(join(ROOT, game, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    expect(Object.keys(dependencies)).toEqual(['@pokejs/pokeengine']);
  });
});
