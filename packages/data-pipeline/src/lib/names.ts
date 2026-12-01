/** SPECIES_MR_MIME -> "mr_mime" */
export const constToId = (constant: string, prefix: string): string =>
  constant.trim().replace(new RegExp(`^${prefix}`), '').toLowerCase();

/** MAP_LITTLEROOT_TOWN -> clave para buscar en el índice de mapas. */
export const isNoneConstant = (value: string): boolean => /_NONE$/.test(value.trim()) || value.trim() === '0';
