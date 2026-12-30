import { afterAll, describe, expect, it } from 'vitest';
import { apricornScripts } from '../../src/heartgold/apricorns';
import { athleticsTexts, extractAthletics } from '../../src/heartgold/athletics';
import { athleticsPictures } from '../../src/heartgold/athleticsPictures';
import { athleticsCommand, hasAthletics, statueEvents } from '../../src/heartgold/athleticsScripts';
import type { HeartGoldSource } from '../../src/heartgold/source';
import { paintScreen } from '../../src/heartgold/screens';
import { decodeOwnRgba } from '../../src/lib/png';
import { cleanUp, narcOf, rgb, sourceOf, u16, u32 } from './nitro';

afterAll(cleanUp);

/** Los bytes de una fila de rendimiento: lo que tiene de cada característica, su tamaño, si es grande, y sus límites. */
const PERFORMANCE = Buffer.from([1, 2, 3, 4, 5, 0, 3, 0, 2, 0, 4, 1, 4, 2, 5, 0, 3, 1, 5]);
/** Cinco números seguidos, uno por nivel, desde ese. */
const five = (from: number): Buffer => u32(from, from + 1, from + 2, from + 3, from + 4);
/** Un campo de banderines: un banderín, un obstáculo y un sitio; lo demás, vacío. */
const field = (): Buffer => {
  const out = Buffer.alloc(100);
  out.set([1, 2], 0);
  out.set([3, 4], 20);
  out.set([5, 6], 60);
  return out;
};
/** Las vallas: una en la primera calle (marca 2) y otra en la tercera (marca 0). */
const hurdles = (): Buffer => {
  const out = Buffer.alloc(3 * 512);
  out[2] = 1;
  out[1024] = 1;
  return out;
};
const FILES: Readonly<Record<string, string | Buffer>> = {
  'files/a/1/7/0': narcOf(...Array.from({ length: 20 }, (_, i) => five(i * 10))),
  'files/a/2/2/5': narcOf(field()), 'files/a/2/2/6': narcOf(hurdles()), 'files/a/2/2/7': narcOf(u32((7 << 16) | (9 << 8) | 2, 0)),
  'files/a/2/5/8': narcOf(Buffer.concat([u16(1, 2, 999), Buffer.from([0, 1])]), Buffer.concat([u16(1, 1, 1), Buffer.from([9, 9])])),
  'files/poketool/personal/performance.narc': narcOf(Buffer.alloc(19), PERFORMANCE, PERFORMANCE, Buffer.alloc(3)),
  'src/pokemon.c': 'static const u16 sPokeathlonPerformanceArcIdxs[] = {\n    0, 1, 1, 3,\n};\nstatic const s8 sPokeathlonPerformanceNatureMods[][5] = {\n    { 0, 0, 1, -1, 0 },\n    { 1, 0, 0, 0, -1 },\n};\n',
  'src/apricorn_box.c': 'static const s8 sApricornFlavorDeltas[][5] = {\n    { 1, 0, 0, 0, 0 },\n    { 0, 1, 0, 0, 0 },\n    { 0, 0, 1, 0, 0 },\n    { 0, 0, 0, 1, 0 },\n    { 0, 0, 0, 0, 1 },\n    { 0, 0, 0, 0, 0 },\n    { 1, 1, 1, 1, 1 },\n    { 2, 2, 2, 2, 2 },\n};\nstatic const struct Juice sApricornJuicePresets[] = {\n    { 5, 10, { 1, 2, 3, 4, 5 } },\n    { 6, 20, { 5, 4, 3, 2, 1 } },\n};\n',
  'src/scrcmd_mart.c': `const struct MartItem _uno[] = {\n    { ITEM_POTION, 100 },\n    { ITEM_NADA, 5 },\n};\nconst struct MartItem _dos[] = {\n    { ITEM_CARD, 500 },\n};\nconst struct MartItem *_0210FA04[] = { ${Array(8).fill('_uno').join(', ')}, _otra };\nconst struct MartItem *_0210F9D4[] = { _dos };\n`,
  'asm/pokeathlon_course_data.s': 'gPokeathlonNpcTeamSpriteIds:\n\t.byte 0x1, 0x9\n\n',
  'include/constants/species.h': '#define SPECIES_NONE 0\n#define SPECIES_PIDGEY 1\n#define SPECIES_SHAYMIN 2\n#define SPECIES_VACIA 3\n#define SPECIES_EGG 8\n#define OTRA 4\n',
  'include/constants/sprites.h': '#define SPRITE_NONE 0\n#define SPRITE_GSMAMA 1\n',
};
const TEXTS: Readonly<Record<string, readonly string[]>> = { '0310': ['Ana'], '0311': ['', 'Go!'], '0021': [...Array<string>(14).fill(''), 'Rocky'] };
const extract = (files = FILES) => extractAthletics({ source: sourceOf(files), machines: new Map(), hasItem: (id) => id !== 'nada', texts: (bank) => TEXTS[bank] ?? [], fit: (raw) => `<${raw}>` });

describe('los datos del Pokéathlon', () => {
  const data = extract();

  it('hay Pokéathlon si están las tablas y el rendimiento', () => {
    expect(hasAthletics(sourceOf(FILES))).toBe(true);
    expect(hasAthletics(sourceOf({ 'files/a/1/7/0': '' }))).toBe(false);
    expect(hasAthletics(sourceOf({}))).toBe(false);
  });

  it('las tablas de cada prueba, por su orden, y los radios para chocar', () => {
    // La segunda prueba usa el fichero 4; la pelota, los radios del círculo (el 11).
    expect([data.tables.tables[1], data.tables.radii[0], data.tables.radii[9]]).toEqual([[[40, 41, 42, 43, 44]], [101, 103], [111, 113]]);
    expect(data.tables.hurdles).toEqual([[[16], [], [0]]]);
    expect(data.tables.fields).toEqual([{ items: [{ x: 8, y: 16 }], blocks: [{ x: 24, y: 32 }], spots: [{ x: 40, y: 48 }] }]);
    expect(data.tables.tracks).toEqual([[{ kind: 2, x: 7, y: 9 }]]);
  });

  it('el rendimiento de cada especie y de las formas que tienen el suyo', () => {
    const row = { base: [1, 2, 3, 4, 5], least: [0, 1, 2, 0, 1], most: [4, 4, 5, 3, 5], size: 2, large: true };
    expect(data.performance['pidgey']).toEqual(row);
    expect(data.performance['shaymin']).toEqual(row);
    expect(data.performance['shaymin_sky']).toEqual(row);
    // Una fila corta se queda con lo normal; el huevo no tiene.
    expect(data.performance['vacia']).toMatchObject({ least: [0, 0, 0, 0, 0], most: [4, 4, 4, 4, 4], size: 0, large: false });
    expect(data.performance).not.toHaveProperty('egg');
  });

  it('los rivales, con su dibujo y sus especies; lo que no está, vacío', () => {
    expect(data.rivals.courses).toHaveLength(5);
    expect(data.rivals.courses[0]).toEqual([{ name: 'ANA', picture: 'gsmama', line: '<Go!>', team: ['pidgey', 'shaymin', 'none'] }, { name: '', picture: expect.any(String), line: '<>', team: ['pidgey', 'pidgey', 'pidgey'] }]);
    expect(data.rivals.supreme.flat()).toEqual([]);
  });

  it('las tiendas, sin lo que el juego no tiene, y los zumos', () => {
    expect(data.shop.days).toHaveLength(7);
    expect(data.shop.days[0]).toEqual([{ item: 'potion', price: 100 }]);
    expect(data.shop.nationalDays).toEqual([[{ item: 'potion', price: 100 }], []]);
    expect(data.shop.cards).toEqual([{ item: 'card', price: 500 }]);
    expect(data.fruits.map(({ item, spill }) => [item, spill])).toEqual([['red_apricorn', 'others'], ['yellow_apricorn', 'others'], ['blue_apricorn', 'others'], ['green_apricorn', 'others'], ['pink_apricorn', 'others'], ['white_apricorn', 'none'], ['black_apricorn', 'any'], ['', 'others']]);
    expect(data.offers).toEqual([{ seller: 'ROCKY', fans: 5, juice: { mildness: 10, flavors: [1, 2, 3, 4, 5] } }, { seller: '', fans: 6, juice: { mildness: 20, flavors: [5, 4, 3, 2, 1] } }]);
    expect(data.natures).toEqual([[0, 0, 1, -1, 0], [1, 0, 0, 0, -1]]);
    expect(data.statues).toHaveLength(3);
    // Sin sus tablas, listas vacías.
    expect(extract({ ...FILES, 'src/scrcmd_mart.c': '', 'src/apricorn_box.c': '', 'src/pokemon.c': '' })).toMatchObject({ fruits: [], offers: [], natures: [], performance: {}, shop: { days: [], cards: [] } });
  });

  it('los textos, con las explicaciones partidas en dos', () => {
    const bank = Array.from({ length: 300 }, (_, i) => (i === 210 ? 'Run!\\n\\nSpeed' : i === 213 ? 'Pick!' : `t${i}`));
    const texts = athleticsTexts((n) => (n === '0309' ? bank : n === '0313' ? ['Speed', 'Power'] : []), (raw) => raw.toUpperCase());
    expect(texts).toMatchObject({ 'athletics.cheer.0': 'T32', 'athletics.welcome': 'T0', 'athletics.about.0': 'RUN!', 'athletics.needs.0': 'Speed', 'athletics.about.1': 'PICK!', 'athletics.needs.1': '', 'athletics.course.1': 'POWER', 'athletics.joined': '' });
    // Si el banco no está, no hay frases sueltas.
    expect(athleticsTexts(() => [], (raw) => raw)).not.toHaveProperty('athletics.welcome');
  });
});

describe('los dibujos del Pokéathlon', () => {
  /** Casillas de 256 colores: la primera, vacía; la segunda, del color 1. */
  const tiles = Buffer.concat([Buffer.alloc(0x30), Buffer.alloc(64), Buffer.alloc(64, 1)]);
  tiles.writeUInt32LE(4, 0x1c);
  const palette = Buffer.concat([Buffer.alloc(0x28), u16(0, rgb(31, 0, 0))]);
  /** Una pantalla de 256 × 192 con la segunda casilla en su primer sitio. */
  const screen = Buffer.alloc(0x24 + 32 * 24 * 2);
  screen.writeUInt16LE(256, 0x18);
  screen.writeUInt16LE(192, 0x1a);
  screen.writeUInt16LE(1, 0x24);

  it('un fondo de 256 colores', () => {
    const { rgba } = paintScreen({ tiles, palette, screen });
    expect([[...rgba.subarray(0, 4)], [...rgba.subarray(32, 36)]]).toEqual([[255, 0, 0, 255], [0, 0, 0, 0]]);
    // Un color que la paleta no tiene sale negro.
    expect([...paintScreen({ tiles, palette: palette.subarray(0, 0x2a), screen }).rgba.subarray(0, 4)]).toEqual([0, 0, 0, 255]);
  });

  it('cada fondo, cada cartel y cada tira, si están sus ficheros', () => {
    /** Un NCER de 26 dibujos con una pieza de 8 × 8. */
    const cells = Buffer.concat([Buffer.alloc(0x18), u16(26, 0), u32(24, 0), Buffer.alloc(12), ...Array.from({ length: 26 }, (_, i) => Buffer.concat([u16(1, 0), u32(i * 6)])), ...Array.from({ length: 26 }, () => u16(0, 0, 0))]);
    const plain = Buffer.concat([Buffer.alloc(0x30), Buffer.alloc(32, 0x11)]);
    const source = sourceOf({ 'files/a/2/2/4': narcOf(...Array.from({ length: 18 }, (_, i) => (i === 0 || i === 10 || i === 14 ? palette : i === 1 ? tiles : i === 2 ? screen : i === 12 || i === 16 ? cells : plain))) });
    const sizes = Object.fromEntries(athleticsPictures(source).map(({ path, png }) => {
      const { width, height } = decodeOwnRgba(png);
      return [path.replace(/athletics\/|\.png/g, ''), [width, height]];
    }));
    expect(sizes).toEqual({ pennant_field: [256, 192], item: [64, 64], obstacle: [48, 48], pennant: [32, 32], carried: [320, 32], stunned: [120, 40] });
    // Los carteles salen recortados a la pantalla de GBA.
    const cards = sourceOf({ 'files/a/2/1/9': narcOf(...Array.from({ length: 62 }, (_, i) => (i === 52 || i === 22 ? screen : i === 42 || i === 12 ? tiles : palette))) });
    expect(athleticsPictures(cards).map(({ path }) => path)).toEqual(expect.arrayContaining(['athletics/scene_0.png', 'athletics/banner_0.png']));
    expect(athleticsPictures(sourceOf({}))).toEqual([]);
  });
});

describe('los guiones del Pokéathlon', () => {
  /** La orden, traducida a una línea; `code`, el mapa del guion. */
  const line = (text: string, code = 'D49R0101'): string | null => {
    const [op = '', ...args] = text.split(' ');
    const out = athleticsCommand({ op, args }, code, { value: (a) => (/^\d+$/.test(a ?? '') ? Number(a) : a ?? 0), variable: (a) => `V${a ?? ''}`, slot: (a) => Number(a), helper: (...commands) => `{${commands.map((c) => [c.op, ...c.args].join(' ')).join('; ')}}` });
    return out && out.map((c) => [c.op, ...c.args].join(' ')).join('; ');
  };

  it('una copa, los puntos, los registros, las tiendas y el zumo', () => {
    expect(line('Pokeathlon 0 2 3 VAR_A VAR_B VAR_C VAR_D')).toBe('athletics course VVAR_A 3 2; athletics total VVAR_B; athletics earned VVAR_C; athletics place VVAR_D');
    // Con otra consola no se puede: es como dejarla.
    expect(line('Pokeathlon 1 2 3 VAR_A')).toBe('setvar VVAR_A 1');
    const others: Readonly<Record<string, string>> = {
      'BufferPokeathlonCourseName 1 VAR_A': 'course_name 0 1 VAR_A', 'CountAliveMonsAndPC VAR_A': 'candidates VVAR_A', 'GetPokeathlonStat 3 VAR_A': 'stat VVAR_A 3', 'AdjustPokeathlonStat11 0 5': 'fans 0 0 5', 'GiveAthletePoints 7': 'give_points 0 7',
      'TakeAthletePoints 7': 'take_points 0 7', 'CheckAthletePoints VAR_A 9': 'has_points VVAR_A 9', 'ShowPointsBox 1 1 2': 'points_box 0 1', 'UpdatePointsBox 2': 'points_box 0 1', HidePointsBox: 'points_box 0 0', 'ShowPokeathlonRecords 1': 'records 0 1',
      'LaunchPokeathlonRecordsApp 2': 'board 0 2', PokeathlonDailyMart: 'daily_shop 0', PokeathlonDataCardMart: 'card_shop 0', 'CheckPokeathlonDailyMartHasStock VAR_A': 'in_stock VVAR_A', 'CountPokeathlonDataCardsBought VAR_A': 'cards VVAR_A',
      'LaunchApricornBoxForJuice 1 VAR_A': 'drink VVAR_A 1',
    };
    for (const [from, to] of Object.entries(others)) expect(line(from), from).toBe(`athletics ${to}`);
    expect(line('GetApricornJuiceOffer 0 VAR_A VAR_B VAR_C')).toBe('athletics offer VVAR_A 0; athletics offer_price VVAR_B VAR_A; athletics offer_fans VVAR_C VAR_A');
  });

  it('los cuadros de otros puntos y las órdenes de los demás no son suyos', () => {
    expect([line('ShowPointsBox 1 1 1'), line('UpdatePointsBox 1'), line('HidePointsBox', 'D31R0201'), line('Otra')]).toEqual([null, null, null, null]);
  });

  it('las estatuas se quitan, toman su dibujo y vuelven las que haya', () => {
    const all = (what: (i: number) => string): string => [0, 1, 2].map(what).join('; ');
    expect(line('CreatePokeathlonFriendshipRoomStatues')).toBe(`${all((i) => `removeobject ${60 + i}`)}; athletics statues 0; ${all((i) => `call_if_unset FLAG_HIDE_STATUE_${i + 1} {addobject ${60 + i}}`)}`);
  });

  it('las tres estatuas, y la batidora en la caja de Bonguris', () => {
    expect(statueEvents()).toMatchObject([{ localId: 60, at: { x: 4, y: 10 }, graphicsId: 'var_d', hideFlag: 'FLAG_HIDE_STATUE_1', stone: true }, { localId: 61 }, { localId: 62 }]);
    const commands = (source: HeartGoldSource, name = 'Script_Apricorn_Box'): unknown => (apricornScripts(source)[name] as { commands?: unknown } | undefined)?.commands;
    const trees = {
      'src/apricorn_tree_sys.c': 'static const u8 sTreeApricorns[NUM_APRICORN_TREE] = {\n    APRICORN_RED,\n};\n', 'src/apricorn_box.c': 'static const u16 sApricornBallItems[] = {\n    ITEM_LEVEL_BALL,\n};\n',
      'files/fielddata/script/scr_seq/scr_seq_0141.s': '', 'src/data/fieldmap/hidden_items.h': '', 'include/constants/items.h': '',
    };
    // La batidora sale cuando ya la han regalado.
    const own = sourceOf({ ...FILES, ...trees });
    expect(commands(own)).toContainEqual({ op: 'goto_if_set', args: ['FLAG_UNK_997', 'Script_Apricorn_Box_Blender'] });
    expect(commands(own, 'Script_Apricorn_Box_Blender')).toContainEqual({ op: 'athletics', args: ['juice', 0] });
    expect(commands(sourceOf(trees))).toContainEqual({ op: 'special', args: ['LookAtApricorns'] });
    expect(commands(sourceOf(trees), 'Script_Apricorn_Box_Blender')).toBeUndefined();
  });
});
