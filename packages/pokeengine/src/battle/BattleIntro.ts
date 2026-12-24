import Phaser from 'phaser';
import { everyFrame } from '../menus/screenFx';

/**
 * La entrada en escena de battle_intro.c (BattleIntroSlide1, 2 y 3): la pantalla se abre desde el centro, la mitad de
 * arriba del fondo entra por un lado y la de abajo por el otro, y por delante pasa la capa del sitio (hierba, agua…),
 * que baja (1) o se funde (2 y 3). Lo que hay en cada lado (entrenadores, salvajes) se mueve con su mitad.
 */

/** Un dibujo que entra con su lado: `from` es -240 (arriba, desde la izquierda) o 240 (abajo, desde la derecha). */
export interface IntroActor {
  readonly target: { x: number; readonly active: boolean };
  readonly x: number;
  readonly from: -240 | 240;
}

export interface BattleIntroOptions {
  readonly environment: string;
  /** BattleIntroSlide1-3. */
  readonly slide: number;
  readonly backdrop: string;
  readonly entry: string | null;
  readonly actors: readonly IntroActor[];
  /** Capa del fondo y de lo que va por delante de los Pokémon. */
  readonly depth: { readonly back: number; readonly front: number; readonly cover: number };
}

const WIDTH = 240;
const HEIGHT = 160;
/** gBattle_BG1_X: lo que corre la capa de delante en cada fotograma. */
const entrySpeed = (slide: number, environment: string): number => (slide === 1 ? 6 : slide === 3 ? 8 : environment === 'sand' || environment === 'water' ? 8 : 6);

/** La entrada del combate: el fondo que se abre y los combatientes que llegan deslizándose. */
export const playBattleIntro = async (scene: Phaser.Scene, options: BattleIntroOptions): Promise<void> => {
  const { slide, environment, depth } = options;
  const top = scene.add.tileSprite(0, 0, WIDTH, HEIGHT / 2, options.backdrop).setOrigin(0).setDepth(depth.back);
  const bottom = scene.add.tileSprite(0, HEIGHT / 2, WIDTH, HEIGHT / 2, options.backdrop).setOrigin(0).setDepth(depth.back);
  const entry = options.entry ? scene.add.tileSprite(0, 0, WIDTH, HEIGHT, options.entry).setOrigin(0).setDepth(depth.front) : null;
  // WIN0V: lo de fuera de la ventana, en negro.
  const above = scene.add.rectangle(0, 0, WIDTH, HEIGHT / 2, 0).setOrigin(0).setDepth(depth.cover);
  const below = scene.add.rectangle(0, HEIGHT / 2, WIDTH, HEIGHT / 2, 0).setOrigin(0).setDepth(depth.cover);
  let edge = HEIGHT / 2;
  let offset = WIDTH;
  let entryX = 0;
  let entryY = 0;
  let wave = 0;
  let hold = 32;
  // BLDALPHA: lo que se ve de la capa de delante (de 16).
  let eva = slide === 3 ? 8 : 16;
  let beat = 1;
  const place = (): void => {
    top.setTilePosition(offset, 0);
    bottom.setTilePosition(-offset, HEIGHT / 2);
    entry?.setTilePosition(entryX, entryY).setAlpha(slide === 1 ? 1 : eva / 16);
    above.setSize(WIDTH, Math.max(0, edge)).setVisible(edge > 0);
    below.setPosition(0, HEIGHT - edge).setSize(WIDTH, Math.max(0, edge)).setVisible(edge > 0);
    for (const a of options.actors) if (a.target.active) a.target.x = a.x + (a.from * offset) / WIDTH;
  };
  place();
  await everyFrame(scene, () => {
    entryX += entrySpeed(slide, environment);
    if (slide === 2 && environment === 'water') {
      entryY = Math.trunc(Math.cos((wave * Math.PI) / 180) * 8) - 8;
      wave = (wave + (wave < 180 ? 4 : 6)) % 360;
    }
    if (edge > 48) edge--;
    else {
      if (hold > 0) hold--;
      else if (slide === 1) entryY = Math.max(environment === 'long_grass' ? -80 : -56, entryY - (environment === 'long_grass' ? 2 : 1));
      else if (eva > 0 && --beat === 0) {
        eva--;
        beat = slide === 2 ? 4 : 6;
      }
      if (edge > 0) edge = Math.max(0, edge - 4);
      offset -= 2;
    }
    place();
    return offset <= 0;
  }).done;
  for (const o of [top, bottom, entry, above, below]) o?.destroy();
};

export interface PartnerIntroOptions {
  /** Las dos bandas (512×256): la de los rivales entra desde la derecha y la del jugador, desde la izquierda. */
  readonly bands: readonly [string, string];
  readonly foes: readonly { x: number; readonly active: boolean }[];
  /** El jugador y su compañero, de frente: entran 48 px más abajo y suben al final. */
  readonly allies: readonly { x: number; y: number; readonly active: boolean }[];
  /** Mueve el cuadro de texto (gBattle_BG0_Y): empieza 48 px por debajo. */
  readonly textBox: (offset: number) => void;
  readonly depth: { readonly back: number; readonly cover: number };
}

/**
 * BattleIntroSlidePartner: con un compañero del Frente (que solo tiene foto de frente), la pantalla se abre desde los bordes
 * hacia el centro, los dos equipos entran mirando a cámara y al final la mitad de abajo sube a su sitio con el texto.
 */
export const playPartnerIntro = async (scene: Phaser.Scene, options: PartnerIntroOptions): Promise<void> => {
  const { depth } = options;
  const foes = options.foes.map((target) => ({ target, x: target.x }));
  const allies = options.allies.map((target) => ({ target, x: target.x, y: target.y }));
  const [foeBand, allyBand] = options.bands.map((key, i) => scene.add.tileSprite(0, 0, WIDTH, HEIGHT, key).setOrigin(0).setDepth(depth.back + 1 - i)) as [Phaser.GameObjects.TileSprite, Phaser.GameObjects.TileSprite];
  // WIN0V, sin nada dentro: la franja negra, que se cierra hacia el centro.
  const cover = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0).setOrigin(0).setDepth(depth.cover);
  let top = 0;
  let bottom = HEIGHT - 1;
  let offset = WIDTH;
  let rise = 48;
  let phase = 0;
  const place = (): void => {
    foeBand.setTilePosition(offset, 0);
    allyBand.setTilePosition(-offset, 48 - rise);
    cover.setPosition(0, top).setSize(WIDTH, Math.max(0, bottom - top)).setVisible(bottom > top);
    for (const f of foes) if (f.target.active) f.target.x = f.x - offset;
    for (const a of allies) {
      if (!a.target.active) continue;
      a.target.x = a.x + offset;
      a.target.y = a.y + rise;
    }
    options.textBox(rise);
  };
  place();
  await everyFrame(scene, () => {
    if (phase === 0) {
      top++;
      if (top !== 1) bottom--;
      if (top === 32) phase = 1;
    } else if (phase === 1) {
      if (top !== 76) {
        top += 4;
        bottom -= 4;
      }
      offset -= 2;
      if (offset <= 0) phase = 2;
    } else {
      rise -= 2;
      if (top !== 80) {
        top++;
        bottom--;
      }
    }
    place();
    return rise <= 0;
  }).done;
  for (const o of [foeBand, allyBand, cover]) o.destroy();
};

/** El tono gris (RGB 8,8,8 al 10/16) de los salvajes mientras entran: una copia encima que se va al llegar. */
export const introShade = (scene: Phaser.Scene, sprite: Phaser.GameObjects.Sprite): { readonly shade: Phaser.GameObjects.Sprite; fade(): Promise<void> } => {
  const shade = scene.add.sprite(sprite.x, sprite.y, sprite.texture.key, sprite.frame.name).setDepth(sprite.depth).setTintFill(0x424242).setAlpha(10 / 16);
  return {
    shade,
    fade: async () => {
      await everyFrame(scene, (n) => {
        shade.setPosition(sprite.x, sprite.y).setFrame(sprite.frame.name).setAlpha(Math.max(0, 10 - n) / 16);
        return n >= 10 || !sprite.active;
      }).done;
      shade.destroy();
    },
  };
};

// ---- los destellos de los variocolor (Task_ShinyStars)

/** El seno del original, para los destellos. */
const sin = (phase: number, amp: number): number => Math.trunc(Math.sin((phase * Math.PI) / 128) * amp);
/** El coseno del original, para los destellos. */
const cos = (phase: number, amp: number): number => Math.trunc(Math.cos((phase * Math.PI) / 128) * amp);
/** La estrella grande (16×16), dos medianas y las pequeñas (8×8) de gold_stars. */
const STAR_FRAMES = [0, 1, 1, 1, 2] as const;

/** Cinco estrellas que rodean al Pokémon y otras cinco que lo cruzan en diagonal, con SE_SHINY. */
export const shinyStars = async (scene: Phaser.Scene, texture: string, x: number, y: number, depth: number, sound: () => void): Promise<void> => {
  const t = scene.textures.get(texture);
  if (!t.has('star0')) {
    t.add('star0', 0, 0, 0, 16, 16);
    // En la hoja de un dibujo por fila de 16 de ancho, las casillas 4 y 5 son las dos siguientes de 8×8.
    const at = (tile: number): [number, number] => {
      const per = Math.max(1, Math.floor((t.source[0]?.width ?? 16) / 8));
      return [(tile % per) * 8, Math.floor(tile / per) * 8];
    };
    t.add('star1', 0, ...at(4), 8, 8);
    t.add('star2', 0, ...at(5), 8, 8);
  }
  const stars = STAR_FRAMES.flatMap((frame, i) => [true, false].map((circle) => ({
    circle, from: i * 4, image: scene.add.image(x, y, texture, `star${frame}`).setDepth(depth).setVisible(false),
  })));
  sound();
  await everyFrame(scene, (n) => {
    let alive = false;
    for (const s of stars) {
      const k = n - s.from;
      if (k < 0) {
        alive = true;
        continue;
      }
      if (s.circle) {
        const phase = 12 * k;
        s.image.setVisible(phase <= 255).setPosition(x + sin(phase, 24), y + cos(phase, 24));
        alive ||= phase <= 255;
      } else {
        const d = -32 + 5 * Math.max(0, k - 3);
        s.image.setVisible(k >= 4 && d <= 32).setPosition(x + d, y - d);
        alive ||= d <= 32;
      }
    }
    return !alive;
  }).done;
  for (const s of stars) s.image.destroy();
};
