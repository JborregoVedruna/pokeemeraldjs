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

/** Un dibujo de un solo color. */
const plain = (width: number, height: number, color: number) => ({ width, height, pixels: new Uint32Array(width * height).fill(color) });

describe('la presentación propia de un rival', () => {
  it('se abre la franja, cae el «VS», entra el retrato a oscuras y se descubre con su nombre', () => {
    const shown: number[] = [];
    const base = canvas();
    const c = new TransitionCanvas({ ...base.input, showcase: { band: plain(240, 68 * 8, 0xff0000aa), picture: plain(128, 64, 0xff00ff00), versus: plain(128, 64, 0xffff0000), name: (n) => shown.push(n) } });
    /** Lo que se ve en el sitio del retrato y del «VS» en cada fotograma. */
    const seen: { face: number; versus: number; band: number }[] = [];
    for (const step of transitionOf('showcase')(c)) {
      void step;
      seen.push({ face: c.out[80 * TW + 192]!, versus: c.out[82 * TW + 66]!, band: c.out[50 * TW + 5]! });
    }
    // Primero el mapa; luego la franja, el golpe, el retrato a oscuras y el retrato entero.
    const first = (test: (one: (typeof seen)[number]) => boolean): number => seen.findIndex(test);
    const order = [first((s) => s.band === 0xff0000aa), first((s) => s.versus === 0xffff0000), first((s) => (s.face >>> 8 & 0xff) > 0 && (s.face >>> 8 & 0xff) < 0x40 && (s.face & 0xff) === 0), first((s) => s.face === 0xff00ff00)];
    expect(order.every((at, i) => at > (order[i - 1] ?? 0))).toBe(true);
    // El nombre sale con el retrato y se va al final, y queda todo negro.
    expect(shown[0]).toBe(0);
    expect(shown).toContain(1);
    expect(shown.at(-1)).toBe(0);
    expect(c.out.every((px) => px === 0xff000000)).toBe(true);
  });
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
