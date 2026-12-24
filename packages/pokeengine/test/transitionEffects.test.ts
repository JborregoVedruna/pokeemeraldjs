import { describe, expect, it } from 'vitest';
import { TH, TRANSITIONS, TW, transitionOf, TransitionCanvas, transitionIntro, type IndexedLayer } from '../src/battle/transitionEffects';

const layer = (width: number, height: number): IndexedLayer => ({ width, height, pixels: Uint8Array.from({ length: width * height }, (_, i) => i % 5) });
const SIZES: Record<string, [number, number]> = { big_pokeball: [240, 160], pokeball: [32, 32], pokeball_trail: [8, 16], shrinking_box: [8, 120], frontier_squares: [32, 128], frontier_logo_circles: [64, 192], rayquaza: [256, 512] };

const canvas = (sounds: string[] = []): TransitionCanvas => new TransitionCanvas({
  source: new Uint32Array(TW * TH).fill(0xff336699),
  layer: (name) => layer(...(SIZES[name] ?? [256, 256])),
  palette: () => Array.from({ length: 16 }, () => Array.from({ length: 16 }, (_, i) => i * 0x0f0f0f)),
  random: () => 1,
  sound: (id) => sounds.push(id),
  mugshots: { opponents: [{ width: 64, pixels: new Uint32Array(64 * 64).fill(0xffffffff), x: 0, y: 0, scale: 512 }], players: [{ width: 64, pixels: new Uint32Array(64 * 64).fill(0xffffffff), x: 0, y: 0, scale: 512 }], palette: Array.from({ length: 16 }, () => 0x808080) },
});

describe('transiciones de entrada al combate', () => {
  it('la introducción parpadea tres veces y deja la pantalla como estaba', () => {
    const c = canvas();
    expect([...transitionIntro(c)]).toHaveLength(48);
    expect(c.out[1000]).toBe(0xff336699);
  });

  it.each([...Object.keys(TRANSITIONS), 'team_aqua', 'team_magma', 'no_existe'])('%s cambia la pantalla y se acaba', (id) => {
    const sounds: string[] = [];
    const c = canvas(sounds);
    let frames = 0;
    for (const step of transitionOf(id)(c)) {
      void step;
      if (++frames > 700) break;
    }
    expect(frames).toBeGreaterThan(15);
    expect(frames).toBeLessThan(700);
    // Al final no queda nada del mapa.
    if (id !== 'grid_squares') expect(c.out.filter((p) => p === 0xff336699).length / c.out.length).toBeLessThan(0.05);
    if (id === 'mugshot') expect(sounds).toEqual(['se_mugshot']);
  });
});
