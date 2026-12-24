import Phaser from 'phaser';
import { ColorMapLayer } from './ColorMapLayer';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';

/** weather.json (extractor `weather`): los sprites y las tablas de color (`color_darken`, `color_drought`). */
interface WeatherData {
  readonly images: Readonly<Record<string, string>>;
  /** sCloudSpriteMapCoords (casillas del mapa). */
  readonly cloudCoords: readonly (readonly [number, number])[];
}

const DATA_KEY = 'weather:data';
/** La clave de un dibujo del clima. */
const TEX = (name: string): string => `weather:${name}`;
const FRAME_MS = 1000 / 60;
/** Lo que se adelanta el clima al entrar en un mapa: de sobra para que salgan todas las gotas y los copos. */
const SETTLE_FRAMES = 590;

/** gSineTable (256 entradas, amplitud 256). */
const SINE = Array.from({ length: 320 }, (_, i) => Math.round(Math.sin((i * Math.PI) / 128) * 256));
/** El seno del original, de una tabla de 256. */
const sin = (i: number): number => SINE[i & 0xff] ?? 0;

/** ISO_RANDOMIZE2 (random.h). */
const isoRandomize = (v: number): number => (Math.imul(1103515245, v) + 12345) >>> 0;

/** s16 de C (los contadores que desbordan). */
const s16 = (v: number): number => ((v << 16) >> 16);

type Kind =
  | 'none' | 'rain' | 'thunderstorm' | 'downpour' | 'snow' | 'fog_horizontal' | 'underwater' | 'bubbles' | 'ash'
  | 'sandstorm' | 'fog_diagonal' | 'shade' | 'drought' | 'clouds' | 'abnormal';

/** WEATHER_* (en minúsculas, sin prefijo) -> el efecto de sWeatherFuncs. */
const KINDS: Readonly<Record<string, Kind>> = {
  sunny_clouds: 'clouds',
  rain: 'rain',
  route119_cycle: 'rain',
  route123_cycle: 'rain',
  snow: 'snow',
  rain_thunderstorm: 'thunderstorm',
  fog_horizontal: 'fog_horizontal',
  fog: 'fog_horizontal',
  volcanic_ash: 'ash',
  sandstorm: 'sandstorm',
  fog_diagonal: 'fog_diagonal',
  underwater: 'underwater',
  shade: 'shade',
  drought: 'drought',
  downpour: 'downpour',
  underwater_bubbles: 'bubbles',
  abnormal: 'abnormal',
};

const RAIN_SOUNDS: Readonly<Partial<Record<Kind, string>>> = { rain: 'se_rain', thunderstorm: 'se_thunderstorm', downpour: 'se_downpour' };

/** Una gota (sprite de rain.png: 16×32, fotogramas 0 caer, 1–2 salpicar fino, 3–5… según la tabla). */
interface RainDrop {
  readonly sprite: Phaser.GameObjects.Image;
  random: number;
  posX: number;
  posY: number;
  counter: number;
  state: 0 | 1;
  active: boolean;
  waiting: boolean;
  /** Al salpicar, la posición en el mundo (coordOffsetEnabled) y el paso de su animación. */
  worldX: number;
  worldY: number;
  anim: number;
  animTimer: number;
}

/** sRainSpriteMovement (Q28.4) y sRainSpriteFallingDurations: normal y aguacero. */
const RAIN_MOVE = [[-0x68, 0xd0], [-0xa0, 0x140]] as const;
const RAIN_FALL = [[18, 7], [12, 10]] as const;
/** sRainSpriteSplashAnimCmd / HeavySplash: fotograma (de 32 en 32 píxeles) y duración. */
const RAIN_SPLASH = [[[1, 3], [4, 2], [5, 2]], [[1, 3], [2, 3], [3, 4]]] as const;
const MAX_RAIN = 24;

interface Snowflake {
  readonly sprite: Phaser.GameObjects.Image;
  x: number;
  posY: number;
  deltaY: number;
  wave: number;
  waveDelta: number;
}

interface Bubble {
  readonly sprite: Phaser.GameObjects.Image;
  x: number;
  y: number;
  x2: number;
  dir: number;
  scroll: number;
  counter: number;
}

interface Swirl {
  readonly images: readonly Phaser.GameObjects.Image[];
  /** CreateSprite(i * 48 + 24, 208): su columna. */
  readonly x0: number;
  delay: number;
  y: number;
  radius: number;
  wave: number;
  radiusCounter: number;
}

/** Un mosaico de sprites de 64×64 con la mezcla del GBA: fondo × EVB/16 + sprite × EVA/16 (dos capas). */
class BlendedTiles {
  readonly mul: Phaser.GameObjects.TileSprite;
  readonly add: Phaser.GameObjects.TileSprite;
  constructor(scene: Phaser.Scene, texture: string, depth: number, frame?: number) {
    this.mul = scene.add.tileSprite(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, texture, frame).setOrigin(0).setScrollFactor(0).setDepth(depth).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.add = scene.add.tileSprite(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, texture, frame).setOrigin(0).setScrollFactor(0).setDepth(depth + 0.01).setBlendMode(Phaser.BlendModes.ADD);
  }
  /** Lo desplaza y lo mezcla con esos pesos, de 0 a 16. */
  set(x: number, y: number, eva: number, evb: number): void {
    for (const t of [this.mul, this.add]) {
      t.tilePositionX = -x;
      t.tilePositionY = -y;
    }
    const keep = Math.round((Math.min(16, evb) / 16) * 255);
    this.mul.setTintFill((keep << 16) | (keep << 8) | keep).setVisible(evb < 16);
    this.add.setAlpha(Math.min(16, eva) / 16).setVisible(eva > 0);
  }
  /** Cambia el fotograma. */
  setFrame(frame: number): void {
    this.mul.setFrame(frame);
    this.add.setFrame(frame);
  }
  /** Lo enseña o lo esconde. */
  setVisible(visible: boolean): void {
    this.mul.setVisible(visible);
    this.add.setVisible(visible);
  }
  /** Lo quita. */
  destroy(): void {
    this.mul.destroy();
    this.add.destroy();
  }
}

/**
 * El clima del mapa como el original (field_weather_effect.c): la lluvia con sus gotas y salpicaduras, la tormenta con
 * sus relámpagos (la paleta aclarada) y truenos, el aguacero, la nieve, las nieblas, la ceniza, la arena con sus
 * remolinos, las burbujas, las nubes, la sombra, la sequía (sus seis tablas de color) y el tiempo anormal que alterna
 * aguacero y sequía cada 600 fotogramas. Corre a 60 fotogramas por segundo; las tablas de color las pasa
 * `ColorMapLayer` en la GPU y la mezcla de los sprites (BLDALPHA) con dos capas.
 */
export class WeatherLayer {
  private data: WeatherData | null = null;
  private loading: Promise<void> | null = null;
  private weather = 'none';
  private kind: Kind = 'none';
  private accumulator = 0;
  private frame = 0;
  private visible = true;
  private readonly colors: ColorMapLayer;
  /** Mientras el mapa entra desde negro (FadeInScreenWithWeather), el color se queda en el del clima ya empezado. */
  private hold: { readonly index: number; frames: number } | null = null;
  /** El índice de color (colorMapIndex) y hacia el que va; negativo, una etapa de la sequía (-1 … -6). */
  private colorIndex = 0;
  private targetColorIndex = 0;
  private colorStepDelay = 20;
  private colorStepTimer = 0;
  private gradual: { to: number; delay: number; timer: number } | null = null;
  /** BLDALPHA: EVA y EVB de ahora y hacia los que van, con su espera. */
  private eva = 0;
  private evb = 16;
  private targetEva = 0;
  private targetEvb = 16;
  private blendDelay = 0;
  private blendTimer = 0;
  // Lluvia.
  private drops: RainDrop[] = [];
  private isDownpour = false;
  private targetRain = 0;
  private visibleRain = 0;
  private rainVisibleDelay = 8;
  private rainVisibleCounter = 0;
  // Tormenta.
  private thunder: { state: string; timer: number; longBolt: boolean; shortBolts: number; seTimer: number | null } | null = null;
  // Nieve.
  private flakes: Snowflake[] = [];
  private snowCounter = 0;
  // Mosaicos (nieblas, ceniza, arena).
  private tiles: BlendedTiles | null = null;
  private fog = { counter: 0, offset: 0, xCounter: 0, yCounter: 0, xOffset: 0, yOffset: 0 };
  private ash = { counter: 0, offset: 0 };
  private sand = { xOffset: 0, yOffset: 0, wave: 8, waveCounter: 0 };
  private swirls: Swirl[] = [];
  // Burbujas.
  private bubbles: Bubble[] = [];
  private bubbleDelayIndex = 0;
  private bubbleDelayCounter = 0;
  private bubbleCoordIndex = 0;
  // Nubes.
  private clouds: { readonly images: readonly Phaser.GameObjects.Image[]; x: number; readonly y: number; toggle: number }[] = [];
  // Sequía.
  private drought = { state: 0, timer: 0, stage: 0 };
  // Tiempo anormal.
  private abnormal = { current: 'downpour' as Kind, delay: 600 };

  /** `depth`: dónde dibujarlo (por defecto, sobre la capa de arriba del mapa; el teleférico lo pone encima de su escena). */
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly depth: number = DEPTH.overhead + 5,
    /** Los efectos de sonido del clima (los truenos). */
    private playSound: (id: string) => void = () => undefined,
  ) {
    // Por encima del clima y del tinte de la hora (depth + 3): primero se tiñen las paletas y luego pasan por la tabla.
    this.colors = new ColorMapLayer(scene, depth + 3.5, { darken: TEX('color_darken'), drought: TEX('color_drought') });
  }

  /** Carga weather.json y sus sprites (una vez). */
  private load(): Promise<void> {
    this.loading ??= new Promise<void>((resolve) => {
      const scene = this.scene;
      const loadImages = (): void => {
        const data = scene.cache.json.get(DATA_KEY) as WeatherData | undefined;
        if (!data) return resolve();
        this.data = data;
        let queued = false;
        for (const [name, path] of Object.entries(data.images)) {
          if (scene.textures.exists(TEX(name))) continue;
          queued = true;
          const size = name === 'rain' ? { frameWidth: 16, frameHeight: 32 } : name === 'ash' ? { frameWidth: 64, frameHeight: 64 } : name === 'bubble' ? { frameWidth: 8, frameHeight: 8 } : null;
          if (size) scene.load.spritesheet(TEX(name), path, size);
          else scene.load.image(TEX(name), path);
        }
        if (!queued) return resolve();
        scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        scene.load.start();
      };
      if (scene.cache.json.exists(DATA_KEY)) return loadImages();
      scene.load.json(DATA_KEY, '../data/weather.json');
      scene.load.once(Phaser.Loader.Events.COMPLETE, loadImages);
      scene.load.start();
    });
    return this.loading;
  }

  /** El sonido de lluvia que está sonando (gWeatherPtr->rainStrength) y si está callado (menús, cambios de mapa). */
  private rainSound: string | null = null;
  private quiet = false;

  /** SetRainStrengthFromSoundEffect: cada lluvia tiene su sonido, en bucle. */
  private playRain(kind: Kind): void {
    const sound = RAIN_SOUNDS[kind];
    if (!sound) return this.stopRain();
    if (this.quiet || this.rainSound === sound) return;
    this.rainSound = sound;
    this.playSound(sound);
  }

  /** PlayRainStoppingSoundEffect: el final propio de cada lluvia corta el bucle. */
  stopRain(): void {
    if (this.rainSound) this.playSound(`${this.rainSound}_stop`);
    this.rainSound = null;
  }

  /** Al abrir una pantalla o salir del mapa la lluvia se calla; al volver suena otra vez. */
  setQuiet(quiet: boolean): void {
    if (this.quiet === quiet) return;
    this.quiet = quiet;
    if (quiet) this.stopRain();
    else this.playRain(this.kind === 'abnormal' ? this.abnormal.current : this.kind);
  }

  /**
   * Cambia el clima. `instant`: se entra en un mapa desde negro, así que el clima ya está empezado (las gotas cayendo, la
   * niebla entera) y el color, en su sitio (WeatherCallbacks.initAll y FadeInScreenWithWeather).
   */
  set(weather: string, instant = false): void {
    if (weather === this.weather) return;
    this.weather = weather;
    const kind = KINDS[weather] ?? 'none';
    void this.load().then(() => {
      if (this.weather !== weather) return;
      this.start(kind);
      if (instant && kind !== 'none') this.settle(kind);
    });
  }

  /** WeatherCallbacks.initVars + creación de sprites; sigue la lluvia si se pasa a otra lluvia (Rain_Finish). */
  private start(kind: Kind): void {
    const rainy = (k: Kind): boolean => k === 'rain' || k === 'thunderstorm' || k === 'downpour';
    const keepRain = rainy(kind) && rainy(this.kind);
    if (!keepRain) this.clearRain();
    this.clearOthers();
    this.kind = kind;
    this.playRain(kind === 'abnormal' ? 'downpour' : kind);
    this.thunder = null;
    this.gradual = null;
    this.targetColorIndex = 0;
    this.colorStepDelay = 20;
    // Las tablas de la sequía no son un paso de las normales: al cambiar de clima se vuelve a la paleta sin tocar.
    if (this.colorIndex < 0) this.colorIndex = 0;
    if (kind === 'abnormal') {
      // CreateAbnormalWeatherTask: empieza con aguacero y cambia cada 600 fotogramas.
      this.abnormal = { current: 'downpour', delay: 600 };
      this.startEffect('downpour', keepRain);
      return;
    }
    this.startEffect(kind, keepRain);
  }

  /** initAll: el clima corre en vacío hasta que está hecho; el color espera los 16 fotogramas del fundido. */
  private settle(kind: Kind): void {
    const { playSound } = this;
    this.playSound = () => undefined;
    const thunder = this.thunder;
    for (let i = 0; i < SETTLE_FRAMES; i++) this.tick();
    this.playSound = playSound;
    this.thunder = thunder ? { state: 'init', timer: 0, longBolt: false, shortBolts: 0, seTimer: null } : null;
    this.drought = { state: 0, timer: 0, stage: 0 };
    if (kind === 'abnormal') this.abnormal.delay = 600;
    this.colorIndex = kind === 'drought' ? 0 : this.targetColorIndex;
    const index = kind === 'drought' ? -6 : this.targetColorIndex;
    this.hold = index !== 0 ? { index, frames: 16 } : null;
  }

  /** Empieza un clima. `keepRain`: sigue con las gotas que ya caían. */
  private startEffect(kind: Kind, keepRain: boolean): void {
    const data = this.data;
    if (!data) return;
    switch (kind) {
      case 'rain':
      case 'thunderstorm':
      case 'downpour': {
        this.isDownpour = kind === 'downpour';
        this.targetRain = kind === 'rain' ? 10 : kind === 'thunderstorm' ? 16 : 24;
        this.rainVisibleDelay = kind === 'rain' ? 8 : 4;
        this.rainVisibleCounter = 0;
        this.targetColorIndex = 3;
        if (!keepRain) this.createRain();
        if (kind !== 'rain') this.thunder = { state: 'init', timer: 0, longBolt: false, shortBolts: 0, seTimer: null };
        break;
      }
      case 'snow':
        this.snowCounter = 0;
        break;
      case 'shade':
        this.targetColorIndex = 3;
        break;
      case 'fog_horizontal':
      case 'underwater':
      case 'bubbles':
        this.fog.counter = 0;
        this.fog.offset = 0;
        this.tiles = new BlendedTiles(this.scene, TEX('fog_horizontal'), this.depth + 2);
        this.setBlend(0, 16, kind === 'fog_horizontal' ? 12 : 4, kind === 'fog_horizontal' ? 8 : 16, kind === 'fog_horizontal' ? 3 : 0);
        if (kind === 'bubbles') {
          this.bubbleDelayIndex = 0;
          this.bubbleDelayCounter = BUBBLE_DELAYS[0] ?? 0;
          this.bubbleCoordIndex = 0;
        }
        break;
      case 'fog_diagonal':
        this.fog.xCounter = 0;
        this.fog.yCounter = 0;
        this.fog.xOffset = 0;
        this.fog.yOffset = 0;
        this.tiles = new BlendedTiles(this.scene, TEX('fog_diagonal'), this.depth + 2);
        this.setBlend(0, 16, 12, 8, 8);
        break;
      case 'ash':
        this.ash = { counter: 0, offset: 32 };
        this.tiles = new BlendedTiles(this.scene, TEX('ash'), this.depth + 2, 0);
        this.setBlend(0, 16, 10, 12, 1);
        break;
      case 'sandstorm':
        this.sand = { xOffset: 0, yOffset: 0, wave: 8, waveCounter: 0 };
        this.tiles = new BlendedTiles(this.scene, TEX('sandstorm'), this.depth + 2);
        this.setBlend(0, 16, 16, 2, 0);
        this.swirls = SWIRL_DELAYS.map((delay, i) => ({
          images: [this.blendImage(TEX('sandstorm_swirl'), this.depth + 3, Phaser.BlendModes.MULTIPLY), this.blendImage(TEX('sandstorm_swirl'), this.depth + 3.01, Phaser.BlendModes.ADD)],
          x0: i * 48 + 24, delay, y: 208, radius: 8, wave: (i * 51) & 0xff, radiusCounter: 0,
        }));
        break;
      case 'clouds': {
        this.setBlend(0, 16, 12, 8, 1);
        this.clouds = data.cloudCoords.map(([x, y]) => ({
          images: [this.blendImage(TEX('cloud'), DEPTH.ground + 1, Phaser.BlendModes.MULTIPLY), this.blendImage(TEX('cloud'), DEPTH.ground + 1.01, Phaser.BlendModes.ADD)],
          x: x * 16 + 8, y: y * 16 + 8, toggle: 0,
        }));
        break;
      }
      case 'drought':
        this.drought = { state: 0, timer: 0, stage: 0 };
        this.colorStepDelay = 0;
        break;
      default:
        break;
    }
  }

  /** Pone un dibujo mezclado con lo de debajo. */
  private blendImage(texture: string, depth: number, blend: Phaser.BlendModes): Phaser.GameObjects.Image {
    return this.scene.add.image(-100, -100, texture).setScrollFactor(0).setDepth(depth).setBlendMode(blend);
  }

  /** Empieza a cambiar la mezcla hasta esos pesos. */
  private setBlend(eva: number, evb: number, targetEva: number, targetEvb: number, delay: number): void {
    this.eva = eva;
    this.evb = evb;
    this.targetEva = targetEva;
    this.targetEvb = targetEvb;
    this.blendDelay = delay;
    this.blendTimer = 0;
  }

  /** Weather_UpdateBlend: un paso de EVA y EVB hacia su objetivo cada `blendDelay` + 1 fotogramas. */
  private updateBlend(): void {
    if (this.eva === this.targetEva && this.evb === this.targetEvb) return;
    if (++this.blendTimer <= this.blendDelay) return;
    this.blendTimer = 0;
    this.eva += Math.sign(this.targetEva - this.eva);
    this.evb += Math.sign(this.targetEvb - this.evb);
  }

  /** Quita las gotas. */
  private clearRain(): void {
    for (const d of this.drops) d.sprite.destroy();
    this.drops = [];
    this.visibleRain = 0;
  }

  /** Quita los copos, la niebla, las nubes y lo demás. */
  private clearOthers(): void {
    for (const f of this.flakes) f.sprite.destroy();
    this.flakes = [];
    this.tiles?.destroy();
    this.tiles = null;
    for (const s of this.swirls) for (const i of s.images) i.destroy();
    this.swirls = [];
    for (const b of this.bubbles) b.sprite.destroy();
    this.bubbles = [];
    for (const c of this.clouds) for (const i of c.images) i.destroy();
    this.clouds = [];
  }

  /** gSpriteCoordOffsetX/Y: lo que se suma a una posición del mundo para llevarla a la pantalla. */
  private offset(): { x: number; y: number } {
    const cam = this.scene.cameras.main;
    return { x: -Math.round(cam.scrollX), y: -Math.round(cam.scrollY) };
  }

  // ------------------------------------------------------------------ lluvia

  /** Crea las gotas de lluvia. */
  private createRain(): void {
    for (let i = 0; i < MAX_RAIN; i++) {
      const sprite = this.scene.add.image(0, 0, TEX('rain'), 0).setScrollFactor(0).setDepth(this.depth + 1).setVisible(false);
      const drop: RainDrop = { sprite, random: (i * 145) % 600, posX: 0, posY: 0, counter: 0, state: 0, active: false, waiting: false, worldX: 0, worldY: 0, anim: 0, animTimer: 0 };
      this.startFall(drop);
      // InitRainSpriteMovement(sprite, i * 9).
      const [n, wait] = RAIN_FALL[this.isDownpour ? 1 : 0];
      const val = i * 9;
      const advance = Math.floor(val / (wait + n));
      const frameVal = val % (wait + n);
      for (let k = 0; k < advance; k++) this.startFall(drop);
      if (frameVal < n) {
        for (let k = 0; k < frameVal; k++) this.updateDrop(drop, { x: 0, y: 0 });
        drop.waiting = false;
      } else {
        drop.counter = frameVal - n;
        drop.waiting = true;
      }
      sprite.setVisible(false);
      this.drops.push(drop);
    }
  }

  /** StartRainSpriteFall: una casilla al azar de la pantalla y se "rebobina" lo que tarda en caer. */
  private startFall(d: RainDrop): void {
    if (d.random === 0) d.random = 361;
    d.random = ((isoRandomize(d.random) & 0x7fff0000) >>> 16) % 600;
    const down = this.isDownpour ? 1 : 0;
    const n = RAIN_FALL[down][0];
    const [mx, my] = RAIN_MOVE[down];
    d.posX = ((d.random % 30) << 7) - mx * n;
    d.posY = (Math.floor(d.random / 30) << 7) - my * n;
    d.state = 0;
    d.counter = n;
    d.anim = 0;
    d.sprite.setFrame(0);
  }

  /** UpdateRainSprite. */
  private updateDrop(d: RainDrop, offset: { x: number; y: number }): void {
    const down = this.isDownpour ? 1 : 0;
    if (d.state === 0) {
      const [mx, my] = RAIN_MOVE[down];
      d.posX = s16(d.posX + mx);
      d.posY = s16(d.posY + my);
      const x = d.posX >> 4;
      const y = d.posY >> 4;
      d.sprite.setPosition(x, y);
      d.sprite.setVisible(d.active && x >= -8 && x <= SCREEN_WIDTH + 8 && y >= -16 && y <= SCREEN_HEIGHT + 16);
      if (--d.counter === 0) {
        d.state = 1;
        d.anim = 0;
        d.animTimer = RAIN_SPLASH[down][0]?.[1] ?? 0;
        d.sprite.setFrame(RAIN_SPLASH[down][0]?.[0] ?? 1);
        d.worldX = x - offset.x;
        d.worldY = y - offset.y;
      }
      return;
    }
    // Salpicando, anclada al mapa.
    d.sprite.setPosition(d.worldX + offset.x, d.worldY + offset.y);
    if (--d.animTimer > 0) return;
    const steps = RAIN_SPLASH[down];
    d.anim++;
    const next = steps[d.anim];
    if (next) {
      d.sprite.setFrame(next[0]);
      d.animTimer = next[1];
      return;
    }
    d.sprite.setVisible(false);
    this.startFall(d);
  }

  /** Un fotograma de lluvia. */
  private stepRain(offset: { x: number; y: number }): void {
    // UpdateVisibleRainSprites: una gota más (o menos) cada `rainVisibleDelay` + 1 fotogramas.
    if (this.visibleRain !== this.targetRain && ++this.rainVisibleCounter > this.rainVisibleDelay) {
      this.rainVisibleCounter = 0;
      if (this.visibleRain < this.targetRain) {
        const d = this.drops[this.visibleRain++];
        if (d) d.active = true;
      } else {
        const d = this.drops[--this.visibleRain];
        if (d) {
          d.active = false;
          d.sprite.setVisible(false);
        }
      }
    }
    for (const d of this.drops) {
      if (d.waiting) {
        // WaitRainSprite.
        if (d.counter === 0) {
          this.startFall(d);
          d.waiting = false;
        } else d.counter--;
        continue;
      }
      this.updateDrop(d, offset);
    }
  }

  /** Thunderstorm_Main: ciclos de uno o dos relámpagos cortos y quizá uno largo; el trueno en el último. */
  private stepThunder(): void {
    const t = this.thunder;
    if (!t) return;
    if (t.seTimer !== null) {
      if (t.seTimer === 0) {
        this.playSound(Math.random() < 0.5 ? 'se_thunder' : 'se_thunder2');
        t.seTimer = null;
      } else t.seTimer--;
    }
    const enqueue = (wait: number): void => {
      if (t.seTimer === null) t.seTimer = Math.floor(Math.random() * wait);
    };
    const rnd = (n: number): number => Math.floor(Math.random() * n);
    switch (t.state) {
      case 'init':
        if (this.colorIndex === this.targetColorIndex) t.state = 'cycle1';
        break;
      case 'new':
        t.timer = rnd(360) + 360;
        t.state = 'wait';
        break;
      case 'wait':
        if (--t.timer <= 0) t.state = 'cycle1';
        break;
      case 'cycle1':
        t.longBolt = rnd(2) === 1;
        t.shortBolts = rnd(2) + 1;
        t.state = 'short';
        break;
      case 'short':
        this.setColorIndex(19);
        if (!t.longBolt && t.shortBolts === 1) enqueue(20);
        t.timer = rnd(3) + 6;
        t.state = 'tryNew';
        break;
      case 'tryNew':
        if (--t.timer <= 0) {
          this.setColorIndex(3);
          if (--t.shortBolts !== 0) {
            t.timer = rnd(16) + 60;
            t.state = 'waitShort';
          } else t.state = t.longBolt ? 'initLong' : 'new';
        }
        break;
      case 'waitShort':
        if (--t.timer <= 0) t.state = 'short';
        break;
      case 'initLong':
        t.timer = rnd(16) + 60;
        t.state = 'waitLong';
        break;
      case 'waitLong':
        if (--t.timer <= 0) {
          enqueue(100);
          this.setColorIndex(19);
          t.timer = rnd(16) + 30;
          t.state = 'fadeLong';
        }
        break;
      case 'fadeLong':
        if (--t.timer <= 0) {
          // ApplyWeatherColorMapIfIdle_Gradual(19, 3, 5).
          this.gradual = { to: 3, delay: 5, timer: 0 };
          t.state = 'endLong';
        }
        break;
      case 'endLong':
        if (!this.gradual) t.state = 'new';
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------------ nieve

  /** Un fotograma de nieve. */
  private stepSnow(offset: { x: number; y: number }): void {
    // UpdateVisibleSnowflakeSprites: un copo más cada 37 fotogramas hasta 16.
    if (this.flakes.length < 16 && ++this.snowCounter > 36) {
      this.snowCounter = 0;
      const id = this.flakes.length;
      const sprite = this.scene.add.image(0, 0, TEX(Math.random() < 0.5 ? 'snow0' : 'snow1')).setOrigin(0).setScrollFactor(0).setDepth(this.depth + 1);
      const rand = Math.floor(Math.random() * 0x10000);
      const screenX = ((id * 5) & 7) * 30 + Math.floor(Math.random() * 30);
      // InitSnowflakeSpriteMovement: en coordenadas del mundo (coordOffsetEnabled), arriba de la pantalla.
      const y = -3 - offset.y;
      this.flakes.push({ sprite, x: screenX - offset.x, posY: s16(y * 128), deltaY: (rand & 3) * 5 + 64, wave: 0, waveDelta: (rand & 3) === 0 ? 2 : 1 });
    }
    for (const f of this.flakes) {
      // UpdateSnowflakeSprite: cae, ondula (gSineTable / 64) y da la vuelta por los lados; la Y del OAM es de 8 bits.
      f.posY = s16(f.posY + f.deltaY);
      f.wave = (f.wave + f.waveDelta) & 0xff;
      let sx = (f.x + offset.x) & 0x1ff;
      if (sx & 0x100) sx |= -0x100;
      if (sx < -3) f.x = 242 - offset.x;
      else if (sx > 242) f.x = -3 - offset.x;
      const x = f.x + offset.x + Math.trunc(sin(f.wave) / 64);
      let y = ((f.posY >> 7) + offset.y) & 0xff;
      if (y >= 256 - 8) y -= 256;
      f.sprite.setPosition(x, y);
    }
  }

  // ------------------------------------------------------------------ mosaicos

  /** Un fotograma de lo que cubre toda la pantalla: niebla, ceniza, arena… */
  private stepTiles(offset: { x: number; y: number }): void {
    const tiles = this.tiles;
    if (!tiles) return;
    switch (this.kind === 'abnormal' ? this.abnormal.current : this.kind) {
      case 'fog_horizontal':
      case 'underwater':
      case 'bubbles': {
        // FogHorizontal_Main: 1 píxel a la izquierda cada 4 fotogramas, anclada al mapa.
        if (++this.fog.counter > 3) {
          this.fog.counter = 0;
          this.fog.offset++;
        }
        tiles.set((offset.x - this.fog.offset) & 0xff, offset.y & 0xff, this.eva, this.evb);
        break;
      }
      case 'fog_diagonal': {
        if (++this.fog.xCounter > 2) {
          this.fog.xOffset++;
          this.fog.xCounter = 0;
        }
        if (++this.fog.yCounter > 4) {
          this.fog.yOffset++;
          this.fog.yCounter = 0;
        }
        tiles.set((offset.x - this.fog.xOffset) & 0xff, offset.y + this.fog.yOffset, this.eva, this.evb);
        break;
      }
      case 'ash': {
        // Ash_Main / UpdateAshSprite: baja 1 píxel cada 6 fotogramas; los dos dibujos se alternan cada 60.
        if (++this.ash.counter > 5) {
          this.ash.counter = 0;
          this.ash.offset++;
        }
        let base = offset.x & 0x1ff;
        while (base >= SCREEN_WIDTH) base -= SCREEN_WIDTH;
        tiles.setFrame(Math.floor(this.frame / 60) % 2);
        tiles.set(base, offset.y + this.ash.offset - 32, this.eva, this.evb);
        break;
      }
      case 'sandstorm': {
        // UpdateSandstormWaveIndex / Movement: el viento ondula con gSineTable.
        if (this.sand.waveCounter++ > 4) {
          this.sand.wave++;
          this.sand.waveCounter = 0;
        }
        if (this.sand.wave >= 0x80 - 0x20) this.sand.wave = 0x20;
        this.sand.xOffset = s16(this.sand.xOffset - sin(this.sand.wave) * 4);
        this.sand.yOffset = s16(this.sand.yOffset - sin(this.sand.wave));
        tiles.set((offset.x + (this.sand.xOffset >> 8)) & 0xff, offset.y + (this.sand.yOffset >> 8), this.eva, this.evb);
        this.stepSwirls();
        break;
      }
      default:
        break;
    }
  }

  /** UpdateSandstormSwirlSprite: los remolinos suben girando y se abren. */
  private stepSwirls(): void {
    const keep = Math.round((Math.min(16, this.evb) / 16) * 255);
    for (const s of this.swirls) {
      if (s.delay >= 0) {
        s.delay--;
        for (const i of s.images) i.setVisible(false);
        continue;
      }
      if (--s.y < -48) {
        s.y = SCREEN_HEIGHT + 48;
        s.radius = 4;
      }
      const x = s.x0 + ((s.radius * sin(s.wave)) >> 8);
      const y = s.y + ((s.radius * sin(s.wave + 0x40)) >> 8);
      s.wave = (s.wave + 10) & 0xff;
      if (++s.radiusCounter > 8) {
        s.radiusCounter = 0;
        s.radius++;
      }
      const [mul, add] = s.images;
      mul?.setPosition(x, y).setTintFill((keep << 16) | (keep << 8) | keep).setVisible(this.evb < 16);
      add?.setPosition(x, y).setAlpha(Math.min(16, this.eva) / 16).setVisible(true);
    }
  }

  // ------------------------------------------------------------------ burbujas y nubes

  /** Un fotograma de las burbujas de bajo el agua. */
  private stepBubbles(offset: { x: number; y: number }): void {
    if (++this.bubbleDelayCounter > (BUBBLE_DELAYS[this.bubbleDelayIndex] ?? 0)) {
      this.bubbleDelayCounter = 0;
      if (++this.bubbleDelayIndex > BUBBLE_DELAYS.length - 1) this.bubbleDelayIndex = 0;
      const [bx, by] = BUBBLE_COORDS[this.bubbleCoordIndex] ?? [0, 0];
      if (++this.bubbleCoordIndex > BUBBLE_COORDS.length - 1) this.bubbleCoordIndex = 0;
      const sprite = this.scene.add.image(0, 0, TEX('bubble'), 0).setScrollFactor(0).setDepth(this.depth + 1);
      this.bubbles.push({ sprite, x: bx, y: by - offset.y, x2: 0, dir: 0, scroll: 0, counter: 0 });
    }
    this.bubbles = this.bubbles.filter((b) => {
      // UpdateBubbleSprite: va y viene 5 píxeles, sube 3 por fotograma y desaparece a los 120.
      b.scroll += 2;
      if (b.scroll > 8) {
        b.scroll = 0;
        if (b.dir === 0) {
          if (++b.x2 > 4) b.dir = 1;
        } else if (--b.x2 <= 0) b.dir = 0;
      }
      b.y -= 3;
      b.sprite.setFrame(b.counter < 16 ? 0 : 1);
      b.sprite.setPosition(b.x + b.x2 + offset.x, b.y + offset.y);
      if (++b.counter >= 120) {
        b.sprite.destroy();
        return false;
      }
      return true;
    });
  }

  /** Un fotograma de las sombras de las nubes. */
  private stepClouds(offset: { x: number; y: number }): void {
    const keep = Math.round((Math.min(16, this.evb) / 16) * 255);
    for (const c of this.clouds) {
      // UpdateCloudSprite: 1 píxel a la izquierda cada 2 fotogramas.
      c.toggle = (c.toggle + 1) & 1;
      if (c.toggle) c.x--;
      const [mul, add] = c.images;
      mul?.setPosition(c.x + offset.x, c.y + offset.y).setTintFill((keep << 16) | (keep << 8) | keep).setVisible(this.evb < 16);
      add?.setPosition(c.x + offset.x, c.y + offset.y).setAlpha(Math.min(16, this.eva) / 16);
    }
  }

  // ------------------------------------------------------------------ color

  /** ApplyWeatherColorMapIfIdle: cambia ya la paleta (los relámpagos). */
  private setColorIndex(index: number): void {
    this.colorIndex = index;
    this.gradual = null;
  }

  /** UpdateWeatherColorMap: un paso hacia el índice objetivo cada `colorStepDelay` fotogramas; y la sequía. */
  private stepColor(): void {
    if (this.gradual) {
      if (++this.gradual.timer >= this.gradual.delay) {
        this.gradual.timer = 0;
        this.colorIndex += Math.sign(this.gradual.to - this.colorIndex);
        if (this.colorIndex === this.gradual.to) this.gradual = null;
      }
      return;
    }
    const kind = this.kind === 'abnormal' ? this.abnormal.current : this.kind;
    if (kind === 'drought') {
      // DroughtStateRun: sube por las seis etapas y luego late con gSineTable entre la 2 y la 5.
      const d = this.drought;
      if (d.state === 0) {
        if (++d.timer > 5) {
          d.timer = 0;
          this.colorIndex = -(d.stage++ + 1);
          if (d.stage > 5) {
            d.state = 1;
            d.timer = 60;
          }
        }
      } else {
        d.timer = (d.timer + 3) & 0x7f;
        d.stage = ((sin(d.timer) - 1) >> 6) + 2;
        this.colorIndex = -(d.stage + 1);
      }
      return;
    }
    if (this.colorIndex === this.targetColorIndex) return;
    if (++this.colorStepTimer < this.colorStepDelay) return;
    this.colorStepTimer = 0;
    this.colorIndex += Math.sign(this.targetColorIndex - this.colorIndex);
  }

  /** La tabla de color de ahora. */
  private drawColor(): void {
    this.colors.setIndex(this.visible ? this.hold?.index ?? this.colorIndex : 0);
  }

  /** Tiempo anormal (Task_DoAbnormalWeather): cada 600 fotogramas, de aguacero a sequía y al revés. */
  private stepAbnormal(): void {
    if (this.kind !== 'abnormal') return;
    if (--this.abnormal.delay > 0) return;
    this.abnormal.delay = 600;
    const next: Kind = this.abnormal.current === 'downpour' ? 'drought' : 'downpour';
    this.abnormal.current = next;
    this.playRain(next);
    if (next === 'drought') {
      // El aguacero se va (las gotas se apagan poco a poco) y empieza la sequía.
      this.targetRain = 0;
      this.thunder = null;
      this.gradual = null;
      this.drought = { state: 0, timer: 0, stage: 0 };
    } else {
      this.isDownpour = true;
      this.targetRain = 24;
      this.rainVisibleDelay = 4;
      this.targetColorIndex = 3;
      this.colorIndex = 0;
      if (this.drops.length === 0) this.createRain();
      this.thunder = { state: 'init', timer: 0, longBolt: false, shortBolts: 0, seTimer: null };
    }
  }

  /** Llamar en cada fotograma: avanza la simulación a 60 fotogramas por segundo. */
  update(delta: number): void {
    if (!this.data) return;
    this.accumulator = Math.min(this.accumulator + delta, FRAME_MS * 8);
    while (this.accumulator >= FRAME_MS) {
      this.accumulator -= FRAME_MS;
      this.tick();
    }
    this.drawColor();
  }

  /** Un fotograma del clima. */
  private tick(): void {
    this.frame++;
    const offset = this.offset();
    this.stepAbnormal();
    this.updateBlend();
    this.stepColor();
    if (this.hold && --this.hold.frames <= 0) this.hold = null;
    if (this.drops.length > 0) this.stepRain(offset);
    this.stepThunder();
    const kind = this.kind === 'abnormal' ? this.abnormal.current : this.kind;
    if (kind === 'snow') this.stepSnow(offset);
    this.stepTiles(offset);
    if (kind === 'bubbles') this.stepBubbles(offset);
    if (kind === 'clouds') this.stepClouds(offset);
    if (this.drops.length > 0 && this.targetRain === 0 && this.visibleRain === 0) this.clearRain();
    if (!this.visible) {
      this.tiles?.setVisible(false);
      for (const d of this.drops) d.sprite.setVisible(false);
    }
  }

  /** Muestra u oculta el clima (la ceniza que parpadea al irse en el teleférico). */
  setVisible(visible: boolean): void {
    this.visible = visible;
    this.tiles?.setVisible(visible);
    for (const d of this.drops) if (!visible) d.sprite.setVisible(false);
    for (const f of this.flakes) f.sprite.setVisible(visible);
  }

  /** Quita el clima. */
  destroy(): void {
    this.clearRain();
    this.clearOthers();
    this.colors.destroy();
  }
}

/** sBubbleStartDelays y sBubbleStartCoords. */
const BUBBLE_DELAYS = [40, 90, 60, 90, 2, 60, 40, 30] as const;
const BUBBLE_COORDS = [[120, 160], [376, 160], [40, 140], [296, 140], [180, 130], [436, 130], [60, 160], [436, 160], [220, 180], [476, 180], [10, 90], [266, 90], [256, 160]] as const;
/** sSwirlEntranceDelays. */
const SWIRL_DELAYS = [0, 120, 80, 160, 40] as const;
