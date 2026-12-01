import { PlayerState, pokedexSummary, type SaveSlotSummary } from '@pokejs/core';
import { pickFromList } from './CursorList';
import { SAVE_SLOTS, getLastSlot, setLastSlot } from './settings';
import { FONT, MENU_DEPTH, SMALL, destroyAll, formatPlayTime, frame, placeName, text, type MenuContext } from './ui';

/** Línea de una ranura de guardado. */
export const slotLabel = (slot: string, save: SaveSlotSummary | undefined): string =>
  `${slot.replace('ranura-', 'RANURA ')}  ${save ? `${save.playerName} ${formatPlayTime(save.playTimeMs)}` : 'VACÍA'}`;

/**
 * GUARDAR (start_menu.c): ventana con el jugador, las medallas, la Pokédex y el tiempo,
 * "¿Quieres guardar la partida?", la ranura (la última usada primero) y, si ya hay otra
 * partida, la confirmación. Devuelve true si se ha guardado (el menú se cierra).
 */
export const runSave = async (ctx: MenuContext): Promise<boolean> => {
  const { scene } = ctx;
  const data = ctx.app.queries.player();
  if (!data) return false;
  if (ctx.app.session.mode !== 'overworld') return false;
  const config = await ctx.app.queries.gameConfig();
  const state = PlayerState.fromJSON(data);
  const dex = pokedexSummary(state, ctx.catalog.species.values(), config.regionalDexSize);
  const hasDex = !!config.flags.pokedex && state.hasFlag(config.flags.pokedex);
  const info: { destroy(): void }[] = [frame(scene, 2, 2, 130, hasDex ? 66 : 54)];
  const lines = [
    placeName(String(data.location.mapId)),
    `JUGADOR  ${data.name}`,
    `MEDALLAS ${config.flags.badges.filter((f) => state.hasFlag(f)).length}`,
    ...(hasDex ? [`POKéDEX  ${dex.regional.caught}`] : []),
    `TIEMPO   ${formatPlayTime(ctx.app.queries.playTimeMs())}`,
  ];
  lines.forEach((l, i) => info.push(text(scene, 10, 7 + i * 11, l, i === 0 ? FONT : SMALL, MENU_DEPTH + 2)));
  try {
    if (!(await ctx.say('¿Quieres guardar la partida?', true))) return false;
    const saves = new Map((await ctx.app.queries.listSaves()).map((s) => [s.slot, s]));
    const last = getLastSlot();
    const initial = Math.max(0, SAVE_SLOTS.findIndex((s) => s === last));
    const picked = await pickFromList(ctx, SAVE_SLOTS.map((s) => slotLabel(s, saves.get(s))), { x: 20, y: 70, width: 200, initial, depth: MENU_DEPTH + 30 });
    const slot = typeof picked === 'number' ? SAVE_SLOTS[picked] : undefined;
    if (!slot) return false;
    if (saves.has(slot) && slot !== last && !(await ctx.say('Ya hay una partida guardada en esta ranura. ¿Quieres sobrescribirla?', true))) return false;
    const result = await ctx.app.commands.dispatch({ type: 'game.save', slot });
    if (!result.ok) {
      await ctx.say(result.error.message);
      return false;
    }
    setLastSlot(slot);
    ctx.sound('save');
    await ctx.say(`${data.name} ha guardado la partida.`);
    return true;
  } finally {
    destroyAll(info);
  }
};
