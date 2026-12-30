import { describe, expect, it } from 'vitest';
import type { EncounterTable, RadioPart } from '@pokejs/core';
import { readEncounters } from '../../src/heartgold/encounters';
import type { MapHeader } from '../../src/heartgold/headers';
import { radioConfig, readRadio } from '../../src/heartgold/radio';
import { sourceOf } from './nitro';
import { contextOf, single, translate } from './translate.kit';

const DIR = 'src/application/pokegear/radio';
const FILES = {
  [`${DIR}/pokegear_radio.c`]: 'static const u16 sAlphMaps[] = {\n    MAP_ALPH,\n    MAP_LOST,\n};\nstatic const u16 sMahoganyMaps[] = {\n    MAP_LAKE,\n};\n',
  [`${DIR}/shows/pokemon_talk.c`]: 'static const u16 sFilterLandmarks[] = {\n    MAP_ALPH,\n};\n',
  [`${DIR}/shows/pokemon_music.c`]: 'static const u16 sMusicIDS_GBSounds[] = {\n    SEQ_GS_P_TITLE,\n    SEQ_GS_P_HUE,\n};\n',
  [`${DIR}/shows/commercials.c`]: 'static const u8 sCommercialsData[][3] = {\n    { COMM_UNLOCK_ALWAYS, COMM_REGION_JOHTO_F | COMM_REGION_KANTO_F, 0xFF },\n    { COMM_UNLOCK_OLIVINE, COMM_REGION_JOHTO_F, 3 },\n    { COMM_UNLOCK_VERMILION, COMM_REGION_KANTO_F, 1 },\n};\n',
  [`${DIR}/shows/pokemon_search_party.c`]: 'static const u8 sEpisodeUnlockFlags[] = {\n    PSP_EPISODE_UNLOCK_ALWAYS,\n    PSP_EPISODE_UNLOCK_AZALEA_ROCKETS, // siempre\n    PSP_EPISODE_UNLOCK_9BADGES,\n    PSP_EPISODE_UNLOCK_PLAINBADGE,\n};\n',
  [`${DIR}/shows/that_town_these_people.c`]: 'static const u8 sEpisodeUnlockFlags[] = {\n    TTTP_COND_ALWAYS,\n    TTTP_COND_MAHOGANY,\n};\n',
};
const headerOf = (constant: string, fields: Record<string, string>): MapHeader => ({ constant, number: 0, code: constant, fields: { regionNo: 'MAP_REGION_JOHTO', radioSignal: 'TRUE', ...fields } });
const HEADERS = [
  headerOf('MAP_ROUTE_30', { wildEncounterBank: 'ENCDATA_R30', mapsec: 'MAPSEC_ROUTE_30' }), headerOf('MAP_ROUTE_47', { wildEncounterBank: 'ENCDATA_R30', mapsec: 'MAPSEC_ROUTE_47' }), headerOf('MAP_ALPH', { wildEncounterBank: 'ENCDATA_R30' }),
  headerOf('MAP_LAKE', {}), headerOf('MAP_CAVE', { radioSignal: 'FALSE' }), headerOf('MAP_ROUTE_1', { regionNo: 'MAP_REGION_KANTO', wildEncounterBank: 'ENCDATA_R30', mapsec: 'MAPSEC_ROUTE_1' }), headerOf('MAP_LOST', { wildEncounterBank: 'ENCDATA_R30' }),
];
const NAMES: Readonly<Record<string, string>> = { MAP_ROUTE_30: 'Route30', MAP_ROUTE_47: 'Route47', MAP_ALPH: 'Alph', MAP_LAKE: 'Lake', MAP_CAVE: 'Cave', MAP_ROUTE_1: 'Route1' };
const TABLES = [{ slots: [{ speciesId: 'pidgey' }, { speciesId: 'pidgey' }] }, { slots: [{ speciesId: 'poliwag' }] }] as unknown as EncounterTable[];

describe('la radio del Pokégear', () => {
  const data = readRadio(sourceOf(FILES))!;
  const { config, texts } = radioConfig({
    data, headers: HEADERS, mapName: (c) => NAMES[c] ?? null, encounters: new Map([['R30', TABLES]]), national: 'FLAG_NACIONAL',
    bank: (n) => Array.from({ length: 80 }, (_, i) => (n === '0414' && i === 4 ? 'Oak: {STRVAR_1 0, 1, 0} may be\\nat {STRVAR_1 4, 0, 0}!\\r' : `${n}:${i}`)),
  });

  it('lee los programas del original; sin ellos, nada', () => {
    expect(readRadio(sourceOf({}))).toBeNull();
    expect(data).toEqual({
      alph: ['MAP_ALPH', 'MAP_LOST'], mahogany: ['MAP_LAKE'], unlisted: ['MAP_ALPH'], oldSongs: ['SEQ_GS_P_TITLE', 'SEQ_GS_P_HUE'],
      ads: [['COMM_UNLOCK_ALWAYS', 'COMM_REGION_JOHTO_F | COMM_REGION_KANTO_F', '0xFF'], ['COMM_UNLOCK_OLIVINE', 'COMM_REGION_JOHTO_F', '3'], ['COMM_UNLOCK_VERMILION', 'COMM_REGION_KANTO_F', '1']],
      searches: ['PSP_EPISODE_UNLOCK_ALWAYS', 'PSP_EPISODE_UNLOCK_AZALEA_ROCKETS', 'PSP_EPISODE_UNLOCK_9BADGES', 'PSP_EPISODE_UNLOCK_PLAINBADGE'], towns: ['TTTP_COND_ALWAYS', 'TTTP_COND_MAHOGANY'],
    });
  });

  it('qué se coge en cada sitio', () => {
    expect(config.dials.map((d) => [d.id, d.when?.maps])).toEqual([
      ['none', ['Cave']], ['alph', ['Alph']], ['dark', ['Route1']], ['kanto_expn', ['Route1']], ['kanto', ['Route1']], ['mahogany', ['Lake']], ['rocket', undefined], ['johto', undefined],
    ]);
    // Toda emisora y todo programa que se nombra está.
    for (const d of config.dials) for (const s of d.stations) for (const p of config.stations[s]!.programs) expect(config.programs[p], `${s} ${p}`).toBeDefined();
  });

  it('cada texto es suyo y no lleva saltos de renglón', () => {
    const used = [...JSON.stringify(config).matchAll(/"(radio\.\d{4}_\d+)"/g)].map((m) => m[1]!);
    expect(used.filter((k) => !(k in texts))).toEqual([]);
    expect(texts['radio.0414_4']).toBe('Oak: {STR_VAR_2} may be at {STR_VAR_1}!');
  });

  it('Oak habla de los sitios con salvajes de cada región', () => {
    const part = config.programs['talk']!.parts[1] as Extract<RadioPart, { kind: 'sightings' }>;
    expect(part.places).toEqual([
      { section: 'MAPSEC_ROUTE_30', species: ['pidgey', 'poliwag'], when: { dials: ['johto'] } },
      { section: 'MAPSEC_ROUTE_47', species: ['pidgey', 'poliwag'], when: { dials: ['johto'], flags: ['FLAG_VISITED_SAFARI_ZONE_GATE'] } },
      { section: 'MAPSEC_ROUTE_1', species: ['pidgey', 'poliwag'], when: { dials: ['kanto', 'kanto_expn'] } },
    ]);
    expect([part.phrases.map((p) => p.length), part.slots]).toEqual([[13, 13], [3, 5]]);
  });

  it('cuándo sale cada anuncio, cada capítulo y cada pueblo', () => {
    expect(config.ads.lines.map((l) => l.when)).toEqual([
      { dials: ['johto', 'kanto', 'kanto_expn'] }, { flags: ['FLAG_VISITED_OLIVINE'], dials: ['johto'], stations: ['variety'] }, { flags: ['FLAG_VISITED_VERMILION'], dials: ['kanto', 'kanto_expn'], stations: ['talk'] },
    ]);
    const whens = (program: string) => (config.programs[program]!.parts[1] as Extract<RadioPart, { kind: 'say' }>).lines.map((l) => l.when);
    expect([whens('search'), whens('towns')]).toEqual([[{}, { flags: ['FLAG_BEAT_AZALEA_ROCKETS'] }, { badges: 9 }, { flags: ['FLAG_BADGE03_GET'] }], [{}, { flags: ['FLAG_VISITED_MAHOGANY'] }]]);
  });

  it('la música de cada día, con algo que decir todos', () => {
    const { music, parts } = config.programs['music']!;
    expect(music[0]).toEqual({ songs: ['seq_gs_p_title', 'seq_gs_p_hue'], when: { days: [0], item: 'gb_sounds' } });
    expect(music[1]!.when).toEqual({ days: [3], flags: ['FLAG_NACIONAL'] });
    const days = (parts[1] as Extract<RadioPart, { kind: 'say' }>).lines.flatMap((l) => l.when?.days ?? []);
    expect([...new Set(days)].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('los domingos sin la música de GAME BOY suena la marcha y se dice', () => {
    const lines = (config.programs['music']!.parts[1] as Extract<RadioPart, { kind: 'say' }>).lines;
    expect(lines.find((l) => l.text === 'radio.0416_12')?.when).toEqual({ days: [0], lacks: 'gb_sounds' });
  });
});

describe('lo que hacen los guiones con la radio', () => {
  it('la tarjeta de la radio, la del mapa y la Poké Flauta', () => {
    expect([single('RegisterPokegearCard 2'), single('RegisterPokegearCard 1')]).toEqual(['setflag FLAG_GOT_POKEGEAR_RADIO', '']);
    expect(single('RadioMusicIsPlaying 5, VAR_SPECIAL_RESULT')).toContain('copyvar VAR_0x8004 5; specialvar VAR_RESULT RadioMusicIsPlaying');
  });

  it('la contraseña de Buena: la buena de hoy y las tres que se ofrecen', () => {
    const password = single('GetBuenasPassword VAR_SPECIAL_x8000, VAR_SPECIAL_x8001');
    expect(password).toContain('call_if_eq VAR_BUENAS_PASSWORD_SET 4 {setvar VAR_0x8000 43; setvar VAR_0x8001 1; return}');
    const { labels, multichoices } = translate(
      'scr_seq_T20_000:\n\tMenuInit 1, 1, 0, 0, VAR_SPECIAL_RESULT\n\tMenuItemAdd VAR_SPECIAL_x8000, 255, 0\n\tMenuItemAdd VAR_SPECIAL_x8000, 255, 1\n\tMenuExec\n\tMenuInit 1, 1, 0, 0, VAR_SPECIAL_RESULT\n\tMenuItemAdd 7, 255, 0\n\tMenuExec\n\tEnd\n', contextOf(),
    );
    expect(multichoices['MULTI_T20_Password9']).toEqual(['0066:67', '0066:68', '0066:69']);
    expect(Object.keys(multichoices).filter((k) => k.includes('Password'))).toHaveLength(10);
    // El menú de después vuelve a ser uno normal.
    expect(Object.values(multichoices).at(-1)).toEqual(['0542:7']);
    expect(JSON.stringify(labels['Script_T20_000'])).toContain('VAR_BUENAS_PASSWORD_SET');
  });
});

describe('los salvajes que salen con la música de Hoenn y Sinnoh', () => {
  const none = { rate: 0, mons: [] };
  const entry = (land: object, extra: object) => ({ map: 'R30', land, surf: none, rock_smash: none, fishing: { old_rod: none, good_rod: none, super_rod: none }, ...extra });
  const tables = (land: object, extra: object) => readEncounters(sourceOf({ 'files/fielddata/encountdata/gs_enc_data.json': JSON.stringify({ encounters: [entry(land, extra)] }) })).get('R30')!;
  const plain = { rate: 25, mons: Array.from({ length: 12 }, () => ({ level: 3, species: 'SPECIES_RATTATA' })) };

  it('van en los huecos del 2 al 5', () => {
    const [land] = tables(plain, { hoenn: ['SPECIES_WHISMUR', 'SPECIES_LINOONE'], sinnoh: ['SPECIES_NONE', 'SPECIES_NONE'] });
    expect(land!.broadcasts).toEqual({ hoenn: { 2: 'whismur', 3: 'whismur', 4: 'linoone', 5: 'linoone' } });
    expect(tables(plain, {})[0]!.broadcasts).toBeUndefined();
  });

  it('un hueco repartido entre las dos versiones cambia entero', () => {
    const shared = { rate: 25, mons: Array.from({ length: 5 }, (_, i) => ({ level: 3, species: i === 2 ? { HEARTGOLD: 'SPECIES_MANKEY', SOULSILVER: 'SPECIES_MEOWTH' } : 'SPECIES_RATTATA' })) };
    const [land] = tables(shared, { hoenn: ['SPECIES_WHISMUR', 'SPECIES_LINOONE'] });
    expect(land!.slots.map((s) => [s.speciesId, s.weight])).toEqual([['rattata', 40], ['rattata', 40], ['mankey', 10], ['meowth', 10], ['rattata', 20], ['rattata', 20]]);
    expect(land!.broadcasts).toEqual({ hoenn: { 2: 'whismur', 3: 'whismur', 4: 'whismur', 5: 'linoone' } });
  });

  it('también en las tablas por hora', () => {
    const byHour = { rate: 25, mons: Array.from({ length: 12 }, () => ({ level: 3, species: { morn: 'SPECIES_PIDGEY', day: 'SPECIES_PIDGEY', nite: 'SPECIES_HOOTHOOT' } })) };
    expect(tables(byHour, { sinnoh: ['SPECIES_BUIZEL', 'SPECIES_BIDOOF'] }).every((t) => t.broadcasts?.['sinnoh']?.[2] === 'buizel')).toBe(true);
  });
});
