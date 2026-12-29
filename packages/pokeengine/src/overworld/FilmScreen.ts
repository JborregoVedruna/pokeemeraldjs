import type Phaser from 'phaser';
import { drawScene3D, type Film, type FilmFade, type Pixels, type Scene3D } from '@pokejs/core';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { enterHelp } from '../help/enterHelp';
import { everyFrame } from '../menus/screenFx';
import type { GameCornerHost } from './GameCorner';

/** El fundido de siempre, desde negro o hacia negro, y dónde va la película: encima de todo el mapa. */
const FADE: FilmFade = { color: 0x000000, frames: 12 };
const FILM_DEPTH = DEPTH.ui - 1;
const KEY = 'film:screen';

/** Los puntos de una imagen cargada. */
export const pixelsOf = (source: CanvasImageSource & { readonly width: number; readonly height: number }): Pixels => {
  const canvas = Object.assign(document.createElement('canvas'), { width: source.width, height: source.height });
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  context.drawImage(source, 0, 0);
  return context.getImageData(0, 0, source.width, source.height);
};

/** Mezcla con lo que haya en la pantalla la anterior, con ese peso, y guarda el resultado para la siguiente. */
export const leaveTrail = (screen: Uint8ClampedArray, before: Uint8ClampedArray, weight: number): void => {
  for (let i = 0; i < screen.length; i++) screen[i] = Math.min(255, (screen[i] as number) * (1 - weight) + (before[i] as number) * weight);
  before.set(screen);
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
  // El color de los fundidos, encima.
  const veil = scene.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0).setOrigin(0).setScrollFactor(0).setDepth(FILM_DEPTH);
  const screen = texture.context.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);
  const leaveHelp = enterHelp(scene, { place: () => null });
  host.setCapture(() => true);
  // Si el guion ha fundido la pantalla antes, la cámara lo taparía todo: se destapa, que ahora el velo es el de la película.
  const camera = scene.cameras.main;
  const covered = camera.fadeEffect.isComplete && camera.fadeEffect.direction;
  veil.setFillStyle(film.shots[0]?.enter?.color ?? FADE.color, 1);
  if (covered) camera.resetFX();
  try {
    for (const shot of film.shots) {
      const world = scene.cache.json.get(`film:${shot.scene}`) as Scene3D;
      const atlas = pixelsOf(scene.textures.get(`film:${shot.scene}`).getSourceImage() as HTMLImageElement);
      const last = shot.frames ?? world.frames;
      if (shot.sound) host.audio()?.playSound(shot.sound);
      if (shot.fanfare) void host.audio()?.playFanfare(shot.fanfare)?.catch(() => undefined);
      const [enter, leave] = [shot.enter ?? FADE, shot.leave ?? FADE];
      const cues = [...(shot.cues ?? [])].sort((a, b) => a.frame - b.frame);
      const before = new Uint8ClampedArray(screen.data.length);
      // El plano entero y, al final, lo que quede mientras se funde.
      await everyFrame(scene, (age) => {
        // Lo que toque sonar ya.
        while (cues[0] && cues[0].frame <= age) {
          const { sound, music, cry, quiet } = cues.shift() ?? {};
          if (sound) host.audio()?.playSound(sound);
          if (music) host.audio()?.playMusic(music);
          if (cry) void host.audio()?.playCry(cry).catch(() => undefined);
          if (quiet) host.audio()?.stopSound?.(quiet);
        }
        screen.data.fill(0);
        for (let i = 3; i < screen.data.length; i += 4) screen.data[i] = 255;
        drawScene3D(screen, world, atlas, shot.camera, Math.min(age, world.frames - 1));
        if (shot.trail && age >= shot.trail.from) leaveTrail(screen.data, before, age === shot.trail.from ? 0 : shot.trail.weight);
        texture.context.putImageData(screen, 0, 0);
        texture.refresh();
        // Entra desde un color y se va a otro (o al mismo).
        const leaving = age >= last;
        const shade = leaving ? (age - last) / leave.frames : 1 - age / enter.frames;
        veil.setFillStyle(leaving ? leave.color : enter.color, Math.min(1, Math.max(0, shade)));
        return age >= last + leave.frames;
      }).done;
    }
  } finally {
    // Y se vuelve a tapar, del color en que ha acabado, para que el guion la destape cuando quiera.
    if (covered) {
      const { color } = film.shots.at(-1)?.leave ?? FADE;
      camera.fadeOut(1, color >> 16, (color >> 8) & 255, color & 255);
      await host.wait(50);
    }
    host.setCapture(null);
    leaveHelp();
    picture.destroy();
    veil.destroy();
    // Las escenas pesan y se ven de tarde en tarde: no se guardan.
    for (const name of names) {
      scene.cache.json.remove(`film:${name}`);
      scene.textures.remove(`film:${name}`);
    }
  }
};
