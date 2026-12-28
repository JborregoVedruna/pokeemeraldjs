import { u16, u32 } from './nitro';

/** Un fichero de sonido de Nitro: `body` empieza en 0x18, que es donde lo buscan las canciones; las tablas de bancos y muestras, en 0x38. */
const boxed = (magic: string, at: number, body: Buffer): Buffer => {
  const header = Buffer.alloc(at);
  header.write(magic, 0, 'latin1');
  return Buffer.concat([header, body]);
};

/** Una canción (SSEQ) con esas órdenes. */
export const sequenceOf = (...bytes: number[]): Buffer => {
  const file = boxed('SSEQ', 0x1c, Buffer.from(bytes));
  file.writeUInt32LE(0x1c, 0x18);
  return file;
};

/** Una tabla de ficheros con sus sitios contados desde el principio del archivo. */
const tableOf = (magic: string, items: readonly Buffer[]): Buffer => {
  let at = 0x3c + 4 * items.length;
  const places = items.map((item) => { const here = at; at += item.length; return here; });
  return boxed(magic, 0x38, Buffer.concat([u32(items.length, ...places), ...items]));
};

/** Una muestra: 0, PCM de 8 bits; 1, de 16; 2, ADPCM. `loop`: dónde empieza a repetirse, en palabras. */
export const waveOf = (type: number, data: Buffer, loop: number | null = null, rate = 8000): Buffer =>
  Buffer.concat([Buffer.from([type, loop === null ? 0 : 1]), u16(rate, 0, loop ?? 0), u32(data.length / 4 - (loop ?? 0)), data]);

/** Un archivo de muestras (SWAR). */
export const wavesOf = (...waves: readonly Buffer[]): Buffer => tableOf('SWAR', waves);

/** Un instrumento simple: qué muestra, de qué archivo, su nota, su envolvente y su lado. */
export const voiceOf = (index: number, slot = 0, key = 60, env: readonly [number, number, number, number] = [127, 127, 127, 127], pan = 64): Buffer => Buffer.concat([u16(index, slot), Buffer.from([key, ...env, pan])]);

/** Un banco de instrumentos (SBNK): el tipo de cada uno y sus datos. */
export const bankOf = (...instruments: readonly (readonly [kind: number, data: Buffer])[]): Buffer => {
  const file = tableOf('SBNK', instruments.map(([, data]) => data));
  instruments.forEach(([kind], i) => file.writeUInt32LE((kind | (file.readUInt32LE(0x3c + 4 * i) << 8)) >>> 0, 0x3c + 4 * i));
  return file;
};

/** Un SDAT con esas canciones (una sin nombre si es ''), un banco y un archivo de muestras. */
export const archiveOf = (songs: readonly (readonly [name: string, data: Buffer, bank?: number])[], bank: Buffer, waves: Buffer): Buffer => {
  const files = [...songs.map(([, data]) => data), bank, waves];
  const table = (items: readonly (Buffer | null)[], from: number): Buffer => {
    let at = from + 4 + 4 * items.length;
    const places = items.map((item) => { if (!item) return 0; const here = at; at += item.length; return here; });
    return Buffer.concat([u32(items.length, ...places), ...items.flatMap((i) => i ?? [])]);
  };
  const symbols = Buffer.concat([Buffer.from('SYMB'), u32(0, 0x10, 0), table(songs.map(([name]) => (name ? Buffer.from(`${name}\0`, 'latin1') : null)), 0x10)]);
  const sequences = table(songs.map(([, , b], i) => Buffer.concat([u16(i, 0, b ?? 0), Buffer.from([100, 64, 5, 0, 0, 0])])), 0x20);
  const banks = table([Buffer.concat([u16(songs.length, 0, 0, 0xffff, 0xffff, 0xffff)])], 0x20 + sequences.length);
  const archives = table([Buffer.concat([u16(songs.length + 1), Buffer.alloc(10)])], 0x20 + sequences.length + banks.length);
  const info = Buffer.concat([Buffer.from('INFO'), u32(0, 0x20, 0, 0x20 + sequences.length, 0x20 + sequences.length + banks.length, 0, 0), sequences, banks, archives]);
  const [symbolsAt, infoAt] = [0x40, 0x40 + symbols.length];
  const fatAt = infoAt + info.length;
  let at = fatAt + 12 + 16 * files.length;
  const fat = Buffer.concat([Buffer.from('FAT '), u32(0, files.length), ...files.map((f) => { const here = at; at += f.length; return u32(here, f.length, 0, 0); })]);
  const header = Buffer.alloc(0x40);
  header.write('SDAT', 0, 'latin1');
  u32(symbolsAt, symbols.length, infoAt, info.length, fatAt, fat.length).copy(header, 0x10);
  return Buffer.concat([header, symbols, info, fat, ...files]);
};
