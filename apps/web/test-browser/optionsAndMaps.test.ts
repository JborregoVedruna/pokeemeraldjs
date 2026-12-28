import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IRendererPort, ListRequest } from '@pokejs/pokeengine';
import { PokenavService, SeededRandom } from '@pokejs/pokeengine';
import { getKeyBindings } from '../../../packages/pokeengine/src/input/KeyMap';
import { openMenu } from './kanto';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => { vi.restoreAllMocks(); s.destroy(); });

const screen = (): Required<IRendererPort> => (s.app.scripts as unknown as { presenter: Required<IRendererPort> }).presenter;
const things = (): number => s.phaser.scene.getScene('OverworldScene').children.list.length;
const save = async (): Promise<void> => void (await s.finish('guardar', s.app.commands.dispatch({ type: 'game.save', slot: 'ranura-2' })));

describe('OPCIONES: los extras propios, en pantalla', () => {
  /** Abre OPCIONES y pulsa A en una fila, buscándola por sus páginas. */
  const enter = async (row: string): Promise<void> => {
    await openMenu(s, 'OPTION');
    await s.run(60);
    for (let page = 0; page < 6 && !s.texts().includes(row); page++) { await s.press('r'); await s.run(20); }
    const label = s.labels().find((l) => l.text === row)!;
    expect([row, !!label]).toEqual([row, true]);
    const above = new Set(s.labels().filter((l) => l.x === label.x && l.y < label.y && l.y > 24).map((l) => l.y)).size;
    for (let i = 0; i < above; i++) await s.press('down');
    await s.press('a');
    await s.run(40);
  };

  it('KEYBOARD: A espera una tecla y esa pasa a ser la suya; RESET las devuelve', async () => {
    s = await at('04-rustboro');
    const factory = getKeyBindings();
    await enter('KEYBOARD');
    await s.press('a');
    await s.run(10);
    expect(s.texts()).toContain('PRESS A KEY…');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', key: 'p', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyP', key: 'p', bubbles: true }));
    await s.run(20);
    expect(getKeyBindings().up[0]).toBe('KeyP');
    // En la última línea, a la izquierda de CONFIRM: RESET.
    await s.press('up', 'left', 'a');
    await s.run(10);
    expect(getKeyBindings()).toEqual(factory);
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });

  it('EXPORT SAVE descarga la partida e IMPORT SAVE la vuelve a poner', async () => {
    s = await at('04-rustboro');
    await save();
    const files: { name: string; blob: Blob }[] = [];
// Las imágenes del juego también pasan por aquí: solo interesa la partida.
    const link = URL.createObjectURL.bind(URL);
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => { if ((blob as Blob).type === 'application/json') files.push({ name: '', blob: blob as Blob }); return link(blob); });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { files.at(-1)!.name = this.download; });
    await enter('EXPORT SAVE');
    await s.press('a');
    await s.until('se descarga', () => files.length > 0 && files[0]!.name, 600);
    expect(files[0]!.name).toMatch(/^pokejs-ranura-2-.*\.json$/);
    const json = await files[0]!.blob.text();
    expect(JSON.parse(json).player.party.length).toBe(s.app.session.requirePlayer().data.party.length);
    await s.backToMap();

    for (const [content, says] of [[json, /was imported/], ['esto no es json', /./]] as const) {
      vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
        const picked = new DataTransfer();
        picked.items.add(new File([content], 'x.json', { type: 'application/json' }));
        this.files = picked.files;
        this.dispatchEvent(new Event('change'));
      });
      await enter('IMPORT SAVE');
      const before = new Set(s.texts());
      const read: string[] = [];
      for (let i = 0; i < 6; i++) { await s.press('a'); await s.run(40); read.push(...s.texts().filter((t) => !before.has(t))); }
      expect(read.join(' ')).toMatch(says);
      await s.backToMap();
    }
    const saves = await s.app.queries.listSaves();
    expect(saves.length).toBeGreaterThan(0);
    expect(s.errors).toEqual([]);
  });
});

describe('listas y mapas sobre el juego', () => {
  it('la lista con desplazamiento: páginas, filas que no se pueden, título y solo mirar', async () => {
    s = await at('04-rustboro');
    const rows = Array.from({ length: 15 }, (_, i) => ({ label: `FILA ${i}`, value: `x${i}`, description: `La número ${i}.`, disabled: i === 13 }));
    const list = (request: Partial<ListRequest> = {}): Promise<number> => (screen() as unknown as { chooseFromList(r: ListRequest): Promise<number> }).chooseFromList({ rows, title: 'TÍTULO', ...request });
    let picked = list();
    await s.run(10);
    expect(s.texts()).toEqual(expect.arrayContaining(['TÍTULO', 'FILA 0', 'x0', 'La número 0.']));
    expect(s.texts()).not.toContain('FILA 8');
    await s.press('right', 'down', 'up', 'down');
    const shown = s.texts().find((t) => t.startsWith('La número'))!;
    await s.press('a');
    expect(`La número ${await s.finish('elegir', picked)}.`).toBe(shown);
    // La desactivada no se deja elegir; B sale.
    picked = list({ initial: 13 });
    await s.run(10);
    await s.press('a');
    await s.run(10);
    expect(s.texts()).toContain('FILA 13');
    await s.press('left', 'b');
    expect(await s.finish('salir', picked)).toBe(-1);
    // CANCELAR, la última.
    picked = list();
    await s.run(10);
    await s.press('right', 'right', 'right', 'right', 'a');
    expect(await s.finish('cancelar', picked)).toBe(-1);
    picked = list({ readOnly: true, window: { left: 1, top: 1, width: 12, rows: 3 } });
    await s.run(10);
    await s.press('a');
    expect(s.texts()).toContain('FILA 0');
    await s.press('b');
    await s.finish('mirar', picked);
    expect(s.errors).toEqual([]);
  });

  it('el mapa de la región se recorre, y con VUELO se elige una ciudad visitada', async () => {
    s = await at('04-rustboro');
    const scripts = s.app.scripts as unknown as { repository: never };
    const view = await new PokenavService(s.app.session, scripts.repository, new SeededRandom(1), { publish: () => undefined } as never).regionMap();
    const read = new Set<string>();
    let done = false;
    const look = screen().showRegionMap(view as never).then(() => (done = true));
    for (let i = 0; i < 40; i++) { await s.press((['left', 'down', 'right', 'up', 'down'] as const)[i % 5]!); await s.run(6); s.texts().forEach((t) => read.add(t)); }
    expect([...read].filter((t) => /ROUTE|CITY|TOWN/.test(t)).length).toBeGreaterThan(2);
    expect(done).toBe(false);
    await s.press('b');
    await s.finish('cerrar', look);
    const here = view.position!.section.id;
    const fly = screen().chooseFlyDestination({ view, destinations: [{ name: 'RUSTBORO CITY', section: here, visited: true }, { name: 'PETALBURG CITY', section: 'MAPSEC_PETALBURG_CITY', visited: false }] } as never);
    await s.run(60);
    await s.press('a');
    expect(await s.finish('volar', fly)).toBe(0);
    const cancel = screen().chooseFlyDestination({ view, destinations: [{ name: 'PETALBURG CITY', section: 'MAPSEC_PETALBURG_CITY', visited: false }] } as never);
    await s.run(60);
    await s.press('a', 'left', 'b');
    expect(await s.finish('no volar', cancel)).toBe(-1);
    expect(s.errors).toEqual([]);
  });

  it('el fósil que se deshace, el cursor del braille, trepar por la roca y colocar a alguien', async () => {
    s = await at('04-rustboro');
    await s.run(300);
    const before = things();
    await s.finish('el fósil', screen().playFallingSprite({ graphic: 'fossil', x: 128, fromY: -16, toY: 96, pixelsPerFrame: 4, disintegratePixels: 256, disintegratePerFrame: 8 }), 3000);
    expect(things()).toBe(before);
    screen().brailleCursor({ x: 40, y: 40 });
    await s.run(40);
    expect(things()).toBe(before + 1);
    screen().brailleCursor(null);
    expect(things()).toBe(before);
    const scene = s.phaser.scene.getScene('OverworldScene') as unknown as { player: Phaser.GameObjects.Sprite; mapObjects: Map<number, Phaser.GameObjects.Sprite> };
    const { position } = s.app.session.requirePlayer();
    for (const [kind, dy] of [['mount', -1], ['ride', -2], ['dismount', -3]] as const) {
      await s.finish(kind, screen().playRockClimb({ kind, to: { x: position.x, y: position.y + dy }, facing: 'up' }));
      expect([kind, Math.round(scene.player.y / 16) - (position.y + 1)]).toEqual([kind, dy]);
    }
    const [id, actor] = [...scene.mapObjects][0]!;
    for (const target of [id, 'player'] as const) {
      await s.finish('colocar', screen().setObjectPosition(target, { x: 5, y: 6 }, 'left'));
      const moved = target === 'player' ? scene.player : actor;
      expect([Math.floor(moved.x / 16), moved.y / 16]).toEqual([5, 7]);
    }
    expect(s.errors).toEqual([]);
  });
});
