import { pokeblockFeel, pokeblockLevel, text as tr, type Pokeblock } from '@pokejs/core';
import { measureText, wrapText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { ScrollArrow } from '../gba/ScrollArrow';
import { runGbaMenu, runYesNo } from './GbaMenu';
import { ListCursor } from './ListCursor';
import { BLACK, ScreenFade, Wobble, image, loadImages, wait, waitOrPress } from './screenFx';
import { framesPerChar } from './settings';
import { MENU_DEPTH, destroyAll, textureKey, type MenuContext } from './ui';
import { runUsePokeblock } from './UsePokeblockScreen';

/**
 * Para qué se abre el estuche (PBLOCK_CASE_*): en el campo (USAR, TIRAR, CANCELAR), en el combate safari (USAR,
 * CANCELAR), en un comedero (USAR, CANCELAR) o para la dama de Lilycove (DAR, CANCELAR).
 */
export type PokeblockCaseMode = 'field' | 'battle' | 'feeder' | 'lady';

const DIR = 'pokeblock';
// Ventanas (sWindowTemplates de pokeblock.c), en casillas.
const WIN_TITLE = { left: 2, top: 1, width: 9 } as const;
const WIN_LIST = { left: 15, top: 1 } as const;
const WIN_FEEL = { left: 11, top: 17 } as const;
const WIN_TOSS_MSG = { left: 2, top: 15, width: 27, height: 4 } as const;
const FLAVOR_WINDOWS = ['WIN_SPICY', 'WIN_DRY', 'WIN_SWEET', 'WIN_BITTER', 'WIN_SOUR'] as const;
/** MAX_MENU_ITEMS: filas de la lista. */
const MAX_MENU_ITEMS = 9;
/** CHAR_BLOCK_1 (0x57): el "Lv" va a 87 px del principio del nombre. */
const LEVEL_X = 0x57;

/** Los cinco sabores, en el orden de la pantalla. */
const flavorValues = (b: Pokeblock): number[] => [b.spicy, b.dry, b.sweet, b.bitter, b.sour];

export interface PokeblockCaseOptions {
  /** Los Pokécubos del estuche (gSaveBlock1Ptr->pokeblocks, ya compactados). */
  readonly pokeblocks: () => readonly Pokeblock[];
  /** TIRAR (TossPokeblock) y SELECT (SwapPokeblockMenuItems). */
  readonly toss: (index: number) => Promise<void>;
  readonly move: (from: number, to: number) => Promise<void>;
  /** USAR en el campo (darle el Pokécubo a un Pokémon, use_pokeblock.c): el estuche vuelve al terminar. */
  readonly useOnField?: (index: number) => Promise<void>;
}

/** Fila y desplazamiento guardados entre aperturas (sSavedPokeblockData). */
const saved = { selectedRow: 0, scrollOffset: 0 };

/** ResetPokeblockScrollPositions. */
export const resetPokeblockCaseScroll = (): void => {
  saved.selectedRow = 0;
  saved.scrollOffset = 0;
};

/**
 * El Estuche de Pokécubos (pokeblock.c): el fondo con el estuche que se agita al mover el cursor, la lista con el
 * nivel de cada Pokécubo y "Stow CASE." al final, los iconos de sus sabores y su suavidad, SELECT para cambiarlos de
 * sitio y el menú de acciones del modo. Devuelve el Pokécubo elegido para usar (batalla, comedero, dama) o -1.
 */
export const runPokeblockCase = async (ctx: MenuContext, mode: PokeblockCaseMode, options: PokeblockCaseOptions): Promise<number> => {
  const { scene } = ctx;
  const depth = MENU_DEPTH + 30;
  await loadImages(ctx, [
    `${DIR}/menu_bg.png`, `${DIR}/case.png`, `${DIR}/highlight_blue.png`, `${DIR}/highlight_red.png`, `${DIR}/flavor_none.png`,
    ...[0, 1, 2, 3, 4].map((i) => `${DIR}/flavor_${i}.png`),
  ]);
  if (!scene.textures.exists('pokeblock:swap_line')) {
    await ctx.load(() => scene.load.spritesheet('pokeblock:swap_line', ctx.asset(`${DIR}/swap_line.png`), { frameWidth: 16, frameHeight: 16 }));
  }
  const objects: { destroy(): void }[] = [];
  const add = <T extends { destroy(): void }>(o: T): T => {
    objects.push(o);
    return o;
  };
  const txt = (x: number, y: number, value: string, font: 'normal' | 'narrow' = 'normal', d = depth + 2): GbaText =>
    add(new GbaText(scene, x, y, value, { font, colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(d));

  add(image(ctx, `${DIR}/menu_bg.png`, 0, 0, depth));
  // El estuche (CreatePokeblockCaseSprite(56, 64)): se agita al mover el cursor (sAffineAnim_PokeblockCaseShake).
  const caseSprite = add(scene.add.image(56, 64, textureKey(`${DIR}/case.png`)).setScrollFactor(0).setDepth(depth + 1));
  const wobble = new Wobble(scene, caseSprite);

  // Título (el nombre del estuche centrado en 0x48 px) y los sabores.
  const title = ctx.catalog.items.get('pokeblock_case' as never)?.name ?? '';
  txt(WIN_TITLE.left * 8 + Math.floor((0x48 - measureText('normal', title)) / 2), WIN_TITLE.top * 8 + 1, title);
  FLAVOR_WINDOWS.forEach((w, i) => {
    // WIN_SPICY/DRY/SWEET en la columna 2 y WIN_BITTER/SOUR en la 8 (filas 13, 15 y 17).
    txt((i < 3 ? 2 : 8) * 8, ((i % 3) * 2 + 13) * 8 + 1, tr(`pokeblock.${w}`));
  });
  // Iconos de los sabores ((i / 3 * 6) + 1, (i % 3 * 2) + 13) y la suavidad.
  const icons = [0, 1, 2, 3, 4].map((i) =>
    add(scene.add.image((Math.floor(i / 3) * 6 + 1) * 8, ((i % 3) * 2 + 13) * 8, textureKey(`${DIR}/flavor_none.png`)).setOrigin(0).setScrollFactor(0).setDepth(depth + 1)),
  );
  const feel = txt(WIN_FEEL.left * 8 + 4, WIN_FEEL.top * 8 + 1, '');

  // Lista: 9 filas de 16 px en la fuente estrecha; resaltado (casilla 0x5 azul o roja) de 14×2 casillas.
  const lx = WIN_LIST.left * 8;
  const ly = WIN_LIST.top * 8;
  const highlight = (key: 'blue' | 'red') =>
    add(scene.add.tileSprite(15 * 8, 8, 14 * 8, 16, textureKey(`${DIR}/highlight_${key}.png`)).setOrigin(0).setScrollFactor(0).setDepth(depth + 1));
  const blue = highlight('blue');
  const red = highlight('red').setVisible(false);
  const names = Array.from({ length: MAX_MENU_ITEMS }, (_, i) => txt(lx + 1, ly + 1 + i * 16, '', 'narrow'));
  const levels = Array.from({ length: MAX_MENU_ITEMS }, (_, i) => txt(lx + 1 + LEVEL_X, ly + 1 + i * 16, '', 'narrow'));
  const upArrow = add(new ScrollArrow(scene, 0xb0, 8, 'up', depth + 3));
  const downArrow = add(new ScrollArrow(scene, 0xb0, 0x98, 'down', depth + 3));
  // Línea de intercambio (CreateSwapLineSprites con 7 sprites, x2 = 128).
  const swapLine = Array.from({ length: 7 }, (_, i) =>
    add(scene.add.image(i * 16 + 128, 0, 'pokeblock:swap_line', i === 0 ? 0 : 1).setScrollFactor(0).setDepth(depth + 3).setVisible(false)),
  );

  /** Los Pokécubos y, al final, guardar el estuche. */
  let blocks = options.pokeblocks();
  const list = new ListCursor(blocks.length + 1, MAX_MENU_ITEMS, saved.scrollOffset, saved.selectedRow);
  /** SetMenuItemsCountAndMaxShowed y LimitMenuScrollAndRow: tras tirar uno, moverlo o darlo. */
  const recount = (): void => {
    blocks = options.pokeblocks();
    list.resize(blocks.length + 1);
  };

  const label = (b: Pokeblock): string => tr(`gPokeblockNames_${b.color}`);
  /** DrawPokeblockInfo: los sabores que tiene y su suavidad (nada en "Stow CASE."). */
  const drawInfo = (): void => {
    const block = blocks[list.index];
    icons.forEach((icon, i) => icon.setTexture(textureKey(`${DIR}/${block && (flavorValues(block)[i] ?? 0) > 0 ? `flavor_${i}` : 'flavor_none'}.png`)));
    feel.setText(block ? String(pokeblockFeel(block)).padStart(2, ' ') : '');
  };
  const render = (swapFrom: number | null = null): void => {
    for (let i = 0; i < MAX_MENU_ITEMS; i++) {
      const index = list.scroll + i;
      const block = i < list.shown ? blocks[index] : undefined;
      names[i]!.setText(block ? label(block) : i < list.shown && index === blocks.length ? tr('pokeblock.sText_StowCase') : '');
      levels[i]!.setText(block ? tr('pokeblock.sText_LvVar1', { STR_VAR_1: String(pokeblockLevel(block)) }) : '');
    }
    blue.setY((list.row * 2 + 1) * 8).setVisible(swapFrom === null);
    const swapRow = swapFrom === null ? -1 : swapFrom - list.scroll;
    red.setVisible(swapRow >= 0 && swapRow < list.shown).setY((swapRow * 2 + 1) * 8);
    upArrow.sprite.setVisible(list.above);
    downArrow.sprite.setVisible(list.below);
    if (swapFrom === null) drawInfo();
  };

  /** Mueve con las flechas (y página con izquierda/derecha: LIST_MULTIPLE_SCROLL_DPAD). */
  const moveCursor = (button: string): boolean => {
    if (button === 'up' || button === 'down') return list.move(button === 'down');
    if (button === 'left' || button === 'right') return list.page(button === 'right');
    return false;
  };

  const msgText = txt(WIN_TOSS_MSG.left * 8, WIN_TOSS_MSG.top * 8 + 1, '', 'normal', depth + 12);
  /** DisplayMessageAndContinueTask: escribe a la velocidad de OPCIONES (A/B acelera). */
  const print = async (value: string): Promise<void> => {
    const shown = wrapText('normal', value, WIN_TOSS_MSG.width * 8);
    const perChar = framesPerChar();
    let n = 0;
    msgText.setText('');
    while (n < shown.length) {
      if (await waitOrPress(ctx, perChar, ['a', 'b'])) n = shown.length;
      else n++;
      msgText.setText(shown.slice(0, n));
    }
  };

  /** PokeblockAction_Toss: "¿Tirar este X?" sí/no y "Se tiró el X.". */
  const tossFlow = async (index: number): Promise<void> => {
    const block = blocks[index];
    if (!block) return;
    upArrow.sprite.setVisible(false);
    downArrow.sprite.setVisible(false);
    const box = new GbaWindow(scene, WIN_TOSS_MSG, { frame: 'dialog', depth: depth + 10 });
    try {
      await print(tr('pokeblock.sText_ThrowAwayVar1', { STR_VAR_1: label(block) }));
      if (await runYesNo(ctx, 21, 9, depth + 20)) {
        await print(tr('pokeblock.sText_Var1ThrownAway', { STR_VAR_1: label(block) }));
        await ctx.input.next(['a', 'b']);
        ctx.sound('select');
        await options.toss(index);
        recount();
      }
    } finally {
      box.destroy();
      msgText.setText('');
    }
  };

  const actions: { label: string; id: 'use' | 'toss' | 'cancel' | 'give' }[] =
    mode === 'field'
      ? [{ label: tr('gMenuText_Use'), id: 'use' }, { label: tr('gMenuText_Toss'), id: 'toss' }, { label: tr('gText_Cancel2'), id: 'cancel' }]
      : [{ label: tr(mode === 'lady' ? 'gMenuText_Give2' : 'gMenuText_Use'), id: mode === 'lady' ? 'give' : 'use' }, { label: tr('gText_Cancel2'), id: 'cancel' }];

  render();
  const fade = new ScreenFade(scene, BLACK, 1);
  let chosen = -1;
  try {
    await fade.to(BLACK, 0);
    for (;;) {
      const button = await ctx.input.nextRepeating();
      if (button === 'select' && list.index < blocks.length) {
        // SELECT: elegir el que se mueve (resaltado rojo) y adónde (la línea de intercambio).
        ctx.sound('select');
        const from = list.index;
        for (;;) {
          render(from);
          swapLine.forEach((s) => s.setY(list.row * 16 + 8 + 1).setVisible(true));
          const b = await ctx.input.nextRepeating();
          if (moveCursor(b)) {
            ctx.sound('select');
            wobble.start();
            continue;
          }
          if (b === 'select' || b === 'a' || b === 'b') {
            ctx.sound('select');
            const to = list.index;
            swapLine.forEach((s) => s.setVisible(false));
            // UpdatePokeblockSwapMenu: con B no se mueve; si se suelta encima o justo debajo, tampoco.
            if (b !== 'b' && from !== to && from !== to - 1) await options.move(from, to);
            if (from < to) list.move(false);
            recount();
            break;
          }
        }
        render();
        continue;
      }
      if (moveCursor(button)) {
        ctx.sound('select');
        wobble.start();
        render();
        continue;
      }
      if (button === 'b' || (button === 'a' && list.index === blocks.length)) {
        // LIST_CANCEL o "Stow CASE.": se cierra sin elegir.
        ctx.sound('select');
        break;
      }
      if (button !== 'a') continue;
      ctx.sound('select');
      const index = list.index;
      upArrow.sprite.setVisible(false);
      downArrow.sprite.setVisible(false);
      const tall = actions.length === 3;
      const pick = await runGbaMenu(ctx, actions.map((a) => a.label), { left: 7, top: tall ? 5 : 7, width: 6, height: tall ? 6 : 4, cancellable: true, wrap: false, depth: depth + 10 });
      const action = actions[pick]?.id ?? 'cancel';
      if (action === 'toss') await tossFlow(index);
      else if (action === 'use' && mode === 'field') {
        if (options.useOnField) {
          await fade.to(BLACK, 1);
          // La otra pantalla trae su fundido: el estuche se esconde mientras tanto.
          const toggle = (on: boolean): void => {
            for (const o of objects) (o as unknown as { setVisible?: (v: boolean) => void }).setVisible?.(on);
          };
          toggle(false);
          fade.set(BLACK, 0);
          await options.useOnField(index);
          fade.set(BLACK, 1);
          toggle(true);
          swapLine.forEach((s) => s.setVisible(false));
          recount();
          render();
          await fade.to(BLACK, 0);
        }
      } else if (action === 'use' || action === 'give') {
        chosen = index;
        break;
      }
      render();
    }
    saved.selectedRow = list.row;
    saved.scrollOffset = list.scroll;
    await fade.to(BLACK, 1);
    await wait(scene, 1);
  } finally {
    wobble.stop();
    fade.destroy();
    destroyAll(objects);
  }
  return chosen;
};

/** El estuche con lo que cambia en la partida (tirar y ordenar, PokeblockService). */
export const pokeblockCaseScreen = (ctx: MenuContext, mode: PokeblockCaseMode): Promise<number> =>
  runPokeblockCase(ctx, mode, {
    pokeblocks: () => ctx.app.pokeblocks.list(),
    toss: async (index) => ctx.app.pokeblocks.toss(index),
    move: async (from, to) => ctx.app.pokeblocks.move(from, to),
    // UsePokeblockOnField: ChooseMonToGivePokeblock y vuelta al estuche.
    useOnField: async (index) => {
      const block = ctx.app.pokeblocks.list()[index];
      if (!block) return;
      await runUsePokeblock(ctx, {
        party: () => ctx.app.queries.player()?.party ?? [],
        blockName: tr(`gPokeblockNames_${block.color}`),
        feed: (partyIndex) => ctx.app.pokeblocks.feed(partyIndex, index),
      });
    },
  });
