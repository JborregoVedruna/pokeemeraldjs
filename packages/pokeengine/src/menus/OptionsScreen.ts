import { GAME_RULES, errorText, text as tr, texts as trs } from '@pokejs/core';
import { ruleRows } from './battleRulesOption';
import { downloadJson, pickJsonFile } from './saveFiles';
import { MENU_DEPTH, destroyAll, type MenuContext } from './ui';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { FAST_FORWARD_SPEEDS, SAVE_SLOT, getOptions, setOptions, type GameOptions } from './settings';
import { KEYBOARD_BUTTONS, MAX_ROWS_PER_PAGE, NAV_BUTTONS, choicePositions, navLayout, paginate, turnPage, type NavButton } from './optionsLayout';
import { DEFAULT_KEYS, KEY_ACTIONS, captureNextKey, getKeyBindings, keyLabel, setKeyBindings, type KeyAction } from '../input/KeyMap';

interface OptionColors {
  readonly background: number;
  readonly fill: number;
  readonly label: TextColors;
  readonly selected: TextColors;
  readonly value: TextColors;
}
const NAV_LABEL: Readonly<Record<NavButton, string>> = { previous: 'options.previous', next: 'options.next', reset: 'options.reset_keys', continue: 'options.continue', confirm: 'options.confirm' };
const DATA_KEY = 'options:data';
/** Una fila de un menú con el aspecto de OPCIONES: su nombre, sus valores (con el elegido en rojo) o una acción. */
export type OptionRow =
  | { readonly kind: 'choice'; readonly label: string; readonly values: readonly string[]; get(): number; set(v: number): void }
  | { readonly kind: 'frame'; readonly label: string }
  | { readonly kind: 'action'; readonly label: string; readonly run: () => Promise<void> }
  /** Una tecla de KEYBOARD: A espera la nueva. */
  | { readonly kind: 'key'; readonly label: string; readonly action: KeyAction }
  /** Uno de muchos valores: solo se ve el elegido, a la derecha, y se cambia con izquierda y derecha. */
  | { readonly kind: 'cycle'; readonly label: string; text(): string; step(by: 1 | -1): void }
  /** ON u OFF, a la derecha: se cambia con A o con izquierda y derecha. `changed`, lo que pasa después. */
  | { readonly kind: 'switch'; readonly label: string; get(): boolean; set(on: boolean): void; changed?(on: boolean): Promise<void> }
  | { readonly kind: 'nav'; readonly label: '' };
type Row = OptionRow;

/** Texto de un valor del original sin su {COLOR GREEN}{SHADOW LIGHT_GREEN} (el color lo pone la pantalla). */
const value = (key: string): string => tr(key);

/**
 * OPCIONES del original (option_menu.c) + extras propios de pokejs:
 * si hay más opciones de las que caben en pantalla, se paginan automáticamente usando
 * R para la página siguiente y L para la página anterior, o los botones de la última línea
 * (PREVIOUS, NEXT y, a la derecha, CONTINUE, que guarda y sale).
 */
export const runOptions = async (ctx: MenuContext): Promise<void> => {
  const options: GameOptions = { ...getOptions() };
  const allRows: Row[] = [
    { kind: 'choice', label: tr('options.text_speed_label'), values: [value('option_menu.gText_TextSpeedSlow'), value('option_menu.gText_TextSpeedMid'), value('option_menu.gText_TextSpeedFast')], get: () => options.textSpeed, set: (v) => (options.textSpeed = v as 0 | 1 | 2) },
    { kind: 'choice', label: tr('options.battle_scene'), values: [value('option_menu.gText_BattleSceneOn'), value('option_menu.gText_BattleSceneOff')], get: () => (options.battleScene ? 0 : 1), set: (v) => (options.battleScene = v === 0) },
    { kind: 'choice', label: tr('options.battle_style'), values: [value('option_menu.gText_BattleStyleShift'), value('option_menu.gText_BattleStyleSet')], get: () => (options.battleStyle === 'shift' ? 0 : 1), set: (v) => (options.battleStyle = v === 0 ? 'shift' : 'set') },
    { kind: 'choice', label: tr('options.sound'), values: [value('option_menu.gText_SoundMono'), value('option_menu.gText_SoundStereo')], get: () => (options.sound === 'mono' ? 0 : 1), set: (v) => (options.sound = v === 0 ? 'mono' : 'stereo') },
    { kind: 'frame', label: tr('options.frame') },
    { kind: 'choice', label: tr('options.audio'), values: trs(['options.on', 'options.off']), get: () => (options.audio ? 0 : 1), set: (v) => (options.audio = v === 0) },
    { kind: 'choice', label: tr('options.music'), values: trs(['options.on', 'options.off']), get: () => (options.music ? 0 : 1), set: (v) => (options.music = v === 0) },
    { kind: 'choice', label: tr('options.sounds'), values: trs(['options.on', 'options.off']), get: () => (options.sounds ? 0 : 1), set: (v) => (options.sounds = v === 0) },
    { kind: 'choice', label: tr('options.fast_forward'), values: FAST_FORWARD_SPEEDS.map((s) => `x${s}`), get: () => Math.max(0, FAST_FORWARD_SPEEDS.findIndex((s) => s === options.fastForward)), set: (v) => (options.fastForward = FAST_FORWARD_SPEEDS[v] ?? 20) },
    { kind: 'action', label: tr('options.battle_rules'), run: () => runRules(ctx, options) },
    { kind: 'action', label: tr('options.keyboard'), run: () => runKeys(ctx, options) },
    { kind: 'action', label: tr('options.export_save'), run: () => exportSave(ctx) },
    { kind: 'action', label: tr('options.import_save'), run: () => importSave(ctx) },
  ];
  await runOptionPages(ctx, options, tr('option_menu.gText_Option'), paginate<Row>(allRows, { kind: 'nav', label: '' }));
};

/** Páginas de opciones con el aspecto del original; R avanza de página y L retrocede. */
export const runOptionPages = async (ctx: MenuContext, options: GameOptions, title: string, pages: readonly (readonly Row[])[], all: readonly NavButton[] = NAV_BUTTONS, D = MENU_DEPTH + 20, reset: () => void = () => setKeyBindings(DEFAULT_KEYS)): Promise<void> => {
  const { scene } = ctx;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/option_menu.json'));
  });
  const data = (scene.cache.json.get(DATA_KEY) as OptionColors | undefined) ?? { background: 0x8c94ff, fill: 0xffffff, label: TEXT_COLORS.dark, selected: TEXT_COLORS.red, value: TEXT_COLORS.dark };
  let fixed: { destroy(): void }[] = [];
  let dynamic: { destroy(): void }[] = [];
  // Con varias páginas, L y R las pasan.
  const leaveHelp = ctx.help('options', () => pages.length > 1);
  let page = 0;
  let index = 0;
  // El botón marcado de la última línea (el último sale); con una sola página no hacen falta PREVIOUS ni NEXT.
  const buttons = pages.length > 1 ? all : all.filter((b) => b !== 'previous' && b !== 'next');
  /** La tecla de KEYBOARD que está esperando la pulsación. */
  let waiting: KeyAction | null = null;
  let button = buttons.length - 1;
  const currentRows = (): readonly Row[] => pages[page] ?? [];
  /** Altura de una fila: con varias páginas, la línea de los botones va siempre abajo del todo. */
  const rowY = (i: number): number => (pages.length > 1 && currentRows()[i]?.kind === 'nav' ? MAX_ROWS_PER_PAGE - 1 : i) * 16;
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
    currentRows().forEach((r, i) => fixed.push(new GbaText(scene, 2 * 8 + 8, 5 * 8 + rowY(i) + 1, r.label, { colors: data.label }).setDepth(D + 2).setScrollFactor(0)));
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
      const y = rowY(i);
      if (r.kind === 'choice') {
        const sel = r.get();
        const positions = choicePositions(r.values.map((v) => measureText('normal', v)));
        r.values.forEach((v, k) => {
          const colors = k === sel ? data.selected : data.value;
          const pos = positions[k];
          if (pos) put(pos.x, y, v, colors, pos.right);
        });
      } else if (r.kind === 'frame') {
        put(104, y, value('option_menu.gText_FrameType'), data.value);
        put(128, y, String(options.frameType), data.selected);
      } else if (r.kind === 'nav') {
        const labels = buttons.map((b) => tr(NAV_LABEL[b]));
        navLayout(labels.map((l) => measureText('normal', l))).forEach((pos, k) => put(pos.x, y, labels[k] ?? '', i === index && k === button ? data.selected : data.value, pos.right));
      } else if (r.kind === 'cycle') put(198, y, r.text(), i === index ? data.selected : data.value, true);
      else if (r.kind === 'switch') put(198, y, tr(r.get() ? 'options.on' : 'options.off'), r.get() ? data.selected : data.value, true);
      else if (r.kind === 'key') {
        if (waiting === r.action) put(198, y, tr('options.press_a_key'), data.selected, true);
        else put(198, y, getKeyBindings()[r.action].map(keyLabel).join(' / '), data.value, true);
      }
    });
    // La fila marcada sin oscurecer (WIN0) y el resto un 25 % más oscuro.
    const band = { top: 5 * 8 + rowY(index), bottom: 5 * 8 + rowY(index) + 16 };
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
      const pressed: NavButton | null = b === 'a' && row?.kind === 'nav' ? (buttons[button] ?? null) : null;
      if (b === 'b' || (pressed && pressed === buttons.at(-1))) {
        ctx.sound('select');
        break;
      }
      if (pressed === 'reset') {
        reset();
        ctx.sound('select');
        render();
        continue;
      }
      if (b === 'a' && row?.kind === 'key') {
        ctx.sound('select');
        waiting = row.action;
        render();
        assignKey(row.action, await captureNextKey());
        waiting = null;
        ctx.sound('select');
        render();
        continue;
      }
      if ((b === 'a' || b === 'left' || b === 'right') && row?.kind === 'switch') {
        // Solo tiene dos valores: cualquiera de los tres botones lo cambia.
        const on = !row.get();
        row.set(on);
        ctx.sound('select');
        render();
        await row.changed?.(on);
        continue;
      }
      if ((b === 'r' || b === 'l' || pressed) && pages.length > 1) {
        page = turnPage(page, pages.length, b === 'r' || pressed === 'next' ? 'r' : 'l');
        // Con los botones, la marca se queda en ellos para poder seguir pasando páginas.
        index = pressed ? currentRows().length - 1 : 0;
        ctx.sound('select');
        drawFixed();
        render();
        continue;
      }
      if (b === 'up' || b === 'down') {
        index = (index + (b === 'up' ? rows.length - 1 : 1)) % rows.length;
        button = buttons.length - 1;
      } else if ((b === 'left' || b === 'right') && row?.kind === 'nav') {
        if (buttons.length < 2) continue;
        button = (button + (b === 'left' ? buttons.length - 1 : 1)) % buttons.length;
      } else if ((b === 'left' || b === 'right') && row?.kind === 'choice') row.set((row.get() + (b === 'left' ? row.values.length - 1 : 1)) % row.values.length);
      else if ((b === 'left' || b === 'right') && row?.kind === 'cycle') row.step(b === 'left' ? -1 : 1);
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
    leaveHelp();
    setOptions(options);
    destroyAll(dynamic);
    destroyAll(fixed);
  }
};

const ACTION_LABEL: Readonly<Record<KeyAction, string>> = {
  up: 'keys.up', down: 'keys.down', left: 'keys.left', right: 'keys.right', a: 'keys.a', b: 'keys.b', l: 'keys.l', r: 'keys.r',
  start: 'keys.start', select: 'keys.select', fast: 'keys.fast',
};

/** La tecla nueva pasa a ser la principal de ese botón y se quita de los demás. */
const assignKey = (action: KeyAction, code: string): void => {
  const current = getKeyBindings();
  const next = { ...current } as Record<KeyAction, readonly string[]>;
  for (const a of KEY_ACTIONS) next[a] = current[a].filter((c) => c !== code);
  next[action] = [code, ...current[action].slice(1).filter((c) => c !== code)];
  setKeyBindings(next);
};

/**
 * KEYBOARD: submenú para cambiar todas las teclas del juego, con el mismo aspecto que OPCIONES (fondo, marco elegido y
 * páginas). A en una fila espera la tecla nueva; en la última línea, RESET vuelve a las de fábrica y CONFIRM sale.
 */
const runKeys = (ctx: MenuContext, options: GameOptions): Promise<void> => {
  const rows = KEY_ACTIONS.map((action): Row => ({ kind: 'key', label: tr(ACTION_LABEL[action]), action }));
  return runOptionPages(ctx, options, tr('options.keyboard'), paginate<Row>(rows, { kind: 'nav', label: '' }), KEYBOARD_BUTTONS, MENU_DEPTH + 30);
};

/**
 * BATTLE RULES: submenú con el mismo aspecto que OPCIONES. La primera fila pone la generación de todas las reglas y las demás, la de
 * cada una; en la última línea, RESET vuelve a las del juego y CONFIRM sale.
 */
const runRules = (ctx: MenuContext, options: GameOptions): Promise<void> => {
  const rows = ruleRows({ get: () => options.battleRules, set: (next) => (options.battleRules = next) }).map((r): Row => ({ kind: 'cycle', ...r }));
  return runOptionPages(ctx, options, tr('options.battle_rules'), paginate<Row>(rows, { kind: 'nav', label: '' }), KEYBOARD_BUTTONS, MENU_DEPTH + 30, () => (options.battleRules = GAME_RULES));
};

/** EXPORTAR PARTIDA: descarga la partida guardada como JSON. */
const exportSave = async (ctx: MenuContext): Promise<void> => {
  const data = await ctx.app.queries.exportSave(SAVE_SLOT);
  if (!data) {
    await ctx.say(tr('options.no_saves'));
    return;
  }
  downloadJson(`pokejs-${data.player.name.toLowerCase()}.json`, data);
  ctx.sound('save');
  await ctx.say(tr('options.exported'));
};

/** IMPORTAR PARTIDA: un fichero JSON exportado antes, que pasa a ser la partida guardada (si ya hay una, se pregunta). */
const importSave = async (ctx: MenuContext): Promise<void> => {
  const exists = (await ctx.app.queries.exportSave(SAVE_SLOT)) !== null;
  if (exists && !(await ctx.say(tr('options.replace_save'), true))) return;
  const data = await pickJsonFile();
  if (data === undefined) return;
  const result = await ctx.app.commands.dispatch({ type: 'game.import_save', slot: SAVE_SLOT, data });
  if (result.ok) {
    ctx.sound('save');
    await ctx.say(tr('options.imported'));
  } else {
    ctx.sound('error');
    await ctx.say(errorText(result.error));
  }
};
