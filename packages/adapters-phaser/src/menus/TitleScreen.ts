import { pickFromList, pickOption } from './CursorList';
import { runOptions } from './OptionsScreen';
import { slotLabel } from './SaveScreen';
import { SAVE_SLOTS, getLastSlot } from './settings';
import { MENU_DEPTH, SMALL, destroyAll, formatPlayTime, frame, lightText, placeName, text, type MenuContext } from './ui';

export type TitleChoice = { readonly kind: 'continue'; readonly slot: string } | { readonly kind: 'new' };

export interface NewGameProfile {
  readonly gender: 'male' | 'female';
  readonly name: string;
}

/** Longitud máxima del nombre del jugador (PLAYER_NAME_LENGTH). */
const PLAYER_NAME_LENGTH = 7;

/** Fondo de la pantalla de título: degradado, destellos y el nombre del juego. */
const drawTitle = (ctx: MenuContext): { destroy(): void }[] => {
  const { scene } = ctx;
  const g = scene.add.graphics().setDepth(MENU_DEPTH - 1).setScrollFactor(0);
  for (let y = 0; y < 160; y += 4) {
    const t = y / 160;
    const c = Math.round(0x10 + t * 0x30);
    g.fillStyle((0x08 << 16) | ((c + 0x30) << 8) | (c + 0x10)).fillRect(0, y, 240, 4);
  }
  const sparkles = scene.add.graphics().setDepth(MENU_DEPTH).setScrollFactor(0);
  for (let i = 0; i < 40; i++) sparkles.fillStyle(0xa8f8c8, 0.3 + (i % 3) * 0.2).fillRect((i * 53) % 240, (i * 37) % 100, 1, 1);
  scene.tweens.add({ targets: sparkles, alpha: 0.4, duration: 1200, yoyo: true, repeat: -1 });
  const title = lightText(scene, 120, 34, 'pokejs', 28).setOrigin(0.5, 0);
  title.setStroke('#0a5a3a', 4);
  const sub = lightText(scene, 120, 72, 'versión esmeralda', 10).setOrigin(0.5, 0);
  return [g, sparkles, title, sub];
};

/**
 * Pantalla de título (title_screen.c) y menú principal (main_menu.c): PULSA START,
 * luego CONTINUAR (con los datos de la partida), NUEVA PARTIDA y OPCIONES. Con varias
 * ranuras se elige cuál cargar (o borrar).
 */
export const runTitle = async (ctx: MenuContext): Promise<TitleChoice> => {
  const { scene } = ctx;
  const bg = drawTitle(ctx);
  const press = lightText(scene, 120, 118, 'PULSA START', 10).setOrigin(0.5, 0);
  const blink = scene.tweens.add({ targets: press, alpha: 0, duration: 500, yoyo: true, repeat: -1, hold: 300 });
  try {
    await ctx.input.next(['a', 'start']);
    ctx.sound('select');
    blink.remove();
    press.destroy();
    for (;;) {
      const saves = await ctx.app.queries.listSaves();
      const bySlot = new Map(saves.map((s) => [s.slot, s]));
      const last = getLastSlot();
      const latest = [...saves].sort((a, b) => (a.slot === last ? -1 : b.slot === last ? 1 : b.savedAt.localeCompare(a.savedAt)))[0];
      const entries: ('continue' | 'new' | 'options')[] = [...(latest ? ['continue' as const] : []), 'new', 'options'];
      const info: { destroy(): void }[] = [];
      if (latest) {
        info.push(frame(scene, 104, 96, 132, 60, MENU_DEPTH + 5));
        info.push(text(scene, 112, 101, `JUGADOR ${latest.playerName}`, SMALL, MENU_DEPTH + 6));
        info.push(text(scene, 112, 113, placeName(String(latest.mapId)), SMALL, MENU_DEPTH + 6));
        info.push(text(scene, 112, 125, `TIEMPO  ${formatPlayTime(latest.playTimeMs)}`, SMALL, MENU_DEPTH + 6));
        info.push(text(scene, 112, 137, latest.slot.replace('ranura-', 'RANURA '), SMALL, MENU_DEPTH + 6));
      }
      const picked = await pickFromList(ctx, entries.map((e) => ({ continue: 'CONTINUAR', new: 'NUEVA PARTIDA', options: 'OPCIONES' })[e]), {
        x: 4, y: 96, width: 96, rowHeight: 16, cancellable: false,
      });
      destroyAll(info);
      const entry = typeof picked === 'number' ? entries[picked] : undefined;
      if (entry === 'new') return { kind: 'new' };
      if (entry === 'options') {
        destroyAll(bg);
        await runOptions(ctx);
        bg.push(...drawTitle(ctx));
        continue;
      }
      if (entry !== 'continue' || !latest) continue;
      if (saves.length === 1) return { kind: 'continue', slot: latest.slot };
      // Varias ranuras: elegir cuál, y cargar o borrar.
      const slotIndex = await pickFromList(ctx, SAVE_SLOTS.map((s) => slotLabel(s, bySlot.get(s))), {
        x: 20, y: 40, width: 200, initial: Math.max(0, SAVE_SLOTS.findIndex((s) => s === latest.slot)), depth: MENU_DEPTH + 20,
        disabled: SAVE_SLOTS.map((s) => !bySlot.has(s)),
      });
      const slot = typeof slotIndex === 'number' ? SAVE_SLOTS[slotIndex] : undefined;
      if (!slot) continue;
      const action = await pickOption(ctx, ['CARGAR', 'BORRAR', 'CANCELAR'], 150, 96);
      if (action === 0) return { kind: 'continue', slot };
      if (action === 1 && (await ctx.say(`¿Borrar la partida de ${slot.replace('ranura-', 'la ranura ')}? No se puede deshacer.`, true))) {
        await ctx.app.commands.dispatch({ type: 'game.delete_save', slot });
      }
    }
  } finally {
    blink.remove();
    press.destroy();
    destroyAll(bg);
  }
};

/** Presentación antes de una partida nueva: ¿chico o chica? y el nombre. */
export const runNewGameProfile = async (ctx: MenuContext): Promise<NewGameProfile> => {
  const { scene } = ctx;
  const bg = scene.add.graphics().setDepth(MENU_DEPTH - 1).setScrollFactor(0);
  bg.fillStyle(0x000000).fillRect(0, 0, 240, 160);
  for (let y = 0; y < 110; y += 2) bg.fillStyle(0x184838 + ((y >> 3) << 8)).fillRect(0, y, 240, 2);
  try {
    await ctx.say('¡Hola! ¡Bienvenido al mundo de los POKéMON!');
    for (;;) {
      const gender = (await ctx.dialog.choose('¿Eres chico o chica?', ['CHICO', 'CHICA'])) === 1 ? 'female' : 'male';
      ctx.dialog.close();
      const fallback = gender === 'male' ? 'BRENDAN' : 'MAY';
      const typed = (await ctx.dialog.askText('¿Cómo te llamas?', fallback, PLAYER_NAME_LENGTH)).trim().slice(0, PLAYER_NAME_LENGTH);
      const name = typed || fallback;
      if (await ctx.say(`Así que te llamas ${name}, ¿verdad?`, true)) {
        await ctx.say(`¡${name}! ¡Tu aventura POKéMON empieza ahora!`);
        return { gender, name };
      }
    }
  } finally {
    bg.destroy();
  }
};

