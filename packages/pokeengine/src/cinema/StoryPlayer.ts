import type Phaser from 'phaser';
import { drawScene3D, storyFrame, type Pixels, type Scene3D, type StoryFrame, type Storyboard } from '@pokejs/core';
import { SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { pixelsOf } from '../overworld/FilmScreen';
import { WHITE, everyFrame, loadImages, type ScreenFade } from '../menus/screenFx';
import { MENU_DEPTH, textureKey, type MenuContext } from '../menus/ui';

const KEY = 'story:screen';

/** De dónde salen los dibujos y las escenas de una película. */
export interface StoryAssets {
  image(path: string): CanvasImageSource & { readonly width: number; readonly height: number };
  scene(file: string): { readonly world: Scene3D; readonly atlas: Pixels };
}

/** Un color 0xRRGGBB, como lo quiere el lienzo. */
const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

/** El lienzo aparte donde se pinta cada escena en 3D antes de ponerla en su capa. */
const offscreen = (): CanvasRenderingContext2D => Object.assign(document.createElement('canvas'), { width: SCREEN_WIDTH, height: SCREEN_HEIGHT }).getContext('2d') as CanvasRenderingContext2D;

/** Lo que se ve dentro de una capa, sin su ventana ni su transparencia. */
const paintLayer = (context: CanvasRenderingContext2D, assets: StoryAssets, side: CanvasRenderingContext2D, { layer, age, x, y, cell, scale, turn }: StoryFrame): void => {
  if (layer.color !== undefined) {
    context.fillStyle = css(layer.color);
    context.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  }
  if (layer.scene) {
    // Una escena en 3D: se pinta entera aparte, porque `putImageData` no hace caso de ventanas ni de transparencias.
    const { world, atlas } = assets.scene(layer.scene.file);
    const screen = side.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);
    drawScene3D(screen, world, atlas, layer.scene.camera, Math.min(age, world.frames - 1));
    side.putImageData(screen, 0, 0);
    context.drawImage(side.canvas, 0, 0);
  }
  if (!layer.image) return;
  const picture = assets.image(layer.image);
  const [width, height] = layer.cell ?? [picture.width, picture.height];
  if (layer.tile) {
    // Repetido: desde la primera copia que asoma por la izquierda y por arriba.
    for (let top = (((y % height) + height) % height) - height; top < SCREEN_HEIGHT; top += height) {
      for (let left = (((x % width) + width) % width) - width; left < SCREEN_WIDTH; left += width) context.drawImage(picture, left, top);
    }
    return;
  }
  // El dibujo que toca de su lámina, alrededor de su origen.
  const [originX, originY] = layer.origin ?? [0, 0];
  const across = Math.max(1, Math.floor(picture.width / width));
  context.translate(x, y);
  if (turn) context.rotate(turn);
  if (scale !== 1) context.scale(scale, scale);
  context.drawImage(picture, (cell % across) * width, Math.floor(cell / across) * height, width, height, -originX, -originY, width, height);
};

/** Pinta un fotograma entero de la película. */
export const paintStory = (context: CanvasRenderingContext2D, board: Storyboard, assets: StoryAssets, frame: number, side = offscreen()): void => {
  context.imageSmoothingEnabled = false;
  for (const state of storyFrame(board, frame)) {
    context.save();
    context.globalAlpha = state.alpha;
    if (state.box) {
      const [left, top, right, bottom] = state.box;
      context.beginPath();
      context.rect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
      context.clip();
    }
    if (state.hole !== null) {
      // Todo menos un círculo en el centro.
      context.beginPath();
      context.rect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
      context.arc(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2, state.hole, 0, Math.PI * 2);
      context.clip('evenodd');
    }
    paintLayer(context, assets, side, state);
    context.restore();
  }
};

/** Enseña una película dibujada, con su música, hasta que acaba o se salta con A o START. Se queda en blanco. */
export const playStoryboard = async (ctx: MenuContext, board: Storyboard, fade: ScreenFade): Promise<void> => {
  const { scene } = ctx;
  const images = [...new Set(board.layers.flatMap(({ image }) => image ?? []))];
  const worlds = [...new Set(board.layers.flatMap((layer) => layer.scene?.file ?? []))];
  await loadImages(ctx, [...images, ...worlds.map((file) => `${file}.png`)]);
  await ctx.load(() => {
    for (const file of worlds) if (!scene.cache.json.exists(textureKey(file))) scene.load.json(textureKey(file), ctx.asset(`${file}.json`));
  });
  const source = (path: string): HTMLImageElement => scene.textures.get(textureKey(path)).getSourceImage() as HTMLImageElement;
  const atlases = new Map(worlds.map((file) => [file, pixelsOf(source(`${file}.png`))]));
  const assets: StoryAssets = { image: source, scene: (file) => ({ world: scene.cache.json.get(textureKey(file)) as Scene3D, atlas: atlases.get(file) as Pixels }) };
  const texture = (scene.textures.exists(KEY) ? scene.textures.get(KEY) : scene.textures.createCanvas(KEY, SCREEN_WIDTH, SCREEN_HEIGHT)) as Phaser.Textures.CanvasTexture;
  const picture = scene.add.image(0, 0, KEY).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH);
  const side = offscreen();
  try {
    ctx.audio?.playMusic(board.music, { loop: false });
    fade.set(WHITE, 0);
    let skipped = false;
    await everyFrame(scene, (frame) => {
      // Al principio no se puede saltar: son los derechos.
      if (frame === board.skipFrom) void ctx.input.next(['a', 'start']).then(() => (skipped = true), () => undefined);
      if (skipped || frame >= board.frames) return true;
      paintStory(texture.context, board, assets, frame, side);
      texture.refresh();
      return false;
    }).done;
    if (skipped) ctx.audio?.stopMusic(267);
    else ctx.input.cancel();
    await fade.to(WHITE, 1, skipped ? 16 : 1);
  } finally {
    picture.destroy();
    // Los dibujos pesan y solo se ven aquí: no se guardan.
    for (const path of [...images, ...worlds.map((file) => `${file}.png`)]) scene.textures.remove(textureKey(path));
    for (const file of worlds) scene.cache.json.remove(textureKey(file));
  }
};
