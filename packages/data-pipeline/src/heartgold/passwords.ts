/** Las contraseñas de Primo (src/field/primo_password.c): sus premios y los ocho fondos de caja que dan, a estilo GBA. */
import type { PasswordRules } from '@pokejs/core';
import { encodeRgba } from '../lib/png';
import type { Picture } from './characters';
import { unpackLz } from './lz';
import { cut } from './pictures';
import { paintScreen } from './screens';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';

/** Los ficheros de las cajas del PC, y dónde están las casillas, los colores y el fondo de cada dibujo (PCBox_LoadWallpaperChars). */
const BOXES = { narc: 'a/0/1/9', tiles: 0x10, palette: 0x28, screen: 0xf } as const;
/** Los de regalo: van detrás de los dieciséis de siempre. En el banco de textos, su nombre. */
const BONUS = { first: 16, count: 8, bank: '0024', text: 51 } as const;
/** El número del primero entre los dibujos del motor: 16 es el de Walda. */
const FIRST_PICTURE = 17;
/** De las 160 filas de DS a las 144 de GBA: el rótulo (y el hueco de debajo, más corto) y la caja. */
const ROWS = [[11, 24], [36, 120]] as const;
const [LEFT, WIDTH] = [4, 160] as const;

/** Las contraseñas del juego. En DS se escribían con palabras de su chat; aquí, con las del de GBA, que son otras. */
export const PASSWORDS: PasswordRules = {
  groups: ['status', 'battle', 'feelings', 'conditions'], title: 'passwords.title', hint: 'passwords.hint', noSave: 'passwords.no_save',
  rewards: [...Array.from({ length: BONUS.count }, (_, i) => `passwords.wallpaper_${i}`), ...['mareep', 'wooper', 'slugma'].map((species) => `passwords.${species}`)],
};

/** Los nombres de los fondos de regalo. */
export const bonusWallpaperNames = (bank: (id: string) => readonly string[]): string[] => bank(BONUS.bank).slice(BONUS.text, BONUS.text + BONUS.count);

/** Los fondos de regalo, en su sitio de los del motor. Sin los ficheros, ninguno. */
export const bonusWallpapers = (source: HeartGoldSource): Picture[] => {
  if (!source.exists(`files/${BOXES.narc}`)) return [];
  const files = source.narc(BOXES.narc).map(unpackLz);
  return Array.from({ length: BONUS.count }, (_, i) => {
    const [tiles, palette, screen] = [BOXES.tiles + BONUS.first + i, BOXES.palette + BONUS.first + i, BOXES.screen].map((n) => files[n] as Buffer) as [Buffer, Buffer, Buffer];
    const whole = paintScreen({ tiles, palette, screen });
    // El rótulo y la caja, uno debajo de otro, sin las filas que sobran.
    const parts: Texture[] = ROWS.map(([top, height]) => cut(whole, LEFT, top, WIDTH, height));
    const rgba = Buffer.concat(parts.map((part) => part.rgba));
    return { path: `storage/wallpaper_${FIRST_PICTURE + i}.png`, png: encodeRgba(WIDTH, rgba.length / WIDTH / 4, rgba) };
  });
};
