import { text as tr } from '@pokejs/core';
import type { ConditionStat, PokemonData, PokenavView } from '@pokejs/core';
import { pickFromList } from './CursorList';
import { FONT, MENU_DEPTH, SMALL, background, destroyAll, frame, lightText, monName, text, textureKey, type MenuContext } from './ui';
import { runUsePokeblock } from './UsePokeblockScreen';

/**
 * POKéNAV (pokenav.c): MAPA DE HOENN con la posición del jugador y MATCH CALL con los
 * contactos registrados (A llama), CONDICIÓN (el gráfico de condición del equipo o buscar por condición) y CINTAS.
 */
export const runPokenav = async (ctx: MenuContext): Promise<void> => {
  const { scene } = ctx;
  const view = await ctx.app.pokenav.view();
  if (!view) return;
  ctx.audio?.playSound('se_pokenav_on');
  let index = 0;
  for (;;) {
    const o: { destroy(): void }[] = [background(scene, 0xd85890, 0xe070a0), lightText(scene, 8, 6, tr('gText_MenuOptionPokenav'))];
    const picked = await pickFromList(ctx, [tr('pokenav.hoenn_map'), tr('pokenav.condition'), tr('pokenav.match_call'), tr('pokenav.ribbons'), tr('pokenav.switch_off')], { x: 60, y: 30, width: 120, rowHeight: 18, initial: index });
    destroyAll(o);
    if (typeof picked !== 'number' || picked < 0 || picked === 4) {
      ctx.audio?.playSound('se_pokenav_off');
      return;
    }
    index = picked;
    if (picked === 0) await showMap(ctx, view);
    else if (picked === 1) await conditionMenu(ctx);
    else if (picked === 2) await matchCall(ctx, view);
    else await ribbons(ctx);
  }
};

/** CONDICIÓN: EQUIPO (el gráfico de condición de cada uno) o BUSCAR (por una condición, en el equipo y las cajas). */
const conditionMenu = async (ctx: MenuContext): Promise<void> => {
  for (;;) {
    const o: { destroy(): void }[] = [background(ctx.scene, 0xd85890, 0xe070a0), lightText(ctx.scene, 8, 6, tr('pokenav.condition'))];
    const picked = await pickFromList(ctx, [tr('pokenav.party'), tr('pokenav.search'), tr('gText_Cancel2')], { x: 60, y: 40, width: 120, rowHeight: 18 });
    destroyAll(o);
    if (typeof picked !== 'number' || picked < 0 || picked === 2) return;
    const player = ctx.app.queries.player();
    if (!player) return;
    if (picked === 0) {
      await runUsePokeblock(ctx, { party: () => player.party, blockName: '', view: player.party });
      continue;
    }
    // Buscar: la condición y la lista de los Pokémon (equipo y cajas) de mayor a menor.
    const stats: ConditionStat[] = ['cool', 'beauty', 'cute', 'smart', 'tough'];
    const o2: { destroy(): void }[] = [background(ctx.scene, 0xd85890, 0xe070a0), lightText(ctx.scene, 8, 6, tr('pokenav.search'))];
    const which = await pickFromList(ctx, [...stats.map((s) => tr(`contest.category.${s}.name`)), tr('gText_Cancel2')], { x: 60, y: 26, width: 120, rowHeight: 18 });
    destroyAll(o2);
    if (typeof which !== 'number' || which < 0 || which >= stats.length) continue;
    const stat = stats[which]!;
    const mons = [...player.party, ...player.boxes.flat().filter((m): m is PokemonData => !!m)].filter((m) => !m.isEgg);
    mons.sort((a, b) => (b.condition?.[stat] ?? 0) - (a.condition?.[stat] ?? 0));
    await runUsePokeblock(ctx, { party: () => mons.slice(0, 6), blockName: '', view: mons.slice(0, 6) });
  }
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

const showMap = async (ctx: MenuContext, view: PokenavView): Promise<void> => {
  const { scene } = ctx;
  const { data, position, gender } = view.map;
  const key = textureKey(data.image);
  const iconPath = data.playerIcons[gender];
  await ctx.load(() => {
    if (!scene.textures.exists(key)) scene.load.image(key, ctx.asset(data.image));
    if (iconPath && !scene.textures.exists(textureKey(iconPath))) scene.load.image(textureKey(iconPath), ctx.asset(iconPath));
  });
  const o: { destroy(): void }[] = [background(scene, 0x000000, 0x101010)];
  if (scene.textures.exists(key)) o.push(scene.add.image(0, 0, key).setOrigin(0).setDepth(MENU_DEPTH).setScrollFactor(0).setDisplaySize(240, 160));
  if (position) {
    const x = (data.origin.x + position.cellX) * data.cellSize;
    const y = (data.origin.y + position.cellY) * data.cellSize;
    if (iconPath && scene.textures.exists(textureKey(iconPath))) {
      const icon = scene.add.image(x, y, textureKey(iconPath)).setOrigin(0.25).setDepth(MENU_DEPTH + 2).setScrollFactor(0);
      scene.tweens.add({ targets: icon, alpha: 0.3, duration: 400, yoyo: true, repeat: -1 });
      o.push(icon);
    }
    o.push(frame(scene, 2, 140, 140, 18, MENU_DEPTH + 3), text(scene, 8, 144, position.section.name, SMALL, MENU_DEPTH + 4));
  }
  await ctx.input.next(['a', 'b']);
  ctx.sound('cancel');
  destroyAll(o);
};

const matchCall = async (ctx: MenuContext, view: PokenavView): Promise<void> => {
  const { scene } = ctx;
  let index = 0;
  for (;;) {
    const o: { destroy(): void }[] = [background(scene, 0xd85890, 0xe070a0), lightText(scene, 8, 6, tr('pokenav.match_call')), frame(scene, 4, 22, 232, 104)];
    const detail = text(scene, 12, 132, '', { ...SMALL, color: '#f8f8f8' }, MENU_DEPTH + 2);
    o.push(detail);
    if (view.contacts.length === 0) {
      o.push(text(scene, 12, 30, tr('pokenav.no_contacts'), FONT, MENU_DEPTH + 2));
      await ctx.input.next(['a', 'b']);
      destroyAll(o);
      return;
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
      return;
    }
    index = picked;
    const contact = view.contacts[picked];
    if (!contact) continue;
    if (ctx.app.session.mode !== 'overworld') {
      await ctx.say(tr('pokenav.cant_call'));
      destroyAll(o);
      continue;
    }
    const pages = await ctx.app.pokenav.call(contact.id);
    await ctx.say(tr('pokenav.calling', { name: contact.name }));
    for (const page of pages.length > 0 ? pages : ['…']) await ctx.say(page);
    destroyAll(o);
  }
};
