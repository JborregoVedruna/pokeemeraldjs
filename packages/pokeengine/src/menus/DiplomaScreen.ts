import { rawText, text as tr } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { BLACK, ScreenFade } from './screenFx';
import { MENU_DEPTH, textureKey, type MenuContext } from './ui';

const DATA_KEY = 'hall_of_fame:data';

/** Colores de los códigos {COLOR X}{SHADOW Y} del texto. */
const COLORS: Readonly<Record<string, TextColors>> = { RED: TEXT_COLORS.red, DARK_GRAY: TEXT_COLORS.dark };

/**
 * El diploma de la Pokédex (diploma.c): el fondo de 64×32 casillas desplazado al de Hoenn o al nacional, el texto en
 * la ventana de (5, 2) con sus colores y posiciones ({CLEAR n}, {CLEAR_TO n}, {COLOR …}); entra desde negro y con A o
 * B se va a negro.
 */
export const runDiploma = async (ctx: MenuContext, view: { readonly playerName: string; readonly national: boolean }): Promise<void> => {
  const { scene } = ctx;
  const depth = MENU_DEPTH + 40;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/hall_of_fame.json'));
  });
  const data = scene.cache.json.get(DATA_KEY) as { readonly diploma?: { readonly image: string; readonly nationalX: number; readonly regionalText: string } } | undefined;
  const diploma = data?.diploma;
  if (!diploma) return;
  await ctx.load(() => {
    if (!scene.textures.exists(textureKey(diploma.image))) scene.load.image(textureKey(diploma.image), ctx.asset(diploma.image));
  });
  const root = scene.add.container(0, 0).setScrollFactor(0).setDepth(depth);
  const bg = scene.add.image(0, 0, textureKey(diploma.image)).setOrigin(0).setCrop(view.national ? diploma.nationalX : 0, 0, 240, 160);
  bg.setX(view.national ? -diploma.nationalX : 0);
  root.add(bg);
  // DisplayDiplomaText: gText_PokedexDiploma con el nombre y NACIONAL o la región, desde (0, 1) de la ventana (40, 16).
  // rawText: con sus códigos de color y posición (text() los quita).
  const text = (rawText('gText_PokedexDiploma') ?? '')
    .replace(/\{PLAYER\}/g, view.playerName)
    .replace(/\{STR_VAR_1\}/g, tr(view.national ? 'gText_DexNational' : diploma.regionalText))
    .replace(/\\n/g, '\n');
  const ox = 40;
  let y = 17;
  for (const line of text.split('\n')) {
    let x = 0;
    let colors: TextColors = TEXT_COLORS.dark;
    for (const part of line.split(/(\{[A-Z_]+(?: [A-Z_0-9]+)?\})/)) {
      if (!part) continue;
      const code = /^\{([A-Z_]+)(?: ([A-Z_0-9]+))?\}$/.exec(part);
      if (code) {
        const [, name, arg] = code;
        if (name === 'CLEAR') x += Number(arg ?? 0);
        else if (name === 'CLEAR_TO') x = Number(arg ?? 0);
        else if (name === 'COLOR') colors = COLORS[arg ?? ''] ?? colors;
        continue;
      }
      root.add(new GbaText(scene, ox + x, y, part, { colors }));
      x += measureText('normal', part);
    }
    y += 16;
  }
  const fade = new ScreenFade(scene, BLACK, 1);
  try {
    await fade.to(BLACK, 0, 8);
    await ctx.input.next(['a', 'b']);
    await fade.to(BLACK, 1, 8);
  } finally {
    root.destroy(true);
    fade.destroy();
  }
};
