import type { PokemonData } from '@pokejs/core';
import { fontToFit, measureText } from '../../gba/GbaFonts';
import type { TextColors } from '../../gba/GbaText';
import { lookSpecies, monName, textureKey, type MenuContext } from '../ui';

export interface MonColors extends TextColors {
  readonly male: TextColors;
  readonly female: TextColors;
}

export interface TextPiece {
  readonly text: string;
  readonly x: number;
  readonly colors: TextColors;
  readonly font?: ReturnType<typeof fontToFit>;
}

const GENDER_X = 60;

/** "MOTE ♂/Lv.N": el mote, encogido si no cabe en `width`, y a 60 píxeles el sexo (o su hueco) y el nivel. */
export const monTextPieces = (ctx: MenuContext, mon: PokemonData, colors: MonColors, width = GENDER_X): TextPiece[] => {
  const name = monName(ctx.catalog, mon);
  const gender = mon.gender === 'male' ? '♂' : mon.gender === 'female' ? '♀' : '';
  return [
    { text: name, x: 0, colors, font: fontToFit(name, 'normal', width) },
    ...(gender ? [{ text: gender, x: GENDER_X, colors: mon.gender === 'male' ? colors.male : colors.female }] : []),
    { text: `/{LV_2}${mon.level}`, x: GENDER_X + measureText('normal', '♂'), colors },
  ];
};

/** La textura del Pokémon de frente, ya cargada. */
export const monPicture = async (ctx: MenuContext, mon: PokemonData): Promise<string | null> => {
  const look = lookSpecies(ctx.catalog, mon);
  const path = look ? (mon.shiny && !mon.isEgg ? look.sprites.frontShiny : look.sprites.front) : null;
  if (!path) return null;
  const key = textureKey(path);
  await ctx.load(() => {
    if (!ctx.scene.textures.exists(key)) ctx.scene.load.spritesheet(key, ctx.asset(path), { frameWidth: 64, frameHeight: 64 });
  });
  return ctx.scene.textures.exists(key) ? key : null;
};
