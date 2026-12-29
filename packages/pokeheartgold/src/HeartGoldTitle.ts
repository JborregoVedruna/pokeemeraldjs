import { BLACK, FRAME_MS, GbaText, MENU_DEPTH, WHITE, destroyAll, disposables, everyFrame, image, loadImages, measureText, playStoryboard, textureKey, tween } from '@pokejs/pokeengine';
import type { MenuContext, ScreenFade, TitleSequence } from '@pokejs/pokeengine';
import type { HeartGoldData } from './HeartGoldData';

const [WIDTH, HEIGHT] = [240, 160];
const TEXT = { fg: 0xffffff, shadow: 0x7a4a18 } as const;
/** Dónde flota Ho-Oh, y cuánto sube y baja. */
const MON = { x: 120, y: 118, rise: 3, frames: 128 } as const;

/** La película de introducción, si está, y la portada de HeartGold con aspecto de GBA: el resplandor dorado, Ho-Oh, el rótulo del original y PRESS START. */
export const heartGoldTitle = ({ movie, ...data }: Pick<HeartGoldData, 'title' | 'mainMenuBackground' | 'movie'>): TitleSequence => ({
  ...(movie ? { intro: (ctx, fade) => playStoryboard(ctx, movie, fade) } : {}),
  screen: (ctx, fade) => runTitle(ctx, data.title, fade),
  mainMenuBackground: data.mainMenuBackground,
});

/** Enseña la portada hasta que se pulsa A o START, o hasta que acaba su música. */
const runTitle = async (ctx: MenuContext, title: HeartGoldData['title'], fade: ScreenFade): Promise<'pressed' | 'timeout'> => {
  const { scene } = ctx;
  fade.set(WHITE, 1);
  await loadImages(ctx, [title.logo, title.glow]);
  await ctx.load(() => {
    if (!scene.textures.exists(textureKey(title.mon))) scene.load.spritesheet(textureKey(title.mon), ctx.asset(title.mon), { frameWidth: 64, frameHeight: 64 });
  });
  const { add, all } = disposables();
  try {
    add(scene.add.rectangle(0, 0, WIDTH, HEIGHT, BLACK).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH - 1));
    const glow = add(image(ctx, title.glow, 0, 0, MENU_DEPTH));
    const mon = add(scene.add.sprite(MON.x, MON.y, textureKey(title.mon), 0).setScrollFactor(0).setDepth(MENU_DEPTH + 1).setAlpha(0));
    add(image(ctx, title.logo, 0, -6, MENU_DEPTH + 2));
    const centered = (value: string, y: number): GbaText => {
      const line = add(new GbaText(scene, Math.round((WIDTH - measureText('normal', value)) / 2), y, value, { colors: TEXT }));
      line.setScrollFactor(0).setDepth(MENU_DEPTH + 3);
      return line;
    };
    const press = centered(title.texts.pressStart, 145);
    ctx.audio?.playMusic(title.music, { loop: false });
    void tween(scene, { targets: mon, alpha: 1, duration: 32 * FRAME_MS, delay: 48 * FRAME_MS });
    const moving = everyFrame(scene, (n) => {
      mon.setY(MON.y + Math.round(Math.sin((n / MON.frames) * Math.PI * 2) * MON.rise));
      glow.setAlpha(0.85 + 0.15 * Math.cos((n / MON.frames) * Math.PI));
      // Como en las portadas de GBA: 16 fotogramas sí y 16 no.
      press.setVisible((n & 16) === 0);
    });
    await fade.to(WHITE, 0);
    const ended = ctx.audio?.waitMusicEnd?.().then(() => 'timeout' as const) ?? new Promise<never>(() => undefined);
    const result = await Promise.race([ctx.input.next(['a', 'start']).then(() => 'pressed' as const), ended]);
    if (result === 'timeout') ctx.input.cancel();
    else ctx.audio?.stopMusic(267);
    moving.stop();
    await fade.to(WHITE, 1);
    return result;
  } finally {
    destroyAll(all);
  }
};
