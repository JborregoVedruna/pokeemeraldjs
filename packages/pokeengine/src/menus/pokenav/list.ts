import type Phaser from 'phaser';
import type { Layer } from '../frameScreen';
import { everyFrame } from '../screenFx';
import { DEPTH } from './shell';

const ROW = 16;

export const LIST_IMAGES = ['arrow_right', 'arrow_down', 'arrow_up'];

export interface PokenavListOptions {
  /** Casillas: dónde empieza la ventana y su ancho. */
  readonly left: number;
  readonly top: number;
  readonly width: number;
  /** Filas a la vista. */
  readonly rows: number;
  readonly count: number;
  readonly start?: number;
  /** Lo que se dibuja en una fila, con el origen en su esquina. */
  row(index: number): Phaser.GameObjects.GameObject[];
}

/** Una lista del POKéNAV (pokenav_list.c): se desplaza una fila por fotograma y tiene su cursor y sus flechas. */
export class PokenavList {
  top: number;
  offset: number;
  private readonly strip: Phaser.GameObjects.Container;
  private readonly rows = new Map<number, Phaser.GameObjects.GameObject[]>();
  private readonly right: Phaser.GameObjects.Image;
  private readonly down: Phaser.GameObjects.Image;
  private readonly up: Phaser.GameObjects.Image;
  private readonly bounce: { stop(): void };
  private arrows: 'all' | 'cursor' | 'none' = 'all';
  private busy = false;

  constructor(private readonly layer: Layer, private readonly options: PokenavListOptions) {
    const { count, rows, start = 0 } = options;
    // InitPokenavListWindowState
    const last = Math.max(0, count - rows);
    this.top = rows >= count ? 0 : Math.min(start, last);
    this.offset = start - this.top;
    const { scene } = layer;
    this.strip = layer.keep(scene.add.container(options.left * 8, 0).setDepth(DEPTH.device).setScrollFactor(0));
    const x = options.left * 8 + (options.width - 1) * 4;
    this.right = layer.image('arrow_right', options.left * 8 + 3, 0, DEPTH.sprites);
    this.down = layer.image('arrow_down', x, 0, DEPTH.sprites);
    this.up = layer.image('arrow_up', x, 0, DEPTH.sprites);
    this.fill();
    this.place();
    this.bounce = everyFrame(scene, (f) => {
      const y = Math.floor(f / 4) & 7;
      this.down.setY(options.top * 8 + rows * ROW + y).setVisible(this.arrows === 'all' && this.top + rows < count);
      this.up.setY(options.top * 8 - y).setVisible(this.arrows === 'all' && this.top > 0);
      this.right.setY((options.top + 1) * 8 + this.offset * ROW).setVisible(this.arrows !== 'none');
    });
  }

  /** La línea elegida. */
  get index(): number {
    return this.top + this.offset;
  }
  /** ¿Se está desplazando? */
  get moving(): boolean {
    return this.busy;
  }
  /** `cursor`: solo la del cursor (PokenavList_ToggleVerticalArrows). */
  showArrows(which: 'all' | 'cursor' | 'none'): void {
    this.arrows = which;
  }

  /** La altura de una línea. */
  private rowY(index: number): number {
    return this.options.top * 8 + index * ROW;
  }
  /** Coloca la lista con esa línea arriba. */
  private place(scroll = this.top): void {
    this.strip.setY(-scroll * ROW);
  }
  /** Dibuja las filas a la vista que falten y quita las demás. */
  private fill(from = this.top, to = this.top + this.options.rows): void {
    for (const [i] of this.rows) if (i < from || i >= to) this.erase(i);
    for (let i = Math.max(0, from); i < Math.min(to, this.options.count); i++) this.draw(i);
  }
  /** Dibuja una línea. */
  draw(index: number): void {
    this.erase(index);
    const objects = this.options.row(index);
    for (const o of objects as unknown as { y: number }[]) o.y += this.rowY(index);
    this.strip.add(objects);
    this.rows.set(index, objects);
  }
  /** Quita una línea. */
  erase(index: number): void {
    for (const o of this.rows.get(index) ?? []) o.destroy();
    this.rows.delete(index);
  }

  /** LoopedTask_MoveListWindow: 16 píxeles por fotograma. */
  async scroll(delta: number, print = true): Promise<void> {
    if (delta === 0) return;
    this.busy = true;
    const from = this.top;
    this.top += delta;
    if (print) this.fill(Math.min(from, this.top), Math.max(from, this.top) + this.options.rows);
    await everyFrame(this.layer.scene, (f) => {
      const k = Math.min(Math.abs(delta), f + 1);
      this.place(from + Math.sign(delta) * k);
      return k === Math.abs(delta);
    }).done;
    if (print) this.fill();
    this.busy = false;
  }

  /** Un paso o una página; false si ya no se puede. La promesa es la del desplazamiento. */
  move(direction: 'up' | 'down' | 'left' | 'right'): Promise<void> | false {
    const { rows, count } = this.options;
    const last = Math.max(0, count - rows);
    const inWindow = Math.min(rows, count) - 1;
    const still = Promise.resolve();
    switch (direction) {
      case 'up':
        if (this.offset > 0) return this.offset--, still;
        return this.top > 0 ? this.scroll(-1) : false;
      case 'down':
        if (this.index >= count - 1) return false;
        if (this.offset < rows - 1) return this.offset++, still;
        return this.scroll(1);
      case 'left':
        if (this.top > 0) return this.scroll(-Math.min(rows, this.top));
        return this.offset > 0 ? ((this.offset = 0), still) : false;
      case 'right':
        if (this.top < last) return this.scroll(Math.min(rows, last - this.top));
        return this.offset < inWindow ? ((this.offset = inWindow), still) : false;
    }
  }

  /** PokenavList_EraseListForCheckPage: se borran las demás, una por fotograma, y la elegida sube arriba del todo. */
  async keepOnlySelected(): Promise<void> {
    this.arrows = 'none';
    const keep = this.index;
    for (let i = this.top; i < this.top + this.options.rows; i++) {
      if (i !== keep) this.erase(i);
      await everyFrame(this.layer.scene, () => true).done;
    }
    await this.scroll(this.offset, false);
    this.offset = 0;
  }
  /** Quita lo dibujado en la lista (la página de datos se dibuja aparte, con la ventana quieta). */
  clear(): void {
    for (const [i] of [...this.rows]) this.erase(i);
  }
  /** PokenavList_ReshowListFromCheckPage: vuelve a su sitio y se escriben las filas, una por fotograma. */
  async restore(): Promise<void> {
    const { rows, count } = this.options;
    this.place();
    this.draw(this.top);
    const back = count <= rows ? this.top : Math.max(0, this.top + rows - count);
    if (back > 0) {
      await this.scroll(-back, false);
      this.offset = back;
    }
    for (let i = this.top; i < Math.min(count, this.top + rows); i++) {
      this.draw(i);
      await everyFrame(this.layer.scene, () => true).done;
    }
    this.arrows = 'all';
  }

  /** Para las flechas. */
  destroy(): void {
    this.bounce.stop();
  }
}
