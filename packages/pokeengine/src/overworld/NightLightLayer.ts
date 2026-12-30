/** Las luces del mapa que se encienden de noche (SpawnLightSprite y UpdateLightSprite de event_object_movement.c). */
import Phaser from 'phaser';
import type { NightLight } from '@pokejs/core';
import { DEPTH, TILE_SIZE } from '../constants';

/** Weather_SetBlendCoeffs(7, 12): cuánto se suma de la luz y cuánto queda de lo de debajo, sobre 16. */
const LIGHT = 7 / 16;
const KEPT = 12 / 16;
/** Dónde va el centro de cada luz, desde la esquina de su casilla: la farola, sobre ella; los carteles, en la esquina. */
const CENTERS: Readonly<Record<NightLight['look'], readonly [number, number]>> = { ball: [8, 6], center_sign: [0, 0], mart_sign: [0, 0] };

/** Lo que la capa necesita de la escena. */
export interface NightLightHost {
  readonly scene: Phaser.Scene;
  /** Carga lo que se ponga en la cola y espera. */
  load(queue: () => void): Promise<unknown>;
}

/** Las luces encendidas de un mapa. */
export class NightLightLayer {
  private lit: { readonly look: NightLight['look']; readonly shade: Phaser.GameObjects.Image; readonly glow: Phaser.GameObjects.Image }[] = [];
  /** Cuántas veces se han cambiado: si cambian otra vez mientras cargan los dibujos, vale lo último. */
  private turn = 0;

  constructor(private readonly host: NightLightHost) {}

  /** Enciende estas y apaga las demás. */
  async show(lights: readonly NightLight[]): Promise<void> {
    this.clear();
    const { turn } = this;
    const { scene } = this.host;
    if (lights.length === 0) return;
    // Los dibujos que falten.
    await this.host.load(() => {
      for (const look of new Set(lights.map((l) => l.look))) if (!scene.textures.exists(`night_light:${look}`)) scene.load.image(`night_light:${look}`, `field_effects/light_${look}.png`);
    }).catch(() => undefined);
    if (turn !== this.turn) return;
    for (const { at, look } of lights) {
      if (!scene.textures.exists(`night_light:${look}`)) continue;
      const [dx, dy] = CENTERS[look];
      // Por encima del tinte de la noche, que a ellas no las oscurece (BLEND_IMMUNE_FLAG).
      const image = (): Phaser.GameObjects.Image => scene.add.image(at.x * TILE_SIZE + dx, at.y * TILE_SIZE + dy, `night_light:${look}`).setDepth(DEPTH.overhead + 9);
      // La mezcla de la GBA en dos pasos: primero se apaga un poco lo de debajo y luego se le suma la luz.
      this.lit.push({ look, shade: image().setTintFill(0x000000).setAlpha(1 - KEPT), glow: image().setBlendMode(Phaser.BlendModes.ADD).setAlpha(LIGHT) });
    }
  }

  /** Con el jugador parado, las farolas parpadean en la GBA un fotograma sí y otro no; aquí, a media luz, que es lo que se ve. */
  update(walking: boolean): void {
    for (const { look, shade, glow } of this.lit) {
      const strength = look === 'ball' && !walking ? 0.5 : 1;
      shade.setAlpha((1 - KEPT) * strength);
      glow.setAlpha(LIGHT * strength);
    }
  }

  /** Apaga todas. */
  clear(): void {
    this.turn++;
    for (const { shade, glow } of this.lit) for (const image of [shade, glow]) image.destroy();
    this.lit = [];
  }
}
