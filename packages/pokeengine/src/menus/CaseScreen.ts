import type Phaser from 'phaser';
import { errorText, text as tr, type CaseDisc, type CaseLook, type CaseWindow, type Item, type MartSellController, type Pocket } from '@pokejs/core';
import { measureText, wrapText } from '../gba/GbaFonts';
import { TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { GbaWindow, type WindowRect } from '../gba/GbaWindow';
import { ScrollArrow } from '../gba/ScrollArrow';
import { Layer, runFrames } from './frameScreen';
import { runGbaMenu } from './GbaMenu';
import { giveItem, sellItem, useFromBag } from './itemFlows';
import { ListCursor } from './ListCursor';
import { drawMoveInfo, isHm, loadMoveInfo, moveInfoOf, padded } from './moveInfo';
import { askQuantity } from './quantity';
import { Curtain, Wobble, everyFrame, image, loadImages } from './screenFx';
import { MENU_DEPTH, textureKey, type MenuContext } from './ui';

/**
 * Para qué se abre un estuche: ver y usar lo que hay, dar algo a un Pokémon, usarlo en un combate, venderlo o elegir una baya para una
 * máquina (de la que no se sale sin elegir).
 */
export type CaseMode = 'field' | 'give' | 'battle' | 'sell' | 'blender';

/** Capas: el fondo, el disco o el saco, los textos, lo que tapa al disco y los avisos. */
const PROP = MENU_DEPTH + 1;
const TEXT = MENU_DEPTH + 2;
const FRONT = MENU_DEPTH + 3;
const WINDOW = MENU_DEPTH + 30;
/** Alto de una fila y de un renglón de la descripción. */
const ROW = 16;
const LINE = 14;
/** El cursor mientras hay algo elegido. */
const CHOSEN: TextColors = { fg: TEXT_COLORS.gray.fg, shadow: TEXT_COLORS.dark.fg };
const ARROW = 'items/return_to_field_arrow.png';
/** El dibujo de las MO, si el estuche no trae el suyo. */
const HM = 'bag/hm.png';
/** Las ventanas de tirar (sWindowTemplates_Variable de berry_pouch.c): cuántos, la cantidad con sus flechas, ¿seguro?, SÍ o NO y el aviso. */
const TOSS = {
  ask: { left: 6, top: 15, width: 16, height: 4 },
  quantity: { left: 24, top: 15, width: 5, height: 4 },
  arrows: { x: 212, up: 120, down: 152 },
  confirm: { left: 6, top: 15, width: 15, height: 4 },
  yesNo: { left: 23, top: 15, width: 6, height: 4 },
  done: { left: 6, top: 15, width: 23, height: 4 },
};
/** Donde va el nombre del objeto dentro de un mensaje. */
const NAME = '\u0001';

/** Por dónde iba cada estuche: la primera fila a la vista y la del cursor. */
const places = new Map<string, { top: number; line: number }>();
/** ResetTMCaseCursorPos, BerryPouch_CursorResetToTop: al volver a la portada se olvida. */
export const resetCasePlaces = (): void => places.clear();
/** Los deja como sin abrir mientras los usa otro (Pokedude_InitTMCase). Devuelve cómo ponerlos donde estaban. */
export const setAsideCasePlaces = (): (() => void) => {
  const own = [...places];
  places.clear();
  return () => {
    places.clear();
    for (const [id, place] of own) places.set(id, place);
  };
};

/** Una fila: el objeto (ninguno en la última, la de cerrar), su número en letra pequeña, su nombre y cuántos hay. */
interface Row { readonly item: Item | null; readonly number: string; readonly name: string; readonly quantity: number }

/** Lo que dice la fila de un objeto (GetTMNumberAndMoveString): una MT o una MO, su número y su movimiento; una baya, el suyo y su nombre. */
const rowOf = (ctx: MenuContext, item: Item, quantity: number): Row => {
  const hm = isHm(String(item.id));
  const number = item.number ? `${hm ? '{CLEAR_TO 18}' : ''}${tr('gText_NumberClear01')}${String(item.number).padStart(hm ? 1 : 2, '0')} ` : '';
  const move = item.effect.kind === 'teach_move' ? ctx.catalog.moves.get(item.effect.moveId as never)?.name : undefined;
  return { item, number, name: move ?? item.name, quantity };
};

/** Un disco del Tubo MT-MO: su dibujo en la hoja y por dónde asoma. */
export interface DiscPlace { readonly frame: number; readonly x: number; readonly y: number }

/** Qué disco le toca a una máquina (SetDiscSpritePosition, TintDiscpriteByType): las MO van delante y cada una asoma un poco más allá que la anterior. */
export const discPlace = (item: Item, type: string, disc: CaseDisc, machines: { readonly tm: number; readonly hm: number }): DiscPlace => {
  const hm = isHm(String(item.id));
  const index = (item.number ?? 1) - 1 + (hm ? 0 : machines.hm);
  const total = Math.max(1, machines.tm + machines.hm);
  const along = (spread: number): number => Math.sign(spread) * Math.floor((Math.abs(spread) * index) / total);
  return { frame: Math.max(0, disc.types.indexOf(type)) + (hm ? disc.types.length : 0), x: disc.x + along(disc.spreadX), y: disc.y + along(disc.spreadY) };
};

/** El disco que asoma (SpriteCB_SwapDisc): al cambiar de máquina se guarda, cambia de dibujo y de sitio y vuelve a salir. */
class Disc {
  private running: { stop(): void } | null = null;
  private drop: number;
  private y = 0;
  constructor(private readonly scene: Phaser.Scene, private readonly sprite: Phaser.GameObjects.Image, private readonly look: CaseDisc, place: DiscPlace | null) {
    this.drop = place ? 0 : look.drop;
    this.put(place);
  }
  /** Lo coloca; sin máquina se queda donde estaba, escondido. */
  private put(place: DiscPlace | null): void {
    if (place) {
      this.sprite.setFrame(place.frame).setX(place.x);
      this.y = place.y;
    }
    this.sprite.setY(this.y + this.drop).setVisible(this.y > 0);
  }
  /** Guarda el que hay y saca otro. */
  change(place: DiscPlace | null): void {
    const { drop, step } = this.look;
    let rising = false;
    this.stop();
    this.running = everyFrame(this.scene, () => {
      if (rising) this.drop = Math.max(0, this.drop - step);
      else if (this.drop < drop) this.drop += step;
      else {
        rising = place !== null;
        this.put(place);
        return !rising;
      }
      this.sprite.setY(this.y + this.drop);
      return rising && this.drop === 0;
    });
  }
  /** Lo deja quieto. */
  stop(): void {
    this.running?.stop();
    this.running = null;
  }
}

/** La pantalla de un estuche dibujada: el fondo, la lista, la descripción y lo que asoma o se balancea. */
class CaseView {
  private readonly layer: Layer;
  private readonly rows: { number: ReturnType<Layer['text']>; name: ReturnType<Layer['text']>; quantity: ReturnType<Layer['text']>; hm: Phaser.GameObjects.Image }[];
  private readonly hand: ReturnType<Layer['text']>;
  private readonly description: ReturnType<Layer['text']>;
  private readonly arrows: readonly [ScrollArrow, ScrollArrow];
  private readonly shade: Phaser.GameObjects.Image;
  private icon: Phaser.GameObjects.Image | null = null;
  private info: { destroy(): void }[] = [];
  private readonly wobble: Wobble | null;
  private readonly disc: Disc | null;

  constructor(private readonly ctx: MenuContext, private readonly look: CaseLook, private readonly entries: readonly Row[], private readonly list: ListCursor, private readonly machines: { readonly tm: number; readonly hm: number }) {
    const { scene } = ctx;
    const gender = ctx.app.queries.player()?.gender === 'female' ? 'female' : 'male';
    const layer = (this.layer = new Layer(scene, 'case', TEXT));
    const put = (path: string, depth: number): Phaser.GameObjects.Image => layer.keep(image(ctx, path, 0, 0, depth));
    put(look.back[gender], MENU_DEPTH);
    this.shade = put(look.shaded[gender], MENU_DEPTH).setVisible(false);
    if (look.front) put(look.front[gender], FRONT);
    const title = tr(look.title);
    layer.text(title, look.titleWindow.x + Math.floor((look.titleWindow.width - measureText('normal', title)) / 2), look.titleWindow.y, { colors: TEXT_COLORS.white });
    const { x, y, rows, name, quantity } = look.list;
    this.rows = Array.from({ length: rows }, (_, i) => ({
      number: layer.text('', x + name, y + i * ROW, { font: 'small' }),
      name: layer.text('', x + name, y + i * ROW, {}),
      quantity: layer.text('', x + quantity, y + i * ROW, { font: 'small' }),
      hm: layer.keep(image(ctx, look.hm ?? HM, x + name, y + i * ROW, TEXT)),
    }));
    this.hand = layer.text(tr('gText_SelectorArrow2'), x + look.list.cursor, y, {});
    this.description = layer.text('', look.description.x, look.description.y, { colors: TEXT_COLORS.white, lineSpacing: LINE - ROW });
    this.arrows = [layer.keep(new ScrollArrow(scene, look.arrows.x, look.arrows.up, 'up', FRONT + 1)), layer.keep(new ScrollArrow(scene, look.arrows.x, look.arrows.down, 'down', FRONT + 1))];
    const pouch = look.pouch ? layer.keep(image(ctx, look.pouch.image, look.pouch.x, look.pouch.y, PROP).setOrigin(0.5)) : null;
    this.wobble = pouch ? new Wobble(scene, pouch) : null;
    this.disc = look.disc ? new Disc(scene, layer.keep(scene.add.image(0, 0, textureKey(look.disc.image)).setDepth(PROP).setScrollFactor(0)), look.disc, this.discOf(look.disc)) : null;
    this.draw();
  }

  /** La fila del cursor. */
  get chosen(): Row | undefined {
    return this.entries[this.list.index];
  }

  /** El disco de la fila del cursor; ninguno si no es una máquina. */
  private discOf(disc: CaseDisc): DiscPlace | null {
    const item = this.chosen?.item;
    const move = item?.effect.kind === 'teach_move' ? this.ctx.catalog.moves.get(item.effect.moveId as never) : undefined;
    return item && move ? discPlace(item, String(move.type), disc, this.machines) : null;
  }

  /** Las filas a la vista, el cursor y lo que se cuenta de la elegida (List_ItemPrintFunc, PrintDescription, PrintMoveInfo). */
  private draw(): void {
    const { ctx, look, list } = this;
    this.rows.forEach((texts, i) => {
      const row = i < list.shown ? this.entries[list.scroll + i] : undefined;
      texts.number.setText(row?.number ?? '');
      texts.name.setText(row?.name ?? '').setX(look.list.x + look.list.name + (row ? measureText('small', row.number) : 0));
      texts.quantity.setText(row?.item && !row.item.reusable ? tr('gText_xVar1', { STR_VAR_1: padded(row.quantity, 3) }) : '');
      texts.hm.setVisible(!!row?.item && isHm(String(row.item.id)));
    });
    this.hand.setY(look.list.y + list.row * ROW);
    const item = this.chosen?.item ?? null;
    this.description.setText(item ? wrapText('normal', item.description.replace(/\n/g, ' '), look.description.width) : tr(look.putAway));
    for (const o of this.info.splice(0)) o.destroy();
    if (look.moveInfo) this.info = drawMoveInfo(ctx, item?.effect.kind === 'teach_move' ? moveInfoOf(ctx, item.effect.moveId as never) : null, look.moveInfo.x, look.moveInfo.y, TEXT);
    this.icon?.destroy();
    this.icon = look.icon ? image(ctx, item?.icon || ARROW, look.icon.x, look.icon.y, TEXT).setOrigin(0.5) : null;
    this.showArrows(true);
  }

  /** Las flechas de «hay más». */
  private showArrows(visible: boolean): void {
    this.arrows[0].setVisible(visible && this.list.above);
    this.arrows[1].setVisible(visible && this.list.below);
  }

  /** El cursor ha cambiado de fila. */
  moved(): void {
    this.ctx.audio?.playSound(this.look.sound ?? 'se_select');
    this.wobble?.start();
    this.draw();
    if (this.look.disc) this.disc?.change(this.discOf(this.look.disc));
  }

  /** Hay algo elegido (SetDescriptionWindowShade): la descripción se oscurece, el cursor se vuelve gris y las flechas se van. */
  choose(): void {
    this.shade.setVisible(true);
    this.hand.setColors(CHOSEN);
    this.showArrows(false);
  }

  /** Un aviso en su ventana, con el nombre del objeto dentro y su número en letra pequeña. */
  message(rect: WindowRect, key: string, row: Row, vars: Readonly<Record<string, string | number>> = {}): Layer {
    const layer = new Layer(this.ctx.scene, 'case', WINDOW + 1);
    layer.keep(new GbaWindow(this.ctx.scene, rect, { depth: WINDOW }));
    tr(key, { ...vars, STR_VAR_1: NAME }).split('\n').forEach((line, i) => {
      const [before = '', after] = line.split(NAME);
      let x = rect.left * 8;
      const y = rect.top * 8 + 2 + i * ROW;
      if (after !== undefined && row.item && isHm(String(row.item.id))) layer.keep(image(this.ctx, this.look.hm ?? HM, x + measureText('normal', before), y, WINDOW + 1));
      for (const [value, font] of after === undefined ? [[before, 'normal'] as const] : [[before, 'normal'] as const, [row.number, 'small'] as const, [row.name + after, 'normal'] as const]) {
        layer.text(value, x, y, { font });
        x += measureText(font, value);
      }
    });
    return layer;
  }

  /** Lo quita todo. */
  destroy(): void {
    this.wobble?.stop();
    this.disc?.stop();
    this.icon?.destroy();
    for (const o of this.info.splice(0)) o.destroy();
    this.layer.destroy();
  }
}

/** Una ventana en píxeles, en casillas. */
const inTiles = ({ x, y, width, height }: CaseWindow): WindowRect => ({ left: Math.floor(x / 8), top: Math.floor(y / 8), width: Math.ceil(width / 8), height: Math.ceil(height / 8) });

/** TIRAR (Task_BerryPouch_Toss): cuántos, si es seguro y el aviso, que se cierra con A o B. */
const toss = async (ctx: MenuContext, view: CaseView, row: Row, item: Item): Promise<void> => {
  let quantity = 1;
  if (row.quantity > 1) {
    const ask = view.message(TOSS.ask, 'case.toss_how_many', row);
    const { left, top } = TOSS.quantity;
    ask.keep(new GbaWindow(ctx.scene, TOSS.quantity, { depth: WINDOW }));
    ask.keep(new ScrollArrow(ctx.scene, TOSS.arrows.x, TOSS.arrows.up, 'up', WINDOW + 2));
    ask.keep(new ScrollArrow(ctx.scene, TOSS.arrows.x, TOSS.arrows.down, 'down', WINDOW + 2));
    const count = ask.text('', left * 8 + 4, top * 8 + 10, { font: 'small' });
    quantity = await askQuantity(ctx, row.quantity, (n) => count.setText(tr('gText_xVar1', { STR_VAR_1: String(n).padStart(3, '0') })));
    ask.destroy();
    if (quantity === 0) return;
  }
  const confirm = view.message(TOSS.confirm, 'case.toss_confirm', row, { STR_VAR_2: quantity });
  const sure = (await runGbaMenu(ctx, [tr('gText_Yes'), tr('gText_No')], { ...TOSS.yesNo, depth: WINDOW, textTop: 2 })) === 0;
  confirm.destroy();
  if (!sure) return;
  const done = view.message(TOSS.done, 'case.tossed', row, { STR_VAR_2: quantity });
  await ctx.input.next(['a', 'b']);
  ctx.sound('select');
  done.destroy();
  const result = await ctx.app.commands.dispatch({ type: 'item.toss', itemId: item.id, quantity, pyramid: false });
  if (!result.ok) await ctx.say(errorText(result.error));
};

/**
 * Un estuche (el Tubo MT-MO de tm_case.c, el Saco Bayas de berry_pouch.c): la lista de su bolsillo con la descripción de cada cosa y, con A,
 * USAR, DAR o TIRAR. Devuelve lo elegido al dar, en combate o para una máquina; `true` si hay que cerrar el menú; null al salir.
 * @param registered Se ha abierto con SELECT desde el mapa: SELECT también lo cierra.
 */
export const runCase = async (
  ctx: MenuContext, caseItem: Item, pocket: Pocket, look: CaseLook, mode: CaseMode, { registered = false, seller }: { readonly registered?: boolean; readonly seller?: MartSellController | undefined } = {},
): Promise<string | true | null> => {
  const { scene, catalog } = ctx;
  // SortPocketAndPlaceHMsFirst, SortAndCountBerries: siempre por número, y las MO delante.
  await ctx.app.commands.dispatch({ type: 'item.sort', pocket, by: 'index' });
  const stacks = () => ctx.app.queries.player()?.inventory[pocket] ?? [];
  if (look.moveInfo) await loadMoveInfo(ctx);
  await loadImages(ctx, [
    ...Object.values(look.back), ...Object.values(look.shaded), ...Object.values(look.front ?? {}), ...(look.pouch ? [look.pouch.image] : []), look.hm ?? HM, ARROW,
    ...(look.icon ? stacks().flatMap((s) => catalog.items.get(s.itemId)?.icon ?? []) : []),
  ]);
  const { disc } = look;
  if (disc && !scene.textures.exists(textureKey(disc.image))) await ctx.load(() => scene.load.spritesheet(textureKey(disc.image), ctx.asset(disc.image), { frameWidth: 32, frameHeight: 32 }));
  const taught = [...catalog.items.values()].filter((i) => i.effect.kind === 'teach_move');
  const machines = { tm: taught.filter((i) => !isHm(String(i.id))).length, hm: taught.filter((i) => isHm(String(i.id))).length };
  const place = places.get(String(caseItem.id)) ?? { top: 0, line: 0 };
  places.set(String(caseItem.id), place);

  // La mochila sigue debajo: su ayuda vale también aquí.
  const leaveHelp = ctx.help(registered ? undefined : 'bag');
  let view: CaseView | null = null;
  /** El telón: cerrado hasta que el estuche esté dibujado y al dejar paso a otra pantalla. */
  let curtain: Curtain | null = new Curtain(ctx, true);
  const leave = async (): Promise<void> => {
    curtain ??= new Curtain(ctx);
    await curtain.close();
    view?.destroy();
    view = null;
    curtain.back();
  };
  try {
    for (;;) {
      const held = stacks().flatMap((s) => {
        const item = catalog.items.get(s.itemId);
        return item ? [rowOf(ctx, item, s.quantity)] : [];
      });
      const rows: Row[] = [true, false].flatMap((hms) => held.filter((r) => r.item && isHm(String(r.item.id)) === hms));
      if (mode !== 'blender') rows.push({ item: null, number: '', name: tr('case.close'), quantity: 0 });
      const list = new ListCursor(rows.length, look.list.rows, place.top, place.line);
      (view as CaseView | null)?.destroy();
      const shown = (view = new CaseView(ctx, look, rows, list, machines));
      await curtain?.open();
      curtain = null;
      const picked = await runFrames(ctx, (b) => {
        if (registered && b.new('select')) return -1;
        if (b.new('b') && mode !== 'blender') return -1;
        if (b.new('a')) return list.index;
        for (const button of ['up', 'down'] as const) if (b.repeat(button) && list.move(button === 'down')) shown.moved();
        return undefined;
      });
      ctx.sound('select');
      place.top = list.scroll;
      place.line = list.row;
      const row = rows[picked];
      if (!row?.item) {
        await leave();
        return null;
      }
      const { item } = row;
      if (mode !== 'blender') shown.choose();
      // Al dar, las MO y las MT que no se gastan no valen.
      if (mode === 'give' && item.important) await ctx.say(tr('bag.cant_be_held', { STR_VAR_1: item.name }));
      else if (mode === 'give' || mode === 'blender') {
        await leave();
        return String(item.id);
      } else if (mode === 'sell') {
        if (seller) await sellItem(ctx, seller, item, row.quantity);
      } else {
        const message = shown.message(inTiles(look.message), 'gText_Var1IsSelected', row);
        const actions = ['use', ...(mode === 'field' ? ['give'] : []), ...(look.toss ? ['toss'] : []), 'exit'] as const;
        const labels = { use: 'gMenuText_Use', give: 'gMenuText_Give', toss: 'gMenuText_Toss', exit: 'case.exit' } as const;
        const height = actions.length * 2;
        const choice = await runGbaMenu(ctx, actions.map((a) => tr(labels[a as keyof typeof labels])), { left: 22, top: 19 - height, width: 7, height, depth: WINDOW, textTop: 2 });
        message.destroy();
        const action = actions[choice];
        if (action === 'toss') await toss(ctx, shown, row, item);
        else if (action === 'give') await giveItem(ctx, item, leave);
        else if (action === 'use' && mode === 'battle') {
          if (item.usage === 'battle' || item.usage === 'both') {
            await leave();
            return String(item.id);
          }
          await ctx.say(tr('error.item.cant_use'));
        } else if (action === 'use' && (await useFromBag(ctx, item, leave))) return true;
      }
    }
  } finally {
    leaveHelp();
    (view as CaseView | null)?.destroy();
    (curtain as Curtain | null)?.destroy();
  }
};
