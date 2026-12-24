import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('el arranque del motor', () => {
  it('pasa al dibujante todos sus métodos: uno que falte no haría nada, sin avisar', () => {
    const renderer = read('../src/adapters/PhaserRenderer.ts');
    const bootstrap = read('../src/boot/rendererProxy.ts');
    const methods = [...renderer.matchAll(/^ {2}(?:async )?(\w+)\(/gm)].map((m) => m[1] ?? '').filter((m) => m !== 'constructor');
    expect(methods.length).toBeGreaterThan(80);
    expect(methods.filter((m) => !new RegExp(String.raw`\b${m}\b`).test(bootstrap))).toEqual([]);
  });
});
