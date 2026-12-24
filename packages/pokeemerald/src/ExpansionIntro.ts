import type { MenuContext, ScreenFade } from '@pokejs/pokeengine';
import { BLACK, MENU_DEPTH, animateFront, disposables, everyFrame, image, loadImages, shinyStars, textureKey } from '@pokejs/pokeengine';
import type { EmeraldIntroData } from './EmeraldIntroData';

type ExpansionIntroData = NonNullable<EmeraldIntroData['expansionIntro']>;

/** Créditos propios de pokejs: "PRET x RHH x JUAKYLC / POKEEMERALD EXPANSION JS", con el estilo de los de RHH. */
const CREDITS = 'pokejs/intro_credits.png';
/** El Pokémon de debajo: la hoja de frente variocolor, como sale el de un rival. */
const MON = { species: 'metagross', sheet: 'pokemon/metagross/front_shiny.png', x: 120, y: 124 };
const STARS = 'battle_anims/gold_stars.png';
/** Fotograma en el que hace su animación (con su grito y los destellos), ya con todo a la vista. */
const MON_START = 56;
/** Task_HandleExpansionIntro: fotogramas hasta el fundido de salida. */
const INTRO_FRAMES = 208;

/**
 * Intro de RHH (expansion_intro.c, EXPANSION_INTRO) tras el copyright, cambiada para pokejs (CLAUDE.md, sección 8):
 * "POWERED BY" aparece desde negro, los créditos se aclaran (BLDY de 31 a 0, efectivo de 16 a 0) junto con un Metagross
 * variocolor, que hace su animación de frente. A los 208 fotogramas (o al pulsar cualquier botón) se va a negro.
 */
export const runExpansionIntro = async (ctx: MenuContext, data: ExpansionIntroData, fade: ScreenFade): Promise<void> => {
  const { scene } = ctx;
  await loadImages(ctx, [data.poweredBy, CREDITS, STARS]);
  await ctx.load(() => {
    if (!scene.textures.exists(textureKey(MON.sheet))) scene.load.spritesheet(textureKey(MON.sheet), ctx.asset(MON.sheet), { frameWidth: 64, frameHeight: 64 });
  });
  const objects = disposables();
  const { add } = objects;
  add(scene.add.rectangle(0, 0, 240, 160, BLACK).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH));
  add(image(ctx, data.poweredBy, 0, 0, MENU_DEPTH + 1));
  const credits = add(image(ctx, CREDITS, 0, 0, MENU_DEPTH + 2).setAlpha(0));
  const mon = add(scene.add.sprite(MON.x, MON.y, textureKey(MON.sheet), 0).setScrollFactor(0).setDepth(MENU_DEPTH + 3).setAlpha(0));

  let skipped = false;
  void ctx.input.next(['a', 'b', 'start', 'select', 'up', 'down', 'left', 'right', 'l', 'r']).then(() => (skipped = true));
  let animation: { stop(): void } | null = null;
  let stars: Promise<void> = Promise.resolve();

  try {
    // BeginNormalPaletteFade de negro (la paleta de "POWERED BY").
    fade.set(BLACK, 1);
    void fade.to(BLACK, 0);
    await everyFrame(scene, (frame) => {
      if (skipped) return true;
      // Task_ExpansionIntro_HandleBlend: oscurecer los créditos con BLDY de 31 a 0 (de 16 hacia abajo se nota).
      const light = 1 - Math.min(16, Math.max(0, 31 - frame)) / 16;
      credits.setAlpha(light);
      mon.setAlpha(light);
      if (frame >= MON_START && !animation) {
        animation = animateFront(scene, mon, MON.species);
        void ctx.audio?.playCry(MON.species);
        stars = shinyStars(scene, textureKey(STARS), MON.x, MON.y, MENU_DEPTH + 4, () => ctx.audio?.playSound(data.sounds.shiny));
      }
      return frame >= INTRO_FRAMES;
    }).done;
    if (skipped) {
      // Al pulsar: todo a negro de golpe.
      fade.set(BLACK, 1);
    } else {
      ctx.input.cancel();
      await fade.to(BLACK, 1);
    }
    // Si se corta a mitad, los destellos acaban tapados por el negro antes de seguir.
    await stars;
  } finally {
    (animation as { stop(): void } | null)?.stop();
    for (const o of objects.all) o.destroy();
  }
};
