/** Lo de antes de jugar: la portada, la bienvenida de Oak y la mesa de los Pokémon del profesor Elm, con aspecto de GBA. */
import { encodeRgba } from '../lib/png';
import type { Picture } from './characters';
import { cut, readPalette } from './pictures';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';

type Decode = (file: Buffer) => { readonly header: { readonly width: number; readonly height: number }; readonly pixels: Uint8Array };

/** Un fondo de DS (casillas en un PNG, mapa y colores). `clear`: el color que no se ve. */
export const drawScreen = (source: HeartGoldSource, decode: Decode, files: { readonly tiles: string; readonly map: string; readonly palette: string }, clear?: number): Texture => {
  const { header, pixels } = decode(source.binary(files.tiles));
  const map = source.binary(files.map);
  const palette = readPalette(source.binary(files.palette));
  const [width, height, across] = [map.readUInt16LE(0x18), map.readUInt16LE(0x1a), header.width / 8];
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const entry = map.readUInt16LE(0x24 + 2 * ((y >> 3) * (width / 8) + (x >> 3)));
    const tile = entry & 0x3ff;
    const [px, py] = [entry & 0x400 ? 7 - (x & 7) : x & 7, entry & 0x800 ? 7 - (y & 7) : y & 7];
    const color = pixels[(Math.floor(tile / across) * 8 + py) * header.width + (tile % across) * 8 + px] ?? 0;
    if (color !== clear) rgba.set([...(palette[color] ?? [0, 0, 0]), 255], (y * width + x) * 4);
  }
  return { width, height, rgba };
};

const TITLE = 'files/demo/title/titledemo/titledemo_000000';
/** Una textura en PNG. */
const png = ({ width, height, rgba }: Texture): Buffer => encodeRgba(width, height, rgba);

/** El rótulo y el resplandor de la portada, recortados a la pantalla de GBA. */
export const titlePictures = (source: HeartGoldSource, decode: Decode): Picture[] => {
  const logo = drawScreen(source, decode, { tiles: `${TITLE}03.png`, map: `${TITLE}00.NSCR`, palette: `${TITLE}04.NCLR` }, 0);
  const glow = drawScreen(source, decode, { tiles: `${TITLE}34.png`, map: `${TITLE}35.NSCR`, palette: `${TITLE}04.NCLR` });
  return [{ path: 'intro/title_logo.png', png: png(cut(logo, 16, 36, 240, 128)) }, { path: 'intro/title_glow.png', png: png(cut(glow, 16, 16, 240, 160)) }];
};

/** La mesa del laboratorio, vista desde arriba, con un hueco por Poké Ball. `spots`: el centro de cada hueco. */
export const starterTable = (spots: readonly (readonly [number, number])[]): Buffer => {
  const [width, height] = [240, 160];
  const rgba = new Uint8Array(width * height * 4);
  const FLOOR = [[232, 240, 232], [216, 224, 216]] as const;
  const colorAt = (x: number, y: number): readonly [number, number, number] => {
    if (x < 16 || x >= width - 16 || y < 24 || y >= 128) return FLOOR[((x >> 4) + (y >> 4)) & 1] ?? FLOOR[0];
    const edge = Math.min(x - 16, width - 17 - x, y - 24, 127 - y);
    if (edge < 2) return [64, 72, 88];
    if (y >= 116) return [120, 128, 152];
    for (const [cx, cy] of spots) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < 17) return [88, 96, 120];
      if (d < 20) return [248, 248, 248];
      if (d < 22) return [120, 128, 152];
    }
    return edge < 4 ? [232, 240, 248] : ((x + y) & 15) === 0 ? [200, 208, 224] : [184, 192, 208];
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rgba.set([...colorAt(x, y), 255], (y * width + x) * 4);
  return encodeRgba(width, height, rgba);
};
