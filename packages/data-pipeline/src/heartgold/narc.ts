/** Los ficheros que lleva dentro un NARC (el contenedor de los cartuchos de NDS), por orden. Lanza un error si no lo es. */
export const readNarc = (data: Buffer): Buffer[] => {
  if (data.toString('latin1', 0, 4) !== 'NARC') throw new Error('no es un NARC');
  const table = 0x10;
  const count = data.readUInt32LE(table + 8);
  const names = table + data.readUInt32LE(table + 4);
  const base = names + data.readUInt32LE(names + 4) + 8;
  return Array.from({ length: count }, (_, i) =>
    data.subarray(base + data.readUInt32LE(table + 12 + 8 * i), base + data.readUInt32LE(table + 16 + 8 * i)));
};

/** Un diccionario de Nitro: el nombre de cada entrada y dónde están sus datos. */
export const readDictionary = (data: Buffer, at: number): { readonly name: string; readonly at: number }[] => {
  const count = data[at + 1] ?? 0;
  const entries = at + data.readUInt16LE(at + 6);
  const unit = data.readUInt16LE(entries);
  const names = entries + data.readUInt16LE(entries + 2);
  return Array.from({ length: count }, (_, i) => ({
    name: data.toString('latin1', names + 16 * i, names + 16 * i + 16).replace(/\0.*$/s, ''),
    at: entries + 4 + unit * i,
  }));
};
