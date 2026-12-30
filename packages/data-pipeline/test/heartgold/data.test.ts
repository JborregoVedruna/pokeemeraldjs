import { afterAll, describe, expect, it } from 'vitest';
import type { EncounterTable, WorldMapData } from '@pokejs/core';
import { mergeBank, samplesOf, songNames, type SoundBank } from '../../src/heartgold/audio';
import { elevationOf } from '../../src/heartgold/behaviors';
import { healScripts, visitScripts, visitedFlag, clockScripts } from '../../src/heartgold/common';
import { dexAreas } from '../../src/heartgold/dex';
import { readEncounters, readLetterWilds, readSwarms } from '../../src/heartgold/encounters';
import { Pickups, eventsOf, graphicsOf, movementOf, movementType, type EventFile } from '../../src/heartgold/events';
import { itemId, moveId, readMachines, speciesId } from '../../src/heartgold/ids';
import { itemsByNumber, nameItems } from '../../src/heartgold/itemVars';
import { Messages, convertTags, fitText, measure, parseMessages } from '../../src/heartgold/messages';
import { stepsOf } from '../../src/heartgold/movements';
import { dexRatings } from '../../src/heartgold/ratings';
import { bankNumber } from '../../src/heartgold/refs';
import { parseBlocks, readBanks, readMapHeaders, splitArgs } from '../../src/heartgold/scriptSource';
import { shopScripts } from '../../src/heartgold/shops';
import { lightsOf } from '../../src/heartgold/maps';
import { readTrades } from '../../src/heartgold/trades';
import type { AnyLabel, MapScripts } from '../../src/heartgold/scripts';
import { cleanUp, narcOf, sourceOf, u32 } from './nitro';
import { lineOf, refsOf } from './translate.kit';

afterAll(cleanUp);

/** Lo que hace una marca, en una línea. */
const line = (labels: Readonly<Record<string, AnyLabel>>, name: string): string => {
  const label = labels[name];
  return label && label.kind !== 'text' ? lineOf({ [name]: label }, name) : '';
};

describe('textos', () => {
  const xml = '<body><row id="msg_0542_00001" index="1"><attribute name="window_context_name">used</attribute><language name="English">Tom &amp; &quot;Jerry&quot; &raro;</language></row><row id="x" index="3"></row></body>';

  it('se leen por su número, con los signos en su sitio', () => {
    expect(parseMessages(xml)).toEqual([undefined, 'Tom & "Jerry" &raro;', undefined, '']);
    const messages = new Messages(sourceOf({ 'files/msgdata/msg/msg_0542_T20.gmm': xml, 'files/msgdata/msg/otro.txt': '' }));
    expect(messages.bank('0542')[1]).toContain('Tom');
    expect(messages.bank('0542')).toBe(messages.bank('0542'));
    expect(messages.bank('9999')).toEqual([]);
  });

  it('las marcas pasan a las del motor', () => {
    expect(convertTags('{STRVAR_1 3, 0, 0} y {STRVAR_1 8, 4, 0}{PAUSE 15}{WAIT 3}{COLOR 1}{ALN_CENTER}')).toBe('{STR_VAR_1} y {STR_VAR_6}{PAUSE 15}{PAUSE 3}');
    expect(measure('ab{STR_VAR_1}{PAUSE 3}', new Map([['a', 5]]))).toBe(71);
  });

  it('los renglones largos se parten a lo ancho del cuadro de GBA', () => {
    const widths = new Map<string, number>();
    expect(fitText('Hola.\\nAdiós.\\rFin.\\r', widths)).toBe('Hola.\\nAdiós.\\pFin.');
    const word = 'x'.repeat(20);
    expect(fitText(`${word} ${word}\\n${word} ${word}`, widths)).toBe(`${word}\\n${word}\\l${word}\\l${word}`);
    expect(fitText('', widths)).toBe('');
  });
});

describe('guiones por leer', () => {
  it('los argumentos se parten por fuera de los paréntesis', () => {
    expect(splitArgs('ITEM_A, MAPLOC(METLOC, 3), 2')).toEqual(['ITEM_A', 'MAPLOC(METLOC, 3)', '2']);
    expect(splitArgs('')).toEqual([]);
  });

  it('un fichero se parte por sus marcas, con sus alias y sin lo que no son órdenes', () => {
    expect(parseBlocks('#define PATO VAR_TEMP_x4000\n\t.include "x"\n\tSuelta\nuno:\n\tSetVar PATO, 3 // tres\n\n\tEnd @ fin\ndos:\n\t???\n')).toEqual([
      { name: 'uno', commands: [{ op: 'SetVar', args: ['VAR_TEMP_x4000', '3'] }, { op: 'End', args: [] }] }, { name: 'dos', commands: [] },
    ]);
  });

  it('los ficheros de guiones y lo que hace cada mapa al entrar', () => {
    const dir = 'files/fielddata/script/scr_seq';
    const source = sourceOf({
      [`${dir}/scr_seq_0842_T20.s`]: 'a:\n\tEnd\n', [`${dir}/scr_seq_0141.s`]: 'b:\n\tEnd\n', [`${dir}/event_T20.h`]: '', [`${dir}/scr_seq_0843_T20_hdr.s`]:
      '\tInitScriptEntry_OnTransition _EV_scr_seq_T20_001 + 1\n\tInitScriptGoToIfEqual VAR_A, 2, _EV_scr_seq_T20_002 + 1\n\tInitScriptGoToIfEqual\t\n',
    });
    expect([...readBanks(source)].map(([n, b]) => [n, b.code, b.blocks[0]?.name])).toEqual([['0141', '0141', 'b'], ['0842', 'T20', 'a']]);
    expect(readMapHeaders(source).get('0843')).toEqual({ onTransition: '_EV_scr_seq_T20_001 + 1', onResume: null, onLoad: null, onFrame: [{ variable: 'VAR_A', value: '2', script: '_EV_scr_seq_T20_002 + 1' }] });
  });

  it('adónde lleva cada número de guion', () => {
    const refs = refsOf();
    expect(refs.resolve('_EV_scr_seq_T20_013 + 1')).toEqual({ kind: 'script', label: 'Script_T20_013' });
    expect(refs.resolve('_EV_scr_seq_T20_pato + 1')).toEqual({ kind: 'script', label: 'Script_T20_pato' });
    expect(refs.resolve('std_trainer(TRAINER_JOEY)')).toEqual({ kind: 'trainer', label: 'Script_Trainer_JOEY', trainer: 'TRAINER_JOEY' });
    expect(refs.resolve('std_trainer_2(TRAINER_JOEY)')).toMatchObject({ label: 'Script_Trainer_JOEY_Second' });
    expect(refs.resolve(2003)).toMatchObject({ kind: 'common', label: 'Script_0002_003', bank: '0002', index: 3 });
    expect([refs.resolve(0), refs.resolve('std_nada')]).toEqual([null, null]);
    expect([bankNumber('NARC_msg_msg_0542_T20_bin'), bankNumber('nada')]).toEqual(['0542', '']);
  });

  it('las velocidades y direcciones de los pasos', () => {
    expect(stepsOf([{ op: 'FaceEast', args: [] }, { op: 'WalkFasterSouth', args: ['0'] }, { op: 'LockDir', args: [] }], () => undefined)).toEqual(['face_right', 'walk_faster_down', 'lock_facing_direction']);
    expect(stepsOf([{ op: 'PlayerGive', args: [] }, { op: 'PlayerReceive', args: [] }], () => undefined)).toEqual(['player_hand_over', 'player_take_back']);
  });
});

describe('nombres del catálogo', () => {
  const source = sourceOf({
    'src/item.c': `const u16 sTMHMMoves[] = {${Array.from({ length: 92 }, (_, i) => (i === 0 ? 'MOVE_FAINT_ATTACK' : 'MOVE_TOXIC')).join(', ')}, MOVE_CUT};`,
    'include/constants/items.h': '#define ITEM_NONE 0\n#define ITEM_MASTER_BALL 1\n#define ITEM_POTION 17\n#define ITEM_MAX 17\n#define OTRO 1\n',
  });

  it('objetos, Pokémon y movimientos', () => {
    const machines = readMachines(source);
    expect([itemId('ITEM_TM01', machines), itemId('ITEM_HM01', machines), itemId('ITEM_PARLYZ_HEAL', machines), itemId('ITEM_POTION', machines)]).toEqual(['tm_feint_attack', 'hm_cut', 'paralyze_heal', 'potion']);
    expect([speciesId('SPECIES_DEOXYS_ATK'), speciesId('SPECIES_PIDGEY'), moveId('MOVE_SELFDESTRUCT')]).toEqual(['deoxys_attack', 'pidgey', 'self_destruct']);
    expect(readMachines(sourceOf({ 'src/item.c': '' })).size).toBe(0);
  });

  it('un número es un objeto si alguna orden lo usa como tal antes de cambiarlo', () => {
    const items = itemsByNumber(source);
    expect([items.get(1), items.get(17), items.size]).toEqual(['ITEM_MASTER_BALL', 'ITEM_POTION', 3]);
    const named = (text: string): string | undefined => nameItems(parseBlocks(text), items)[0]?.commands[0]?.args[1];
    expect(named('_0:\n\tSetVar VAR_SPECIAL_x8004, 1\n\tCallStd std_give_item_verbose\n')).toBe('ITEM_MASTER_BALL');
    expect(named('_0:\n\tSetVar VAR_SPECIAL_x8005, 1\n\tCallStd std_give_item_verbose\n')).toBe('1');
    expect(named('_0:\n\tSetVar VAR_A, 17\n\tGoToIfEq _1\n\tGoToIfEq _1\n\tEnd\n_1:\n\tHasItem VAR_A, 1, VAR_B\n')).toBe('ITEM_POTION');
    expect(named('_0:\n\tSetVar VAR_A, 1\n\tSetVar VAR_A, 2\n\tHasItem VAR_A, 1, VAR_B\n')).toBe('1');
    expect(named('_0:\n\tSetVar VAR_A, 1\n\tEnd\n')).toBe('1');
    // Copiado a otra variable, sigue siendo un objeto; la cantidad, no.
    expect(named('_0:\n\tSetVar VAR_A, 17\n\tGoTo _1\n_1:\n\tCopyVar VAR_B, VAR_A\n\tHasSpaceForItem VAR_B, VAR_C, VAR_D\n')).toBe('ITEM_POTION');
    expect(named('_0:\n\tSetVar VAR_A, 1\n\tGoTo _1\n_1:\n\tCopyVar VAR_C, VAR_A\n\tHasSpaceForItem VAR_B, VAR_C, VAR_D\n')).toBe('1');
    expect(named('_0:\n\tSetVar VAR_A, 17\n\tBufferItemName 0, VAR_A\n')).toBe('ITEM_POTION');
    expect(named('_0:\n\tSetVar VAR_A, 1\n')).toBe('1');
  });
});

describe('lo que hay en los mapas', () => {
  const source = sourceOf({
    'files/fielddata/script/scr_seq/scr_seq_0141.s': 'scr_seq_0141_000:\n\tSetVar VAR_SPECIAL_x8008, 17\n\tSetVar VAR_SPECIAL_x8009, 2\n\tEnd\n',
    'src/data/fieldmap/hidden_items.h': '{ ITEM_POTION, 3, 0, 0, 5 },', 'include/constants/items.h': '#define ITEM_POTION 17\n',
  });
  const pickups = new Pickups(source, new Map());
  const person = { id: 'obj_a', spriteId: 'SPRITE_GSMAMA', movement: 15, type: 0, eventFlag: 'FLAG_NOTHING', scriptId: '_EV_scr_seq_T20_000 + 1', facingDirection: 0, param0: 0, xRange: 0, yRange: 0, x: 12, z: 25 };
  const read = (file: EventFile, warnings: string[] = []) => eventsOf(file, { x: 10, z: 20, width: 9, height: 9 }, refsOf(), pickups, (m) => warnings.push(m), new Map([['TRES', 3]]));

  it('la gente, con su dibujo, su mirada, su zona y su bandera', () => {
    const [mama, stop, ball] = read({ objects: [{ ...person, movement: 3, xRange: 2, eventFlag: 'FLAG_HIDE' }, { ...person, spriteId: 'SPRITE_STOP', scriptId: 0 }, { ...person, spriteId: 'SPRITE_MONSTARBALL' }] });
    expect(mama).toEqual({ kind: 'npc', localId: 1, localIdName: 'obj_a', at: { x: 2, y: 5 }, graphicsId: 'gsmama', scriptId: 'Script_T20_000', facing: 'up', movement: { kind: 'wander', axes: 'both' }, range: { x: 2, y: 0 }, hideFlag: 'FLAG_HIDE' });
    expect(stop).toMatchObject({ invisible: true, scriptId: null, facing: 'down' });
    expect(ball).toMatchObject({ kind: 'item_ball' });
  });

  it('en la casa de la guardería, los dos que se dejan, con su cercado; en la sala de la amistad, las estatuas', () => {
    const daycare = read({ objects: [{ ...person, id: 'obj_R34R0101_gsoldwoman1' }] }).slice(1);
    expect(daycare).toMatchObject([
      { localId: 250, at: { x: 8, y: 5 }, graphicsId: 'var_d', hideFlag: 'FLAG_HIDE_DAYCARE_MON_1', pen: { left: 8, top: 5, right: 12, bottom: 10 } },
      { localId: 251, at: { x: 10, y: 9 }, graphicsId: 'var_e', hideFlag: 'FLAG_HIDE_DAYCARE_MON_2' },
    ]);
    expect(read({ objects: [{ ...person, spriteId: 'SPRITE_STATUEHERO' }] }).map((e) => 'stone' in e)).toEqual([false, true, true, true]);
  });

  it('solo el gimnasio de Iris está a oscuras, y alumbran las médium con su vela', () => {
    expect([lightsOf('T27GYM0101'), lightsOf('T20')]).toEqual([{ lights: { itako: 40 } }, {}]);
  });

  it('los entrenadores ven a su distancia, salvo los que solo hablan', () => {
    const joey = { ...person, scriptId: 'std_trainer(TRAINER_JOEY)', param0: 4 };
    expect(read({ objects: [{ ...joey, type: 1 }, joey] }).map((e) => ('sightRange' in e ? e.sightRange : null))).toEqual([4, 0]);
  });

  it('los objetos del suelo y los del campo son los del motor', () => {
    const warnings: string[] = [];
    const events = read({ objects: [{ ...person, scriptId: 'std_item' }, { ...person, scriptId: 7005 }, { ...person, scriptId: 'std_field_cut' }] }, warnings);
    expect(events).toMatchObject([{ kind: 'item_ball', item: { id: 'potion', quantity: 2 } }, { kind: 'npc', graphicsId: 'cuttable_tree_frlg', scriptId: 'EventScript_CutTree' }]);
    expect(warnings).toEqual(['obj_a: no se sabe qué objeto es (7005)']);
  });

  it('carteles, objetos escondidos y zonas que se pisan', () => {
    const warnings: string[] = [];
    const sign = { scriptId: '_EV_scr_seq_T20_001 + 1', type: 1, x: 10, z: 20, dir: 9 };
    expect(read({
      bgs: [sign, { ...sign, dir: 1 }, { ...sign, scriptId: 0 }, { ...sign, type: 2, scriptId: 8005 }, { ...sign, type: 2, scriptId: 8006 }],
      coords: [{ scriptId: '_EV_scr_seq_T20_002 + 1', x: 11, z: 21, w: 2, h: 0, val: 'TRES', var: 'VAR_A' }, { scriptId: 0, x: 0, z: 0, w: 1, h: 1, val: 1, var: 'VAR_A' }],
    }, warnings)).toEqual([
      { kind: 'sign', at: { x: 0, y: 0 }, scriptId: 'Script_T20_001', facing: 'any' }, { kind: 'sign', at: { x: 0, y: 0 }, scriptId: 'Script_T20_001', facing: 'down' },
      { kind: 'hidden_item', at: { x: 0, y: 0 }, scriptId: 'EventScript_HiddenItemScript', item: 'ITEM_POTION', quantity: 3, flag: 'FLAG_8005' },
      { kind: 'coord_trigger', at: { x: 1, y: 1 }, scriptId: 'Script_T20_002', condition: { variable: 'VAR_A', value: 3 } }, { kind: 'coord_trigger', at: { x: 2, y: 1 }, scriptId: 'Script_T20_002', condition: { variable: 'VAR_A', value: 3 } },
    ]);
    expect(warnings).toEqual(['Objeto escondido sin datos: 8006']);
  });

  it('cómo se mueve cada uno, y los dibujos', () => {
    const move = (movement: number) => movementOf({ movement, facingDirection: 2, xRange: 0, yRange: 0 });
    expect(move(0)).toEqual({ facing: 'left' });
    expect(move(7)).toEqual({ facing: 'left', movement: { kind: 'look', directions: ['up', 'right'] } });
    expect([4, 5, 18, 19, 20, 30].map((n) => move(n).movement)).toEqual([{ kind: 'wander', axes: 'vertical' }, { kind: 'wander', axes: 'horizontal' }, { kind: 'rotate', clockwise: false }, { kind: 'rotate', clockwise: true }, { kind: 'patrol', route: ['left', 'right'] }, { kind: 'wander', axes: 'both' }]);
    expect(move(17)).toEqual({ facing: 'right' });
    expect([14, 3, 99].map(movementType)).toEqual(['MOVEMENT_TYPE_FACE_UP', 'MOVEMENT_TYPE_WANDER_AROUND', 'MOVEMENT_TYPE_NONE']);
    expect(['SPRITE_VAR_16', 'SPRITE_GSRIVEL', 'SPRITE_FOLLOWER_MON_STATIC_MARILL'].map(graphicsOf)).toEqual(['var_f', 'gsrivel', 'mon_marill']);
  });

  it('a qué altura está cada casilla', () => {
    expect([elevationOf(0, true), elevationOf(115, false), elevationOf(16, false), elevationOf(2, false)]).toEqual([0, 15, 1, 3]);
  });
});

describe('Pokémon salvajes', () => {
  const none = { rate: 0, mons: [] };
  const mon = (species: unknown, level: unknown = 3) => ({ species, level });

  it('los de HeartGold, por horas solo si cambian, y a medias en su hueco los que solo salen en SoulSilver', () => {
    const entry = (map: string, land: unknown) => ({ map, land, surf: { rate: 10, mons: [mon({ HEARTGOLD: 'SPECIES_WOOPER', SOULSILVER: 'SPECIES_X' }, { HEARTGOLD: { min: 5, max: 9 }, SOULSILVER: 1 }), mon('SPECIES_NONE')] }, rock_smash: none, fishing: { old_rod: none, good_rod: none, super_rod: { rate: 50, mons: [mon('SPECIES_A')] } } });
    const file = JSON.stringify({ encounters: [entry('R29', { rate: 25, mons: [mon({ morn: 'SPECIES_PIDGEY', day: 'SPECIES_PIDGEY', nite: 'SPECIES_HOOTHOOT' })] }), entry('R30', { rate: 25, mons: [mon('SPECIES_RATTATA')] })] });
    const tables = readEncounters(sourceOf({ 'files/fielddata/encountdata/gs_enc_data.json': file }));
    expect(tables.get('R29')!.map((t) => [t.method, (t as { time?: string }).time, t.slots[0]!.speciesId])).toEqual([['land', 'morning', 'pidgey'], ['land', 'day', 'pidgey'], ['land', 'evening', 'pidgey'], ['land', 'night', 'hoothoot'], ['water', undefined, 'wooper'], ['fishing_super', undefined, 'a']]);
    expect(tables.get('R30')![0]).toEqual({ method: 'land', rate: 25, slots: [{ speciesId: 'rattata', minLevel: 3, maxLevel: 3, weight: 20 }] });
    expect(tables.get('R30')![1]!.slots).toEqual([{ speciesId: 'wooper', minLevel: 5, maxLevel: 9, weight: 60 }, { speciesId: 'x', minLevel: 1, maxLevel: 1, weight: 60 }]);
  });

  it('las apariciones masivas cambian sus huecos, y de noche se pesca otro', () => {
    const rod = (count: number) => ({ rate: 50, mons: Array.from({ length: count }, (_, i) => mon(`SPECIES_F${i}`)) });
    const entry = {
      map: 'R44', land: { rate: 25, mons: [mon('SPECIES_A'), mon('SPECIES_B'), mon('SPECIES_C')] }, surf: { rate: 10, mons: [mon('SPECIES_W'), mon('SPECIES_V')] }, rock_smash: none,
      fishing: { old_rod: rod(5), good_rod: rod(5), super_rod: rod(5) }, landSwarm: { HEARTGOLD: 'SPECIES_GULPIN', SOULSILVER: 'SPECIES_X' }, surfSwarm: 'SPECIES_REMORAID', fishSwarm: 'SPECIES_REMORAID', nightFish: 'SPECIES_STARYU',
    };
    const source = sourceOf({
      'files/fielddata/encountdata/gs_enc_data.json': JSON.stringify({ encounters: [entry] }),
      'src/swarm.c': 'static const SwarmMap sSwarmMapLUT[4] = {\n    { MAP_R44, 2 },\n    { MAP_R44, 0 },\n    { MAP_LOST, 1 },\n    { MAP_EMPTY, 1 },\n};\n',
    });
    const tables = readEncounters(source).get('R44')!;
    const swarm = (method: string) => tables.find((t) => t.method === method)?.broadcasts?.['swarm'];
    expect([swarm('land'), swarm('water'), swarm('fishing_old'), swarm('fishing_good')]).toEqual([{ 0: 'gulpin', 1: 'gulpin' }, { 0: 'remoraid' }, { 2: 'remoraid' }, { 0: 'remoraid', 2: 'remoraid', 3: 'remoraid' }]);
    // De noche, uno de los huecos de las cañas buena y súper.
    const at = (method: string, time: string) => tables.find((t) => t.method === method && t.time === time)!.slots.map((slot) => slot.speciesId);
    expect([at('fishing_good', 'day'), at('fishing_good', 'night')]).toEqual([['f0', 'f1', 'f2', 'f3', 'f4'], ['f0', 'f1', 'f2', 'staryu', 'f4']]);
    expect(at('fishing_super', 'night')).toEqual(['f0', 'staryu', 'f2', 'f3', 'f4']);
    expect(tables.filter((t) => t.method === 'fishing_old').map((t) => t.time)).toEqual([undefined]);
    const place = (constant: string) => ({ mapId: constant === 'MAP_LOST' ? null : 'Route44', section: 'S44', bank: constant === 'MAP_R44' ? 'R44' : '' });
    expect(readSwarms(source, place)?.places).toEqual([{ mapId: 'Route44', method: 'fishing', section: 'S44', species: 'remoraid' }, { mapId: 'Route44', method: 'land', section: 'S44', species: 'gulpin' }]);
    expect(readSwarms(sourceOf({}), place)).toBeUndefined();
  });

  it('cada puzle de las ruinas suelta sus letras', () => {
    const table = (name: string, ...letters: string[]) => `static const u8 sUnlockedUnown_${name}[] = {\n${letters.map((l) => `    UNOWN_${l},\n`).join('')}};\n`;
    const source = sourceOf({ 'src/field/encounter_check.c': table('Kabuto', 'A', 'B') + table('HoOh', 'W', 'Z') + table('Sinjoh', 'EXCLAMATION_MARK', 'QUESTION_MARK') });
    const read = readLetterWilds(source, () => 'Hall');
    expect(read.groups.map((g) => [g.flag, g.letters])).toEqual([['FLAG_SYS_ALPH_PUZZLE_KABUTO', [0, 1]], ['FLAG_SYS_ALPH_PUZZLE_AERODACTYL', []], ['FLAG_SYS_ALPH_PUZZLE_OMANYTE', []], ['FLAG_SYS_ALPH_PUZZLE_HO_OH', [22, 25]]]);
    expect(read.maps).toEqual({ Hall: [26, 27] });
    expect(readLetterWilds(sourceOf({}), () => null).maps).toEqual({});
  });

  it('la Pokédex sabe dónde sale cada uno, y a qué hora', () => {
    const encounters = [{ slots: [{ speciesId: 'pidgey' }, { speciesId: 'pidgey' }] }] as unknown as EncounterTable[];
    const map = (id: string, mapType: string, section: string, list = encounters) => ({ id, mapType, regionMapSection: section, encounters: list }) as unknown as WorldMapData;
    expect(dexAreas([map('Route29', 'route', 'A'), map('Cueva', 'underground', 'B'), map('Casa', 'indoor', 'C', []), map('X', 'route', '')])).toEqual([
      { map: 'MAP_Route29', section: 'A', kind: 'routes', species: ['pidgey'] }, { map: 'MAP_Cueva', section: 'B', kind: 'spots', species: ['pidgey'] },
    ]);
    // De noche sale otro; lo que no tiene hora sale siempre.
    const timed = [{ time: 'day', slots: [{ speciesId: 'pidgey' }] }, { time: 'night', slots: [{ speciesId: 'hoothoot' }] }, { slots: [{ speciesId: 'wooper' }] }] as unknown as EncounterTable[];
    expect(dexAreas([map('Route30', 'route', 'D', timed)]).map((a) => [a.time, ...a.species])).toEqual([['day', 'pidgey'], ['night', 'hoothoot'], ['always', 'wooper']]);
  });

  it('las frases del profesor sobre la Pokédex', () => {
    const body = (name: string, n: number) => `u16 ${name}(u16 count, u8 gender) {\n    if (count <= 9) {\n        return msg_0045_0000${n};\n    }\n    if (gender == PLAYER_FEMALE) { return msg_0045_00020; }\n    return msg_0045_00021;\n}\n`;
    expect(dexRatings(sourceOf({ 'src/field_misc_util.c': body('GetOakJohtoDexRating', 1) + body('GetOakNationalDexRating', 2) }))).toEqual([{ upTo: [[9, 1]], complete: { male: 21, female: 20 } }, { upTo: [[9, 2]], complete: { male: 21, female: 20 } }]);
    expect(dexRatings(sourceOf({ 'src/field_misc_util.c': '' }))[0]).toEqual({ upTo: [], complete: { male: 0, female: 0 } });
  });
});

describe('guiones propios', () => {
  it('la enfermera y mamá son las de la base, con los nombres de aquí', () => {
    const base: Record<string, AnyLabel> = {
      EventScript_AfterWhiteOutHeal_Frlg: { kind: 'script', commands: [{ op: 'goto_if_unset', args: ['FLAG_DEFEATED_BROCK', 'X', 3] }] as never }, EventScript_AfterWhiteOutMomHeal: { kind: 'script', commands: [{ op: 'applymovement', args: ['LOCALID_PLAYERS_HOUSE_1F_MOM'] }] as never },
    };
    const labels = healScripts(base, 'Script_Nurse', 'obj_mama');
    expect(line(labels, 'Script_Nurse')).toBe('lock; faceplayer; call EventScript_PkmnCenterNurse_Frlg; release; return');
    expect(line(labels, 'EventScript_AfterWhiteOutHeal_Frlg')).toBe('goto_if_unset FLAG_BADGE01_GET X 3');
    expect(line(labels, 'EventScript_AfterWhiteOutMomHeal')).toBe('applymovement obj_mama');
    expect(Object.keys(healScripts({}, 'N', 'm'))).toEqual(['N']);
  });

  it('el momento del día sale de la hora del dispositivo', () => {
    const labels = clockScripts();
    expect(line(labels, 'Script_TimeOfDay')).toBe('specialvar VAR_RESULT GetCurrentHour; goto_if_ge VAR_RESULT 20 Script_TimeOfDay_3; goto_if_ge VAR_RESULT 17 Script_TimeOfDay_2; goto_if_ge VAR_RESULT 10 Script_TimeOfDay_1; goto_if_ge VAR_RESULT 4 Script_TimeOfDay_0; setvar VAR_RESULT 4; return');
    expect(line(labels, 'Script_TimeOfDay_3')).toBe('setvar VAR_RESULT 3; return');
  });

  it('al entrar en un sitio se apunta, antes de lo que ya hiciera', () => {
    const old: MapScripts = { onTransition: 'Script_T20_000', onLoad: null, onResume: null, onFrame: [], onWarpInto: [] };
    const heal = (id: string, extra: object) => ({ id: `HEAL_LOCATION_${id}`, mapId: `Centro${id}`, x: 0, y: 0, ...extra }) as never;
    const { labels, mapScripts } = visitScripts([heal('A', { healer: 'obj', fly: { mapId: 'CiudadA' } }), heal('B', {})], { CiudadA: old });
    expect(mapScripts['CentroA']).toMatchObject({ onTransition: 'Script_Respawn_A' });
    expect(line(labels, 'Script_Respawn_A')).toBe('setrespawn HEAL_LOCATION_A; end');
    expect(line(labels, 'Script_Visit_A')).toBe('setflag FLAG_VISITED_A; goto Script_T20_000');
    expect(mapScripts['CentroB']).toBeUndefined();
    // Un piso con ascensor: se apunta delante de su puerta.
    const lift = { name: 'Ascensor', warps: [{ at: { x: 3, y: 6 }, destinationMap: 'MAP_DYNAMIC', destinationWarpId: 0 }] } as never;
    const floor = { name: 'Piso', warps: [{ at: { x: 1, y: 9 }, destinationMap: 'Calle', destinationWarpId: 0 }, { at: { x: 5, y: 2 }, destinationMap: 'Ascensor', destinationWarpId: 0 }] } as never;
    const lifts = visitScripts([], {}, [lift, floor]);
    expect(Object.keys(lifts.mapScripts)).toEqual(['Piso']);
    expect(line(lifts.labels, 'Script_Lift_Piso')).toBe('setdynamicwarp Piso 5 3; end');
    expect(visitedFlag('HEAL_LOCATION_A')).toBe('FLAG_VISITED_A');
  });

  it('las tiendas venden más con cada medalla, y las especiales van por su número', () => {
    const labels = shopScripts(sourceOf({ 'src/scrcmd_mart.c': '    { ITEM_POTION, 1 },\n    { ITEM_ULTRA_BALL, 4 },\n    { ITEM_RARO, 9 },\nconst u16 _uno[] = { ITEM_POTION, ITEM_FANTASMA, 0xFFFF };\nconst u16 *_0210FA3C[] = { _uno, _dos };\n' }), new Map(), (id) => id !== 'fantasma', { mart: 'Mart', special: 'Special' });
    expect(line(labels, 'Shop_Mart1')).toBe('hword ITEM_POTION; hword ITEM_NONE');
    expect(line(labels, 'Shop_Mart4')).toBe('hword ITEM_POTION; hword ITEM_ULTRA_BALL; hword ITEM_NONE');
    expect(line(labels, 'Mart')).toMatch(/^setvar VAR_0x8009 0; call_if_set FLAG_BADGE01_GET .*goto_if_ge VAR_0x8009 8 Script_Shop_Mart6; .*goto_if_ge VAR_0x8009 0 Script_Shop_Mart1; return$/);
    expect(line(labels, 'Special')).toBe('goto_if_eq VAR_0x8004 0 Script_Shop_Special0; goto_if_eq VAR_0x8004 1 Script_Shop_Special1; return');
    expect(line(labels, 'Shop_Special0')).toBe('hword ITEM_POTION; hword ITEM_NONE');
  });

  it('los intercambios', () => {
    const trade = u32(95, 1, 2, 3, 4, 5, 6, 0, 0x1ffff, 10, 11, 12, 13, 14, 3, 7, 0, 20, 0, 69, 0);
    const source = sourceOf({ 'files/a/1/1/2': narcOf(trade, Buffer.concat([u32(1), Buffer.alloc(80)]), Buffer.alloc(4)) });
    const [onix, other] = readTrades(source, ['Rocky', 'Otro', 'Kirk'], new Map([[95, 'onix'], [69, 'bellsprout']]), new Map([[7, 'oran_berry']]));
    expect(onix).toEqual({ nickname: 'ROCKY', species: 'onix', ivs: { hp: 1, attack: 2, defense: 3, speed: 4, spAttack: 5, spDefense: 6 }, abilityNum: 1, otId: 0xffff, otName: 'KIRK', personality: 3, heldItem: 'oran_berry', conditions: [10, 11, 12, 13, 14], sheen: 20, requestedSpecies: 'bellsprout' });
    expect(other).toMatchObject({ species: '', otName: '', heldItem: null });
    // Las cartas de DS no están en el catálogo: va una de GBA.
    expect(readTrades(source, [], new Map(), new Map([[7, 'grass_mail']]))[0]).toMatchObject({ heldItem: 'wood_mail', letter: 'mail.letter' });
    expect(onix).not.toHaveProperty('letter');
  });
});

describe('qué suena', () => {
  const bank: SoundBank = {
    voicegroups: { a: { voices: [{ sample: 's1' }, { group: 'b' }, { group: 'b' }] }, b: { voices: [{ sample: 's2' }, { group: 'nada' }] }, c: { voices: [{ sample: 's3' }] } } as never,
    samples: { s1: { rate: 1 } }, songs: ['mus_b'], otro: 1,
  };

  it('las canciones se reconocen por su nombre', () => {
    expect(songNames('{"a":"SEQ_GS_X","b":"seq_gs_x","c":"mus_heal","d":"SE_PIN","e":"otra"}')).toEqual({ own: ['SEQ_GS_X'], shared: ['mus_heal', 'se_pin'] });
  });

  it('las muestras de un grupo y de los grupos a los que lleva', () => {
    expect([...samplesOf(bank, ['a'])].sort()).toEqual(['s1', 's2']);
  });

  it('el banco final junta los dos', () => {
    expect(mergeBank(bank, { songs: [{ id: 'mus_a' }], voicegroups: { hg: {} }, samples: { n: {} }, waves: [] } as never, ['mus_b'])).toMatchObject({ songs: ['mus_a', 'mus_b'], otro: 1, voicegroups: { hg: {} }, samples: { s1: { rate: 1 }, n: {} } });
  });
});
