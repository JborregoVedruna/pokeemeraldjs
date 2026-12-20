import {
  CONTEST_CATEGORIES, MUSEUM_CONTEST_WINNERS_START, NUM_PAINTING_CAPTIONS, paintPicture, rgb555ToRgb, rgbToRgb555, text as tr,
  type ContestPainting, type PointillismPoint,
} from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { BLACK, ScreenFade, wait } from './screenFx';
import { MENU_DEPTH, destroyAll, textureKey, type MenuContext } from './ui';

const DIR = 'contest';
const DATA_KEY = 'contest:data';
/** Nombres de concurso por categoría (BufferContestName). */
const CONTEST_NAMES = ['gText_CoolnessContest', 'gText_BeautyContest', 'gText_CutenessContest', 'gText_SmartnessContest', 'gText_ToughnessContest'];

interface PaintingData {
  readonly painting?: {
    readonly points: readonly PointillismPoint[];
    readonly categories: Readonly<Record<string, { readonly effect: number; readonly imageEffect: number }>>;
  };
}

/**
 * El cuadro de un ganador (contest_painting.c): el marco del salón, del museo o del artista, el Pokémon de frente
 * pasado por el filtro de su categoría (image_processing_effects.c) y la leyenda; entra con el mosaico deshaciéndose
 * y se cierra con A o B.
 */
export const runContestPainting = async (ctx: MenuContext, view: ContestPainting): Promise<void> => {
  const { scene } = ctx;
  const depth = MENU_DEPTH + 20;
  const { winner, slot, isForArtist } = view;
  // La categoría: en el salón es la propia; en el museo y el del artista, la leyenda / 3.
  const categoryIndex = slot < MUSEUM_CONTEST_WINNERS_START ? winner.category : Math.trunc(winner.category / NUM_PAINTING_CAPTIONS);
  const category = CONTEST_CATEGORIES[categoryIndex] ?? 'cool';
  const frameFile = isForArtist ? `painting_frame_artist_${category}` : slot < MUSEUM_CONTEST_WINNERS_START ? 'painting_frame_lobby' : `painting_frame_${category}`;
  const front = ctx.catalog.species.get(winner.species as never)?.sprites.front ?? null;
  await ctx.load(() => {
    if (!scene.textures.exists(textureKey(`${DIR}/${frameFile}.png`))) scene.load.image(textureKey(`${DIR}/${frameFile}.png`), ctx.asset(`${DIR}/${frameFile}.png`));
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/contest.json'));
    if (front && !scene.textures.exists(textureKey(front))) scene.load.spritesheet(textureKey(front), ctx.asset(front), { frameWidth: 64, frameHeight: 64 });
  });
  const data = scene.cache.json.get(DATA_KEY) as PaintingData | undefined;
  const objects: { destroy(): void }[] = [];
  const add = <T extends { destroy(): void }>(o: T): T => {
    objects.push(o);
    return o;
  };
  add(scene.add.rectangle(0, 0, 240, 160, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(depth - 1));
  add(scene.add.image(0, 0, textureKey(`${DIR}/${frameFile}.png`)).setOrigin(0).setScrollFactor(0).setDepth(depth));

  // InitContestMonPixels + DoContestPaintingImageProcessing: el primer fotograma de frente, en RGB555.
  let indices: Uint8Array | null = null;
  let palette: Uint16Array | null = null;
  if (front && scene.textures.exists(textureKey(front))) {
    const source = scene.textures.get(textureKey(front)).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const c2d = canvas.getContext('2d');
    if (c2d) {
      c2d.drawImage(source, 0, 0, 64, 64, 0, 0, 64, 64);
      const rgba = c2d.getImageData(0, 0, 64, 64).data;
      const px = new Uint16Array(64 * 64);
      for (let i = 0; i < px.length; i++) px[i] = rgbToRgb555(rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!, rgba[i * 4 + 3]!);
      const effect = data?.painting?.categories[category]?.effect ?? 0;
      ({ indices, palette } = paintPicture(px, effect, winner.personality & 0xff, data?.painting?.points ?? []));
    }
  }
  // El cuadro (sprite de 64×64 en 88,24) con el mosaico del original: bloques de mosaico+1 píxeles.
  const key = `contest:painting:${Date.now()}`;
  const texture = scene.textures.createCanvas(key, 64, 64);
  const draw = (mosaic: number): void => {
    if (!texture || !indices || !palette) return;
    const ctx2d = texture.getContext();
    const image = ctx2d.createImageData(64, 64);
    const block = mosaic + 1;
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const sx = x - (x % block);
        const sy = y - (y % block);
        const idx = indices[sy * 64 + sx]!;
        const o = (y * 64 + x) * 4;
        if (idx === 0) continue;
        const [r, g, b] = rgb555ToRgb(palette[idx]!);
        image.data[o] = r;
        image.data[o + 1] = g;
        image.data[o + 2] = b;
        image.data[o + 3] = 255;
      }
    }
    ctx2d.putImageData(image, 0, 0);
    texture.refresh();
  };
  if (texture) add(scene.add.image(88, 24, key).setOrigin(0).setScrollFactor(0).setDepth(depth + 1));

  // PrintContestPaintingCaption: centrada en la ventana (2,14) de 208 píxeles; el del artista no lleva.
  if (!isForArtist) {
    let caption: string;
    if (slot < MUSEUM_CONTEST_WINNERS_START) {
      const contest = `${tr(CONTEST_NAMES[winner.category] ?? CONTEST_NAMES[0]!)}${tr('gText_Space')}${tr(`contest_painting.rank_${winner.rank}`)}`;
      caption = tr('gContestHallPaintingCaption', { STR_VAR_1: contest, STR_VAR_2: winner.trainerName, STR_VAR_3: winner.monName });
    } else {
      caption = tr(`contest_painting.caption_${winner.category}`, { STR_VAR_1: winner.monName });
    }
    caption.split('\n').forEach((line, i) => {
      const x = 16 + Math.trunc((208 - measureText('normal', line)) / 2);
      add(new GbaText(scene, x, 112 + 1 + i * 16, line, { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 1));
    });
  }

  const fade = new ScreenFade(scene, BLACK, 1);
  try {
    // HoldContestPainting: el mosaico baja (sFadeCounter / 2) mientras se aclara la pantalla.
    let counter = 30;
    draw(15);
    for (let f = 0; f < 8; f++) {
      fade.set(BLACK, 1 - (f + 1) / 8);
      counter--;
      draw(Math.trunc(counter / 2));
      await wait(scene, 1);
    }
    draw(0);
    counter = 0;
    await ctx.input.next(['a', 'b']);
    for (let f = 0; f < 16; f++) {
      fade.set(BLACK, (f + 1) / 16);
      if (counter < 30) counter++;
      draw(Math.trunc(counter / 2));
      await wait(scene, 1);
    }
  } finally {
    fade.destroy();
    destroyAll(objects);
    if (scene.textures.exists(key)) scene.textures.remove(key);
  }
};
