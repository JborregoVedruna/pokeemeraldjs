import { measureText } from '../../gba/GbaFonts';
import { GbaText } from '../../gba/GbaText';
import type { PokemonData } from '@pokejs/core';
import { Layer, runFrames } from '../frameScreen';
import { LIST_IMAGES, PokenavList } from './list';
import { monTextPieces, type MonColors } from './monText';
import { DEPTH, type PokenavShell } from './shell';

const LIST = { left: 13, top: 1, width: 17, rows: 8 } as const;

export interface MonListOptions {
  readonly image: 'cond_results' | 'ribbon_list';
  readonly mons: readonly PokemonData[];
  readonly start: number;
  readonly colors: MonColors & { readonly fill: number };
  readonly info: { readonly fg: number; readonly shadow: number; readonly fill: number };
  /** El recuadro de la izquierda: textos y dónde acaban o empiezan. */
  describe(index: number): readonly { readonly text: string; readonly x?: number; readonly right?: number; readonly center?: true }[];
  /** Lo que va al final de la fila, alineado a la derecha. */
  readonly tail?: (mon: PokemonData) => string;
  /** Los letreros que entran al abrirla. */
  readonly headers: () => Promise<unknown>;
}

/** Una lista de Pokémon (los resultados de BUSCAR y los que tienen CINTAS): devuelve el elegido, o null al salir. */
export const runMonList = async (shell: PokenavShell, options: MonListOptions): Promise<number | null> => {
  const { ctx } = shell;
  const { scene } = ctx;
  const { mons, colors } = options;
  const images = [...LIST_IMAGES, options.image];
  await ctx.load(() => {
    for (const n of images) if (!scene.textures.exists(`pokenav:${n}`)) scene.load.image(`pokenav:${n}`, ctx.asset(`pokenav/${n}.png`));
  });
  const layer = new Layer(scene, 'pokenav', DEPTH.text);
  layer.keep(scene.add.rectangle(0, 0, 240, 160, colors.fill).setOrigin(0).setDepth(DEPTH.back).setScrollFactor(0));
  const list = new PokenavList(layer, {
    ...LIST, count: mons.length, start: options.start,
    row: (i) => {
      const mon = mons[i];
      if (!mon) return [];
      const row = monTextPieces(ctx, mon, colors).map((p) => new GbaText(scene, 8 + p.x, 1, p.text, { colors: p.colors, ...(p.font ? { font: p.font } : {}) }));
      const tail = options.tail?.(mon);
      if (tail) row.push(new GbaText(scene, 8 + 126 - measureText('normal', tail), 1, tail, { colors }));
      return row;
    },
  });
  layer.image(options.image, 0, 0, DEPTH.device + 0.5, 0);
  layer.keep(scene.add.rectangle(8, 48, 56, 16, options.info.fill).setOrigin(0).setDepth(DEPTH.sprites).setScrollFactor(0));
  let texts = new Layer(scene, 'pokenav', DEPTH.text);
  const showInfo = (): void => {
    texts.destroy();
    texts = new Layer(scene, 'pokenav', DEPTH.text);
    for (const { text, x = 0, right, center } of options.describe(list.index)) {
      const width = measureText('normal', text);
      texts.text(text, 8 + (center ? Math.floor((56 - width) / 2) : right === undefined ? x : right - width), 49, { colors: options.info });
    }
  };
  showInfo();
  await Promise.all([options.headers(), shell.fade('in')]);
  const picked = await runFrames<number | 'exit'>(ctx, (b) => {
    if (list.moving) return undefined;
    for (const d of ['up', 'down', 'left', 'right'] as const) {
      if (d === 'left' || d === 'right' ? !b.new(d) : !b.repeat(d)) continue;
      const moved = list.move(d);
      if (moved === false) return undefined;
      ctx.audio?.playSound('se_select');
      void moved.then(showInfo);
      return undefined;
    }
    return b.new('b') ? 'exit' : b.new('a') ? list.index : undefined;
  });
  ctx.audio?.playSound('se_select');
  await Promise.all([shell.fade('out'), picked === 'exit' ? shell.slideHeader('down') : null]);
  if (picked === 'exit') shell.clearLeft();
  list.destroy();
  texts.destroy();
  layer.destroy();
  return picked === 'exit' ? null : picked;
};
