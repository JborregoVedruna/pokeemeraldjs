/** SPECIES_MR_MIME -> "mr_mime" */
export const constToId = (constant: string, prefix: string): string =>
  (prefix === 'SPECIES_' ? baseForm(constant) : constant).trim().replace(new RegExp(`^${prefix}`), '').toLowerCase();

/** SPECIES_CASTFORM_NORMAL y SPECIES_DEOXYS_NORMAL son SPECIES_CASTFORM y SPECIES_DEOXYS, que es como se exportan. */
export const baseForm = (constant: string): string => constant.replace(/^((?:SPECIES_)?(?:CASTFORM|DEOXYS))_NORMAL$/, '$1');

/** MAP_LITTLEROOT_TOWN -> clave para buscar en el índice de mapas. */
export const isNoneConstant = (value: string): boolean => /_NONE$/.test(value.trim()) || value.trim() === '0';
