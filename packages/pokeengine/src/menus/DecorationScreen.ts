import { text as tr, type DecorationController, type DecorationItemView } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow, type WindowRect } from '../gba/GbaWindow';
import { ScrollArrow } from '../gba/ScrollArrow';
import { runGbaMenu } from './GbaMenu';
import { MENU_DEPTH, destroyAll, type MenuContext } from './ui';

/** Ventanas de sDecorationWindowTemplates (en casillas, el interior sin el marco). */
const WINDOWS = {
  main: { left: 1, top: 1, width: 18, height: 8 },
  categories: { left: 1, top: 1, width: 13, height: 18 },
  summary: { left: 17, top: 1, width: 12, height: 2 },
  description: { left: 16, top: 13, width: 13, height: 6 },
} as const satisfies Record<string, WindowRect>;

const DEPTH = MENU_DEPTH + 20;
const BALL = { base: 'decor:ball_red', room: 'decor:ball_blue' } as const;
/** sDecorationItemsListMenuTemplate: FONT_NARROW, filas de 16 px desde y = 9, como mucho 8 a la vista. */
const LIST = { top: 9, row: 16, shown: 8 } as const;

type Mode = 'place' | 'toss';

/** Texto de una ventana en píxeles de pantalla. */
const label = (ctx: MenuContext, rect: WindowRect, x: number, y: number, value: string, font: 'normal' | 'narrow' = 'normal', gray = false): GbaText =>
  new GbaText(ctx.scene, rect.left * 8 + x, rect.top * 8 + y, value, { font, colors: gray ? TEXT_COLORS.gray : TEXT_COLORS.dark }).setDepth(DEPTH + 1).setScrollFactor(0);

/** "NOMBRE  xx/yy" (PrintDecorationCategoryMenuItem): el número alineado a la derecha en `width` píxeles. */
const categoryRow = (ctx: MenuContext, rect: WindowRect, x: number, y: number, width: number, name: string, owned: number, capacity: number, gray: boolean): GbaText[] => {
  const count = `${String(owned).padStart(2, ' ')}/${String(capacity).padStart(2, ' ')}`;
  return [label(ctx, rect, x, y + 1, name, 'normal', gray), label(ctx, rect, width - measureText('normal', count), y + 1, count, 'normal', gray)];
};

/**
 * El PC de adornos (decoration.c): DECORAR / GUARDAR / TIRAR / CANCELAR con su descripción en el cuadro de diálogo,
 * las categorías con "tenidos/caben", la lista de la categoría (bola roja si está en la base, azul si está en la
 * habitación) con su descripción, y lo que se hace en el mapa (colocar, guardar) fuera del menú.
 */
export const runDecorationMenu = async (ctx: MenuContext, controller: DecorationController): Promise<void> => {
  await ctx.load(() => {
    if (!ctx.scene.textures.exists(BALL.base)) ctx.scene.load.image(BALL.base, ctx.asset('decorations/ui/ball_red.png'));
    if (!ctx.scene.textures.exists(BALL.room)) ctx.scene.load.image(BALL.room, ctx.asset('decorations/ui/ball_blue.png'));
  });
  const descriptions = controller.menuDescriptions();
  const actions = [tr('gText_Decorate'), tr('gText_PutAway'), tr('gText_Toss2'), tr('gText_Cancel')];
  let cursor = 0;
  try {
    for (;;) {
      ctx.dialog.showInstant(descriptions[cursor] ?? '');
      // AddDecorationWindow(WINDOW_MAIN_MENU): el ancho de la opción más larga (como mucho 18).
      const width = Math.min(WINDOWS.main.width, Math.ceil((8 + Math.max(...actions.map((a) => measureText('normal', a)))) / 8) + 1);
      const picked = await runGbaMenu(ctx, actions, {
        ...WINDOWS.main, width, initial: cursor, depth: DEPTH, onMove: (i) => {
          cursor = i;
          ctx.dialog.showInstant(descriptions[i] ?? '');
        },
      });
      if (picked < 0 || picked === 3) return;
      cursor = picked;
      if (picked === 1) {
        const why = controller.checkPutAway();
        if (why) await ctx.say(why);
        else {
          ctx.dialog.close();
          await ctx.inWorld(() => controller.putAway());
        }
        continue;
      }
      const why = controller.checkAny();
      if (why) {
        await ctx.say(why);
        continue;
      }
      ctx.dialog.close();
      await categories(ctx, controller, picked === 0 ? 'place' : 'toss');
    }
  } finally {
    ctx.dialog.close();
  }
};

/** Las categorías (InitDecorationCategoriesWindow): al DECORAR en la habitación solo MUÑECO y COJÍN en color. */
const categories = async (ctx: MenuContext, controller: DecorationController, mode: Mode): Promise<void> => {
  let cursor = 0;
  for (;;) {
    const cats = controller.categories();
    const rect = WINDOWS.categories;
    const objects: { destroy(): void }[] = [new GbaWindow(ctx.scene, rect, { depth: DEPTH })];
    cats.forEach((c, i) => objects.push(...categoryRow(ctx, rect, 8, i * 16, 104, c.name, c.owned, c.capacity, mode === 'place' && c.disabled)));
    // Las filas ya están dibujadas: el menú solo pone el cursor (textos vacíos sobre la misma ventana).
    const picked = await runGbaMenu(ctx, [...cats.map(() => ''), tr('gText_Cancel')], { ...rect, initial: cursor, depth: DEPTH, textTop: 1 }).finally(() => destroyAll(objects));
    const category = cats[picked];
    if (picked < 0 || !category) return;
    cursor = picked;
    await items(ctx, controller, mode, category.id);
  }
};

/** La lista de una categoría (InitDecorationItemsWindow) con el resumen arriba a la derecha y la descripción. */
const items = async (ctx: MenuContext, controller: DecorationController, mode: Mode, category: string): Promise<void> => {
  const { scene } = ctx;
  let index = 0;
  let top = 0;
  for (;;) {
    const list = controller.items(category);
    const cat = controller.categories().find((c) => c.id === category);
    const gray = mode === 'place' && !!cat?.disabled;
    const rows: (DecorationItemView | null)[] = [...list, null];
    const shown = Math.min(LIST.shown, rows.length);
    index = Math.min(index, rows.length - 1);
    top = Math.max(0, Math.min(top, rows.length - shown));
    const rect = WINDOWS.categories;
    const objects: { destroy(): void }[] = [
      new GbaWindow(scene, rect, { depth: DEPTH }),
      new GbaWindow(scene, WINDOWS.summary, { depth: DEPTH }),
      new GbaWindow(scene, WINDOWS.description, { depth: DEPTH }),
    ];
    if (cat) objects.push(...categoryRow(ctx, WINDOWS.summary, 0, 0, 96, cat.name, cat.owned, cat.capacity, false));
    const names: GbaText[] = [];
    const balls: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < shown; i++) {
      names.push(label(ctx, rect, 8, LIST.top + i * LIST.row, '', 'narrow', gray));
      balls.push(scene.add.image(rect.left * 8 + 92, rect.top * 8 + LIST.top + i * LIST.row + 2, BALL.base).setOrigin(0).setDepth(DEPTH + 1).setScrollFactor(0));
    }
    const arrow = label(ctx, rect, 0, LIST.top, tr('gText_SelectorArrow3'), 'narrow');
    const description = new GbaText(scene, WINDOWS.description.left * 8, WINDOWS.description.top * 8 + 1, '', { colors: TEXT_COLORS.dark, wrapWidth: WINDOWS.description.width * 8 })
      .setDepth(DEPTH + 1)
      .setScrollFactor(0);
    // AddScrollIndicatorArrowPairParameterized(SCROLL_ARROW_UP, 0x3c, 0x0c, 0x94…).
    const up = new ScrollArrow(scene, 60, 12, 'up', DEPTH + 3);
    const down = new ScrollArrow(scene, 60, 148, 'down', DEPTH + 3);
    objects.push(...names, ...balls, arrow, description, up, down);
    const render = (): void => {
      if (index < top) top = index;
      if (index >= top + shown) top = index - shown + 1;
      for (let i = 0; i < shown; i++) {
        const row = rows[top + i];
        names[i]?.setText(row === undefined ? '' : row === null ? tr('gText_Cancel') : row.name).setColors(row === null || !gray ? TEXT_COLORS.dark : TEXT_COLORS.gray);
        const ball = balls[i];
        if (ball) {
          const use = row?.use ?? null;
          ball.setVisible(use !== null);
          if (use) ball.setTexture(BALL[use]);
        }
      }
      arrow.setY(rect.top * 8 + LIST.top + (index - top) * LIST.row);
      const current = rows[index];
      description.setText(current ? current.description : tr('gText_GoBackPrevMenu'));
      up.setVisible(top > 0);
      down.setVisible(top + shown < rows.length);
    };
    render();
    // Lo que se elige se hace con las ventanas cerradas (colocar) o con ellas a la vista (mensajes).
    let chosen: number | null = null;
    try {
      for (;;) {
        const button = await ctx.input.nextRepeating();
        const n = rows.length;
        if (button === 'up' && index > 0) {
          index--;
          ctx.sound('select');
          render();
        } else if (button === 'down' && index < n - 1) {
          index++;
          ctx.sound('select');
          render();
        } else if (button === 'b' || (button === 'a' && rows[index] === null)) {
          ctx.sound('select');
          return;
        } else if (button === 'a') {
          ctx.sound('select');
          if (mode === 'toss') {
            const check = controller.checkToss(category, index);
            if (!check.ok) await ctx.say(check.message);
            else if (await ctx.say(check.message, true)) await ctx.say(controller.toss(category, index));
            break;
          }
          const why = controller.checkPlace(category, index);
          if (why) {
            await ctx.say(why);
            continue;
          }
          chosen = index;
          break;
        }
      }
    } finally {
      destroyAll(objects);
    }
    if (chosen !== null) {
      const pick = chosen;
      await ctx.inWorld(() => controller.place(category, pick));
    }
  }
};
