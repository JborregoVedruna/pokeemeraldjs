import type Phaser from 'phaser';
import type { DoorLook, DoorView } from '@pokejs/core';
import { TILE_SIZE } from '../constants';

/** Cuánto se ve cada dibujo: el contador de AnimateDoorFrame llega a 4. */
const STEP_MS = (5 * 1000) / 60;
/** Lo que se ve al abrirse: la cerrada (el propio mapa, -1) y los tres dibujos. */
const OPENING: readonly number[] = [-1, 0, 1, 2];

/** La escena que las enseña: carga lo que falte, espera y da la capa que va sobre el jugador. */
export interface DoorStage {
  readonly scene: Phaser.Scene;
  load(queue: () => void): Promise<void>;
  wait(ms: number): Promise<void>;
  above(): Phaser.Tilemaps.TilemapLayer | null;
}

/** Las puertas del mapa que se abren y se cierran (field_door.c). */
export class DoorLayer {
  /** Las que no están cerradas, por su casilla. */
  private readonly shown = new Map<string, Phaser.GameObjects.Image>();

  constructor(private readonly stage: DoorStage, private readonly depth: number) {}

  /** Mueve una puerta o la deja como se pide. */
  async draw(door: DoorView, look: DoorLook): Promise<void> {
    const { scene } = this.stage;
    const [w, h] = [door.width * TILE_SIZE, door.height * TILE_SIZE];
    // Su dibujo se carga la primera vez que hace falta.
    await this.stage.load(() => {
      if (!scene.textures.exists(door.image)) scene.load.spritesheet(door.image, door.image, { frameWidth: w, frameHeight: h });
    });
    if (look === 'opened' || look === 'closed') return this.show(door, look === 'opened' ? 2 : -1);
    // Al cerrarse, los mismos dibujos al revés.
    for (const frame of look === 'open' ? OPENING : [...OPENING].reverse()) {
      this.show(door, frame);
      await this.stage.wait(STEP_MS);
    }
  }

  /** Enseña un dibujo de la puerta; con -1, la del mapa. */
  private show(door: DoorView, frame: number): void {
    const key = `${door.x},${door.y}`;
    const [left, top] = [door.x - (door.right ? 1 : 0), door.y - door.height + 1];
    // La puerta va bajo el jugador: lo que el mapa tenga encima de él ahí no se ve mientras está abierta (METATILE_LAYER_TYPE_COVERED).
    for (let y = top; y <= door.y; y++) for (let x = left; x < left + door.width; x++) this.stage.above()?.getTileAt(x, y)?.setVisible(frame < 0);
    if (frame < 0) {
      this.shown.get(key)?.destroy();
      this.shown.delete(key);
      return;
    }
    let image = this.shown.get(key);
    if (!image) {
      image = this.stage.scene.add.image(left * TILE_SIZE, top * TILE_SIZE, door.image).setOrigin(0).setDepth(this.depth);
      this.shown.set(key, image);
    }
    image.setTexture(door.image, frame);
  }

  /** Al cambiar de mapa se quitan todas. */
  clear(): void {
    for (const image of this.shown.values()) image.destroy();
    this.shown.clear();
  }
}
