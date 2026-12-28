import type { MoveLearnDialog, MoveRelearnerChoice, MoveRelearnerView } from '@pokejs/core';
import { text as tr } from '@pokejs/core';
import { measureText, wrapText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { ScrollArrow } from '../gba/ScrollArrow';
import { runYesNo } from './GbaMenu';
import { ScreenFade, BLACK, waitOrPress, wait } from './screenFx';
import { framesPerChar } from './settings';
import { runSummary } from './SummaryScreen';
import { MENU_DEPTH, destroyAll, type MenuContext } from './ui';

/** Categoría de cada movimiento en summary/category_icons.png (DAMAGE_CATEGORY_*). */
const CATEGORY_FRAME: Readonly<Record<string, number>> = { physical: 0, special: 1, status: 2 };

// Ventanas (sMoveRelearnerWindowTemplates, menu_specialized.c), en casillas.
const DESC = { left: 1, top: 1, width: 16, height: 12 } as const;
const LIST = { left: 19, top: 1, width: 10, height: 12 } as const;
const MSG = { left: 4, top: 15, width: 22, height: 4 } as const;
/** sMoveRelearnerYesNoMenuTemplate. */
const YESNO = { left: 22, top: 8 } as const;
/** ListMenu: 6 filas de 16 px (FONT_NORMAL), texto en item_X = 8, upText_Y = 1. */
const ROWS = 6;
const ROW_H = 16;

/**
 * La pantalla del Recordador de Movimientos (move_relearner.c y menu_specialized.c): sobre el fondo negro, la ventana
 * de combate a la izquierda (BATTLE MOVES: tipo, PP, potencia, precisión, el icono de categoría y la descripción),
 * la lista a la derecha (con CANCEL al final y flechas si no cabe) y los mensajes abajo con el sí/no a la derecha.
 * Izquierda/derecha (o L/R) cambia a la vista de concurso (CONTEST MOVES: categoría, APPEAL y JAM con sus corazones y
 * la descripción del efecto).
 * Con `next`, SELECT cambia de tipo de movimientos. `onChoose` recibe el movimiento elegido (o -1) y la interfaz de la
 * pantalla; devuelve true para cerrarla, o la lista nueva para seguir.
 */
export const runMoveRelearnerScreen = async (
  ctx: MenuContext,
  initial: MoveRelearnerView,
  onChoose: MoveRelearnerChoice,
): Promise<void> => {
  const { scene } = ctx;
  let view = initial;
  const leaveHelp = ctx.help(undefined, () => view.contest !== 'hidden');
  const depth = MENU_DEPTH + 20;
  await ctx.load(() => {
    if (!scene.textures.exists('summary:category_icons')) scene.load.spritesheet('summary:category_icons', ctx.asset('summary/category_icons.png'), { frameWidth: 16, frameHeight: 16 });
    if (!scene.textures.exists('summary:contest_hearts')) scene.load.spritesheet('summary:contest_hearts', ctx.asset('summary/contest_hearts.png'), { frameWidth: 8, frameHeight: 8 });
  });
  const objects: { destroy(): void }[] = [];
  const add = <T extends { destroy(): void }>(o: T): T => {
    objects.push(o);
    return o;
  };
  // SetBackdropFromColor(RGB_BLACK) y fundido desde negro.
  add(scene.add.rectangle(0, 0, 240, 160, BLACK).setOrigin(0).setScrollFactor(0).setDepth(depth - 1));
  add(new GbaWindow(scene, DESC, { depth }));
  add(new GbaWindow(scene, LIST, { depth }));
  add(new GbaWindow(scene, MSG, { depth }));
  const txt = (x: number, y: number, value: string, font: 'normal' | 'narrow' | 'small' = 'normal', wrapWidth?: number): GbaText =>
    add(new GbaText(scene, x, y, value, { font, colors: TEXT_COLORS.dark, ...(wrapWidth ? { wrapWidth } : {}) }).setScrollFactor(0).setDepth(depth + 1));

  // Ventana de combate: lo fijo (MoveRelearnerLoadBattleMoveDescription) y lo de cada movimiento.
  const dx = DESC.left * 8;
  const dy = DESC.top * 8;
  const title = tr('gText_MoveRelearnerBattleMoves');
  const titleText = txt(dx + Math.floor((128 - measureText('normal', title)) / 2), dy + 1, title);
  const ppLabel = tr('gText_MoveRelearnerPP');
  const ppLabelText = txt(dx + 4, dy + 41, ppLabel);
  const power = tr('gText_MoveRelearnerPower');
  const powerLabel = txt(dx + 106 - measureText('normal', power), dy + 25, power);
  const accuracy = tr('gText_MoveRelearnerAccuracy');
  const accuracyLabel = txt(dx + 106 - measureText('normal', accuracy), dy + 41, accuracy);
  const typeText = txt(dx + 4, dy + 25, '');
  const ppText = txt(dx + 4 + measureText('normal', ppLabel), dy + 41, '');
  const powerText = txt(dx + 106, dy + 25, '');
  const accuracyText = txt(dx + 106, dy + 41, '');
  const descText = txt(dx, dy + 65, '', 'narrow', DESC.width * 8);
  const category = add(scene.add.image(66, 40, 'summary:category_icons', 0).setScrollFactor(0).setDepth(depth + 2).setVisible(false));
  const battleTexts = [titleText, ppLabelText, powerLabel, accuracyLabel, typeText, ppText, powerText, accuracyText, descText];

  // Ventana de concurso (RELEARNERWIN_DESC_CONTEST, en el mismo sitio): el título, APPEAL y JAM alineados a 92, la
  // categoría (4,25), la descripción del efecto (0,65) y los 16 corazones (sprites en 104+8·(i%4), 36/52+8·(i/4)).
  const contestTitle = tr('gText_MoveRelearnerContestMovesTitle');
  const appealLabel = tr('gText_MoveRelearnerAppeal');
  const jamLabel = tr('gText_MoveRelearnerJam');
  const contestTexts = [
    txt(dx + Math.floor((128 - measureText('normal', contestTitle)) / 2), dy + 1, contestTitle),
    txt(dx + 92 - measureText('normal', appealLabel), dy + 25, appealLabel),
    txt(dx + 92 - measureText('normal', jamLabel), dy + 41, jamLabel),
  ];
  const contestCategory = txt(dx + 4, dy + 25, '');
  const contestDesc = txt(dx, dy + 65, '', 'narrow');
  contestTexts.push(contestCategory, contestDesc);
  const hearts = Array.from({ length: 16 }, (_, i) => {
    const k = i % 8;
    return add(scene.add.image(104 + (k % 4) * 8, (i < 8 ? 36 : 52) + Math.trunc(k / 4) * 8, 'summary:contest_hearts', i < 8 ? 0 : 2).setScrollFactor(0).setDepth(depth + 2).setVisible(false));
  });
  let contestView = view.contest === 'first';

  // Lista (sMoveRelearnerMovesListTemplate).
  let labels: string[] = [];
  let visible = 0;
  const lx = LIST.left * 8;
  const ly = LIST.top * 8;
  const rows = Array.from({ length: ROWS }, (_, i) => txt(lx + 8, ly + 1 + i * ROW_H, '', 'normal'));
  const arrow = txt(lx, ly + 1, tr('gText_SelectorArrow3'));
  const upArrow = new ScrollArrow(scene, 192, 8, 'up', depth + 3);
  const downArrow = new ScrollArrow(scene, 192, 104, 'down', depth + 3);
  add(upArrow);
  add(downArrow);
  const msgText = txt(MSG.left * 8, MSG.top * 8 + 1, '', 'normal');

  let index = 0;
  let top = 0;
  const showMove = (): void => {
    const move = view.moves[index];
    // LIST_CANCEL: sin datos del movimiento ni icono.
    typeText.setText(move?.typeName ?? '');
    ppText.setText(move ? String(move.pp) : '');
    powerText.setText(move ? (move.power < 2 ? tr('gText_ThreeDashes') : String(move.power)) : '');
    accuracyText.setText(move ? (move.accuracy === 0 ? tr('gText_ThreeDashes') : String(move.accuracy)) : '');
    descText.setText(move ? wrapText('narrow', move.description, DESC.width * 8) : '');
    const frame = move ? CATEGORY_FRAME[move.category] : undefined;
    category.setVisible(!contestView && frame !== undefined);
    if (frame !== undefined) category.setFrame(frame);
    for (const t of battleTexts) t.setVisible(!contestView);
    for (const t of contestTexts) t.setVisible(contestView);
    // MoveRelearnerMenuLoadContestMoveDescription y MoveRelearnerShowHideHearts (sin corazones en CANCEL).
    const c = move?.contest;
    contestCategory.setText(c?.categoryName ?? '');
    contestDesc.setText(c?.description ?? '');
    const appeal = c ? (c.appeal === 0xff ? 0 : Math.trunc(c.appeal / 10)) : 0;
    const jam = c ? (c.jam === 0xff ? 0 : Math.trunc(c.jam / 10)) : 0;
    hearts.forEach((h, i) => {
      h.setVisible(contestView && !!move);
      if (i < 8) h.setFrame(i < appeal ? 1 : 0);
      else h.setFrame(i - 8 < jam ? 3 : 2);
    });
  };
  /** Una lista nueva (tras aprender uno o cambiar de tipo): desde arriba, o donde estaba si aún cabe. */
  const load = (next: MoveRelearnerView, fromTop: boolean): void => {
    view = next;
    labels = [...view.moves.map((m) => m.name), tr('gText_Cancel')];
    visible = Math.min(ROWS, labels.length);
    index = fromTop ? 0 : Math.min(index, labels.length - 1);
    top = fromTop ? 0 : Math.max(0, Math.min(top, labels.length - visible));
  };
  const render = (): void => {
    if (index < top) top = index;
    if (index >= top + visible) top = index - visible + 1;
    rows.forEach((row, i) => row.setText(labels[top + i] ?? ''));
    arrow.setY(ly + 1 + (index - top) * ROW_H);
    upArrow.sprite.setVisible(top > 0);
    downArrow.sprite.setVisible(top + visible < labels.length);
    showMove();
  };
  const setArrows = (on: boolean): void => {
    upArrow.sprite.setVisible(on && top > 0);
    downArrow.sprite.setVisible(on && top + visible < labels.length);
  };

  /** Oculta o muestra toda la pantalla (las flechas de la lista vuelven según el desplazamiento). */
  const setVisible = (on: boolean): void => {
    for (const o of objects) (o as unknown as { setVisible?: (v: boolean) => void }).setVisible?.(on);
    upArrow.sprite.setVisible(false);
    downArrow.sprite.setVisible(false);
    if (on) showMove();
  };

  /** MoveRelearnerPrintMessage: escribe en la ventana de abajo a la velocidad de OPCIONES (A/B acelera). */
  const print = async (page: string): Promise<void> => {
    const lines = wrapText('normal', page.replace(/\\p/g, '\n'), MSG.width * 8).split('\n');
    for (let k = 0; k < Math.max(1, lines.length - 1); k++) {
      const shown = lines.length <= 2 ? lines.join('\n') : `${lines[k] ?? ''}\n${lines[k + 1] ?? ''}`;
      const start = k === 0 ? 0 : (lines[k] ?? '').length + 1;
      const perChar = framesPerChar();
      let n = start;
      msgText.setText(shown.slice(0, n));
      while (n < shown.length) {
        if (await waitOrPress(ctx, perChar, ['a', 'b'])) n = shown.length;
        else n++;
        msgText.setText(shown.slice(0, n));
      }
      if (k < lines.length - 2) await ctx.input.next(['a', 'b']);
    }
  };
  const ui: MoveLearnDialog = {
    message: async (pages) => {
      for (const page of pages) {
        await print(page);
        await ctx.input.next(['a', 'b']);
      }
    },
    ask: async (pages) => {
      for (let i = 0; i < pages.length; i++) {
        await print(pages[i] ?? '');
        if (i < pages.length - 1) await ctx.input.next(['a', 'b']);
      }
      return runYesNo(ctx, YESNO.left, YESNO.top, depth + 10);
    },
    // UIShowMoveList: la ficha en modo olvidar movimiento, en lugar de esta pantalla (que vuelve al salir de ella).
    chooseMoveToForget: async (request) => {
      setVisible(false);
      try {
        return await runSummary(ctx, [request.mon], 0, { moveId: String(request.moveId), unforgettable: request.unforgettable });
      } finally {
        setVisible(true);
      }
    },
    playSe: (id) => ctx.audio?.playSound(id.toLowerCase()),
  };
  /** ShowTeachMoveText: "¿Qué movimiento de subir de nivel enseñar a X?". */
  const teachText = (): void => {
    msgText.setText(wrapText('normal', tr('gText_TeachWhichMoveToPkmn', { STR_VAR_1: view.monName, STR_VAR_3: view.moveText }), MSG.width * 8));
  };

  load(view, true);
  render();
  teachText();
  const fade = new ScreenFade(scene, BLACK, 1);
  try {
    await fade.to(BLACK, 0);
    for (;;) {
      const button = await ctx.input.nextRepeating();
      const n = labels.length;
      // ListMenu_ProcessInput: arriba/abajo sin dar la vuelta.
      if (button === 'up' && index > 0) {
        index--;
        ctx.sound('select');
        render();
      } else if (button === 'down' && index < n - 1) {
        index++;
        ctx.sound('select');
        render();
      } else if (button === 'select' && view.next) {
        const next = await view.next();
        ctx.audio?.playSound(next ? 'se_success' : 'se_failure');
        if (!next) continue;
        load(next, true);
        render();
        teachText();
      } else if (view.contest !== 'hidden' && (button === 'left' || button === 'right' || button === 'l' || button === 'r')) {
        // Cambia entre la ventana de combate y la de concurso.
        ctx.sound('select');
        contestView = !contestView;
        showMove();
      } else if (button === 'a' || button === 'b') {
        ctx.sound('select');
        const cancel = button === 'b' || index === n - 1;
        setArrows(false);
        const result = await onChoose(cancel ? -1 : index, ui);
        if (result === true) break;
        if (result) load(result, false);
        render();
        teachText();
      }
    }
    await fade.to(BLACK, 1);
    await wait(scene, 1);
  } finally {
    leaveHelp();
    fade.destroy();
    destroyAll(objects);
  }
};
