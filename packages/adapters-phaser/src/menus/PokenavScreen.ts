import { text as tr } from '@pokejs/core';
import type { ConditionStat, PlayerStateData, PokemonData, PokenavView } from '@pokejs/core';
import { pickFromList } from './CursorList';
import { MENU_IMAGES, runMenu, type MenuStart } from './pokenav/mainMenu';
import { runRegionMap } from './pokenav/regionMapPage';
import { PokenavShell, SHELL_IMAGES, type PokenavData } from './pokenav/shell';
import { FONT, MENU_DEPTH, SMALL, background, destroyAll, frame, lightText, monName, text, type MenuContext } from './ui';
import { runUsePokeblock } from './UsePokeblockScreen';

const DATA_KEY = 'pokenav:data';

/**
 * El POKéNAV (pokenav.c): el menú y sus pantallas, cada una con la cabecera arriba, que se quita al entrar en ellas.
 * `tutorial`: lo abre el guion del Sr. Peñas, y no deja salir hasta que se le llama.
 */
export const runPokenav = async (ctx: MenuContext, options: { readonly tutorial?: boolean } = {}): Promise<void> => {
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
      if (!view || !player) return;
      const state = { matchCall: view.matchCall, ribbons: view.ribbons, anyRibbon: view.ribbonMons.length > 0, rematchNearby: view.rematchNearby, mapZoomed: !!player.regionMapZoomed, tutorial };
      const feature = await runMenu(shell, state, start, first);
      first = false;
      if (feature.to === 'exit') return;
      if (feature.to === 'map') {
        const zoomed = await runRegionMap(shell, state.mapZoomed);
        await ctx.app.commands.dispatch({ type: 'pokenav.set_zoom', zoomed });
        start = { menu: 'main', cursor: 0 };
        continue;
      }
      if (feature.to === 'match_call') {
        const called = await matchCall(ctx, view);
        if (called && tutorial) tutorial = 'exit';
        start = { menu: 'main', cursor: 2 };
      } else if (feature.to === 'ribbons') {
        await ribbons(ctx);
        start = { menu: 'main', cursor: 3 };
      } else if (feature.to === 'search') {
        await searchCondition(ctx, player, feature.stat);
        start = { menu: 'search', cursor: CONDITIONS.indexOf(feature.stat) };
      } else {
        await runUsePokeblock(ctx, { party: () => player.party, blockName: '', view: player.party });
        start = { menu: 'condition', cursor: 0 };
      }
      await shell.slideHeader('down');
    }
  } finally {
    shell.destroy();
  }
};

const CONDITIONS: readonly ConditionStat[] = ['cool', 'beauty', 'cute', 'smart', 'tough'];

/** BUSCAR: los Pokémon (equipo y cajas) de mayor a menor en esa condición. */
const searchCondition = async (ctx: MenuContext, player: PlayerStateData, stat: ConditionStat): Promise<void> => {
  const mons = [...player.party, ...player.boxes.flat().filter((m): m is PokemonData => !!m)].filter((m) => !m.isEgg);
  mons.sort((a, b) => (b.condition?.[stat] ?? 0) - (a.condition?.[stat] ?? 0));
  await runUsePokeblock(ctx, { party: () => mons.slice(0, 6), blockName: '', view: mons.slice(0, 6) });
};

/** CINTAS: los Pokémon con cintas (equipo y cajas) y, con A, las suyas con su descripción. */
const ribbons = async (ctx: MenuContext): Promise<void> => {
  const player = ctx.app.queries.player();
  if (!player) return;
  const mons = [...player.party, ...player.boxes.flat().filter((m): m is PokemonData => !!m)].filter((m) => (m.ribbons ?? []).length > 0);
  if (mons.length === 0) {
    await ctx.say(tr('pokenav.no_ribbons'));
    return;
  }
  for (;;) {
    const o: { destroy(): void }[] = [background(ctx.scene, 0xd85890, 0xe070a0), lightText(ctx.scene, 8, 6, tr('pokenav.ribbons')), frame(ctx.scene, 4, 22, 232, 104)];
    const picked = await pickFromList(ctx, mons.map((m) => `${monName(ctx.catalog, m)}  ×${(m.ribbons ?? []).length}`), { x: 4, y: 22, width: 232, visibleRows: 6, rowHeight: 16, bare: true });
    destroyAll(o);
    if (typeof picked !== 'number' || picked < 0) return;
    const mon = mons[picked];
    for (const r of mon?.ribbons ?? []) await ctx.say(tr(`ribbon.${r}`));
  }
};

/** MATCH CALL: la lista de contactos; devuelve si se llamó a alguien. */
const matchCall = async (ctx: MenuContext, view: PokenavView): Promise<boolean> => {
  const { scene } = ctx;
  let called = false;
  let index = 0;
  for (;;) {
    const o: { destroy(): void }[] = [background(scene, 0xd85890, 0xe070a0), lightText(scene, 8, 6, tr('pokenav.match_call')), frame(scene, 4, 22, 232, 104)];
    const detail = text(scene, 12, 132, '', { ...SMALL, color: '#f8f8f8' }, MENU_DEPTH + 2);
    o.push(detail);
    if (view.contacts.length === 0) {
      o.push(text(scene, 12, 30, tr('pokenav.no_contacts'), FONT, MENU_DEPTH + 2));
      await ctx.input.next(['a', 'b']);
      destroyAll(o);
      return called;
    }
    const picked = await pickFromList(ctx, view.contacts.map((c) => c.name), {
      x: 4, y: 22, width: 232, visibleRows: 6, rowHeight: 16, bare: true, initial: index,
      onMove: (i) => {
        const c = view.contacts[i];
        detail.setText(c ? [c.desc, c.location].filter(Boolean).join('\n') : '');
      },
    });
    if (typeof picked !== 'number' || picked < 0) {
      destroyAll(o);
      return called;
    }
    index = picked;
    const contact = view.contacts[picked];
    if (!contact) continue;
    if (ctx.app.session.mode !== 'overworld') {
      await ctx.say(tr('pokenav.cant_call'));
      destroyAll(o);
      continue;
    }
    called = true;
    const pages = await ctx.app.pokenav.call(contact.id);
    await ctx.say(tr('pokenav.calling', { name: contact.name }));
    for (const page of pages.length > 0 ? pages : ['…']) await ctx.say(page);
    destroyAll(o);
  }
};
