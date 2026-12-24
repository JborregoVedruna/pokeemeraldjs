import { text as tr } from '@pokejs/core';
import Phaser from 'phaser';
import type { StarterOption } from '@pokejs/core';
import { FONT, MENU_DEPTH, destroyAll, text, textureKey, type MenuContext } from './ui';

const FRAME_MS = 1000 / 60;
type Disposable = { destroy(): void };

/** Un cambio gradual, como promesa. */
const tween = (scene: Phaser.Scene, config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> =>
  new Promise((resolve) => scene.tweens.add({ ...config, onComplete: () => resolve() }));

/** Fotogramas de pokeball_selection.png (bloques de 32×32). */
const BALL_STILL = 0;
const BALL_RIGHT = 1;
const BALL_LEFT = 2;
const HAND = 3;
/** sAnim_Pokeball_Moving: (fotograma, duración en fotogramas). */
const WOBBLE: readonly (readonly [number, number])[] = [
  [BALL_RIGHT, 4], [BALL_STILL, 4], [BALL_LEFT, 4], [BALL_STILL, 4], [BALL_RIGHT, 4], [BALL_STILL, 4], [BALL_LEFT, 4], [BALL_STILL, 4],
  [BALL_STILL, 32], [BALL_RIGHT, 8], [BALL_STILL, 8], [BALL_LEFT, 8], [BALL_STILL, 8], [BALL_RIGHT, 8], [BALL_STILL, 8], [BALL_LEFT, 8], [BALL_STILL, 8],
];
const WOBBLE_LENGTH = WOBBLE.reduce((n, [, d]) => n + d, 0);
/** El fotograma de la bola que se balancea en ese momento. */
const wobbleFrame = (t: number): number => {
  let left = t % WOBBLE_LENGTH;
  for (const [frame, duration] of WOBBLE) {
    if (left < duration) return frame;
    left -= duration;
  }
  return BALL_STILL;
};

/**
 * Lo que pone cada juego en la pantalla de elegir inicial (`GameDefinition.starterScreen`): en Esmeralda, la
 * mochila de Birch. Coordenadas en píxeles salvo `labelCoords` (casillas). Los textos son etiquetas de los
 * scripts del juego.
 */
export interface StarterScreenData {
  readonly background: string;
  /** 32×128: bola quieta, inclinada a la derecha, a la izquierda y la mano. */
  readonly balls: string;
  readonly circle: string;
  readonly texts: { readonly inTrouble: string; readonly confirm: string };
  readonly ballCoords: readonly (readonly [number, number])[];
  readonly cursorCoords: readonly (readonly [number, number])[];
  readonly labelCoords: readonly (readonly [number, number])[];
  readonly monPosition: readonly [number, number];
}

/**
 * Elección del inicial (starter_choose.c): la mochila del profesor sobre la hierba con tres
 * Poké Balls; la mano flota sobre la elegida, que se mueve, y una etiqueta oscurecida dice
 * su categoría y su nombre. Con A sale el Pokémon dentro de un círculo blanco que crece y
 * sube al centro, suena su grito y se pregunta si se elige. Devuelve el índice elegido.
 */
export const runStarterChoose = async (ctx: MenuContext, starters: readonly StarterOption[], data: StarterScreenData | undefined): Promise<number> => {
  const { scene } = ctx;
  if (!data || starters.length === 0) return 0;
  const fronts = starters.map((s) => ctx.catalog.species.get(s.speciesId)?.sprites.front ?? null);
  await ctx.load(() => {
    for (const p of [data.background, data.circle]) if (!scene.textures.exists(textureKey(p))) scene.load.image(textureKey(p), ctx.asset(p));
    if (!scene.textures.exists(textureKey(data.balls))) scene.load.spritesheet(textureKey(data.balls), ctx.asset(data.balls), { frameWidth: 32, frameHeight: 32 });
    for (const f of fronts) if (f && !scene.textures.exists(textureKey(f))) scene.load.spritesheet(textureKey(f), ctx.asset(f), { frameWidth: 64, frameHeight: 64 });
  });

  const objects: Disposable[] = [];
  const add = <T extends Disposable>(o: T): T => {
    objects.push(o);
    return o;
  };
  add(scene.add.image(0, 0, textureKey(data.background)).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH));
  const balls = data.ballCoords.slice(0, starters.length).map(([x, y]) =>
    add(scene.add.sprite(x, y, textureKey(data.balls), BALL_STILL).setScrollFactor(0).setDepth(MENU_DEPTH + 2)));
  const hand = add(scene.add.sprite(0, 0, textureKey(data.balls), HAND).setScrollFactor(0).setDepth(MENU_DEPTH + 3));
  const fade = add(scene.add.rectangle(0, 0, 240, 160, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH + 400));

  let selection = Math.min(1, starters.length - 1);
  let frame = 0;
  let animating = true;
  // Cada fotograma: la mano flota (Sin(data[1], 8), +4 por fotograma) y la bola elegida se mueve.
  const onUpdate = (): void => {
    frame++;
    const [hx, hy] = data.cursorCoords[selection] ?? [120, 56];
    hand.setPosition(hx, hy + Math.round(Math.sin((((frame * 4) & 0xff) / 256) * Math.PI * 2) * 8)).setVisible(animating);
    balls.forEach((b, i) => b.setFrame(i === selection && animating ? wobbleFrame(frame) : BALL_STILL));
  };
  let acc = 0;
  const tick = (_t: number, delta: number): void => {
    acc += delta;
    while (acc >= FRAME_MS) {
      acc -= FRAME_MS;
      onUpdate();
    }
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, tick);

  // Etiqueta: caja oscurecida (WIN0 con BLDY 7) de 13×4 casillas con la categoría y el nombre.
  let label: Disposable[] = [];
  const showLabel = (): void => {
    destroyAll(label);
    const [lx, ly] = data.labelCoords[selection] ?? [0, 0];
    const s = starters[selection];
    if (!s) return;
    const left = lx * 8 - 4;
    const width = 13 * 8 + 8;
    const box = scene.add.rectangle(left, ly * 8, width, 32, 0x000000, 7 / 16).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH + 4);
    const style = { ...FONT, color: '#f8f8f8', shadow: { offsetX: 1, offsetY: 1, color: '#707070', fill: true } };
    const category = text(scene, left + width / 2, ly * 8 + 2, tr('starter.category', { category: s.category }), { ...style, fontSize: '8px' }, MENU_DEPTH + 5).setOrigin(0.5, 0);
    const name = text(scene, left + width / 2, ly * 8 + 17, s.name, style, MENU_DEPTH + 5).setOrigin(0.5, 0);
    label = [box, category, name];
  };

  try {
    await tween(scene, { targets: fade, alpha: 0, duration: 16 * FRAME_MS });
    for (;;) {
      animating = true;
      showLabel();
      void ctx.dialog.show([data.texts.inTrouble.replace(/\\n/g, '\n')], 'none', false);
      ctx.dialog.setPassThrough(true);
      let button: string;
      for (;;) {
        button = await ctx.input.next(['left', 'right', 'a']);
        if (button === 'a') break;
        if (button === 'left' && selection > 0) selection--;
        else if (button === 'right' && selection < starters.length - 1) selection++;
        else continue;
        showLabel();
      }
      ctx.dialog.setPassThrough(false);
      destroyAll(label);
      label = [];
      animating = false;
      // El círculo blanco y el Pokémon crecen (afín de 15 pasos) y suben al centro (4 y 2 px por fotograma).
      const [bx, by] = data.ballCoords[selection] ?? [120, 88];
      const [mx, my] = data.monPosition;
      const travel = Math.max(Math.abs(mx - bx) / 4, Math.abs(my - by) / 2, 15) * FRAME_MS;
      const circle = scene.add.image(bx, by, textureKey(data.circle)).setScrollFactor(0).setDepth(MENU_DEPTH + 6).setScale(20 / 256);
      const front = fronts[selection];
      const mon = front && scene.textures.exists(textureKey(front))
        ? scene.add.image(bx, by, textureKey(front), 0).setScrollFactor(0).setDepth(MENU_DEPTH + 7).setScale(16 / 256)
        : null;
      await Promise.all([
        tween(scene, { targets: circle, scale: 320 / 256, duration: 15 * FRAME_MS }),
        tween(scene, { targets: [circle, ...(mon ? [mon] : [])], x: mx, y: my, duration: travel }),
        mon ? tween(scene, { targets: mon, scale: 1, duration: 15 * FRAME_MS }) : Promise.resolve(),
      ]);
      const species = starters[selection];
      if (species) void ctx.audio?.playCry(species.speciesId);
      const yes = await ctx.dialog.show([data.texts.confirm], 'yesno');
      if (yes) {
        ctx.dialog.close();
        await tween(scene, { targets: fade, alpha: 1, duration: 16 * FRAME_MS });
        circle.destroy();
        mon?.destroy();
        return selection;
      }
      ctx.sound('select');
      circle.destroy();
      mon?.destroy();
    }
  } finally {
    scene.events.off(Phaser.Scenes.Events.UPDATE, tick);
    ctx.dialog.setPassThrough(false);
    ctx.dialog.close();
    destroyAll(label);
    destroyAll(objects);
  }
};
