/** SPECIES_MR_MIME -> "mr_mime" */
export const constToId = (constant: string, prefix: string): string =>
  (prefix === 'SPECIES_' ? baseForm(constant) : constant).trim().replace(new RegExp(`^${prefix}`), '').toLowerCase();

/** SPECIES_CASTFORM_NORMAL y SPECIES_DEOXYS_NORMAL son SPECIES_CASTFORM y SPECIES_DEOXYS, que es como se exportan. */
export const baseForm = (constant: string): string => constant.replace(/^((?:SPECIES_)?(?:CASTFORM|DEOXYS))_NORMAL$/, '$1');

/** MAP_LITTLEROOT_TOWN -> clave para buscar en el índice de mapas. */
export const isNoneConstant = (value: string): boolean => /_NONE$/.test(value.trim()) || value.trim() === '0';

/** Los nombres antiguos de objetos (`ITEM_X_DEFEND = ITEM_X_DEFENSE` en items.h) y el que tienen ahora. */
export const itemAliases = (itemsHeader: string): ReadonlyMap<string, string> =>
  new Map([...itemsHeader.matchAll(/^\s*(ITEM_[A-Z0-9_]+)\s*=\s*(ITEM_[A-Z0-9_]+)/gm)].map((m) => [m[1] ?? '', m[2] ?? '']));

/** Los nombres antiguos de los movimientos (`MOVE_FAINT_ATTACK = MOVE_FEINT_ATTACK` en moves.h) y el que tienen ahora. */
export const moveAliases = (movesHeader: string): ReadonlyMap<string, string> =>
  new Map([...movesHeader.matchAll(/^\s*(MOVE_[A-Z0-9_]+)\s*=\s*(MOVE_[A-Z0-9_]+)/gm)].map((m) => [m[1] ?? '', m[2] ?? '']));
