import Phaser from 'phaser';
import type { BattleCatalog, EvolutionView, IAudioPort, PokemonData } from '@pokejs/core';
import { DEPTH, REGISTRY_KEYS, SCENE_KEYS } from '../constants';
import { BATTLE_IMAGES, BATTLE_UI_KEY } from '../battle/BattleHud';
import { BattleText } from '../battle/BattleText';
import { BattleWindows } from '../battle/BattleWindows';
import { backgroundOffsets, backgroundPalettes, cycleSizes, fadeFrames, fadeLevel, SPARKLE_PHASES, type SparklePhase, type SparklePose } from '../battle/evolutionEffects';
import { animateFront } from '../battle/MonAnimation';
import { enterHelp } from '../help/enterHelp';
import { bindKeys } from '../input/KeyMap';
import type { PadButton, VirtualPad } from '../input/VirtualPad';
import { everyFrame, wait } from '../menus/screenFx';
import { lookSpecies } from '../menus/ui';
import { MENU_BLOCKING_KEY } from './MenuScene';

const DATA_KEY = 'evolution:data';
const LAYERS = ['inner', 'outer'] as const;
const CANVAS_KEY = 'evolution:bg';
/** Lo que se ve del fondo: por encima del cuadro de texto. */
const [WIDTH, HEIGHT] = [240, 112];

interface EvolutionData {
  readonly intro: readonly number[];
  readonly palettes: readonly (readonly number[])[];
  readonly stages: readonly (readonly number[])[];
}

/** Un Pokémon con su silueta blanca encima. */
interface Actor {
  readonly species: string;
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly white: Phaser.GameObjects.Sprite;
}

export interface EvolutionSceneData {
  readonly view: EvolutionView;
  readonly done: (evolved: boolean) => void;
}

/**
 * Escena de evolución (evolution_scene.c): en el fondo y con el cuadro de texto del combate. El Pokémon se vuelve blanco
 * entre destellos, su silueta y la de su evolución se alternan cada vez más deprisa (B la para) y aparece el nuevo. Se
 * queda abierta para la felicitación y los movimientos que aprenda, hasta `close`.
 */
export class EvolutionScene extends Phaser.Scene {
  private windows: BattleWindows | null = null;
  private readonly text = new BattleText(this, () => this.windows);
  private cover: Phaser.GameObjects.Rectangle | null = null;
  private stage: Phaser.GameObjects.GameObject[] = [];
  private keys: ReturnType<typeof bindKeys> | null = null;
  private pad: VirtualPad | null = null;
  private hidden = false;
  private closing = false;

  constructor() {
    super({ key: SCENE_KEYS.evolution });
  }

  /** Monta la escena y la empieza. */
  create({ view, done }: EvolutionSceneData): void {
    const base = this.registry.get(REGISTRY_KEYS.assetsBaseUrl) as string | undefined;
    if (base) this.load.setBaseURL(base.endsWith('/') ? base : `${base}/`);
    this.cameras.main.roundPixels = true;
    this.hidden = false;
    this.closing = false;
    this.windows = null;
    this.stage = [];
    const blocked = this.registry.get(MENU_BLOCKING_KEY) as boolean | undefined;
    this.registry.set(MENU_BLOCKING_KEY, true);
    this.cover = this.add.rectangle(0, 0, 240, 160, 0).setOrigin(0).setDepth(DEPTH.ui + 100).setAlpha(0);
    const press = (button: PadButton): void => {
      if (this.hidden || this.windows?.handle(button)) return;
      if (button === 'a' || button === 'b') this.text.advance();
    };
    enterHelp(this, { place: () => null, aside: () => this.hidden });
    this.keys = bindKeys(this, press);
    this.pad = (this.registry.get(REGISTRY_KEYS.pad) as VirtualPad | undefined) ?? null;
    const stopPad = this.pad?.onPress(press);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      stopPad?.();
      this.registry.set(MENU_BLOCKING_KEY, blocked ?? false);
    });
    this.run(view).then(done, (e: unknown) => {
      console.error('[evolución]', e);
      done(true);
    });
  }

  /** Mensaje (o pregunta SÍ/NO) en el cuadro de la escena; `press`, si espera al botón. */
  async say(pages: readonly string[], ask: boolean, press: boolean): Promise<boolean> {
    if (ask) return this.text.ask(pages);
    await this.text.say(pages, press ? 'press' : 'auto');
    return true;
  }

  /** Se aparta mientras hay otra pantalla encima (la ficha, para olvidar un movimiento). */
  async aside<T>(fn: () => Promise<T>): Promise<T> {
    this.hidden = true;
    this.cameras.main.setVisible(false);
    try {
      return await fn();
    } finally {
      this.hidden = false;
      this.cameras.main.setVisible(true);
      this.registry.set(MENU_BLOCKING_KEY, true);
    }
  }

  /** Fundido a negro y vuelta a lo que hubiera debajo. */
  async close(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    await this.fade((level) => this.cover?.setAlpha(level / 16));
    for (const o of this.stage) o.destroy();
    this.children.list.filter((o) => o !== this.cover).forEach((o) => (o as unknown as { setVisible?(v: boolean): void }).setVisible?.(false));
    await this.fade((level) => this.cover?.setAlpha(1 - level / 16));
    await new Promise<void>((resolve) => {
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => setTimeout(resolve, 0));
      this.scene.stop();
    });
  }

  // ------------------------------------------------------------ la escena

  /** La evolución de principio a fin. Devuelve si no se ha parado con B. */
  private async run(view: EvolutionView): Promise<boolean> {
    const audio = (this.registry.get(REGISTRY_KEYS.audio) as IAudioPort | undefined) ?? null;
    await Promise.all([this.loadAll(view), this.fade((level) => this.cover?.setAlpha(level / 16))]);
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      this.stage.push(o);
      return o;
    };
    audio?.stopMusic(0);
    add(this.add.rectangle(0, 0, 240, 160, 0).setOrigin(0).setDepth(-12));
    // gBattle_BG3_X = 256: la mitad del fondo sin plataformas.
    add(this.add.image(-256, 0, 'battle:env_slide_plain').setOrigin(0).setDepth(-11));
    const dark = add(this.add.rectangle(0, 0, 240, 160, 0).setOrigin(0).setDepth(-10).setAlpha(0));
    const flash = add(this.add.rectangle(0, 0, 240, 160, 0xffffff).setOrigin(0).setDepth(-8).setAlpha(0));
    this.windows = new BattleWindows(this, DEPTH.ui);
    this.windows.setMessage('');
    const before = this.actor(view.mon);
    const after = this.actor({ ...view.mon, speciesId: view.into as PokemonData['speciesId'] });
    after.sprite.setVisible(false);
    await this.fade((level) => this.cover?.setAlpha(1 - level / 16));

    await this.text.say(view.text, 'auto');
    await this.greet(before, audio);
    if (view.music.intro) await audio?.playFanfare(view.music.intro);
    if (view.music.loop) audio?.playMusic(view.music.loop);
    await this.fade((level) => dark.setAlpha(level / 16), 4);

    const background = this.moveBackground();
    audio?.playSound('se_m_mega_kick');
    void this.fade((level) => before.white.setAlpha(level / 16), 10);
    before.white.setVisible(true);
    await this.sparkles('spiral');
    audio?.playSound('se_m_bubble_beam2');
    await this.sparkles('arc');

    if (!(await this.cycle(before, after, view.canStop))) {
      background.stop();
      audio?.stopMusic(0);
      dark.setAlpha(0);
      await this.fade((level) => {
        flash.setAlpha(1 - level / 16);
        before.white.setAlpha(1 - level / 16);
      });
      await this.greet(before, audio);
      return false;
    }
    audio?.playSound('se_shiny');
    await this.sparkles('circle');
    audio?.playSound('se_m_petal_dance');
    // Todo menos el Pokémon y el cuadro se va a blanco; a los 32 fotogramas vuelve, ya con sus colores.
    void this.fade((level) => flash.setAlpha(level / 16));
    void wait(this, 32).then(() => this.fade((level) => {
      flash.setAlpha(1 - level / 16);
      after.white.setAlpha(1 - level / 16);
    }));
    await this.sparkles('spray');
    background.stop();
    audio?.stopMusic(0);
    await this.fade((level) => dark.setAlpha(1 - level / 16));
    await this.greet(after, audio);
    return true;
  }

  /** Su animación y su grito (EvoScene_DoMonAnimAndCry). */
  private async greet(actor: Actor, audio: IAudioPort | null): Promise<void> {
    actor.white.setVisible(false);
    await Promise.all([animateFront(this, actor.sprite, actor.species).done, audio?.playCry(actor.species)]);
  }

  /** Las dos siluetas crecen y encogen a la vez; false si se para con B. */
  private async cycle(before: Actor, after: Actor, canStop: boolean): Promise<boolean> {
    const sizes = cycleSizes();
    let stopped = false;
    for (const a of [before, after]) {
      a.sprite.setVisible(true);
      a.white.setVisible(true).setAlpha(1);
    }
    const scale = (a: Actor, value: number): void => {
      a.sprite.setScale(value / 256);
      a.white.setScale(value / 256);
    };
    scale(after, 16);
    await everyFrame(this, () => {
      const next = sizes.next();
      stopped ||= canStop && this.held('b');
      if (next.done || stopped) return true;
      scale(before, next.value.before);
      scale(after, next.value.after);
      return false;
    }).done;
    const [stays, leaves] = stopped ? [before, after] : [after, before];
    scale(stays, 256);
    leaves.sprite.setVisible(false);
    leaves.white.setVisible(false);
    return !stopped;
  }

  /** ¿Está pulsado ese botón? */
  private held(button: PadButton): boolean {
    return (this.keys?.isDown(button) ?? false) || (this.pad?.isDown(button) ?? false);
  }

  /** Una fase de destellos: resuelve cuando acaba la fase (los que queden terminan solos). */
  private sparkles(phase: SparklePhase): Promise<void> {
    const { frames, at } = SPARKLE_PHASES[phase];
    let alive: { readonly image: Phaser.GameObjects.Image; readonly path: Generator<SparklePose> }[] = [];
    return new Promise((resolve) => {
      everyFrame(this, (t) => {
        if (t < frames) for (const path of at(t)) alive.push({ path, image: this.add.image(120, 88, 'evolution:sparkle').setDepth(20) });
        alive = alive.filter(({ image, path }) => {
          const next = path.next();
          if (next.done) image.destroy();
          else image.setPosition(next.value.x, next.value.y).setScale(next.value.size).setVisible(!next.value.hidden);
          return !next.done;
        });
        if (t === frames) resolve();
        return t >= frames && alive.length === 0;
      });
    });
  }

  /** El fondo azul: dos capas que giran, mezcladas a medias, con la paleta de cada momento. */
  private moveBackground(): { stop(): void } {
    const data = this.cache.json.get(DATA_KEY) as EvolutionData | undefined;
    const layers = LAYERS.map((l) => this.indexes(`evolution:bg_${l}`));
    const [inner, outer] = layers;
    if (!data || !inner || !outer) return { stop: () => undefined };
    if (this.textures.exists(CANVAS_KEY)) this.textures.remove(CANVAS_KEY);
    const canvas = this.textures.createCanvas(CANVAS_KEY, WIDTH, HEIGHT);
    if (!canvas) return { stop: () => undefined };
    const image = this.add.image(0, 0, CANVAS_KEY).setOrigin(0).setDepth(-9);
    this.stage.push(image);
    const pixels = canvas.context.createImageData(WIDTH, HEIGHT);
    const out = new Uint32Array(pixels.data.buffer);
    const palettes = backgroundPalettes(data.stages);
    const abgr = (c: number): number => (0xff000000 | ((c & 0xff) << 16) | (c & 0xff00) | (c >> 16)) >>> 0;
    const run = everyFrame(this, (frame) => {
      const next = palettes.next();
      if (next.done) return true;
      const colors = (next.value === null ? data.intro : data.palettes[next.value] ?? data.intro).map(abgr);
      const [[ix, iy], [ox, oy]] = backgroundOffsets(frame);
      for (let y = 0, i = 0; y < HEIGHT; y++)
        for (let x = 0; x < WIDTH; x++, i++) {
          const a = inner[(((y + iy) & 255) << 8) | ((x + ix) & 255)] ?? 0;
          const b = outer[(((y + oy) & 255) << 8) | ((x + ox) & 255)] ?? 0;
          const [ca = 0, cb = 0] = [colors[a], colors[b]];
          // BLDALPHA_BLEND(8, 8) donde hay de las dos; si no, la que haya.
          out[i] = a && b ? (((ca >>> 1) & 0x7f7f7f) + ((cb >>> 1) & 0x7f7f7f)) | 0xff000000 : a ? ca : b ? cb : 0xff000000;
        }
      canvas.context.putImageData(pixels, 0, 0);
      canvas.refresh();
      return false;
    });
    void run.done.then(() => image.setVisible(false));
    return { stop: () => run.stop() };
  }

  /** Los índices de color de una capa de 256×256 (en el rojo, por 16). */
  private indexes(key: string): Uint8Array | null {
    if (!this.textures.exists(key)) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(this.textures.get(key).getSourceImage() as CanvasImageSource, 0, 0);
    const { data } = context.getImageData(0, 0, 256, 256);
    return Uint8Array.from({ length: 256 * 256 }, (_, i) => (data[i * 4 + 3] ? Math.round((data[i * 4] ?? 0) / 16) : 0));
  }

  /** Su especie, con la forma que se ve, y su dibujo. */
  private look(mon: PokemonData): { readonly species: string; readonly path: string } {
    const catalog = this.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog;
    const species = lookSpecies(catalog, mon);
    return { species: species?.id ?? mon.speciesId, path: (mon.shiny ? species?.sprites.frontShiny : species?.sprites.front) ?? `pokemon/${mon.speciesId}/front.png` };
  }

  /** Pone al Pokémon en el centro. */
  private actor(mon: PokemonData): Actor {
    const { species, path } = this.look(mon);
    const sprite = this.add.sprite(120, 64, `evolution:${path}`, 0).setDepth(10);
    const white = this.add.sprite(120, 64, `evolution:${path}`, 0).setDepth(11).setTintFill(0xffffff).setAlpha(0).setVisible(false);
    this.stage.push(sprite, white);
    return { species, sprite, white };
  }

  /** BeginNormalPaletteFade: `set` recibe el nivel, de 0 a 16. */
  private fade(set: (level: number) => void, delay = 0): Promise<void> {
    return everyFrame(this, (t) => {
      set(fadeLevel(t, delay));
      return t >= fadeFrames(delay) - 1;
    }).done;
  }

  /** Carga todo lo que necesita la escena. */
  private async loadAll(view: EvolutionView): Promise<void> {
    if (!this.cache.json.exists(BATTLE_UI_KEY)) this.load.json(BATTLE_UI_KEY, '../data/battle_interface.json');
    if (!this.cache.json.exists(DATA_KEY)) this.load.json(DATA_KEY, '../data/evolution_scene.json');
    const image = (key: string, path: string): void => {
      if (!this.textures.exists(key)) this.load.image(key, path);
    };
    for (const name of [...BATTLE_IMAGES, 'env_slide_plain']) image(`battle:${name}`, `battle/${name}.png`);
    for (const l of LAYERS) image(`evolution:bg_${l}`, `evolution/bg_${l}.png`);
    image('evolution:sparkle', 'evolution/sparkle.png');
    for (const mon of [view.mon, { ...view.mon, speciesId: view.into as PokemonData['speciesId'] }]) {
      const { path } = this.look(mon);
      if (!this.textures.exists(`evolution:${path}`)) this.load.spritesheet(`evolution:${path}`, path, { frameWidth: 64, frameHeight: 64 });
    }
    if (this.load.list.size === 0) return;
    await new Promise<void>((resolve) => {
      this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      this.load.start();
    });
  }
}

/** Abre la escena encima de todo y resuelve cuando se sabe si ha evolucionado. */
export const openEvolution = (game: Phaser.Game, view: EvolutionView): Promise<boolean> =>
  new Promise((resolve) => {
    const data: EvolutionSceneData = { view, done: resolve };
    game.scene.run(SCENE_KEYS.evolution, data);
    game.scene.bringToTop(SCENE_KEYS.evolution);
  });
