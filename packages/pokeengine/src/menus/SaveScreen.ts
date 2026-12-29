import { badgeCount, errorText, text as tr } from '@pokejs/core';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { measureText } from '../gba/GbaFonts';
import { GbaWindow } from '../gba/GbaWindow';
import { PlayerState, pokedexSummary, type SaveSlotSummary } from '@pokejs/core';
import { pickFromList } from './CursorList';
import { SAVE_SLOTS, getLastSlot, setLastSlot } from './settings';
import { MENU_DEPTH, destroyAll, formatPlayTime, placeName, type MenuContext } from './ui';

/** Línea de una ranura de guardado. */
export const slotLabel = (slot: string, save: SaveSlotSummary | undefined): string =>
  `${slotName(slot)}  ${save ? `${save.playerName} ${formatPlayTime(save.playTimeMs)}` : tr('save.empty_slot')}`;

/** Nombre de una ranura ("SLOT 1"). */
export const slotName = (slot: string): string => tr('save.slot', { number: slot.replace(/\D+/g, '') });

/**
 * GUARDAR (start_menu.c): ventana con el jugador, las medallas, la Pokédex y el tiempo,
 * "¿Quieres guardar la partida?", la ranura (la última usada primero) y, si ya hay otra
 * partida, la confirmación. Devuelve true si se ha guardado (el menú se cierra).
 */
export const runSave = async (ctx: MenuContext, write?: (slot: string) => Promise<boolean>): Promise<boolean> => {
  const { scene } = ctx;
  const data = ctx.app.queries.player();
  if (!data) return false;
  if (ctx.app.session.mode !== 'overworld') return false;
  const config = await ctx.app.queries.gameConfig();
  const state = PlayerState.fromJSON(data);
  const dex = pokedexSummary(state, ctx.catalog.species.values(), config.regionalDexSize);
  const hasDex = !!config.flags.pokedex && state.hasFlag(config.flags.pokedex);
  // ShowSaveInfoWindow (start_menu.c): ventana 1,1 de 14×10 casillas (8 sin POKéDEX); el lugar en verde,
  // los nombres en gris y los valores en azul (él) o rojo (ella), alineados a la derecha en x=0x70.
  const info: { destroy(): void }[] = [new GbaWindow(scene, { left: 1, top: 1, width: 14, height: hasDex ? 10 : 8 }, { depth: MENU_DEPTH + 1 })];
  const valueColors = data.gender === 'female' ? TEXT_COLORS.red : TEXT_COLORS.blue;
  const put = (x: number, y: number, value: string, colors: TextColors, right = false): void => {
    const t = new GbaText(scene, 8 + x, 8 + y, value, { colors }).setDepth(MENU_DEPTH + 2).setScrollFactor(0);
    if (right) t.setX(8 + 0x70 - t.width);
    info.push(t);
  };
  const rows: [string, string][] = [
    [tr('gText_SavingPlayer'), data.name],
    [tr('gText_SavingBadges'), String(badgeCount(state, config))],
    ...(hasDex ? [[tr('gText_SavingPokedex'), String(dex.regional.caught)] as [string, string]] : []),
    [tr('gText_SavingTime'), formatPlayTime(ctx.app.queries.playTimeMs())],
  ];
  const leaveHelp = ctx.help('save');
  // Un lugar con un nombre que no cabe en la ventana sale con el de su zona del mapa.
  const place = placeName(String(data.location.mapId));
  put(0, 1, measureText('normal', place) > 0x70 ? ctx.app.session.requireMap().data.regionName ?? place : place, TEXT_COLORS.green);
  rows.forEach(([label, value], i) => {
    put(0, 17 + i * 16, label, TEXT_COLORS.dark);
    put(0, 17 + i * 16, value, valueColors, true);
  });
  try {
    if (!(await ctx.say(tr('gText_ConfirmSave'), true))) return false;
    const saves = new Map((await ctx.app.queries.listSaves()).map((s) => [s.slot, s]));
    const last = getLastSlot();
    const initial = Math.max(0, SAVE_SLOTS.findIndex((s) => s === last));
    const picked = await pickFromList(ctx, SAVE_SLOTS.map((s) => slotLabel(s, saves.get(s))), { x: 20, y: 70, width: 200, initial, depth: MENU_DEPTH + 30 });
    const slot = typeof picked === 'number' ? SAVE_SLOTS[picked] : undefined;
    if (!slot) return false;
    if (saves.has(slot) && slot !== last && !(await ctx.say(tr('gText_AlreadySavedFile_Chat'), true))) return false;
    // Desde un script (special SaveGame) se guarda con `write`: el bus está ocupado con el comando que lo lanzó.
    if (write) {
      if (!(await write(slot))) return false;
    } else {
      const result = await ctx.app.commands.dispatch({ type: 'game.save', slot });
      if (!result.ok) {
        await ctx.say(errorText(result.error));
        return false;
      }
    }
    setLastSlot(slot);
    ctx.sound('save');
    await ctx.say(tr('gText_PlayerSavedGame', { PLAYER: data.name }));
    return true;
  } finally {
    leaveHelp();
    destroyAll(info);
  }
};
