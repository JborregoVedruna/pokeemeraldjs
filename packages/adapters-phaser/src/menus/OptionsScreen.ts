import { errorText, text as tr, texts as trs } from '@pokejs/core';
import { pickFromList } from './CursorList';
import { slotLabel, slotName } from './SaveScreen';
import { downloadJson, pickJsonFile } from './saveFiles';
import { MENU_DEPTH, SMALL, background, cursor, destroyAll, frame, lightText, text, type MenuContext } from './ui';
import { measureText, type GbaFontId } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { FAST_FORWARD_SPEEDS, SAVE_SLOTS, getOptions, setOptions, type GameOptions } from './settings';
import { DEFAULT_KEYS, KEY_ACTIONS, captureNextKey, getKeyBindings, keyLabel, setKeyBindings, type KeyAction } from '../input/KeyMap';

interface OptionColors {
  readonly background: number;
  readonly fill: number;
  readonly label: TextColors;
  readonly selected: TextColors;
  readonly value: TextColors;
}
const DATA_KEY = 'options:data';
/** Filas que caben en la ventana de 14 casillas (112 px / 16 px = 7 filas, dejando la última para SALIR). */
const MAX_ROWS_PER_PAGE = 7;
const MAX_OPTIONS_PER_PAGE = MAX_ROWS_PER_PAGE - 1;

/** Una fila: su nombre, sus valores (con el elegido en rojo) o una acción. */
type Row =
  | { readonly kind: 'choice'; readonly label: string; readonly values: readonly string[]; get(): number; set(v: number): void }
  | { readonly kind: 'frame'; readonly label: string }
  | { readonly kind: 'action'; readonly label: string; readonly run: () => Promise<void> }
  | { readonly kind: 'exit'; readonly label: string };

/** Texto de un valor del original sin su {COLOR GREEN}{SHADOW LIGHT_GREEN} (el color lo pone la pantalla). */
const value = (key: string): string => tr(key);

/** Divide las opciones en páginas si no caben todas en pantalla, añadiendo SALIR al final de cada página. */
const paginateRows = (optionRows: readonly Row[], exitLabel: string): readonly (readonly Row[])[] => {
  const exitRow: Row = { kind: 'exit', label: exitLabel };
  if (optionRows.length <= MAX_OPTIONS_PER_PAGE) return [[...optionRows, exitRow]];
  const pages: Row[][] = [];
  for (let i = 0; i < optionRows.length; i += MAX_OPTIONS_PER_PAGE) {
    pages.push([...optionRows.slice(i, i + MAX_OPTIONS_PER_PAGE), exitRow]);
  }
  return pages;
};

/**
 * OPCIONES del original (option_menu.c) + extras propios de pokejs:
 * si hay más opciones de las que caben en pantalla, se paginan automáticamente usando
 * R para la página siguiente y L para la página anterior.
 */
export const runOptions = async (ctx: MenuContext): Promise<void> => {
  const options: GameOptions = { ...getOptions() };
  const allRows: Row[] = [
    { kind: 'choice', label: tr('options.text_speed_label'), values: [value('option_menu.gText_TextSpeedSlow'), value('option_menu.gText_TextSpeedMid'), value('option_menu.gText_TextSpeedFast')], get: () => options.textSpeed, set: (v) => (options.textSpeed = v as 0 | 1 | 2) },
    { kind: 'choice', label: tr('options.battle_scene'), values: [value('option_menu.gText_BattleSceneOn'), value('option_menu.gText_BattleSceneOff')], get: () => (options.battleScene ? 0 : 1), set: (v) => (options.battleScene = v === 0) },
    { kind: 'choice', label: tr('options.battle_style'), values: [value('option_menu.gText_BattleStyleShift'), value('option_menu.gText_BattleStyleSet')], get: () => (options.battleStyle === 'shift' ? 0 : 1), set: (v) => (options.battleStyle = v === 0 ? 'shift' : 'set') },
    { kind: 'choice', label: tr('options.sound'), values: [value('option_menu.gText_SoundMono'), value('option_menu.gText_SoundStereo')], get: () => (options.sound === 'mono' ? 0 : 1), set: (v) => (options.sound = v === 0 ? 'mono' : 'stereo') },
    { kind: 'choice', label: tr('options.button_mode'), values: [value('option_menu.gText_ButtonTypeNormal'), value('option_menu.gText_ButtonTypeLR'), value('option_menu.gText_ButtonTypeLEqualsA')], get: () => options.buttonMode, set: (v) => (options.buttonMode = v as 0 | 1 | 2) },
    { kind: 'frame', label: tr('options.frame') },
    { kind: 'choice', label: tr('options.music'), values: trs(['options.on', 'options.off']), get: () => (options.music ? 0 : 1), set: (v) => (options.music = v === 0) },
    { kind: 'choice', label: tr('options.sounds'), values: trs(['options.on', 'options.off']), get: () => (options.sounds ? 0 : 1), set: (v) => (options.sounds = v === 0) },
    { kind: 'choice', label: tr('options.fast_forward'), values: FAST_FORWARD_SPEEDS.map((s) => `x${s}`), get: () => Math.max(0, FAST_FORWARD_SPEEDS.findIndex((s) => s === options.fastForward)), set: (v) => (options.fastForward = FAST_FORWARD_SPEEDS[v] ?? 20) },
    { kind: 'action', label: tr('options.keyboard'), run: () => runKeys(ctx) },
    { kind: 'action', label: tr('options.export_save'), run: () => exportSave(ctx) },
    { kind: 'action', label: tr('options.import_save'), run: () => importSave(ctx) },
  ];
  await runOptionPages(ctx, options, tr('option_menu.gText_Option'), paginateRows(allRows, tr('gText_Cancel2')));
};

/** Calcula la coordenada X (relativa a la ventana) de cada valor para que no se solapen aunque haya 5 opciones. */
const choicePositions = (values: readonly string[], font: GbaFontId = 'normal'): readonly { readonly x: number; readonly right: boolean }[] => {
  const n = values.length;
  if (n <= 1) return [{ x: 104, right: false }];
  const widths = values.map((v) => measureText(font, v));
  const totalW = widths.reduce((sum, w) => sum + w, 0);
  const leftX = 104;
  const rightX = 198;
  const rawGap = (rightX - leftX - totalW) / (n - 1);
  const startX = rawGap >= 2 ? leftX : Math.max(76, rightX - totalW - (n - 1) * 2);
  const gap = rawGap >= 2 ? rawGap : Math.max(2, (rightX - startX - totalW) / (n - 1));
  const out: { x: number; right: boolean }[] = [];
  let x = startX;
  for (let k = 0; k < n; k++) {
    if (k === n - 1) out.push({ x: rightX, right: true });
    else out.push({ x: Math.round(x), right: false });
    x += (widths[k] ?? 0) + gap;
  }
  return out;
};

/** Páginas de opciones con el aspecto del original; R avanza de página y L retrocede. */
const runOptionPages = async (ctx: MenuContext, options: GameOptions, title: string, pages: readonly (readonly Row[])[]): Promise<void> => {
  const { scene } = ctx;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/option_menu.json'));
  });
  const data = (scene.cache.json.get(DATA_KEY) as OptionColors | undefined) ?? { background: 0x8c94ff, fill: 0xffffff, label: TEXT_COLORS.dark, selected: TEXT_COLORS.red, value: TEXT_COLORS.dark };
  const D = MENU_DEPTH + 20;
  let fixed: { destroy(): void }[] = [];
  let dynamic: { destroy(): void }[] = [];
  let page = 0;
  let index = 0;
  const currentRows = (): readonly Row[] => pages[page] ?? [];
  const drawFixed = (): void => {
    destroyAll(fixed);
    fixed = [scene.add.rectangle(0, 0, 240, 160, data.background).setOrigin(0).setDepth(D).setScrollFactor(0)];
    fixed.push(new GbaWindow(scene, { left: 2, top: 1, width: 26, height: 2 }, { depth: D + 1, fill: data.fill }));
    fixed.push(new GbaText(scene, 2 * 8 + 8, 8 + 1, title, { colors: data.label }).setDepth(D + 2).setScrollFactor(0));
    if (pages.length > 1) {
      const hint = new GbaText(scene, 0, 8 + 1, tr('options.page', { page: page + 1, total: pages.length }), { colors: data.value }).setDepth(D + 2).setScrollFactor(0);
      hint.setX(2 * 8 + 198 - hint.width);
      fixed.push(hint);
    }
    fixed.push(new GbaWindow(scene, { left: 2, top: 5, width: 26, height: 14 }, { depth: D + 1, fill: data.fill }));
    currentRows().forEach((r, i) => fixed.push(new GbaText(scene, 2 * 8 + 8, 5 * 8 + i * 16 + 1, r.label, { colors: data.label }).setDepth(D + 2).setScrollFactor(0)));
  };
  const put = (x: number, y: number, label: string, colors: TextColors, right = false): void => {
    const t = new GbaText(scene, 0, 5 * 8 + y + 1, label, { colors }).setDepth(D + 2).setScrollFactor(0);
    t.setX(2 * 8 + (right ? x - t.width : x));
    dynamic.push(t);
  };
  const render = (): void => {
    destroyAll(dynamic);
    dynamic = [];
    const rows = currentRows();
    rows.forEach((r, i) => {
      const y = i * 16;
      if (r.kind === 'choice') {
        const sel = r.get();
        const positions = choicePositions(r.values);
        r.values.forEach((v, k) => {
          const colors = k === sel ? data.selected : data.value;
          const pos = positions[k];
          if (pos) put(pos.x, y, v, colors, pos.right);
        });
      } else if (r.kind === 'frame') {
        put(104, y, value('option_menu.gText_FrameType'), data.value);
        put(128, y, String(options.frameType), data.selected);
      }
    });
    // La fila marcada sin oscurecer (WIN0) y el resto un 25 % más oscuro.
    const band = { top: 5 * 8 + index * 16, bottom: 5 * 8 + index * 16 + 16 };
    dynamic.push(scene.add.rectangle(16, 5 * 8, 208, band.top - 5 * 8, 0x000000, 0.25).setOrigin(0).setDepth(D + 3).setScrollFactor(0));
    dynamic.push(scene.add.rectangle(16, band.bottom, 208, 5 * 8 + 14 * 8 - band.bottom, 0x000000, 0.25).setOrigin(0).setDepth(D + 3).setScrollFactor(0));
  };
  drawFixed();
  render();
  try {
    for (;;) {
      const b = await ctx.input.next();
      const rows = currentRows();
      const row = rows[index];
      if (b === 'b' || (b === 'a' && row?.kind === 'exit')) {
        ctx.sound('select');
        break;
      }
      if ((b === 'r' || b === 'l') && pages.length > 1) {
        page = (page + (b === 'r' ? 1 : pages.length - 1)) % pages.length;
        index = 0;
        ctx.sound('select');
        drawFixed();
        render();
        continue;
      }
      if (b === 'up') index = (index + rows.length - 1) % rows.length;
      else if (b === 'down') index = (index + 1) % rows.length;
      else if ((b === 'left' || b === 'right') && row?.kind === 'choice') row.set((row.get() + (b === 'left' ? row.values.length - 1 : 1)) % row.values.length);
      else if ((b === 'left' || b === 'right') && row?.kind === 'frame') {
        options.frameType = ((options.frameType - 1 + (b === 'left' ? 19 : 1)) % 20) + 1;
        setOptions(options);
        drawFixed();
      } else if (b === 'a' && row?.kind === 'action') {
        ctx.sound('select');
        setOptions(options);
        await row.run();
        render();
        continue;
      } else continue;
      ctx.sound('select');
      setOptions(options);
      render();
    }
  } finally {
    setOptions(options);
    destroyAll(dynamic);
    destroyAll(fixed);
  }
};

const ACTION_LABEL: Readonly<Record<KeyAction, string>> = {
  up: 'keys.up', down: 'keys.down', left: 'keys.left', right: 'keys.right', a: 'keys.a', b: 'keys.b', l: 'keys.l', r: 'keys.r',
  start: 'keys.start', select: 'keys.select', fast: 'keys.fast',
};

/**
 * KEYBOARD: submenú para cambiar todas las teclas del juego. A en una fila espera la tecla nueva
 * (que pasa a ser la principal y se quita de los demás botones); RESTABLECER vuelve a las de fábrica.
 */
const runKeys = async (ctx: MenuContext): Promise<void> => {
  const { scene } = ctx;
  const depth = MENU_DEPTH + 30;
  const entries = [...KEY_ACTIONS, 'reset', 'exit'] as const;
  const ROW_H = 10;
  const top = 24;
  const o: { destroy(): void }[] = [background(scene, 0x5870a8, 0x6880b8, depth - 1), lightText(scene, 8, 6, tr('options.keyboard'), 10, depth), frame(scene, 4, 18, 232, entries.length * ROW_H + 10, depth)];
  const names = entries.map((e, i) => text(scene, 20, top + i * ROW_H, tr(e === 'reset' ? 'options.reset_keys' : e === 'exit' ? 'gText_Cancel' : ACTION_LABEL[e]), SMALL, depth + 1));
  const keys = entries.map((_, i) => text(scene, 120, top + i * ROW_H, '', SMALL, depth + 1));
  const arrow = cursor(scene, depth + 2);
  o.push(...names, ...keys, arrow);
  let index = 0;
  let waiting = -1;
  const render = (): void => {
    const b = getKeyBindings();
    entries.forEach((e, i) => keys[i]?.setText(i === waiting ? tr('options.press_a_key') : e === 'reset' || e === 'exit' ? '' : b[e].map(keyLabel).join(' / ')));
    arrow.setPosition(10, top + index * ROW_H - 1);
  };
  render();
  try {
    for (;;) {
      const button = await ctx.input.next();
      const entry = entries[index];
      if (button === 'b' || (button === 'a' && entry === 'exit')) break;
      if (button === 'up') index = (index + entries.length - 1) % entries.length;
      else if (button === 'down') index = (index + 1) % entries.length;
      else if (button === 'a' && entry === 'reset') setKeyBindings(DEFAULT_KEYS);
      else if (button === 'a' && entry && entry !== 'exit' && entry !== 'reset') {
        waiting = index;
        render();
        const code = await captureNextKey();
        waiting = -1;
        const current = getKeyBindings();
        const next = { ...current } as Record<KeyAction, readonly string[]>;
        for (const a of KEY_ACTIONS) next[a] = current[a].filter((c) => c !== code);
        next[entry] = [code, ...current[entry].slice(1).filter((c) => c !== code)];
        setKeyBindings(next);
      } else continue;
      ctx.sound('select');
      render();
    }
  } finally {
    destroyAll(o);
  }
};

/** EXPORTAR PARTIDA: elige una ranura con partida y la descarga como JSON. */
const exportSave = async (ctx: MenuContext): Promise<void> => {
  const saves = await ctx.app.queries.listSaves();
  const bySlot = new Map(saves.map((s) => [s.slot, s]));
  if (saves.length === 0) {
    await ctx.say(tr('options.no_saves'));
    return;
  }
  const picked = await pickFromList(ctx, SAVE_SLOTS.map((s) => slotLabel(s, bySlot.get(s))), {
    x: 20, y: 40, width: 200, depth: MENU_DEPTH + 30, disabled: SAVE_SLOTS.map((s) => !bySlot.has(s)),
    initial: Math.max(0, SAVE_SLOTS.findIndex((s) => bySlot.has(s))),
  });
  const slot = typeof picked === 'number' ? SAVE_SLOTS[picked] : undefined;
  if (!slot) return;
  const data = await ctx.app.queries.exportSave(slot);
  if (!data) return;
  const save = bySlot.get(slot);
  downloadJson(`pokejs-${slot}-${(save?.playerName ?? 'save').toLowerCase()}.json`, data);
  ctx.sound('save');
  await ctx.say(tr('options.exported', { slot: slotName(slot) }));
};

/** IMPORTAR PARTIDA: elige la ranura y un fichero JSON exportado antes. */
const importSave = async (ctx: MenuContext): Promise<void> => {
  const saves = await ctx.app.queries.listSaves();
  const bySlot = new Map(saves.map((s) => [s.slot, s]));
  const picked = await pickFromList(ctx, SAVE_SLOTS.map((s) => slotLabel(s, bySlot.get(s))), { x: 20, y: 40, width: 200, depth: MENU_DEPTH + 30 });
  const slot = typeof picked === 'number' ? SAVE_SLOTS[picked] : undefined;
  if (!slot) return;
  if (bySlot.has(slot) && !(await ctx.say(tr('options.replace_save', { slot: slotName(slot) }), true))) return;
  const data = await pickJsonFile();
  if (data === undefined) return;
  const result = await ctx.app.commands.dispatch({ type: 'game.import_save', slot, data });
  if (result.ok) {
    ctx.sound('save');
    await ctx.say(tr('options.imported', { slot: slotName(slot) }));
  } else {
    ctx.sound('error');
    await ctx.say(errorText(result.error));
  }
};
