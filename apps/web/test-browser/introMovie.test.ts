import { describe, expect, it } from 'vitest';
import type { Pixels, Scene3D, Storyboard } from '@pokejs/core';
import { paintStory, type StoryAssets } from '@pokejs/pokeengine';

const BASE = '/heartgold/';

/** Carga la película y todos sus dibujos, sin el juego. */
const load = async (): Promise<{ board: Storyboard; assets: StoryAssets }> => {
  const { movie: board } = (await (await fetch(`${BASE}data/heartgold.json`)).json()) as { movie: Storyboard };
  const images = new Map<string, HTMLImageElement>();
  const picture = async (path: string): Promise<HTMLImageElement> => {
    const image = new Image();
    image.src = `${BASE}assets/${path}`;
    await image.decode();
    images.set(path, image);
    return image;
  };
  for (const path of new Set(board.layers.flatMap(({ image }) => image ?? []))) await picture(path);
  const scenes = new Map<string, { world: Scene3D; atlas: Pixels }>();
  for (const file of new Set(board.layers.flatMap(({ scene }) => scene?.file ?? []))) {
    const image = await picture(`${file}.png`);
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    context.drawImage(image, 0, 0);
    scenes.set(file, { world: (await (await fetch(`${BASE}assets/${file}.json`)).json()) as Scene3D, atlas: context.getImageData(0, 0, image.width, image.height) });
  }
  return { board, assets: { image: (path) => images.get(path) as HTMLImageElement, scene: (file) => scenes.get(file) as { world: Scene3D; atlas: Pixels } } };
};

describe('la película de introducción de HeartGold', () => {
  it('se pinta entera y en cada escena hay algo que ver', async () => {
    const { board, assets } = await load();
    const canvas = Object.assign(document.createElement('canvas'), { width: 240, height: 160 });
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    let changes = 0;
    let before = '';
    const step = 24;
    for (let frame = 0; frame < board.frames; frame += step) {
      paintStory(context, board, assets, frame);
      const now = canvas.toDataURL();
      if (now !== before) changes++;
      before = now;
    }
    // Casi todo se mueve; solo se quedan quietos los derechos, el logo y el rival.
    expect(changes).toBeGreaterThan((board.frames / step) * 0.7);
  }, 300_000);
});
