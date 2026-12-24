import Phaser from 'phaser';

/** Casillas de un fondo de 32×32 (u16 por casilla: tile, volteos y paleta, como en la VRAM del GBA). */
const SIZE = 32;
const TILE = 8;
const PIXELS = SIZE * TILE;

/** De dónde sacar las casillas: atlas con una fila de bloques por paleta (tile t, paleta p). */
export interface GbaTileAtlas {
  readonly texture: string;
  readonly tilesPerRow: number;
  readonly rowsPerPalette: number;
}

/**
 * Un fondo de texto del GBA (BG de 256×256 que se repite) para escenas que lo manipulan como el original:
 * CopyToBgTilemapBufferRect / FillBgTilemapBufferRect y el desplazamiento HOFS/VOFS. Se dibuja en un lienzo y se
 * muestra con cuatro imágenes (2×2) para que se repita al desplazarse.
 */
export class GbaBgLayer {
  private readonly map = new Uint16Array(SIZE * SIZE);
  private readonly dirty = new Set<number>();
  private readonly canvas: Phaser.Textures.CanvasTexture;
  private readonly images: Phaser.GameObjects.Image[];
  private readonly source: CanvasImageSource;
  hofs = 0;
  vofs = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly key: string, private readonly atlas: GbaTileAtlas, depth: number) {
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const canvas = scene.textures.createCanvas(key, PIXELS, PIXELS);
    if (!canvas) throw new Error(`No se pudo crear el lienzo ${key}`);
    this.canvas = canvas;
    this.source = scene.textures.get(atlas.texture).getSourceImage() as CanvasImageSource;
    this.images = [0, 1, 2, 3].map(() => scene.add.image(0, 0, key).setOrigin(0).setScrollFactor(0).setDepth(depth));
  }

  /** CopyToBgTilemapBufferRect: un rectángulo de `src` (ancho × alto seguidos) en (x, y), repitiéndose en 32×32. */
  copyRect(src: readonly number[], srcOffset: number, x: number, y: number, width: number, height: number): void {
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) this.set(x + i, y + j, src[srcOffset + j * width + i] ?? 0);
  }

  /** FillBgTilemapBufferRect: la misma casilla en todo el rectángulo. */
  fill(entry: number, x: number, y: number, width: number, height: number): void {
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) this.set(x + i, y + j, entry);
  }

  /** Cambia una casilla del fondo; el fondo se repite por los bordes. */
  set(x: number, y: number, entry: number): void {
    const i = (((y % SIZE) + SIZE) % SIZE) * SIZE + (((x % SIZE) + SIZE) % SIZE);
    if (this.map[i] === entry) return;
    this.map[i] = entry;
    this.dirty.add(i);
  }

  /** Redibuja las casillas cambiadas y coloca las imágenes según el desplazamiento (HOFS/VOFS, 8 bits). */
  render(): void {
    if (this.dirty.size > 0) {
      const ctx = this.canvas.getContext();
      for (const i of this.dirty) {
        const x = (i % SIZE) * TILE;
        const y = Math.floor(i / SIZE) * TILE;
        ctx.clearRect(x, y, TILE, TILE);
        const entry = this.map[i] ?? 0;
        const tile = entry & 0x3ff;
        const palette = entry >> 12;
        // La casilla 0 de estos fondos está vacía (el original la usa para borrar).
        if (tile === 0) continue;
        const sx = (tile % this.atlas.tilesPerRow) * TILE;
        const sy = (palette * this.atlas.rowsPerPalette + Math.floor(tile / this.atlas.tilesPerRow)) * TILE;
        const hflip = (entry & 0x400) !== 0;
        const vflip = (entry & 0x800) !== 0;
        ctx.save();
        ctx.translate(x + (hflip ? TILE : 0), y + (vflip ? TILE : 0));
        ctx.scale(hflip ? -1 : 1, vflip ? -1 : 1);
        ctx.drawImage(this.source, sx, sy, TILE, TILE, 0, 0, TILE, TILE);
        ctx.restore();
      }
      this.dirty.clear();
      this.canvas.refresh();
    }
    const ox = -(((this.hofs % PIXELS) + PIXELS) % PIXELS);
    const oy = -(((this.vofs % PIXELS) + PIXELS) % PIXELS);
    this.images.forEach((img, n) => img.setPosition(ox + (n % 2) * PIXELS, oy + Math.floor(n / 2) * PIXELS));
  }

  /** Quita la capa. */
  destroy(): void {
    for (const img of this.images) img.destroy();
    if (this.scene.textures.exists(this.key)) this.scene.textures.remove(this.key);
  }
}
