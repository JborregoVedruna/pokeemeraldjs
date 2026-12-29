/** Cuántos bytes se copian y desde cuánto más atrás, y cuántos ocupa la orden, según la clase de compresión de DS. */
const copyAt = (data: Buffer, at: number, long: boolean): readonly [length: number, back: number, size: number] => {
  const high = (data[at] ?? 0) >> 4;
  // La de siempre (0x10), y la larga (0x11) cuando la copia es corta: cuatro bits de largo y doce de distancia.
  if (!long || high > 1) return [high + (long ? 1 : 3), (data.readUInt16BE(at) & 0xfff) + 1, 2];
  // Copias medianas (ocho bits de largo) y largas (dieciséis).
  if (high === 0) return [((data.readUIntBE(at, 3) >> 12) & 0xff) + 0x11, (data.readUIntBE(at, 3) & 0xfff) + 1, 3];
  const word = data.readUInt32BE(at);
  return [((word >>> 12) & 0xffff) + 0x111, (word & 0xfff) + 1, 4];
};

/** Descomprime un fichero con LZ de DS (MI_UncompressLZ, 0x10 o 0x11 en su primer byte); los demás los devuelve tal cual. */
export const unpackLz = (data: Buffer): Buffer => {
  const kind = data[0];
  if (kind !== 0x10 && kind !== 0x11) return data;
  // La cabecera: la clase y, en los otros tres bytes, cuánto ocupa descomprimido.
  const out = Buffer.alloc(data.readUIntLE(1, 3));
  let at = 4;
  for (let to = 0; to < out.length;) {
    // Cada ocho trozos, un byte dice cuáles son copias de lo ya escrito y cuáles un byte suelto.
    const flags = data[at++] ?? 0;
    for (let bit = 7; bit >= 0 && to < out.length; bit--) {
      if (!((flags >> bit) & 1)) {
        out[to++] = data[at++] ?? 0;
        continue;
      }
      const [length, back, size] = copyAt(data, at, kind === 0x11);
      at += size;
      // Byte a byte, porque la copia puede pisarse a sí misma.
      for (let i = 0; i < length && to < out.length; i++, to++) out[to] = out[to - back] ?? 0;
    }
  }
  return out;
};
