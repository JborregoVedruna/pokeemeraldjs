import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { FIRERED_ROOT } from '../src/config';
import { withRowPalette } from '../src/extractors/bagCases';
import { caseStrings, discTypes, hmColors, originalBagCases, shadedRows } from '../src/lib/bagCases';
import { cTexts, incTexts, joinLiterals } from '../src/lib/c/texts';
import { windowTemplates } from '../src/lib/c/windows';
import { dossierConfig, dossierPeople, dossierStrings } from '../src/lib/dossier';
import { layered, type RgbaImage } from '../src/lib/gbaGraphics';
import { OriginalSource } from '../src/lib/OriginalSource';

const temp: string[] = [];
afterAll(() => temp.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** Un decompilado inventado con esos ficheros. */
const sourceOf = (files: Readonly<Record<string, string>>): OriginalSource => {
  const root = mkdtempSync(join(tmpdir(), 'pokejs-original-'));
  temp.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return new OriginalSource(root);
};

describe('leer el C y los guiones de pokefirered', () => {
  it('los textos: literales partidos, saltos de línea, comillas y el fin de los guiones', () => {
    expect(joinLiterals('"One\\n"\n  "\\"two\\""')).toBe('One\n"two"');
    const c = cTexts('const u8 gText_A[] = _("Hi\\nthere");\nstatic const u8 ALIGNED(4) sText_B[5] = _("B" "C");\nconst u8 gOther = 3;');
    expect([...c]).toEqual([['gText_A', 'Hi\nthere'], ['sText_B', 'BC']]);
    const inc = incTexts('gText_One::\n\t.string "Hello\\n"\n\t.string "you$"\n\ngText_Two: @ comentario\n\t.string "Bye$"\nNoText::\n\tmsgbox gText_One\n');
    expect([...inc]).toEqual([['gText_One', 'Hello\nyou'], ['gText_Two', 'Bye']]);
  });

  it('las ventanas de una tabla, con nombre o sin él, y las sueltas', () => {
    const code = `
static const struct WindowTemplate sTable[] = {
    [WIN_A] = { .bg = 0, .tilemapLeft = 10, .tilemapTop = 1, .width = 19, .height = 10, .paletteNum = 15 },
    { .bg = 1, .tilemapLeft = 2, .tilemapTop = 3, .width = 4, .height = 5 },
    DUMMY_WIN_TEMPLATE,
};
static const struct WindowTemplate sOne = {
    .bg = 2, .tilemapLeft = 7, .tilemapTop = 8, .width = 9, .height = 6,
};`;
    expect(windowTemplates(code, 'sTable')).toEqual([{ key: 'WIN_A', left: 10, top: 1, width: 19, height: 10 }, { key: null, left: 2, top: 3, width: 4, height: 5 }]);
    expect(windowTemplates(code, 'sOne')).toEqual([{ key: null, left: 7, top: 8, width: 9, height: 6 }]);
    expect(windowTemplates(code, 'sNone')).toEqual([]);
  });

  it('cambia la paleta de unas filas del mapa, solo en lo que se ve', () => {
    const map = Buffer.alloc(32 * 3 * 2);
    for (let i = 0; i < 96; i++) map.writeUInt16LE(0x1005, i * 2);
    const out = withRowPalette(map, 1, 1, 4);
    expect([out.readUInt16LE(31 * 2), out.readUInt16LE(32 * 2), out.readUInt16LE((32 + 29) * 2), out.readUInt16LE((32 + 30) * 2), out.readUInt16LE(64 * 2)]).toEqual([0x1005, 0x4005, 0x4005, 0x1005, 0x1005]);
    expect(map.readUInt16LE(32 * 2)).toBe(0x1005);
  });

  it('un fondo encima de otro: lo transparente deja ver el de debajo y, al final, el color de atrás', () => {
    const img = (...px: readonly (readonly [number, number, number, number])[]): RgbaImage => ({ width: px.length, height: 1, rgba: new Uint8Array(px.flat()) });
    const [none, red, blue] = [[0, 0, 0, 0], [255, 0, 0, 255], [0, 0, 255, 255]] as const;
    expect([...layered([img(red, red, none), img(blue, none, none)], [1, 2, 3]).rgba]).toEqual([...blue, ...red, 1, 2, 3, 255]);
    expect([...layered([img(none)]).rgba]).toEqual([0, 0, 0, 0]);
    expect(layered([])).toEqual({ width: 0, height: 0, rgba: new Uint8Array(0) });
  });

  it('si falta algo que el estuche necesita, lo dice', () => {
    expect(() => originalBagCases(sourceOf({ 'src/tm_case.c': '', 'src/strings.c': '' }))).toThrow('en el original');
    expect(() => shadedRows(sourceOf({ 'src/x.c': '' }), 'src/x.c')).toThrow('sin SetBgTilemapPalette');
    expect(caseStrings(sourceOf({ 'src/strings.c': 'const u8 gText_Close[] = _("CLOSE");' }))).toMatchObject({ 'case.close': 'CLOSE', 'case.exit': '' });
  });
});

describe.skipIf(!existsSync(join(FIRERED_ROOT, 'src/tm_case.c')))('lo que sale de pokefirered', () => {
  const original = new OriginalSource(FIRERED_ROOT);

  it('el Tubo MT-MO y el Saco Bayas, con su pantalla', () => {
    const [tube, pouch] = originalBagCases(original);
    expect(tube).toMatchObject({ item: 'tm_case', pocket: 'tm_hm', look: { list: { x: 80, y: 10, rows: 5, quantity: 126 }, arrows: { x: 160, up: 8, down: 88 }, disc: { x: 41, y: 46, spreadX: -14, spreadY: 8, drop: 20, step: 10 }, moveInfo: { x: 8, y: 104 }, toss: false } });
    expect(pouch).toMatchObject({ item: 'berry_pouch', pocket: 'berries', flag: 'FLAG_SYS_GOT_BERRY_POUCH', look: { list: { x: 88, y: 10, rows: 7, quantity: 110 }, pouch: { x: 40, y: 76 }, sound: 'se_rg_bag_cursor', toss: true } });
    expect(discTypes(original)).toHaveLength(17);
    expect([shadedRows(original, 'src/tm_case.c'), shadedRows(original, 'src/berry_pouch.c')].every((r) => r.palettes[0] !== r.palettes[1] && r.height > 0)).toBe(true);
    // Las MO, con sus dos colores sobre los de los menús.
    const menu = Array.from({ length: 16 }, () => [9, 9, 9] as const);
    expect(hmColors(original, menu).filter((c) => c[0] !== 9)).toHaveLength(2);
  });

  it('sus textos no quedan vacíos', () => {
    expect(Object.values(caseStrings(original)).every((t) => t.length > 0)).toBe(true);
    expect(Object.entries(dossierStrings(original)).filter(([, t]) => t.length === 0)).toEqual([]);
  });

  it('las dieciséis personas del Memorín, con sus seis notas', () => {
    const people = dossierPeople(original);
    expect(people.map((p) => p.id)).toEqual(dossierConfig(original).people);
    expect(people).toHaveLength(16);
    expect(people.every((p) => p.notes.length === 6 && p.notes.every((n) => n.graphics && n.text && n.place && n.from))).toBe(true);
    // Quien no es entrenador tiene su foto; el resto, la de su combate.
    expect(people.filter((p) => 'file' in p.picture).map((p) => p.id)).toEqual(['oak', 'daisy', 'bill', 'mrfuji']);
    expect(dossierConfig(original)).toMatchObject({ notes: 6, known: ['oak'], moved: { person: 'giovanni', after: 'blaine' } });
  });
});
