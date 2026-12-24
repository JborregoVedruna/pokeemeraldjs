import type Phaser from 'phaser';
import { characterFrame } from '../graphics/CharacterSprites';
import { WeatherLayer } from './WeatherLayer';

/** Texturas que usa la escena (cargadas antes por la escena del mapa). */
export interface CableCarSpriteTextures {
  readonly car: string;
  readonly door: string;
  readonly cable: string;
  /** El jugador (OBJ_EVENT_GFX_RIVAL_BRENDAN_NORMAL / MAY_NORMAL). */
  readonly player: string | null;
  /** El excursionista de debajo (1 de cada 64 viajes) o null. */
  readonly hiker: string | null;
}

/** Duración del viaje en fotogramas (Task_CableCar: timer == 570). */
export const CABLE_CAR_FRAMES = 570;

interface Hiker {
  readonly sprite: Phaser.GameObjects.Sprite;
  x: number;
  y: number;
  timer: number;
  readonly sameDir: boolean;
  readonly delay: number;
  readonly west: boolean;
}

/**
 * Los sprites del teleférico (CreateCableCarSprites, cable_car.c), en coordenadas de pantalla del GBA con la
 * esquina superior izquierda: la cabina, su puerta y el jugador dentro (que bota), que avanzan con el contador
 * (0,14 y 0,067 píxeles por fotograma); los nueve trozos de cable (fijos); a veces un excursionista que pasa por
 * abajo; y la ceniza (al subir empieza a caer en el fotograma 350; al bajar parpadea y se va desde el 265).
 * Orden de delante a atrás como sus subprioridades: puerta, jugador, cabina, cable, excursionista.
 */
export class CableCarSprites {
  private readonly car: Phaser.GameObjects.Image;
  private readonly door: Phaser.GameObjects.Image;
  private readonly player: Phaser.GameObjects.Sprite | null;
  private readonly cables: Phaser.GameObjects.Image[];
  private hiker: Hiker | null = null;
  private readonly ash: WeatherLayer;
  private readonly start: { readonly car: readonly [number, number]; readonly door: readonly [number, number]; readonly player: readonly [number, number] };
  private bounceState = 0;
  private bounceTimer = 0;
  private ashGone = false;

  constructor(scene: Phaser.Scene, textures: CableCarSpriteTextures, private readonly down: boolean, depth: number, random: () => number) {
    this.start = down
      ? { car: [104, 9], door: [128, 65], player: [128, 39] }
      : { car: [176, 43], door: [200, 99], player: [200, 73] };
    const place = <T extends Phaser.GameObjects.Image | Phaser.GameObjects.Sprite>(o: T, d: number): T => o.setOrigin(0).setScrollFactor(0).setDepth(depth + d) as T;
    this.cables = Array.from({ length: 9 }, (_, i) => place(scene.add.image(16 * i + 96, 8 * i - 8, textures.cable), 0.1));
    this.car = place(scene.add.image(...this.start.car, textures.car), 0.2);
    this.player = textures.player ? place(scene.add.sprite(this.start.player[0], this.start.player[1] + 1, textures.player, characterFrame('down')), 0.3) : null;
    this.door = place(scene.add.image(...this.start.door, textures.door), 0.4);

    // 1 de cada 64 viajes pasa alguien por abajo (sin BUGFIX el Zigzagoon nunca sale: rval % 3).
    const rval = Math.floor(random() * 0x10000);
    if (textures.hiker && rval % 64 === 0) {
      const sameDir = rval % 2 === 1;
      // Subiendo: hacia el oeste si va en el sentido de la cabina; bajando, hacia el este.
      const west = down ? !sameDir : sameDir;
      const [x, y] = down ? [240, 146] : [-16, 80];
      const sprite = place(scene.add.sprite(x, y + (sameDir ? 2 : 0), textures.hiker, characterFrame(west ? 'left' : 'right')), 0);
      this.hiker = { sprite, x, y: y + (sameDir ? 2 : 0), timer: 0, sameDir, delay: [0, 60, 120, 170][rval % 4] ?? 0, west };
    }

    // La ceniza va por encima de todo (sus sprites pasan a prioridad 0).
    this.ash = new WeatherLayer(scene, depth + 10);
    this.ash.set(down ? 'volcanic_ash' : 'none');
  }

  /** Un fotograma del viaje (timer ya incrementado). */
  step(timer: number): void {
    const sign = this.down ? 1 : -1;
    // (u8)(0.14f * timer): truncado como el original.
    const dx = sign * Math.floor(0.14 * timer);
    const dy = sign * Math.floor(0.067 * timer);
    this.car.setPosition(this.start.car[0] + dx, this.start.car[1] + dy);
    this.door.setPosition(this.start.door[0] + dx, this.start.door[1] + dy);
    // SpriteCB_Player: bota entre y2 = 17 y 16 cada 10 fotogramas.
    if (this.bounceTimer++ > 9) {
      this.bounceTimer = 0;
      this.bounceState = this.bounceState === 0 ? 1 : 0;
    }
    this.player?.setPosition(this.start.player[0] + dx, this.start.player[1] + dy + (this.bounceState === 0 ? 1 : 0));
    this.stepHiker();
    this.stepAsh(timer);
  }

  /** La ceniza se mueve con el tiempo real (como el resto del tiempo atmosférico del motor). */
  update(delta: number): void {
    this.ash.update(delta);
  }

  /** Quita la cabina, el cable y a los que van dentro. */
  destroy(): void {
    for (const o of [this.car, this.door, ...this.cables]) o.destroy();
    this.player?.destroy();
    this.hiker?.sprite.destroy();
    this.ash.destroy();
  }

  /** SpriteCB_HikerGoingUp / GoingDown. */
  private stepHiker(): void {
    const h = this.hiker;
    if (!h) return;
    if (++h.timer < h.delay) return;
    const dir = this.down ? -1 : 1;
    if (!h.sameDir) {
      h.x += dir;
      if (h.timer % 4 === 0) h.y += dir;
    } else if (h.timer % 2 !== 0) {
      // Va más despacio si va en el sentido de la cabina.
      h.x += dir;
      if (((h.x % 4) + 4) % 4 === 0) h.y += dir;
    }
    // Andando (ANIM_STD_GO_*): paso, quieto, otro paso, quieto, 8 fotogramas cada uno.
    const steps = [1, 0, 2, 0] as const;
    h.sprite.setFrame(characterFrame(h.west ? 'left' : 'right', steps[Math.floor(h.timer / 8) % 4] ?? 0));
    h.sprite.setPosition(h.x, h.y);
    if ((!this.down && h.y > 160) || (this.down && h.y < 80)) {
      h.sprite.destroy();
      this.hiker = null;
    }
  }

  /** Task_CableCar estados 0 y 1: cambia el tiempo en weatherDelay (350 subiendo, 265 bajando). */
  private stepAsh(timer: number): void {
    if (!this.down) {
      if (timer === 350) this.ash.set('volcanic_ash');
      return;
    }
    if (this.ashGone || timer < 265 + 8) return;
    // Mientras pasa a soleado, los sprites de ceniza parpadean (invisible ^= 1) hasta que se van.
    if (timer < 265 + 8 + 64) this.ash.setVisible(timer % 2 === 0);
    else {
      this.ash.set('none');
      this.ash.setVisible(true);
      this.ashGone = true;
    }
  }
}
