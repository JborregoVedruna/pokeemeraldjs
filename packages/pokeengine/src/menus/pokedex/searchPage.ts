import Phaser from 'phaser';
import { POKEDEX_ORDERS, pokedexListing, searchPokedex, text as tr, type PokedexListing, type PokedexMode, type PokedexOrder } from '@pokejs/core';
import { fontToFit } from '../../gba/GbaFonts';
import type { GbaText } from '../../gba/GbaText';
import { TOP_ITEMS, searchMove, type SearchItem, type TopItem } from './dexLogic';
import { Layer, runFrames, sine } from '../frameScreen';
import { DEPTH, ROTATION_TOP, dexColors, optional, pic, type DexFade, type DexView } from './shared';

export const SEARCH_IMAGES = [...['regional', 'national'].flatMap((d) => ['', '_0', '_1', '_3'].map((s) => `search_${d}${s}`)), 'search_box'];

const TOP_TEXTS: Record<TopItem, string> = { search: 'sText_SearchForPkmnBasedOnParameters', shift: 'sText_SwitchPokedexListings', cancel: 'sText_ReturnToPokedex' };
const ITEM_TEXTS: Record<SearchItem, string> = { name: 'sText_ListByFirstLetter', color: 'sText_ListByBodyColor', type1: 'sText_ListByType', type2: 'sText_ListByType', order: 'sText_SelectPokedexListingMode', mode: 'sText_SelectPokedexMode', ok: 'sText_ExecuteSearchSwitch' };
/** sDexSearchTypeIds */
const TYPES = [null, 'normal', 'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel', 'fire', 'water', 'grass', 'electric', 'psychic', 'ice', 'dragon', 'dark', 'fairy'] as const;
/** Lo que dura SE_DEX_SEARCH, en fotogramas. */
const SEARCH_FRAMES = 75;
/** Opciones a la vista en el cuadro de la derecha (MAX_SEARCH_PARAM_ON_SCREEN). */
const SHOWN = 6;

/** Zonas del fondo (casillas x, y, ancho; dos de alto) que cambian de color con cada elemento. */
const ZONES: Record<TopItem | SearchItem | 'typeTitle', readonly (readonly [number, number, number])[]> = {
  search: [[0, 0, 5]], shift: [[6, 0, 5]], cancel: [[12, 0, 5]],
  name: [[0, 2, 17]], color: [[0, 4, 17]], typeTitle: [[0, 6, 5]], type1: [[5, 6, 6]], type2: [[11, 6, 6]], order: [[0, 8, 17]], mode: [[0, 10, 17]], ok: [[0, 12, 5]],
};
/** Estado de una zona: la paleta con que se pinta. */
const SELECTED = 0;
const NORMAL = 1;
const DISABLED = 3;

export interface SearchResult {
  /** Los encontrados, o null si se vuelve a la lista. */
  readonly found: { readonly listing: PokedexListing; readonly mode: PokedexMode; readonly order: PokedexOrder } | null;
}

/**
 * La búsqueda (Task_LoadSearchMenu): BUSCAR por letra, color y tipos, CAMBIAR el orden y el modo de la lista, o SALIR.
 * `current` es lo que tenía la lista: al cambiarlo se escribe ahí.
 */
export const runSearchPage = async (dex: DexView, current: { mode: PokedexMode; order: PokedexOrder }, fade: DexFade, onShift: () => void): Promise<SearchResult> => {
  const { ctx, data, national } = dex;
  const { scene } = ctx;
  const layer = new Layer(scene, 'pokedex', DEPTH.text);
  const se = (id: string): void => ctx.audio?.playSound(id);
  const base = pic(dex.skin, `search_${national ? 'national' : 'regional'}`);
  const style = { colors: dexColors(dex, 'search').text } as const;
  layer.image(base, 0, 0, DEPTH.back, 0);

  // ---- el fondo: cada zona, de la imagen con su paleta
  const zones = Object.fromEntries((Object.keys(ZONES) as (keyof typeof ZONES)[]).map((k) => {
    // Sin la nacional no hay MODO y OK está una fila más arriba.
    const rects = k === 'mode' && !national ? [] : ZONES[k].map(([x, y, w]) => [x, k === 'ok' && !national ? y - 2 : y, w] as const);
    return [k, rects.map(([x, y, w]) => layer.image(`${base}_${NORMAL}`, 0, 0, DEPTH.mons, 0).setCrop(x * 8, y * 8, w * 8, 16))];
  })) as unknown as Record<keyof typeof ZONES, Phaser.GameObjects.Image[]>;
  const paint = (zone: keyof typeof ZONES, state: number): void => zones[zone].forEach((i) => i.setTexture(`pokedex:${base}_${state}`).setCrop(i.getData('crop') as never));
  for (const k of Object.keys(ZONES) as (keyof typeof ZONES)[]) zones[k].forEach((image) => {
    const [x, y, w] = ZONES[k][0] ?? [0, 0, 0];
    image.setData('crop', new Phaser.Geom.Rectangle(x * 8, (k === 'ok' && !national ? y - 2 : y) * 8, w * 8, 16));
  });

  // ---- lo elegido en cada parámetro
  const options: Record<Exclude<SearchItem, 'ok'>, readonly { readonly title: string; readonly info: string }[]> = {
    name: Array.from({ length: 10 }, (_, i) => ({ title: tr(`pokedex.letters.${i}`), info: optional(`pokedex.letters.${i}.info`) })),
    color: Array.from({ length: data.colors.length + 1 }, (_, i) => ({ title: tr(`pokedex.color.${i}`), info: optional(`pokedex.color.${i}.info`) })),
    type1: TYPES.map((t) => ({ title: tr(`gTypesInfo_${(t ?? 'none').toUpperCase()}`), info: '' })),
    type2: TYPES.map((t) => ({ title: tr(`gTypesInfo_${(t ?? 'none').toUpperCase()}`), info: '' })),
    order: POKEDEX_ORDERS.map((_, i) => ({ title: tr(`pokedex.order.${i}`), info: optional(`pokedex.order.${i}.info`) })),
    mode: [0, 1].map((i) => ({ title: tr(`pokedex.mode.${i}`), info: optional(`pokedex.mode.${i}.info`) })),
  };
  const choice = Object.fromEntries(Object.keys(options).map((k) => [k, { cursor: 0, scroll: 0 }])) as Record<keyof typeof options, { cursor: number; scroll: number }>;
  const chosen = (k: keyof typeof options): number => choice[k].cursor + choice[k].scroll;
  const resetListing = (): void => {
    choice.mode = { cursor: current.mode === 'national' ? 1 : 0, scroll: choice.mode.scroll };
    choice.order = { cursor: POKEDEX_ORDERS.indexOf(current.order), scroll: choice.order.scroll };
  };
  resetListing();

  const info = layer.text('', 8, 121, style);
  let values: GbaText[] = [];
  const printValues = (): void => {
    values.forEach((v) => v.destroy());
    const at = (k: keyof typeof options, x: number, y: number, width?: number): GbaText => {
      const value = options[k][chosen(k)]?.title ?? '';
      return layer.text(value, x, y, { ...style, font: width ? fontToFit(value, 'normal', width) : 'normal' });
    };
    values = [at('name', 45, 17), at('color', 45, 33), at('type1', 45, 49, 38), at('type2', 93, 49, 38), at('order', 45, 65), ...(national ? [at('mode', 45, 81)] : [])];
  };

  let top: TopItem = 'search';
  let item: SearchItem = 'name';
  const highlightTop = (): void => {
    TOP_ITEMS.forEach((t) => paint(t, t === top ? SELECTED : NORMAL));
    const search = top === 'search' ? NORMAL : DISABLED;
    for (const k of ['name', 'color', 'typeTitle', 'type1', 'type2'] as const) paint(k, search);
    for (const k of ['order', 'mode', 'ok'] as const) paint(k, top === 'cancel' ? DISABLED : NORMAL);
  };
  const showTop = (): void => {
    highlightTop();
    info.setText(tr(`pokedex.${TOP_TEXTS[top]}`));
    printValues();
  };
  const showItem = (): void => {
    highlightTop();
    if (item === 'type1' || item === 'type2') paint('typeTitle', SELECTED);
    paint(item, SELECTED);
    info.setText(tr(`pokedex.${ITEM_TEXTS[item]}`));
    printValues();
  };

  // ---- el cuadro de opciones
  const box = layer.image(pic(dex.skin, 'search_box'), 17 * 8, 0, DEPTH.mons, 0).setVisible(false);
  const pointer = layer.text(tr('gText_SelectorArrow'), 144, 9, style).setVisible(false);
  const lines = Array.from({ length: SHOWN }, (_, i) => layer.text('', 152, 16 * i + 9, style));
  const arrows = [layer.image(pic(dex.skin, 'scroll_arrow'), 184, 4, DEPTH.icons).setVisible(false), layer.image(pic(dex.skin, 'scroll_arrow'), 184, 108, DEPTH.icons).setFlipY(true).setVisible(false)] as const;
  const showBox = (k: keyof typeof options | null): void => {
    box.setVisible(k !== null);
    pointer.setVisible(k !== null);
    if (!k) {
      lines.forEach((l) => l.setText(''));
      arrows.forEach((a) => a.setVisible(false));
      return;
    }
    lines.forEach((l, i) => l.setText(options[k][choice[k].scroll + i]?.title ?? ''));
    pointer.setY(16 * choice[k].cursor + 9);
    info.setText(options[k][chosen(k)]?.info ?? '');
  };

  let state: 'top' | 'items' | 'box' | 'searching' | 'done' = 'top';
  let before = { cursor: 0, scroll: 0 };
  let since = 0;
  let found: PokedexListing | null = null;
  const pick = (): { mode: PokedexMode; order: PokedexOrder } => ({ mode: national && chosen('mode') === 1 ? 'national' : 'regional', order: POKEDEX_ORDERS[chosen('order')] ?? 'numerical' });
  const search = (): PokedexListing => {
    const letters = chosen('name') === 0 ? null : options.name[chosen('name')]?.title ?? null;
    const listing = pokedexListing({ species: ctx.catalog.species.values(), seen: dex.seen, caught: dex.caught, tables: data.orders, ...pick() });
    return searchPokedex(listing, { letters, color: chosen('color') === 0 ? null : data.colors[chosen('color') - 1] ?? null, types: [TYPES[chosen('type1')] ?? null, TYPES[chosen('type2')] ?? null] }, (n) => data.species[n]?.color);
  };

  showTop();
  let ready = false;
  void fade.in().then(() => (ready = true));
  const result = await runFrames<SearchResult>(ctx, (b, frame) => {
    if (!ready) return b.flush(), undefined;
    if (state === 'top') {
      if (b.new('b') || (b.new('a') && top === 'cancel')) return se('se_pc_off'), { found: null };
      if (b.new('a')) {
        se('se_pin');
        item = top === 'search' ? 'name' : 'order';
        state = 'items';
        showItem();
        return undefined;
      }
      const to = TOP_ITEMS[TOP_ITEMS.indexOf(top) + (b.new('left') ? -1 : b.new('right') ? 1 : 0)];
      if (to && to !== top) {
        se('se_dex_page');
        top = to;
        showTop();
      }
      return undefined;
    }
    if (state === 'items') {
      if (b.new('b')) {
        se('se_ball');
        resetListing();
        state = 'top';
        showTop();
        return undefined;
      }
      if (b.new('a')) {
        if (item !== 'ok') {
          se('se_pin');
          before = { ...choice[item] };
          state = 'box';
          showBox(item);
        } else if (top === 'shift') {
          Object.assign(current, pick());
          onShift();
          return se('se_pc_off'), { found: null };
        } else {
          info.setText(tr('pokedex.sText_SearchingPleaseWait'));
          se('se_dex_search');
          found = search();
          since = frame;
          state = 'searching';
        }
        return undefined;
      }
      for (const d of ['left', 'right', 'up', 'down'] as const) {
        const to = b.new(d) ? searchMove(item, d, top, national) : null;
        if (!to) continue;
        se('se_select');
        item = to;
        showItem();
      }
      return undefined;
    }
    if (state === 'box' && item !== 'ok') {
      const c = choice[item];
      const extra = options[item].length - SHOWN;
      const wave = Math.trunc(sine(frame * 8) / 128);
      arrows[0].setVisible(extra > 0 && c.scroll > 0).setY(4 + wave);
      arrows[1].setVisible(extra > 0 && c.scroll < extra).setY(108 - wave);
      if (b.new('a', 'b')) {
        se(b.new('a') ? 'se_pin' : 'se_ball');
        if (b.new('b')) choice[item] = before;
        showBox(null);
        state = 'items';
        showItem();
        return undefined;
      }
      let moved = true;
      if (b.repeat('up')) {
        if (c.cursor > 0) c.cursor--;
        else if (c.scroll > 0) c.scroll--;
        else moved = false;
      } else if (b.repeat('down')) {
        if (c.cursor < SHOWN - 1 && c.cursor < options[item].length - 1) c.cursor++;
        else if (c.scroll < extra) c.scroll++;
        else moved = false;
      } else moved = false;
      if (moved) {
        se('se_select');
        showBox(item);
      }
      return undefined;
    }
    if (state === 'searching') {
      // Task_WaitAndCompleteSearch: espera a que acabe SE_DEX_SEARCH.
      if (frame - since < SEARCH_FRAMES) return undefined;
      const any = (found?.count ?? 0) > 0;
      se(any ? 'se_success' : 'se_failure');
      info.setText(tr(any ? 'pokedex.sText_SearchCompleted' : 'pokedex.sText_NoMatchingPkmnWereFound'));
      state = 'done';
      return undefined;
    }
    if (state === 'done' && b.new('a')) {
      if (found && found.count > 0) return se('se_pc_off'), { found: { listing: found, ...pick() } };
      se('se_ball');
      state = 'items';
      showItem();
    }
    return undefined;
  });
  if (result.found) {
    dex.selected = 0;
    dex.rotation = ROTATION_TOP;
  }
  await fade.out();
  layer.destroy();
  return result;
};
