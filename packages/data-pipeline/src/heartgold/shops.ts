/** Las tiendas (scrcmd_mart.c): la normal, que vende más con cada medalla, y las especiales, por su número. */
import type { ScriptCommand } from '@pokejs/core';
import { itemId } from './ids';
import type { AnyLabel } from './scripts';
import type { HeartGoldSource } from './source';
import { badgeFlag } from './translate';

/** Una orden de guion del motor. */
const cmd = (op: string, ...args: (string | number)[]): ScriptCommand => ({ op, args }) as ScriptCommand;
/** Cuántas medallas piden las seis etapas de la tienda normal. */
const TIERS = [0, 1, 3, 5, 7, 8] as const;
const BADGES = 16;
const COUNT = 'VAR_0x8009';
/** El número de tienda que pone quien la abre. */
const WHICH = 'VAR_0x8004';

/** Los guiones de las tiendas, para llamarlos desde los de los mapas. `mart` y `special`: cómo se llaman los comunes a los que sustituyen. */
export const shopScripts = (source: HeartGoldSource, machines: ReadonlyMap<string, string>, hasItem: (id: string) => boolean, names: { readonly mart: string; readonly special: string }): Record<string, AnyLabel> => {
  const text = source.text('src/scrcmd_mart.c');
  const labels: Record<string, AnyLabel> = {};
  const list = (name: string, constants: readonly string[]): string => {
    const items = constants.map((c) => itemId(c, machines)).filter(hasItem);
    labels[`Shop_${name}`] = { kind: 'script', commands: [...items.map((i) => cmd('hword', `ITEM_${i.toUpperCase()}`)), cmd('hword', 'ITEM_NONE')] };
    labels[`Script_Shop_${name}`] = { kind: 'script', commands: [cmd('message', 'gText_HowMayIServeYou'), cmd('waitmessage'), cmd('pokemart', `Shop_${name}`), cmd('msgbox', 'gText_PleaseComeAgain'), cmd('return')] };
    return `Script_Shop_${name}`;
  };
  const byBadges = [...text.matchAll(/^\s*\{ (ITEM_\w+),\s*(\d+)\s*\},$/gm)].map((m) => ({ item: m[1] ?? '', tier: Number(m[2]) })).filter((i) => i.tier <= TIERS.length);
  labels['Script_Shop_CountBadge'] = { kind: 'script', commands: [cmd('addvar', COUNT, 1), cmd('return')] };
  labels[names.mart] = {
    kind: 'script',
    commands: [
      cmd('setvar', COUNT, 0), ...Array.from({ length: BADGES }, (_, i) => cmd('call_if_set', badgeFlag(String(i)), 'Script_Shop_CountBadge')),
      ...TIERS.map((badges, i) => ({ badges, script: list(`Mart${i + 1}`, byBadges.filter((e) => e.tier <= i + 1).map((e) => e.item)) })).reverse().map(({ badges, script }) => cmd('goto_if_ge', COUNT, badges, script)),
      cmd('return'),
    ],
  };
  const lists = new Map([...text.matchAll(/^const u16 (_\w+)\[\] = \{([^}]*)\};/gm)].map((m) => [m[1] ?? '', (m[2] ?? '').match(/ITEM_\w+/g) ?? []]));
  const order = /_0210FA3C\[\] = \{([^}]*)\}/.exec(text)?.[1]?.match(/_\w+/g) ?? [];
  labels[names.special] = { kind: 'script', commands: [...order.map((name, i) => cmd('goto_if_eq', WHICH, i, list(`Special${i}`, lists.get(name) ?? []))), cmd('return')] };
  return labels;
};
