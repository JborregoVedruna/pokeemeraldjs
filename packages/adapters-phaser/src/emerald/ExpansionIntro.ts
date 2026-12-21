import type { MenuContext, ScreenFade } from '../index';
import { BLACK, MENU_DEPTH, disposables, everyFrame, image, loadImages, textureKey } from '../index';
import type { EmeraldIntroData } from './EmeraldIntroData';

type ExpansionIntroData = NonNullable<EmeraldIntroData['expansionIntro']>;

/** Constantes de expansion_intro.c. */
const DIZZY_POS_X = 300;
const DIZZY_POS_Y = 138;
const DIZZY_COLLISION_POS_X = 172;
const PORY_POS_X = -32;
const PORY_POS_Y = 115;
const PORYGON_COLLISION_POS_X = 140;
const PORYGON_WAIT_TIME = 99;
const DIZZY_ANIM_SPEED = 4;
const DIZZY_STARS_SPEED = 12;
/** Task_HandleExpansionIntro: fotogramas hasta el fundido de salida. */
const INTRO_FRAMES = 208;

/** sAnimCmd_DizzyWalking / sAnimCmd_DizzyisDizzy (fotogramas de 32×32: el tile / 16). */
const DIZZY_WALK = [2, 1, 0, 1, 2, 3, 4, 3];
const DIZZY_STARS = [5, 6, 7, 6];

/** Sin2 de trig.c (grados, resultado ×4096). */
const sin2 = (deg: number): number => Math.trunc(Math.sin((deg * Math.PI) / 180) * 4096);

/**
 * Intro de RHH (expansion_intro.c, EXPANSION_INTRO) tras el copyright: "POWERED BY" aparece desde negro, los créditos
 * se aclaran (BLDY de 31 a 0, efectivo de 16 a 0), el huevo mareado entra andando por la derecha y Porygon, tras 99
 * fotogramas, vuela desde la izquierda, chocan, Porygon retrocede parpadeando con la paleta variocolor y sube. A los
 * 208 fotogramas (o al pulsar cualquier botón) se va a negro.
 */
export const runExpansionIntro = async (ctx: MenuContext, data: ExpansionIntroData, fade: ScreenFade): Promise<void> => {
  const { scene } = ctx;
  const paths = [data.poweredBy, data.credits];
  await loadImages(ctx, paths);
  await ctx.load(() => {
    for (const [path, w] of [[data.dizzy, 32], [data.porygon, 64], [data.porygonShiny, 64]] as const) {
      if (!scene.textures.exists(textureKey(path))) scene.load.spritesheet(textureKey(path), ctx.asset(path), { frameWidth: w, frameHeight: w });
    }
  });
  const objects = disposables();
  const { add } = objects;
  add(scene.add.rectangle(0, 0, 240, 160, BLACK).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH));
  add(image(ctx, data.poweredBy, 0, 0, MENU_DEPTH + 1));
  const credits = add(image(ctx, data.credits, 0, 0, MENU_DEPTH + 2).setAlpha(0));
  const dizzy = add(scene.add.sprite(DIZZY_POS_X, DIZZY_POS_Y, textureKey(data.dizzy), DIZZY_WALK[0]).setScrollFactor(0).setDepth(MENU_DEPTH + 3));
  const pory = add(scene.add.sprite(PORY_POS_X, PORY_POS_Y, textureKey(data.porygon), 0).setScrollFactor(0).setDepth(MENU_DEPTH + 3));

  let skipped = false;
  void ctx.input.next(['a', 'b', 'start', 'select', 'up', 'down', 'left', 'right', 'l', 'r']).then(() => (skipped = true));

  // Estado de los sprites (sTimer y el modo de cada callback).
  let dizzyX = DIZZY_POS_X;
  let dizzyTimer = 0;
  let dizzyMode: 'walk' | 'dizzy' = 'walk';
  let dizzyAnim = 0;
  let poryX = PORY_POS_X;
  let poryY = 0;
  let poryTimer = 0;
  let poryMode: 'fly' | 'hit' | 'up' = 'fly';
  let poryAnim = 0;

  try {
    // BeginNormalPaletteFade de negro (la paleta de "POWERED BY").
    fade.set(BLACK, 1);
    void fade.to(BLACK, 0);
    await everyFrame(scene, (frame) => {
      if (skipped) return true;
      // Task_ExpansionIntro_HandleBlend: oscurecer los créditos con BLDY de 31 a 0 (de 16 hacia abajo se nota).
      credits.setAlpha(1 - Math.min(16, Math.max(0, 31 - frame)) / 16);

      // SpriteCallback_DizzyWalking.
      if (dizzyMode === 'walk') {
        dizzyX--;
        if (dizzyX <= DIZZY_COLLISION_POS_X) {
          dizzyMode = 'dizzy';
          dizzyAnim = 0;
        }
        if (dizzyTimer % 16 === 0 && Math.floor(dizzyTimer / 16) > 2) ctx.audio?.playSound(data.sounds.hop);
        dizzyTimer++;
      }
      const walk = dizzyMode === 'walk';
      const seq = walk ? DIZZY_WALK : DIZZY_STARS;
      const speed = walk ? DIZZY_ANIM_SPEED : DIZZY_STARS_SPEED;
      dizzy.setFrame(seq[Math.floor(dizzyAnim / speed) % seq.length] ?? 0).setX(dizzyX);
      dizzyAnim++;

      // SpriteCallback_PorygonFlying / SpriteCallback_PorygonHit.
      if (poryMode === 'fly') {
        if (poryTimer >= PORYGON_WAIT_TIME) {
          poryX += 6;
          poryY += poryTimer % 32 >= 16 ? -1 : 1;
          if (poryX >= PORYGON_COLLISION_POS_X) {
            poryMode = 'hit';
            pory.setFrame(1);
            poryTimer = -1;
            ctx.audio?.playSound(data.sounds.slap);
            if (data.cry) void ctx.audio?.playCry(data.cry.species, { volume: data.cry.volume });
          }
        }
        poryTimer++;
      } else if (poryMode === 'hit') {
        poryX -= 2;
        poryY = Math.trunc(sin2(180 + poryTimer * 4) / 128);
        if (poryTimer >= 48) {
          poryMode = 'up';
          poryAnim = 0;
        }
        // Cada 8 fotogramas alterna la paleta variocolor y la normal.
        if (poryTimer % 8 === 0) pory.setTexture(textureKey(poryTimer % 16 === 0 ? data.porygonShiny : data.porygon), 1);
        poryTimer++;
      } else {
        // sAnimCmd_PorygonGoUp: el fotograma del golpe 20 y luego el de subir.
        pory.setFrame(poryAnim >= 20 ? 2 : 1);
        poryAnim++;
      }
      pory.setPosition(poryX, PORY_POS_Y + poryY);
      return frame >= INTRO_FRAMES;
    }).done;
    if (skipped) {
      // Al pulsar: todo a negro de golpe.
      fade.set(BLACK, 1);
    } else {
      ctx.input.cancel();
      await fade.to(BLACK, 1);
    }
  } finally {
    for (const o of objects.all) o.destroy();
  }
};
