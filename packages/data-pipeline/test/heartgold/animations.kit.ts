/** Animaciones de DS hechas a mano para las pruebas: de huesos, de dibujos, corridas y transparencias. */
import { dictionaryOf, fx16, nitroOf, u16, u32 } from './nitro';

/** Un fichero de animación con una sola, y esos datos dentro. */
export const animation = (magic: string, body: Buffer): Buffer => {
  const head = dictionaryOf([['a', u32(0)]]);
  // La animación va detrás del índice; se apunta dónde.
  return nitroOf(magic, Buffer.concat([Buffer.from('XXX0'), u32(0), dictionaryOf([['a', u32(8 + head.length)]]), body]));
};
/** Una animación de huesos. `tables`: los giros por eje y los de cinco números; `data`: las curvas, detrás de los huesos. */
export const joints = (frames: number, tracks: readonly Buffer[], { pivots = Buffer.alloc(0) as Buffer, turns = Buffer.alloc(0) as Buffer, data = Buffer.alloc(0) as Buffer } = {}): Buffer => {
  const header = 0x14 + tracks.length * 2 + (tracks.length % 2) * 2;
  const starts = tracks.map((_, i) => header + tracks.slice(0, i).reduce((n, t) => n + t.length, 0));
  const end = header + tracks.reduce((n, t) => n + t.length, 0);
  return animation('BCA0', Buffer.concat([
    Buffer.from('J\0AC', 'latin1'), u16(frames, tracks.length), u32(0, end + data.length, end + data.length + pivots.length), u16(...starts), ...(tracks.length % 2 ? [u16(0)] : []), ...tracks, data, pivots, turns,
  ]));
};

/** Cambia el dibujo del material `mat`: el `t` y, desde el fotograma 2, el `u`. */
export const swaps = (): Buffer => {
  const dictionary = dictionaryOf([['mat', Buffer.concat([u16(2, 0, 0), u16(0)])]]);
  const [values, names] = [12 + dictionary.length, 12 + dictionary.length + 8];
  dictionary.writeUInt16LE(values, dictionary.readUInt16LE(6) + 4 + 6);
  const text = (...list: string[]): Buffer => Buffer.concat(list.map((n) => Buffer.from(n.padEnd(16, '\0'), 'latin1')));
  return animation('BTP0', Buffer.concat([Buffer.from('M\0PT', 'latin1'), u16(4), Buffer.from([2, 1]), u16(names, names + 32), dictionary, u16(0), Buffer.from([0, 0]), u16(2), Buffer.from([1, 0]), text('t', 'u', 'p')]));
};

/** El material `mat` se corre: siempre un cuarto a lo ancho, y cada vez más a lo alto. */
export const scrolls = (): Buffer => {
  const constant = 0x20000000;
  const curves = u32(constant, 4096, constant, 4096, constant, 0, constant, 1024, 0x10000000 | 2, 0);
  const dictionary = dictionaryOf([['mat', curves]]);
  // Dónde están los dos valores de la última curva: detrás del índice.
  dictionary.writeUInt32LE(8 + dictionary.length, dictionary.readUInt16LE(6) + 4 + 36);
  return animation('BTA0', Buffer.concat([Buffer.from('M\0AT', 'latin1'), u16(2, 0), dictionary, fx16(0, 0.5)]));
};
/** El material `mat` se va; el material `fijo` está siempre igual. */
export const fades = (): Buffer => {
  const at = 8 + dictionaryOf([['mat', Buffer.alloc(20)], ['fijo', Buffer.alloc(20)]]).length;
  return animation('BMA0', Buffer.concat([Buffer.from('M\0AM', 'latin1'), u16(2, 0), dictionaryOf([['mat', u32(0, 0, 0, 0, at)], ['fijo', u32(0, 0, 0, 0, 0x20000000 | 31)]]), Buffer.from([31, 0])]));
};
