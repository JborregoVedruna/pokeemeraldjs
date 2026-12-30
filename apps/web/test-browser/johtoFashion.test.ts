import { afterEach, describe, expect, it } from 'vitest';
import type { PadButton } from '@pokejs/pokeengine';
import { firstRow, onStage } from '../../../packages/pokeengine/src/overworld/DressUpScreen';
import { at, orders } from './play';
import type Phaser from 'phaser';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

const data = () => s.app.session.requirePlayer().data;
const has = (text: string): boolean => s.texts().some((t) => t.includes(text));
/** Pulsa y espera a que la pantalla se quede quieta. */
const tap = async (...buttons: PadButton[]): Promise<void> => { for (const b of buttons) { await s.press(b); await s.run(12); } };
/** Una partida con esos accesorios y fondos, y el vestidor abierto. */
const open = async (wardrobe: object, tutorial = 0): Promise<{ work: Promise<void> }> => {
  s = await at('johto/29-red', { heartgold: true, player: (p) => ({ ...p, wardrobe }) });
  const work = orders(s, ['wardrobe', 'dress', 'VAR_RESULT', 0, tutorial]);
  await s.until('el vestidor', () => s.phaser.scene.getScene('OverworldScene').children.list.some((o) => (o as Phaser.GameObjects.Image).texture?.key === 'fashion:backdrops'), 600);
  await s.run(40);
  return { work };
};

describe('la Caja Moda', () => {
  it('la lista se corre para que se vea el señalado y nada se sale del escenario', () => {
    expect([firstRow(0, 20, 6), firstRow(10, 20, 6), firstRow(19, 20, 6), firstRow(2, 3, 6)]).toEqual([0, 7, 14, 0]);
    expect([onStage(-3, 200), onStage(50, 60), onStage(130, -1)]).toEqual([{ x: 0, y: 128 }, { x: 50, y: 60 }, { x: 112, y: 0 }]);
  });

  it('se pone un accesorio, otro detrás, se cambia el fondo y se guarda la foto', async () => {
    const { work } = await open({ accessories: { 1: 2, 66: 1, 88: 1 }, backdrops: [0, 6] }, 1);
    // La explicación, por partes.
    expect(has('on the right')).toBe(true);
    await tap('a', 'a', 'a');
    expect(has('Yellow Fluff')).toBe(true);
    // El primero, un poco a la derecha y abajo.
    await tap('a', 'right', 'right', 'down');
    await tap('a');
    // El segundo, por detrás del Pokémon.
    await tap('down', 'a', 'select', 'a');
    // El tercero se quita.
    await tap('down', 'a', 'b');
    // El otro fondo.
    await tap('r', 'down', 'a');
    // Se mueve al Pokémon.
    await tap('select', 'down', 'a', 'up', 'a');
    await tap('start');
    expect(has('all dressed up')).toBe(true);
    await tap('a');
    await s.run(20);
    await tap('a');
    await s.finish('guardar', work, 900);
    const photo = data().wardrobe!.photos![0]!;
    expect(photo).toMatchObject({ backdrop: 6, at: { x: 56, y: 75 }, items: [{ id: 1, x: 58, y: 65 }, { id: 66, x: 56, y: 64, behind: true }] });
    void orders(s, ['wardrobe', 'show_photo', 'VAR_RESULT', 0]).catch((e: unknown) => s.errors.push(String(e)));
    await s.until('la foto', () => s.texts().includes(photo.mon.name), 600);
    await s.run(40);
    await tap('a');
    await s.run(60);
    expect(s.texts().includes(photo.mon.name)).toBe(false);
    expect(s.errors).toEqual([]);
  });

  it('sin guardar no queda nada; con diez puestos no cabe otro', async () => {
    const { work } = await open({ accessories: { 1: 9, 2: 9 }, backdrops: [0] });
    for (let i = 0; i < 9; i++) await tap('a', 'a');
    // Se han gastado: el renglón no da más.
    await tap('a');
    expect(has('ACCESSORIES 9/10')).toBe(true);
    await tap('down', 'a', 'a', 'a');
    expect(has('no more space')).toBe(true);
    // SELECT y B no cambian nada.
    await tap('select', 'b');
    // Todavía no, y luego sí pero sin guardar.
    await tap('b', 'b');
    expect(has('ACCESSORIES 10/10')).toBe(true);
    await tap('start', 'a');
    await s.run(20);
    await tap('b');
    await s.finish('salir', work, 900);
    expect(data().wardrobe!.photos).toBeUndefined();
    expect(s.errors).toEqual([]);
  });
});
