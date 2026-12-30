import type { GbaText } from '../gba/GbaText';
import { text as tr } from '@pokejs/core';
import { EC_EMPTY_WORD, type EasyChatRequest } from '@pokejs/core';
import { FONT, MENU_DEPTH, SMALL, background, cursor, destroyAll, frame, lightText, text, type MenuContext } from './ui';

/** Rejilla con cursor (grupos y palabras): devuelve el índice o -1 con B. */
const pickGrid = async (ctx: MenuContext, items: readonly string[], columns: number, area: { x: number; y: number; w: number; rows: number }, title: string): Promise<number> => {
  const { scene } = ctx;
  const colWidth = (area.w - 16) / columns;
  const rowHeight = 14;
  const o: { destroy(): void }[] = [frame(scene, area.x, area.y, area.w, area.rows * rowHeight + 24, MENU_DEPTH + 20)];
  o.push(text(scene, area.x + 8, area.y + 5, title, SMALL, MENU_DEPTH + 21));
  const cells: GbaText[] = [];
  for (let r = 0; r < area.rows; r++) for (let c = 0; c < columns; c++) cells.push(text(scene, area.x + 16 + c * colWidth, area.y + 18 + r * rowHeight, '', FONT, MENU_DEPTH + 21));
  o.push(...cells);
  const arrow = cursor(scene, MENU_DEPTH + 22);
  o.push(arrow);
  let index = 0;
  let topRow = 0;
  const totalRows = Math.ceil(items.length / columns);
  const render = (): void => {
    const row = Math.floor(index / columns);
    if (row < topRow) topRow = row;
    if (row >= topRow + area.rows) topRow = row - area.rows + 1;
    cells.forEach((cell, k) => cell.setText(items[topRow * columns + k] ?? ''));
    arrow.setPosition(area.x + 6 + (index % columns) * colWidth, area.y + 18 + (row - topRow) * rowHeight);
  };
  render();
  try {
    for (;;) {
      const b = await ctx.input.next();
      if (b === 'b') {
        ctx.sound('cancel');
        return -1;
      }
      if (b === 'a') {
        ctx.sound('select');
        return index;
      }
      const row = Math.floor(index / columns);
      if (b === 'left') index = Math.max(0, index - 1);
      else if (b === 'right') index = Math.min(items.length - 1, index + 1);
      else if (b === 'up') index = row > 0 ? index - columns : Math.min(items.length - 1, (totalRows - 1) * columns + (index % columns));
      else if (b === 'down') index = row < totalRows - 1 ? Math.min(items.length - 1, index + columns) : index % columns;
      ctx.sound('select');
      render();
    }
  } finally {
    destroyAll(o);
  }
};

/**
 * Sistema de frases (easy_chat.c): la frase arriba con sus huecos; A en un hueco elige
 * grupo y palabra; abajo BORRAR (vacía el hueco), ACEPTAR y SALIR. Devuelve la frase o
 * null si se sale.
 */
export const runEasyChat = async (ctx: MenuContext, request: EasyChatRequest): Promise<readonly number[] | null> => {
  const { scene } = ctx;
  const words = [...request.words];
  const textOf = new Map(request.groups.flatMap((g) => g.words.map((w) => [w.word, w.text] as const)));
  const columns = Math.max(1, request.columns);
  // Concurso de preguntas: 'take' con la pregunta fija encima y un hueco (la respuesta); 'make' con la pregunta y, al
  // final, el hueco de la respuesta.
  const quiz = request.quiz;
  const answerIndex = quiz ? words.length - 1 : -1;
  const questionLines = quiz?.mode === 'take'
    ? Array.from({ length: Math.ceil(quiz.question.length / 2) }, (_, r) => quiz.question.slice(r * 2, r * 2 + 2).filter((w) => w !== EC_EMPTY_WORD).map((w) => textOf.get(w) ?? '').join(' '))
    : [];
  const slotTop = quiz?.mode === 'take' ? 30 + questionLines.length * 14 : 22;
  const slotRows = Math.ceil(words.length / columns);
  const slotWidth = Math.floor(216 / columns);
  const buttons = [tr('easy_chat.del'), tr('easy_chat.ok'), tr('easy_chat.cancel')];
  let index = Math.max(0, words.indexOf(EC_EMPTY_WORD));
  let objects: { destroy(): void }[] = [];
  const draw = (): void => {
    destroyAll(objects);
    const o: { destroy(): void }[] = [background(scene, 0x88b0e0, 0x98c0e8), ...(request.title ? [lightText(scene, 8, 6, request.title)] : [])];
    if (questionLines.length > 0) {
      o.push(frame(scene, 4, 22, 232, questionLines.length * 14 + 6));
      questionLines.forEach((line, r) => o.push(text(scene, 12, 25 + r * 14, line, FONT, MENU_DEPTH + 2)));
    }
    o.push(frame(scene, 4, slotTop, 232, slotRows * 18 + 14));
    words.forEach((w, i) => {
      const x = 14 + (i % columns) * slotWidth;
      const y = slotTop + 8 + Math.floor(i / columns) * 18;
      if (i === answerIndex) o.push(text(scene, x - 10 + slotWidth, y, tr('easy_chat.quiz_answer'), SMALL, MENU_DEPTH + 2));
      const g = scene.add.graphics().setDepth(MENU_DEPTH + 1).setScrollFactor(0);
      g.lineStyle(1, i === index ? 0xf85838 : 0x9ab0d8).strokeRect(x - 2, y - 2, slotWidth - 6, 15);
      o.push(g, text(scene, x + 2, y, w === EC_EMPTY_WORD ? '' : textOf.get(w) ?? '?', FONT, MENU_DEPTH + 2));
    });
    buttons.forEach((b, i) => {
      const k = words.length + i;
      const x = 20 + i * 74;
      o.push(frame(scene, x, 130, 66, 22, MENU_DEPTH + 1), text(scene, x + 33, 136, b, k === index ? { ...FONT, color: '#e05030' } : FONT, MENU_DEPTH + 3).setOrigin(0.5, 0));
    });
    objects = o;
  };
  draw();
  try {
    for (;;) {
      const b = await ctx.input.nextRepeating();
      const total = words.length + buttons.length;
      if (b === 'b') {
        if (await ctx.say(tr('easy_chat.quit_confirm'), true)) return null;
        draw();
        continue;
      }
      if (b === 'left') index = Math.max(0, index - 1);
      else if (b === 'right') index = Math.min(total - 1, index + 1);
      else if (b === 'up') index = index >= words.length ? Math.max(0, words.length - 1) : Math.max(0, index - columns);
      else if (b === 'down') index = index + columns < words.length ? index + columns : Math.max(words.length, Math.min(total - 1, words.length + (index % columns)));
      else if (b === 'a') {
        ctx.sound('select');
        if (index === words.length) {
          // BORRAR: vacía el hueco marcado antes (o el último con palabra).
          const target = [...words.keys()].reverse().find((i) => words[i] !== EC_EMPTY_WORD);
          if (target !== undefined) words[target] = EC_EMPTY_WORD;
        } else if (index === words.length + 1) {
          if (quiz?.mode === 'make' && words.slice(0, answerIndex).every((w) => w === EC_EMPTY_WORD)) await ctx.say(quiz.createText);
          else if (quiz && words[answerIndex] === EC_EMPTY_WORD) await ctx.say(quiz.selectAnswerText);
          else if (words.every((w) => w === EC_EMPTY_WORD)) ctx.sound('error');
          else return words;
        } else if (index === words.length + 2) {
          if (await ctx.say(tr('easy_chat.quit_confirm'), true)) return null;
        } else {
          const group = await pickGrid(ctx, request.groups.map((g) => g.name), 3, { x: 4, y: 24, w: 232, rows: 6 }, tr('easy_chat.group'));
          const chosen = request.groups[group];
          if (chosen) {
            const list = [...chosen.words].sort((a, c) => a.text.localeCompare(c.text));
            const w = await pickGrid(ctx, list.map((x) => x.text), 2, { x: 4, y: 24, w: 232, rows: 7 }, chosen.name);
            const word = list[w];
            if (word) {
              words[index] = word.word;
              index = Math.min(words.length - 1, index + 1);
            }
          }
        }
      } else continue;
      draw();
    }
  } finally {
    destroyAll(objects);
  }
};
