/** Los objetos del juego: los del motor, con las MT y MO de HeartGold y los suyos que el motor no trae. */
import { encodeRgba } from '../lib/png';
import type { Picture } from './characters';
import { itemId } from './ids';
import texts from './items-en.json';
import { cut, paintTiles, readPalette } from './pictures';
import type { HeartGoldSource } from './source';

/** Un objeto como va en items.json. */
export interface ItemEntry {
  readonly id: string;
  readonly name: string;
  readonly pocket: string;
  readonly price: number;
  readonly usage: string;
  readonly effect: { readonly kind: string; readonly moveId?: string; readonly script?: string };
  readonly description: string;
  readonly icon: string;
  readonly number?: number;
  readonly [field: string]: unknown;
}

const TEXTS: Readonly<Record<string, string>> = texts;
/** Objetos de DS que en GBA no hacen nada o ya están con otro nombre: no se llevan. */
const SKIPPED = /^(none|max|min|unused_\d+|.*_mail|var_\d+|coupon_\d|works_key|old_charm|galactic_key|red_chain|poffin_case|sprayduck|natural_gift_\w+|var_\w+)$/;

export interface ItemOptions {
  readonly source: HeartGoldSource;
  readonly machines: ReadonlyMap<string, string>;
  /** Los del motor. */
  readonly engine: readonly ItemEntry[];
  /** Los nombres, por su número en HeartGold (msg_0222). */
  readonly names: readonly string[];
  readonly moveName: (id: string) => string;
}

/** Los objetos y los dibujos que hay que añadir. */
export const extractItems = ({ source, machines, engine, names, moveName }: ItemOptions): { readonly items: readonly ItemEntry[]; readonly pictures: readonly Picture[] } => {
  const known = new Map(engine.map((i) => [i.id, i]));
  const icons = new Map([...source.text('src/item.c').matchAll(/\[(ITEM_\w+)\]\s*=\s*\{\s*\w+,\s*NARC_item_icon_item_icon_(\d+)_NCGR,\s*NARC_item_icon_item_icon_(\d+)_NCLR/g)].map((m) => [m[1] ?? '', [m[2] ?? '', m[3] ?? ''] as const]));
  const prices = new Map(source.text('files/itemtool/itemdata/item_data.csv').split('\n').slice(1).map((line) => line.split(',')).map(([name, price]) => [name ?? '', Number(price)]));
  const pictures: Picture[] = [];
  const draw = (constant: string, id: string): string => {
    const icon = icons.get(constant);
    const path = `items/${id}.png`;
    if (icon) {
      const file = (n: string, ext: string): Buffer => source.binary(`files/itemtool/itemdata/item_icon/item_icon_${n}.${ext}`);
      const p = cut(paintTiles(file(icon[0], 'NCGR'), readPalette(file(icon[1], 'NCLR')), 4), 4, 4, 24, 24);
      pictures.push({ path, png: encodeRgba(p.width, p.height, p.rgba) });
    }
    return path;
  };
  // La Caja Bonguris enseña lo que lleva dentro.
  const box = { usage: 'field', effect: { kind: 'field_script', script: 'collection' } } as const;
  const items: ItemEntry[] = engine.filter((i) => i.pocket !== 'tm_hm').map((i) => (i.id === 'apricorn_box' ? { ...i, ...box } : i));
  const seen = new Set<string>();
  for (const [constant, number] of source.constants('include/constants/items.h')) {
    if (!constant.startsWith('ITEM_') || SKIPPED.test(constant.slice(5).toLowerCase())) continue;
    const machine = constant.slice(5);
    const move = machines.get(machine);
    const id = itemId(constant, machines);
    if (seen.has(id)) continue;
    seen.add(id);
    if (move) {
      const own = known.get(id);
      const hidden = machine.startsWith('HM');
      const n = Number(machine.slice(2));
      items.push({
        ...(own ?? {}), id, name: machine, pocket: 'tm_hm', price: hidden ? 0 : (prices.get(constant) ?? 3000), usage: 'field', effect: { kind: 'teach_move', moveId: move },
        description: own?.description ?? (TEXTS['machine'] ?? '').replace('{MOVE}', moveName(move)), icon: own?.icon ?? draw(constant, id), number: n,
        ...(hidden ? { important: true } : {}),
      });
      continue;
    }
    if (known.has(id) || !icons.has(constant)) continue;
    const card = /^data_card/.test(id);
    items.push({
      id, name: names[number] ?? id, pocket: 'key_items', price: 0, usage: 'none', effect: { kind: 'none' }, description: TEXTS[card ? 'data_card' : id] ?? '', icon: draw(constant, id),
      reusable: true, important: true, ...(id === 'apricorn_box' ? box : {}),
    });
  }
  return { items, pictures };
};
