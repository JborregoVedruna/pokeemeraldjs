import { badgeCount, errorText, text as tr, textPages } from '@pokejs/core';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { measureText } from '../gba/GbaFonts';
import { GbaWindow } from '../gba/GbaWindow';
import { PlayerState, pokedexSummary } from '@pokejs/core';
import { SAVE_SLOT } from './settings';
import { MENU_DEPTH, destroyAll, formatPlayTime, placeName, type MenuContext } from './ui';

/**
 * GUARDAR (start_menu.c): ventana con el jugador, las medallas, la Pokédex y el tiempo,
 * "¿Quieres guardar la partida?" y, si ya hay una guardada, si se reemplaza (con aviso si es de otra
 * aventura). Devuelve true si se ha guardado (el menú se cierra).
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
    // SaveFileExistsCallback: hay una partida guardada, de esta aventura (la que se cargó o se guardó antes) o de otra.
    const exists = (await ctx.app.queries.listSaves()).some((save) => save.slot === SAVE_SLOT);
    const same = ctx.app.session.saveSlot === SAVE_SLOT;
    if (exists && !(await ctx.say(textPages(same ? 'gText_AlreadySavedFile' : 'gText_DifferentSaveFile').join('\n\n'), true))) return false;
    // Desde un script (special SaveGame) se guarda con `write`: el bus está ocupado con el comando que lo lanzó.
    if (write) {
      if (!(await write(SAVE_SLOT))) return false;
    } else {
      const result = await ctx.app.commands.dispatch({ type: 'game.save', slot: SAVE_SLOT });
      if (!result.ok) {
        await ctx.say(errorText(result.error));
        return false;
      }
    }
    ctx.sound('save');
    await ctx.say(tr('gText_PlayerSavedGame', { PLAYER: data.name }));
    return true;
  } finally {
    leaveHelp();
    destroyAll(info);
  }
};
