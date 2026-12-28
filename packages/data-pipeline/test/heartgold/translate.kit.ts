import type { ScriptCommand } from '@pokejs/core';
import { ScriptRefs } from '../../src/heartgold/refs';
import { parseBlocks } from '../../src/heartgold/scriptSource';
import { translateBank, type Label, type TranslateContext, type Translated } from '../../src/heartgold/translate';
import { sourceOf } from './nitro';

/** Los números de los guiones comunes, como los pone el juego. */
export const STD = '#define std_nurse_joy 2000\n#define std_item 7000\n#define std_hidden 8000\n#define std_rock 10001\n#define std_field_cut 10002\n#define std_receive_accessory 10003\n#define std_give_item_verbose 10004\n';
export const BANKS_C = 'static const struct ScriptBankMapping sScriptBankMapping[4] = {\n    { std_hidden, NARC_scr_seq_scr_seq_0142_bin, NARC_msg_msg_0142_bin },\n    { std_item, NARC_scr_seq_scr_seq_0141_bin, NARC_msg_msg_0141_bin },\n    { 10000, NARC_scr_seq_scr_seq_0003_bin, NARC_msg_msg_0040_bin },\n    { std_nurse_joy, NARC_scr_seq_scr_seq_0002_bin, NARC_msg_msg_0014_bin },\n};\n';

/** Los guiones comunes de prueba. */
export const refsOf = (): ScriptRefs => new ScriptRefs(sourceOf({ 'include/constants/std_script.h': STD, 'src/script_manager.c': BANKS_C }));

/** Un contexto de prueba, y las órdenes que no se han sabido traducir. */
export const contextOf = (extra: Partial<TranslateContext> = {}): TranslateContext & { readonly lost: string[] } => {
  const lost: string[] = [];
  const lower = (prefix: string) => (c: string): string => c.replace(prefix, '').toLowerCase();
  return {
    refs: refsOf(), messages: '0542', origin: { x: 100, z: 200 }, people: new Map([['obj_T20_mama', 1], ['obj_T20_silver', 3]]), places: new Map(), constants: new Map([['MI_NUMERO', 42]]),
    ratings: [{ upTo: [[10, 5], [20, 6]], complete: { male: 7, female: 8 } }], item: lower('ITEM_'), species: lower('SPECIES_'), move: lower('MOVE_'),
    map: (c) => (c === 'MAP_CASA' ? { name: 'Casa', origin: { x: 10, z: 20 } } : null), message: (bank, i) => `${bank}:${i}`, missing: (op) => void lost.push(op), lost, ...extra,
  };
};

/** Las órdenes de una marca, en una línea; las de los guiones de ayuda, entre llaves en su sitio. */
export const lineOf = (labels: Readonly<Record<string, Label>>, name: string): string => {
  const label = labels[name];
  if (!label) return name;
  if (label.kind === 'movement') return label.steps.join(' ');
  return label.commands.map((c: ScriptCommand) => [c.op, ...c.args.map((a) => (typeof a === 'string' && /_(Extra\d+|Vanish|Appear)$/.test(a) ? `{${lineOf(labels, a)}}` : a))].join(' ')).join('; ');
};

/** Traduce un fichero de guiones del banco `T20`. */
export const translate = (text: string, context: TranslateContext = contextOf()): Translated => translateBank({ code: 'T20', number: '0842', blocks: parseBlocks(text) }, context);

/** Lo que sale de una sola orden (sin el `end` que cierra el guion). */
export const single = (line: string, context?: TranslateContext): string => lineOf(translate(`scr_seq_T20_000:\n\t${line}\n`, context).labels, 'Script_T20_000').replace(/(; )?end$/, '');
