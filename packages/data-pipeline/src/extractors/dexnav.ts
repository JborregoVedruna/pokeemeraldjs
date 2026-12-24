import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { DexNavConfig } from '@pokejs/core';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { PaletteRam, composeTilemap, crop, hstack, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { writeBinary } from '../lib/io';
import { encodeRgba } from '../lib/png';

/** include/config/dexnav.h y dexnav.c. */
export const dexNavConfig = (source: ExtractContext['source']): DexNavConfig => {
  const n = (name: string): number => source.number(name);
  return {
    timeoutSeconds: n('DEXNAV_TIMEOUT'), sneaking: n('SNEAKING_PROXIMITY'), creeping: n('CREEPING_PROXIMITY'), maxProximity: n('MAX_PROXIMITY'), chainMax: n('DEXNAV_CHAIN_MAX'),
    detector: { steps: n('HIDDEN_MON_STEP_COUNT'), rate: n('HIDDEN_MON_SEARCH_RATE'), hiddenOdds: n('HIDDEN_MON_PROBABILTY') },
    levels: [0, 5, 10, 25, 50, 100].map((from) => ({
      from, move: n(`SEARCHLEVEL${from}_MOVECHANCE`), ability: n(`SEARCHLEVEL${from}_ABILITYCHANCE`),
      stars: [n(`SEARCHLEVEL${from}_ONESTAR`), n(`SEARCHLEVEL${from}_TWOSTAR`), n(`SEARCHLEVEL${from}_THREESTAR`)] as const,
    })),
    scripts: {
      battle: 'EventScript_StartDexNavBattle', notFound: 'EventScript_NotFoundNearby', tooFast: 'EventScript_MovedTooFast',
      gotAway: 'EventScript_PokemonGotAway', lostSignal: 'EventScript_LostSignal', tooDark: 'EventScript_TooDark',
    },
  };
};

/** Los gráficos del DexNav: su pantalla, los iconos de la búsqueda y lo que se mueve donde se esconden. */
export const dexNavExtractor: Extractor = {
  name: 'dexnav',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const file = (...parts: string[]): string => join(root, 'graphics', ...parts);
    const outputs: string[] = [];
    const save = (path: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, path);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    if (!existsSync(file('dexnav', 'gui_tiles.png'))) return { name: 'dexnav', outputs, count: 0, warnings: ['Sin los gráficos del DexNav'] };
    save('dexnav/gui.png', composeTilemap({
      tiles: file('dexnav', 'gui_tiles.png'), map: file('dexnav', 'gui_tilemap.bin'), palette: new PaletteRam().load(loadPalette(file('dexnav', 'gui.pal')), 0), widthTiles: 30, heightTiles: 20,
    }));
    const cursor = loadPalette(file('dexnav', 'cursor.png'));
    save('dexnav/cursor.png', spriteRgba(file('dexnav', 'cursor.png'), cursor));
    save('dexnav/captured_all.png', spriteRgba(file('dexnav', 'captured_all.png'), cursor));
    save('dexnav/no_data.png', spriteRgba(file('dexnav', 'no_data.png')));
    // El interrogante de los que no se han visto (CreateMonIcon de SPECIES_NONE).
    save('dexnav/unknown_icon.png', spriteRgba(file('pokemon', 'question_mark', 'icon.png'), loadPalette(file('pokemon', 'icon_palettes', 'pal0.pal'))));
    // Los de la ventana de búsqueda, con la paleta del icono de objeto del equipo (gHeldItemPalette).
    const held = loadPalette(file('party_menu', 'hold_icons.png'));
    for (const name of ['star', 'hidden_search', 'owned_icon', 'hidden']) save(`dexnav/${name}.png`, spriteRgba(file('dexnav', `${name}.png`), held));
    save('dexnav/held_item.png', crop(spriteRgba(file('party_menu', 'hold_icons.png'), held), 0, 0, 8, 8));
    // FLDEFF_SHAKING_GRASS (su primer dibujo es el último de jump_long_grass), _SHAKING_LONG_GRASS, _SAND_HOLE,
    // _WATER_SURFACING y _CAVE_DUST: todos en fila, de 16×16.
    const pic = (n: string): string => file('field_effects', 'pics', `${n}.png`);
    const pal = (n: string) => loadPalette(file('field_effects', 'palettes', `${n}.pal`));
    const row = (img: RgbaImage): RgbaImage => (img.height > 16 ? hstack(Array.from({ length: img.height / 16 }, (_, i) => crop(img, 0, i * 16, 16, 16))) : img);
    const grass = pal('general_1');
    save('field_effects/shaking_grass.png', hstack([crop(spriteRgba(pic('jump_long_grass'), grass), 96, 0, 16, 16), row(spriteRgba(pic('unknown_17'), grass))]));
    save('field_effects/shaking_long_grass.png', row(spriteRgba(pic('unused_grass_2'), grass)));
    save('field_effects/sand_hole.png', row(spriteRgba(pic('unused_sand'), pal('general_0'))));
    save('field_effects/water_surfacing.png', row(spriteRgba(pic('water_surfacing'), pal('general_0'))));
    save('field_effects/cave_dust.png', row(spriteRgba(pic('cave_dust'), pal('cave_dust'))));
    return { name: 'dexnav', outputs, count: outputs.length, warnings: [] };
  },
};
