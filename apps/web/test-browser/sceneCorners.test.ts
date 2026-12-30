import { afterEach, describe, expect, it } from 'vitest';
import type { FeatureConfig, IRendererPort } from '@pokejs/pokeengine';
import { at, playThrough } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

type Sprite = { x: number; y: number; visible: boolean; angle: number; texture: { key: string }; getData(key: string): unknown };
type Scene = { playEvent(event: unknown): Promise<void>; player: Sprite; mapObjects: Map<number, Sprite>; gates: { images: Sprite[]; views: { orientation: number }[] } | null; children: { list: Sprite[] } };
const scene = (): Scene => s.phaser.scene.getScene('OverworldScene') as unknown as Scene;
/** Lo que el juego le pide a la pantalla. */
const screen = (): Required<IRendererPort> => (s.app.scripts as unknown as { presenter: Required<IRendererPort> }).presenter;
const spot = () => s.app.session.requirePlayer().position;

describe('lo que se mueve en el mapa', () => {
  it('girar resbalando, el barro, el desnivel y una roca empujada', async () => {
    s = await at('21m-shoal-cave-ice');
    const from = spot();
    const to = (dx: number, dy: number) => ({ x: from.x + dx, y: from.y + dy });
    const { x, y } = scene().player;
    const moved = { type: 'player.moved', from, running: false, facing: 'right' };
    await s.finish('gira', scene().playEvent({ ...moved, to: to(1, 0), spin: true, frames: 16 }));
    expect([scene().player.x - x, scene().player.y - y]).toEqual([16, 0]);
    await s.finish('resbala', scene().playEvent({ type: 'player.slid', from: to(1, 0), to: to(1, 2), facing: 'up' }));
    expect(scene().player.y - y).toBe(32);
    await s.finish('salta', scene().playEvent({ type: 'player.jumped_ledge', from: to(1, 2), to: to(1, 4), facing: 'down' }));
    expect(scene().player.y - y).toBe(64);
    // La que esté en el mapa, una casilla a la derecha; una que no existe no hace nada.
    const [id, rock] = [...scene().mapObjects][0]!;
    const goal = { x: Math.floor(rock.x / 16) + 1, y: Math.ceil(rock.y / 16) - 1 };
    const before = rock.x;
    await s.finish('empuja', scene().playEvent({ type: 'object.pushed', localId: id, to: goal, direction: 'right' }));
    expect(rock.x - before).toBe(16);
    await s.finish('nada', scene().playEvent({ type: 'object.pushed', localId: 9999, to: goal, direction: 'right' }));
    expect(s.errors).toEqual([]);
  });

  it('algo que baja hasta el jugador, un árbol de bayas que crece y el ojo de buey', async () => {
    s = await at('04-rustboro');
    const [id, someone] = [...scene().mapObjects].find(([, o]) => o.texture)!;
    someone.y = scene().player.y - 40;
    await s.finish('baja', screen().descendObject(id, 2));
    expect(someone.y).toBe(scene().player.y);
    for (const stage of [1, 2, 3, 4, 5]) await s.finish(`etapa ${stage}`, screen().updateBerryTree(id, { item: 'oran_berry', stage }));
    expect([someone.visible, someone.texture.key]).toEqual([true, expect.stringMatching(/berry|oran/)]);
    await s.finish('tierra', screen().updateBerryTree(id, null));
    expect(someone.visible).toBe(false);
    // Se mira por el ojo de buey hasta que se pulsa A; otra vez, hasta que acaba el viaje.
    let steps = 0;
    const out = screen().porthole({ ship: 'ss_tidal', facing: 'right', screen: [112, 80] }, async () => { steps++; return false; });
    await s.run(60);
    await s.press('a');
    await s.finish('se deja', out);
    expect(steps).toBeGreaterThan(3);
    await s.finish('llega', screen().porthole({ ship: 'ss_tidal', facing: 'left', screen: [112, 80] }, async () => true));
    expect(s.errors).toEqual([]);
  });

  it('las puertas giratorias giran un cuarto hacia cada lado y siguen ahí tras volver a dibujar el mapa', async () => {
    s = await at('04-rustboro', { at: ['FortreeCity_Gym', 8, 23, 'up'] });
    await s.run(60);
    expect(scene().gates!.images.length).toBeGreaterThan(0);
    const [start] = scene().gates!.views.map((v) => v.orientation);
    await s.finish('gira', screen().rotateGate(0, 'clockwise', false));
    expect(scene().gates!.views[0]!.orientation).toBe((start! + 1) % 4);
    await s.finish('gira atrás', screen().rotateGate(0, 'anticlockwise', true));
    expect(scene().gates!.views[0]!.orientation).toBe(start);
    await s.finish('la que no hay', screen().rotateGate(99, 'clockwise', true));
    expect(s.errors).toEqual([]);
  });
});

describe('el cartel del lugar, como en Blanco y Negro', () => {
  it.each([['12h', 'black', false, /\d:\d\d [AP]M/i], ['24h', 'white', true, /\d:\d\d/], ['none', 'black', true, /^$/]] as const)('con la hora %s, en %s', async (time, color, transparent, clock) => {
    s = await at('04-rustboro', { features: { 'mapPopup.style': 'bw', 'mapPopup.time': time, 'mapPopup.color': color, 'mapPopup.transparent': transparent } as FeatureConfig });
    await s.run(200);
    const before = new Set(s.texts());
    void screen().showMapName('ROUTE 115');
    await s.run(60);
    expect(s.texts()).toContain('ROUTE 115');
    if (time !== 'none') expect(s.texts().some((t) => clock.test(t))).toBe(true);
    else expect(s.texts().filter((t) => !before.has(t))).toEqual(['ROUTE 115']);
    await s.run(400);
    expect(s.texts()).not.toContain('ROUTE 115');
    void screen().showMapName('PYRAMID', 2);
    await s.run(60);
    expect(s.texts().length).toBeGreaterThan(0);
    expect(s.errors).toEqual([]);
  });
});

describe('carteles y menús del cuadro de texto', () => {
  it('un cartel se deja andando hacia otro lado, y con START', async () => {
    s = await at('04-rustboro');
    for (const button of ['down', 'start'] as const) {
      const sign = screen().showMessage(['RUSTBORO CITY', 'The city probing the integration of nature and science.'], { ask: 'none', sign: true } as never);
      await s.run(12);
      await s.press(button);
      await s.finish('se deja', sign);
      await s.finish('se cierra', screen().closeMessage());
      await s.run(20);
    }
    expect(s.errors.filter((e) => !/no\/existe/.test(e))).toEqual([]);
  });

  it('un menú arrimado a su esquina, con el icono y la descripción de cada fila', async () => {
    s = await at('04-rustboro');
    const icons = ['items/potion.png', null, 'items/ether.png'];
    const choice = screen().choose('Which prize?', ['POTION', 'NOTHING', 'ETHER'], { cancellable: true, anchor: { left: 17, top: 0 }, icons, descriptions: ['Heals.', 'Air.', 'PP.'], descriptionWindow: { left: 1, top: 1, width: 12, height: 4 } });
    await s.until('sale', () => s.texts().includes('ETHER'), 600);
    await s.run(30);
    const read: string[] = [];
    for (const b of ['down', 'down'] as const) { await s.press(b); await s.run(10); read.push(...s.texts()); }
    expect(read).toEqual(expect.arrayContaining(['Air.', 'PP.']));
    await s.press('a');
    expect(await s.finish('se elige', choice)).toBe(2);
    expect(s.errors).toEqual([]);
  });
});

describe('desde un guion', () => {
  it('se abre el POKéNAV y se olvida un movimiento', async () => {
    s = await at('26j-pokenav');
    await playThrough(s, 'el POKéNAV', screen().openPokenav(), ['down', 'a', 'a', 'b']);
    const forget = screen().chooseMoveToForget({ mon: s.app.session.requirePlayer().data.party[0]!, moveId: 'surf' as never, unforgettable: [] });
    await playThrough(s, 'olvidar', forget, ['b']);
    expect(await forget).toBe(4);
  });
});
