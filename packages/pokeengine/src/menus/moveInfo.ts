import type Phaser from 'phaser';
import { text as tr, type MoveId } from '@pokejs/core';
import { GLYPH_BASE } from '../gba/GbaFonts';
import { GbaText, type TextColors } from '../gba/GbaText';
import type { MenuContext } from './ui';

/** Lo que exporta `bag`: los colores de la mochila y los de los datos de un movimiento. */
const DATA_KEY = 'bag:data';
/** Alto de cada fila. */
const ROW = 12;

/** ¿Es una MO? */
export const isHm = (itemId: string): boolean => itemId.startsWith('hm_');

/** Los datos de un movimiento (PrintTMHMMoveData, PrintMoveInfo): tipo, potencia, precisión y PP. */
export interface MoveInfo { readonly type: string; readonly power: number; readonly accuracy: number | null; readonly pp: number }

/** Los de un movimiento del catálogo. */
export const moveInfoOf = (ctx: MenuContext, moveId: MoveId): MoveInfo | null => {
  const move = ctx.catalog.moves.get(moveId);
  return move ? { type: String(move.type), power: move.power ?? 0, accuracy: move.accuracy ?? null, pp: move.pp } : null;
};

/** Número con el hueco del original a la izquierda (STR_CONV_MODE_RIGHT_ALIGN). */
export const padded = (n: number, digits: number): string => String(n).padStart(digits, String.fromCodePoint(GLYPH_BASE + 0x77));

/** Carga sus rótulos y los dibujos de los tipos. */
export const loadMoveInfo = async (ctx: MenuContext): Promise<void> => {
  const { scene } = ctx;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/bag.json'));
    for (const name of ['info_labels', 'info_types']) if (!scene.textures.exists(`bag:${name}`)) scene.load.image(`bag:${name}`, ctx.asset(`bag/${name}.png`));
  });
  const types = scene.textures.get('bag:info_types');
  if (!types.has('0')) for (let i = 0; i * ROW < types.getSourceImage().height; i++) types.add(String(i), 0, 0, i * ROW, 32, ROW);
};

/** Los dibuja con la esquina de sus rótulos en ese punto; sin movimiento, cuatro rayas. */
export const drawMoveInfo = (ctx: MenuContext, info: MoveInfo | null, x: number, y: number, depth: number): { destroy(): void }[] => {
  const { scene } = ctx;
  const data = (scene.cache.json.get(DATA_KEY) as { info: { types: string[]; colors: TextColors } }).info;
  const image = (key: string, dx: number, frame?: string): Phaser.GameObjects.Image => scene.add.image(x + dx, y, key, frame).setOrigin(0).setDepth(depth).setScrollFactor(0);
  const value = (n: number | null): string => (n === null ? tr('gText_ThreeDashes') : padded(n, 3));
  const values = info ? [value(info.power <= 1 ? null : info.power), value(info.accuracy || null), value(info.pp)] : [null, null, null, null].map(value);
  return [
    image('bag:info_labels', 0),
    ...(info ? [image('bag:info_types', 48, String(Math.max(0, data.types.indexOf(info.type))))] : []),
    ...values.map((v, i) => new GbaText(scene, x + 48 + 7, y + (i + 4 - values.length) * ROW, v, { colors: data.colors }).setDepth(depth).setScrollFactor(0)),
  ];
};
