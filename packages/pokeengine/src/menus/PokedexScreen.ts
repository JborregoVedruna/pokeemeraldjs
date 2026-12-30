import { PlayerState, feature, pokedexListing, pokedexSummary, type PokedexListing } from '@pokejs/core';
import { CAUGHT_IMAGES, INFO_IMAGES, runCaughtPage, runInfoPages } from './pokedex/infoPages';
import { LIST_IMAGES, runListPage } from './pokedex/listPage';
import { SEARCH_IMAGES, runSearchPage } from './pokedex/searchPage';
import { HGSS_IMAGES, runHgssPages } from './pokedex/hgssPages';
import { DexFade, ROTATION_TOP, dexSkin, loadDex, pic, type DexView } from './pokedex/shared';
import type { MenuContext } from './ui';

/** sLastSelectedPokemon y sPokeBallRotation: por dónde iba la lista, hasta que se cierra el juego (por partida). */
const remembered = new Map<string, { readonly selected: number; readonly rotation: number }>();

/** Lo que el estilo HGSS comparte con el de siempre, y sus barras de estadísticas. */
const HGSS_COMMON = ['unknown_mon', 'area_map', 'area_marker', 'cry_background', 'cry_meter', 'cry_needle', 'hgss/stat_bars'];

/** Las vistas y las capturadas, contando cada forma como su especie. */
const dexSets = (ctx: MenuContext, ids: { readonly seen: readonly string[]; readonly caught: readonly string[] }): { seen: Set<string>; caught: Set<string> } => {
  // Una forma cuenta como su especie base.
  const base = (id: string): string => (ctx.catalog.species.get(id as never)?.baseSpecies as string | undefined) ?? id;
  return { seen: new Set(ids.seen.map(base)), caught: new Set(ids.caught.map(base)) };
};

/**
 * La POKéDEX (pokedex.c): la lista con la rueda de sprites, las fichas con su ÁREA, GRITO y TAMAÑO, y la búsqueda (SELECT).
 * El modo (Hoenn o nacional) y el orden se cambian en la búsqueda y se guardan con la partida.
 */
export const runPokedex = async (ctx: MenuContext): Promise<void> => {
  const player = ctx.app.queries.player();
  if (!player) return;
  const config = await ctx.app.queries.gameConfig();
  const state = PlayerState.fromJSON(player);
  const national = !!config.pokedex.nationalFlag && state.hasFlag(config.pokedex.nationalFlag);
  const fade = new DexFade(ctx.scene);
  const skin = dexSkin(config);
  const data = await loadDex(ctx, skin ? [...LIST_IMAGES, ...HGSS_IMAGES, ...SEARCH_IMAGES].map((n) => pic(skin, n)).concat(HGSS_COMMON) : [...LIST_IMAGES, ...INFO_IMAGES, ...SEARCH_IMAGES]);
  const saved = player.pokedex.view;
  const key = `${player.name}:${player.trainerId}`;
  const memory = remembered.get(key) ?? { selected: 0, rotation: ROTATION_TOP };
  const current = { mode: national && saved ? saved.mode : ('regional' as const), order: saved?.order ?? ('numerical' as const) };
  const dex: DexView = {
    ctx, data, player, national, ...dexSets(ctx, player.pokedex), summary: pokedexSummary(state, ctx.catalog.species.values(), config.regionalDexSize),
    ...current, ...memory, config, skin, screen: 'area', results: false, areaTime: ctx.app.session.encounterTime?.now ?? 'day',
  };
  const list = (): PokedexListing => pokedexListing({ species: ctx.catalog.species.values(), seen: dex.seen, caught: dex.caught, mode: dex.mode, order: dex.order, tables: data.orders, gaps: feature(config, 'pokedex.gaps') });
  ctx.audio?.setMusicLevel?.(0.5);
  const leaveHelp = ctx.help('pokedex');
  try {
    let listing = list();
    /** Lo que había en la lista antes de buscar (los *Backup de PokedexView). */
    let backup = { selected: dex.selected, rotation: dex.rotation };
    for (;;) {
      const exit = await runListPage(dex, listing, fade);
      if (exit.to === 'info') {
        await (skin ? runHgssPages : runInfoPages)(dex, listing, fade, exit.sprite);
        continue;
      }
      if (!dex.results) backup = { selected: dex.selected, rotation: dex.rotation };
      if (exit.to === 'close') break;
      const result = exit.to === 'search' ? await runSearchPage(dex, current, fade, () => (backup = { selected: 0, rotation: ROTATION_TOP })) : null;
      if (result?.found) {
        dex.results = true;
        dex.mode = result.found.mode;
        dex.order = result.found.order;
        listing = result.found.listing;
        continue;
      }
      dex.results = false;
      Object.assign(dex, current, backup);
      listing = list();
    }
    remembered.set(key, backup);
    await ctx.app.commands.dispatch({ type: 'pokedex.set_view', view: current });
  } finally {
    leaveHelp();
    ctx.audio?.setMusicLevel?.(1);
    fade.destroy();
  }
};

/** DisplayCaughtMonDexPage: la ficha de un recién capturado (se cierra con A o B). */
export const runCaughtDexPage = async (ctx: MenuContext, speciesId: string, number: string, shiny: boolean): Promise<void> => {
  const caught = ctx.catalog.species.get(speciesId as never);
  const player = ctx.app.queries.player();
  if (!caught || !player) return;
  const base = caught.baseSpecies ? ctx.catalog.species.get(caught.baseSpecies) ?? caught : caught;
  const config = await ctx.app.queries.gameConfig();
  const { nationalFlag } = config.pokedex;
  const skin = dexSkin(config);
  const fade = new DexFade(ctx.scene);
  const data = await loadDex(ctx, skin ? ['regional', 'national'].map((l) => pic(skin, `info_${l}`)) : CAUGHT_IMAGES);
  await runCaughtPage(ctx, data, skin, { ...base, sprites: caught.sprites, id: caught.id }, Number(number), !!nationalFlag && player.flags.includes(nationalFlag), shiny, fade);
  fade.destroy();
};
