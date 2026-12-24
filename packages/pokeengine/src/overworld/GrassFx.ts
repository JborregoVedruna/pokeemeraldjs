import Phaser from 'phaser';
import { isTallGrass, type TileBehavior, type TilePositionData } from '@pokejs/core';
import { DEPTH, TILE_SIZE } from '../constants';

/** Efecto animado de field_effects/index.json: con `frames`, qué fotogramas y en qué orden. */
export interface FieldEffectSheet {
  readonly sheet: string;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly durations: readonly number[];
  readonly frames?: readonly number[];
}

type Actor = Phaser.GameObjects.Sprite | Phaser.GameObjects.Image;
type GrassKind = 'tall_grass' | 'long_grass';

interface Blade {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly actor: Actor;
  readonly tile: TilePositionData;
  readonly info: FieldEffectSheet;
  frame: number;
  elapsed: number;
}

const FRAME_MS = 1000 / 60;
const KINDS: readonly GrassKind[] = ['tall_grass', 'long_grass'];
/** La clase de hierba de esa casilla, o `null`. */
const grassOf = (behavior: TileBehavior): GrassKind | null => (isTallGrass(behavior) ? 'tall_grass' : behavior === 'long_grass' ? 'long_grass' : null);

/**
 * La hierba que se mueve al pisarla y tapa los pies de quien está en ella (FldEff_TallGrass, FldEff_LongGrass y sus
 * Update* de field_effect_helpers.c): sigue ahí, quieta, hasta que se va. Al entrar, sus primeros fotogramas van por
 * detrás; luego, por delante.
 */
export class GrassFx {
  private readonly blades: Blade[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly sheets: () => Readonly<Record<string, FieldEffectSheet>> | undefined,
    private readonly behaviorAt: (tile: TilePositionData) => TileBehavior,
  ) {}

  /** Pone en la cola de carga las hojas que falten (hay que tener ya el índice). */
  queue(): void {
    const sheets = this.sheets();
    for (const kind of KINDS) {
      const info = sheets?.[kind];
      if (info && !this.scene.textures.exists(this.key(kind))) this.scene.load.spritesheet(this.key(kind), info.sheet, { frameWidth: info.frameWidth, frameHeight: info.frameHeight });
    }
  }

  /** La clave de los dibujos de esa hierba. */
  private key(kind: GrassKind): string {
    return `field_effect:${kind}`;
  }

  /** Alguien entra en una casilla (`moving`) o ya estaba en ella al cargar el mapa: si es hierba, la mueve. */
  enter(actor: Actor, tile: TilePositionData, moving: boolean): void {
    const kind = grassOf(this.behaviorAt(tile));
    const info = kind ? this.sheets()?.[kind] : undefined;
    if (!info || !kind || !this.scene.textures.exists(this.key(kind))) return;
    const last = info.durations.length - 1;
    const sprite = this.scene.add.sprite(tile.x * TILE_SIZE + TILE_SIZE / 2, tile.y * TILE_SIZE + TILE_SIZE / 2, this.key(kind), 0);
    const blade: Blade = { sprite, actor, tile, info, frame: moving ? 0 : last, elapsed: moving ? 0 : Infinity };
    this.blades.push(blade);
    this.draw(blade);
  }

  /** ¿Ya hay hierba puesta para él en esa casilla (FindTallGrassFieldEffectSpriteId)? */
  has(actor: Actor, tile: TilePositionData): boolean {
    return this.blades.some((b) => b.actor === actor && b.tile.x === tile.x && b.tile.y === tile.y);
  }

  /** Dibuja una mata en su fotograma y por delante o por detrás de quien la pisa. */
  private draw(blade: Blade): void {
    const front = blade.tile.y * TILE_SIZE + TILE_SIZE;
    blade.sprite.setFrame(blade.info.frames?.[blade.frame] ?? blade.frame);
    blade.sprite.setDepth(DEPTH.actors + front + (blade.frame === 0 ? -4 : 0.5));
  }

  /** Un fotograma de juego: avanza las animaciones y quita la hierba de la que ya se han ido. */
  update(delta: number): void {
    for (let i = this.blades.length - 1; i >= 0; i--) {
      const blade = this.blades[i]!;
      const last = blade.info.durations.length - 1;
      blade.elapsed += delta;
      while (blade.frame < last && blade.elapsed >= (blade.info.durations[blade.frame] ?? 1) * FRAME_MS) {
        blade.elapsed -= (blade.info.durations[blade.frame] ?? 1) * FRAME_MS;
        blade.frame++;
        this.draw(blade);
      }
      const ended = blade.frame === last && blade.elapsed >= (blade.info.durations[last] ?? 1) * FRAME_MS;
      const { actor, tile } = blade;
      const away = Math.abs(actor.x - (tile.x * TILE_SIZE + TILE_SIZE / 2)) >= TILE_SIZE || Math.abs(actor.y - (tile.y * TILE_SIZE + TILE_SIZE)) >= TILE_SIZE;
      if (!actor.active || !grassOf(this.behaviorAt(tile)) || (away && ended)) {
        blade.sprite.destroy();
        this.blades.splice(i, 1);
      }
    }
  }

  /** Quita todas las matas. */
  clear(): void {
    for (const blade of this.blades.splice(0)) blade.sprite.destroy();
  }
}
