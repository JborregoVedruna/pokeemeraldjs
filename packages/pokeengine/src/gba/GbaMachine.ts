import { GbaPpu, type LineDma } from './GbaPpu';

/** Lo común de los motores compilados por el pipeline (cc/engine.ts, MachineMeta). */
export interface MachineMeta {
  readonly memory: { readonly io: number; readonly palette: number; readonly oam: number; readonly vram: number; readonly stack: number; readonly rw: number; readonly ro: number; readonly rwEnd: number; readonly roEnd: number };
  readonly species: Readonly<Record<string, number>>;
  readonly songs: Readonly<Record<string, string>>;
  readonly resources: readonly (readonly [number, number])[];
  readonly host: readonly string[];
}

export interface MachineSounds {
  play(song: string, pan: number): void;
  /** Cambia el lado por el que suena el último efecto. */
  pan(pan: number): void;
  playing(): boolean;
  stop(): void;
  cry(species: string, pan: number, mode: number): void;
  crying(): boolean;
}

export type HostFunction = (...args: number[]) => number;

/** Lo que tiene cualquier motor compilado, además de lo suyo. */
interface Basics {
  Alloc_(size: number, location: number): number;
  reset(): void;
}

/**
 * Una máquina que ejecuta código C del original compilado por el pipeline, sobre una memoria con la forma de la del GBA y con un
 * chip de vídeo por software que dibuja cada fotograma. No sabe nada de Phaser.
 */
export abstract class GbaMachine<Game extends Basics, Meta extends MachineMeta = MachineMeta> {
  protected readonly u8: Uint8Array;
  protected readonly u16: Uint16Array;
  protected readonly s16: Int16Array;
  protected readonly u32: Uint32Array;
  protected readonly game: Game;
  protected sounds: MachineSounds | null = null;
  private readonly memory: ArrayBuffer;
  private readonly ppu: GbaPpu;
  private readonly sizes: ReadonlyMap<number, number>;
  protected readonly speciesName = new Map<number, string>();
  private lineDma: LineDma | null = null;
  /** Funciones del original que nadie pone y se han llamado (para las pruebas). */
  readonly missing = new Set<string>();

  constructor(code: string, private readonly image: Uint8Array, protected readonly meta: Meta) {
    const { memory } = meta;
    const size = Math.ceil((memory.roEnd + 0x1000) / 0x10000) * 0x10000;
    this.memory = new ArrayBuffer(size);
    this.u8 = new Uint8Array(this.memory);
    this.u16 = new Uint16Array(this.memory);
    this.s16 = new Int16Array(this.memory);
    this.u32 = new Uint32Array(this.memory);
    this.u8.set(image, memory.rw);
    this.sizes = new Map(meta.resources);
    for (const [name, n] of Object.entries(meta.species)) this.speciesName.set(n, name);
    this.ppu = new GbaPpu(this.memory, memory);
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- es un fichero propio del pipeline.
    this.game = new Function('memory', 'H', code)(this.memory, this.host()) as Game;
  }

  /** Deja la memoria como al encender. */
  protected restart(sounds: MachineSounds | null): void {
    const { memory } = this.meta;
    this.sounds = sounds;
    this.lineDma = null;
    this.u8.fill(0, memory.io, memory.rw);
    this.u8.set(this.image.subarray(0, memory.rwEnd - memory.rw), memory.rw);
    this.game.reset();
  }

  /** Dibuja la pantalla tal como ha quedado. */
  render(out: Uint32Array): void { this.ppu.render(out, this.lineDma); }

  /** Las funciones que pone cada máquina, además de las comunes. */
  protected ownFunctions(): Record<string, HostFunction> { return {}; }
  /** El nombre del grito de la especie con ese número. */
  protected cryName(species: number): string { return this.speciesName.get(species) ?? ''; }
  /** El nombre de una canción o un efecto por su número. */
  protected song(id: number): string | undefined { return this.meta.songs[String(id)]; }

  /** Las funciones que el código compilado pide de fuera. */
  private host(): Record<string, HostFunction> {
    const { u8, u16, s16, u32 } = this;
    const fill = (src: number, dst: number, count: number, wide: boolean, fixed: boolean): void => {
      if (dst <= 0) return;
      if (wide) for (let i = 0; i < count; i++) u32[(dst >> 2) + i] = u32[(src >> 2) + (fixed ? 0 : i)] ?? 0;
      else for (let i = 0; i < count; i++) u16[(dst >> 1) + i] = u16[(src >> 1) + (fixed ? 0 : i)] ?? 0;
    };
    const unpack = (src: number, dst: number): number => {
      const n = this.sizes.get(src) ?? 0;
      u8.copyWithin(dst, src, src + n);
      return 0;
    };
    const play = (id: number, pan = 0): number => {
      const name = this.song(id);
      if (name) this.sounds?.play(name, pan);
      return 0;
    };
    const real: Record<string, HostFunction> = {
      memcpy: (d = 0, s = 0, n = 0) => { u8.copyWithin(d, s, s + n); return d; },
      memmove: (d = 0, s = 0, n = 0) => { u8.copyWithin(d, s, s + n); return d; },
      memset: (d = 0, v = 0, n = 0) => { u8.fill(v, d, d + n); return d; },
      CpuSet: (s = 0, d = 0, c = 0) => { fill(s, d, c & 0x1fffff, (c & 0x4000000) !== 0, (c & 0x1000000) !== 0); return 0; },
      CpuFastSet: (s = 0, d = 0, c = 0) => { fill(s, d, (c & 0x1fffff) + 7 & ~7, true, (c & 0x1000000) !== 0); return 0; },
      HostDma: (n = 0, s = 0, d = 0, c = 0) => {
        const control = c >>> 16;
        if (!(control & 0x8000)) return 0;
        const count = c & 0xffff;
        if ((control & 0x3000) === 0x2000) this.lineDma = { src: s, dest: d, count, wide: (control & 0x400) !== 0 };
        else if ((control & 0x3000) === 0) fill(s, d, count === 0 ? 0x10000 : count, (control & 0x400) !== 0, (control & 0x100) !== 0);
        return n * 0;
      },
      HostDmaStop: (n = 0) => { if (n === 0) this.lineDma = null; return 0; },
      DecompressDataWithHeaderWram: (s = 0, d = 0) => unpack(s, d),
      DecompressDataWithHeaderVram: (s = 0, d = 0) => unpack(s, d),
      malloc_and_decompress: (s = 0, sizeAt = 0) => {
        const n = this.sizes.get(s) ?? 0;
        const p = this.game.Alloc_(n, 0);
        if (p) unpack(s, p);
        if (sizeAt) u32[sizeAt >> 2] = n;
        return p;
      },
      // BIOS: matriz de un sprite a partir de su escala y su giro.
      ObjAffineSet: (s = 0, d = 0, count = 0, off = 0) => {
        for (let i = 0; i < count; i++, s += 8, d += off * 4) {
          const sx = s16[s >> 1] ?? 0;
          const sy = s16[(s >> 1) + 1] ?? 0;
          const angle = (((u16[(s >> 1) + 2] ?? 0) >> 8) / 128) * Math.PI;
          const cos = Math.round(Math.cos(angle) * 16384);
          const sin = Math.round(Math.sin(angle) * 16384);
          s16[d >> 1] = (sx * cos) >> 14;
          s16[(d + off) >> 1] = (-sx * sin) >> 14;
          s16[(d + off * 2) >> 1] = (sy * sin) >> 14;
          s16[(d + off * 3) >> 1] = (sy * cos) >> 14;
        }
        return 0;
      },
      // BIOS: matriz y origen de un fondo a partir de su centro, su escala y su giro.
      BgAffineSet: (s = 0, d = 0) => {
        const angle = (((u16[(s >> 1) + 8] ?? 0) >> 8) / 128) * Math.PI;
        const cos = Math.round(Math.cos(angle) * 16384);
        const sin = Math.round(Math.sin(angle) * 16384);
        const [scrX, scrY, sx, sy] = [4, 5, 6, 7].map((i) => s16[(s >> 1) + i] ?? 0) as [number, number, number, number];
        const pa = (sx * cos) >> 14;
        const pb = (-sx * sin) >> 14;
        const pc = (sy * sin) >> 14;
        const pd = (sy * cos) >> 14;
        s16.set([pa, pb, pc, pd], d >> 1);
        u32[(d >> 2) + 2] = (u32[s >> 2] ?? 0) - pa * scrX - pb * scrY;
        u32[(d >> 2) + 3] = (u32[(s >> 2) + 1] ?? 0) - pc * scrX - pd * scrY;
        return 0;
      },
      ArcTan2: (x = 0, y = 0) => Math.round((Math.atan2((y << 16) >> 16, (x << 16) >> 16) / (2 * Math.PI)) * 65536) & 0xffff,
      PlaySE: (id = 0) => play(id),
      PlaySE12WithPanning: (id = 0, pan = 0) => play(id, pan),
      PlaySE1WithPanning: (id = 0, pan = 0) => play(id, pan),
      PlaySE2WithPanning: (id = 0, pan = 0) => play(id, pan),
      SE12PanpotControl: (pan = 0) => { this.sounds?.pan(pan); return 0; },
      IsSEPlaying: () => (this.sounds?.playing() ? 1 : 0),
      m4aMPlayStop: () => { this.sounds?.stop(); return 0; },
      JsCry: (species = 0, pan = 0, mode = 0) => { this.sounds?.cry(this.cryName(species), pan, mode); return 0; },
      IsCryPlaying: () => (this.sounds?.crying() ? 1 : 0),
      IsCryPlayingOrClearCrySongs: () => (this.sounds?.crying() ? 1 : 0),
      ...this.ownFunctions(),
    };
    const quiet = new Set(['StopCryAndClearCrySongs', 'm4aMPlayVolumeControl', 'm4aMPlayAllStop', 'IsBGMPlaying', 'RtcCalcLocalTime']);
    const out: Record<string, HostFunction> = {};
    for (const name of this.meta.host) out[name] = real[name] ?? (() => { if (!quiet.has(name)) this.missing.add(name); return 0; });
    return out;
  }
}
