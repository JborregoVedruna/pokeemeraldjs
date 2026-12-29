import type Phaser from 'phaser';
import { drawScene3D, type Film, type Pixels, type Scene3D } from '@pokejs/core';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { enterHelp } from '../help/enterHelp';
import { everyFrame } from '../menus/screenFx';
import type { GameCornerHost } from './GameCorner';

/** Fotogramas de cada fundido, y dónde va: encima de todo el mapa. */
const FADE = 12;
const FILM_DEPTH = DEPTH.ui - 1;
const KEY = 'film:screen';

/** Los puntos de una imagen cargada. */
export const pixelsOf = (source: CanvasImageSource & { readonly width: number; readonly height: number }): Pixels => {
  const canvas = Object.assign(document.createElement('canvas'), { width: source.width, height: source.height });
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  context.drawImage(source, 0, 0);
  return context.getImageData(0, 0, source.width, source.height);
};

/** Enseña una película en 3D, plano a plano, y se queda en negro. Si falta alguna de sus escenas, no enseña nada. */
export const playFilm = async (host: GameCornerHost, film: Film): Promise<void> => {
  const { scene } = host;
  const names = [...new Set(film.shots.map((shot) => shot.scene))];
  const file = (name: string): string => `${host.assetsBase}films/${name}`;
  await host.loadOnce(() => {
    for (const name of names) {
      scene.load.json(`film:${name}`, `${file(name)}.json`);
      scene.load.image(`film:${name}`, `${file(name)}.png`);
    }
  }).catch(() => undefined);
  if (!names.every((name) => scene.cache.json.exists(`film:${name}`) && scene.textures.exists(`film:${name}`))) return;
  const texture = (scene.textures.exists(KEY) ? scene.textures.get(KEY) : scene.textures.createCanvas(KEY, SCREEN_WIDTH, SCREEN_HEIGHT)) as Phaser.Textures.CanvasTexture;
  const picture = scene.add.image(0, 0, KEY).setOrigin(0).setScrollFactor(0).setDepth(FILM_DEPTH);
  const screen = texture.context.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);
  const leaveHelp = enterHelp(scene, { place: () => null });
  host.setCapture(() => true);
  try {
    for (const shot of film.shots) {
      const world = scene.cache.json.get(`film:${shot.scene}`) as Scene3D;
      const atlas = pixelsOf(scene.textures.get(`film:${shot.scene}`).getSourceImage() as HTMLImageElement);
      const last = shot.frames ?? world.frames;
      if (shot.sound) host.audio()?.playSound(shot.sound);
      if (shot.fanfare) void host.audio()?.playFanfare(shot.fanfare)?.catch(() => undefined);
      // El plano entero y, al final, parado mientras se funde a negro.
      await everyFrame(scene, (age) => {
        screen.data.fill(0);
        for (let i = 3; i < screen.data.length; i += 4) screen.data[i] = 255;
        drawScene3D(screen, world, atlas, shot.camera, Math.min(age, last - 1));
        texture.context.putImageData(screen, 0, 0);
        texture.refresh();
        // Entra desde negro y se va a negro.
        const light = Math.min(1, age / FADE, (last + FADE - age) / FADE);
        picture.setTint(Math.round(255 * Math.max(0, light)) * 0x10101);
        return age >= last + FADE;
      }).done;
    }
  } finally {
    host.setCapture(null);
    leaveHelp();
    picture.destroy();
    // Las escenas pesan y se ven de tarde en tarde: no se guardan.
    for (const name of names) {
      scene.cache.json.remove(`film:${name}`);
      scene.textures.remove(`film:${name}`);
    }
  }
};
