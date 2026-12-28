import type { DexNavArea } from '@pokejs/core';
import { pokedexSpeciesId, text as tr } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { TEXT_COLORS } from '../gba/GbaText';
import { Layer, runFrames } from './frameScreen';
import { BLACK, ScreenFade } from './screenFx';
import { MENU_DEPTH, type MenuContext } from './ui';

const D = MENU_DEPTH + 50;
/** Las filas de la pantalla (dexnav.h): dónde empieza cada una y cuántos caben. */
const ROWS = [
  { area: 'water', x: 30, y: 35, columns: 5, from: 0 },
  { area: 'land', x: 20, y: 72, columns: 6, from: 0 },
  { area: 'land', x: 20, y: 100, columns: 6, from: 6 },
  { area: 'hidden', x: 52, y: 138, columns: 3, from: 0 },
] as const;
/** WINDOW_INFO (21, 5) y sus renglones: nombre, tipos, nivel de búsqueda, habilidad oculta y cadena. */
const INFO = { x: 168, y: 40 } as const;
const LINE = [5, 29, 53, 77, 101] as const;
/** WINDOW_REGISTERED (4, 0) y dónde acaba el nombre del mapa. */
const HEADER = { x: 32, right: 32 + 108 + 96 } as const;

export interface DexNavPick {
  readonly species: string;
  readonly area: DexNavArea;
}

/** El DexNav (DexNavGuiInit): lo que sale en este mapa. A busca al elegido (se devuelve), R lo registra y B sale. */
export const runDexNav = async (ctx: MenuContext): Promise<DexNavPick | null> => {
  const { scene, catalog } = ctx;
  let view = await ctx.app.dexNav.view();
  const map = ctx.app.session.currentMap;
  const shown = [...view.land.species, ...view.water.species, ...view.hidden.species];
  const icon = (id: string): string => `dexnav:icon:${id}`;
  const typeKey = (type: string): string => `dexnav:type:${type}`;
  await ctx.load(() => {
    for (const n of ['gui', 'cursor', 'no_data', 'captured_all']) if (!scene.textures.exists(`dexnav:${n}`)) scene.load.image(`dexnav:${n}`, ctx.asset(`dexnav/${n}.png`));
    if (!scene.textures.exists(icon('unknown'))) scene.load.spritesheet(icon('unknown'), ctx.asset('dexnav/unknown_icon.png'), { frameWidth: 32, frameHeight: 32 });
    for (const id of shown) {
      const species = catalog.species.get(id as never);
      if (species && !scene.textures.exists(icon(id))) scene.load.spritesheet(icon(id), ctx.asset(species.sprites.icon), { frameWidth: 32, frameHeight: 32 });
      for (const type of species?.types ?? []) if (!scene.textures.exists(typeKey(type))) scene.load.image(typeKey(type), ctx.asset(`ui/types/${type}.png`));
    }
    if (!scene.textures.exists(typeKey('mystery'))) scene.load.image(typeKey('mystery'), ctx.asset('ui/types/mystery.png'));
  });
  const se = (id: string): void => ctx.audio?.playSound(id);
  const speciesAt = (row: number, column: number): string | null => {
    const r = ROWS[row]!;
    return view[r.area].species[r.from + column] ?? null;
  };
  /** DexNavGetSpecies: el que está bajo el cursor, si se ha visto (y los que solo salen buscándolos, con el detector). */
  const chosen = (row: number, column: number): string | null => {
    const id = speciesAt(row, column);
    return id && view.seen.has(id) && (ROWS[row]!.area !== 'hidden' || view.detector) ? id : null;
  };

  const leaveHelp = ctx.help(undefined, (b) => b === 'r');
  const layer = new Layer(scene, 'dexnav', D + 4);
  layer.image('gui', 0, 0, D, 0);
  const icons = ROWS.flatMap((r, row) => Array.from({ length: r.columns }, (_, column) => {
    const id = speciesAt(row, column);
    const [x, y] = [r.x + 24 * column, r.y];
    if (!id) {
      layer.image('no_data', x, y, D + 1);
      return null;
    }
    const known = view.seen.has(id) && (r.area !== 'hidden' || view.detector);
    return layer.image(`icon:${known ? id : 'unknown'}`, x, y, D + 1);
  }));
  // DexNavLoadCapturedAllSymbols.
  for (const [area, x, y] of [['land', 152, 58], ['water', 139, 17], ['hidden', 114, 123]] as const) if (view[area].complete) layer.image('captured_all', x, y, D + 2);
  const cursor = layer.image('cursor', 0, 0, D + 3);

  let row = 1;
  let column = 0;
  let info = new Layer(scene, 'dexnav', D + 4);
  let header = new Layer(scene, 'dexnav', D + 4);
  const drawHeader = (): void => {
    header.destroy();
    header = new Layer(scene, 'dexnav', D + 4);
    const name = view.registered ? catalog.species.get(view.registered as never)?.name ?? '' : '';
    const title = name ? tr('dexnav.sText_DexNav_SearchForRegisteredSpecies', { STR_VAR_1: name }) : tr('dexnav.sText_DexNav_PressRToRegister');
    header.text(title, HEADER.x, 1, { colors: TEXT_COLORS.white });
    const place = map?.data.regionName ?? '';
    header.text(place, HEADER.right - measureText('normal', place), 1, { colors: TEXT_COLORS.white });
  };
  const drawInfo = (): void => {
    const r = ROWS[row]!;
    cursor.setPosition(r.x + 24 * column, r.y);
    info.destroy();
    info = new Layer(scene, 'dexnav', D + 4);
    const id = chosen(row, column);
    const species = id ? catalog.species.get(id as never) : undefined;
    const none = tr('dexnav.sText_DexNav_NoInfo');
    const line = (i: number, value: string): void => void info.text(value, INFO.x, INFO.y + LINE[i]!, { font: 'small', colors: TEXT_COLORS.dark });
    line(0, species?.name ?? none);
    const types = [...new Set<string>(species?.types ?? ['mystery'])];
    types.forEach((type, i) => scene.textures.exists(typeKey(type)) && info.image(`type:${type}`, types.length === 1 ? 202 : 184 + 33 * i, 77, D + 4));
    line(2, species ? String(view.searchLevels[String(species.id)] ?? 0) : none);
    const secret = species?.hiddenAbility ? catalog.abilities?.get(species.hiddenAbility)?.name : undefined;
    line(3, !species ? none : view.caught.has(String(species.id)) ? secret ?? tr('gText_None') : tr('dexnav.sText_DexNav_CaptureToSee'));
    line(4, String(view.chain));
  };
  drawHeader();
  drawInfo();

  const fade = new ScreenFade(scene, BLACK, 1);
  await fade.to(BLACK, 0);
  const result = await runFrames<DexNavPick | 'exit'>(ctx, (buttons, frame) => {
    for (const i of icons) i?.setFrame(Math.floor(frame / 8) % 2);
    if (buttons.new('b')) {
      se('se_pokenav_off');
      return 'exit';
    }
    const last = ROWS[row]!.columns - 1;
    if (buttons.new('up', 'down', 'left', 'right')) {
      if (buttons.new('up')) {
        if (row === 1 && column === last) column = ROWS[0].columns - 1;
        row = (row + 3) % 4;
      } else if (buttons.new('down')) row = (row + 1) % 4;
      else if (buttons.new('left')) column = column === 0 ? last : column - 1;
      else column = column === last ? 0 : column + 1;
      column = Math.min(column, ROWS[row]!.columns - 1);
      se('se_rg_bag_cursor');
      drawInfo();
      return undefined;
    }
    const id = chosen(row, column);
    if (buttons.new('r')) {
      if (!id) se('se_failure');
      else {
        ctx.app.dexNav.register(id, ROWS[row]!.area);
        view = { ...view, registered: id };
        void ctx.audio?.playCry(String(pokedexSpeciesId(catalog.species.get(id as never)!)));
        drawHeader();
      }
    }
    if (buttons.new('a')) {
      if (id) return { species: id, area: ROWS[row]!.area };
      se('se_failure');
    }
    return undefined;
  });
  await fade.to(BLACK, 1);
  leaveHelp();
  for (const l of [info, header, layer]) l.destroy();
  fade.destroy();
  return result === 'exit' ? null : result;
};
