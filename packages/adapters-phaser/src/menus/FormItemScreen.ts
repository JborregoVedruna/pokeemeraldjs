import { fusionRole, startsFusion, text as tr, type Item, type PokemonData } from '@pokejs/core';
import { runGbaMenu } from './GbaMenu';
import { loadIcons, PartyView, pickSlot } from './PartyScreen';
import { askMoveToForget, sayLearned } from './teachMove';
import { MENU_DEPTH, type MenuContext } from './ui';

/**
 * Objetos que cambian la forma desde la mochila (party_menu.c: ItemUseCB_FormChange, _RotomCatalog, _ZygardeCube y
 * _Fusion). El equipo sigue en pantalla: sonido, el icono en mosaico, el grito, "¡X se ha transformado!" y, si la forma
 * trae un movimiento, aprenderlo.
 */
export const runFormItem = async (ctx: MenuContext, item: Item): Promise<void> => {
  const view = new PartyView(ctx);
  const rules = (await ctx.app.queries.gameConfig()).formItems;
  const current = (): readonly PokemonData[] => ctx.app.queries.player()?.party ?? [];
  const redraw = async (slot: number): Promise<void> => {
    await loadIcons(ctx, current());
    view.draw(current());
    view.select(slot);
  };
  const say = async (key: string, params: Record<string, string> = {}): Promise<void> => {
    view.showMessage(tr(key, params));
    while (!['a', 'b'].includes(await ctx.input.next()));
    ctx.sound('select');
  };
  let slot = 0;
  try {
    await redraw(0);
    for (;;) {
      view.showMessage(tr('gText_UseOnWhichPokemon'));
      slot = await pickSlot(ctx, view, current(), Math.max(0, slot));
      const mon = current()[slot];
      if (slot < 0 || !mon) return;
      let choice: number | null = null;
      let second = -1;
      const menu = item.effect.kind === 'form_menu' ? rules?.menus[item.id] : undefined;
      if (menu) {
        // SELECTWINDOW_CATALOG / _ZYGARDECUBE; CANCELAR vuelve a elegir Pokémon.
        if (menu.prompt) view.showMessage(tr(menu.prompt), 14, 4);
        choice = await runGbaMenu(ctx, [...menu.options.map((o) => tr(o.label)), tr('gText_Cancel2')], { ...menu.window, depth: MENU_DEPTH + 40 });
        if (choice < 0 || choice >= menu.options.length) continue;
      }
      if (item.effect.kind === 'fusion' && startsFusion(mon.speciesId, item.id, rules?.fusions ?? [])) {
        view.showMessage(tr('gText_NextFusionMon'));
        second = await pickSlot(ctx, view, current(), slot);
        if (second < 0) return;
      }
      const other = second >= 0 ? current()[second] : undefined;
      const fused = fusionRole(mon.speciesId, rules?.fusions ?? []) === 'fused';
      const result = await ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: mon.uid, choice, ...(other ? { secondUid: other.uid } : {}) });
      if (!result.ok) return void (await say(result.error.code === 'fusion.party_full' ? 'gText_YourPartysFull' : 'gText_WontHaveEffect'));
      ctx.audio?.playSound('se_m_teleport');
      const at = current().findIndex((p) => p.uid === mon.uid);
      const after = current()[at];
      if (!after) return;
      if (item.effect.kind === 'fusion') {
        // Task_TryItemUseFusionChange: los dos iconos, un destello blanco y el equipo ya cambiado.
        await view.mosaic(other && !fused ? [slot, second] : [slot]);
        await whiteFlash(ctx, () => redraw(at));
      } else {
        await redraw(at);
        await view.mosaic([at]);
      }
      await ctx.audio?.playCry(String(after.speciesId));
      await say('gText_PkmnTransformed', { STR_VAR_1: after.nickname ?? ctx.catalog.species.get(after.speciesId)?.name ?? '' });
      view.showMessage('');
      // FormChangeTeachMove: con sitio lo aprende sin más; con cuatro, pregunta cuál olvidar.
      const moveId = await ctx.app.queries.pendingFormMove();
      if (!moveId) return;
      const forgetMoveIndex = after.moves.length >= 4 ? await askMoveToForget(ctx, after, moveId, { hide: () => view.clear(), show: () => redraw(at) }) : null;
      if (after.moves.length >= 4 && forgetMoveIndex === null) return;
      const learned = await ctx.app.commands.dispatch({ type: 'party.form_move', forgetMoveIndex });
      if (learned.ok) await sayLearned(ctx, after, moveId);
      return;
    }
  } finally {
    view.clear();
  }
};

/** BeginNormalPaletteFade a blanco y de vuelta (16 pasos cada uno), con el cambio en medio. */
const whiteFlash = async (ctx: MenuContext, middle: () => Promise<void>): Promise<void> => {
  const { scene } = ctx;
  const sheet = scene.add.rectangle(0, 0, 240, 160, 0xffffff).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH + 100).setAlpha(0);
  const fade = (alpha: number): Promise<void> => new Promise((done) => scene.tweens.add({ targets: sheet, alpha, duration: (17 / 60) * 1000, onComplete: () => done() }));
  await fade(1);
  await middle();
  await fade(0);
  sheet.destroy();
};
