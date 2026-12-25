import Phaser from 'phaser';
import { text as tr, type MartBuyController } from '@pokejs/core';
import { SCENE_KEYS } from '../constants';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { rightAligned } from '../gba/MoneyText';
import { ScrollArrow } from '../gba/ScrollArrow';
import { MoneyBox } from '../overworld/MoneyBox';
import { MENU_DEPTH, destroyAll, type MenuContext } from './ui';

/** MAX_ITEMS_SHOWN de shop.c. */
const VISIBLE = 8;
/** COLORID_GRAY_CURSOR: el cursor mientras se pregunta (LIGHT_GRAY con sombra DARK_GRAY). */
const GRAY_CURSOR: TextColors = { fg: 0xd5d5cd, shadow: 0x626262 };

/** Fundido a negro y desde negro (BeginNormalPaletteFade), sobre todo lo demás. */
const fade = (scene: Phaser.Scene, to: 0 | 1, cover: Phaser.GameObjects.Rectangle): Promise<void> =>
  new Promise((resolve) => {
    scene.tweens.add({ targets: cover, alpha: to, duration: 260, onComplete: () => resolve() });
  });

/**
 * Pantalla de compra del original (BuyMenu de shop.c): el mapa alrededor del jugador con la casilla de delante en
 * (64, 64), el fondo del menú (lista a la derecha, descripción abajo a la izquierda y el hueco del icono), la ventana
 * de dinero, la lista (fuente estrecha, precio alineado a 120 px, CANCELAR al final) con sus flechas, el icono y la
 * descripción del objeto marcado. Al elegir: el mensaje, EN LA MOCHILA y la cantidad con su precio, la confirmación
 * (SÍ/NO en 21,9) y la compra.
 */
export const runShopBuy = async (ctx: MenuContext, c: MartBuyController): Promise<void> => {
  const { scene } = ctx;
  await ctx.load(() => {
    if (!scene.textures.exists('shop:menu')) scene.load.image('shop:menu', ctx.asset('shop/menu.png'));
    if (!scene.textures.exists('items:return')) scene.load.image('items:return', ctx.asset('items/return_to_field_arrow.png'));
    for (const row of c.rows) if (row.icon && !scene.textures.exists(`items:${row.icon}`)) scene.load.image(`items:${row.icon}`, ctx.asset(row.icon));
  });
  const cover = scene.add.rectangle(0, 0, 240, 160, 0x000000).setOrigin(0).setAlpha(0).setDepth(MENU_DEPTH + 400).setScrollFactor(0);
  await fade(scene, 1, cover);
  const overworld = scene.scene.get(SCENE_KEYS.overworld) as Phaser.Scene & { shopView?: () => () => void };
  const restoreView = overworld?.shopView?.() ?? (() => undefined);
  const objects: { destroy(): void }[] = [];
  let listObjects: { destroy(): void }[] = [];
  let descObjects: { destroy(): void }[] = [];
  objects.push(scene.add.image(0, 0, 'shop:menu').setOrigin(0).setDepth(MENU_DEPTH).setScrollFactor(0));
  const money = new MoneyBox(scene, 'money', MENU_DEPTH + 5);
  money.show(c.money());
  objects.push(money);
  const total = c.rows.length + 1;
  const arrows = { up: new ScrollArrow(scene, 172, 12, 'up', MENU_DEPTH + 6), down: new ScrollArrow(scene, 172, 148, 'down', MENU_DEPTH + 6) };
  objects.push(arrows.up, arrows.down);
  let index = 0;
  let top = 0;
  const x0 = 14 * 8;
  const y0 = 2 * 8 + 1;
  const put = (list: { destroy(): void }[], x: number, y: number, value: string, colors: TextColors, font: 'normal' | 'narrow' = 'normal'): GbaText => {
    const t = new GbaText(scene, x, y, value, { colors, font }).setDepth(MENU_DEPTH + 4).setScrollFactor(0);
    list.push(t);
    return t;
  };
  /** La lista (BuyMenuPrintPriceInList) y el cursor con sus colores. */
  const drawList = (cursor: TextColors, showArrows: boolean): void => {
    destroyAll(listObjects);
    listObjects = [];
    for (let row = 0; row < VISIBLE; row++) {
      const k = top + row;
      if (k >= total) break;
      const y = y0 + row * 16;
      const r = c.rows[k];
      put(listObjects, x0 + 8, y, r ? r.label : tr('gText_Cancel2'), TEXT_COLORS.dark, 'narrow');
      if (r) {
        const price = put(listObjects, 0, y, r.price, TEXT_COLORS.dark, 'narrow');
        price.setX(x0 + 120 - price.width);
      }
    }
    put(listObjects, x0, y0 + (index - top) * 16, tr('gText_SelectorArrow2'), cursor);
    arrows.up.setVisible(showArrows && total > VISIBLE && top > 0);
    arrows.down.setVisible(showArrows && total > VISIBLE && top + VISIBLE < total);
  };
  /** Icono (en 20,84) y descripción (ventana 0,13 en 3,1) del marcado; CANCELAR: la flecha y "Dejar de comprar". */
  const describe = (withText: boolean): void => {
    destroyAll(descObjects);
    descObjects = [];
    const r = c.rows[index];
    const key = r?.icon ? `items:${r.icon}` : 'items:return';
    if (scene.textures.exists(key)) descObjects.push(scene.add.image(20, 84, key).setDepth(MENU_DEPTH + 4).setScrollFactor(0));
    if (withText) {
      const t = new GbaText(scene, 3, 13 * 8 + 1, r ? r.description : tr('gText_QuitShopping'), { colors: TEXT_COLORS.dark, wrapWidth: 14 * 8 - 6 }).setDepth(MENU_DEPTH + 4).setScrollFactor(0);
      descObjects.push(t);
    }
  };
  const showList = (): void => {
    drawList(TEXT_COLORS.dark, true);
    describe(true);
  };
  /** Mensaje en la ventana de mensajes (2,15 de 27×4, como el cuadro de diálogo). */
  const say = async (message: string, wait = true): Promise<void> => {
    await ctx.dialog.show(message.split('\n\n'), 'none', wait);
  };
  showList();
  await fade(scene, 0, cover);
  try {
    for (;;) {
      const b = await ctx.input.nextRepeating();
      if (b === 'up' || b === 'down') {
        const next = Math.max(0, Math.min(total - 1, index + (b === 'up' ? -1 : 1)));
        if (next === index) continue;
        index = next;
        if (index < top) top = index;
        if (index >= top + VISIBLE) top = index - VISIBLE + 1;
        ctx.sound('select');
        showList();
        continue;
      }
      if (b === 'b' || (b === 'a' && index >= c.rows.length)) {
        ctx.sound('select');
        break;
      }
      if (b !== 'a') continue;
      ctx.sound('select');
      // Se elige: cursor gris, sin flechas ni descripción.
      drawList(GRAY_CURSOR, false);
      describe(false);
      const ask = c.ask(index);
      if (ask.max <= 0) {
        await say(ask.message);
        ctx.dialog.close();
        showList();
        continue;
      }
      let quantity = 1;
      if (!ask.single) {
        await say(ask.message, false);
        const row = c.rows[index];
        const inBag: { destroy(): void }[] = [new GbaWindow(scene, { left: 1, top: 11, width: 12, height: 2 }, { depth: MENU_DEPTH + 20 })];
        put(inBag, 8, 11 * 8 + 1, tr('gText_InBagVar1', { STR_VAR_1: rightAligned(row ? c.inBag(row.itemId) : 0, 4) }), TEXT_COLORS.dark).setDepth(MENU_DEPTH + 21);
        try {
          quantity = await ctx.dialog.chooseQuantity({ max: ask.max, unitPrice: ask.unitPrice });
        } finally {
          destroyAll(inBag);
        }
        if (quantity <= 0) {
          ctx.dialog.close();
          showList();
          continue;
        }
      }
      const confirm = ask.single ? ask.message : c.confirmText(index, quantity);
      const yes = await ctx.dialog.show(confirm.split('\n\n'), 'yesno');
      if (!yes) {
        ctx.dialog.close();
        showList();
        continue;
      }
      const result = await c.buy(index, quantity);
      money.show(c.money());
      for (const m of result.messages) await say(m);
      ctx.dialog.close();
      showList();
    }
  } finally {
    await fade(scene, 1, cover);
    destroyAll(listObjects);
    destroyAll(descObjects);
    destroyAll(objects);
    ctx.dialog.close();
    restoreView();
    await fade(scene, 0, cover);
    cover.destroy();
  }
};
