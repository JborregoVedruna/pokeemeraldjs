import type Phaser from 'phaser';
import { machinePlace, ridePath, type IAudioPort, type MachineClip, type MachinePlace, type MachineRide, type MapMachine, type TileFlashes } from '@pokejs/core';
import { DEPTH, TILE_SIZE } from '../constants';
import { everyFrame } from '../menus/screenFx';

/** Cada cuántos fotogramas pasa la cámara al otro lado cuando algo tiembla, y cuántos puntos. */
const SHAKE = { vertical: 1, horizontal: 0, delay: 2 } as const;

/** Lo que necesitan de la escena del mapa. */
export interface MachineHost {
  readonly scene: Phaser.Scene;
  audio(): IAudioPort | null;
  loadOnce(enqueue: () => void): Promise<void>;
  shake(shake: { readonly vertical: number; readonly horizontal: number; readonly shakes: number; readonly delay: number }): Promise<void>;
  /** El dibujo del jugador, para llevarlo encima. */
  rider(): { x: number; y: number } | null;
}

/** Una máquina puesta en el mapa. */
interface Shown {
  readonly image: Phaser.GameObjects.Image;
  readonly machine: MapMachine;
  /** Lo que está dando vueltas, si se mueve. */
  loop: { stop(): void } | null;
}

/** La clave de la lámina de una máquina. */
const sheetKey = (machine: MapMachine): string => `machine:${machine.image}`;

/** El dibujo que toca en un fotograma; sin dar vueltas (`once`), se queda en el último. */
export const drawingAt = ({ drawings, ticks }: MachineClip, frame: number, once = false): number => {
  const step = Math.floor(frame / ticks);
  return drawings[once ? Math.min(step, drawings.length - 1) : step % drawings.length] ?? 0;
};

/** Las máquinas de un mapa: las dibuja donde están, las cambia de sitio y las mueve con el jugador encima. */
export class MachineLayer {
  private readonly shown: Shown[] = [];
  /** Lo que se enciende en este mapa, y lo que está encendido ahora. */
  private flashes: TileFlashes | null = null;
  private lit: { readonly image: Phaser.GameObjects.Image; readonly run: { stop(): void } }[] = [];

  constructor(private readonly host: MachineHost) {}

  /** Pone todas las de un mapa, cada una en su sitio. Quita las que hubiera. */
  async show(machines: readonly MapMachine[], value: (variable: string) => number): Promise<void> {
    this.clear();
    const { scene } = this.host;
    // Cada lámina se carga una vez, aunque la usen varias.
    await this.host.loadOnce(() => {
      for (const machine of machines) if (!scene.textures.exists(sheetKey(machine))) scene.load.spritesheet(sheetKey(machine), machine.image, { frameWidth: machine.width, frameHeight: machine.height });
    }).catch(() => undefined);
    for (const machine of machines) {
      const shown: Shown = { image: scene.add.image(0, 0, sheetKey(machine), 0).setOrigin(0), machine, loop: null };
      this.shown.push(shown);
      this.settle(shown, machinePlace(machine, value));
    }
  }

  /** Prepara los destellos de un mapa: los muros que se ven al chocar y las flechas que brillan al pisarlas. */
  async prepare(flashes: TileFlashes): Promise<void> {
    const { scene } = this.host;
    const key = `machine:${flashes.image}`;
    await this.host.loadOnce(() => {
      if (!scene.textures.exists(key)) scene.load.spritesheet(key, flashes.image, { frameWidth: flashes.width, frameHeight: flashes.height });
    }).catch(() => undefined);
    this.flashes = flashes;
  }

  /** Enciende el de una casilla, si lo tiene, y dice si lo tenía. Al chocar, suena lo suyo. */
  flash(at: { readonly x: number; readonly y: number }, on: 'bump' | 'step'): boolean {
    const { flashes } = this;
    const cell = flashes?.cells.find((c) => c.x === at.x && c.y === at.y && c.on === on);
    const clip = flashes?.clips[cell?.clip ?? 0];
    if (!flashes || !cell || !clip) return false;
    if (on === 'bump') {
      // Un muro cada vez: el de al lado se apaga (FuchsiaGymmick_KillNeighborAnims).
      this.darken();
      if (flashes.bumpSound) this.host.audio()?.playSound(flashes.bumpSound);
    }
    const image = this.host.scene.add.image(cell.left, cell.top, `machine:${flashes.image}`, drawingAt(clip, 0)).setOrigin(0).setDepth(on === 'bump' ? DEPTH.actors + cell.y * TILE_SIZE : DEPTH.ground + 1);
    const lit = {
      image,
      run: everyFrame(this.host.scene, (frame) => {
        image.setFrame(drawingAt(clip, frame, true));
        // Al acabar sus dibujos, se apaga.
        const over = frame >= clip.drawings.length * clip.ticks;
        if (over) {
          image.destroy();
          this.lit = this.lit.filter((l) => l !== lit);
        }
        return over;
      }),
    };
    this.lit.push(lit);
    return true;
  }

  /** Apaga lo que esté encendido. */
  private darken(): void {
    for (const { image, run } of this.lit.splice(0)) {
      run.stop();
      image.destroy();
    }
  }

  /** Las quita todas. */
  clear(): void {
    this.darken();
    this.flashes = null;
    for (const { image, loop } of this.shown.splice(0)) {
      loop?.stop();
      image.destroy();
    }
  }

  /** Deja una en uno de sus sitios; antes, si la hay, pasa una vez la animación con la que llega. */
  async set(index: number, place: number, clip?: MachineClip): Promise<void> {
    const shown = this.shown[index];
    if (!shown) return;
    if (clip) {
      shown.loop?.stop();
      shown.image.setVisible(true);
      await everyFrame(this.host.scene, (frame) => {
        shown.image.setFrame(drawingAt(clip, frame, true));
        return frame >= clip.drawings.length * clip.ticks;
      }).done;
    }
    this.settle(shown, shown.machine.places[place]);
  }

  /** Un viaje: la máquina y el jugador van a la vez por el mismo camino. */
  async ride(index: number, ride: MachineRide): Promise<void> {
    const shown = this.shown[index];
    const rider = this.host.rider();
    if (!shown || !rider) return;
    if (ride.sound) this.host.audio()?.playSound(ride.sound);
    const shaking = ride.shake?.during ? this.shake(ride.shake.times) : null;
    const path = ridePath(ride);
    const { clip } = ride;
    const [from, start] = [{ x: shown.image.x, y: shown.image.y }, { x: rider.x, y: rider.y }];
    // Dura lo que el camino o, si no se mueve del sitio, lo que sus dibujos.
    const frames = path.length || (clip ? clip.drawings.length * clip.ticks : 0);
    if (clip) shown.loop?.stop();
    await everyFrame(this.host.scene, (frame) => {
      if (clip) shown.image.setFrame(drawingAt(clip, frame, path.length === 0));
      const [x, y] = path[Math.min(frame, path.length - 1)] ?? [0, 0];
      shown.image.setPosition(Math.round(from.x + x), Math.round(from.y + y));
      rider.x = Math.round(start.x + x);
      rider.y = Math.round(start.y + y);
      return frame >= frames - 1;
    }).done;
    await shaking;
    // El golpe al llegar.
    if (ride.thud) this.host.audio()?.playSound(ride.thud);
    if (ride.shake && !ride.shake.during) await this.shake(ride.shake.times);
  }

  /** La cámara tiembla unas cuantas veces. */
  private shake(shakes: number): Promise<void> {
    return this.host.shake({ ...SHAKE, shakes });
  }

  /** La deja quieta en un sitio, dando vueltas a sus dibujos si tiene varios. */
  private settle(shown: Shown, place: MachinePlace | undefined): void {
    const { image, machine } = shown;
    shown.loop?.stop();
    shown.loop = null;
    image.setVisible(place?.clip !== undefined);
    if (!place?.clip) return;
    const { clip } = place;
    // Por lo que se anda encima va pegado al suelo; lo que tapa se ordena con la gente, por donde pisa.
    image.setPosition(place.x, place.y).setDepth(machine.foot === undefined ? DEPTH.ground + 1 : DEPTH.actors + place.y + machine.foot).setFrame(drawingAt(clip, 0));
    if (clip.drawings.length > 1) shown.loop = everyFrame(this.host.scene, (frame) => void image.setFrame(drawingAt(clip, frame)));
  }
}
