import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { INITIAL_SCOPE, SOURCE_PATHS } from '../config';

/** ITEM_TM_FOCUS_PUNCH -> MOVE_FOCUS_PUNCH, ITEM_HM_CUT -> MOVE_CUT. */
export const machineMove = (itemConstant: string): string | null => {
  const m = /^ITEM_(?:TM|HM)_(\w+)$/.exec(itemConstant);
  return m?.[1] ? `MOVE_${m[1]}` : null;
};

export const isHm = (itemConstant: string): boolean => itemConstant.startsWith('ITEM_HM_');

/** Objetos ITEM_* que nombran los scripts de los mapas exportados. */
export const scopeItems = (root: string): Set<string> => {
  const referenced = new Set<string>();
  for (const map of INITIAL_SCOPE.maps) {
    const file = join(root, SOURCE_PATHS.mapsDir, map, 'scripts.inc');
    if (!existsSync(file)) continue;
    for (const m of readFileSync(file, 'utf8').matchAll(/\b(ITEM_[A-Z0-9_]+)\b/g)) if (m[1] && m[1] !== 'ITEM_NONE') referenced.add(m[1]);
  }
  // Los premios de la Colina Entrenador (sPrizeList* de trainer_hill.c), que da el motor (GiveChallengePrize).
  const hill = join(root, 'src/trainer_hill.c');
  if (existsSync(hill)) {
    for (const list of readFileSync(hill, 'utf8').matchAll(/sPrizeList\w+\[\]\s*=\s*\{([^}]*)\}/g)) {
      for (const m of (list[1] ?? '').matchAll(/\b(ITEM_[A-Z0-9_]+)\b/g)) if (m[1]) referenced.add(m[1]);
    }
  }
  return referenced;
};

/**
 * MT y MO que se exportan: las que dan o venden los mapas incluidos y todas las
 * MO (se necesitan para avanzar). Devuelve objeto -> movimiento.
 */
export const exportedMachines = (root: string): Map<string, string> => {
  const items = readFileSync(join(root, 'src/data/items.h'), 'utf8');
  const all = [...items.matchAll(/\[(ITEM_(?:TM|HM)_\w+)\]\s*=/g)].map((m) => m[1] ?? '');
  const referenced = scopeItems(root);
  const out = new Map<string, string>();
  for (const item of all) {
    const move = machineMove(item);
    if (move && (isHm(item) || referenced.has(item))) out.set(item, move);
  }
  return out;
};
