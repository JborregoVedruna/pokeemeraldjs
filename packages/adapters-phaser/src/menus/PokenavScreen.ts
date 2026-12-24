import type { ConditionStat } from '@pokejs/core';
import { runConditionSearch, runPartyCondition } from './pokenav/conditionPage';
import { MENU_IMAGES, runMenu, type MenuStart } from './pokenav/mainMenu';
import { runMatchCallPage } from './pokenav/matchCallPage';
import { runRegionMap } from './pokenav/regionMapPage';
import { runRibbons } from './pokenav/ribbonPages';
import { PokenavShell, SHELL_IMAGES, type PokenavData } from './pokenav/shell';
import type { MenuContext } from './ui';

const DATA_KEY = 'pokenav:data';

/**
 * El POKéNAV (pokenav.c): el menú y sus pantallas, cada una con la cabecera arriba, que se quita al entrar en ellas.
 * Devuelve true si se ha volado a algún sitio desde el mapa (el menú se cierra).
 * `tutorial`: lo abre el guion del Sr. Peñas, y no deja salir hasta que se le llama.
 */
export const runPokenav = async (ctx: MenuContext, options: { readonly tutorial?: boolean } = {}): Promise<boolean> => {
  const { scene } = ctx;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/pokenav_screens.json'));
    if (!scene.textures.exists('pokenav:nav_icon')) scene.load.spritesheet('pokenav:nav_icon', ctx.asset('pokenav/nav_icon.png'), { frameWidth: 32, frameHeight: 32 });
    for (const n of [...SHELL_IMAGES, ...MENU_IMAGES]) if (!scene.textures.exists(`pokenav:${n}`)) scene.load.image(`pokenav:${n}`, ctx.asset(`pokenav/${n}.png`));
  });
  const shell = new PokenavShell(ctx, scene.cache.json.get(DATA_KEY) as PokenavData);
  let tutorial: 'call' | 'exit' | null = options.tutorial ? 'call' : null;
  let start: MenuStart = { menu: 'main', cursor: 0 };
  let first = true;
  try {
    for (;;) {
      const view = await ctx.app.pokenav.view();
      const player = ctx.app.queries.player();
      if (!view || !player) return false;
      const state = { matchCall: view.matchCall, ribbons: view.ribbons, anyRibbon: view.ribbonMons.length > 0, rematchNearby: view.rematchNearby, mapZoomed: !!player.regionMapZoomed, tutorial };
      const feature = await runMenu(shell, state, start, first);
      first = false;
      if (feature.to === 'exit') return false;
      if (feature.to === 'map') {
        const { zoomed, fly } = await runRegionMap(shell, state.mapZoomed);
        await ctx.app.commands.dispatch({ type: 'pokenav.set_zoom', zoomed });
        if (fly) {
          shell.destroy();
          await ctx.inWorld(() => ctx.app.commands.dispatch({ type: 'map.fly', section: fly }));
          return true;
        }
        start = { menu: 'main', cursor: 0 };
        continue;
      }
      if (feature.to === 'match_call') {
        const called = await runMatchCallPage(shell, view, tutorial === 'call');
        if (called && tutorial) tutorial = 'exit';
        start = { menu: 'main', cursor: 2 };
        continue;
      }
      if (feature.to === 'ribbons') {
        await runRibbons(shell, view.ribbonMons);
        start = { menu: 'main', cursor: 3 };
      } else if (feature.to === 'search') {
        await runConditionSearch(shell, feature.stat);
        start = { menu: 'search', cursor: CONDITIONS.indexOf(feature.stat) };
      } else {
        await runPartyCondition(shell, player.party);
        start = { menu: 'condition', cursor: 0 };
      }
    }
  } finally {
    shell.destroy();
  }
};

const CONDITIONS: readonly ConditionStat[] = ['cool', 'beauty', 'cute', 'smart', 'tough'];
