import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary } from '../lib/io';
import { PaletteRam, composeTilemap, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';

const DIR = 'graphics/rayquaza_scene';

/**
 * Escena de Rayquaza (rayquaza_scene.c): los fondos de las cinco animaciones (cada capa como la carga el original:
 * su tilemap con los tiles de su char base y la paleta de la escena) y los sprites con la paleta de su etiqueta
 * (TAG_*), en su disposición de tiles (la escena corta cada fotograma por número de tile).
 */
export const rayquazaSceneExtractor: Extractor = {
  name: 'rayquazaScene',
  games: ['emerald'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const file = (name: string): string => join(root, DIR, name);
    if (!existsSync(file('scene_1/clouds.png'))) return { name: 'rayquazaScene', outputs: [], count: 0, warnings: ['Sin gráficos de la escena de Rayquaza'] };
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'rayquaza_scene', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const bg = (name: string, tiles: string, map: string, ram: PaletteRam, opts: { affine?: boolean; bpp8?: boolean; opaque?: boolean } = {}): void =>
      save(name, composeTilemap({ tiles: file(tiles), map: file(map), palette: ram, ...(opts.affine ? {} : { mapWidth: 32 }), transparentZero: !opts.opaque, ...(opts.affine ? { affine: true } : {}), ...(opts.bpp8 ? { bpp8: true } : {}) }));

    // RAY_ANIM_DUO_FIGHT: tres capas de nubes y lluvia con la paleta de clouds.png (2 paletas).
    const clouds = new PaletteRam().load(loadPalette(file('scene_1/clouds.png')), 0, 32);
    bg('duo_bg0.png', 'scene_1/clouds.png', 'scene_1/clouds2.bin', clouds);
    bg('duo_bg1.png', 'scene_1/clouds.png', 'scene_1/clouds1.bin', clouds, { opaque: true });
    bg('duo_bg2.png', 'scene_1/clouds.png', 'scene_1/clouds3.bin', clouds);
    const groudonPal = loadPalette(file('scene_1/groudon.png'));
    const kyogrePal = loadPalette(file('scene_1/kyogre.png'));
    save('duo_groudon.png', spriteRgba(file('scene_1/groudon.png'), groudonPal, 0xf));
    save('duo_groudon_shoulder.png', spriteRgba(file('scene_1/groudon_shoulder.png'), groudonPal, 0xf));
    save('duo_groudon_claw.png', spriteRgba(file('scene_1/groudon_claw.png'), groudonPal, 0xf));
    save('duo_kyogre.png', spriteRgba(file('scene_1/kyogre.png'), kyogrePal, 0xf));
    save('duo_kyogre_pectoral_fin.png', spriteRgba(file('scene_1/kyogre_pectoral_fin.png'), kyogrePal, 0xf));
    save('duo_kyogre_dorsal_fin.png', spriteRgba(file('scene_1/kyogre_dorsal_fin.png'), kyogrePal, 0xf));

    // RAY_ANIM_TAKES_FLIGHT: la paleta de rayquaza.png (2 paletas) para las tres capas: nubes (clouds2 con los tiles
    // de las nubes), el fondo y Rayquaza en un fondo afín de 8bpp.
    const flight = new PaletteRam().load(loadPalette(file('scene_2/rayquaza.png')), 0, 32);
    bg('flight_bg0.png', 'scene_1/clouds.png', 'scene_1/clouds2.bin', flight);
    bg('flight_bg1.png', 'scene_2/bg.png', 'scene_2/bg.bin', flight, { opaque: true });
    bg('flight_rayquaza.png', 'scene_2/rayquaza.png', 'scene_2/rayquaza.bin', flight, { affine: true, bpp8: true });
    save('flight_smoke.png', spriteRgba(file('scene_2/smoke.png'), undefined, 0xf));

    // RAY_ANIM_DESCENDS: bg.pal (2 paletas); BG0 la luz, BG1 la parte de arriba del fondo (las nubes que tapan a
    // Rayquaza: el tilemap con las filas 8 a 20 vacías), BG3 el fondo entero.
    const descends = new PaletteRam().load(loadPalette(file('scene_3/bg.pal')), 0, 32);
    bg('descends_light.png', 'scene_3/light.png', 'scene_3/light.bin', descends);
    bg('descends_bg3.png', 'scene_3/bg.png', 'scene_3/bg.bin', descends);
    {
      const map = Buffer.from(readFileSync(file('scene_3/bg.bin')));
      map.fill(0, 0x100 * 2, 0x100 * 2 + 0x340);
      const bin = join(tmpdir(), 'pokejs-rayquaza-descends-bg1.bin');
      writeFileSync(bin, map);
      save('descends_bg1.png', composeTilemap({ tiles: file('scene_3/bg.png'), map: bin, palette: descends, mapWidth: 32, transparentZero: true }));
    }
    const rayFlightPal = loadPalette(file('scene_2/rayquaza.png'));
    save('descends_rayquaza.png', spriteRgba(file('scene_3/rayquaza.png'), rayFlightPal, 0xf));
    save('descends_rayquaza_tail.png', spriteRgba(file('scene_3/rayquaza_tail.png'), rayFlightPal, 0xf));

    // RAY_ANIM_CHARGES: bg.pal (4 paletas). BG0 las esferas (con los tiles de las estelas), BG1 Rayquaza, BG2 las
    // estelas, BG3 el fondo.
    const charges = new PaletteRam().load(loadPalette(file('scene_4/bg.pal')), 0, 64);
    bg('charges_orbs.png', 'scene_4/streaks.png', 'scene_4/orbs.bin', charges);
    bg('charges_rayquaza.png', 'scene_4/rayquaza.png', 'scene_4/rayquaza.bin', charges);
    bg('charges_streaks.png', 'scene_4/streaks.png', 'scene_4/streaks.bin', charges);
    bg('charges_bg.png', 'scene_4/bg.png', 'scene_4/bg.bin', charges, { opaque: true });

    // RAY_ANIM_CHASES_AWAY: bg.pal (3 paletas). BG0 la luz y BG1 el fondo (los dos con los tiles de light.png) y
    // el anillo del grito en un fondo afín de 8bpp.
    const chase = new PaletteRam().load(loadPalette(file('scene_5/bg.pal')), 0, 48);
    bg('chase_light.png', 'scene_5/light.png', 'scene_5/light.bin', chase);
    bg('chase_bg.png', 'scene_5/light.png', 'scene_5/bg.bin', chase, { opaque: true });
    bg('chase_ring.png', 'scene_5/ring.png', 'scene_5/ring.bin', chase, { affine: true, bpp8: true });
    const groudon5 = loadPalette(file('scene_5/groudon.png'));
    const rayquaza5 = loadPalette(file('scene_5/rayquaza.png'));
    save('chase_groudon.png', spriteRgba(file('scene_5/groudon.png'), groudon5, 0xf));
    save('chase_groudon_tail.png', spriteRgba(file('scene_5/groudon_tail.png'), groudon5, 0xf));
    save('chase_kyogre.png', spriteRgba(file('scene_5/kyogre.png'), undefined, 0xf));
    save('chase_rayquaza.png', spriteRgba(file('scene_5/rayquaza.png'), rayquaza5, 0xf));
    save('chase_rayquaza_tail.png', spriteRgba(file('scene_5/rayquaza_tail.png'), rayquaza5, 0xf));
    save('chase_kyogre_splash.png', spriteRgba(file('scene_5/kyogre_splash.png'), undefined, 0xf));

    // El color de fondo de cada escena (el color 0 de la paleta de fondos).
    const backdrop = (ram: PaletteRam): string => {
      const [r, g, b] = ram.colors[0] ?? [0, 0, 0];
      return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    };
    const meta = join(ctx.assetsDir, 'rayquaza_scene', 'index.json');
    writeBinary(meta, Buffer.from(JSON.stringify({ backdrop: { duo: backdrop(clouds), flight: backdrop(flight), charges: backdrop(charges), chase: backdrop(chase) } }, null, 2)));
    outputs.push(meta);
    return { name: 'rayquazaScene', outputs, count: outputs.length, warnings: [] };
  },
};
