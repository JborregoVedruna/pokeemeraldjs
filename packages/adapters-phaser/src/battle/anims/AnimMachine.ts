import { GbaPpu, SCREEN_H, SCREEN_W, type LineDma } from './GbaPpu';

/** assets/battle_anims/engine.json (pipeline: cc/battleAnimEngine.ts). */
export interface AnimEngineMeta {
  readonly memory: { readonly io: number; readonly palette: number; readonly oam: number; readonly vram: number; readonly stack: number; readonly rw: number; readonly ro: number; readonly rwEnd: number; readonly roEnd: number };
  readonly moves: Readonly<Record<string, number>>;
  readonly general: Readonly<Record<string, number>>;
  readonly status: Readonly<Record<string, number>>;
  readonly species: Readonly<Record<string, number>>;
  readonly environments: Readonly<Record<string, number>>;
  readonly terrains: Readonly<Record<string, number>>;
  readonly types: Readonly<Record<string, number>>;
  readonly targets: Readonly<Record<string, number>>;
  readonly weather: Readonly<Record<string, number>>;
  readonly items: Readonly<Record<string, number>>;
  readonly stats: Readonly<Record<string, number>>;
  readonly songs: Readonly<Record<string, string>>;
  readonly resources: readonly (readonly [number, number])[];
  readonly host: readonly string[];
}

/** Dibujo de un Pokémon en el formato del GBA: 64×64 a 4 bits y 16 colores. */
export interface MonPicture { readonly tiles: Uint8Array; readonly palette: Uint16Array }

/** Un combatiente (0 y 2, los del jugador; 1 y 3, los del rival). */
export interface AnimBattler {
  readonly id: number;
  readonly species: string;
  readonly picture: MonPicture;
  /** El dibujo del otro lado (de frente si es del jugador), para las animaciones que lo enseñan. */
  readonly other?: MonPicture | undefined;
  readonly size: readonly [number, number];
  readonly offsetY: number;
  readonly elevation: number;
  readonly shadow?: { readonly size: number; readonly x: number; readonly y: number } | undefined;
  readonly personality: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly visible: boolean;
  readonly substitute?: boolean | undefined;
  /** Desplazado de su sitio (el que se ha quedado movido). */
  readonly dx?: number;
  readonly dy?: number;
}

export interface AnimSounds {
  play(song: string, pan: number): void;
  /** Cambia el lado por el que suena el último efecto. */
  pan(pan: number): void;
  playing(): boolean;
  stop(): void;
  cry(species: string, pan: number, mode: number): void;
  crying(): boolean;
}

export interface AnimSetup {
  readonly environment: string;
  readonly terrain?: string | undefined;
  readonly double: boolean;
  readonly contest?: boolean;
  /** La especie que da órdenes desde la boca del atacante (Comandar): Orden Lista cambia según cuál sea. */
  readonly commander?: string | undefined;
  readonly battlers: readonly AnimBattler[];
  readonly contestTarget?: AnimBattler | undefined;
  /** Formas en las que se convierte alguno durante la animación (Megaevolución…): el combatiente y su aspecto nuevo. */
  readonly forms?: readonly AnimBattler[];
  readonly seed: number;
  readonly hour: number;
}

export interface AnimLaunch {
  readonly kind: 'move' | 'general' | 'status';
  readonly id: string;
  readonly attacker: number;
  readonly target: number;
  /** gEffectBattler: el otro que participa, si no es el objetivo. */
  readonly effect?: number;
  /** gAnimMoveTurn: el turno de los movimientos de dos (o la variante). */
  readonly turn?: number;
  readonly damage?: number;
  readonly power?: number;
  readonly friendship?: number;
  /** animArg de las generales (el objeto, el cambio de características…). */
  readonly arg?: number;
  readonly type?: string;
  readonly category?: 'physical' | 'special' | 'status';
  readonly moveTarget?: string;
  readonly weather?: string | null;
  readonly item?: string | null;
}

interface Exports {
  HostInit(environment: number, terrain: number, battlers: number, contest: number, seed: number): void;
  HostNewLook(mask: number, terrains: number): void;
  HostCommander(species: number): void;
  HostSpecies(species: number, frontSize: number, frontY: number, backSize: number, backY: number, elevation: number, shadow: number, shadowX: number, shadowY: number): void;
  HostBattler(battler: number, species: number, personality: number, hp: number, maxHp: number, visible: number, substitute: number, dx: number, dy: number): void;
  HostForm(battler: number, species: number): void;
  HostContestant(species: number, personality: number): void;
  HostContestTarget(species: number): void;
  HostMove(type: number, category: number, target: number, weather: number, item: number): void;
  HostLaunch(type: number, id: number, attacker: number, target: number, effect: number, turn: number, damage: number, power: number, friendship: number, arg: number): void;
  HostTime(hours: number, minutes: number): void;
  HostFrame(): number;
  HostVBlank(): void;
  HostVisible(battler: number): number;
  HostSpriteX(battler: number): number;
  HostSpriteY(battler: number): number;
  HostTasks(): number;
  Alloc_(size: number, location: number): number;
  reset(): void;
}
type HostFunction = (...args: number[]) => number;

const ANIM_TYPES = { general: 0, move: 1, status: 2 } as const;
/** MON_COORDS_SIZE: el ancho y el alto, de 8 en 8, en un byte. */
const picSize = ([w, h]: readonly [number, number]): number => ((Math.ceil(h / 8) & 15) << 4) | (Math.ceil(w / 8) & 15);

/**
 * La máquina que ejecuta las animaciones del original: el código de battle_anim*.c compilado por el pipeline, sobre una
 * memoria con la forma de la del GBA, y un chip de vídeo por software que dibuja cada fotograma. No sabe nada de Phaser.
 */
export class AnimMachine {
  private readonly memory: ArrayBuffer;
  private readonly u8: Uint8Array;
  private readonly u16: Uint16Array;
  private readonly s16: Int16Array;
  private readonly u32: Uint32Array;
  private readonly game: Exports;
  private readonly ppu: GbaPpu;
  private readonly sizes: ReadonlyMap<number, number>;
  private readonly speciesName = new Map<number, string>();
  private readonly numbers = new Map<string, number>();
  private lineDma: LineDma | null = null;
  private sounds: AnimSounds | null = null;
  private battlers: AnimBattler[] = [];
  private palettes = 0;
  /** Funciones del original que nadie pone y se han llamado (para las pruebas). */
  readonly missing = new Set<string>();

  constructor(code: string, private readonly image: Uint8Array, private readonly meta: AnimEngineMeta) {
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
    this.game = new Function('memory', 'H', code)(this.memory, this.host()) as Exports;
  }

  /** Prepara la pantalla de combate con sus Pokémon. */
  setup(s: AnimSetup, sounds: AnimSounds): void {
    const { memory } = this.meta;
    this.sounds = sounds;
    this.lineDma = null;
    this.battlers = [...s.battlers, ...(s.contestTarget ? [s.contestTarget] : []), ...(s.forms ?? [])];
    this.numberSpecies();
    this.u8.fill(0, memory.io, memory.rw);
    this.u8.set(this.image.subarray(0, memory.rwEnd - memory.rw), memory.rw);
    this.game.reset();
    this.game.HostInit(this.meta.environments[s.environment] ?? 0, this.meta.terrains[s.terrain ?? 'none'] ?? 0, s.double ? 4 : 2, s.contest ? 1 : 0, s.seed);
    this.game.HostTime(s.hour, 0);
    if (s.commander) this.game.HostCommander(this.meta.species[s.commander] ?? 0);
    for (const b of this.battlers) {
      const back = s.contest || b.id % 2 === 0;
      const size = picSize(b.size);
      this.game.HostSpecies(this.species(b.species), back ? 0 : size, back ? 0 : b.offsetY, back ? size : 0, back ? b.offsetY : 0, b.elevation, b.shadow?.size ?? 7, b.shadow?.x ?? 0, b.shadow?.y ?? 0);
    }
    for (const b of s.battlers) {
      if (s.contest) this.game.HostContestant(this.species(b.species), b.personality);
      else this.game.HostBattler(b.id, this.species(b.species), b.personality, b.hp, b.maxHp, b.visible ? 1 : 0, b.substitute ? 1 : 0, b.dx ?? 0, b.dy ?? 0);
    }
    for (const f of s.forms ?? []) this.game.HostForm(f.id, this.species(f.species));
    if (s.contestTarget) this.game.HostContestTarget(this.species(s.contestTarget.species));
  }

  /** Cambia los dibujos por los nuevos (`particles.*`, un bit cada uno) y los fondos de los campos. Vale ya para siempre. */
  newLook(mask: number, terrains: boolean): void {
    if (mask || terrains) this.game.HostNewLook(mask, terrains ? 1 : 0);
  }

  get stats(): Readonly<Record<string, number>> { return this.meta.stats; }
  moveNumber(id: string): number { return this.meta.moves[id] ?? 0; }
  has(kind: AnimLaunch['kind'], id: string): boolean { return this.table(kind)[id] !== undefined; }
  private table(kind: AnimLaunch['kind']): Readonly<Record<string, number>> { return kind === 'move' ? this.meta.moves : kind === 'general' ? this.meta.general : this.meta.status; }

  launch(a: AnimLaunch): void {
    const { meta } = this;
    this.game.HostMove(meta.types[a.type ?? 'normal'] ?? 1, a.category === 'special' ? 1 : a.category === 'status' ? 2 : 0, meta.targets[a.moveTarget ?? 'selected'] ?? 1, a.weather ? meta.weather[a.weather] ?? 0 : 0, a.item ? meta.items[a.item] ?? 0 : 0);
    this.game.HostLaunch(ANIM_TYPES[a.kind], this.table(a.kind)[a.id] ?? 0, a.attacker, a.target, a.effect ?? a.target, a.turn ?? 0, a.damage ?? 0, a.power ?? 0, a.friendship ?? 0, a.arg ?? 0);
  }

  /** Un fotograma. Devuelve si la animación sigue. */
  frame(): boolean {
    const active = this.game.HostFrame() !== 0;
    this.game.HostVBlank();
    return active;
  }

  /** Dibuja la pantalla tal como ha quedado. */
  render(out: Uint32Array): void { this.ppu.render(out, this.lineDma); }

  /** Cómo ha quedado un Pokémon al acabar. */
  battler(id: number): { visible: boolean; x: number; y: number } {
    return { visible: this.game.HostVisible(id) !== 0, x: this.game.HostSpriteX(id), y: this.game.HostSpriteY(id) };
  }
  get tasks(): number { return this.game.HostTasks(); }

  private species(id: string): number { return this.numbers.get(id) ?? 0; }

  /** El número de cada especie; las que se llaman de otra forma (la base de las que tienen varias), uno que nadie use. */
  private numberSpecies(): void {
    this.numbers.clear();
    const used = new Set(this.battlers.map((b) => this.meta.species[b.species]));
    let free = 1;
    for (const { species } of this.battlers) {
      if (this.numbers.has(species)) continue;
      const own = this.meta.species[species];
      while (own === undefined && used.has(free)) free++;
      this.numbers.set(species, own ?? free++);
    }
  }

  private picture(species: number, front: boolean): MonPicture | undefined {
    const list = this.battlers.filter((b) => this.species(b.species) === species);
    const own = list.find((b) => (b.id % 2 === 1) === front);
    const b = own ?? list[0];
    return own ? own.picture : b?.other ?? b?.picture;
  }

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
    const song = (id: number): string | undefined => this.meta.songs[String(id)];
    const play = (id: number, pan = 0): number => {
      const name = song(id);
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
      ArcTan2: (x = 0, y = 0) => Math.round((Math.atan2((y << 16) >> 16, (x << 16) >> 16) / (2 * Math.PI)) * 65536) & 0xffff,
      JsLoadPic: (dest = 0, species = 0, front = 0) => {
        const pic = this.picture(species, front !== 0);
        // Dos fotogramas iguales: el Pokémon no se mueve solo durante la animación.
        if (pic && dest >= this.meta.memory.rw && dest < this.meta.memory.ro) for (let i = 0; i < 2; i++) u8.set(pic.tiles, dest + i * 2048);
        return 0;
      },
      JsPalette: (species = 0, front = 0) => {
        // Unos pocos huecos que se turnan, detrás de los datos fijos.
        const at = this.meta.memory.roEnd + 0x100 + (this.palettes++ % 16) * 32;
        const pic = this.picture(species, front !== 0);
        for (let i = 0; i < 16; i++) u16[(at >> 1) + i] = pic?.palette[i] ?? 0;
        return at;
      },
      PlaySE: (id = 0) => play(id),
      PlaySE12WithPanning: (id = 0, pan = 0) => play(id, pan),
      PlaySE1WithPanning: (id = 0, pan = 0) => play(id, pan),
      PlaySE2WithPanning: (id = 0, pan = 0) => play(id, pan),
      SE12PanpotControl: (pan = 0) => { this.sounds?.pan(pan); return 0; },
      IsSEPlaying: () => (this.sounds?.playing() ? 1 : 0),
      m4aMPlayStop: () => { this.sounds?.stop(); return 0; },
      JsCry: (species = 0, pan = 0, mode = 0) => { this.sounds?.cry([...this.numbers].find(([, n]) => n === species)?.[0] ?? this.speciesName.get(species) ?? '', pan, mode); return 0; },
      IsCryPlaying: () => (this.sounds?.crying() ? 1 : 0),
      IsCryPlayingOrClearCrySongs: () => (this.sounds?.crying() ? 1 : 0),
    };
    const quiet = new Set(['StopCryAndClearCrySongs', 'm4aMPlayVolumeControl', 'm4aMPlayAllStop', 'IsBGMPlaying', 'RtcCalcLocalTime']);
    const out: Record<string, HostFunction> = {};
    for (const name of this.meta.host) out[name] = real[name] ?? (() => { if (!quiet.has(name)) this.missing.add(name); return 0; });
    return out;
  }
}

export const newScreen = (): Uint32Array => new Uint32Array(SCREEN_W * SCREEN_H);
