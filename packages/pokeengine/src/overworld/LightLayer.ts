/** Un mapa a oscuras en el que solo se ve el suelo alrededor de quien lleva una luz (`MapData.lights`): a los personajes se les ve siempre. */
import type Phaser from 'phaser';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { GROUND_DEPTH } from './GroundFx';

/** Lo alto que lleva la luz, por encima de los pies. */
const HAND = 12;

/** Quien puede llevar una luz: dónde está y con qué hoja se dibuja. */
export interface LightBearer { readonly x: number; readonly y: number; readonly visible: boolean; readonly texture: { readonly key: string } }

/** Los círculos de luz de los que hay: `lights`, el radio según la hoja con la que se dibuja cada uno. */
export const lightCircles = (bearers: Iterable<LightBearer>, lights: Readonly<Record<string, number>>): readonly { readonly x: number; readonly y: number; readonly radius: number }[] =>
  [...bearers].flatMap(({ x, y, visible, texture }) => {
    const radius = lights[texture.key];
    return visible && radius ? [{ x, y: y - HAND, radius }] : [];
  });

/** La oscuridad de un mapa. */
export class LightLayer {
  private readonly dark: Phaser.GameObjects.Graphics;
  /** Lo alumbrado: no se pinta, solo recorta. */
  private readonly lit: Phaser.GameObjects.Graphics;

  /** `above`: la capa del mapa que tapa a los personajes; solo se ve donde haya luz. */
  constructor(scene: Phaser.Scene, private readonly lights: Readonly<Record<string, number>>, private readonly above: Phaser.Tilemaps.TilemapLayer | null) {
    this.lit = scene.make.graphics({}, false);
    // Un telón negro entre el suelo y los personajes, con un agujero en cada luz.
    this.dark = scene.add.graphics().setScrollFactor(0).setDepth((GROUND_DEPTH.tracks + DEPTH.actors) / 2);
    this.dark.fillStyle(0x000000, 1).fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    this.dark.setMask(this.lit.createGeometryMask().setInvertAlpha(true));
    above?.setMask(this.lit.createGeometryMask());
  }

  /** Cada fotograma: la luz va con quien la lleva, y se apaga si cambia de dibujo. */
  update(bearers: Iterable<LightBearer>): void {
    this.lit.clear().fillStyle(0xffffff, 1);
    for (const { x, y, radius } of lightCircles(bearers, this.lights)) this.lit.fillCircle(x, y, radius);
  }

  /** Quita la oscuridad. */
  destroy(): void {
    // La capa del mapa puede haberse ido ya con él.
    if (this.above?.active) this.above.clearMask(true);
    this.dark.clearMask(true);
    this.dark.destroy();
    this.lit.destroy();
  }
}
