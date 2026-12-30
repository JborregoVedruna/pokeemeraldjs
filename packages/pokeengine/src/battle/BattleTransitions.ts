import Phaser from 'phaser';
import type { BattleTransitionView, IAudioPort } from '@pokejs/core';
import { REGISTRY_KEYS } from '../constants';
import { GbaText } from '../gba/GbaText';
import { everyFrame } from '../menus/screenFx';
import { TH, TW, TransitionCanvas, layersOf, transitionOf, transitionIntro, type IndexedLayer, type MugshotPic, type PlainPicture } from './transitionEffects';

/** Hace una foto de la pantalla y pinta encima, fotograma a fotograma, la transición elegida (transitionEffects.ts). */

interface TransitionsData {
  readonly palettes: Readonly<Record<string, readonly (readonly number[])[]>>;
  readonly mugshots: {
    readonly opponent: Readonly<Record<string, readonly number[]>>;
    readonly player: Readonly<Record<'male' | 'female', readonly number[]>>;
    readonly playerPic: Readonly<Record<'male' | 'female', string>>;
  };
}
const DATA_KEY = 'battle:transitions';
const TEXTURE = 'battle:transition_screen';
const DEPTH = 1_000_000;
/** Dónde va el nombre en la presentación propia de un rival, y el «VS», que es el mismo para todos. */
const NAME = { x: 108, y: 80 } as const;
const VERSUS = 'showcase/versus.png';

/** Carga las capas y las paletas que falten. */
const load = async (scene: Phaser.Scene, images: readonly string[], json: boolean): Promise<void> => {
  const missing = images.filter((path) => !scene.textures.exists(`transition:${path}`));
  for (const path of missing) scene.load.image(`transition:${path}`, path);
  if (json) scene.load.json(DATA_KEY, '../data/battle_transitions.json');
  if (missing.length === 0 && !json) return;
  await new Promise<void>((resolve) => {
    scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
    scene.load.start();
  });
};

/** Los píxeles de una imagen, a su tamaño o al que se pida. */
const pixelsOf = (source: CanvasImageSource, width: number, height: number): Uint32Array => {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingEnabled = false;
  context.drawImage(source, 0, 0, width, height);
  return new Uint32Array(context.getImageData(0, 0, width, height).data.buffer);
};

/** La imagen de una textura con su tamaño, o `null`. */
const textureImage = (scene: Phaser.Scene, path: string): { image: HTMLImageElement; width: number; height: number } | null => {
  const key = `transition:${path}`;
  if (!scene.textures.exists(key)) return null;
  const image = scene.textures.get(key).getSourceImage() as HTMLImageElement;
  return { image, width: image.width, height: image.height };
};

/** Lo que se ve ahora mismo, píxel a píxel. */
const snapshot = (game: Phaser.Game): Promise<Uint32Array> =>
  new Promise((resolve) => {
    game.renderer.snapshot((shot) => {
      if (!(shot instanceof HTMLImageElement)) return resolve(new Uint32Array(TW * TH).fill(0xff000000));
      const read = (): void => resolve(pixelsOf(shot, TW, TH));
      if (shot.complete && shot.width > 0) read();
      else shot.onload = read;
    });
  });

/** Lleva al combate con la animación pedida. Devuelve lo que se queda pintado, que hay que quitar si la escena sigue. */
export const playBattleTransition = async (scene: Phaser.Scene, view: BattleTransitionView): Promise<Phaser.GameObjects.Image | null> => {
  const effect = transitionOf(view.id);
  const gender = view.playerGender;
  await load(scene, layersOf(view.id).map((l) => `battle_transitions/${l}.png`), !scene.cache.json.exists(DATA_KEY));
  const data = scene.cache.json.get(DATA_KEY) as TransitionsData | undefined;
  if (!data) return null;
  const people = view.id === 'mugshot' ? [...view.opponents.map((o) => o.sprite), data.mugshots.playerPic[gender], ...(view.partner ? [view.partner] : [])] : [];
  await load(scene, people, false);
  // La presentación propia del rival: su franja, su retrato y el «VS».
  const own = view.showcase ? [`showcase/${view.showcase.picture}_band.png`, `showcase/${view.showcase.picture}.png`, VERSUS] : [];
  await load(scene, own, false);
  const [band, picture, versus] = own.map((path): PlainPicture | null => {
    const t = textureImage(scene, path);
    return t && { width: t.width, height: t.height, pixels: pixelsOf(t.image, t.width, t.height) };
  });
  const label = view.showcase ? new GbaText(scene, NAME.x, NAME.y, view.showcase.name, { colors: { fg: 0xffffff, shadow: 0x606060 } }).setDepth(DEPTH + 1).setScrollFactor(0).setAlpha(0) : null;
  const pic = (path: string, place?: { x: number; y: number; scale: number }): MugshotPic[] => {
    const t = textureImage(scene, path);
    return t ? [{ width: t.width, pixels: pixelsOf(t.image, t.width, t.height), x: place?.x ?? 0, y: place?.y ?? 0, scale: place?.scale ?? 512 }] : [];
  };
  const layers = new Map<string, IndexedLayer>();
  const audio = scene.registry.get(REGISTRY_KEYS.audio) as IAudioPort | undefined;
  const canvas = new TransitionCanvas({
    source: await snapshot(scene.game),
    layer: (name) => {
      const known = layers.get(name);
      if (known) return known;
      const t = textureImage(scene, `battle_transitions/${name}.png`);
      const made: IndexedLayer = t
        ? { width: t.width, height: t.height, pixels: Uint8Array.from(pixelsOf(t.image, t.width, t.height), (p) => (p >>> 24 ? (p & 0xff) >> 4 : 0)) }
        : { width: 256, height: 256, pixels: new Uint8Array(256 * 256) };
      layers.set(name, made);
      return made;
    },
    palette: (name) => data.palettes[name] ?? [Array.from({ length: 16 }, () => 0)],
    random: (n) => Math.floor(Math.random() * n),
    sound: (id) => audio?.playSound(id),
    ...(band && picture && versus ? { showcase: { band, picture, versus, name: (shown) => label?.setAlpha(shown) } } : {}),
    ...(people.length > 0 ? {
      mugshots: {
        opponents: view.opponents.flatMap((o) => pic(o.sprite, o.mugshot)),
        players: [...pic(data.mugshots.playerPic[gender]), ...(view.partner ? pic(view.partner) : [])],
        palette: [...(data.mugshots.opponent[view.opponents[0]?.mugshot?.color ?? 'purple'] ?? data.mugshots.opponent['purple'] ?? []), ...data.mugshots.player[gender]],
      },
    } : {}),
  });
  if (scene.textures.exists(TEXTURE)) scene.textures.remove(TEXTURE);
  const texture = scene.textures.createCanvas(TEXTURE, TW, TH);
  if (!texture) return null;
  const frame = new ImageData(new Uint8ClampedArray(canvas.out.buffer as ArrayBuffer), TW, TH);
  const paint = (): void => {
    texture.context.putImageData(frame, 0, 0);
    texture.refresh();
  };
  paint();
  const image = scene.add.image(0, 0, TEXTURE).setOrigin(0).setScrollFactor(0).setDepth(DEPTH);
  const intro = transitionIntro(canvas);
  const main = effect(canvas);
  await everyFrame(scene, () => {
    const done = (intro.next().done ?? false) && (main.next().done ?? false);
    if (done) canvas.fill(0xff000000);
    paint();
    return done;
  }).done;
  label?.destroy();
  return image;
};
