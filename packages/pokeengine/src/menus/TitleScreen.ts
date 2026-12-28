import { text as tr, type SaveSlotSummary } from '@pokejs/core';
import type { TitleSequence } from '../game/GameDefinition';
import { GbaText } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { pickFromList, pickOption } from './CursorList';
import { runOptions } from './OptionsScreen';
import { slotLabel, slotName } from './SaveScreen';
import { BLACK, ScreenFade, WHITE, disposables, rgb } from './screenFx';
import { SAVE_SLOTS, getLastSlot } from './settings';
import { MENU_DEPTH, destroyAll, type MenuContext } from './ui';

export type TitleChoice = { readonly kind: 'continue'; readonly slot: string } | { readonly kind: 'new' };

export interface NewGameProfile {
  readonly gender: 'male' | 'female';
  readonly name: string;
  /** El del rival, si el juego lo pregunta. */
  readonly rivalName?: string;
}

/** Perfil si el juego no tiene presentación del profesor (o si falla): chico con el nombre de `title.default_name`. */
export const defaultProfile = (): NewGameProfile => ({ gender: 'male', name: tr('title.default_name') });

/** Fondo del menú principal si el juego no da otro (el de Esmeralda: RGB(4,16,31) en 8 bits). */
const DEFAULT_MAIN_MENU_BACKGROUND = [33, 132, 255] as const;

/**
 * Arranque del juego: lo que el juego ponga antes del título (`sequence.intro`), su pantalla de título
 * (`sequence.screen`) y el menú principal (CONTINUAR, NUEVA PARTIDA, OPCIONES), como en el original. Si la
 * pantalla de título acaba sin pulsar nada, vuelve a empezar desde `intro`.
 */
export const runTitle = async (ctx: MenuContext, sequence: TitleSequence = {}): Promise<TitleChoice> => {
  const fade = new ScreenFade(ctx.scene, BLACK, 1);
  ctx.help('title');
  try {
    for (;;) {
      if (sequence.intro) {
        fade.set(BLACK, 1);
        const leaveHelp = ctx.help(null);
        await sequence.intro(ctx, fade);
        leaveHelp();
      }
      const choice = await runTitleAndMenu(ctx, sequence, fade);
      if (choice) return choice;
      fade.set(BLACK, 1);
    }
  } finally {
    fade.destroy();
  }
};

/** Título y menú principal; null si la pantalla de título acabó sin pulsar nada. */
const runTitleAndMenu = async (ctx: MenuContext, sequence: TitleSequence, fade: ScreenFade): Promise<TitleChoice | null> => {
  for (;;) {
    if (sequence.screen && (await sequence.screen(ctx, fade)) === 'timeout') return null;
    for (;;) {
      const saves = await ctx.app.queries.listSaves();
      const last = getLastSlot();
      const latest = [...saves].sort((a, b) => (a.slot === last ? -1 : b.slot === last ? 1 : b.savedAt.localeCompare(a.savedAt)))[0] ?? null;
      const entry = await runMainMenu(ctx, sequence.mainMenuBackground ?? DEFAULT_MAIN_MENU_BACKGROUND, fade, latest);
      // Sin pantalla de título, B en el menú principal no tiene adónde volver.
      if (entry === 'back') {
        if (sequence.screen) break;
        continue;
      }
      if (entry === 'new') return { kind: 'new' };
      if (entry === 'options') {
        fade.set(BLACK, 0);
        await runOptions(ctx);
        fade.set(BLACK, 1);
        continue;
      }
      if (!latest) continue;
      fade.set(BLACK, 0);
      const slot = await pickSlot(ctx, saves, latest);
      fade.set(BLACK, 1);
      if (slot) return { kind: 'continue', slot };
    }
  }
};

// ------------------------------------------------------------------ menú principal

type MainMenuEntry = 'continue' | 'new' | 'options';

/**
 * Menú principal (main_menu.c): fondo de color, una ventana por opción (CONTINUAR con
 * jugador, tiempo, POKéDEX y medallas), y lo no seleccionado oscurecido (BLDY 7).
 * B vuelve a la pantalla de título.
 */
const runMainMenu = async (ctx: MenuContext, background: readonly [number, number, number], fade: ScreenFade, latest: SaveSlotSummary | null): Promise<MainMenuEntry | 'back'> => {
  const { scene } = ctx;
  const { add, all: objects } = disposables();
  add(scene.add.rectangle(0, 0, 240, 160, rgb(background)).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH - 1));
  const pokedexFlag = (await ctx.app.queries.gameConfig()).flags.pokedex;
  const entries: MainMenuEntry[] = latest ? ['continue', 'new', 'options'] : ['new', 'options'];
  // sWindowTemplates_MainMenu: x=2, ancho 26; CONTINUAR alto 6 (tops 1, 9, 13), sin partida tops 1 y 5.
  const rows = latest ? [{ top: 1, h: 6 }, { top: 9, h: 2 }, { top: 13, h: 2 }] : [{ top: 1, h: 2 }, { top: 5, h: 2 }];
  const label = { continue: 'main_menu.gText_MainMenuContinue', new: 'main_menu.gText_MainMenuNewGame', options: 'main_menu.gText_MainMenuOption' } as const;
  // Colores dinámicos (main_menu.c): títulos RGB(12,12,12) con sombra RGB(26,26,25); los datos usan el color 1,
  // azul RGB(4,16,31) para él o magenta RGB(31,3,21) para ella.
  const header = { fg: 0x636363, shadow: 0xd6d6ce };
  const info = { fg: latest?.gender === 'female' ? 0xff18ad : 0x2184ff, shadow: 0xd6d6ce };
  const put = (x: number, y: number, value: string, colors: { fg: number; shadow: number }, rightAlignTo?: number): void => {
    const t = add(new GbaText(scene, x, y, value, { colors }).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
    if (rightAlignTo !== undefined) t.setX(rightAlignTo - t.width);
  };
  const windows: GbaWindow[] = [];
  entries.forEach((entry, i) => {
    const r = rows[i];
    if (!r) return;
    windows.push(add(new GbaWindow(scene, { left: 2, top: r.top, width: 26, height: r.h }, { depth: MENU_DEPTH + 1 })));
    const x = 16;
    const y = r.top * 8;
    put(x, y + 1, tr(label[entry]), header);
    if (entry === 'continue' && latest) {
      put(x, y + 17, tr('main_menu.gText_ContinueMenuPlayer'), info);
      put(x, y + 17, latest.playerName, info, x + 100);
      put(x + 0x6c, y + 17, tr('main_menu.gText_ContinueMenuTime'), info);
      const minutes = Math.floor(latest.playTimeMs / 60000);
      put(x, y + 17, `${Math.min(999, Math.floor(minutes / 60))}:${String(minutes % 60).padStart(2, '0')}`, info, x + 0xd0);
      if (pokedexFlag && latest.flags?.includes(pokedexFlag)) {
        put(x, y + 33, tr('main_menu.gText_ContinueMenuPokedex'), info);
        put(x, y + 33, String(latest.caught ?? 0), info, x + 100);
      }
      put(x + 0x6c, y + 33, tr('main_menu.gText_ContinueMenuBadges'), info);
      put(x, y + 33, String(latest.badges), info, x + 0xd0);
    }
  });
  // Oscurecido de BG0 (ventanas y marcos) fuera de WIN0, que rodea la ventana elegida (BLDCNT_EFFECT_DARKEN, BLDY 7);
  // el color de fondo no se oscurece.
  const dark = add(scene.add.graphics().setScrollFactor(0).setDepth(MENU_DEPTH + 50));
  const highlight = (i: number): void => {
    dark.clear().fillStyle(BLACK, 7 / 16);
    rows.forEach((r, k) => {
      if (k === i || k >= entries.length) return;
      dark.fillRect(8, (r.top - 1) * 8, 224, (r.h + 2) * 8);
    });
    // Las 1 px de "sombra" (MENU_SHADOW_PADDING) del borde de la elegida también quedan fuera de WIN0.
    const r = rows[i];
    if (r) {
      const x0 = 8, y0 = (r.top - 1) * 8, w = 224, h = (r.h + 2) * 8;
      dark.fillRect(x0, y0, w, 1).fillRect(x0, y0 + h - 1, w, 1).fillRect(x0, y0 + 1, 1, h - 2).fillRect(x0 + w - 1, y0 + 1, 1, h - 2);
    }
  };
  let cursor = 0;
  highlight(cursor);
  try {
    await fade.to(BLACK, 0);
    for (;;) {
      const button = await ctx.input.next(['up', 'down', 'a', 'b']);
      if (button === 'up' && cursor > 0) highlight(--cursor);
      else if (button === 'down' && cursor < entries.length - 1) highlight(++cursor);
      else if (button === 'a') {
        ctx.sound('select');
        await fade.to(BLACK, 1);
        return entries[cursor] ?? 'new';
      } else if (button === 'b') {
        ctx.sound('select');
        await fade.to(WHITE, 1);
        return 'back';
      }
    }
  } finally {
    destroyAll(objects);
  }
};

/** CONTINUAR con varias ranuras: elegir cuál, y cargar o borrar. */
const pickSlot = async (ctx: MenuContext, saves: readonly SaveSlotSummary[], latest: SaveSlotSummary): Promise<string | null> => {
  if (saves.length === 1) return latest.slot;
  const bySlot = new Map(saves.map((s) => [s.slot, s]));
  const bg = ctx.scene.add.rectangle(0, 0, 240, 160, BLACK).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH - 1);
  try {
    for (;;) {
      const slotIndex = await pickFromList(ctx, SAVE_SLOTS.map((s) => slotLabel(s, bySlot.get(s))), {
        x: 20, y: 40, width: 200, initial: Math.max(0, SAVE_SLOTS.findIndex((s) => s === latest.slot)), depth: MENU_DEPTH + 20,
        disabled: SAVE_SLOTS.map((s) => !bySlot.has(s)),
      });
      const slot = typeof slotIndex === 'number' ? SAVE_SLOTS[slotIndex] : undefined;
      if (!slot) return null;
      const action = await pickOption(ctx, [tr('title.load'), tr('title.delete'), tr('gText_Cancel')], 150, 96);
      if (action === 0) return slot;
      if (action === 1 && (await ctx.say(tr('title.delete_confirm', { slot: slotName(slot) }), true))) {
        await ctx.app.commands.dispatch({ type: 'game.delete_save', slot });
        return null;
      }
    }
  } finally {
    bg.destroy();
  }
};
