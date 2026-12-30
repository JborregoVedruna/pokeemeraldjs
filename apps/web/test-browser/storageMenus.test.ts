import { afterEach, describe, expect, it } from 'vitest';
import type { PadButton, PokemonData } from '@pokejs/pokeengine';
import { openMenu, pick, pocket, sees } from './kanto';
import { at, orders } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const data = () => s.app.session.requirePlayer().data;
const box = (i = 0): readonly (PokemonData | null)[] => (data() as unknown as { boxes: (PokemonData | null)[][] }).boxes[i]!;
/** Un equipo de tres y una caja 1 con dos: el primero lleva un objeto. */
const stocked = (p: Record<string, unknown>): Record<string, unknown> => {
  const party = (p.party as PokemonData[]).slice(0, 3);
  const first = Array.from({ length: 30 }, (_, i) => (i < 2 ? { ...party[i]!, uid: `caja-${i}`, nickname: `CAJA${i}`, heldItemId: i === 0 ? 'oran_berry' : null } : null));
  return { ...p, party, boxes: Array.from({ length: 14 }, (_, i) => (i === 0 ? first : Array(30).fill(null))) };
};
const MODES = ['MOVE POKéMON', 'DEPOSIT POKéMON', 'WITHDRAW POKéMON', 'MOVE ITEMS'] as const;
/** Entra en las cajas a hacer eso, con la mano sobre el primero. */
const enter = async (mode: number): Promise<void> => {
  s = await at('04-rustboro', { player: stocked });
  void orders(s, ['special', 'ShowPokemonStorageSystemPC']).catch((e: unknown) => s.errors.push(String(e)));
  await s.until('el menú del PC', () => s.texts().includes(MODES[mode]!), 600);
  for (let i = 0; i < mode; i++) { await s.press('down'); await s.run(4); }
  await s.press('a');
  await s.until('las cajas', () => s.phaser.scene.isActive('MenuScene') && s.texts().length > 2, 600);
  await s.run(60);
};
/** Pulsa y espera a que la pantalla se quede quieta. */
const tap = async (...buttons: PadButton[]): Promise<void> => { for (const b of buttons) { await s.press(b); await s.run(20); } };
/** Abre el menú del que está bajo la mano y elige esa fila. */
const menu = async (row: string): Promise<void> => { await tap('a'); await pick(s, row); await s.run(40); };
/** Dice que sí a lo que pregunte y pasa los avisos. */
const yes = async (): Promise<void> => { await sees(s, 'YES'); await tap('a'); };

describe('los menús de las cajas del PC', () => {
  it('con uno en la mano: datos, marcas, y dejarlo en el equipo, en otra caja o soltarlo', async () => {
    await enter(0);
    await menu('MOVE');
    // Los datos del que se lleva, y se vuelve con él en la mano.
    await menu('SUMMARY');
    await s.run(60);
    await tap('b');
    await s.run(60);
    // La primera marca.
    await menu('MARK');
    await tap('a', 'up', 'up', 'a');
    // Al equipo, desde la caja.
    await menu('WITHDRAW');
    await s.run(90);
    expect(data().party.map((m) => m.uid)).toContain('caja-0');
    expect(data().party.find((m) => m.uid === 'caja-0')!.markings).toBeGreaterThan(0);
    expect(box()[0]).toBeNull();
    // El segundo se coge y se suelta: se dice adiós.
    await tap('right');
    await menu('MOVE');
    await menu('RELEASE');
    await yes();
    for (let i = 0; i < 6; i++) await tap('a');
    expect(box().every((m) => m === null)).toBe(true);
    expect(s.errors).toEqual([]);
  });

  it('del equipo se coge y se deja en la caja que se elija', async () => {
    await enter(0);
    const [first] = data().party;
    // Al panel del equipo, por el botón de abajo.
    await tap('down', 'down', 'down', 'down', 'down', 'a');
    await s.run(40);
    await menu('MOVE');
    await menu('STORE');
    await sees(s, 'Deposit in which BOX?');
    await tap('right', 'left', 'right', 'a');
    await s.run(40);
    expect(box(1)[0]!.uid).toBe(first!.uid);
    expect(data().party.map((m) => m.uid)).not.toContain(first!.uid);
  });

  it('sin coger a nadie: marcar y soltar desde su menú, y el fondo de la caja', async () => {
    await enter(0);
    await menu('MARK');
    await tap('a', 'up', 'up', 'a');
    expect(box()[0]!.markings).toBeGreaterThan(0);
    await menu('RELEASE');
    await yes();
    for (let i = 0; i < 6; i++) await tap('a');
    expect(box()[0]).toBeNull();
    // En el título: otro fondo.
    const paper = JSON.stringify((data() as unknown as { boxWallpapers?: unknown }).boxWallpapers ?? null);
    await tap('start');
    await menu('WALLPAPER');
    await tap('down', 'a');
    await tap('down', 'a');
    expect(JSON.stringify((data() as unknown as { boxWallpapers?: unknown }).boxWallpapers ?? null)).not.toBe(paper);
    expect(s.errors).toEqual([]);
  });

  it('mover objetos: a la mochila, qué es y dar otro', async () => {
    await enter(3);
    await menu('INFO');
    await tap('a');
    await menu('BAG');
    await yes();
    await tap('a');
    expect(box()[0]!.heldItemId ?? null).toBeNull();
    // Y ahora se le da uno de la mochila.
    if (!s.texts().includes('GIVE')) await tap('a');
    await pick(s, 'GIVE');
    await s.until('la mochila', () => s.texts().some((t) => /CLOSE BAG|ITEMS|BERRIES/.test(t)), 600);
    await pocket(s, 'BERRIES');
    await tap('a');
    for (let i = 0; i < 6 && !box()[0]!.heldItemId; i++) await tap('a');
    expect(box()[0]!.heldItemId).toBeTruthy();
    expect(s.errors).toEqual([]);
  });
});

describe('el estuche de Pokécubos', () => {
  it('se cambian de sitio con SELECT y se tiran', async () => {
    s = await at('20-contest-lobby', {
      at: ['LilycoveCity', 20, 20, 'down'],
      player: (p) => ({ ...p, pokeblocks: ['red', 'blue', 'pink'].map((color, i) => ({ color, spicy: 10 + i, dry: 0, sweet: 0, bitter: 0, sour: 0, feel: 20 })) }),
    });
    const colors = (): string[] => (data().pokeblocks ?? []).map((b) => String(b.color));
    await openMenu(s, 'BAG');
    await s.run(90);
    await pocket(s, 'KEY ITEMS');
    await pick(s, '{POKEBLOCK} Case', 'USE');
    await pick(s, 'USE');
    await s.run(90);
    // El primero, detrás del segundo; y con B se deja como estaba.
    await tap('select', 'down', 'down', 'a');
    expect(colors()).toEqual(['blue', 'red', 'pink']);
    await tap('select', 'down', 'b');
    expect(colors()).toEqual(['blue', 'red', 'pink']);
    // Tirar el que está bajo el cursor: primero no, después sí.
    await tap('up', 'up', 'up');
    await menu('TOSS');
    await sees(s, 'YES');
    await tap('b');
    expect(colors()).toHaveLength(3);
    await menu('TOSS');
    await yes();
    await s.run(120);
    await tap('a');
    expect(colors()).toEqual(['red', 'pink']);
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });
});
