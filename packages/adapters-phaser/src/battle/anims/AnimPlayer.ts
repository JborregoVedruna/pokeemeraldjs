import Phaser from 'phaser';
import { feature, type FeatureId, type GameApplication, type IAudioPort } from '@pokejs/core';
import { REGISTRY_KEYS } from '../../constants';
import { everyFrame } from '../../menus/screenFx';
import { AnimMachine, newScreen, type AnimBattler, type AnimEngineMeta, type AnimLaunch, type AnimSetup, type AnimSounds, type MonPicture } from './AnimMachine';
import { SCREEN_H, SCREEN_W } from './GbaPpu';

const KEYS = { code: 'battle_anims:code', image: 'battle_anims:image', meta: 'battle_anims:meta' } as const;
const SCREEN_KEY = 'battle_anims:screen';

/** La máquina es una sola para todo el juego: se prepara una vez. */
let machine: Promise<AnimMachine | null> | null = null;

/** Los dibujos nuevos, en el orden de sus bits (HostNewLook, cc/glue/battleAnims.c). */
const PARTICLES = [
  'particles.sword',
  'particles.leechSeed',
  'particles.hornAttack',
  'particles.rocks',
  'particles.leaf',
  'particles.ember',
  'particles.meanLook',
  'particles.teeth',
  'particles.handsFeet',
  'particles.spikes',
  'particles.flyBubble',
  'particles.curseNail',
  'particles.batonPassBall',
  'particles.morningSunStar',
  'particles.impact',
  'particles.surf',
] as const satisfies readonly FeatureId[];

const inflate = async (data: ArrayBuffer): Promise<Uint8Array> => {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

const loadMachine = async (scene: Phaser.Scene): Promise<AnimMachine | null> => {
  const { cache, load } = scene;
  if (!cache.text.exists(KEYS.code)) load.text(KEYS.code, 'battle_anims/engine.js');
  if (!cache.binary.exists(KEYS.image)) load.binary(KEYS.image, 'battle_anims/engine.bin');
  if (!cache.json.exists(KEYS.meta)) load.json(KEYS.meta, 'battle_anims/engine.json');
  await new Promise<void>((resolve) => {
    load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
    load.start();
  });
  const code = cache.text.get(KEYS.code) as string | undefined;
  const image = cache.binary.get(KEYS.image) as ArrayBuffer | undefined;
  const meta = cache.json.get(KEYS.meta) as AnimEngineMeta | undefined;
  if (!code || !image || !meta) return null;
  const made = new AnimMachine(code, await inflate(image), meta);
  const config = await (scene.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.queries.gameConfig();
  made.newLook(PARTICLES.reduce((mask, id, bit) => mask | (feature(config, id) ? 1 << bit : 0), 0), feature(config, 'battleUi.newTerrains'));
  // Ya no hacen falta: la máquina guarda lo suyo.
  cache.text.remove(KEYS.code);
  cache.binary.remove(KEYS.image);
  return made;
};

/** Carga (una vez) el motor de las animaciones. */
export const animMachine = (scene: Phaser.Scene): Promise<AnimMachine | null> => (machine ??= loadMachine(scene).catch((error: unknown) => {
  console.warn('No se han podido cargar las animaciones de combate', error);
  return null;
}));

const pictures = new Map<string, MonPicture>();

/** El dibujo de un Pokémon (una imagen de Phaser) en el formato del GBA: 16 colores y tiles de 8×8. */
export const pictureOf = (scene: Phaser.Scene, texture: string, frame: string | number = 0): MonPicture | null => {
  const id = `${texture}#${frame}`;
  const known = pictures.get(id);
  if (known) return known;
  if (!scene.textures.exists(texture)) return null;
  const f = scene.textures.getFrame(texture, frame);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !f) return null;
  const w = Math.min(64, f.cutWidth);
  const h = Math.min(64, f.cutHeight);
  ctx.drawImage(f.source.image as CanvasImageSource, f.cutX, f.cutY, w, h, (64 - w) >> 1, 64 - h, w, h);
  const { data } = ctx.getImageData(0, 0, 64, 64);
  const colors: number[] = [0];
  const tiles = new Uint8Array(2048);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const p = (y * 64 + x) * 4;
      if ((data[p + 3] ?? 0) < 128) continue;
      const c = ((data[p] ?? 0) >> 3) | (((data[p + 1] ?? 0) >> 3) << 5) | (((data[p + 2] ?? 0) >> 3) << 10);
      let i = colors.indexOf(c, 1);
      if (i < 0) i = colors.length < 16 ? colors.push(c) - 1 : nearest(colors, c);
      const at = ((y >> 3) * 8 + (x >> 3)) * 32 + (y & 7) * 4 + ((x & 7) >> 1);
      tiles[at] = (tiles[at] ?? 0) | (i << ((x & 1) * 4));
    }
  const palette = new Uint16Array(16);
  palette.set(colors);
  const picture = { tiles, palette };
  pictures.set(id, picture);
  return picture;
};

const nearest = (colors: readonly number[], c: number): number => {
  let best = 1;
  let score = Infinity;
  for (let i = 1; i < colors.length; i++) {
    const k = colors[i] ?? 0;
    const d = [0, 5, 10].reduce((n, s) => n + (((k >> s) & 31) - ((c >> s) & 31)) ** 2, 0);
    if (d < score) {
      score = d;
      best = i;
    }
  }
  return best;
};

export interface PlayOptions {
  readonly setup: AnimSetup;
  readonly launch: AnimLaunch;
  readonly audio: IAudioPort | null;
  /** Capa de la pantalla de la animación (por encima del fondo y los Pokémon, por debajo de los textos). */
  readonly depth: number;
  /** Lo que la animación dibuja por su cuenta: se esconde mientras dura. */
  readonly hide: readonly { visible: boolean }[];
  /** Trozo de la pantalla que se ve (concursos: solo el escenario). */
  readonly crop?: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
}

export interface PlayResult {
  /** Cómo queda cada Pokémon: si se ve y cuánto se ha movido. */
  battler(id: number): { readonly visible: boolean; readonly x: number; readonly y: number };
}

/** Los sonidos de la animación por el puerto de audio, al estilo de los dos reproductores de efectos del original. */
const soundsOf = (audio: IAudioPort | null): AnimSounds => {
  let cries = 0;
  // Con el audio parado no suena nada: los que esperan a que acabe un efecto siguen.
  let started = 0;
  return {
    play: (song, pan) => {
      started = performance.now();
      audio?.playSound(song, { pan });
    },
    pan: (pan) => audio?.panSounds?.(pan),
    // Entre que se pide y empieza (se está cargando) cuenta como sonando.
    playing: () => (audio?.soundsPlaying?.() ?? false) || performance.now() - started < 60,
    stop: () => audio?.stopSound?.(),
    cry: (species, pan, mode) => {
      if (!audio) return;
      cries++;
      void audio.playCry(species, { pan, ...(CRY_MODES[mode] ? { mode: CRY_MODES[mode] } : {}) }).finally(() => cries--);
    },
    crying: () => cries > 0,
  };
};
/** CRY_MODE_* que distingue el puerto de audio. */
const CRY_MODES: Readonly<Record<number, 'doubles' | 'encounter' | 'high_pitch' | 'echo_start' | 'faint' | 'echo_end' | 'growl_1' | 'growl_2' | 'weak'>> = {
  1: 'doubles', 2: 'encounter', 3: 'high_pitch', 4: 'echo_start', 5: 'faint', 7: 'echo_end', 9: 'growl_1', 10: 'growl_2', 11: 'weak',
};

/** Ejecuta una animación del original encima de la escena. Null si no la hay (o no se ha podido cargar). */
export const playAnimation = async (scene: Phaser.Scene, o: PlayOptions): Promise<PlayResult | null> => {
  const m = await animMachine(scene);
  if (!m || !m.has(o.launch.kind, o.launch.id) || !scene.scene.isActive()) return null;
  const texture = scene.textures.exists(SCREEN_KEY) ? (scene.textures.get(SCREEN_KEY) as Phaser.Textures.CanvasTexture) : scene.textures.createCanvas(SCREEN_KEY, SCREEN_W, SCREEN_H);
  if (!texture) return null;
  const pixels = newScreen();
  const data = texture.context.createImageData(SCREEN_W, SCREEN_H);
  const bytes = new Uint8ClampedArray(pixels.buffer);
  const draw = (): void => {
    m.render(pixels);
    data.data.set(bytes);
    texture.context.putImageData(data, 0, 0);
    texture.refresh();
  };
  const image = scene.add.image(0, 0, SCREEN_KEY).setOrigin(0).setDepth(o.depth).setVisible(false);
  if (o.crop) image.setCrop(o.crop.x, o.crop.y, o.crop.w, o.crop.h);
  const hidden = o.hide.map((h) => [h, h.visible] as const);
  try {
    m.setup(o.setup, soundsOf(o.audio));
    m.launch(o.launch);
    let dirty = false;
    const onRender = (): void => {
      if (!dirty) return;
      dirty = false;
      draw();
      if (image.visible) return;
      image.setVisible(true);
      for (const [h] of hidden) h.visible = false;
    };
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, onRender);
    // Con el avance rápido se dan varios fotogramas por dibujo; un tope por si alguna no acabara.
    await everyFrame(scene, (n) => {
      dirty = true;
      return !m.frame() || n > 3600;
    }).done;
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, onRender);
  } catch (error) {
    console.warn(`La animación ${o.launch.id} ha fallado`, error);
    return null;
  } finally {
    for (const [h, visible] of hidden) h.visible = visible;
    image.destroy();
  }
  return { battler: (id) => m.battler(id) };
};
export type { AnimBattler, AnimLaunch, AnimSetup };
