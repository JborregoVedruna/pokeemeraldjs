import { describe, expect, it } from 'vitest';
import { drawScene3D, filmFor, framed, orbit, type Camera3D, type Pixels, type Scene3D, type Scene3DPart } from '../src';

const STILL = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const WHITE = 0xffffff;
/** La cámara, a 10 unidades, viendo un cuadro de 8 × 8 de lado a lado. */
const CAMERA: Camera3D = { from: [0, 0, 10], to: [0, 0, 0], halfAngle: Math.atan(0.4), near: 1 };
/** Un cuadrado de frente que ocupa toda la vista, a esa altura `z`, con las esquinas del dibujo en 0 y `t`. */
const square = (z: number, over: Partial<Scene3DPart> = {}, color = WHITE, t = 2): Scene3DPart => ({
  texture: null, alpha: 1, wrap: 0, faces: [0, 1, 2, 0, 2, 3],
  vertices: [[-4, 4, 0, 0], [-4, -4, 0, t], [4, -4, t, t], [4, 4, t, 0]].flatMap(([x, y, s, v]) => [0, x!, y!, z, s!, v!, color]), ...over,
});
const scene = (parts: readonly Scene3DPart[], bones: Scene3D['bones'] = [STILL]): Scene3D => ({ frames: 1, bones, parts, textures: [{ x: 0, y: 0, width: 2, height: 2 }, { x: 2, y: 0, width: 2, height: 2 }] });
/** La lámina: rojo, verde, azul y un hueco; y al lado, todo amarillo. */
const ATLAS: Pixels = { width: 4, height: 2, data: Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 255, 255, 255, 0, 255, 255, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0, 255, 255, 0, 255, 255, 255, 0, 255]) };
/** Pinta en una pantalla de 4 × 4 y devuelve sus colores. */
const draw = (world: Scene3D, frame = 0, camera = CAMERA, before: readonly number[] = [0, 0, 0, 0]): string[] => {
  const data = new Uint8Array(64).map((_, i) => before[i % 4]!);
  drawScene3D({ width: 4, height: 4, data }, world, ATLAS, camera, frame);
  return Array.from({ length: 16 }, (_, i) => [...data.subarray(i * 4, i * 4 + 4)].map((v) => v.toString(16).padStart(2, '0')).join(''));
};
const [R, G, B, Y, NONE] = ['ff0000ff', '00ff00ff', '0000ffff', 'ffff00ff', '00000000'];

describe('las escenas en 3D', () => {
  it('pinta el dibujo punto a punto, con sus huecos', () => {
    expect(draw(scene([square(0, { texture: 0 })]))).toEqual([R, R, G, G, R, R, G, G, B, B, NONE, NONE, B, B, NONE, NONE]);
  });

  it('lo de delante tapa lo de detrás, se pinten en el orden que se pinten', () => {
    const [near, far] = [square(2, {}, 0xff0000), square(-2, {}, 0x0000ff)];
    expect([draw(scene([near, far]))[5], draw(scene([far, near]))[5]]).toEqual([R, R]);
  });

  it('lo translúcido se mezcla con lo de detrás, y sobre nada se queda translúcido', () => {
    const glass = square(1, { alpha: 0.5 }, 0xff0000);
    expect(draw(scene([glass, square(0, {}, 0x0000ff)]))[5]).toBe('7b007bff');
    expect(draw(scene([glass]))[5]).toBe('ff000080');
    // Del todo transparente, nada.
    expect(draw(scene([square(0, { alpha: 0 })]))[5]).toBe(NONE);
  });

  it('las caras de atrás o de delante se pueden quitar', () => {
    expect(['back', 'front'].map((hide) => draw(scene([square(0, { hide } as never)]))[5])).toEqual(['ffffffff', NONE]);
    // Mirando desde el otro lado, al revés.
    const behind = { ...CAMERA, from: [0, 0, -10] as const };
    expect(['back', 'front'].map((hide) => draw(scene([square(0, { hide } as never)]), 0, behind)[5])).toEqual([NONE, 'ffffffff']);
  });

  it('el dibujo se repite, en espejo o no, o se queda en su borde', () => {
    const row = (wrap: number): string[] => draw(scene([square(0, { texture: 0, wrap }, WHITE, 4)])).slice(0, 4);
    expect([row(3), row(15), row(0)]).toEqual([[R, G, R, G], [R, G, G, R], [R, G, G, G]]);
    // Y se corre con los fotogramas.
    expect(draw(scene([square(0, { texture: 0, wrap: 3, scroll: [0, 0, 1, 0] }, WHITE, 4)]), 1).slice(0, 4)).toEqual([G, R, G, R]);
  });

  it('los huesos, los dibujos y la transparencia cambian con los fotogramas; pasado el último, se quedan', () => {
    const away = [...STILL.slice(0, 3), 100, ...STILL.slice(4)];
    const moving = scene([square(0)], [[...STILL, ...away]]);
    expect([0, 1, 9].map((f) => draw(moving, f)[5])).toEqual(['ffffffff', NONE, NONE]);
    const swaps = scene([square(0, { texture: 0, swaps: [[0, 0], [2, 1]] })]);
    expect([1, 2].map((f) => draw(swaps, f)[0])).toEqual([R, Y]);
    const fading = scene([square(0, { alpha: [1, 0] })]);
    expect([0, 1].map((f) => draw(fading, f)[5])).toEqual(['ffffffff', NONE]);
  });

  it('lo que pasa por detrás de la cámara se corta', () => {
    // Un suelo que va de detrás de la cámara hasta el fondo: solo se ve en la mitad de abajo.
    const floor: Scene3DPart = { ...square(0), vertices: [[-50, 50], [50, 50], [50, -50], [-50, -50]].flatMap(([x, z]) => [0, x!, -2, z!, 0, 0, WHITE]) };
    const seen = draw(scene([floor]));
    expect([seen[1], seen[13]]).toEqual([NONE, 'ffffffff']);
    // Y lo que está entero detrás, no se ve.
    expect(draw(scene([square(20)]))[5]).toBe(NONE);
  });

  it('el alto que ocupa la vista se puede cambiar, y varias escenas comparten la distancia', () => {
    expect(draw(scene([square(0)]), 0, { ...CAMERA, span: 2 }).filter((c) => c !== NONE)).toHaveLength(4);
    const [data, depth] = [new Uint8Array(64), new Float32Array(16).fill(Infinity)];
    const screen = { width: 4, height: 4, data };
    drawScene3D(screen, scene([square(2, {}, 0xff0000)]), ATLAS, CAMERA, 0, depth);
    drawScene3D(screen, scene([square(0, {}, 0x0000ff)]), ATLAS, CAMERA, 0, depth);
    expect([...data.subarray(0, 3)]).toEqual([255, 0, 0]);
  });

  it('un triángulo sin superficie no se pinta', () => {
    expect(draw(scene([square(0, { faces: [0, 0, 1] })])).every((c) => c === NONE)).toBe(true);
  });

  it('dónde está la cámara que gira alrededor de un punto', () => {
    const near = (v: readonly number[]): number[] => v.map((n) => Math.round(n * 1000) / 1000 + 0);
    expect(near(orbit([1, 2, 3], 10, 0, 0))).toEqual([1, 2, 13]);
    expect(near(orbit([0, 0, 0], 10, -Math.PI / 2, 0))).toEqual([0, 10, 0]);
    expect(near(orbit([0, 0, 0], 10, 0, Math.PI / 2))).toEqual([10, 0, 0]);
  });

  it('las películas eligen sus escenas por la hora y quien juega', () => {
    const film = { shots: [{ scene: 'a_{time}_{gender}', camera: CAMERA }, { scene: 'b', camera: CAMERA }] };
    expect(filmFor(film, 'night', 'female').shots.map((s) => s.scene)).toEqual(['a_night_female', 'b']);
    // Al atardecer, las que tienen el suyo; para las demás ya es de noche.
    const dusk = { shots: [{ scene: '{light}', camera: CAMERA }, { scene: '{time}', camera: CAMERA }] };
    expect((['day', 'evening', 'night'] as const).map((light) => filmFor(dusk, light, 'male').shots.map((s) => s.scene))).toEqual([['day', 'day'], ['evening', 'night'], ['night', 'night']]);
  });

  it('los carteles miran a la cámara, del todo o girando solo de lado', () => {
    // De perfil no se ve nada; los carteles se vuelven hacia quien mira.
    const aside = [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0];
    expect(draw(scene([square(0)], [aside]))[5]).toBe(NONE);
    expect((['all', 'y'] as const).map((how) => draw({ ...scene([square(0)], [aside]), facing: { 0: how } })[5])).toEqual(['ffffffff', 'ffffffff']);
    // Desde justo encima, el que solo gira de lado sigue de pie y se ve de canto.
    const above: Camera3D = { ...CAMERA, from: [0, 10, 0.001] };
    expect((['all', 'y'] as const).map((how) => draw({ ...scene([square(0)], [aside]), facing: { 0: how } }, 0, above)[5])).toEqual(['ffffffff', NONE]);
  });

  it('un encuadre no enseña lo de fuera del mapa, si el mapa no cabe en la pantalla', () => {
    expect([framed(0, 400, 240), framed(200, 400, 240), framed(390, 400, 240), framed(-50, 100, 240)]).toEqual([120, 200, 280, -50]);
  });
});
