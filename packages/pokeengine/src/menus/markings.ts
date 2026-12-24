import type Phaser from 'phaser';
import { Layer, runFrames } from './frameScreen';
import { frame, type MenuContext } from './ui';

export const MARKS = 4;
const OK = MARKS;
const CANCEL = MARKS + 1;

/** Las marcas de un Pokémon (32×8) con los colores de una pantalla: su textura; el fotograma es el valor de las marcas. */
export type MarkingsLook = 'storage' | 'summary' | 'pokenav';
/** La clave de los dibujos de las marcas con ese aspecto. */
export const markingsTexture = (look: MarkingsLook): string => `markings:${look}`;
/** Hay que llamarla dentro de `ctx.load`. */
export const loadMarkings = (ctx: MenuContext, look: MarkingsLook): void => {
  const { load, textures } = ctx.scene;
  if (!textures.exists(markingsTexture(look))) load.spritesheet(markingsTexture(look), ctx.asset(`markings/${look}.png`), { frameWidth: 32, frameHeight: 8 });
  if (!textures.exists('markings:icons')) load.spritesheet('markings:icons', ctx.asset('markings/menu_icons.png'), { frameWidth: 8, frameHeight: 8 });
  if (!textures.exists('markings:text')) load.image('markings:text', ctx.asset('markings/menu_text.png'));
};

/** El menú de MARCAR (mon_markings.c) con su esquina en (x, y): devuelve las marcas elegidas o, al cancelar, las de antes. */
export const runMarkingsMenu = async (ctx: MenuContext, x: number, y: number, depth: number, current: number): Promise<number> => {
  const { scene } = ctx;
  const layer = new Layer(scene, 'markings', depth + 1);
  layer.keep(frame(scene, x, y, 64, 112, depth));
  let marks = current;
  let at = 0;
  const icon = (n: number, ix: number, iy: number): Phaser.GameObjects.Image => layer.image('icons', ix, iy, depth + 1).setFrame(n);
  const icons = Array.from({ length: MARKS }, (_, i) => icon(2 * i, x + 32, y + 16 + 16 * i));
  layer.image('text', x + 16, y + 72, depth + 1, 0);
  const cursor = icon(8, x + 12, y + 16);
  const chosen = await runFrames(ctx, (b) => {
    icons.forEach((o, i) => o.setFrame(2 * i + ((marks >> i) & 1)));
    cursor.setY(y + 16 + 16 * at);
    if (b.new('up', 'down', 'a', 'b')) ctx.sound('select');
    if (b.new('up')) at = at === 0 ? CANCEL : at - 1;
    else if (b.new('down')) at = at === CANCEL ? 0 : at + 1;
    else if (b.new('b')) return current;
    else if (b.new('a')) {
      if (at === OK) return marks;
      if (at === CANCEL) return current;
      marks ^= 1 << at;
    }
    return undefined;
  });
  layer.destroy();
  return chosen;
};
