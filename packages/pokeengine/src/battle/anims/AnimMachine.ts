import { GbaMachine, type HostFunction, type MachineMeta, type MachineSounds } from '../../gba/GbaMachine';

/** assets/battle_anims/engine.json (pipeline: cc/battleAnimEngine.ts). */
export interface AnimEngineMeta extends MachineMeta {
  readonly moves: Readonly<Record<string, number>>;
  readonly general: Readonly<Record<string, number>>;
  readonly status: Readonly<Record<string, number>>;
  readonly environments: Readonly<Record<string, number>>;
  readonly terrains: Readonly<Record<string, number>>;
  readonly types: Readonly<Record<string, number>>;
  readonly targets: Readonly<Record<string, number>>;
  readonly weather: Readonly<Record<string, number>>;
  readonly items: Readonly<Record<string, number>>;
  readonly stats: Readonly<Record<string, number>>;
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

export type AnimSounds = MachineSounds;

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

const ANIM_TYPES = { general: 0, move: 1, status: 2 } as const;
/** MON_COORDS_SIZE: el ancho y el alto, de 8 en 8, en un byte. */
const picSize = ([w, h]: readonly [number, number]): number => ((Math.ceil(h / 8) & 15) << 4) | (Math.ceil(w / 8) & 15);

/**
 * La máquina que ejecuta las animaciones del original: el código de battle_anim*.c compilado por el pipeline, sobre una
 * memoria con la forma de la del GBA, y un chip de vídeo por software que dibuja cada fotograma. No sabe nada de Phaser.
 */
export class AnimMachine extends GbaMachine<Exports, AnimEngineMeta> {
  private readonly numbers = new Map<string, number>();
  private battlers: AnimBattler[] = [];
  private palettes = 0;

  /** Prepara la pantalla de combate con sus Pokémon. */
  setup(s: AnimSetup, sounds: AnimSounds): void {
    this.battlers = [...s.battlers, ...(s.contestTarget ? [s.contestTarget] : []), ...(s.forms ?? [])];
    this.numberSpecies();
    this.restart(sounds);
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

  /** El número que el motor original le da a cada característica. */
  get stats(): Readonly<Record<string, number>> { return this.meta.stats; }
  /** El número de un movimiento en el original; 0 si no existe. */
  moveNumber(id: string): number { return this.meta.moves[id] ?? 0; }
  /** ¿Hay una animación con ese nombre? */
  has(kind: AnimLaunch['kind'], id: string): boolean { return this.table(kind)[id] !== undefined; }
  /** La tabla de animaciones de esa clase. */
  private table(kind: AnimLaunch['kind']): Readonly<Record<string, number>> { return kind === 'move' ? this.meta.moves : kind === 'general' ? this.meta.general : this.meta.status; }

  /** Lanza una animación. */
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

  /** Cómo ha quedado un Pokémon al acabar. */
  battler(id: number): { visible: boolean; x: number; y: number } {
    return { visible: this.game.HostVisible(id) !== 0, x: this.game.HostSpriteX(id), y: this.game.HostSpriteY(id) };
  }
  /** Cuántas tareas le quedan; 0, ha acabado. */
  get tasks(): number { return this.game.HostTasks(); }

  /** El número de una especie en el original. */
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

  /** El dibujo del combatiente de esa especie, de frente o de espaldas. */
  private picture(species: number, front: boolean): MonPicture | undefined {
    const list = this.battlers.filter((b) => this.species(b.species) === species);
    const own = list.find((b) => (b.id % 2 === 1) === front);
    const b = own ?? list[0];
    return own ? own.picture : b?.other ?? b?.picture;
  }

  /** El nombre del grito de esa especie. */
  protected override cryName(species: number): string { return [...this.numbers].find(([, n]) => n === species)?.[0] ?? super.cryName(species); }

  /** Lo que el código original pide a JavaScript durante una animación de combate. */
  protected override ownFunctions(): Record<string, HostFunction> {
    const { u8, u16 } = this;
    return {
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
    };
  }
}

export { newScreen } from '../../gba/GbaPpu';
