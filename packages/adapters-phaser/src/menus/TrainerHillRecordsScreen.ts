import { text as tr } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { BLACK, ScreenFade } from './screenFx';
import { MENU_DEPTH, textureKey, type MenuContext } from './ui';

const DATA_KEY = 'trainer_hill:data';

/** Lo que enseña el tablón: los textos (claves de strings-en.json) y el mejor tiempo de cada modo. */
export interface TrainerHillRecordsView {
  readonly title: string;
  readonly cleared: string;
  readonly time: string;
  readonly modes: readonly string[];
  readonly times: readonly { readonly minutes: number; readonly seconds: number; readonly fraction: number }[];
}

/**
 * El tablón de tiempos de la Colina Entrenador (CB2_ShowTrainerHillRecords, PrintOnTrainerHillRecordsWindow): el
 * marco de records_window, la ventana de texto en (2, 1) de 26 casillas de ancho con el título centrado y, por cada
 * modo, su nombre y debajo "TIME CLEARED x min. y.z sec." alineado a la derecha; entra desde negro y con A o B se va
 * a negro.
 */
export const runTrainerHillRecords = async (ctx: MenuContext, view: TrainerHillRecordsView): Promise<void> => {
  const { scene } = ctx;
  const depth = MENU_DEPTH + 40;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/trainer_hill.json'));
  });
  const image = (scene.cache.json.get(DATA_KEY) as { readonly recordsWindow?: string | null } | undefined)?.recordsWindow ?? null;
  if (image) {
    await ctx.load(() => {
      if (!scene.textures.exists(textureKey(image))) scene.load.image(textureKey(image), ctx.asset(image));
    });
  }
  const root = scene.add.container(0, 0).setScrollFactor(0).setDepth(depth);
  if (image) root.add(scene.add.image(0, 0, textureKey(image)).setOrigin(0));
  else root.add(scene.add.rectangle(0, 0, 240, 160, 0xffffff).setOrigin(0));
  // La ventana 0: (2, 1) casillas, 26 de ancho (0xD0 = 208 píxeles para alinear).
  const ox = 16;
  const oy = 8;
  const width = 0xd0;
  const colors = TEXT_COLORS.dark;
  const title = tr(view.title);
  root.add(new GbaText(scene, ox + Math.floor((width - measureText('normal', title)) / 2), oy + 2, title, { colors }));
  let y = 18;
  view.modes.forEach((mode, i) => {
    root.add(new GbaText(scene, ox, oy + y, tr(mode), { colors }));
    y += 15;
    const t = view.times[i] ?? { minutes: 59, seconds: 59, fraction: 99 };
    const time = tr(view.time, {
      STR_VAR_1: String(t.minutes).padStart(2, ' '),
      STR_VAR_2: String(t.seconds).padStart(2, ' '),
      STR_VAR_3: String(t.fraction).padStart(2, '0'),
    });
    const line = `${tr(view.cleared)}${time}`;
    root.add(new GbaText(scene, ox + width - measureText('normal', line), oy + y, line, { colors }));
    y += 17;
  });
  const fade = new ScreenFade(scene, BLACK, 1);
  try {
    await fade.to(BLACK, 0, 16);
    await ctx.input.next(['a', 'b']);
    ctx.sound('select');
    await fade.to(BLACK, 1, 16);
  } finally {
    root.destroy(true);
    fade.destroy();
  }
};
