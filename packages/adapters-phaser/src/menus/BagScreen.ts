import type Phaser from 'phaser';
import type { InventoryData, Item, PokemonData } from '@pokejs/core';
import { pickFromList, pickOption } from './CursorList';
import { choosePartyMon } from './PartyScreen';
import { FONT, MENU_DEPTH, background, destroyAll, frame, lightText, monName, text, type MenuContext } from './ui';

const POCKETS: readonly { readonly id: keyof InventoryData; readonly name: string }[] = [
  { id: 'items', name: 'OBJETOS' },
  { id: 'poke_balls', name: 'POKé BALLS' },
  { id: 'tm_hm', name: 'MT Y MO' },
  { id: 'berries', name: 'BAYAS' },
  { id: 'key_items', name: 'OBJ. CLAVE' },
];
/** Objetos que se usan sin elegir Pokémon (y fuera del menú). */
const NO_TARGET = new Set(['repel', 'escape', 'fishing', 'bike']);

/**
 * Mochila (item_menu.c): bolsillos con izquierda/derecha, la lista con cantidades y la
 * descripción abajo. USAR, REGISTRAR (objetos clave, para SELECT) y TIRAR. Devuelve true
 * si hay que cerrar el menú (se ha usado algo en el mundo: bici, caña, repelente…).
 */
export const runBag = async (ctx: MenuContext, remembered: { pocket: number; index: number[] } = { pocket: 0, index: [0, 0, 0, 0, 0] }): Promise<boolean> => {
  const { scene, catalog } = ctx;
  let chrome: { destroy(): void }[] = [];
  const descRef: { t: Phaser.GameObjects.Text | null } = { t: null };
  const drawChrome = (pocket: number): void => {
    destroyAll(chrome);
    const o: { destroy(): void }[] = [];
    o.push(background(scene, 0xe8a058, 0xf0b870));
    // La mochila (dibujada) y el nombre del bolsillo con sus flechas.
    const bag = scene.add.graphics().setDepth(MENU_DEPTH).setScrollFactor(0);
    bag.fillStyle(0x7a4a28).fillRoundedRect(18, 32, 52, 56, 8);
    bag.fillStyle(0xc87838).fillRoundedRect(21, 35, 46, 50, 6);
    bag.fillStyle(0x7a4a28).fillRect(30, 26, 28, 8);
    bag.fillStyle(0xf8d878).fillCircle(44, 58, 5);
    o.push(bag);
    o.push(frame(scene, 4, 92, 80, 22), text(scene, 44, 98, POCKETS[pocket]?.name ?? '', FONT, MENU_DEPTH + 2).setOrigin(0.5, 0));
    o.push(lightText(scene, 2, 97, '◀', 9), lightText(scene, 80, 97, '▶', 9));
    POCKETS.forEach((_, i) => {
      const dot = scene.add.graphics().setDepth(MENU_DEPTH + 1).setScrollFactor(0);
      dot.fillStyle(i === pocket ? 0xf85838 : 0xf8f8f8).fillCircle(24 + i * 10, 20, 3);
      o.push(dot);
    });
    o.push(frame(scene, 88, 2, 150, 112));
    o.push(frame(scene, 2, 116, 236, 42));
    const desc = text(scene, 10, 121, '', { ...FONT, wordWrap: { width: 222 }, lineSpacing: 2 }, MENU_DEPTH + 2);
    descRef.t = desc;
    o.push(desc);
    chrome = o;
  };
  try {
    for (;;) {
      const player = ctx.app.queries.player();
      if (!player) return false;
      const pocket = remembered.pocket;
      const pocketId = POCKETS[pocket]?.id ?? 'items';
      drawChrome(pocket);
      const stacks = player.inventory[pocketId];
      const items = stacks.map((s) => catalog.items.get(s.itemId));
      const labels = [...stacks.map((s, i) => (items[i]?.name ?? String(s.itemId)).toUpperCase()), 'CERRAR MOCHILA'];
      const values = [
        ...stacks.map((s, i) => (pocketId === 'key_items' ? (player.registeredItem === s.itemId ? 'SEL' : '') : items[i]?.pocket === 'tm_hm' && String(s.itemId).startsWith('hm') ? '' : `×${s.quantity}`)),
        '',
      ];
      const picked = await pickFromList(ctx, labels, {
        x: 88, y: 4, width: 150, visibleRows: 7, rowHeight: 15, bare: true, sideExits: true, values,
        initial: remembered.index[pocket] ?? 0,
        onMove: (i) => descRef.t?.setText(i < stacks.length ? items[i]?.description ?? '' : 'Cierra la mochila.'),
      });
      if (picked === 'left' || picked === 'right') {
        remembered.pocket = (pocket + (picked === 'left' ? POCKETS.length - 1 : 1)) % POCKETS.length;
        ctx.sound('select');
        continue;
      }
      if (picked < 0 || picked >= stacks.length) return false;
      remembered.index[pocket] = picked;
      const stack = stacks[picked];
      const item = items[picked];
      if (!stack || !item) continue;
      const usable = item.usage === 'field' || item.usage === 'both';
      const actions: ('use' | 'register' | 'toss' | 'cancel')[] = [];
      if (usable) actions.push('use');
      if (pocketId === 'key_items' && usable) actions.push('register');
      if (pocketId !== 'key_items' && pocketId !== 'tm_hm') actions.push('toss');
      actions.push('cancel');
      descRef.t?.setText(`${item.name.toUpperCase()} seleccionado.`);
      const action = actions[await pickOption(ctx, actions.map((a) => ({ use: 'USAR', register: 'REGISTRAR', toss: 'TIRAR', cancel: 'CANCELAR' })[a]), 160, 116 - actions.length * 14 - 10)];
      if (!action || action === 'cancel') continue;
      if (action === 'register') {
        await ctx.app.commands.dispatch({ type: 'item.register', itemId: stack.itemId });
        continue;
      }
      if (action === 'toss') {
        await tossItem(ctx, item, stack.quantity);
        continue;
      }
      destroyAll(chrome);
      chrome = [];
      const closed = await useItem(ctx, item);
      if (closed) return true;
    }
  } finally {
    destroyAll(chrome);
  }
};

const tossItem = async (ctx: MenuContext, item: Item, owned: number): Promise<void> => {
  let quantity = 1;
  if (owned > 1) {
    const counter = text(ctx.scene, 200, 100, '', FONT, MENU_DEPTH + 45);
    const box = [ctx.scene.add.graphics()];
    box[0]?.setDepth(MENU_DEPTH + 44).setScrollFactor(0).fillStyle(0x4a5a8a).fillRoundedRect(186, 94, 48, 20, 3).fillStyle(0xf8f8f8).fillRect(189, 97, 42, 14);
    try {
      for (;;) {
        counter.setText(`×${String(quantity).padStart(2, '0')}`);
        const b = await ctx.input.next();
        if (b === 'up') quantity = quantity >= owned ? 1 : quantity + 1;
        else if (b === 'down') quantity = quantity <= 1 ? owned : quantity - 1;
        else if (b === 'right') quantity = Math.min(owned, quantity + 10);
        else if (b === 'left') quantity = Math.max(1, quantity - 10);
        else if (b === 'b') return;
        else if (b === 'a') break;
      }
    } finally {
      counter.destroy();
      destroyAll(box);
    }
  }
  const name = item.name.toUpperCase();
  if (!(await ctx.say(`¿Tirar ${quantity} ${name}?`, true))) return;
  const result = await ctx.app.commands.dispatch({ type: 'item.toss', itemId: item.id, quantity });
  await ctx.say(result.ok ? `Has tirado ${quantity} ${name}.` : result.error.message);
};

/** Mensaje tras usar un objeto en un Pokémon (según lo que ha cambiado). */
const resultMessage = (ctx: MenuContext, item: Item, before: PokemonData | undefined, after: PokemonData | undefined): string => {
  if (!before || !after) return `Has usado ${item.name.toUpperCase()}.`;
  const name = monName(ctx.catalog, after);
  if (before.currentHp === 0 && after.currentHp > 0) return `${name} se ha recuperado.`;
  if (after.currentHp > before.currentHp) return `${name} ha recuperado ${after.currentHp - before.currentHp} PS.`;
  if (before.status.kind !== 'none' && after.status.kind === 'none') return `${name} se ha curado.`;
  if (after.level > before.level) return `${name} ha subido al nivel ${after.level}.`;
  const pp = (p: PokemonData) => p.moves.reduce((n, m) => n + m.pp, 0);
  if (pp(after) > pp(before)) return `Se han recuperado los PP de ${name}.`;
  return `Has usado ${item.name.toUpperCase()}.`;
};

/** Usar un objeto desde la mochila. Devuelve true si hay que cerrar el menú. */
const useItem = async (ctx: MenuContext, item: Item): Promise<boolean> => {
  const { catalog } = ctx;
  if (NO_TARGET.has(item.effect.kind)) {
    const result = await ctx.inWorld(() => ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: null }));
    if (result.ok) return true;
    await ctx.say(result.error.message);
    return false;
  }
  const teach = item.effect.kind === 'teach_move' ? item.effect.moveId : null;
  const party = ctx.app.queries.player()?.party ?? [];
  const index = await choosePartyMon(ctx, {
    prompt: teach ? `¿A quién enseñar ${catalog.moves.get(teach as never)?.name.toUpperCase() ?? teach}?` : '¿En qué POKéMON?',
    ...(teach
      ? {
          tag: (p: PokemonData) => {
            if (p.moves.some((m) => m.moveId === teach)) return { label: 'APRENDIDO', ok: false };
            const able = catalog.species.get(p.speciesId)?.teachableMoves?.includes(teach as never) ?? false;
            return able ? { label: 'APTO', ok: true } : { label: 'NO APTO', ok: false };
          },
        }
      : {}),
  });
  const mon = party[index];
  if (index < 0 || !mon) return false;
  let forgetMoveIndex: number | null = null;
  let moveIndex: number | null = null;
  if (teach && mon.moves.length >= 4) {
    const moveName = catalog.moves.get(teach as never)?.name.toUpperCase() ?? teach;
    if (!(await ctx.say(`${monName(catalog, mon)} quiere aprender ${moveName}, pero ya conoce cuatro movimientos. ¿Olvidar uno para aprender ${moveName}?`, true))) return false;
    const names = mon.moves.map((m) => catalog.moves.get(m.moveId)?.name.toUpperCase() ?? String(m.moveId));
    forgetMoveIndex = await pickOption(ctx, names, 120, 40);
    if (forgetMoveIndex < 0) return false;
  }
  if ((item.effect.kind === 'restore_pp' && !item.effect.allMoves) || item.effect.kind === 'pp_up') {
    const names = mon.moves.map((m) => `${catalog.moves.get(m.moveId)?.name.toUpperCase() ?? String(m.moveId)}`);
    moveIndex = await pickOption(ctx, names, 120, 40);
    if (moveIndex < 0) return false;
  }
  const result = await ctx.inWorld(() =>
    ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: mon.uid, forgetMoveIndex, moveIndex }),
  );
  if (!result.ok) {
    await ctx.say(result.error.code === 'item.no_effect' ? 'No tendría ningún efecto.' : result.error.message);
    return false;
  }
  const after = ctx.app.queries.player()?.party.find((p) => p.uid === mon.uid);
  if (teach) await ctx.say(`${monName(catalog, mon)} ha aprendido ${catalog.moves.get(teach as never)?.name.toUpperCase() ?? teach}.`);
  else await ctx.say(resultMessage(ctx, item, mon, after));
  return false;
};

