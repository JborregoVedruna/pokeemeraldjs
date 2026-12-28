import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { FIRERED_ROOT, SOURCE_ROOT } from '../src/config';
import { withRowPalette } from '../src/extractors/bagCases';
import { lessonsExtractor } from '../src/extractors/lessons';
import { caseStrings, discTypes, hmColors, originalBagCases, shadedRows } from '../src/lib/bagCases';
import { cTexts, incTexts, joinLiterals } from '../src/lib/c/texts';
import { windowTemplates } from '../src/lib/c/windows';
import { plain, pokedudeBattles, tutorialCatch } from '../src/lib/demoBattles';
import { dossierConfig, dossierPeople, dossierStrings } from '../src/lib/dossier';
import { createState, type ExtractContext } from '../src/lib/Extractor';
import { layered, type RgbaImage } from '../src/lib/gbaGraphics';
import { helpConfig, helpData, helpStrings, startMenuNotes } from '../src/lib/help';
import { lessonsConfig, lessonsStrings } from '../src/lib/lessons';
import { machineNumbers } from '../src/lib/machines';
import { moveAliases } from '../src/lib/names';
import { OriginalSource } from '../src/lib/OriginalSource';
import { withAdditions } from '../src/lib/originalScripts';
import { recapConfig, recapStrings } from '../src/lib/recap';
import { isGameOwned } from '../src/lib/distribute';
import { decodeOwnRgba } from '../src/lib/png';
import { SourceContext } from '../src/lib/SourceContext';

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

  it('las MT y MO por su número, como las nombran los guiones de Kanto', () => {
    const { root } = sourceOf({ 'include/constants/tms_hms.h': '#define FOREACH_TM(F) \\\n    F(FOCUS_PUNCH) \\\n    F(DIG)\n\n#define FOREACH_HM(F) \\\n    F(CUT)\n' });
    expect([...machineNumbers(root)]).toEqual([['ITEM_TM01', 'ITEM_TM_FOCUS_PUNCH'], ['ITEM_TM02', 'ITEM_TM_DIG'], ['ITEM_HM01', 'ITEM_HM_CUT']]);
  });

  it('los movimientos que cambiaron de nombre, por el de ahora', () => {
    expect([...moveAliases('enum Move {\n    MOVE_HIGH_JUMP_KICK = 136,\n    MOVE_HI_JUMP_KICK = MOVE_HIGH_JUMP_KICK, // Pre-Gen VI name\n};\n')]).toEqual([['MOVE_HI_JUMP_KICK', 'MOVE_HIGH_JUMP_KICK']]);
  });

  it('a un guion se le añaden líneas delante o detrás de otra, y si no está, se dice', () => {
    const lines = ['\tlockall', '\tspecial   Uno', '\treleaseall'];
    const additions = [{ label: 'A', after: 'special Uno', lines: ['x', 'y'] }, { label: 'A', before: 'releaseall', lines: ['z'] }, { label: 'B', after: 'nada', lines: [] }];
    expect(withAdditions('A', lines, additions)).toEqual(['\tlockall', '\tspecial   Uno', 'x', 'y', 'z', '\treleaseall']);
    expect(withAdditions('C', lines, additions)).toEqual(lines);
    expect(() => withAdditions('B', lines, additions)).toThrow('B: sin «nada»');
  });

  it('los fondos de combate son de cada juego; los de los campos, del motor', () => {
    expect(['env_plain', 'env_slide_gym', 'env_entry_water', 'env_terrain_misty', 'cursor'].map((name) => isGameOwned(`assets/battle/${name}.png`))).toEqual([true, true, true, false, false]);
    expect(isGameOwned('data/battle_setting.json')).toBe(true);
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

  it('una captura de tutorial: lo que lleva en la mochila y cómo llega a la bola', () => {
    expect(tutorialCatch(['potion', 'ultra_ball'])).toEqual({
      bag: { items: [{ item: 'potion', quantity: 1 }], poke_balls: [{ item: 'ultra_ball', quantity: 1 }] },
      turns: [{ kind: 'throw', ball: 'ultra_ball', bag: { every: 102, steps: ['right', 'a', 'a'] } }], waits: { fight: 64, open: 128, move: 80 },
    });
    expect(tutorialCatch([]).bag).toEqual({ items: [], poke_balls: [{ item: 'poke_ball', quantity: 1 }] });
    expect([plain('SPECIES_MR_MIME', 'SPECIES_'), plain(undefined, 'ITEM_')]).toEqual(['mr_mime', '']);
  });

  it('un combate que se mira: turnos, comentarios y lo que se queda sin decir', () => {
    const script = { every: 1, steps: [] };
    const menus = { item: { item: 'antidote', bag: script, party: script }, throw: { ball: 'poke_ball', bag: script }, party: script };
    const code = (foe: string): string => `
static const struct Info sParties_Battle[] = {
    { .side = B_SIDE_PLAYER, .level = 15, .species = SPECIES_RATTATA, .moves = {MOVE_TACKLE, MOVE_BITE}, .nature = NATURE_LAX, .gender = MALE },
    ${foe}
    {0xFF}
};
static const struct Info *const sPokedudeBattlePartyPointers[] = { [TTVSCR_BATTLE] = sParties_Battle, };
static const struct Input sAct_Battle[] = { { .cursorPos = {0, 0}, .delay = {64, 0} }, { .cursorPos = {1, 0}, .delay = {64, 0} }, { .cursorPos = {2, 0}, .delay = {64, 0} }, { .cursorPos = {4, 0} } };
static const struct Input *const sInputScripts_ChooseAction[] = { [TTVSCR_BATTLE] = sAct_Battle, };
static const struct Input sMove_Battle[] = { { .cursorPos = {1, 3}, .delay = {32, 0} }, { .cursorPos = {255, 0} } };
static const struct Input *const sInputScripts_ChooseMove[] = { [TTVSCR_BATTLE] = sMove_Battle, };
static const struct Text sText_Battle[] = {
    { .btlcmd = CONTROLLER_CHOOSEACTION, .callback = PokedudeAction_PrintVoiceoverMessage },
    { .btlcmd = CONTROLLER_PRINTSTRING, .stringid = STRINGID_USEDMOVE, .callback = PokedudeAction_PrintMessageWithHealthboxPals },
    { .btlcmd = CONTROLLER_CHOOSEACTION, .callback = NULL },
    { .btlcmd = CONTROLLER_NADA, .callback = PokedudeAction_PrintVoiceoverMessage },
};
static const struct Text *const sPokedudeTextScripts[] = { [TTVSCR_BATTLE] = sText_Battle, };
static const u8 *const sWords[] = { Text_One, Text_Two, NULL };
switch (x) { case TTVSCR_BATTLE: default: return sWords[0]; }`;
    const battle = pokedudeBattles(code('{ .side = B_SIDE_OPPONENT, .level = 8, .species = SPECIES_PIDGEY, .moves = {MOVE_GUST}, .nature = NATURE_HARDY, .gender = FEMALE },'), menus, { items: [] }, (label) => `x.${label}`).get('battle');
    expect(battle).toMatchObject({
      party: [{ species: 'rattata', level: 15, moves: ['tackle', 'bite'], gender: 'male', nature: 'lax', ivs: 0 }], foe: { species: 'pidgey', gender: 'female' }, foeMoves: [3],
      waits: { fight: 64, open: 64, move: 32 }, transition: 'white_bars_fade', exact: true, stoppable: true,
    });
    expect(battle?.turns.map((t) => t.kind)).toEqual(['fight', 'item', 'switch']);
    expect(battle?.turns[0]).toEqual({ kind: 'fight', move: 1 });
    expect(battle?.comments).toEqual([{ when: 'action', text: 'x.Text_One' }, { when: 'foe_move', text: 'x.Text_Two', light: true }, { when: 'action' }, { when: 'end', text: 'x.' }]);
    expect(() => pokedudeBattles(code(''), menus, {}, String)).toThrow('sin rival');
    expect(() => pokedudeBattles(code('').replace('sAct_Battle[]', 'sOtra[]'), menus, {}, String)).toThrow('Sin la tabla sAct_Battle');
  });

  it('sin el decompilado de Rojo Fuego no hay lecciones, y se avisa', async () => {
    const report = await lessonsExtractor.run({ original: null } as unknown as ExtractContext);
    expect(report).toMatchObject({ count: 0, outputs: [], warnings: [expect.stringContaining('POKEFIRERED_PATH')] });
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

  it('la ayuda de L y R: sus temas, las preguntas de cada sitio y todos sus textos', () => {
    const { topics, places, maps } = helpData(original, (constant) => constant);
    expect(topics.map((topic) => topic.id)).toEqual(['about_game', 'what_to_do', 'how_to_do', 'terms', 'type_matchup']);
    expect(topics.find((topic) => topic.id === 'how_to_do')?.entries).toMatchObject({ using_pokedex: { flags: ['FLAG_SYS_POKEDEX_GET'] }, using_town_map: { item: 'town_map' } });
    expect(topics.find((topic) => topic.id === 'terms')?.basics).toMatchObject({ flag: 'FLAG_DEFEATED_BROCK' });
    expect(Object.keys(places['title'] ?? {})).toEqual(['about_game']);
    expect(places['gym']?.['type_matchup']).toHaveLength(35);
    expect(maps.map((rule) => rule.place)).toEqual(['surfing', 'dungeon', 'dungeon', 'players_house', 'oaks_lab', 'pokecenter', 'mart', 'gym', 'indoors', 'overworld']);
    expect(maps.slice(1, 8).every((rule) => (rule.maps?.length ?? 0) > 0)).toBe(true);
    const texts = helpStrings(original);
    expect(Object.entries(texts).filter(([, value]) => value === '')).toEqual([]);
    // Cada pregunta de cada sitio tiene su texto y su respuesta.
    const asked = Object.values(places).flatMap((place) => Object.entries(place).flatMap(([topic, ids]) => ids.map((id) => `help.${topic}.${id}`)));
    expect(asked.filter((key) => !texts[key] || !texts[`${key}.answer`])).toEqual([]);
  });

  it('cómo se abre la ayuda, y lo que se dice de cada opción del menú START', () => {
    const { scriptPlaces, ...config } = helpConfig(original);
    expect(config).toEqual({
      seenFlag: 'FLAG_SYS_SAW_HELP_SYSTEM_INTRO', sounds: { open: 'se_rg_help_open', close: 'se_rg_help_close', error: 'se_rg_help_error' },
      keptInBattle: expect.arrayContaining(['bag', 'party']), someoneFlag: 'FLAG_SYS_PC_LANETTE',
    });
    expect(scriptPlaces).toEqual(expect.arrayContaining(['pc', 'pc.misc', 'pc.bedroom']));
    expect(startMenuNotes(original)).toMatchObject({ pokedex: 'gStartMenuDesc_Pokedex', options: 'gStartMenuDesc_Option', retire: 'gStartMenuDesc_Retire' });
  });

  it('el resumen de la aventura: sitios, llegadas, objetos y lo que no se cuenta', () => {
    const { places, ...config } = recapConfig(original, (constant) => constant, new Map([['ITEM_OAKS_PARCEL', 'ITEM_PARCEL']]));
    expect(config).toMatchObject({ scenes: 4, steps: 32, home: 'MAP_PALLET_TOWN', fieldMoves: { FIELD_MOVE_FLY: 'gText_QuestLog_UsedFly' } });
    expect(config.arrivals).toHaveLength(17);
    expect(config.storyItems.filter((i) => i.map || i.item === 'parcel')).toEqual([{ item: 'parcel' }, { item: 'town_map', map: 'MAP_PALLET_TOWN_RIVALS_HOUSE' }]);
    expect(config.quietMaps).toEqual(expect.arrayContaining(['MAP_TRAINER_TOWER_1F', 'MAP_SILPH_CO_ELEVATOR']));
    expect(config.quietSpecies).toContain('ho_oh');
    // Las dos bocas del Túnel Roca y de las Islas Espuma dicen lo mismo: una entrada para cada una.
    expect(places).toHaveLength(49);
    expect(places.filter((p) => p.when).map((p) => p.when?.flag).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => `FLAG_BADGE0${n}_GET`));
    expect(places.find((p) => p.outside === 'MAP_PEWTER_CITY' && p.when)?.when?.flag).toBe('FLAG_BADGE01_GET');
    expect(places.filter((p) => p.afterSlots).map((p) => p.inside)).toEqual(['MAP_CELADON_CITY_GAME_CORNER']);
    // Cada frase que pide tiene su texto, y los huecos van como los lee el motor.
    const texts = recapStrings(original);
    const asked = [...Object.values(config.fieldMoves), ...places.flatMap((p) => [p.name, p.text, p.when?.text ?? p.text])];
    expect(asked.filter((key) => !texts[key])).toEqual([]);
    expect(Object.values(texts).filter((t) => t.includes('0x'))).toEqual([]);
    expect(texts['gText_QuestLog_SwitchedMonsWithinBox']).toBe('Switched around {DYNAMIC_1} and\n{DYNAMIC_2} in {DYNAMIC_0}.');
    expect(() => recapConfig(sourceOf({ 'src/quest_log_events.c': '', 'src/item.c': '' }), (c) => c, new Map())).toThrow('sin TrySetObtainedItemQuestLogEvent');
  });

  it('las seis lecciones del Poké Tele: cuatro son combates y dos, de mochila', () => {
    const { lessons, music } = lessonsConfig(original, new SourceContext(SOURCE_ROOT, 'firered'));
    expect(lessons.map((l) => l.demo.kind)).toEqual(['battle', 'battle', 'battle', 'battle', 'bag', 'bag']);
    expect(lessons.filter((l) => l.needs).map((l) => l.title)).toEqual(['lesson.tms.title', 'lesson.register.title']);
    expect(music).toEqual({ list: 'mus_rg_teachy_tv_menu', lesson: 'mus_rg_follow_me' });
    const battles = lessons.flatMap((l) => (l.demo.kind === 'battle' ? [l.demo.battle] : []));
    expect(battles.map((b) => [...b.party, b.foe].map((m) => m.species))).toEqual([['rattata', 'pidgey'], ['rattata', 'oddish'], ['poliwag', 'butterfree', 'oddish'], ['butterfree', 'jigglypuff']]);
    expect(battles.map((b) => b.turns.map((t) => t.kind))).toEqual([['fight'], ['fight', 'item', 'fight'], ['fight', 'switch', 'fight'], ['fight', 'fight', 'throw']]);
    // Todo lo que se dice tiene su texto.
    const strings = lessonsStrings(original);
    expect(Object.entries(strings).filter(([, text]) => text.length === 0)).toEqual([]);
    const said = battles.flatMap((b) => b.comments ?? []).flatMap((c) => (c.text === undefined ? [] : [c.text]));
    expect(said.length).toBeGreaterThan(10);
    expect(said.filter((key) => !(key in strings))).toEqual([]);
    for (const lesson of lessons) {
      expect([lesson.title, lesson.before, lesson.after].filter((key) => !(key in strings))).toEqual([]);
      if (lesson.demo.kind === 'bag') expect(lesson.demo.script.steps.flatMap((s) => (typeof s === 'object' && 'say' in s && !(s.say in strings) ? [s.say] : []))).toEqual([]);
    }
    const bag = lessons[4]?.demo.kind === 'bag' ? lessons[4].demo.bag : {};
    expect(bag.key_items?.map((i) => i.item)).toEqual(['teachy_tv', 'tm_case']);
    expect(bag.tm_hm?.every((i) => i.item.startsWith('tm_') && !/^tm_?\d/.test(i.item))).toBe(true);
  });

  it('sus dibujos: el televisor, los carteles, el trozo de mapa, el presentador y la hierba', async () => {
    const out = mkdtempSync(join(tmpdir(), 'pokejs-lessons-'));
    temp.push(out);
    const report = await lessonsExtractor.run({ source: new SourceContext(SOURCE_ROOT, 'firered'), original, dataDir: join(out, 'data'), assetsDir: join(out, 'assets'), state: createState(), log: () => undefined });
    expect(report.warnings).toEqual([]);
    const size = (name: string): number[] => {
      const { width, height } = decodeOwnRgba(readFileSync(join(out, `assets/lessons/${name}.png`)));
      return [width, height];
    };
    expect({ frame: size('frame'), title: size('title'), snow: size('snow'), field: size('field') }).toEqual({ frame: [240, 160], title: [240, 160], snow: [8, 8], field: [256, 144] });
    const { grass } = JSON.parse(readFileSync(join(out, 'data/lessons.json'), 'utf8')) as { grass: string[] };
    expect(grass).toHaveLength(9);
    expect(grass.every((row) => /^[01]{16}$/.test(row))).toBe(true);
  }, 60_000);
});
