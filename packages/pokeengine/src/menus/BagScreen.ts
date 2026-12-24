import { pokeblockCaseScreen } from './PokeblockCaseScreen';
import Phaser from 'phaser';
import { BAG_SORTS, errorText, isMailItem, text as tr, type BagSort, type InventoryData, type Item, type ItemId, type MartSellController, type PokemonData, featureOn } from '@pokejs/core';
import { GLYPH_BASE, measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { ScrollArrow } from '../gba/ScrollArrow';
import { runGbaGridMenu, runGbaMenu, runYesNo } from './GbaMenu';
import { MoneyBox } from '../overworld/MoneyBox';
import { runFormItem } from './FormItemScreen';
import { askMoveToForget, sayLearned } from './teachMove';
import { choosePartyMon, type PartyStage } from './PartyScreen';
import { MENU_DEPTH, cryIfTransformed, destroyAll, monName, type MenuContext } from './ui';
import { runReadMail } from './MailScreen';
import { giveMailTo } from './mailFlows';
import { askYesNoOnMon } from './itemQuestions';
import { everyFrame, wait } from './screenFx';

/** Bolsillos en el orden de la mochila (POCKET_*) y su imagen de la mochila (sBagSpriteAnimTable). */
const POCKETS: readonly { readonly id: keyof InventoryData; readonly frame: number }[] = [
  { id: 'items', frame: 1 },
  { id: 'poke_balls', frame: 3 },
  { id: 'tm_hm', frame: 4 },
  { id: 'berries', frame: 5 },
  { id: 'key_items', frame: 2 },
];
const POCKET_NAMES = ['bag.pocket_items', 'bag.pocket_poke_balls', 'bag.pocket_tm_hm', 'bag.pocket_berries', 'bag.pocket_key_items'];
/** Objetos que se usan sin elegir Pokémon (y fuera del menú). */
const NO_TARGET = new Set(['escape', 'fishing', 'bike', 'itemfinder', 'vs_seeker', 'honey', 'field_script']);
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

/** Los datos de la MT elegida (PrintTMHMMoveData). */
interface MachineInfo {
  readonly type: string;
  readonly power: number;
  readonly accuracy: number | null;
  readonly pp: number;
}

/** `blender`: ITEMMENULOCATION_BERRY_BLENDER_CRUSH (solo BAYAS, sin salir, CONFIRMAR / VER ETIQUETA / CANCELAR). */
/** `toss`: PYRAMIDBAG_LOC_CHOOSE_TOSS (la Mochila de la Pirámide, solo para tirar). */
type Mode = 'toss' | 'field' | 'give' | 'sell' | 'battle' | 'favor_lady' | 'quiz_lady' | 'apprentice' | 'blender';

/** Qué acciones ofrece el menú contextual de cada bolsillo (sContextMenuItems_*); null es ACTION_DUMMY. */
type Action = 'use' | 'check' | 'walk' | 'give' | 'toss' | 'register' | 'deselect' | 'cancel' | 'check_tag';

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
  readonly gender: 'male' | 'female';

  /** `pyramid`: el modo de nivel, si es la Mochila de la Pirámide (battle_pyramid_bag.c). */
  constructor(private readonly ctx: MenuContext, private readonly pyramid: number | null) {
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
    await this.ctx.load(() => {
      if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, this.ctx.asset('../data/bag.json'));
      const names = this.pyramid !== null ? ['bg_pyramid', `bag_pyramid_${this.pyramid}`] : [`bg_${this.gender}`, `list_row_${this.gender}`];
      for (const name of [...names, `pocket_square_${this.gender}`, 'hm', 'swap_line', 'info_labels', 'info_types'])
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
    const types = scene.textures.get('bag:info_types');
    if (!types.has('0')) for (let i = 0; i * 12 < types.getSourceImage().height; i++) types.add(String(i), 0, 0, i * 12, 32, 12);
  }

  /** El fondo, la mochila, el nombre del bolsillo, sus cuadros y las flechas para cambiarlo. */
  drawChrome(pocket: number): void {
    const { scene } = this.ctx;
    destroyAll(this.objects);
    this.objects = [];
    const o = this.objects;
    if (this.pyramid !== null) {
      o.push(scene.add.image(0, 0, 'bag:bg_pyramid').setOrigin(0).setDepth(MENU_DEPTH).setScrollFactor(0));
      this.bag = scene.add.image(68, 56, `bag:bag_pyramid_${this.pyramid}`).setDepth(MENU_DEPTH + 2).setScrollFactor(0);
      o.push(this.bag);
      return;
    }
    o.push(scene.add.image(0, 0, `bag:bg_${this.gender}`).setOrigin(0).setDepth(MENU_DEPTH).setScrollFactor(0));
    this.bag = scene.add.image(68, 66, `bag:bag_${this.gender}`, POCKETS[pocket]?.frame ?? 0).setDepth(MENU_DEPTH + 2).setScrollFactor(0);
    o.push(this.bag);
    // PrintPocketNames: centrado en 64 px de la ventana 4,1.
    const name = new GbaText(scene, 0, 8 + 1, tr(POCKET_NAMES[pocket] ?? ''), { colors: this.colors.pocketName }).setDepth(MENU_DEPTH + 3).setScrollFactor(0);
    name.setX(32 + Math.floor((64 - name.width) / 2));
    this.pocketName = name;
    o.push(name);
    POCKETS.forEach((_, i) => o.push(scene.add.image((i + 5) * 8, 24, `bag:pocket_square_${this.gender}`, i === pocket ? 'current' : 'other').setOrigin(0).setDepth(MENU_DEPTH + 1).setScrollFactor(0)));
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
  showMachine(info: MachineInfo): void {
    const { scene } = this.ctx;
    destroyAll(this.desc.splice(this.icon ? 1 : 0));
    const data = this.ctx.scene.cache.json.get(DATA_KEY) as { info: { types: string[]; colors: TextColors } };
    const at = (o: Phaser.GameObjects.Image): void => void this.desc.push(o.setOrigin(0).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
    at(scene.add.image(8, 13 * 8, 'bag:info_labels'));
    const type = Math.max(0, data.info.types.indexOf(info.type));
    at(scene.add.image(7 * 8, 13 * 8, 'bag:info_types', String(type)));
    const value = (n: number | null): string => (n === null ? tr('gText_ThreeDashes') : padded(n, 3));
    [value(info.power <= 1 ? null : info.power), value(info.accuracy || null), value(info.pp)].forEach((v, i) =>
      this.desc.push(new GbaText(scene, 7 * 8 + 7, 13 * 8 + (i + 1) * 12, v, { colors: data.info.colors }).setDepth(MENU_DEPTH + 3).setScrollFactor(0)));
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
    if (!this.bag) return;
    const bag = this.bag;
    this.ctx.scene.tweens.killTweensOf(bag);
    bag.setAngle(0);
    this.ctx.scene.tweens.chain({
      targets: bag,
      tweens: [
        { angle: 5.6, duration: 33 },
        { angle: -5.6, duration: 67 },
        { angle: 5.6, duration: 67 },
        { angle: 0, duration: 33 },
      ],
    });
  }

  /** Quita todo lo dibujado. */
  clear(): void {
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

/** Número con el hueco del original a la izquierda (STR_CONV_MODE_RIGHT_ALIGN). */
const padded = (n: number, digits: number): string => String(n).padStart(digits, String.fromCodePoint(GLYPH_BASE + 0x77));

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

/** Recorre la mochila; en modo `give` devuelve el objeto elegido para dar (o null). */
const runBagScreen = async (ctx: MenuContext, mode: Mode, remembered: { pocket: number; index: number[]; top: number[]; /** Sin cambiar de bolsillo. */ locked?: boolean }, seller?: MartSellController): Promise<string | null | true> => {
  const { catalog } = ctx;
  // En la Pirámide (y al tirar cosas de su mochila), una lista única con sus huecos en vez de los bolsillos.
  const saved = ctx.app.queries.pyramidBag();
  const pyramid = mode === 'toss' || saved.inside;
  const view = new BagView(ctx, pyramid ? saved.lvlMode : null);
  // UpdatePocketItemList: MT, MO y bayas salen siempre por número al abrir la mochila.
  if (!pyramid) for (const p of ['tm_hm', 'berries'] as const) await ctx.app.commands.dispatch({ type: 'item.sort', pocket: p, by: 'index' });
  const allItems = [...catalog.items.values()];
  await view.load(allItems.filter((i) => pyramid ? saved.stacks.some((s) => s.itemId === i.id) : Object.values(ctx.app.queries.player()?.inventory ?? {}).some((p) => (p as readonly { readonly itemId: string }[]).some((s) => s.itemId === i.id))));
  try {
    for (;;) {
      const player = ctx.app.queries.player();
      if (!player) return null;
      const pocket = pyramid ? 0 : remembered.pocket;
      const pocketId = POCKETS[pocket]?.id ?? 'items';
      const stacks = pyramid ? ctx.app.queries.pyramidBag().stacks.map((s) => ({ itemId: s.itemId as ItemId, quantity: s.quantity })) : player.inventory[pocketId];
      const items = stacks.map((s) => catalog.items.get(s.itemId));
      const labels = [...stacks.map((s, i) => rowLabel(ctx, items[i], String(s.itemId))), tr('gText_CloseBag')];
      const quantities = [...stacks.map((s, i) => (!pyramid && (pocketId === 'key_items' || items[i]?.reusable) ? '' : tr('gText_xVar1', { STR_VAR_1: padded(s.quantity, pyramid ? 2 : 3) }))), ''];
      const extra = [...stacks.map((s) => (String(s.itemId).startsWith('hm') ? 'hm' as const : player.registeredItem === s.itemId ? 'registered' as const : null)), null];
      let index = Math.min(remembered.index[pocket] ?? 0, labels.length - 1);
      let top = Math.min(remembered.top[pocket] ?? 0, Math.max(0, labels.length - VISIBLE));
      view.drawChrome(pocket);
      let swap: Swap | null = null;
      const show = (): void => {
        if (index < top) top = index;
        if (index >= top + VISIBLE) top = index - VISIBLE + 1;
        view.drawList(labels, quantities, top, index, extra, swap);
        if (swap) return;
        const item = items[index] ?? null;
        view.describe(item, item ? item.description : tr('gText_ReturnToVar1', { STR_VAR_1: tr(mode === 'give' ? 'gText_ThePokemonList' : mode === 'sell' ? 'gText_TheShop' : mode === 'battle' ? 'gText_TheBattle' : 'gText_TheField') }));
      };
      show();
      let picked: number | 'left' | 'right' | 'again' | -1 = -1;
      for (;;) {
        const b = await ctx.input.next();
        if (b === 'up' && index > 0) {
          index--;
          ctx.sound('select');
          view.shake();
          show();
        } else if (b === 'down' && index < labels.length - 1) {
          index++;
          ctx.sound('select');
          view.shake();
          show();
        } else if (swap && (b === 'a' || b === 'b' || b === 'select')) {
          // Task_HandleSwappingItemsInput: A o SELECT lo dejan delante de esa fila; B lo deja donde estaba.
          ctx.sound('select');
          const { from }: Swap = swap;
          const cancelled = b === 'b' || index === from || index === from + 1;
          if (!cancelled) await ctx.app.commands.dispatch({ type: 'item.move', pocket: pyramid ? 'pyramid' : pocketId, from, to: index });
          if (from < index) index--;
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
        } else if ((b === 'left' || b === 'right') && mode !== 'blender' && !pyramid && !remembered.locked) {
          // pocketSwitchDisabled en la licuadora.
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
      remembered.index[pocket] = index;
      remembered.top[pocket] = top;
      if (picked === 'again') continue;
      if (picked === 'left' || picked === 'right') {
        remembered.pocket = (pocket + (picked === 'left' ? POCKETS.length - 1 : 1)) % POCKETS.length;
        ctx.sound('select');
        await view.switchPocket(pocket, remembered.pocket, picked);
        continue;
      }
      if (mode === 'blender' && picked >= stacks.length) {
        ctx.sound('error');
        continue;
      }
      if (picked < 0 || picked >= stacks.length) return null;
      ctx.sound('select');
      const stack = stacks[picked];
      const item = items[picked];
      if (!stack || !item) continue;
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
        const labels = usable ? [tr('gMenuText_Use'), tr('gText_Cancel2')] : [tr('gText_Cancel2')];
        const picked = await runGbaMenu(ctx, labels, { left: 22, top: usable ? 15 : 17, width: 7, height: labels.length * 2, depth: MENU_DEPTH + 30 });
        if (usable && picked === 0) return String(stack.itemId);
        continue;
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
        await sellItem(ctx, view, seller, item, stack.quantity);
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
      if (item.effect.kind === 'teach_move' && !pyramid) {
        const move = catalog.moves.get(item.effect.moveId as never);
        if (move) view.showMachine({ type: String(move.type), power: move.power ?? 0, accuracy: move.accuracy ?? null, pp: move.pp });
      } else view.describe(item, tr('gText_Var1IsSelected', { STR_VAR_1: item.name }), true);
      view.showSideArrows(false);
      const usable = item.usage === 'field' || item.usage === 'both';
      const mailItem = isMailItem((await ctx.app.queries.gameConfig()).mail, String(item.id));
      const riding = player.movementMode === 'mach_bike' || player.movementMode === 'acro_bike';
      const grid: (Action | null)[] =
        // En la Pirámide, USAR, DAR, TIRAR y CANCELAR para todo (sMenuActionIds_Field).
        pyramid ? ['use', 'give', 'toss', 'cancel']
        : pocketId === 'items' ? [mailItem ? 'check' : 'use', 'give', 'toss', 'cancel']
        : pocketId === 'key_items' ? [item.effect.kind === 'bike' && riding ? 'walk' : 'use', player.registeredItem === stack.itemId ? 'deselect' : 'register', null, 'cancel']
        : pocketId === 'poke_balls' ? ['give', null, 'toss', 'cancel']
        : pocketId === 'tm_hm' ? ['use', 'give', null, 'cancel']
        : ['check_tag', null, 'use', 'give', 'toss', 'cancel'];
      const actionLabel: Record<Action, string> = {
        use: tr('gMenuText_Use'), check: tr('bag.check'), walk: tr('bag.walk'), give: tr('gMenuText_Give'), toss: tr('gMenuText_Toss'), register: tr('gMenuText_Register'),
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
      // ItemMenu_Give: las MO y las MT reutilizables no se pueden llevar.
      if (action === 'give' && item.important) {
        await ctx.say(tr('bag.cant_be_held', { STR_VAR_1: item.name }));
        continue;
      }
      if (action === 'give') {
        const target = await choosePartyMon(ctx, { prompt: tr('gText_GiveToWhichPokemon') });
        // Las cartas se escriben antes de darlas.
        if (target >= 0 && isMailItem((await ctx.app.queries.gameConfig()).mail, String(stack.itemId))) {
          await giveMailTo(ctx, target, String(stack.itemId));
        } else if (target >= 0) {
          const mon = ctx.app.queries.player()?.party[target];
          const before = mon?.heldItemId ?? null;
          const result = await ctx.app.commands.dispatch({ type: 'party.give_item', partyIndex: target, itemId: String(stack.itemId) });
          cryIfTransformed(ctx, mon);
          if (!result.ok) await ctx.say(errorText(result.error));
          else if (mon)
            await ctx.say(
              before
                ? tr('gText_SwitchedPkmnItem', { STR_VAR_1: item.name, STR_VAR_2: catalog.items.get(before)?.name ?? before })
                : tr('gText_PkmnWasGivenItem', { STR_VAR_1: monName(catalog, mon), STR_VAR_2: item.name }),
            );
        }
        await view.load(allItems.filter((i) => !!i.icon));
        continue;
      }
      // La regadera o una baya con lo que hay delante (ItemUseOutOfBattle_WailmerPail, ItemUseOutOfBattle_Berry).
      if (mode === 'field' && (await ctx.app.queries.hasItemTarget(item))) {
        view.clear();
        const result = await ctx.inWorld(() => ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: null }));
        if (result.ok) return true;
        await ctx.say(errorText(result.error));
        continue;
      }
      if (!usable) {
        await ctx.say(tr('error.item.cant_use'));
        continue;
      }
      // USAR una carta (ItemUseOutOfBattle_Mail): se ve el papel en blanco.
      if (mailItem) {
        await runReadMail(ctx, { itemId: String(item.id), words: [], author: '', species: '', playerGender: player.gender }, false);
        continue;
      }
      view.clear();
      const closed = await useItem(ctx, item);
      if (closed) return true;
    }
  } finally {
    view.clear();
  }
};

/**
 * Mochila desde el menú START. Devuelve true si hay que cerrar el menú (se ha usado algo en el mundo: bici,
 * caña, repelente…).
 */
export const runBag = async (ctx: MenuContext, remembered: { pocket: number; index: number[]; top?: number[] } = { pocket: 0, index: [0, 0, 0, 0, 0] }): Promise<boolean> => {
  const memory = { pocket: remembered.pocket, index: remembered.index, top: remembered.top ?? [0, 0, 0, 0, 0] };
  const result = await runBagScreen(ctx, 'field', memory);
  remembered.pocket = memory.pocket;
  return result === true;
};

/** Elegir un objeto para dar desde el equipo (CB2_SelectBagItemToGive): su id o null. */
export const chooseItemToGive = async (ctx: MenuContext): Promise<string | null> => {
  const result = await runBagScreen(ctx, 'give', { pocket: 0, index: [0, 0, 0, 0, 0], top: [0, 0, 0, 0, 0] });
  return typeof result === 'string' ? result : null;
};

/** Mochila para la dama de Lilycove (ITEMMENULOCATION_FAVOR_LADY / _QUIZ_LADY): el id del objeto, o null. */
export const chooseLadyItem = async (ctx: MenuContext, mode: 'favor_lady' | 'quiz_lady' | 'apprentice'): Promise<string | null> => {
  const result = await runBagScreen(ctx, mode, { pocket: 0, index: [0, 0, 0, 0, 0], top: [0, 0, 0, 0, 0] });
  return typeof result === 'string' ? result : null;
};

/** ChooseBerryForMachine (licuadora): la baya elegida del bolsillo BAYAS. */
export const chooseBlenderBerry = async (ctx: MenuContext): Promise<string | null> => {
  const berries = POCKETS.findIndex((p) => p.id === 'berries');
  const result = await runBagScreen(ctx, 'blender', { pocket: Math.max(0, berries), index: [0, 0, 0, 0, 0], top: [0, 0, 0, 0, 0] });
  return typeof result === 'string' ? result : null;
};

/** ChooseItemsToTossFromPyramidBag. */
export const tossFromPyramidBag = async (ctx: MenuContext): Promise<void> => {
  await runBagScreen(ctx, 'toss', { pocket: 0, index: [0], top: [0] });
};

/** Mochila en combate (ITEMMENULOCATION_BATTLE): el id del objeto que se va a usar, o null. */
export const chooseBattleItem = async (ctx: MenuContext, remembered: { pocket: number; index: number[]; top: number[]; locked?: boolean }): Promise<string | null> => {
  const result = await runBagScreen(ctx, 'battle', remembered);
  return typeof result === 'string' ? result : null;
};

/** CB2_ChooseBall: solo las Poké Balls, para lanzar una a un salvaje ya vencido. */
export const chooseBall = async (ctx: MenuContext): Promise<string | null> =>
  chooseBattleItem(ctx, { pocket: Math.max(0, POCKETS.findIndex((p) => p.id === 'poke_balls')), index: [0, 0, 0, 0, 0], top: [0, 0, 0, 0, 0], locked: true });

/** Vender en la tienda (ITEMMENULOCATION_SHOP): el precio, cuántos (ventana 18,11), la confirmación y la venta. */
export const runMartSell = async (ctx: MenuContext, seller: MartSellController): Promise<void> => {
  await runBagScreen(ctx, 'sell', { pocket: 0, index: [0, 0, 0, 0, 0], top: [0, 0, 0, 0, 0] }, seller);
};

/** Vende un objeto: pide cuántos, dice el precio y cobra. */
const sellItem = async (ctx: MenuContext, view: BagView, seller: MartSellController, item: Item, owned: number): Promise<void> => {
  const ask = seller.ask(String(item.id), owned);
  if (ask.max <= 0) {
    await ctx.say(ask.message);
    return;
  }
  void view;
  // DisplayCurrentMoneyWindow: ventana 1,1 con la etiqueta MONEY.
  const money = new MoneyBox(ctx.scene, 'money', MENU_DEPTH + 30);
  money.show(seller.money());
  try {
    let quantity = 1;
    if (!ask.single) {
      await ctx.dialog.show([ask.message], 'none', false);
      quantity = await ctx.dialog.chooseQuantity({ max: ask.max, unitPrice: ask.unitPrice });
      if (quantity <= 0) return;
    }
    const confirm = ask.single ? ask.message : seller.confirmText(String(item.id), quantity);
    if (!(await ctx.dialog.show([confirm], 'yesno'))) return;
    const result = await seller.sell(String(item.id), quantity);
    money.show(seller.money());
    for (const m of result.messages) await ctx.dialog.show([m], 'none');
  } finally {
    ctx.dialog.close();
    money.destroy();
  }
};

/** TIRAR (ItemMenu_Toss): cuántos (ventana 24,17 de 5×2, "×01"), confirmación y mensaje. */
const tossItem = async (ctx: MenuContext, view: BagView, item: Item, owned: number, digits: number, pyramid: boolean): Promise<void> => {
  const name = item.name;
  let quantity = 1;
  if (owned > 1) {
    view.describe(item, tr('gText_TossHowManyVar1s', { STR_VAR_1: name }), true);
    const objects: { destroy(): void }[] = [new GbaWindow(ctx.scene, { left: 24, top: 17, width: 5, height: 2 }, { depth: MENU_DEPTH + 40 })];
    const counter = new GbaText(ctx.scene, 0, 17 * 8 + 1, '', { colors: TEXT_COLORS.dark }).setDepth(MENU_DEPTH + 41).setScrollFactor(0);
    objects.push(counter);
    try {
      for (;;) {
        counter.setText(tr('gText_xVar1', { STR_VAR_1: String(quantity).padStart(digits, '0') }));
        // ×cantidad con ceros delante, centrada en los 40 px de la ventana.
        counter.setX(24 * 8 + Math.floor((40 - measureText('normal', counter.text)) / 2));
        const b = await ctx.input.next();
        if (b === 'up') quantity = quantity >= owned ? 1 : quantity + 1;
        else if (b === 'down') quantity = quantity <= 1 ? owned : quantity - 1;
        else if (b === 'right') quantity = Math.min(owned, quantity + 10);
        else if (b === 'left') quantity = Math.max(1, quantity - 10);
        else if (b === 'b') return;
        else if (b === 'a') break;
      }
    } finally {
      destroyAll(objects);
    }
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

/** Lo que dicen el Monedero, el Bote de Polvo y las flautas Blanca y Negra. */
const itemNotice = (item: Item, player: { readonly name: string; readonly coins?: number; readonly berryPowder?: number } | null): string => {
  if (item.effect.kind === 'counter') {
    return item.effect.of === 'coins'
      ? tr('item_use.sText_CoinCase', { STR_VAR_1: player?.coins ?? 0 })
      : tr('item_use.sText_PowderQty', { STR_VAR_1: player?.berryPowder ?? 0 });
  }
  const lured = item.effect.kind === 'encounter_flute' && item.effect.rate === 'up';
  return tr(lured ? 'item_use.sText_UsedVar2WildLured' : 'item_use.sText_UsedVar2WildRepelled', { PLAYER: player?.name ?? '', STR_VAR_2: item.name });
};

/** gText_* con el nombre de cada estadística (ItemEffectToStatString). */
const EV_STAT_TEXT = { hp: 'gText_HP3', attack: 'gText_Attack3', defense: 'gText_Defense3', speed: 'gText_Speed2', spAttack: 'gText_SpAtk3', spDefense: 'gText_SpDef3' } as const;

/** Nombres de habilidad para el aviso de la Cápsula y el Parche Habilidad. */
const abilityNames = new Map<string, string>();

/** Mensaje tras usar un objeto en un Pokémon (según lo que ha cambiado). */
const resultMessage = (ctx: MenuContext, item: Item, before: PokemonData | undefined, after: PokemonData | undefined): string => {
  const used = tr('gText_PlayerUsedVar2', { PLAYER: ctx.app.queries.player()?.name ?? '', STR_VAR_2: item.name });
  if (!before || !after) return used;
  const name = monName(ctx.catalog, after);
  // ItemUseCB_ReduceEV.
  if (item.effect.kind === 'ev_reduce') {
    const { stat } = item.effect;
    const fell = after.evs[stat] !== before.evs[stat];
    const key = after.friendship === before.friendship ? 'gText_PkmnAdoresBaseVar2Fell' : fell ? 'gText_PkmnFriendlyBaseVar2Fell' : 'gText_PkmnFriendlyBaseVar2CantFall';
    return tr(key, { STR_VAR_1: name, STR_VAR_2: tr(EV_STAT_TEXT[stat]) });
  }
  if (before.currentHp === 0 && after.currentHp > 0) return tr('gText_PkmnHPRestoredByVar2', { STR_VAR_1: name, STR_VAR_2: after.currentHp });
  if (after.currentHp > before.currentHp) return tr('gText_PkmnHPRestoredByVar2', { STR_VAR_1: name, STR_VAR_2: after.currentHp - before.currentHp });
  if (before.status.kind !== 'none' && after.status.kind === 'none') return tr(({ poison: 'gText_PkmnCuredOfPoison', toxic: 'gText_PkmnCuredOfPoison', sleep: 'gText_PkmnWokeUp2', burn: 'gText_PkmnBurnHealed', freeze: 'gText_PkmnThawedOut', paralysis: 'gText_PkmnCuredOfParalysis', frostbite: 'gText_PkmnFrostbiteHealed' } as Record<string, string>)[before.status.kind] ?? 'gText_PPWasRestored', { STR_VAR_1: name });
  if (after.level > before.level) return tr('STRINGID_PKMNGREWTOLV', { B_BUFF1: name, B_BUFF2: after.level });
  if (item.effect.kind === 'ev_reset') return tr('party_menu.sText_BasePointsResetToZero', { STR_VAR_1: name });
  if (item.effect.kind === 'mint') return tr('party_menu.Task_Mint.sText_doneText', { STR_VAR_1: name, STR_VAR_2: item.name });
  if (item.effect.kind === 'dynamax_candy') return tr('party_menu.Task_DynamaxCandy.sText_doneText', { STR_VAR_1: name });
  if (item.effect.kind === 'ability') return tr('party_menu.sText_doneText', { STR_VAR_1: name, STR_VAR_2: abilityNames.get(String(after.abilityId)) ?? String(after.abilityId) });
  const pp = (p: PokemonData) => p.moves.reduce((n, m) => n + m.pp, 0);
  if (pp(after) > pp(before)) return tr('gText_PPWasRestored');
  return used;
};

/** Usar un objeto desde la mochila. Devuelve true si hay que cerrar el menú. */
export const useItem = async (ctx: MenuContext, item: Item): Promise<boolean> => {
  const { catalog } = ctx;
  // ItemUseOutOfBattle_PokeblockCase: el estuche en modo campo y luego otra vez la mochila.
  if (item.effect.kind === 'pokeblock_case') {
    await pokeblockCaseScreen(ctx, 'field');
    return false;
  }
  if (item.effect.kind === 'counter' || item.effect.kind === 'encounter_flute') {
    const result = await ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: null });
    if (!result.ok) await ctx.say(errorText(result.error));
    else {
      if (item.effect.kind === 'encounter_flute') ctx.audio?.playSound('se_glass_flute');
      await ctx.say(itemNotice(item, ctx.app.queries.player()));
    }
    return false;
  }
  // Repelentes y cebos (Task_StartUseRepel): el aviso y se sigue en la mochila.
  if (item.effect.kind === 'repel' || item.effect.kind === 'lure') {
    const result = await ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: null });
    if (result.ok) ctx.audio?.playSound('se_repel');
    await ctx.say(result.ok ? tr('gText_PlayerUsedVar2', { PLAYER: ctx.app.queries.player()?.name ?? '', STR_VAR_2: item.name }) : errorText(result.error));
    return false;
  }
  // Repartir Experiencia como objeto clave: se enciende o se apaga.
  if (item.effect.kind === 'exp_share') {
    const done = await ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: null });
    const player = ctx.app.session.player;
    if (done.ok && player) await ctx.say(tr(featureOn(ctx.catalog, 'expShare.teamFlag', player) ? 'gText_ExpShareOn' : 'gText_ExpShareOff'));
    else if (!done.ok) await ctx.say(errorText(done.error));
    return false;
  }
  // Poké Flauta: su melodía y quién se despierta.
  if (item.effect.kind === 'poke_flute') {
    const asleep = (ctx.app.queries.player()?.party ?? []).some((p) => p.status.kind === 'sleep' && !p.isEgg);
    if (!asleep) {
      await ctx.say(tr('item_use.sText_PlayedPokeFluteCatchy'));
      return false;
    }
    void ctx.audio?.playFanfare('mus_rg_poke_flute');
    await ctx.say(tr('item_use.sText_PlayedPokeFlute'));
    await ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: null });
    await wait(ctx.scene, 60);
    await ctx.say(tr('item_use.sText_PokeFluteAwakenedMon'));
    return false;
  }
  if (NO_TARGET.has(item.effect.kind)) {
    const result = await ctx.inWorld(() => ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: null }));
    if (result.ok) return true;
    await ctx.say(errorText(result.error));
    return false;
  }
  if (item.effect.kind === 'form_change' || item.effect.kind === 'form_menu' || item.effect.kind === 'fusion') {
    await runFormItem(ctx, item);
    return false;
  }
  const teach = item.effect.kind === 'teach_move' ? item.effect.moveId : null;
  // BootUpSoundTMHM.
  if (teach) ctx.audio?.playSound('se_pc_login');
  // Después de usarlo se sigue eligiendo mientras queden (Task_ReturnToChooseMonAfterText).
  const left = (): 'again' | 'done' => ((ctx.app.queries.player()?.inventory[item.pocket] ?? []).some((s) => s.itemId === item.id) && !teach ? 'again' : 'done');
  await choosePartyMon(ctx, {
    prompt: tr(teach ? 'gText_TeachWhichPokemon' : 'gText_UseOnWhichPokemon'),
    ...(teach
      ? {
          tag: (p: PokemonData) => {
            if (p.moves.some((m) => m.moveId === teach)) return { label: tr('gText_Learned'), ok: false };
            const able = catalog.species.get(p.speciesId)?.teachableMoves?.includes(teach as never) ?? false;
            return able ? { label: tr('gText_Able'), ok: true } : { label: tr('gText_NotAble'), ok: false };
          },
        }
      : {}),
  }, 0, async (index, stage) => {
    const mon = ctx.app.queries.player()?.party[index];
    return mon ? useOnMon(ctx, item, mon, stage).then((used) => (used ? left() : 'again')) : 'done';
  });
  return false;
};

/** Usa el objeto en ese Pokémon, con sus preguntas y mensajes. Devuelve si se ha usado. */
const useOnMon = async (ctx: MenuContext, item: Item, mon: PokemonData, stage: PartyStage): Promise<boolean> => {
  const { catalog } = ctx;
  const teach = item.effect.kind === 'teach_move' ? item.effect.moveId : null;
  // Mentas, Cápsula y Parche Habilidad: preguntan antes.
  if (item.effect.kind === 'mint' || item.effect.kind === 'ability') {
    if (!(await askYesNoOnMon(ctx, item, mon))) return false;
  }
  let forgetMoveIndex: number | null = null;
  let moveIndex: number | null = null;
  const moveName = (id: string): string => catalog.moves.get(id as never)?.name ?? id;
  if (teach && mon.moves.length >= 4) {
    forgetMoveIndex = await askMoveToForget(ctx, mon, teach, stage);
    if (forgetMoveIndex === null) return false;
  }
  if ((item.effect.kind === 'restore_pp' && !item.effect.allMoves) || item.effect.kind === 'pp_up') {
    moveIndex = await runGbaMenu(ctx, mon.moves.map((m) => moveName(String(m.moveId))), { left: 19, top: 1, width: 10, depth: MENU_DEPTH + 40 });
    if (moveIndex < 0) return false;
  }
  // Las evoluciones y los caramelos llevan su escena en el mundo; lo demás se ve en la pantalla del equipo.
  const use = () => ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: mon.uid, forgetMoveIndex, moveIndex });
  const scene = item.effect.kind === 'evolution' || item.effect.kind === 'level_up' || item.effect.kind === 'exp_candy';
  const result = scene ? await ctx.inWorld(use) : await use();
  if (!result.ok) {
    await ctx.say(errorText(result.error));
    return false;
  }
  const after = ctx.app.queries.player()?.party.find((p) => p.uid === mon.uid);
  if (teach) {
    await sayLearned(ctx, mon, teach);
  }
  else {
    // La escena de los caramelos y las piedras ya lo ha dicho.
    if (scene) return true;
    // Las flautas de cristal no se gastan (IsItemFlute).
    ctx.audio?.playSound(item.reusable ? 'se_glass_flute' : 'se_use_item');
    await stage.show();
    if (item.effect.kind === 'ability' && after) abilityNames.set(String(after.abilityId), (await ctx.app.queries.ability(String(after.abilityId)))?.name ?? '');
    await ctx.say(resultMessage(ctx, item, mon, after));
  }
  return true;
};
