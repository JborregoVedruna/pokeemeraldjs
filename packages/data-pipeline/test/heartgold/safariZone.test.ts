import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { GameConfig, WorldMapData } from '@pokejs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { extractHeartGold } from '../../src/heartgold/extract';
import { hasSafari, readAreaSets, readAreaWild, readObjects, safariTexts } from '../../src/heartgold/safariZone';
import { decodeOwnRgba } from '../../src/lib/png';
import { miniGame, paletteOf } from './miniGame';
import { cleanUp, folderOf, landOf, matrixOf, narcOf, nitroOf, platesOf, rgb, sourceOf, squareModel, texBlock, u16, u32 } from './nitro';
import { single } from './translate.kit';

const packages = resolve(import.meta.dirname, '../../..');
/** Dónde empiezan los terrenos de las zonas. */
const FIRST = 652;
const define = (values: Readonly<Record<string, number>>): string => Object.entries(values).map(([k, v]) => `#define ${k} ${v}\n`).join('');
const mon = (species: string, level: number) => ({ species: `SPECIES_${species}`, level });
const group = { mons: { morn: [mon('PIDGEY', 3)], day: [mon('RATTATA', 4)], nite: [mon('PIDGEY', 5)] }, bonus_mons: [{ conditions: [{ object_type: 'SAFARI_ZONE_OBJECT_TYPE_WATER', count: 2 }], morn: mon('RATTATA', 9), day: mon('RATTATA', 9), nite: mon('RATTATA', 9) }] };
const wild = (area: string) => ({ area: `SAFARI_ZONE_AREA_${area}`, land: group, surf: group, oldrod: group, goodrod: group, superrod: group });

/** Lo de la Zona Safari: dos zonas distintas y dos objetos, uno de ellos con otro dibujo para la protagonista. */
const safari = (): Record<string, string | Buffer> => ({
  'include/constants/safari.h': define({ SAFARI_ZONE_MAX_OBJECTS: 30, SAFARI_ZONE_AREA_A: 0, SAFARI_ZONE_AREA_B: 1, NUM_SAFARI_ZONE_AREAS: 2, SAFARI_ZONE_OBJECT_TYPE_NONE: 0, SAFARI_ZONE_OBJECT_TYPE_WATER: 4 }),
  'include/constants/buildmodel.h': define({ BUILD_MODEL_POND: 0, BUILD_MODEL_STATUE: 1 }),
  'src/safari_zone.c': 'static const u8 sSafariZoneDefaultAreaSets[2][6] = {\n    { SAFARI_ZONE_AREA_A, SAFARI_ZONE_AREA_B, SAFARI_ZONE_AREA_A, SAFARI_ZONE_AREA_A, SAFARI_ZONE_AREA_B, SAFARI_ZONE_AREA_A },\n    { SAFARI_ZONE_AREA_B, SAFARI_ZONE_AREA_NADA },\n};\n',
  'src/safari_zone_encounters.c': 'x sObjects[] = {\n    [SAFARI_ZONE_OBJECTID_POND]   = { BUILD_MODEL_POND,  TRUE, 2, 1, FALSE, SAFARI_ZONE_OBJECT_TYPE_WATER },\n    [SAFARI_ZONE_OBJECTID_STATUE] = { BUILD_MODEL_STATUE,  FALSE, 1, 1, TRUE, SAFARI_ZONE_OBJECT_TYPE_NONE },\n};\n',
  'files/arc/safari_enc.json': JSON.stringify({ encounters: [wild('B'), wild('A')] }),
});

describe('las tablas de la Zona Safari', () => {
  const source = sourceOf({ ...safari(), 'include/constants/species.h': '' });
  it('los conjuntos de zonas, los objetos y los Pokémon', () => {
    expect([hasSafari(source), hasSafari(sourceOf({}))]).toEqual([true, false]);
    expect(readAreaSets(source)).toEqual([[0, 1, 0, 0, 1, 0], [1, 0]]);
    expect(readObjects(source)).toEqual([{ model: 0, water: true, width: 2, height: 1, own: false, type: 4 }, { model: 1, water: false, width: 1, height: 1, own: true, type: 0 }]);
    const [first] = readAreaWild(source);
    expect(first!.map(({ method, rate }) => [method, rate])).toEqual([['land', 20], ['water', 15], ['fishing_old', 100], ['fishing_good', 100], ['fishing_super', 100]]);
    expect(first![0]).toMatchObject({ usual: [[['pidgey', 3]], [['rattata', 4]], [['pidgey', 5]]], bonus: [{ needs: [{ type: 4, level: 2 }], mons: [['rattata', 9], ['rattata', 9], ['rattata', 9]] }] });
  });

  it('los textos, con sus saltos de línea de verdad', () => {
    const bank = (id: string): string[] => Array.from({ length: 62 }, (_, i) => `${id}/${i}\\nx\\ly`);
    const texts = safariTexts(bank, (raw) => raw);
    const at = (id: string, n: number): string => `${id}/${n}\nx\ny`;
    expect([texts['safariAreas.0'], texts['safariAreas.11'], texts['safariObjects.23'], texts['safariObjects.about.0'], texts['safariBoard.sort'], texts['safariList.water']])
      .toEqual([at('0429', 16), at('0429', 27), at('0430', 37), at('0430', 38), at('0429', 8), at('0430', 6)]);
    expect(safariTexts(() => [], (raw) => raw)).toMatchObject({ 'safariBoard.what': '', 'safariList.place': '' });
  });
});

describe('las órdenes de guion de la Zona Safari', () => {
  it('cada una, con su acción', () => {
    expect(single('SafariZoneAction 0, 0')).toBe('special EnterSafariMode');
    expect(single('SafariZoneAction 1, 0')).toBe('special ExitSafariMode; special LeaveSafariAreas');
    expect(single('CheckSafariObjectPlacement VAR_SPECIAL_RESULT')).toBe('specialvar VAR_RESULT CheckAreaObject');
    expect(single('StartSafariDecoration VAR_SPECIAL_RESULT')).toBe('specialvar VAR_RESULT PlaceAreaObject');
    expect(single('LaunchSafariAreaCustomizer')).toBe('special CustomizeSafariAreas');
    expect(single('CheckSafariZoneLinked VAR_SPECIAL_RESULT')).toBe('setvar VAR_RESULT 0');
    expect(single('GetFacingSafariObject VAR_A, VAR_B')).toBe('special GetAreaObjectInFront; copyvar VAR_A VAR_0x8004; copyvar VAR_B VAR_0x8005');
    // Las que reciben un número lo pasan por VAR_0x8004 y la dejan como estaba.
    for (const [line, action] of [['BufferSafariZoneObjectName 0, VAR_A', 'BufferAreaObjectName'], ['RemoveSafariObject VAR_A', 'RemoveAreaObject'], ['CheckSafariZoneChallengeCompleted 1, VAR_SPECIAL_RESULT', 'CheckSafariTest'], ['UpdateSafariZoneIGT', 'WaitForSafariCall'], ['AddSafariLots 4', 'WaitForSafariCall'], ['GetSafariNews VAR_A, 11', 'TakeSafariNews']] as const) {
      expect(single(line), line).toMatch(new RegExp(String.raw`copyvar \S+ VAR_0x8004; (?:setvar|copyvar) VAR_0x8004 .*${action}.*copyvar VAR_0x8004 \S+`));
    }
  });
});

describe('la Zona Safari, sacada entera', () => {
  const root = folderOf({ 'game/x.txt': '' });
  const out = (path: string): string => join(root, 'out', path);
  const data = <T>(name: string): T => JSON.parse(readFileSync(out(`data/${name}.json`), 'utf8')) as T;
  beforeAll(() => {
    const files = miniGame();
    const flat = platesOf({ box: [-256, -256, 256, 256], y: 0 });
    const steps = platesOf({ box: [-256, -256, 0, 256], y: 0 }, { box: [0, -256, 256, 256], y: 16 });
    const terrain = nitroOf('BMD0', squareModel('suelo', 512, 0));
    const open = (extra: Readonly<Record<number, readonly [number, boolean]>> = {}) => ({ ...Object.fromEntries(Array.from({ length: 32 * 32 }, (_, i) => [i, [0, false] as const])), ...extra });
    // Un adorno alto al norte del trozo de debajo, que asoma en las últimas filas del de encima.
    const tall = nitroOf('BMD0', squareModel('alto', 32, 40, 'wall'), texBlock([{ name: 'wall', format: 4, texels: Buffer.alloc(64, 1) }], [['grass_pl', [0, rgb(31, 31, 0)]]]));
    const place = Buffer.concat([u32(0), u32(0, 40 * 4096, -240 * 4096), u32(0, 0, 0), u32(4096, 4096, 4096), u32(0, 0)]);
    // Otro en su borde derecho, que asoma en el trozo de al lado.
    const edge = Buffer.concat([u32(0), u32(250 * 4096, 40 * 4096, 0), u32(0, 0, 0), u32(4096, 4096, 4096), u32(0, 0)]);
    const lands: Buffer[] = Array.from({ length: FIRST }, () => landOf(terrain, { tiles: open(), plates: flat }));
    lands.push(landOf(terrain, { tiles: open({ 1: [16, false], 2: [2, false], 3: [0, true] }), plates: steps }), landOf(terrain, { tiles: open(), plates: flat, buildings: [place, edge] }));
    const matrix = matrixOf(3, 3, [...Array<number>(6).fill(0xffff), 5, 5, 5]);
    // Las láminas de las pantallas: vacías menos los colores.
    const palette = paletteOf(...Array.from({ length: 256 }, (_, i) => i & 31));
    const tiles = Buffer.concat([Buffer.alloc(0x30), Buffer.alloc(0x2000, 0x11)]);
    const screen = Buffer.alloc(0x24 + 32 * 32 * 2);
    screen.writeUInt16LE(256, 0x18);
    screen.writeUInt16LE(256, 0x1a);
    const cells = Buffer.concat([Buffer.alloc(0x18), u16(1, 0), u32(24, 0), Buffer.alloc(12), u16(1, 0), u32(0), u16(0, 0, 0)]);
    const screens = Array.from({ length: 30 }, (_, i) => ([0, 5, 15].includes(i) ? palette : [2, 7, 10].includes(i) ? screen : i === 16 ? cells : tiles));
    const still = nitroOf('BMD0', squareModel('objeto', 16, 0, 'wall'), texBlock([{ name: 'wall', format: 4, texels: Buffer.alloc(64, 1) }], [['grass_pl', [0, rgb(0, 31, 31)]]]));
    const events = 'files/fielddata/eventdata/zone_event';
    const row = String(files['src/data/map_headers.h']).match(/ {4}\[MAP_NEW_BARK\] = \{[\s\S]*?\n {4}\},\n/)![0].replace('MAP_NEW_BARK', 'MAP_SAFARI_ZONE_ENTRANCE_EXTERIOR').replace('0000_EVERYWHERE', '0009').replace('057_T20', '060_D47');
    const dirs = {
      source: folderOf({
        ...files, ...safari(), 'include/constants/maps.h': `${String(files['include/constants/maps.h'])}#define MAP_SAFARI_ZONE_ENTRANCE_EXTERIOR 5 // MAP_D47\n`, 'src/data/map_headers.h': `${String(files['src/data/map_headers.h'])}${row}`,
        'files/fielddata/mapmatrix/map_matrix/map_matrix_0009.bin': matrix, [`${events}/060_D47.json`]: '{}', 'files/a/0/6/5': narcOf(...lands), 'files/a/0/4/0': narcOf(tall, still, still), 'files/a/1/4/8': narcOf(tall), 'files/a/1/6/6': narcOf(...screens), 'files/a/1/0/7': narcOf(Buffer.alloc(24, 0xff)), 'files/a/1/0/6': narcOf(Buffer.alloc(0)),
      }),
      out: join(root, 'out'), game: join(root, 'game'), engine: join(packages, 'pokeengine/public'), base: join(packages, 'pokefirered/public'), intro: join(packages, 'pokeemerald/public'),
    };
    expect(extractHeartGold(['--map=SafariZoneEntranceExterior'], () => undefined, dirs)).toBe(0);
    expect(extractHeartGold(['--rest'], () => undefined, dirs)).toBe(0);
  }, 240_000);
  afterAll(cleanUp);

  it('el mapa trae los seis huecos y las dos zonas, con lo que asoma de la de debajo', () => {
    const { width, height, blocks, blockWild, metatileIds } = data<WorldMapData>('maps/SafariZoneEntranceExterior');
    expect([width, height]).toEqual([96, 96]);
    expect(blocks).toMatchObject({ size: 32, spots: [{ x: 0, y: 0, below: 3 }, { x: 32, y: 0, below: 4 }, { x: 64, y: 0, below: 5 }, { x: 0, y: 32, below: 'land5' }, { x: 32, y: 32, below: 'land5' }, { x: 64, y: 32, below: 'land5' }] });
    expect(blocks!.blocks).toHaveLength(2);
    // La zona B lleva algo alto arriba: cambia las últimas filas de quien esté encima.
    expect(Object.keys(blocks!.seams)).toContain('0/1');
    expect(blocks!.seams['0/1']).toHaveLength(3 * 32);
    // Y otro en el borde: cambia la primera columna de quien la tenga a la izquierda, y nada más.
    expect(Object.keys(blocks!.sides!.left)).toContain('0/1');
    expect(blocks!.sides!.left['0/1']).toHaveLength(32);
    expect(blocks!.sides!.right).not.toHaveProperty('0/1');
    // De entrada, el mapa trae el primer conjunto.
    expect(metatileIds!.slice(0, 4)).toEqual(blocks!.blocks[0]!.metatileIds.slice(0, 4));
    expect(blockWild).toHaveLength(2);
  });

  it('el suelo dice dónde se puede poner algo: a cada altura, su letra, y el agua en mayúscula', () => {
    const [ground] = data<WorldMapData>('maps/SafariZoneEntranceExterior').blocks!.blocks.map((b) => b.ground);
    expect([ground!.slice(0, 5), ground![31]]).toEqual(['aA..a', 'b']);
  });

  it('la configuración, sin contar los pasos, y los dibujos', () => {
    const { safari: rules } = data<GameConfig>('game_config');
    expect(rules).toMatchObject({ steps: 0, balls: 30, baitAndRocks: true, scripts: { timesUp: 'Script_0262_002' }, areas: { map: 'SafariZoneEntranceExterior', kinds: 2, most: 30, starts: [[0, 1, 0, 0, 1, 0], [1, 0]], scripts: { place: 'Script_0262_000', remove: 'Script_0262_001' } } });
    expect(rules!.areas!.objects.map(({ looks }) => looks.map((l) => l!.image))).toEqual([['safari/object_0.png'], ['safari/object_1.png', 'safari/object_2.png']]);
    expect(['board', 'wood', 'list', 'areas'].map((n) => { const { width, height } = decodeOwnRgba(readFileSync(out(`assets/safari/${n}.png`))); return [width, height]; })).toEqual([[240, 160], [240, 160], [240, 160], [384, 128]]);
    expect(existsSync(out('assets/safari/object_2.png'))).toBe(true);
  });
});
