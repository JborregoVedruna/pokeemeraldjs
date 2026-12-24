import Phaser from 'phaser';
import { rawText, type IAudioPort } from '@pokejs/core';
import type { PadButton } from '../input/VirtualPad';
import { runFrames } from '../menus/frameScreen';
import { MENU_DEPTH, type MenuContext } from '../menus/ui';
import type { MachineMeta } from './GbaMachine';
import { SCREEN_H, SCREEN_W, newScreen } from './GbaPpu';
import type { GbaFontId } from './GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from './GbaText';
import { KEYS, ScreenMachine, type ScreenSounds, type ScreenText } from './ScreenMachine';
import { inflate } from './inflate';

/** Lo que sabe el pipeline de sus pantallas compiladas, además de lo de cualquier motor. */
interface ScreenMeta extends MachineMeta {
  /** La clave de cada texto que piden, por su número. */
  readonly texts?: readonly string[];
}

export interface PlayScreenOptions {
  /** Carpeta de assets/ con engine.js, engine.bin y engine.json. */
  readonly engine: string;
  readonly screen: number;
  /** Los colores de cada texto, por el color de ventana que pide el original. */
  readonly colors?: Readonly<Record<number, TextColors>>;
  readonly font?: GbaFontId;
}

const machines = new Map<string, Promise<{ machine: ScreenMachine; texts: readonly string[] } | null>>();

/** Prepara las pantallas compiladas del juego y sus textos; `null` si no se han extraído. */
const loadScreens = async (ctx: MenuContext, engine: string): Promise<{ machine: ScreenMachine; texts: readonly string[] } | null> => {
  const { cache, load } = ctx.scene;
  const key = (part: string): string => `${engine}:${part}`;
  await ctx.load(() => {
    load.text(key('code'), ctx.asset(`${engine}/engine.js`));
    load.binary(key('image'), ctx.asset(`${engine}/engine.bin`));
    load.json(key('meta'), ctx.asset(`${engine}/engine.json`));
  });
  const code = cache.text.get(key('code')) as string | undefined;
  const image = cache.binary.get(key('image')) as ArrayBuffer | undefined;
  const meta = cache.json.get(key('meta')) as ScreenMeta | undefined;
  if (!code || !image || !meta) return null;
  const machine = new ScreenMachine(code, await inflate(image), meta);
  cache.text.remove(key('code'));
  cache.binary.remove(key('image'));
  return { machine, texts: meta.texts ?? [] };
};

/** Lo que suena, por el puerto de audio. */
const soundsOf = (audio: IAudioPort | null): ScreenSounds => {
  let cries = 0;
  let started = 0;
  let quietAt = 0;
  return {
    play: (song, pan) => {
      started = performance.now();
      audio?.playSound(song, { pan });
    },
    pan: (pan) => audio?.panSounds?.(pan),
    playing: () => (audio?.soundsPlaying?.() ?? false) || performance.now() - started < 60,
    stop: () => audio?.stopSound?.(),
    cry: (species) => {
      if (!audio) return;
      cries++;
      void audio.playCry(species).finally(() => cries--);
    },
    crying: () => cries > 0,
    music: (song) => audio?.playMusic(song),
    fadeMusic: (frames) => {
      const ms = (frames * 1000) / 60;
      quietAt = performance.now() + ms;
      audio?.stopMusic(ms);
    },
    musicStopped: () => performance.now() >= quietAt,
  };
};

/**
 * Enseña una pantalla entera del original compilada por el pipeline (ScreenMachine) hasta que acaba, y devuelve cómo. Los
 * textos los escribe con la fuente del juego. Null si no la hay.
 */
export const playScreen = async (ctx: MenuContext, o: PlayScreenOptions): Promise<number | null> => {
  const { scene } = ctx;
  if (!machines.has(o.engine)) machines.set(o.engine, loadScreens(ctx, o.engine).catch((error: unknown) => (console.warn(`No se han podido cargar las pantallas de ${o.engine}`, error), null)));
  const loaded = await machines.get(o.engine);
  if (!loaded) return null;
  const { machine, texts } = loaded;
  const key = `${o.engine}:screen`;
  const texture = scene.textures.exists(key) ? (scene.textures.get(key) as Phaser.Textures.CanvasTexture) : scene.textures.createCanvas(key, SCREEN_W, SCREEN_H);
  if (!texture) return null;
  const pixels = newScreen();
  const data = texture.context.createImageData(SCREEN_W, SCREEN_H);
  const bytes = new Uint8ClampedArray(pixels.buffer);
  const image = scene.add.image(0, 0, key).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH + 40).setVisible(false);
  let lines: GbaText[] = [];
  let shown: readonly ScreenText[] = [];
  let dirty = false;
  const onRender = (): void => {
    if (!dirty) return;
    dirty = false;
    machine.render(pixels);
    data.data.set(bytes);
    texture.context.putImageData(data, 0, 0);
    texture.refresh();
    image.setVisible(true);
    if (shown !== machine.texts) {
      shown = machine.texts;
      for (const l of lines) l.destroy();
      // Tal cual, con sus líneas en blanco: las del principio colocan lo demás.
      lines = shown.map((t) => new GbaText(scene, t.x, t.y, rawText(texts[t.text] ?? '') ?? '', { font: o.font ?? 'normal', colors: o.colors?.[t.color] ?? TEXT_COLORS.white }).setDepth(MENU_DEPTH + 41).setScrollFactor(0));
    }
    for (const l of lines) l.setAlpha(machine.textLight);
  };
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, onRender);
  try {
    machine.open(o.screen, soundsOf(ctx.audio), Math.floor(Math.random() * 0x10000));
    const buttons = Object.entries(KEYS) as [PadButton, number][];
    return await runFrames(ctx, (b) => {
      let pressed = 0;
      let held = 0;
      for (const [button, bit] of buttons) {
        if (b.new(button)) pressed |= bit;
        if (b.held(button)) held |= bit;
      }
      dirty = true;
      return machine.frame(pressed, held) || undefined;
    });
  } finally {
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, onRender);
    for (const l of lines) l.destroy();
    image.destroy();
  }
};
