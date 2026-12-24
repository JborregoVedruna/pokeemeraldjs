import type Phaser from 'phaser';
import { GbaBgLayer, type GbaTileAtlas } from './GbaBgLayer';

/** Lo que exporta el pipeline en cable_car/tilemaps.json. */
export interface CableCarTilemaps {
  readonly tilesPerRow: number;
  readonly rowsPerPalette: number;
  readonly backdrop: number;
  readonly ground: readonly number[];
  readonly trees: readonly number[];
  readonly mountains: readonly number[];
  readonly pylonTop: readonly number[];
  readonly pylonPole: readonly number[];
}

/** El número que cabe en 8 bits, sin signo. */
const u8 = (n: number): number => ((n % 256) + 256) % 256;

/**
 * Los fondos del teleférico como en cable_car.c: BG2 montañas (fijas), BG1 árboles (se desplazan en diagonal cada
 * 8 fotogramas), BG0 el suelo (se va redibujando a trozos de 2 columnas, DrawNextGroundSegmentGoing*) y BG3 la
 * torre del cable (aparece y se borra según el desplazamiento). Las capas se ordenan por la prioridad del original:
 * montañas (3), árboles (2), [sprites de la cabina, prioridad 2], suelo (1), torre (0).
 */
export class CableCarBackground {
  private readonly bg0: GbaBgLayer;
  private readonly bg1: GbaBgLayer;
  private readonly bg2: GbaBgLayer;
  private readonly bg3: GbaBgLayer;
  private readonly backdrop: Phaser.GameObjects.Rectangle;
  // Estado del suelo (struct CableCar).
  private groundTileIdx = 0;
  private groundSegmentXStart = 0;
  private groundSegmentYStart = 0;
  private groundTilemapOffset = 0;
  private groundXOffset = 0;
  private groundYOffset = 0;
  private groundXBase = 0;
  private groundYBase = 0;
  private readonly groundTileBuffer: number[][] = Array.from({ length: 9 }, () => new Array<number>(12).fill(0));

  constructor(scene: Phaser.Scene, private readonly data: CableCarTilemaps, atlas: GbaTileAtlas, private readonly down: boolean, depth: number) {
    this.backdrop = scene.add.rectangle(0, 0, 240, 160, data.backdrop).setOrigin(0).setScrollFactor(0).setDepth(depth);
    this.bg2 = new GbaBgLayer(scene, 'cable_car:bg2', atlas, depth + 1);
    this.bg1 = new GbaBgLayer(scene, 'cable_car:bg1', atlas, depth + 2);
    // depth + 3: la cabina.
    this.bg0 = new GbaBgLayer(scene, 'cable_car:bg0', atlas, depth + 4);
    this.bg3 = new GbaBgLayer(scene, 'cable_car:bg3', atlas, depth + 5);

    // CB2_LoadCableCar, estados 6 y 7.
    this.bg1.copyRect(data.trees, 0, 0, 17, 32, 15);
    this.bg2.copyRect(data.mountains, 0, 0, 0, 30, 20);
    this.bg3.copyRect(data.pylonTop, 0, 0, 0, 5, 2);
    this.bg3.copyRect(data.pylonPole, 0, 0, 2, 2, 20);
    const g = data.ground;
    // CreateCableCarSprites (estado 4) bajando: un trozo de suelo más abajo a la derecha.
    if (down) this.bg0.copyRect(g, 0x24, 24, 26, 12, 3);
    this.initGround();
    this.bg0.copyRect(g, 0x48, 0, 14, 12, 3);
    this.bg0.copyRect(g, 0x6c, 12, 17, 12, 3);
    this.bg0.copyRect(g, 0x90, 24, 20, 12, 3);
    this.bg0.copyRect(g, 0x0, 0, 17, 12, 3);
    this.bg0.copyRect(g, 0x24, 0, 20, 12, 3);
    this.bg0.copyRect(g, 0x0, 12, 20, 12, 3);
    this.bg0.copyRect(g, 0x24, 12, 23, 12, 3);
    this.bg0.copyRect(g, 0x0, 24, 23, 12, 3);

    // SetBgRegs(TRUE).
    if (!down) {
      this.bg3.hofs = 176;
      this.bg3.vofs = 16;
      this.bg1.hofs = 0;
      this.bg1.vofs = 80;
    } else {
      this.bg3.hofs = 96;
      this.bg3.vofs = 232;
      this.bg1.hofs = 0;
      this.bg1.vofs = 4;
    }
    this.bg0.hofs = this.groundXBase - this.groundXOffset;
    this.bg0.vofs = this.groundYBase - this.groundYOffset;
    this.render();
  }

  /** Un fotograma (Task_AnimateBgGoingUp / GoingDown) con el contador del viaje ya incrementado. */
  step(timer: number): void {
    const t3 = this.bg3;
    if (!this.down) {
      t3.hofs = u8(t3.hofs - 1);
      if (timer % 2 === 0) t3.vofs = u8(t3.vofs - 1);
      if (timer % 8 === 0) {
        this.bg1.hofs = u8(this.bg1.hofs - 1);
        this.bg1.vofs = u8(this.bg1.vofs - 1);
      }
      switch (t3.hofs) {
        case 175: t3.fill(0, 0, 22, 2, 10); break;
        case 40: t3.fill(0, 3, 0, 2, 2); break;
        case 32: t3.fill(0, 2, 0, 1, 2); break;
        case 16:
          t3.copyRect(this.data.pylonTop, 0, 0, 0, 5, 2);
          t3.copyRect(this.data.pylonPole, 0, 0, 2, 2, 30);
          t3.vofs = 64;
          break;
      }
      this.animateGround(-1);
    } else {
      t3.hofs = u8(t3.hofs + 1);
      if (timer % 2 === 0) t3.vofs = u8(t3.vofs + 1);
      if (timer % 8 === 0) {
        this.bg1.hofs = u8(this.bg1.hofs + 1);
        this.bg1.vofs = u8(this.bg1.vofs + 1);
      }
      const top = this.data.pylonTop;
      switch (t3.hofs) {
        case 176: t3.copyRect(this.data.pylonPole, 0, 0, 2, 2, 30); break;
        case 16:
          t3.fill(0, 2, 0, 3, 2);
          t3.fill(0, 0, 22, 2, 10);
          t3.vofs = 192;
          break;
        case 32:
          t3.fill(top[2] ?? 0, 2, 0, 1, 1);
          t3.fill(top[3] ?? 0, 3, 0, 1, 1);
          t3.fill(top[7] ?? 0, 2, 1, 1, 1);
          t3.fill(top[8] ?? 0, 3, 1, 1, 1);
          break;
        case 40:
          t3.fill(top[4] ?? 0, 4, 0, 1, 1);
          t3.fill(top[9] ?? 0, 4, 1, 1, 1);
          break;
      }
      this.animateGround(1);
    }
    this.render();
  }

  /** Quita el fondo. */
  destroy(): void {
    this.backdrop.destroy();
    for (const l of [this.bg0, this.bg1, this.bg2, this.bg3]) l.destroy();
  }

  /** Dibuja las cuatro capas. */
  private render(): void {
    for (const l of [this.bg0, this.bg1, this.bg2, this.bg3]) l.render();
  }

  /** InitGroundTilemapData. */
  private initGround(): void {
    this.groundTilemapOffset = 2;
    this.groundSegmentYStart = 20;
    if (!this.down) {
      this.groundSegmentXStart = 0;
      this.groundTileIdx = 12;
    } else {
      this.groundSegmentXStart = 28;
      this.groundTileIdx = 4;
    }
    this.bufferNextGroundSegment();
    this.drawNextGroundSegment();
  }

  /** BufferNextGroundSegment: tres filas del trozo siguiente y las seis de los dos primeros. */
  private bufferNextGroundSegment(): void {
    const g = this.data.ground;
    let offset = 0x24 * (this.groundTilemapOffset + 2);
    let k = 0;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 12; j++) {
        (this.groundTileBuffer[i] as number[])[j] = g[offset++] ?? 0;
        (this.groundTileBuffer[i + 3] as number[])[j] = g[k] ?? 0;
        (this.groundTileBuffer[i + 6] as number[])[j] = g[0x24 + k] ?? 0;
        k++;
      }
    }
    this.groundTilemapOffset = (this.groundTilemapOffset + 1) % 3;
  }

  /** AnimateGroundGoingUp (-1) / GoingDown (+1). */
  private animateGround(sign: number): void {
    this.bg0.hofs = u8(this.groundXBase + sign * this.groundXOffset);
    this.bg0.vofs = u8(this.groundYBase + sign * this.groundYOffset);
    this.groundXOffset++;
    if (this.groundXOffset % 4 === 0) this.groundYOffset++;
    if (this.groundXOffset > 16) this.drawNextGroundSegment();
  }

  /** DrawNextGroundSegmentGoingUp / GoingDown: dibuja dos columnas nuevas y borra las que salen. */
  private drawNextGroundSegment(): void {
    this.groundXOffset = 0;
    this.groundYOffset = 0;
    this.groundXBase = this.bg0.hofs;
    this.groundYBase = this.bg0.vofs;
    const buf = this.groundTileBuffer;
    if (!this.down) {
      this.groundSegmentXStart = (this.groundSegmentXStart + 30) % 32;
      this.groundTileIdx = u8(this.groundTileIdx - 2);
      const y0 = (this.groundSegmentYStart + 23) % 32;
      for (let i = 0; i < buf.length; i++) {
        const y = (y0 + i) % 32;
        this.bg0.set(this.groundSegmentXStart, y, buf[i]?.[this.groundTileIdx] ?? 0);
        this.bg0.set((this.groundSegmentXStart + 1) % 32, y, buf[i]?.[this.groundTileIdx + 1] ?? 0);
      }
      this.bg0.fill(0, (this.groundSegmentXStart + 30) % 32, 0, 2, 32);
      if (this.groundTileIdx === 0) {
        this.groundSegmentYStart = (this.groundSegmentYStart + 29) % 32;
        this.groundTileIdx = 12;
        this.bufferNextGroundSegment();
        this.bg0.fill(0, 0, (this.groundSegmentYStart + 1) % 32, 32, 9);
      }
    } else {
      this.groundSegmentXStart = (this.groundSegmentXStart + 2) % 32;
      this.groundTileIdx = u8(this.groundTileIdx + 2);
      const y0 = this.groundSegmentYStart;
      for (let i = 0; i < buf.length; i++) {
        const y = (y0 + i) % 32;
        this.bg0.set(this.groundSegmentXStart, y, buf[i]?.[this.groundTileIdx] ?? 0);
        this.bg0.set((this.groundSegmentXStart + 1) % 32, y, buf[i]?.[this.groundTileIdx + 1] ?? 0);
      }
      this.bg0.fill(0, this.groundSegmentXStart, (this.groundSegmentYStart + 23) % 32, 2, 9);
      if (this.groundTileIdx === 10) {
        this.groundSegmentYStart = (this.groundSegmentYStart + 3) % 32;
        this.groundTileIdx = u8(-2);
        this.bufferNextGroundSegment();
      }
    }
  }
}
