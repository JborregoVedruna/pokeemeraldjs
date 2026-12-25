import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dossierPeople, type PersonSource } from '../lib/dossier';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { layered, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { composeBg, readTiles, vstack } from '../lib/introMovie';
import { writeBinary, writeJson } from '../lib/io';
import { ObjectEventGraphicsReader } from '../lib/objectEvents';
import { encodeRgba } from '../lib/png';

const DIR = 'graphics/fame_checker';
/** La pantalla y el recuadro de la nota (UpdateInfoBoxTilemap), en casillas. */
const [WIDTH, HEIGHT] = [30, 20];
const BOX = { left: 14, top: 10, width: 13, height: 3 };
/** Cómo se ve el recuadro: cambiando, abierto, por dentro y cerrado. */
const BOX_STATES = [0, 1, 2, 4];

/**
 * El Memorín (fame_checker.c de pokefirered): su fondo, el aparato que entra con la foto, el recuadro de las notas, el cursor, la bola y las
 * fotos de quien no es entrenador -> assets/dossier/, y de quién es cada foto y qué dibujo tiene cada nota -> dossier.json.
 */
export const dossierExtractor: Extractor = {
  name: 'dossier',
  games: ['firered'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { original } = ctx;
    if (!original) return { name: 'dossier', outputs: [], count: 0, warnings: ['Falta el decompilado de Rojo Fuego (POKEFIRERED_PATH)'] };
    const warnings: string[] = [];
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): string => {
      const path = `dossier/${name}.png`;
      writeBinary(join(ctx.assetsDir, path), encodeRgba(img.width, img.height, img.rgba));
      outputs.push(path);
      return path;
    };
    const file = (name: string): string => original.path(`${DIR}/${name}`);
    const palette = loadPalette(file('bg.png'));
    const tiles = readTiles(file('bg.png'), 4);
    const compose = (map: Buffer, widthTiles = WIDTH, heightTiles = HEIGHT): RgbaImage => composeBg({ tiles, map, palette, widthTiles, heightTiles });
    const map = (name: string): Buffer => Buffer.from(readFileSync(file(name)));
    // El fondo (BG3) y las ventanas de encima (BG2), sin el recuadro de las notas, que cambia.
    const windows = map('tilemap2.bin');
    for (let y = 0; y < BOX.height; y++) for (let x = 0; x < BOX.width; x++) windows.writeUInt16LE(0, ((BOX.top + y) * 32 + BOX.left + x) * 2);
    save('back', layered([compose(map('tilemap3.bin')), compose(windows)], palette[0]));
    save('panel', compose(map('tilemap1.bin')));
    // El recuadro en cada estado: los FillBgTilemapBufferRect de su `if`.
    const code = original.read('src/fame_checker.c');
    const branches = new Map([...(/static void UpdateInfoBoxTilemap\(u8 bg, s16 state\)\s*\{([\s\S]*?)\n\}/.exec(code)?.[1] ?? '').matchAll(/if \(([^)]*)\)\s*\{([\s\S]*?)\n {4}\}/g)].flatMap((m) => [...(m[1] ?? '').matchAll(/state == (\d)/g)].map((s) => [Number(s[1]), m[2] ?? ''] as const)));
    save('box', vstack(BOX_STATES.map((state) => {
      const box = Buffer.alloc(32 * BOX.height * 2);
      for (const m of (branches.get(state) ?? '').matchAll(/FillBgTilemapBufferRect\(bg, (0x[0-9A-F]+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+)\)/g)) {
        const [tile = 0, left = 0, top = 0, width = 0, height = 0, pal = 0] = m.slice(1).map(Number);
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) box.writeUInt16LE((pal << 12) | tile, ((top - BOX.top + y) * 32 + left - BOX.left + x) * 2);
      }
      return compose(box, BOX.width, BOX.height);
    })));
    save('cursor', spriteRgba(file('cursor.png')));
    save('ball', spriteRgba(file('spinning_pokeball.png')));

    const reader = new ObjectEventGraphicsReader(ctx.source);
    const icons = new Map<string, string>();
    const icon = (graphics: string): string => {
      const id = graphics.replace(/^OBJ_EVENT_GFX_/, '').toLowerCase();
      const known = icons.get(id);
      if (known) return known;
      // Los de Kanto que se llaman como uno de Hoenn llevan _frlg.
      const frame = (reader.read(`${id}_frlg`) ?? reader.read(id))?.frames[0];
      if (!frame) warnings.push(`Sin dibujo para ${graphics}`);
      const path = frame ? save(`icons/${id}`, frame) : '';
      icons.set(id, path);
      return path;
    };
    // «?» (PlaceQuestionMarkTile): con la tercera paleta de los personajes (InitObjectEventPalettes(0)).
    save('unknown', spriteRgba(file('question_mark.png'), loadPalette(original.path('graphics/object_events/palettes/npc_blue.pal'))));
    const picture = (person: PersonSource): string =>
      'file' in person.picture ? save(person.id, spriteRgba(original.path(person.picture.file))) : `trainers/${person.picture.trainer.replace(/^TRAINER_PIC_/, '').toLowerCase()}_frlg.png`;
    const people = Object.fromEntries(dossierPeople(original).map((p) => [p.id, { picture: picture(p), icons: p.notes.map((n) => icon(n.graphics)) }]));
    const out = join(ctx.dataDir, 'dossier.json');
    writeJson(out, { people });
    return { name: 'dossier', outputs: [out, ...outputs], count: Object.keys(people).length, warnings };
  },
};
