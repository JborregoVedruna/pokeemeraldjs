/** Dónde están los registros y la memoria de vídeo del GBA dentro de la memoria del motor de animaciones. */
export interface PpuMemory { readonly io: number; readonly palette: number; readonly oam: number; readonly vram: number }

/** Una copia por DMA en cada línea (los efectos de ondas del original: cambian un registro línea a línea). */
export interface LineDma { src: number; readonly dest: number; readonly count: number; readonly wide: boolean }

export const SCREEN_W = 240;
export const SCREEN_H = 160;

const REG = { DISPCNT: 0, BG0CNT: 8, BG0HOFS: 0x10, WIN0H: 0x40, WIN1H: 0x42, WIN0V: 0x44, WIN1V: 0x46, WININ: 0x48, WINOUT: 0x4a, MOSAIC: 0x4c, BLDCNT: 0x50, BLDALPHA: 0x52, BLDY: 0x54 } as const;
const OBJ_SIZES: readonly (readonly (readonly [number, number])[])[] = [
  [[8, 8], [16, 16], [32, 32], [64, 64]],
  [[16, 8], [32, 8], [32, 16], [64, 32]],
  [[8, 16], [8, 32], [16, 32], [32, 64]],
];
const BACKDROP = 5;
const OBJ = 4;

/**
 * El chip de vídeo del GBA por software: dibuja una pantalla de 240×160 a partir de los registros, la VRAM, la OAM y las
 * paletas, línea a línea (fondos de texto, sprites con transformaciones, prioridades, ventanas, mosaico y mezclas).
 */
export class GbaPpu {
  private readonly u8: Uint8Array;
  private readonly u16: Uint16Array;
  private readonly s16: Int16Array;
  private readonly u32: Uint32Array;
  /** Color (índice de paleta, −1 transparente) de cada capa en la línea. */
  private readonly bg = [0, 1, 2, 3].map(() => new Int16Array(SCREEN_W));
  private readonly obj = new Int16Array(SCREEN_W);
  private readonly objPrio = new Uint8Array(SCREEN_W);
  private readonly objBlend = new Uint8Array(SCREEN_W);
  private readonly objWin = new Uint8Array(SCREEN_W);
  /** Color de 15 bits → RGBA. */
  private static readonly rgba = GbaPpu.colors();

  constructor(memory: ArrayBuffer, private readonly at: PpuMemory) {
    this.u8 = new Uint8Array(memory);
    this.u16 = new Uint16Array(memory);
    this.s16 = new Int16Array(memory);
    this.u32 = new Uint32Array(memory);
  }

  /** Los 32768 colores de la consola, ya como los de la pantalla. */
  private static colors(): Uint32Array {
    const out = new Uint32Array(32768);
    for (let c = 0; c < 32768; c++) out[c] = (0xff000000 | (((c >> 10) & 31) << 19) | (((c >> 5) & 31) << 11) | ((c & 31) << 3)) >>> 0;
    return out;
  }

  /** El valor de un registro de vídeo. */
  private reg(off: number): number { return this.u16[(this.at.io + off) >> 1] ?? 0; }

  /** Dibuja la pantalla en `out` (RGBA de 32 bits por píxel). */
  render(out: Uint32Array, dma: LineDma | null): void {
    let src = dma?.src ?? 0;
    for (let y = 0; y < SCREEN_H; y++) {
      this.line(y, out);
      if (!dma) continue;
      // La copia ocurre al acabar cada línea: vale para la siguiente.
      if (dma.wide) for (let i = 0; i < dma.count; i++, src += 4) this.u32[(dma.dest >> 2) + i] = this.u32[src >> 2] ?? 0;
      else for (let i = 0; i < dma.count; i++, src += 2) this.u16[(dma.dest >> 1) + i] = this.u16[src >> 1] ?? 0;
    }
  }

  /** Dibuja una línea: fondos, sprites, ventanas y mezclas. */
  private line(y: number, out: Uint32Array): void {
    const base = y * SCREEN_W;
    const dispcnt = this.reg(REG.DISPCNT);
    const pal = this.at.palette >> 1;
    const colors = GbaPpu.rgba;
    if (dispcnt & 0x80) {
      out.fill(0xffffffff, base, base + SCREEN_W);
      return;
    }
    const mosaic = this.reg(REG.MOSAIC);
    const order: { readonly bg: number; readonly prio: number }[] = [];
    for (let i = 0; i < 4; i++) {
      if (!(dispcnt & (0x100 << i))) continue;
      const cnt = this.reg(REG.BG0CNT + i * 2);
      // Modo 1: el fondo 2, con giro y tamaño (y el 3 no existe); modo 2: los dos.
      const affine = (dispcnt & 7) === 1 ? i === 2 : (dispcnt & 7) === 2;
      if (affine) this.affineBackground(i, cnt, y);
      else this.background(i, cnt, y, mosaic);
      order.push({ bg: i, prio: cnt & 3 });
    }
    order.sort((a, b) => a.prio - b.prio || a.bg - b.bg);
    const objOn = (dispcnt & 0x1000) !== 0;
    this.obj.fill(-1);
    this.objWin.fill(0);
    if (objOn) this.sprites(y, mosaic);

    // Ventanas: qué capas se ven en cada parte de la línea.
    const win0 = (dispcnt & 0x2000) !== 0 && this.inWindow(REG.WIN0V, y);
    const win1 = (dispcnt & 0x4000) !== 0 && this.inWindow(REG.WIN1V, y);
    const windows = (dispcnt & 0xe000) !== 0;
    const winObj = (dispcnt & 0x8000) !== 0;
    const winin = this.reg(REG.WININ);
    const winout = this.reg(REG.WINOUT);
    const [l0, r0] = this.span(REG.WIN0H);
    const [l1, r1] = this.span(REG.WIN1H);

    const bldcnt = this.reg(REG.BLDCNT);
    const mode = (bldcnt >> 6) & 3;
    const alpha = this.reg(REG.BLDALPHA);
    const eva = Math.min(16, alpha & 31);
    const evb = Math.min(16, (alpha >> 8) & 31);
    const evy = Math.min(16, this.reg(REG.BLDY) & 31);
    const layers = this.bg;
    const n = order.length;

    for (let x = 0; x < SCREEN_W; x++) {
      let mask = 0x3f;
      if (windows) {
        if (win0 && (l0 <= r0 ? x >= l0 && x < r0 : x >= l0 || x < r0)) mask = winin;
        else if (win1 && (l1 <= r1 ? x >= l1 && x < r1 : x >= l1 || x < r1)) mask = winin >> 8;
        else if (winObj && this.objWin[x]) mask = winout >> 8;
        else mask = winout;
      }
      let top = BACKDROP;
      let topColor = 0;
      let second = BACKDROP;
      let secondColor = 0;
      let found = 0;
      const o = mask & 0x10 ? (this.obj[x] as number) : -1;
      const op = this.objPrio[x] as number;
      let objDone = o < 0;
      for (let k = 0; k <= n && found < 2; k++) {
        const layer = k < n ? (order[k] as { bg: number; prio: number }) : null;
        if (!objDone && (!layer || op <= layer.prio)) {
          objDone = true;
          if (found === 0) {
            top = OBJ;
            topColor = o;
          } else {
            second = OBJ;
            secondColor = o;
          }
          if (++found === 2) break;
        }
        if (!layer || !(mask & (1 << layer.bg))) continue;
        const c = (layers[layer.bg] as Int16Array)[x] as number;
        if (c < 0) continue;
        if (found === 0) {
          top = layer.bg;
          topColor = c;
        } else {
          second = layer.bg;
          secondColor = c;
        }
        found++;
      }
      const a = this.u16[pal + topColor] ?? 0;
      let color = a & 0x7fff;
      const semi = top === OBJ && this.objBlend[x] === 1;
      const blendable = (bldcnt >> (8 + second)) & 1;
      if (semi && blendable) color = GbaPpu.mix(a, this.u16[pal + secondColor] ?? 0, eva, evb);
      else if (mask & 0x20 && (bldcnt >> top) & 1) {
        if (mode === 1) {
          if (blendable) color = GbaPpu.mix(a, this.u16[pal + secondColor] ?? 0, eva, evb);
        } else if (mode === 2) color = GbaPpu.lighten(a, evy);
        else if (mode === 3) color = GbaPpu.darken(a, evy);
      }
      out[base + x] = colors[color] as number;
    }
  }

  /** Mezcla dos colores con esos pesos, de 0 a 16. */
  private static mix(a: number, b: number, eva: number, evb: number): number {
    const r = Math.min(31, ((a & 31) * eva + (b & 31) * evb) >> 4);
    const g = Math.min(31, (((a >> 5) & 31) * eva + ((b >> 5) & 31) * evb) >> 4);
    const l = Math.min(31, (((a >> 10) & 31) * eva + ((b >> 10) & 31) * evb) >> 4);
    return r | (g << 5) | (l << 10);
  }
  /** Aclara un color hacia el blanco, de 0 a 16. */
  private static lighten(a: number, y: number): number {
    const r = a & 31;
    const g = (a >> 5) & 31;
    const b = (a >> 10) & 31;
    return (r + (((31 - r) * y) >> 4)) | ((g + (((31 - g) * y) >> 4)) << 5) | ((b + (((31 - b) * y) >> 4)) << 10);
  }
  /** Oscurece un color hacia el negro, de 0 a 16. */
  private static darken(a: number, y: number): number {
    const r = a & 31;
    const g = (a >> 5) & 31;
    const b = (a >> 10) & 31;
    return (r - ((r * y) >> 4)) | ((g - ((g * y) >> 4)) << 5) | ((b - ((b * y) >> 4)) << 10);
  }

  /** ¿Pasa la ventana por esa línea? */
  private inWindow(reg: number, y: number): boolean {
    const v = this.reg(reg);
    const top = v >> 8;
    const bottom = v & 0xff;
    return top <= bottom ? y >= top && y < bottom : y >= top || y < bottom;
  }
  /** El principio y el final de una ventana. */
  private span(reg: number): [number, number] {
    const v = this.reg(reg);
    return [v >> 8, v & 0xff];
  }

  /** Una línea de un fondo de texto. */
  private background(i: number, cnt: number, line: number, mosaic: number): void {
    const out = this.bg[i] as Int16Array;
    const mos = (cnt & 0x40) !== 0;
    const mh = mos ? (mosaic & 15) + 1 : 1;
    const mv = mos ? ((mosaic >> 4) & 15) + 1 : 1;
    const y = line - (line % mv);
    const hofs = this.reg(REG.BG0HOFS + i * 4) & 511;
    const vofs = this.reg(REG.BG0HOFS + i * 4 + 2) & 511;
    const chars = this.at.vram + ((cnt >> 2) & 3) * 0x4000;
    const screen = this.at.vram + ((cnt >> 8) & 31) * 0x800;
    const full = (cnt & 0x80) !== 0;
    const size = cnt >> 14;
    const wide = (size & 1) !== 0;
    const tall = (size & 2) !== 0;
    const sy = (y + vofs) & (tall ? 511 : 255);
    const row = (sy >> 3) & 31;
    const block = sy >= 256 ? (wide ? 2 : 1) : 0;
    // Baldosa a baldosa: la entrada del mapa y su dibujo solo se leen una vez cada ocho píxeles.
    const mask = wide ? 511 : 255;
    for (let x = 0; x < SCREEN_W; ) {
      const sx = (x + hofs) & mask;
      const entry = this.u16[(screen + (block + (sx >= 256 ? 1 : 0)) * 0x800 + (row * 32 + ((sx >> 3) & 31)) * 2) >> 1] as number;
      const py = entry & 0x800 ? 7 - (sy & 7) : sy & 7;
      const flip = entry & 0x400 ? 7 : 0;
      const start = sx & 7;
      const end = Math.min(8, start + SCREEN_W - x);
      const tile = chars + (entry & 0x3ff) * (full ? 64 : 32) + py * (full ? 8 : 4);
      const palette = full ? 0 : (entry >> 12) * 16;
      for (let i = start; i < end; i++, x++) {
        const px = i ^ flip;
        const c = full ? (this.u8[tile + px] as number) : ((this.u8[tile + (px >> 1)] as number) >> ((px & 1) << 2)) & 15;
        out[x] = c === 0 ? -1 : c + palette;
      }
    }
    if (mh > 1) for (let x = 0; x < SCREEN_W; x++) out[x] = out[x - (x % mh)] as number;
  }

  /** Una línea de un fondo con giro y tamaño: un byte por baldosa y 256 colores. */
  private affineBackground(i: number, cnt: number, line: number): void {
    const out = this.bg[i] as Int16Array;
    const at = (this.at.io + 0x20 + (i - 2) * 16) >> 1;
    const [pa, pb, pc, pd] = [0, 1, 2, 3].map((k) => this.s16[at + k] ?? 0) as [number, number, number, number];
    const wide = (lo: number): number => (((this.u16[at + lo] ?? 0) | ((this.u16[at + lo + 1] ?? 0) << 16)) << 4) >> 4;
    let x = wide(4) + pb * line;
    let y = wide(6) + pd * line;
    const size = 128 << (cnt >> 14);
    const wrap = (cnt & 0x2000) !== 0;
    const chars = this.at.vram + ((cnt >> 2) & 3) * 0x4000;
    const screen = this.at.vram + ((cnt >> 8) & 31) * 0x800;
    for (let i2 = 0; i2 < SCREEN_W; i2++, x += pa, y += pc) {
      let tx = x >> 8;
      let ty = y >> 8;
      if (wrap) {
        tx &= size - 1;
        ty &= size - 1;
      } else if (tx < 0 || ty < 0 || tx >= size || ty >= size) {
        out[i2] = -1;
        continue;
      }
      const tile = this.u8[screen + (ty >> 3) * (size >> 3) + (tx >> 3)] ?? 0;
      const c = this.u8[chars + tile * 64 + (ty & 7) * 8 + (tx & 7)] ?? 0;
      out[i2] = c === 0 ? -1 : c;
    }
  }

  /** Los sprites que tocan esta línea. */
  private sprites(y: number, mosaic: number): void {
    const tiles = this.at.vram + 0x10000;
    this.objPrio.fill(4);
    for (let n = 0; n < 128; n++) {
      const o = (this.at.oam >> 1) + n * 4;
      const a0 = this.u16[o] ?? 0;
      const affine = (a0 & 0x100) !== 0;
      if (!affine && a0 & 0x200) continue;
      const a1 = this.u16[o + 1] ?? 0;
      const a2 = this.u16[o + 2] ?? 0;
      const mode = (a0 >> 10) & 3;
      const dims = OBJ_SIZES[a0 >> 14]?.[a1 >> 14];
      if (!dims || mode === 3) continue;
      const [w, h] = dims;
      const twice = affine && (a0 & 0x200) !== 0;
      const bw = twice ? w * 2 : w;
      const bh = twice ? h * 2 : h;
      let top = a0 & 0xff;
      if (top + bh > 256) top -= 256;
      if (y < top || y >= top + bh) continue;
      let left = a1 & 0x1ff;
      if (left >= 256) left -= 512;
      const mos = (a0 & 0x1000) !== 0;
      const mh = mos ? ((mosaic >> 8) & 15) + 1 : 1;
      const mv = mos ? ((mosaic >> 12) & 15) + 1 : 1;
      const full = (a0 & 0x2000) !== 0;
      const prio = (a2 >> 10) & 3;
      const tile = a2 & 0x3ff;
      const palette = 256 + (full ? 0 : (a2 >> 12) * 16);
      const stride = (w >> 3) * (full ? 2 : 1);
      let pa = 256;
      let pb = 0;
      let pc = 0;
      let pd = 256;
      if (affine) {
        const m = (this.at.oam >> 1) + ((a1 >> 9) & 31) * 16 + 3;
        pa = this.s16[m] ?? 0;
        pb = this.s16[m + 4] ?? 0;
        pc = this.s16[m + 8] ?? 0;
        pd = this.s16[m + 12] ?? 0;
      }
      const ly = Math.max(0, y - top - (mv > 1 ? y % mv : 0));
      for (let i = 0; i < bw; i++) {
        const x = left + i;
        if (x < 0 || x >= SCREEN_W) continue;
        if (mode !== 2 && (this.objPrio[x] as number) <= prio) continue;
        const lx = mh > 1 ? Math.max(0, i - (x % mh)) : i;
        let tx: number;
        let ty: number;
        if (affine) {
          const dx = lx - bw / 2;
          const dy = ly - bh / 2;
          tx = ((pa * dx + pb * dy) >> 8) + w / 2;
          ty = ((pc * dx + pd * dy) >> 8) + h / 2;
          if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
        } else {
          tx = a1 & 0x1000 ? w - 1 - lx : lx;
          ty = a1 & 0x2000 ? h - 1 - ly : ly;
        }
        const t = tile + (ty >> 3) * stride + (tx >> 3) * (full ? 2 : 1);
        const at = tiles + (t & 0x3ff) * 32;
        let c: number;
        if (full) c = this.u8[at + (ty & 7) * 8 + (tx & 7)] ?? 0;
        else {
          const b = this.u8[at + (ty & 7) * 4 + ((tx & 7) >> 1)] ?? 0;
          c = tx & 1 ? b >> 4 : b & 15;
        }
        if (c === 0) continue;
        if (mode === 2) {
          this.objWin[x] = 1;
          continue;
        }
        this.obj[x] = palette + c;
        this.objPrio[x] = prio;
        this.objBlend[x] = mode === 1 ? 1 : 0;
      }
    }
  }
}

/** Una pantalla vacía donde dibujar. */
export const newScreen = (): Uint32Array => new Uint32Array(SCREEN_W * SCREEN_H);
