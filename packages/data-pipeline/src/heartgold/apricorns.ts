/** Los Bonguris: los árboles que los dan (`src/apricorn_tree_sys.c`), su caja y las Balls que hace Kurt (`src/apricorn_box.c`). */
import type { ScriptCommand } from '@pokejs/core';
import { hasAthletics } from './athleticsScripts';
import { itemId } from './ids';
import type { AnyLabel } from './scripts';
import type { HeartGoldSource } from './source';

/** Cada Bonguri, en el orden del original: el final de su constante y del dibujo de su árbol, y su objeto. */
const COLORS = [
  ['RED', 'r', 'red_apricorn'], ['YLW', 'y', 'yellow_apricorn'], ['BLU', 'b', 'blue_apricorn'], ['GRN', 'g', 'green_apricorn'], ['PNK', 'p', 'pink_apricorn'], ['WHT', 'w', 'white_apricorn'], ['BLK', 'bk', 'black_apricorn'],
] as const;
/** Los objetos de la caja. */
export const APRICORNS: readonly string[] = COLORS.map(([, , item]) => item);

/** La bandera de que ya se tiene la batidora: la regala el puesto de zumo del Pokéathlon. */
const BLENDER_FLAG = 'FLAG_UNK_997';
/** Los nombres que salen en los guiones: el árbol con el que se habla, lo que da y si le queda; y las órdenes del motor. */
export const APRICORN_VARS = { tree: 'VAR_APRICORN_TREE', item: 'VAR_APRICORN', left: 'VAR_APRICORN_LEFT' } as const;
export const APRICORN_SCRIPTS = { pick: 'Script_Apricorn_Pick', box: 'Script_Apricorn_Box', order: 'Script_Apricorn_Order', look: 'LookAtApricorns', choose: 'ChooseApricorns', total: 'CountApricorns' } as const;
/** El encargo de Kurt: cuántas Balls, cuáles y si aún las está haciendo. */
export const KURT = { balls: 'VAR_KURT_BALLS', ball: 'VAR_KURT_BALL', busy: 'FLAG_DAILY_KURT_MAKING_BALLS' } as const;
/** El guion común de todos los árboles. */
const TREE_SCRIPT = 'Script_0150_000';

/** Un árbol: el dibujo con su fruto y lo que da. */
export interface ApricornTree {
  readonly graphicsId: string;
  readonly item: string;
}

/** Los árboles por su número; ninguno si el decompilado no los trae. */
export const readTrees = (source: HeartGoldSource): readonly ApricornTree[] => {
  const file = 'src/apricorn_tree_sys.c';
  if (!source.exists(file)) return [];
  const table = /sTreeApricorns\[\w+\] = \{([\s\S]*?)\n\};/.exec(source.text(file))?.[1] ?? '';
  return [...table.matchAll(/APRICORN_(\w+)/g)].flatMap((m) => {
    const color = COLORS.find(([constant]) => constant === m[1]);
    return color ? [{ graphicsId: `bonguri_${color[1]}`, item: color[2] }] : [];
  });
};

/** La bandera de que ya se ha cogido el de ese árbol: se borra cada día, y entonces vuelve a salir. */
export const pickedFlag = (tree: number): string => `FLAG_DAILY_APRICORN_${tree}`;
/** El guion de un árbol. */
export const treeScript = (tree: number): string => `Script_Apricorn_${tree}`;
/** El nombre en su mapa del árbol con fruto; debajo está el vacío. */
export const fruitName = (tree: number): string => `obj_apricorn_${tree}`;

/** Una orden de guion del motor. */
const cmd = (op: string, ...args: (string | number)[]): ScriptCommand => ({ op, args }) as ScriptCommand;
/** Un guion con esas órdenes. */
const script = (...commands: ScriptCommand[]): AnyLabel => ({ kind: 'script', commands });
/** Un objeto como lo nombran los guiones. */
const item = (id: string): string => `ITEM_${id.toUpperCase()}`;

/** Las Balls que hace Kurt, por orden de Bonguri. */
const ballsOf = (source: HeartGoldSource): string[] =>
  [...(/sApricornBallItems\[\] = \{([\s\S]*?)\n\};/.exec(source.text('src/apricorn_box.c'))?.[1] ?? '').matchAll(/ITEM_\w+/g)].map((m) => itemId(m[0], new Map()));

/** Los guiones de los árboles, de la caja y del encargo. */
export const apricornScripts = (source: HeartGoldSource): Record<string, AnyLabel> => {
  const trees = readTrees(source);
  if (trees.length === 0) return {};
  const { tree, left } = APRICORN_VARS;
  const out: Record<string, AnyLabel> = {
    // La caja, desde la mochila: lo que hay de cada uno, y la batidora del zumo cuando ya se tiene.
    [APRICORN_SCRIPTS.box]: script(cmd('lockall'), ...(hasAthletics(source) ? [cmd('goto_if_set', BLENDER_FLAG, `${APRICORN_SCRIPTS.box}_Blender`)] : []), cmd('special', APRICORN_SCRIPTS.look), cmd('releaseall'), cmd('end')),
    ...(hasAthletics(source) ? { [`${APRICORN_SCRIPTS.box}_Blender`]: script(cmd('athletics', 'juice', 0), cmd('releaseall'), cmd('end')) } : {}),
    // Al sacudir el árbol cae el fruto: cada uno quita el suyo.
    [APRICORN_SCRIPTS.pick]: script(cmd('playse', 'SEQ_SE_GS_KI_YURERU'), cmd('delay', 32), cmd('playse', 'SEQ_SE_GS_FW255E'), ...trees.map((_, i) => cmd('call_if_eq', tree, i, `${treeScript(i)}_Fall`)), cmd('delay', 16), cmd('return')),
    // Lo que se le da a Kurt (VAR_0x8004 y VAR_0x8005) sale de la mochila y queda apuntada la Ball que toca.
    [APRICORN_SCRIPTS.order]: script(
      cmd('copyvar', KURT.balls, 'VAR_0x8005'), cmd('removeitem', 'VAR_0x8004', 'VAR_0x8005'),
      ...ballsOf(source).map((_, i) => cmd('call_if_eq', 'VAR_0x8004', item(APRICORNS[i] ?? ''), `${APRICORN_SCRIPTS.order}_${i}`)), cmd('return'),
    ),
  };
  ballsOf(source).forEach((ball, i) => (out[`${APRICORN_SCRIPTS.order}_${i}`] = script(cmd('setvar', KURT.ball, item(ball)), cmd('return'))));
  trees.forEach((t, i) => {
    // Se apunta qué árbol es, qué da y si queda, y se sigue con el guion de todos.
    out[treeScript(i)] = script(cmd('setvar', tree, i), cmd('setvar', APRICORN_VARS.item, item(t.item)), cmd('setvar', left, 1), cmd('call_if_set', pickedFlag(i), `${treeScript(i)}_Empty`), cmd('goto', TREE_SCRIPT));
    out[`${treeScript(i)}_Empty`] = script(cmd('setvar', left, 0), cmd('return'));
    out[`${treeScript(i)}_Fall`] = script(cmd('setflag', pickedFlag(i)), cmd('removeobject', fruitName(i)), cmd('return'));
  });
  return out;
};
