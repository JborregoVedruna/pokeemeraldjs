import type Phaser from 'phaser';
import { BAG_SORTS, errorText, isMailItem, text as tr, type BagSort, type InventoryData, type Item, type ItemId, type MartSellController, type Pocket } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { ScrollArrow } from '../gba/ScrollArrow';
import { runCase, type CaseMode, setAsideCasePlaces } from './CaseScreen';
import { runGbaGridMenu, runGbaMenu, runYesNo } from './GbaMenu';
import { giveItem, sellItem, useFromBag } from './itemFlows';
import { ListCursor } from './ListCursor';
import { drawMoveInfo, loadMoveInfo, moveInfoOf, padded, type MoveInfo } from './moveInfo';
import { askQuantity } from './quantity';
import { Curtain, Wobble, everyFrame } from './screenFx';
import { MENU_DEPTH, destroyAll, type MenuContext } from './ui';

/** Bolsillos en el orden de la mochila (POCKET_*) y su imagen de la mochila (sBagSpriteAnimTable). */
const POCKETS: readonly { readonly id: keyof InventoryData; readonly frame: number }[] = [
  { id: 'items', frame: 1 },
  { id: 'poke_balls', frame: 3 },
  { id: 'tm_hm', frame: 4 },
  { id: 'berries', frame: 5 },
  { id: 'key_items', frame: 2 },
];
const POCKET_NAMES = ['bag.pocket_items', 'bag.pocket_poke_balls', 'bag.pocket_tm_hm', 'bag.pocket_berries', 'bag.pocket_key_items'];
const DATA_KEY = 'bag:data';
const VISIBLE = 8;
/** ITEMMENU_SWAP_LINE_LENGTH: los trozos de la línea que marca adónde va el objeto que se mueve. */
const SWAP_LINE = 8;

interface BagColors {
  readonly normal: TextColors;
  readonly pocketName: TextColors;
  readonly grayCursor: TextColors;
}

/** Los colores de la Mochila de la Pirámide (sTextColors: el texto normal de las ventanas). */
const PYRAMID_COLORS: BagColors = { normal: TEXT_COLORS.dark, pocketName: TEXT_COLORS.dark, grayCursor: TEXT_COLORS.gray };

/** Mover un objeto con SELECT: el hueco de donde sale; la línea marca delante de cuál iría. */
interface Swap {
  readonly from: number;
}

/** `blender`: ITEMMENULOCATION_BERRY_BLENDER_CRUSH (solo BAYAS, sin salir, CONFIRMAR / VER ETIQUETA / CANCELAR). */
/** `toss`: PYRAMIDBAG_LOC_CHOOSE_TOSS (la Mochila de la Pirámide, solo para tirar). */
type Mode = CaseMode | 'toss' | 'favor_lady' | 'quiz_lady' | 'apprentice';

/** Qué acciones ofrece el menú contextual de cada bolsillo (sContextMenuItems_*); null es ACTION_DUMMY. */
type Action = 'use' | 'open' | 'check' | 'walk' | 'give' | 'toss' | 'register' | 'deselect' | 'cancel' | 'check_tag';

/** Dónde se quedó la mochila (gBagPosition): el bolsillo y, en cada uno, la primera fila a la vista y la del cursor. */
export interface BagPosition { pocket: number; readonly cursors: { top: number; line: number }[] }

/** Una mochila que aún no se ha abierto. */
export const newBagPosition = (): BagPosition => ({ pocket: 0, cursors: POCKETS.map(() => ({ top: 0, line: 0 })) });

/** La de toda la partida —se recuerda entre el campo, el combate, la tienda…— y la de la Mochila de la Pirámide. */
let position = newBagPosition();
let pyramidPosition = newBagPosition();

/** ResetBagScrollPositions: al volver a la portada se olvida. */
export const resetBagPosition = (): void => {
  position = newBagPosition();
  pyramidPosition = newBagPosition();
};

/**
 * Mochila del original (item_menu.c): el fondo, la mochila que cambia según el bolsillo, el nombre del bolsillo
 * con sus cuadros y flechas, la lista (fuente estrecha, ×cantidad) con sus flechas de desplazamiento, el icono del
 * objeto y su descripción. Con A, el menú contextual del bolsillo (USAR, DAR, TIRAR, REGISTRAR, CANCELAR).
 */
class BagView {
  private objects: { destroy(): void }[] = [];
  private list: { destroy(): void }[] = [];
  private desc: { destroy(): void }[] = [];
  private bag: Phaser.GameObjects.Image | null = null;
  private icon: Phaser.GameObjects.Image | null = null;
  private cursor: GbaText | null = null;
  private arrows: { up: ScrollArrow; down: ScrollArrow } | null = null;
  private side: ScrollArrow[] = [];
  private pocketName: GbaText | null = null;
  private wobble: Wobble | null = null;
  private leaveHelp: (() => void) | null = null;
  readonly gender: 'male' | 'female';

  /**
   * @param pyramid El modo de nivel, si es la Mochila de la Pirámide (battle_pyramid_bag.c).
   * @param pockets Los bolsillos que se ven, por su sitio en POCKETS.
   */
  constructor(private readonly ctx: MenuContext, private readonly pyramid: number | null, private readonly pockets: readonly number[]) {
    this.gender = ctx.app.queries.player()?.gender === 'female' ? 'female' : 'male';
  }

  /** Los colores de la letra: los de la mochila del jugador o los de la Pirámide. */
  get colors(): BagColors {
    if (this.pyramid !== null) return PYRAMID_COLORS;
    const data = this.ctx.scene.cache.json.get(DATA_KEY) as { colors: Record<string, BagColors> } | undefined;
    return data?.colors[this.gender] ?? { normal: TEXT_COLORS.dark, pocketName: TEXT_COLORS.dark, grayCursor: TEXT_COLORS.gray };
  }

  /** Carga los dibujos de la mochila y de esos objetos. */
  async load(items: readonly (Item | undefined)[]): Promise<void> {
    const { scene } = this.ctx;
    await loadMoveInfo(this.ctx);
    await this.ctx.load(() => {
      const names = this.pyramid !== null ? ['bg_pyramid', `bag_pyramid_${this.pyramid}`] : [`bg_${this.gender}`, `list_row_${this.gender}`];
      for (const name of [...names, `pocket_square_${this.gender}`, 'hm', 'swap_line'])
        if (!scene.textures.exists(`bag:${name}`)) scene.load.image(`bag:${name}`, this.ctx.asset(`bag/${name}.png`));
      if (!scene.textures.exists(`bag:bag_${this.gender}`)) scene.load.spritesheet(`bag:bag_${this.gender}`, this.ctx.asset(`bag/bag_${this.gender}.png`), { frameWidth: 64, frameHeight: 64 });
      if (!scene.textures.exists('bag:rotating_ball')) scene.load.image('bag:rotating_ball', this.ctx.asset('bag/rotating_ball.png'));
      if (!scene.textures.exists('items:return')) scene.load.image('items:return', this.ctx.asset('items/return_to_field_arrow.png'));
      for (const item of items) if (item?.icon && !scene.textures.exists(`items:${item.icon}`)) scene.load.image(`items:${item.icon}`, this.ctx.asset(item.icon));
    });
    const squares = scene.textures.get(`bag:pocket_square_${this.gender}`);
    if (!squares.has('other')) {
      squares.add('other', 0, 0, 0, 8, 8);
      squares.add('current', 0, 8, 0, 8, 8);
    }
    const line = scene.textures.get('bag:swap_line');
    if (!line.has('tip')) {
      line.add('tip', 0, 0, 0, 16, 16);
      line.add('line', 0, 0, 16, 16, 16);
    }
    const rows = this.pyramid === null ? scene.textures.get(`bag:list_row_${this.gender}`) : null;
    if (rows && !rows.has('empty')) rows.add('empty', 0, 0, 0, 8, 8);
  }

  /** El fondo, la mochila, el nombre del bolsillo, sus cuadros y las flechas para cambiarlo. */
  drawChrome(pocket: number): void {
    const { scene } = this.ctx;
    this.leaveHelp ??= this.ctx.help('bag');
    this.wobble?.stop();
    destroyAll(this.objects);
    this.objects = [];
    const o = this.objects;
    if (this.pyramid !== null) {
      o.push(scene.add.image(0, 0, 'bag:bg_pyramid').setOrigin(0).setDepth(MENU_DEPTH).setScrollFactor(0));
      this.bag = scene.add.image(68, 56, `bag:bag_pyramid_${this.pyramid}`).setDepth(MENU_DEPTH + 2).setScrollFactor(0);
      this.wobble = new Wobble(scene, this.bag);
      o.push(this.bag);
      return;
    }
    o.push(scene.add.image(0, 0, `bag:bg_${this.gender}`).setOrigin(0).setDepth(MENU_DEPTH).setScrollFactor(0));
    this.bag = scene.add.image(68, 66, `bag:bag_${this.gender}`, POCKETS[pocket]?.frame ?? 0).setDepth(MENU_DEPTH + 2).setScrollFactor(0);
    this.wobble = new Wobble(scene, this.bag);
    o.push(this.bag);
    // PrintPocketNames: centrado en 64 px de la ventana 4,1.
    const name = new GbaText(scene, 0, 8 + 1, tr(POCKET_NAMES[pocket] ?? ''), { colors: this.colors.pocketName }).setDepth(MENU_DEPTH + 3).setScrollFactor(0);
    name.setX(32 + Math.floor((64 - name.width) / 2));
    this.pocketName = name;
    o.push(name);
    // Los cuadros, uno por bolsillo, en el centro de los cinco sitios que trae pintados el fondo; los que sobran se tapan con lo que hay al lado.
    const first = Math.floor((POCKETS.length - this.pockets.length) / 2);
    POCKETS.forEach((_, i) => {
      const p = this.pockets[i - first];
      const x = (5 + i) * 8;
      const square = p === undefined
        ? scene.add.image(x - 80, 0, `bag:bg_${this.gender}`).setCrop(80, 24, 8, 8)
        : scene.add.image(x, 24, `bag:pocket_square_${this.gender}`, p === pocket ? 'current' : 'other');
      o.push(square.setOrigin(0).setDepth(MENU_DEPTH + 1).setScrollFactor(0));
    });
    if (this.pockets.length < 2) return;
    this.side = [new ScrollArrow(scene, 28, 16, 'left', MENU_DEPTH + 4), new ScrollArrow(scene, 100, 16, 'right', MENU_DEPTH + 4)];
    o.push(...this.side);
  }

  /** Las flechas de los bolsillos se esconden al mover un objeto y con un menú abierto. */
  showSideArrows(visible: boolean): void {
    for (const a of this.side) a.setVisible(visible);
  }

  /**
   * SwitchBagPocket: la mochila cerrada cae 5 px y se abre en el bolsillo nuevo, la bola gira media vuelta, el nombre pasa
   * de lado y la lista vuelve fila a fila (16 fotogramas).
   */
  async switchPocket(from: number, to: number, direction: 'left' | 'right'): Promise<void> {
    const { scene } = this.ctx;
    this.drawChrome(to);
    destroyAll(this.list);
    this.list = [];
    destroyAll(this.desc);
    this.desc = [];
    this.arrows?.up.setVisible(false);
    this.arrows?.down.setVisible(false);
    this.showSideArrows(false);
    this.pocketName?.setVisible(false);
    const names = [from, to].map((p) => tr(POCKET_NAMES[p] ?? ''));
    if (direction === 'left') names.reverse();
    const labels = names.map((n) => new GbaText(scene, 0, 9, n, { colors: this.colors.pocketName }).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
    const mask = scene.make.graphics({}, false).fillStyle(0xffffff).fillRect(32, 8, 64, 16);
    const clip = mask.createGeometryMask();
    for (const l of labels) l.setMask(clip);
    const slide = (offset: number): void => labels.forEach((l, i) => l.setX(32 + i * 64 - offset + Math.floor((64 - l.width) / 2)));
    const rows = Array.from({ length: 16 }, (_, row) =>
      scene.add.tileSprite(14 * 8, (row + 2) * 8, 15 * 8, 8, `bag:list_row_${this.gender}`, 'empty').setOrigin(0).setDepth(MENU_DEPTH + 1).setScrollFactor(0));
    const ball = scene.add.image(16, 16, 'bag:rotating_ball').setDepth(MENU_DEPTH + 3).setScrollFactor(0);
    const bag = this.bag;
    bag?.setFrame(0).setY(66 - 5);
    slide(direction === 'right' ? 0 : 64);
    let frame = 0;
    await everyFrame(scene, () => {
      frame++;
      rows[frame - 1]?.setVisible(false);
      const moved = Math.floor(frame / 2) * 8;
      slide(direction === 'right' ? moved : 64 - moved);
      ball.setAngle(((direction === 'right' ? 1 : -1) * frame * 8 * 360) / 256);
      if (frame <= 5) bag?.setY(66 - 5 + frame);
      else if (frame === 6) bag?.setFrame(POCKETS[to]?.frame ?? 0);
      return frame >= 16;
    }).done;
    destroyAll([...rows, ...labels, ball, mask]);
    this.pocketName?.setVisible(true);
    this.showSideArrows(true);
  }

  /** PrintTMHMMoveData: en lugar de la descripción, el tipo, la potencia, la precisión y los PP del movimiento. */
  showMachine(info: MoveInfo): void {
    destroyAll(this.desc.splice(this.icon ? 1 : 0));
    this.desc.push(...drawMoveInfo(this.ctx, info, 8, 13 * 8, MENU_DEPTH + 3));
  }

  /** La lista (ventana 14,2 de 15×16): nombre desde x=8, "×cantidad" alineada a 119; la última fila es CERRAR MOCHILA. */
  drawList(labels: readonly string[], quantities: readonly string[], top: number, selected: number, extra: readonly ('hm' | 'registered' | null)[] = [], swap: Swap | null = null): void {
    const { scene } = this.ctx;
    destroyAll(this.list);
    this.list = [];
    const x0 = 14 * 8;
    const y0 = 2 * 8;
    for (let row = 0; row < VISIBLE; row++) {
      const k = top + row;
      if (k >= labels.length) break;
      const y = y0 + 1 + row * 16;
      if (extra[k] === 'hm') this.list.push(scene.add.image(x0 + 8, y - 1, 'bag:hm').setOrigin(0).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
      this.list.push(new GbaText(scene, x0 + 8, y, labels[k] ?? '', { font: 'narrow', colors: this.colors.normal }).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
      const q = quantities[k];
      if (q) {
        const t = new GbaText(scene, 0, y, q, { font: 'narrow', colors: this.colors.normal }).setDepth(MENU_DEPTH + 3).setScrollFactor(0);
        t.setX(x0 + 119 - t.width);
        this.list.push(t);
      } else if (extra[k] === 'registered') {
        this.list.push(new GbaText(scene, x0 + 96, y, tr('bag.registered'), { font: 'small', colors: this.colors.normal }).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
      }
    }
    // Al mover un objeto: el cursor gris se queda en él y la línea va delante de la fila elegida (UpdateSwapLineSpritesPos).
    const cursorRow = (swap ? swap.from : selected) - top;
    if (cursorRow >= 0 && cursorRow < VISIBLE) {
      this.cursor = new GbaText(scene, x0, y0 + 1 + cursorRow * 16, tr('gText_SelectorArrow2'), { colors: swap ? this.colors.grayCursor : this.colors.normal }).setDepth(MENU_DEPTH + 4).setScrollFactor(0);
      this.list.push(this.cursor);
    }
    if (swap) {
      const y = 1 + (selected - top + 1) * 16;
      for (let i = 0; i < SWAP_LINE; i++) {
        const x = i * 16 + 120 - (i === SWAP_LINE - 1 ? 8 : 0);
        this.list.push(scene.add.image(x, y, 'bag:swap_line', i === 0 ? 'tip' : 'line').setDepth(MENU_DEPTH + 5).setScrollFactor(0));
      }
    }
    // CreatePocketScrollArrowPair: x=172, arriba en 12 y abajo en 148.
    if (!this.arrows) this.arrows = { up: new ScrollArrow(scene, 172, 12, 'up', MENU_DEPTH + 4), down: new ScrollArrow(scene, 172, 148, 'down', MENU_DEPTH + 4) };
    this.arrows.up.setVisible(top > 0);
    this.arrows.down.setVisible(top + VISIBLE < labels.length);
  }

  /** Icono del objeto (AddBagItemIconSprite: sprite de 32×32 en 24,88 con el icono de 24×24 arriba a la izquierda) y descripción en la ventana 0,13 (x=3, y=1). */
  describe(item: Item | null, text: string, keepIcon = false): void {
    const { scene } = this.ctx;
    if (keepIcon && this.icon) {
      destroyAll(this.desc.splice(1));
      this.desc.push(this.descriptionText(text));
      return;
    }
    destroyAll(this.desc);
    this.desc = [];
    this.icon = null;
    const key = item?.icon ? `items:${item.icon}` : 'items:return';
    if (scene.textures.exists(key)) {
      this.icon = scene.add.image(20, 84, key).setDepth(MENU_DEPTH + 3).setScrollFactor(0);
      this.desc.push(this.icon);
    }
    this.desc.push(this.descriptionText(text));
  }

  /** El texto de abajo a la izquierda, con la descripción. */
  private descriptionText(text: string): GbaText {
    return new GbaText(this.ctx.scene, 3, 13 * 8 + (this.pyramid !== null ? 0 : 1), text, { colors: this.colors.normal, wrapWidth: 14 * 8 - 6 }).setDepth(MENU_DEPTH + 3).setScrollFactor(0);
  }

  /** El cursor en gris mientras hay un menú abierto (BagMenu_PrintCursor con COLORID_GRAY_CURSOR). */
  grayCursor(): void {
    this.cursor?.setColors(this.colors.grayCursor);
  }

  /** ShakeBagSprite: la mochila se balancea al mover el cursor. */
  shake(): void {
    this.wobble?.start();
  }

  /** Quita todo lo dibujado. */
  clear(): void {
    this.leaveHelp?.();
    this.leaveHelp = null;
    this.wobble?.stop();
    destroyAll(this.desc);
    destroyAll(this.list);
    destroyAll(this.objects);
    this.arrows?.up.destroy();
    this.arrows?.down.destroy();
    this.arrows = null;
    this.desc = [];
    this.list = [];
    this.objects = [];
  }
}

/** Nombre de la fila (GetItemNameFromPocket): MT y MO con su número y su movimiento, bayas con el suyo. */
const rowLabel = (ctx: MenuContext, item: Item | undefined, itemId: string): string => {
  const name = item?.name ?? itemId;
  const number = item?.number ?? 0;
  if (item?.effect.kind === 'teach_move') {
    const move = ctx.catalog.moves.get(item.effect.moveId as never)?.name ?? name;
    const hm = itemId.startsWith('hm_');
    return tr(hm ? 'gText_NumberItem_HM' : 'gText_NumberItem_TMBerry', { STR_VAR_1: hm ? String(number) : String(number).padStart(2, '0'), STR_VAR_2: move });
  }
  if (item?.pocket === 'berries') return tr('gText_NumberItem_TMBerry', { STR_VAR_1: String(number).padStart(2, '0'), STR_VAR_2: name });
  return name;
};

/** START: cómo se ordena el bolsillo (AddBagSortSubMenu) y el aviso. */
const SORT_ACTION: Readonly<Record<BagSort, string>> = { name: 'bag.sort_name', type: 'bag.sort_type', amount: 'bag.sort_amount', index: 'bag.sort_index' };
const SORTED_BY: Readonly<Record<BagSort, string>> = { name: 'bag.sorted_name', type: 'bag.sorted_type', amount: 'bag.sorted_amount', index: 'bag.sorted_index' };
/** Pregunta cómo ordenar el bolsillo y lo ordena. */
const sortPocket = async (ctx: MenuContext, view: BagView, pocket: keyof InventoryData): Promise<void> => {
  const options = BAG_SORTS[pocket];
  view.describe(null, tr('item_menu.sText_SortItemsHow'), true);
  view.showSideArrows(false);
  view.grayCursor();
  const labels = options.map((o) => (o === null ? null : tr(o === 'cancel' ? 'gText_Cancel2' : SORT_ACTION[o])));
  const choice = options.length === 2
    ? await runGbaMenu(ctx, labels.map((l) => l ?? ''), { left: 22, top: 15, width: 7, height: 4, depth: MENU_DEPTH + 30 })
    : await runGbaGridMenu(ctx, labels, { left: 15, top: 15, width: 14, height: 4, columns: 2, columnWidth: 56, depth: MENU_DEPTH + 30 });
  const by = options[choice];
  if (by && by !== 'cancel') {
    await ctx.app.commands.dispatch({ type: 'item.sort', pocket, by });
    ctx.sound('select');
    await ctx.say(tr('item_menu.sText_ItemsSorted', { STR_VAR_1: tr(SORTED_BY[by]) }));
  }
  view.showSideArrows(true);
};

/** Con qué se abre la mochila: por dónde iba, la tienda a la que se vende, el único bolsillo que se ve, sin poder cambiar, y si se cierra fundiendo a negro. */
interface BagOptions { readonly at?: BagPosition; readonly seller?: MartSellController; readonly only?: Pocket; readonly fades?: boolean }

/** Recorre la mochila; en modo `give` devuelve el objeto elegido para dar (o null). */
const runBagScreen = async (ctx: MenuContext, mode: Mode, { at, seller, only, fades }: BagOptions = {}): Promise<string | null | true> => {
  const { catalog } = ctx;
  // En la Pirámide (y al tirar cosas de su mochila), una lista única con sus huecos en vez de los bolsillos.
  const saved = ctx.app.queries.pyramidBag();
  const pyramid = mode === 'toss' || saved.inside;
  const spot = pyramid ? pyramidPosition : at ?? position;
  // Los bolsillos que se abren con un objeto clave no salen; elegido uno solo, tampoco se cambia.
  const cased = new Set(((await ctx.app.queries.gameConfig()).bagCases ?? []).map((c) => c.pocket));
  const visible = POCKETS.flatMap((p, i) => (cased.has(p.id) ? [] : [i]));
  if (only) spot.pocket = Math.max(0, POCKETS.findIndex((p) => p.id === only));
  const pockets = only && cased.has(only) ? [spot.pocket] : visible;
  if (!pockets.includes(spot.pocket)) spot.pocket = pockets[0] ?? 0;
  const view = new BagView(ctx, pyramid ? saved.lvlMode : null, pockets);
  // UpdatePocketItemList: MT, MO y bayas salen siempre por número al abrir la mochila.
  if (!pyramid) for (const p of ['tm_hm', 'berries'] as const) await ctx.app.commands.dispatch({ type: 'item.sort', pocket: p, by: 'index' });
  const allItems = [...catalog.items.values()];
  await view.load(allItems.filter((i) => pyramid ? saved.stacks.some((s) => s.itemId === i.id) : Object.values(ctx.app.queries.player()?.inventory ?? {}).some((p) => (p as readonly { readonly itemId: string }[]).some((s) => s.itemId === i.id))));
  /** El telón: cerrado al dejar paso a otra pantalla (el equipo, un estuche…) y hasta que la mochila vuelve a estar dibujada. */
  let curtain: Curtain | null = null;
  const leave = async (): Promise<void> => {
    curtain ??= new Curtain(ctx);
    await curtain.close();
    view.clear();
    curtain.back();
  };
  try {
    for (;;) {
      const player = ctx.app.queries.player();
      if (!player) return null;
      const pocket = pyramid ? 0 : spot.pocket;
      const pocketId = POCKETS[pocket]?.id ?? 'items';
      const stacks = pyramid ? ctx.app.queries.pyramidBag().stacks.map((s) => ({ itemId: s.itemId as ItemId, quantity: s.quantity })) : player.inventory[pocketId];
      const items = stacks.map((s) => catalog.items.get(s.itemId));
      const labels = [...stacks.map((s, i) => rowLabel(ctx, items[i], String(s.itemId))), tr('gText_CloseBag')];
      const quantities = [...stacks.map((s, i) => (!pyramid && (pocketId === 'key_items' || items[i]?.reusable) ? '' : tr('gText_xVar1', { STR_VAR_1: padded(s.quantity, pyramid ? 2 : 3) }))), ''];
      const extra = [...stacks.map((s) => (String(s.itemId).startsWith('hm') ? 'hm' as const : player.registeredItem === s.itemId ? 'registered' as const : null)), null];
      const place = spot.cursors[pocket] ?? { top: 0, line: 0 };
      const cursor = new ListCursor(labels.length, VISIBLE, place.top, place.line);
      (curtain as Curtain | null)?.front();
      view.drawChrome(pocket);
      let swap: Swap | null = null;
      const show = (): void => {
        view.drawList(labels, quantities, cursor.scroll, cursor.index, extra, swap);
        if (swap) return;
        const item = items[cursor.index] ?? null;
        view.describe(item, item ? item.description : tr('gText_ReturnToVar1', { STR_VAR_1: tr(mode === 'give' ? 'gText_ThePokemonList' : mode === 'sell' ? 'gText_TheShop' : mode === 'battle' ? 'gText_TheBattle' : 'gText_TheField') }));
      };
      show();
      await (curtain as Curtain | null)?.open();
      curtain = null;
      let picked: number | 'left' | 'right' | 'again' | -1 = -1;
      for (;;) {
        const b = await ctx.input.nextRepeating();
        const { index } = cursor;
        if ((b === 'up' || b === 'down') && cursor.move(b === 'down')) {
          ctx.sound('select');
          view.shake();
          show();
        } else if (swap && (b === 'a' || b === 'b' || b === 'select')) {
          // Task_HandleSwappingItemsInput: A o SELECT lo dejan delante de esa fila; B lo deja donde estaba.
          ctx.sound('select');
          const { from }: Swap = swap;
          const cancelled = b === 'b' || index === from || index === from + 1;
          if (!cancelled) await ctx.app.commands.dispatch({ type: 'item.move', pocket: pyramid ? 'pyramid' : pocketId, from, to: index });
          if (from < index) cursor.move(false);
          swap = null;
          picked = 'again';
          break;
        } else if (swap) {
          continue;
        } else if (b === 'select' && index < stacks.length && (mode === 'field' || mode === 'battle' || mode === 'toss') && (pyramid || (pocketId !== 'tm_hm' && pocketId !== 'berries'))) {
          ctx.sound('select');
          swap = { from: index };
          view.describe(null, tr('gText_MoveVar1Where', { STR_VAR_1: items[index]?.name ?? '' }), true);
          view.showSideArrows(false);
          show();
        } else if (b === 'start' && !pyramid && mode !== 'blender') {
          if (stacks.length <= 1) {
            ctx.sound('error');
            await ctx.say(tr('item_menu.sText_NothingToSort'));
          } else {
            ctx.sound('select');
            await sortPocket(ctx, view, pocketId);
          }
          picked = 'again';
          break;
        } else if ((b === 'left' || b === 'right') && !only && !pyramid && pockets.length > 1) {
          // Con un solo bolsillo (la licuadora, elegir una bola…) no se cambia (pocketSwitchDisabled).
          picked = b;
          break;
        } else if (b === 'a') {
          picked = index;
          break;
        } else if (b === 'b') {
          // En la licuadora no se puede salir sin elegir (SE_FAILURE).
          if (mode === 'blender') {
            ctx.sound('error');
            continue;
          }
          ctx.sound('select');
          picked = -1;
          break;
        }
      }
      place.top = cursor.scroll;
      place.line = cursor.row;
      if (picked === 'again') continue;
      if (picked === 'left' || picked === 'right') {
        spot.pocket = pockets[(pockets.indexOf(pocket) + (picked === 'left' ? pockets.length - 1 : 1)) % pockets.length] ?? pocket;
        ctx.sound('select');
        await view.switchPocket(pocket, spot.pocket, picked);
        continue;
      }
      if (mode === 'blender' && picked >= stacks.length) {
        ctx.sound('error');
        continue;
      }
      if (picked < 0 || picked >= stacks.length) {
        if (fades) await leave();
        return null;
      }
      ctx.sound('select');
      const stack = stacks[picked];
      const item = items[picked];
      if (!stack || !item) continue;
      // Un estuche al dar o vender se abre sin más (GoToTMCase_Give, GoToBerryPouch_Sell…).
      if (item.effect.kind === 'case' && mode !== 'field' && mode !== 'battle' && mode !== 'toss') {
        await leave();
        const chosen = await openCase(ctx, item, mode === 'sell' ? 'sell' : 'give', { seller });
        if (chosen === null) continue;
        return chosen;
      }
      view.grayCursor();
      if (mode === 'toss') {
        // sMenuActionIds_ChooseToss: TIRAR / CANCELAR.
        view.describe(item, tr('gText_Var1IsSelected', { STR_VAR_1: item.name }), true);
        const choice = await runGbaMenu(ctx, [tr('gMenuText_Toss'), tr('gText_Cancel2')], { left: 22, top: 15, width: 7, height: 4, depth: MENU_DEPTH + 30, font: 'narrow' });
        if (choice === 0) await tossItem(ctx, view, item, stack.quantity, 2, true);
        continue;
      }
      if (mode === 'battle') {
        // sContextMenuItems_BattleUse (USAR / SALIR, ventana 22,15 de 7×4) o solo SALIR (22,17 de 7×2).
        view.describe(item, tr('gText_Var1IsSelected', { STR_VAR_1: item.name }));
        const usable = item.usage === 'battle' || item.usage === 'both';
        const opens = item.effect.kind === 'case';
        const labels = usable ? [tr(opens ? 'case.open' : 'gMenuText_Use'), tr('gText_Cancel2')] : [tr('gText_Cancel2')];
        const picked = await runGbaMenu(ctx, labels, { left: 22, top: usable ? 15 : 17, width: 7, height: labels.length * 2, depth: MENU_DEPTH + 30 });
        if (!usable || picked !== 0) continue;
        if (!opens) return String(stack.itemId);
        await leave();
        const chosen = await openCase(ctx, item, 'battle');
        if (chosen === null) continue;
        return chosen;
      }
      if (mode === 'blender') {
        // sContextMenuItems_BerryBlenderCrush: CONFIRMAR, VER ETIQUETA, -, CANCELAR.
        view.describe(item, tr('gText_Var1IsSelected', { STR_VAR_1: item.name }));
        const choice = await runGbaGridMenu(ctx, [tr('gMenuText_Confirm'), tr('bag.check_tag'), null, tr('gText_Cancel2')], {
          left: 15, top: 15, width: 14, height: 4, columns: 2, columnWidth: 56, depth: MENU_DEPTH + 30,
        });
        if (choice === 0) return String(stack.itemId);
        if (choice === 1) await ctx.say(item.description);
        continue;
      }
      if (mode === 'favor_lady' || mode === 'quiz_lady' || mode === 'apprentice') {
        // sContextMenuItems_FavorLady (DAR / SALIR), _QuizLady (CONFIRMAR / SALIR) y _Apprentice (MOSTRAR / SALIR); los
        // objetos importantes, solo SALIR.
        view.describe(item, tr('gText_Var1IsSelected', { STR_VAR_1: item.name }));
        const allowed = item.pocket !== 'key_items' && !item.important;
        const action = mode === 'favor_lady' ? tr('gMenuText_Give2') : mode === 'quiz_lady' ? tr('gMenuText_Confirm') : tr('bag.action.show');
        const labels = allowed ? [action, tr('gText_Cancel2')] : [tr('gText_Cancel2')];
        const picked = await runGbaMenu(ctx, labels, { left: 22, top: allowed ? 15 : 17, width: 7, height: labels.length * 2, depth: MENU_DEPTH + 30 });
        if (allowed && picked === 0) return String(stack.itemId);
        continue;
      }
      if (mode === 'sell' && seller) {
        await sellItem(ctx, seller, item, stack.quantity);
        continue;
      }
      if (mode === 'give') {
        if (item.pocket === 'key_items' || item.important) {
          await ctx.say(tr('bag.cant_be_held', { STR_VAR_1: item.name }));
          continue;
        }
        return String(stack.itemId);
      }
      // Menú contextual (OpenContextMenu): "X is selected." en la descripción y la rejilla de acciones.
      const machine = item.effect.kind === 'teach_move' && !pyramid ? moveInfoOf(ctx, item.effect.moveId as never) : null;
      if (machine) view.showMachine(machine);
      else view.describe(item, tr('gText_Var1IsSelected', { STR_VAR_1: item.name }), true);
      view.showSideArrows(false);
      const mailItem = isMailItem((await ctx.app.queries.gameConfig()).mail, String(item.id));
      const riding = player.movementMode === 'mach_bike' || player.movementMode === 'acro_bike';
      const grid: (Action | null)[] =
        // En la Pirámide, USAR, DAR, TIRAR y CANCELAR para todo (sMenuActionIds_Field).
        pyramid ? ['use', 'give', 'toss', 'cancel']
        : pocketId === 'items' ? [mailItem ? 'check' : 'use', 'give', 'toss', 'cancel']
        : pocketId === 'key_items' ? [item.effect.kind === 'case' ? 'open' : item.effect.kind === 'bike' && riding ? 'walk' : 'use', player.registeredItem === stack.itemId ? 'deselect' : 'register', null, 'cancel']
        : pocketId === 'poke_balls' ? ['give', null, 'toss', 'cancel']
        : pocketId === 'tm_hm' ? ['use', 'give', null, 'cancel']
        : ['check_tag', null, 'use', 'give', 'toss', 'cancel'];
      const actionLabel: Record<Action, string> = {
        use: tr('gMenuText_Use'), open: tr('case.open'), check: tr('bag.check'), walk: tr('bag.walk'), give: tr('gMenuText_Give'), toss: tr('gMenuText_Toss'), register: tr('gMenuText_Register'),
        deselect: tr('bag.deselect'), cancel: tr('gText_Cancel2'), check_tag: tr('bag.check_tag'),
      };
      const choice = await runGbaGridMenu(ctx, grid.map((a) => (a ? actionLabel[a] : null)), {
        left: 15, top: grid.length > 4 ? 13 : 15, width: 14, height: grid.length > 4 ? 6 : 4, columns: 2, columnWidth: 56, depth: MENU_DEPTH + 30,
      });
      const action = grid[choice];
      if (!action || action === 'cancel') continue;
      if (action === 'register' || action === 'deselect') {
        await ctx.app.commands.dispatch({ type: 'item.register', itemId: stack.itemId });
        continue;
      }
      if (action === 'toss') {
        await tossItem(ctx, view, item, stack.quantity, pyramid ? 2 : 3, false);
        continue;
      }
      if (action === 'check_tag') {
        await ctx.say(item.description);
        continue;
      }
      if (action === 'give') {
        await giveItem(ctx, item, leave);
        await view.load(allItems.filter((i) => !!i.icon));
        continue;
      }
      if (await useFromBag(ctx, item, leave)) return true;
    }
  } finally {
    view.clear();
    // Lo que venga después sale también del negro.
    void (curtain as Curtain | null)?.open();
  }
};

/**
 * Abre un estuche (el Tubo MT-MO, el Saco Bayas): su pantalla o, si el juego no le ha puesto una, su bolsillo de la mochila. Devuelve lo
 * elegido, `true` si hay que cerrar el menú o null.
 */
export const openCase = async (ctx: MenuContext, item: Item, mode: CaseMode, options: { readonly registered?: boolean; readonly seller?: MartSellController | undefined } = {}): Promise<string | true | null> => {
  const own = (await ctx.app.queries.gameConfig()).bagCases?.find((c) => c.item === String(item.id));
  if (own?.look) return runCase(ctx, item, own.pocket, own.look, mode, options);
  return item.effect.kind === 'case' ? runBagScreen(ctx, mode, { only: item.effect.pocket, ...(options.seller ? { seller: options.seller } : {}) }) : null;
};

/**
 * Mochila desde el menú START. Devuelve true si hay que cerrar el menú (se ha usado algo en el mundo: bici,
 * caña, repelente…).
 */
export const runBag = async (ctx: MenuContext): Promise<boolean> => (await runBagScreen(ctx, 'field')) === true;

/** La mochila en manos de quien la enseña (InitPokedudeBag): sin abrir todavía, ni ella ni sus estuches; las del jugador siguen por donde iban. */
export const runDemoBag = async (ctx: MenuContext): Promise<void> => {
  const restore = setAsideCasePlaces();
  try {
    await runBagScreen(ctx, 'field', { at: newBagPosition(), fades: true });
  } finally {
    restore();
  }
};

/** Lo que devuelve la mochila cuando se abre para elegir: el id del objeto o null. */
const chosenItem = (result: string | true | null): string | null => (typeof result === 'string' ? result : null);

/** Elegir un objeto para dar desde el equipo (CB2_SelectBagItemToGive): su id o null. */
export const chooseItemToGive = async (ctx: MenuContext): Promise<string | null> => chosenItem(await runBagScreen(ctx, 'give'));

/** Mochila para la dama de Lilycove (ITEMMENULOCATION_FAVOR_LADY / _QUIZ_LADY): el id del objeto, o null. */
export const chooseLadyItem = async (ctx: MenuContext, mode: 'favor_lady' | 'quiz_lady' | 'apprentice'): Promise<string | null> => chosenItem(await runBagScreen(ctx, mode));

/** ChooseBerryForMachine (licuadora): la baya elegida del bolsillo BAYAS o de su estuche. */
export const chooseBlenderBerry = async (ctx: MenuContext): Promise<string | null> => {
  const own = (await ctx.app.queries.gameConfig()).bagCases?.find((c) => c.pocket === 'berries');
  const item = own ? ctx.catalog.items.get(own.item as never) : undefined;
  return chosenItem(item ? await openCase(ctx, item, 'blender') : await runBagScreen(ctx, 'blender', { only: 'berries' }));
};

/** ChooseItemsToTossFromPyramidBag. */
export const tossFromPyramidBag = async (ctx: MenuContext): Promise<void> => {
  await runBagScreen(ctx, 'toss');
};

/** Mochila en combate (ITEMMENULOCATION_BATTLE): el id del objeto que se va a usar, o null. `at`: otra que la del jugador (la de una demostración). */
export const chooseBattleItem = async (ctx: MenuContext, at?: BagPosition): Promise<string | null> => chosenItem(await runBagScreen(ctx, 'battle', at ? { at } : {}));

/** CB2_ChooseBall: solo las Poké Balls, para lanzar una a un salvaje ya vencido. */
export const chooseBall = async (ctx: MenuContext): Promise<string | null> => chosenItem(await runBagScreen(ctx, 'battle', { only: 'poke_balls' }));

/** Vender en la tienda (ITEMMENULOCATION_SHOP): el precio, cuántos (ventana 18,11), la confirmación y la venta. */
export const runMartSell = async (ctx: MenuContext, seller: MartSellController): Promise<void> => {
  await runBagScreen(ctx, 'sell', { seller });
};

/** TIRAR (ItemMenu_Toss): cuántos (ventana 24,17 de 5×2, "×01"), confirmación y mensaje. */
const tossItem = async (ctx: MenuContext, view: BagView, item: Item, owned: number, digits: number, pyramid: boolean): Promise<void> => {
  const name = item.name;
  let quantity = 1;
  if (owned > 1) {
    view.describe(item, tr('gText_TossHowManyVar1s', { STR_VAR_1: name }), true);
    const window = new GbaWindow(ctx.scene, { left: 24, top: 17, width: 5, height: 2 }, { depth: MENU_DEPTH + 40 });
    const counter = new GbaText(ctx.scene, 0, 17 * 8 + 1, '', { colors: TEXT_COLORS.dark }).setDepth(MENU_DEPTH + 41).setScrollFactor(0);
    // ×cantidad con ceros delante, centrada en los 40 px de la ventana.
    quantity = await askQuantity(ctx, owned, (n) => {
      const value = tr('gText_xVar1', { STR_VAR_1: String(n).padStart(digits, '0') });
      counter.setText(value).setX(24 * 8 + Math.floor((40 - measureText('normal', value)) / 2));
    });
    destroyAll([window, counter]);
    if (quantity === 0) return;
  }
  view.describe(item, tr('gText_ConfirmTossItems', { STR_VAR_1: name, STR_VAR_2: quantity }), true);
  if (!(await runYesNo(ctx, 24, 15, MENU_DEPTH + 40))) return;
  const result = await ctx.app.commands.dispatch({ type: 'item.toss', itemId: item.id, quantity, pyramid });
  if (!result.ok) {
    await ctx.say(errorText(result.error));
    return;
  }
  // Task_TossItemFromBag: el aviso sale en la descripción y se cierra con A o B.
  view.describe(item, tr('gText_ThrewAwayVar2Var1s', { STR_VAR_1: name, STR_VAR_2: quantity }), true);
  for (;;) {
    const b = await ctx.input.next();
    if (b === 'a' || b === 'b') break;
  }
  ctx.sound('select');
};

