import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { HealLocation, WorldMapData } from '@pokejs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { extractHeartGold, type HeartGoldDirs } from '../../src/heartgold/extract';
import type { ScriptFile } from '../../src/heartgold/scripts';
import { decodeOwnRgba } from '../../src/lib/png';
import { miniGame } from './miniGame';
import { cleanUp, folderOf } from './nitro';
import { lineOf } from './translate.kit';

const packages = resolve(import.meta.dirname, '../../..');
const log: string[] = [];
let dirs: HeartGoldDirs;
const out = (path: string): string => join(dirs.out, path);
const data = <T>(name: string): T => JSON.parse(readFileSync(out(`data/${name}.json`), 'utf8')) as T;
/** El color de un punto de un PNG de la salida. */
const pixel = (path: string, x: number, y: number): number[] => {
  const { width, rgba } = decodeOwnRgba(readFileSync(out(path)));
  return [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
};

beforeAll(() => {
  const root = folderOf({ 'game/assets/pokejs/propio.txt': 'mío', 'out/viejo.txt': 'x' });
  dirs = { source: folderOf(miniGame()), out: join(root, 'out'), game: join(root, 'game'), engine: join(packages, 'pokeengine/public'), base: join(packages, 'pokefirered/public'), intro: join(packages, 'pokeemerald/public') };
  expect(extractHeartGold([], (m) => log.push(m), dirs)).toBe(0);
}, 120_000);
afterAll(cleanUp);

describe('un HeartGold en miniatura, de principio a fin', () => {
  it('avisa de lo que no encuentra y lo reparte sin tocar lo propio', () => {
    expect(log.join('\n')).toContain('NewBark: Objeto escondido sin datos: std_perdido');
    expect(log.join('\n')).toContain('Sin dibujo para nobody');
    expect(log.join('\n')).toContain('[maps] 4 mapas');
    expect(log.join('\n')).toMatch(/1 órdenes sin traducir: OrdenPerdida \(1\)/);
    expect(log.at(-1)).toMatch(/^Repartido en /);
    expect(existsSync(out('viejo.txt'))).toBe(false);
    expect(readFileSync(join(dirs.game, 'assets/pokejs/propio.txt'), 'utf8')).toBe('mío');
    expect(existsSync(join(dirs.game, 'data/maps/NewBark.json'))).toBe(true);
  });

  it('el pueblo y la ruta se unen, con su música, su tiempo y sus Pokémon', () => {
    const [town, route] = [data<WorldMapData>('maps/NewBark'), data<WorldMapData>('maps/Route29')];
    expect(town).toMatchObject({ width: 32, height: 32, mapType: 'town', weather: 'rain', music: 'seq_gs_town', regionName: 'NEW BARK CITY', showMapName: true, allowCycling: true, connections: [{ direction: 'left', mapId: 'Route29', offset: 0 }], encounters: [] });
    expect(route).toMatchObject({ mapType: 'route', connections: [{ direction: 'right', mapId: 'NewBark', offset: 0 }] });
    expect(route.encounters[0]!.slots[0]).toMatchObject({ speciesId: 'pidgey' });
    expect(town.warps).toEqual([{ at: { x: 10, y: 7 }, destinationMap: 'NewBarkPlayerHouse1F', destinationWarpId: 0 }]);
    // En la puerta se entra aunque esté cerrada.
    expect([town.tiles[7 * 32 + 10], town.tiles[0], town.tiles[8 * 32], town.tiles[31 * 32 + 30]]).toEqual([
      { collision: 0, elevation: 3, behavior: 'door' }, { collision: 1, elevation: 0, behavior: 'normal' }, { collision: 0, elevation: 3, behavior: 'tall_grass' }, { collision: 0, elevation: 1, behavior: 'pond_water' },
    ]);
    expect(town.border).toHaveLength(4);
    expect(town.border![0]).toBeGreaterThan(0);
  });

  it('una habitación se queda en lo que se ve, y por fuera es negra', () => {
    const [house, cave] = [data<WorldMapData>('maps/NewBarkPlayerHouse1F'), data<WorldMapData>('maps/NewBarkPlayerHouse2F')];
    expect([house.width, house.height]).toEqual([20, 17]);
    expect(house).toMatchObject({ mapType: 'indoor', music: null, showMapName: false, border: [0, 0, 0, 0], battleScene: 'lance', connections: [] });
    expect(house.warps).toEqual([{ at: { x: 9, y: 11 }, destinationMap: 'NewBark', destinationWarpId: 0 }, { at: { x: 8, y: 5 }, destinationMap: 'MAP_DYNAMIC', destinationWarpId: 0 }]);
    expect(house.tiles[11 * 20 + 9]!.behavior).toBe('warp_pad');
    expect(cave).toMatchObject({ width: 32, height: 32, mapType: 'underground', requiresFlash: true });
  });

  it('se dibuja el terreno con sus colores y el edificio encima', () => {
    const tiled = JSON.parse(readFileSync(out('assets/maps/NewBark.tmj'), 'utf8')) as { layers: { data?: number[] }[]; tilesets: { image: string; columns: number }[] };
    expect(tiled.tilesets[0]).toMatchObject({ image: '../tilesets/NewBark.png', columns: 32 });
    const colorOf = (x: number, y: number): number[] => {
      const piece = tiled.layers[0]!.data![y * 32 + x]! - 1;
      return pixel('assets/tilesets/NewBark.png', (piece % 32) * 16 + 8, Math.floor(piece / 32) * 16 + 8);
    };
    expect(colorOf(2, 25)).toEqual([0, 255, 0, 255]);
    expect(colorOf(10, 7)).toEqual([255, 255, 0, 255]);
  });

  it('lo que se mueve va en un fichero junto a la hoja', () => {
    const { tilesets: [sheet], layers } = JSON.parse(readFileSync(out('assets/maps/NewBark.tmj'), 'utf8')) as { layers: { data?: number[] }[]; tilesets: { properties?: { name: string; value: string }[] }[] };
    expect(sheet!.properties).toEqual([{ name: 'animations', type: 'string', value: '../tilesets/NewBark.json' }]);
    const { animations } = JSON.parse(readFileSync(out('assets/tilesets/NewBark.json'), 'utf8')) as { animations: { slot: number; clock: number; frames: number[] }[] };
    const grass = animations.find((a) => a.slot === layers[0]!.data![25 * 32 + 2]! - 1)!;
    expect([grass.clock, grass.frames[1], grass.frames[3]]).toEqual([0, 30, 30]);
    const [first, second] = [grass.frames[0]!, grass.frames[2]!].map((piece) => pixel('assets/tilesets/NewBark.png', (piece % 32) * 16 + 8, Math.floor(piece / 32) * 16 + 8));
    expect(first).toEqual([0, 255, 0, 255]);
    expect(second).not.toEqual(first);
  });

  it('los guiones llaman a los suyos, a los de la base y a los propios', () => {
    const file = data<ScriptFile>('scripts');
    const labels = file.labels as Parameters<typeof lineOf>[0];
    expect(lineOf(labels, 'Script_T20_000')).toBe('getobjectxy obj_T20_silver VAR_TEMP_0 VAR_TEMP_1; addvar VAR_TEMP_0 32; addvar VAR_TEMP_1 0; message Text_0542_001; waitmessage; giveitem ITEM_POTION 1; '
      + 'setvar VAR_OBJ_GFX_ID_0 SPRITE_HERO; setvar VAR_A SPECIES_PIDGEY; setvar VAR_A MOVE_CUT; multichoice 0 0 MULTI_T20_0 1; end');
    expect(file.labels['Text_0542_001']).toEqual({ kind: 'text', text: 'Hello, {STR_VAR_1}!' });
    expect(file.multichoices['MULTI_T20_0']).toEqual(['YES']);
    expect(lineOf(labels, 'Script_0141_000')).toBe('finditem ITEM_POTION 1; end');
    expect(file.mapScripts['NewBark']).toEqual({ onTransition: 'Script_Lift_NewBark', onLoad: null, onResume: null, onFrame: [{ variable: 'VAR_SCENE', value: 2, script: 'Script_T20_001' }], onWarpInto: [] });
    expect(file.mapScripts['NewBarkPlayerHouse1F']).toMatchObject({ onLoad: 'Script_T20R0201_000', onTransition: 'Script_Respawn_NEW_BARK' });
    expect(file.constants['SPRITE_HERO']).toBeGreaterThan(100);
    expect(lineOf(labels, 'Script_Trainer_JOEY')).toBe('trainerbattle_single TRAINER_JOEY Text_Intro_JOEY Text_Defeat_JOEY; msgbox Text_After_JOEY MSGBOX_AUTOCLOSE; end');
    // A las médium del gimnasio de Iris se les apaga la vela al vencerlas.
    expect(lineOf(labels, 'Script_Trainer_MEDIUM_GRACE')).toContain('Text_Defeat_MEDIUM_GRACE Script_Trainer_MEDIUM_GRACE_Candle;');
    expect(lineOf(labels, 'Script_Trainer_MEDIUM_GRACE_Candle')).toBe('delay 30; playse SEQ_SE_GS_ROUSOKU_KIERU; applymovement VAR_LAST_TALKED Script_Trainer_MEDIUM_GRACE_Candle_Out; waitmovement 0; releaseall; end');
    // Las parejas combaten a la vez, y cada uno dice lo suyo.
    expect(lineOf(labels, 'Script_Trainer_TWINS')).toBe('trainerbattle_double TRAINER_TWINS Text_Intro_TWINS Text_Defeat_TWINS Text_Alone_TWINS; msgbox Text_After_TWINS MSGBOX_AUTOCLOSE; end');
    expect(lineOf(labels, 'Script_Trainer_TWINS_Second')).toBe('trainerbattle_double TRAINER_TWINS Text_Intro_TWINS_Second Text_Defeat_TWINS_Second Text_Alone_TWINS_Second; msgbox Text_After_TWINS_Second MSGBOX_AUTOCLOSE; end');
    expect(['Defeat', 'Alone'].map((k) => file.labels[`Text_${k}_TWINS_Second`])).toEqual([{ kind: 'text', text: 'LOSE 2' }, { kind: 'text', text: '1POKE 2' }]);
    expect(labels['EventScript_PkmnCenterNurse_Frlg']).toBeDefined();
    expect(labels['Script_Shop_Mart1']).toBeDefined();
    expect(data('new_game')).toEqual({ flags: ['FLAG_HIDE_SILVER'] });
  });

  it('los entrenadores, con su equipo, su premio y su música', () => {
    const [joey, lance] = data<Record<string, unknown>[]>('trainers');
    expect(joey).toMatchObject({
      id: 'TRAINER_JOEY', name: 'JOEY', trainerClass: 'YOUNGSTER', gender: 'male', baseReward: 4, doubleBattle: false, aiFlags: ['check_bad_move', 'try_to_faint'], items: ['potion'], sprite: 'trainers/hg_youngster.png', encounterMusic: 'seq_gs_eye_kid', battleMusic: 'seq_gs_vs_kid',
      party: [{ speciesId: 'rattata', level: 4, heldItemId: 'potion', moves: ['tackle'], ivs: { hp: 31 } }, { speciesId: 'pidgey', level: 2, ivs: { hp: 0 } }],
    });
    expect(lance).toMatchObject({ doubleBattle: true, encounterMusic: 'seq_gs_eye_j_shounen', battleMusic: 'seq_gs_vs_trainer' });
    expect(data('battle_partners')).toMatchObject([{ id: 'PARTNER_PKMN_TRAINER_LANCE_LANCE', backSprite: 'trainers/back/lance.png' }]);
    // Lo que dice al salir su último Pokémon y cuando le queda la mitad (o menos de un cuarto, si baja de golpe).
    expect(Object.values(data<Record<string, unknown>>('trainer_slides-en'))).toEqual([{ self_last_switchin: 'My last!', self_last_half_hp: 'Hold on!', self_last_low_hp: 'Hold on!' }]);
    // De frente queda centrado y siete puntos más arriba; de espaldas, dos cuadros de 64.
    expect([pixel('assets/trainers/hg_youngster.png', 40, 3), pixel('assets/trainers/hg_youngster.png', 40, 2)[3]]).toEqual([[255, 16, 0, 255], 0]);
    expect(decodeOwnRgba(readFileSync(out('assets/battle/trainer_back_ethan.png')))).toMatchObject({ width: 128, height: 64 });
  });

  it('los objetos son los del motor más los suyos, con sus MT', () => {
    const items = new Map(data<Record<string, unknown>[]>('items').map((i) => [i['id'], i]));
    expect(items.get('tm_roost')).toMatchObject({ name: 'TM01', price: 2500, number: 1, effect: { kind: 'teach_move', moveId: 'roost' }, icon: 'items/tm_roost.png' });
    expect(items.get('hm_cut')).toMatchObject({ name: 'HM01', price: 0, important: true });
    expect(items.get('red_scale')).toMatchObject({ name: 'RedScale', pocket: 'key_items' });
    expect(items.get('data_card_01')).toMatchObject({ name: 'Card' });
    expect(items.has('sin_icono')).toBe(false);
    expect(pixel('assets/items/red_scale.png', 0, 0)).toEqual([255, 0, 0, 255]);
  });

  it('los personajes en la hoja del motor, con los pies en el suelo', () => {
    const index = data<{ sprites: Record<string, { sheet: string; frameWidth: number; tracks?: string }>; gfx: string[]; player: Record<string, Record<string, string>> }>('../assets/characters/index');
    expect(index.player['male']).toMatchObject({ normal: 'hero', running: 'hero_running', fishing: 'fishinghero' });
    expect(index.sprites['cyclehero']!.tracks).toBe('bike');
    expect(index.sprites['mon_marill']!.sheet).toBe('pokemon/marill/overworld.png');
    expect(index.sprites['stand_3']!.sheet).toBe('characters/stand_3.png');
    expect(index.gfx.at(-1)).toBe('mon_marill');
    expect([pixel('assets/characters/hero.png', 16, 31), pixel('assets/characters/hero.png', 16, 11)[3]]).toEqual([[0, 0, 255, 255], 0]);
    expect(pixel('assets/ui/region_map_male.png', 0, 0)).toEqual([0, 0, 255, 255]);
  });

  it('el mapa de la región: dónde está cada zona, dónde se despierta y adónde se vuela', () => {
    expect(data<HealLocation[]>('heal_locations')).toEqual([
      { id: 'HEAL_LOCATION_NEW_BARK', mapId: 'NewBarkPlayerHouse1F', x: 10, y: 7, home: true, healer: 'obj_T20R0201_gsmama', fly: { mapId: 'NewBark', x: 10, y: 9 } },
      { id: 'HEAL_LOCATION_ROUTE_29', mapId: 'Route29', x: 10, y: 12, fly: { mapId: 'Route29', x: 10, y: 12 } },
    ]);
    const region = data<{ sections: Record<string, unknown>; areas: { sections: string[] }[] }>('region_map');
    expect(region.sections['MAPSEC_NEW_BARK_CITY']).toEqual({ id: 'MAPSEC_NEW_BARK_CITY', name: 'NEW BARK CITY', x: 1, y: 0, width: 1, height: 1 });
    expect(region.sections['MAPSEC_DARK_CAVE']).toMatchObject({ x: 3, y: 5 });
    expect(region.areas[0]!.sections).toEqual(['MAPSEC_DARK_CAVE']);
    expect([[0, 0], [8, 0], [15, 0], [16, 0], [23, 0]].map(([x, y]) => pixel('assets/ui/region_map.png', x!, y!))).toEqual([[255, 0, 0, 255], [0, 0, 0, 255], [0, 0, 255, 255], [0, 0, 255, 255], [0, 0, 0, 255]]);
    expect(data('regional_dex')).toEqual({ pidgey: 10 });
    expect(data<{ wild: unknown[] }>('pokedex_screen').wild).toEqual([{ map: 'MAP_Route29', section: 'MAPSEC_ROUTE_29', kind: 'routes', species: ['pidgey'] }]);
    expect(data<{ sections: Record<string, string> }>('map_popup').sections).toMatchObject({ MAPSEC_NEW_BARK_CITY: 'brick', MAPSEC_DARK_CAVE: 'stone', MAPSEC_ROUTE_29: 'wood' });
  });

  it('la configuración parte de la base y pone lo suyo', () => {
    const config = data<Record<string, unknown>>('game_config');
    // El árbol de la Ruta 29, contado desde la esquina del mapa; el del mapa que no está no sale.
    expect(config['shakeTrees']).toMatchObject({ maps: { Route29: { slots: { common: [{ speciesId: 'pidgey', weight: 100 }] } } } });
    expect(Object.keys((config['shakeTrees'] as { maps: object }).maps)).toEqual(['Route29']);
    expect(config).toMatchObject({
      starters: ['SPECIES_CHIKORITA', 'SPECIES_CYNDAQUIL', 'SPECIES_TOTODILE'], playerHome: { male: 'HEAL_LOCATION_NEW_BARK' }, regionalDexSize: 10, region: 'REGION_JOHTO', features: { 'followers.enabled': true, 'mapPreview.enabled': false },
      fieldMoves: { FIELD_MOVE_CUT: { unlockFlag: 'FLAG_BADGE02_GET' }, FIELD_MOVE_FLASH: { unlockFlag: null } }, inGameTrades: [{ nickname: 'ROCKY', species: 'pidgey', heldItem: 'potion' }],
      field: { flyDestinations: [{ name: 'NEW BARK CITY', section: 'MAPSEC_NEW_BARK_CITY', visitedFlag: 'FLAG_VISITED_NEW_BARK', healLocation: 'HEAL_LOCATION_NEW_BARK' }, { name: 'ROUTE 29' }] },
      elevator: { floorOfMap: { NewBark: 1 } }, roamers: { locationSets: [['Route29', 'Route30'], ['Route30', 'Route29']] },
    });
    expect(['ferry', 'trainerTower', 'dossier'].some((k) => k in config)).toBe(false);
    expect((config['flags'] as { badges: string[] }).badges).toHaveLength(8);
    expect(data<Record<string, string>>('strings-en')['gText_Kanto']).toBe('JOHTO');
  });

  it('la portada, Oak y la mesa del inicial', () => {
    expect([pixel('assets/intro/title_logo.png', 0, 4)[3], pixel('assets/intro/title_logo.png', 8, 4), pixel('assets/intro/title_glow.png', 0, 0)]).toEqual([0, [255, 255, 0, 255], [0, 255, 255, 255]]);
    expect(data<{ oak: { texts: Record<string, string> } }>('heartgold').oak.texts).toMatchObject({ welcome: 'Welcome!', yourePlayer: '{PLAYER}!', areYouReady: 'Ready?' });
    const spots = [[120, 80], [60, 64], [0, 0], [60, 83], [60, 85], [30, 120], [16, 24]].map(([x, y]) => pixel('assets/intro/starter_table.png', x!, y!));
    expect(spots).toEqual([[88, 96, 120, 255], [88, 96, 120, 255], [232, 240, 232, 255], [248, 248, 248, 255], [120, 128, 152, 255], [120, 128, 152, 255], [64, 72, 88, 255]]);
    expect(existsSync(out('assets/intro/professor_bg.png'))).toBe(true);
  });

  it('solo se lleva lo que suena: lo suyo y lo de la base que se nombra', () => {
    const bank = data<{ songs: string[] }>('../assets/audio/bank');
    expect(bank.songs).toContain('seq_gs_town');
    expect(existsSync(out('assets/audio/songs/seq_gs_town.json'))).toBe(true);
    expect(existsSync(out('assets/audio/samples/hg_0_0_60.wav'))).toBe(true);
    // Las del motor siguen todas.
    expect(bank.songs).toEqual(expect.arrayContaining(['mus_heal', 'se_bike_bell']));
  });
});

describe('sacarlo por partes', () => {
  it('un mapa, una parte, o lo demás con los mapas que haya', () => {
    const lines: string[] = [];
    writeFileSync(out('marca.txt'), '');
    expect(extractHeartGold(['--map=NewBark'], (m) => lines.push(m), dirs)).toBe(0);
    expect(extractHeartGold(['--part=2/2'], (m) => lines.push(m), dirs)).toBe(0);
    expect(lines.filter((l) => l.startsWith('[maps]'))).toEqual(['[maps] 1 mapas', '[maps] 2 mapas']);
    expect(existsSync(out('marca.txt'))).toBe(true);
    const empty = join(dirs.out, '../vacía');
    mkdirSync(empty);
    expect(extractHeartGold(['--rest'], (m) => lines.push(m), { ...dirs, out: empty, game: join(empty, 'game') })).toBe(0);
    expect(lines.join('\n')).toContain('solo hay 0 mapas de 4');
  }, 60_000);

  it('sin el decompilado o sin Rojo Fuego no empieza', () => {
    const lines: string[] = [];
    expect(extractHeartGold([], (m) => lines.push(m), { ...dirs, source: join(dirs.source, 'nada') })).toBe(1);
    expect(extractHeartGold([], (m) => lines.push(m), { ...dirs, base: join(dirs.source, 'nada') })).toBe(1);
    expect(lines[1]).toContain('POKEHEARTGOLD_PATH');
    expect(lines[3]).toContain('Rojo Fuego');
  });
});
