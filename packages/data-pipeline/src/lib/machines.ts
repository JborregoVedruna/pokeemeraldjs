import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** ITEM_TM_FOCUS_PUNCH -> MOVE_FOCUS_PUNCH, ITEM_HM_CUT -> MOVE_CUT. */
export const machineMove = (itemConstant: string): string | null => {
  const m = /^ITEM_(?:TM|HM)_(\w+)$/.exec(itemConstant);
  return m?.[1] ? `MOVE_${m[1]}` : null;
};

/** ¿Es una MO? */
export const isHm = (itemConstant: string): boolean => itemConstant.startsWith('ITEM_HM_');

/**
 * Las MT y MO del juego (FOREACH_TM y FOREACH_HM de include/constants/tms_hms.h), en su orden: objeto -> movimiento.
 */
export const exportedMachines = (root: string): Map<string, string> => {
  const text = readFileSync(join(root, 'include/constants/tms_hms.h'), 'utf8');
  const out = new Map<string, string>();
  for (const kind of ['TM', 'HM']) {
    const list = new RegExp(`#define FOREACH_${kind}\\(F\\)((?:[^\\n]*\\\\\\r?\\n)*[^\\n]*)`).exec(text)?.[1] ?? '';
    for (const m of list.matchAll(/\bF\((\w+)\)/g)) out.set(`ITEM_${kind}_${m[1]}`, `MOVE_${m[1]}`);
  }
  return out;
};
