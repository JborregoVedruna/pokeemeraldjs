import { deflateSync } from 'node:zlib';
import { writeChunks } from '../../src/lib/png';
import { buildingOf, fx32, landOf, matrixOf, narcOf, nitroOf, platesOf, rgb, squareModel, texBlock, u16, u32 } from './nitro';
import { archiveOf, bankOf, sequenceOf, voiceOf, waveOf, wavesOf } from './soundKit';
import { frontier } from './frontierKit';
import { BANKS_C } from './translate.kit';

/** Un PNG con índices de color (un byte por punto). */
export const indexedPng = (width: number, height: number, color: (x: number, y: number) => number): Buffer => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 3], 8);
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw[y * (width + 1) + 1 + x] = color(x, y);
  return writeChunks([{ type: 'IHDR', data: header }, { type: 'PLTE', data: Buffer.alloc(768) }, { type: 'IDAT', data: deflateSync(raw) }, { type: 'IEND', data: Buffer.alloc(0) }]);
};

/** Una paleta (NCLR) y un mapa de casillas (NSCR) de DS. */
export const paletteOf = (...colors: readonly number[]): Buffer => Buffer.concat([Buffer.alloc(0x28), u16(...colors)]);
export const screenOf = (columns: number, rows: number, entry: (x: number, y: number) => number): Buffer => {
  const header = Buffer.alloc(0x24);
  header.writeUInt16LE(columns * 8, 0x18);
  header.writeUInt16LE(rows * 8, 0x1a);
  return Buffer.concat([header, u16(...Array.from({ length: columns * rows }, (_, i) => entry(i % columns, Math.floor(i / columns))))]);
};

/** El dibujo de un entrenador, cifrado: dos posturas de 80×80 con un cuadro pintado. La última palabra (vacía) es la semilla. */
const trainerPicture = (color: number): Buffer => {
  const [width, height] = [160, 80];
  const words = Array.from({ length: (width * height) / 4 }, (_, i) => {
    const [x, y] = [(i * 4) % width, Math.floor((i * 4) / width)];
    return x % 80 >= 24 && x % 80 < 56 && y >= 10 && y < 70 ? color * 0x1111 : 0;
  });
  let seed = 0;
  for (let i = words.length - 1; i >= 0; i--) {
    words[i] = (words[i] ?? 0) ^ (seed & 0xffff);
    seed = (Math.imul(seed, 0x41c64e6d) + 0x6073) >>> 0;
  }
  const header = Buffer.alloc(0x30);
  header.writeUInt16LE(height / 8, 0x18);
  header.writeUInt16LE(width / 8, 0x1a);
  return Buffer.concat([header, u16(...words)]);
};
const pictures = (count: number): Buffer => narcOf(...Array.from({ length: count }, (_, i) => [Buffer.alloc(1), paletteOf(0, rgb(31, i, 0)), Buffer.alloc(1), Buffer.alloc(1), trainerPicture(1)]).flat());

/** Un personaje: `frames` texturas de 32×32, vacías menos un cuadro que llega hasta dos filas antes del suelo. */
const characterOf = (name: string, frames: number): Buffer => {
  const texels = Buffer.alloc(32 * 32);
  for (let y = 10; y < 30; y++) texels.fill(1, y * 32 + 8, y * 32 + 24);
  return nitroOf('BTX0', texBlock(Array.from({ length: frames }, (_, i) => ({ name: `${name}.${i + 1}`, format: 4, texels, clear0: true, size: [2, 2] as const })), [['p', [0, rgb(0, 0, 31)]]]));
};

const texts = (rows: Readonly<Record<number, string>>): string => `<body>${Object.entries(rows).map(([i, t]) => `<row id="m" index="${i}"><language name="English">${t}</language></row>`).join('')}</body>`;
const list = (prefix: string, names: readonly string[]): string => names.map((n, i) => `#define ${prefix}_${n} ${i}`).join('\n') + '\n';

/** Las casillas de un trozo: todo cerrado menos un rectángulo de hierba; más las que se digan. */
const openTiles = (x0: number, z0: number, x1: number, z1: number, extra: Readonly<Record<number, readonly [number, boolean]>> = {}): Record<number, readonly [number, boolean]> => {
  const out: Record<number, readonly [number, boolean]> = {};
  for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) out[z * 32 + x] = x >= x0 && x < x1 && z >= z0 && z < z1 ? [2, false] : [0, true];
  return { ...out, ...extra };
};

/** Lo que se mueve: la hierba, entre su primer color y el segundo, 15 fotogramas de DS cada uno. */
const WAVES = Buffer.concat([u32(1), Buffer.from('grass'.padEnd(16, '\0')), Buffer.from([0, 15, 1, 15]), Buffer.alloc(32, 0xff)]);
const WAVING_GRASS = nitroOf('BTX0', texBlock([0, 1].map((color, i) => ({ name: `grass.${i + 1}`, format: 4, texels: Buffer.alloc(64, color) })), [['p', [0, 0]]]));

const header = (constant: string, fields: Readonly<Record<string, string>>): string => `    [${constant}] = {\n${Object.entries(fields).map(([k, v]) => `        .${k} = ${v},\n`).join('')}    },\n`;
const outside = { areaDataBank: '0', matrixId: 'NARC_map_matrix_map_matrix_0000_EVERYWHERE_bin', regionNo: 'MAP_REGION_JOHTO', bikeAllowed: 'TRUE', escapeRopeAllowed: 'FALSE' } as const;
const person = { movement: 0, type: 0, eventFlag: 'FLAG_NOTHING', facingDirection: 1, param0: 0, xRange: 0, yRange: 0 } as const;

/**
 * Un HeartGold en miniatura: un pueblo y una ruta que se unen, la casa del protagonista y el resto de tablas con un par de cosas cada una.
 * Todo inventado, con los formatos del original, para sacarlo entero sin tener el decompilado.
 */
export const miniGame = (): Record<string, string | Buffer> => {
  const scripts = 'files/fielddata/script/scr_seq';
  const events = 'files/fielddata/eventdata/zone_event';
  const flat = platesOf({ box: [-256, -256, 256, 256], y: 0 });
  const ground = squareModel('suelo', 512, 0);
  const building = nitroOf('BMD0', squareModel('casa', 32, 16, 'wall'), texBlock([{ name: 'wall', format: 4, texels: Buffer.alloc(64, 1) }], [['grass_pl', [0, rgb(31, 31, 0)]]]));
  const terrain = nitroOf('BMD0', ground);
  const grass = nitroOf('BTX0', texBlock([{ name: 'grass', format: 4, texels: Buffer.alloc(64) }], [['grass_pl', [rgb(0, 31, 0), rgb(31, 0, 0)]]]));
  const area = Buffer.concat([u16(0, 0, 0), Buffer.from([1, 0])]);
  return {
    // Las salas del Frente Batalla y sus tablas, con los textos que piden.
    ...frontier(),
    ...Object.fromEntries(['0032', '0095', '0096', '0097', '0098', '0195', '0426', '0441'].map((bank) => [`files/msgdata/msg/msg_${bank}.gmm`, texts({ 1: 'Welcome to the room!', 24: 'The {STRVAR_1 15, 0, 0} type?', 31: 'The boss?', 32: 'Wait!' })])),
    'files/msgdata/msg/msg_0027.gmm': texts({ 0: 'Ana', 1: 'Ben' }), 'files/msgdata/msg/msg_0724.gmm': texts({ 0: 'Hi!', 1: 'I won!', 2: 'I lost!', 3: 'Yo!' }), 'files/msgdata/msg/msg_0735.gmm': texts({ 0: 'Normal', 1: 'Fighting' }),
    'src/script_manager.c': BANKS_C,
    'include/constants/std_script.h': '#define std_nurse_joy 2000\n#define std_pokemart 2001\n#define std_special_mart 2002\n#define std_item 7000\n#define std_hidden 8000\n#define std_common 10000\n',
    'include/constants/maps.h': '#define MAP_EVERYWHERE 0 // MAP_ALL\n#define MAP_NEW_BARK 1 // MAP_T20\n#define MAP_ROUTE_29 2 // MAP_R29\n#define MAP_NEW_BARK_PLAYER_HOUSE_1F 3 // MAP_T20R0201\n#define MAP_NEW_BARK_PLAYER_HOUSE_2F 4 // MAP_T20R0202\n',
    'src/data/map_headers.h': header('MAP_EVERYWHERE', {}) + header('MAP_RARO', {})
      + header('MAP_NEW_BARK', { ...outside, scriptsBank: 'NARC_scr_seq_scr_seq_0842_T20_bin', scriptHeaderBank: 'NARC_scr_seq_scr_seq_0615_T20_hdr_bin', msgBank: 'NARC_msg_msg_0542_T20_bin', dayMusicId: 'SEQ_GS_TOWN', eventsBank: 'NARC_zone_event_057_T20_bin', mapsec: 'MAPSEC_NEW_BARK_CITY', weather: '1', mapType: 'MAP_TYPE_CITY_TOWN', wildEncounterBank: 'ENCDATA_NA' })
      + header('MAP_ROUTE_29', { ...outside, scriptsBank: 'NARC_scr_seq_scr_seq_0900_R29_bin', scriptHeaderBank: 'NARC_x', msgBank: 'NARC_msg_msg_0542_T20_bin', dayMusicId: 'SEQ_GS_TOWN', eventsBank: 'NARC_zone_event_058_R29_bin', mapsec: 'MAPSEC_ROUTE_29', mapType: 'MAP_TYPE_ROUTE', wildEncounterBank: 'ENCDATA_R29' })
      + ['1F', '2F'].map((floor, i) => header(`MAP_NEW_BARK_PLAYER_HOUSE_${floor}`, {
        areaDataBank: '1', matrixId: `NARC_map_matrix_map_matrix_000${i + 1}_bin`, regionNo: 'MAP_REGION_KANTO', scriptsBank: 'NARC_scr_seq_scr_seq_0843_T20R0201_bin', scriptHeaderBank: 'NARC_scr_seq_scr_seq_0616_T20R0201_hdr_bin', msgBank: 'NARC_msg_msg_0542_T20_bin',
        dayMusicId: 'MUTE', eventsBank: `NARC_zone_event_059_T20R020${i + 1}_bin`, mapsec: i ? 'MAPSEC_DARK_CAVE' : 'MAPSEC_NEW_BARK_CITY', worldMapX: '20', worldMapY: '5', mapType: i ? 'MAP_TYPE_CAVE' : 'MAP_TYPE_INTERIOR', weather: i ? '11' : '0', battleBg: 'BATTLE_BG_LANCE',
      })).join(''),
    'files/fielddata/mapmatrix/map_matrix/map_matrix_0000_EVERYWHERE.bin': matrixOf(2, 1, [0, 1], [2, 1]), 'files/fielddata/mapmatrix/map_matrix/map_matrix_0001.bin': matrixOf(1, 1, [2]), 'files/fielddata/mapmatrix/map_matrix/map_matrix_0002.bin': matrixOf(1, 1, [2]),
    'files/a/0/6/5': narcOf(
      landOf(terrain, { tiles: openTiles(4, 8, 32, 16), plates: flat }),
      landOf(terrain, { tiles: openTiles(0, 8, 20, 16, { [7 * 32 + 10]: [105, true], [31 * 32 + 30]: [16, false] }), plates: flat, buildings: [buildingOf(0, [-88, 0, -120]), buildingOf(1, [0, 0, 0]), buildingOf(9, [0, 0, 0])] }),
      landOf(terrain, { tiles: openTiles(12, 12, 18, 18, { [18 * 32 + 14]: [0, false] }), plates: flat }),
    ),
    'files/a/0/4/2': narcOf(area, Buffer.concat([u16(5, 0, 0), Buffer.from([0, 0])])), 'files/a/0/4/4': narcOf(grass), 'files/a/0/7/0': narcOf(Buffer.from('nada')),
    // La hierba se mueve: dos dibujos de medio segundo.
    'files/data/fldtanime.narc': narcOf(WAVES, WAVING_GRASS),
    'files/a/0/4/0': narcOf(building, nitroOf('BMD0', squareModel('wind_1', 16, 0))), 'files/a/1/4/8': narcOf(building),
    [`${events}/057_T20.json`]: JSON.stringify({
      objects: [{ ...person, id: 'obj_T20_silver', spriteId: 'SPRITE_GSRIVEL', scriptId: '_EV_scr_seq_T20_000 + 1', x: 40, z: 10 }, { ...person, id: 'obj_T20_ball', spriteId: 'SPRITE_MONSTARBALL', scriptId: 'std_item', x: 41, z: 10 }, { ...person, id: 'obj_T20_mon', spriteId: 'SPRITE_FOLLOWER_MON_STATIC_MARILL', scriptId: 'std_nurse_joy', x: 42, z: 10 }, { ...person, id: 'obj_T20_x', spriteId: 'SPRITE_NOBODY', scriptId: 0, x: 43, z: 10 }],
      warps: [{ x: 42, z: 7, header: 'MAP_NEW_BARK_PLAYER_HOUSE_1F', anchor: 0 }], bgs: [{ scriptId: 'std_perdido', type: 2, x: 33, z: 9, dir: 0 }],
    }),
    [`${events}/058_R29.json`]: JSON.stringify({ objects: [{ ...person, id: 'obj_R29_joey', spriteId: 'SPRITE_HERO', scriptId: 'std_trainer(TRAINER_JOEY)', x: 10, z: 10 }] }),
    [`${events}/059_T20R0201.json`]: JSON.stringify({ objects: [{ ...person, id: 'obj_T20R0201_gsmama', spriteId: 'SPRITE_GSMAMA', scriptId: 0, x: 15, z: 13 }], warps: [{ x: 14, z: 18, header: 'MAP_NEW_BARK', anchor: 0 }, { x: 13, z: 12, header: 'MAP_EVERYWHERE', anchor: 256 }] }),
    [`${events}/059_T20R0202.json`]: '{}',
    [`${scripts}/event_T20.h`]: '#define obj_T20_silver 0\n#define MI_NUMERO 4\n',
    [`${scripts}/scr_seq_0842_T20.s`]: 'scr_seq_T20_000:\n\tGetPersonCoords obj_T20_silver, VAR_TEMP_x4000, VAR_TEMP_x4001\n\tNPCMsg msg_0542_T20_00001\n\tGiveItemNoCheck ITEM_POTION, 1\n\tSetVar VAR_OBJ_0, SPRITE_HERO\n\tSetVar VAR_A, SPECIES_PIDGEY\n\tSetVar VAR_A, MOVE_CUT\n\tMenuInit 1, 1, 0, 0, VAR_SPECIAL_RESULT\n\tMenuItemAdd 2, 255, 0\n\tMenuExec\n\tOrdenPerdida 3\n\tEnd\nscr_seq_T20_001:\n\tEnd\n',
    [`${scripts}/scr_seq_0843_T20R0201.s`]: 'scr_seq_T20R0201_000:\n\tEnd\n', [`${scripts}/scr_seq_0900_R29.s`]: 'scr_seq_R29_000:\n\tEnd\n', [`${scripts}/scr_seq_0003.s`]: 'scr_seq_0003_000:\n\tNPCMsg 0\n\tEnd\n',
    [`${scripts}/scr_seq_0615_T20_hdr.s`]: '\tInitScriptEntry_OnTransition _EV_scr_seq_T20_001 + 1\n\tInitScriptGoToIfEqual VAR_SCENE, 2, _EV_scr_seq_T20_001 + 1\n\tInitScriptGoToIfEqual VAR_SCENE, 3, 0\n',
    [`${scripts}/scr_seq_0616_T20R0201_hdr.s`]: '\tInitScriptEntry_OnLoad _EV_scr_seq_T20R0201_000 + 1\n',
    [`${scripts}/scr_seq_0141.s`]: 'scr_seq_0141_000:\n\tSetVar VAR_SPECIAL_x8008, 3\n\tSetVar VAR_SPECIAL_x8009, 1\n\tEnd\n', [`${scripts}/scr_seq_0149.s`]: 'a:\n\tSetFlag FLAG_HIDE_SILVER\n\tEnd\n',
    'files/msgdata/msg/msg_0542_T20.gmm': texts({ 1: 'Hello, {STRVAR_1 3, 0, 0}!', 2: 'YES' }), 'files/msgdata/msg/msg_0040.gmm': texts({ 0: 'Common.' }),
    'files/msgdata/msg/msg_0219.gmm': texts({ 6: 'Welcome!', 43: '{STRVAR_1 3, 0, 0}!\\rReady?{YESNO 0}' }), 'files/msgdata/msg/msg_0222.gmm': texts({ 4: 'RedScale', 5: 'Card' }), 'files/msgdata/msg/msg_0279.gmm': texts({ 1: 'New Bark City', 2: 'Route 29', 3: 'Dark Cave' }),
    'files/msgdata/msg/msg_0200.gmm': texts({ 0: 'Rocky', 1: 'Kirk' }), 'files/msgdata/msg/msg_0730.gmm': texts({ 2: 'Youngster', 3: '{PKMN} Trainer' }),
    'src/item.c': `sTMHMMoves[] = { ${Array.from({ length: 92 }, (_, i) => (i ? 'MOVE_TACKLE' : 'MOVE_ROOST')).join(', ')}, MOVE_CUT };\n${['POTION', 'RED_SCALE', 'DATA_CARD_01', 'TM01'].map((n) => `[ITEM_${n}] = { NARC_a, NARC_item_icon_item_icon_001_NCGR, NARC_item_icon_item_icon_002_NCLR },`).join('\n')}`,
    'files/itemtool/itemdata/item_icon/item_icon_001.NCGR': Buffer.concat([Buffer.alloc(0x30), Buffer.alloc(16 * 32, 0x11)]), 'files/itemtool/itemdata/item_icon/item_icon_002.NCLR': paletteOf(0, rgb(31, 0, 0)),
    'files/itemtool/itemdata/item_data.csv': 'item,price\nITEM_TM01,2500\n',
    'include/constants/items.h': '#define ITEM_NONE 0\n#define ITEM_MASTER_BALL 1\n#define ITEM_POTION 3\n#define ITEM_RED_SCALE 4\n#define ITEM_DATA_CARD_01 5\n#define ITEM_TM01 6\n#define ITEM_HM01 7\n#define ITEM_SIN_ICONO 8\n#define ITEM_TM02 9\n#define ITEM_TM03 10\n',
    'include/constants/species.h': list('SPECIES', ['NONE', 'PIDGEY', 'RATTATA']), 'include/constants/moves.h': list('MOVE', ['NONE', 'CUT', 'TACKLE', 'ROOST']),
    'include/constants/sprites.h': list('SPRITE', ['NONE', 'HERO', 'HEROINE', 'GSRIVEL', 'GSMAMA', 'STAND_3', 'SQUARE', 'STOP', 'FOLLOWER_MON_STATIC_MARILL']),
    'include/constants/map_sections.h': list('MAPSEC', ['MYSTERY_ZONE', 'NEW_BARK_CITY', 'ROUTE_29', 'DARK_CAVE']), 'include/constants/trainer_class.h': list('TRAINERCLASS', ['PKMN_TRAINER_ETHAN', 'PKMN_TRAINER_LYRA', 'YOUNGSTER', 'PKMN_TRAINER_LANCE']),
    'include/constants/trainers.h': list('TRAINER', ['NONE', 'JOEY', 'PKMN_TRAINER_LANCE_LANCE', 'TWINS', 'EMPTY', 'MEDIUM_GRACE']),
    ...Object.fromEntries((([['hero', 32], ['heroine', 32], ['cyclehero', 16], ['swimhero', 4], ['fishinghero', 12], ['gsrivel', 16], ['gsmama', 8], ['stand', 1], ['gsmama', 1]]) as const).map(([name, n], i) => [`files/data/mmodel/mmodel/mmodel_0000000${i}.NSBTX`, characterOf(name, n)])),
    'files/data/mmodel/mmodel/mmodel_00000009.NSBTX': nitroOf('BTX0', Buffer.from('NADA')), 'files/data/mmodel/mmodel/leeme.txt': '',
    'src/data/fieldmap/hidden_items.h': '', 'src/scrcmd_mart.c': '    { ITEM_POTION, 1 },\nconst u16 _uno[] = { ITEM_POTION };\nconst u16 *_0210FA3C[] = { _uno };\n', 'src/field_misc_util.c': '',
    'files/a/1/1/2': narcOf(u32(1, 1, 1, 1, 1, 1, 1, 9, 2, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 2, 0)),
    'files/fielddata/encountdata/gs_enc_data.json': JSON.stringify({ encounters: [{ map: 'R29', land: { rate: 25, mons: [{ level: 3, species: 'SPECIES_PIDGEY' }] }, surf: { rate: 0, mons: [] }, rock_smash: { rate: 0, mons: [] }, fishing: { old_rod: { rate: 0, mons: [] }, good_rod: { rate: 0, mons: [] }, super_rod: { rate: 0, mons: [] } } }] }),
    // Un árbol de la Ruta 29 del que cae algo, otro de un mapa que no está y la ficha sin dibujos de medallas.
    'files/arc/headbutt.json': JSON.stringify({ tables: ['R29', 'NADA'].map((Map) => ({ Map, CommonMons: [{ species: 'SPECIES_PIDGEY', minLevel: 2, maxLevel: 3 }], RareMons: [], SecretMons: [], Trees: [[{ x: 33, y: 1 }]], SecretTrees: [] })) }),
    'src/field/headbutt.c': ['1', '2', '3', '4', '5Plus'].map((n) => `static const s8 sRareTreeLUT_${n}[][1] = {\n    { TREETYPE_COMMON },\n};\n`).join(''),
    'files/a/0/4/9': narcOf(...Array.from({ length: 60 }, () => Buffer.alloc(0x40))),
    'files/a/0/5/8': pictures(4), 'files/a/0/0/6': pictures(4),
    'files/poketool/trainer/trainers.json': JSON.stringify({ trainers: [
      { class: 'TRAINERCLASS_YOUNGSTER', name: '-', items: [], ai_flags: 0, double: 0, party: [], messages: [] },
      { class: 'TRAINERCLASS_YOUNGSTER', name: '{TRNAME}Joey', items: ['ITEM_POTION', 'ITEM_NONE'], ai_flags: 3, double: 0, party: [{ difficulty: 255, level: 4, species: 'SPECIES_RATTATA', item: 'ITEM_POTION', moves: ['MOVE_TACKLE', 'MOVE_NONE'] }, { difficulty: 0, level: 2, species: 'SPECIES_PIDGEY', item: 'ITEM_FANTASMA' }], messages: [{ type: 'TRMSG_INTRO', message: 'Hi!' }, { type: 'TRMSG_LOSE', message: 'Oh.' }, { type: 'TRMSG_LAST_POKE', message: 'My last!' }, { type: 'TRMSG_LAST_POKE_HALF', message: 'Hold on!' }] },
      { class: 'TRAINERCLASS_PKMN_TRAINER_LANCE', name: 'Lance', items: [], ai_flags: 0, double: '1', party: [{ difficulty: 100, level: 50, species: 'SPECIES_PIDGEY' }], messages: [] },
      { class: 'TRAINERCLASS_YOUNGSTER', name: 'Amy and Mimi', items: [], ai_flags: 0, double: 2, party: [{ difficulty: 0, level: 9, species: 'SPECIES_PIDGEY' }], messages: ['INTRO', 'LOSE', 'AFTER', '1POKE'].flatMap((k) => [1, 2].map((n) => ({ type: `TRMSG_DBL_${k}_${n}`, message: `${k} ${n}` }))) },
      { class: 'TRAINERCLASS_YOUNGSTER', name: '-', items: [], ai_flags: 0, double: 0, party: [], messages: [] },
      { class: 'TRAINERCLASS_YOUNGSTER', name: 'Grace', items: [], ai_flags: 0, double: 0, party: [{ difficulty: 0, level: 9, species: 'SPECIES_PIDGEY' }], messages: [{ type: 'TRMSG_INTRO', message: 'Hi!' }] },
    ] }),
    'asm/overlay_12_battle_command.s': '\t.short TRAINERCLASS_YOUNGSTER, 4\n', 'src/field_bgm.c': '    { TRAINERCLASS_YOUNGSTER, SEQ_GS_EYE_KID, SEQ_X },\n', 'src/trainer_data.c': '    TRAINER_MALE,   // TRAINERCLASS_YOUNGSTER\n    TRAINER_FEMALE,   // TRAINERCLASS_PKMN_TRAINER_LYRA\n',
    'src/battle_intro_config.c': '{ 1, SEQ_GS_VS_KID },\n{ TRAINERCLASS_YOUNGSTER, 0 },\n',
    'src/spawn_warp.c': '    { FLYPOINT_NEW_BARK, TRUE, TRUE, 0, MAP_NEW_BARK_PLAYER_HOUSE_1F, 6, 8, MAP_NEW_BARK, 42, 9, MAP_NEW_BARK, 42, 9 },\n    { FLYPOINT_ROUTE, FALSE, TRUE, 0, MAP_NEW_BARK_PLAYER_HOUSE_2F, 6, 8, MAP_ROUTE_29, 10, 12, MAP_X, 1, 1 },\n    { FLYPOINT_NADA, FALSE, FALSE, 0, MAP_NEW_BARK, 6, 8, MAP_NEW_BARK, 1, 1, MAP_X, 1, 1 },\n    { FLYPOINT_LEJOS, TRUE, TRUE, 0, MAP_X, 6, 8, MAP_Y, 1, 1, MAP_X, 1, 1 },\n',
    'files/application/pokegear/map/pgmap_gra/pgmap_gra_00000010.png': indexedPng(16, 8, (x) => (x < 8 ? 1 : x - 8)), 'files/application/pokegear/map/pgmap_gra/pgmap_gra_00000011.NSCR': screenOf(47, 20, (x, y) => (x === 1 ? 1 : x === 2 ? 0x401 : y === 1 ? 0x801 : 0)),
    'files/application/pokegear/map/pgmap_gra/pgmap_gra_00000063.NCLR': paletteOf(0, rgb(31, 0, 0), rgb(0, 31, 0), 0, 0, 0, 0, rgb(0, 0, 31)),
    'files/poketool/johtozukan.narc': narcOf(u16(0, 10, 0)),
    'src/field/script_menu.c': 'int MapNumToFloorNo(int mapId) {\n    switch (mapId) {\n    case MAP_NEW_BARK:\n        return 1;\n    }\n}\n',
    'src/field_roamer.c': 'x sRoamerLocations[ROAMER_LOC_COUNT] = {\n    MAP_ROUTE_29,\n    MAP_ROUTE_30,\n};\nx sRoamerAdjacencyTable[ROAMER_LOC_COUNT] = {\n    { 1, { ROAMER_LOC_R30, -1 } },\n    { 1, { ROAMER_LOC_R29, -1 } },\n};\n',
    ...Object.fromEntries([['03.png', indexedPng(16, 8, (x) => (x < 8 ? 0 : 1))], ['34.png', indexedPng(16, 8, () => 2)], ['00.NSCR', screenOf(32, 24, (x) => x & 1)], ['35.NSCR', screenOf(32, 24, () => 0xc00)], ['04.NCLR', paletteOf(0, rgb(31, 31, 0), rgb(0, 31, 31))]].map(([name, data]) => [`files/demo/title/titledemo/titledemo_000000${String(name)}`, data as Buffer])),
    'files/data/sound/gs_sound_data.sdat': archiveOf([['SEQ_GS_TOWN', sequenceOf(60, 127, 24, 0xff)]], bankOf([1, voiceOf(0)]), wavesOf(waveOf(0, fx32(1)))),
  };
};
