import type { HeartGoldSource } from './source';
import type { RawBlock } from './scriptSource';

/** Órdenes que toman un objeto; si se lo dan en una variable, lo que valía esa variable era un objeto. */
const TAKES_ITEM = /^(GoToIfNoItemSpace2?|HasItem|HasSpaceForItem|GiveItem\w*|TakeItem\w*|BufferItemName\w*|GetItemQuantity)$/;
/** Guiones comunes que dan el objeto de VAR_SPECIAL_x8004. */
const GIVES = /give_item|obtain_item/;
const ENDS = new Set(['End', 'Return', 'GoTo']);

/** El nombre (`ITEM_…`) de cada número de objeto del original. */
export const itemsByNumber = (source: HeartGoldSource): ReadonlyMap<number, string> =>
  new Map([...source.constants('include/constants/items.h')].filter(([name]) => name.startsWith('ITEM_')).reverse().map(([name, value]) => [value, name]));

/**
 * Los objetos se numeran distinto en el original y en el motor: donde un guion mete en una variable el número de un objeto (`SetVar x8004, 1`) se
 * pone su nombre. Se sabe que es un objeto porque, siguiendo el guion, alguna orden usa esa variable como tal antes de que cambie.
 */
export const nameItems = (blocks: readonly RawBlock[], items: ReadonlyMap<number, string>): RawBlock[] => {
  const byName = new Map(blocks.map((b, i) => [b.name, i] as const));
  const usedAsItem = (variable: string, start: number, from: number, seen: Set<number>): boolean => {
    for (let [block, at] = [start, from]; block < blocks.length; block++, at = 0) {
      for (const { op, args } of (blocks[block]?.commands ?? []).slice(at)) {
        // El objeto va lo primero, menos al escribir su nombre; lo demás es cuántos y dónde se deja la respuesta.
        if (TAKES_ITEM.test(op) && args[op.startsWith('Buffer') ? 1 : 0] === variable) return true;
        if (op === 'CallStd' && GIVES.test(args[0] ?? '')) return variable === 'VAR_SPECIAL_x8004';
        // Si se copia a otra variable, se sigue también esa.
        if (/^(Copy|SetOrCopy)Var$/.test(op) && args[1] === variable && usedAsItem(args[0] ?? '', block, (blocks[block]?.commands ?? []).findIndex((c) => c.args === args) + 1, new Set(seen))) return true;
        if (args[0] === variable && /^(Set|Copy|Add|Sub|SetOrCopy)Var$/.test(op)) return false;
        for (const target of args.flatMap((arg) => byName.get(arg) ?? [])) {
          if (seen.has(target)) continue;
          seen.add(target);
          if (usedAsItem(variable, target, 0, seen)) return true;
        }
        if (ENDS.has(op)) return false;
      }
    }
    return false;
  };
  return blocks.map((block, i) => ({
    ...block,
    commands: block.commands.map((command, at) => {
      const [variable = '', value = ''] = command.args;
      const item = command.op === 'SetVar' && /^[1-9]\d*$/.test(value) ? items.get(Number(value)) : undefined;
      return item && usedAsItem(variable, i, at + 1, new Set()) ? { op: command.op, args: [variable, item] } : command;
    }),
  }));
};
