/** La radio del Pokégear: lo que se lee del original (`src/application/pokegear/radio`) y cómo la lee el motor (`GameConfig.radio`). */
import type { EncounterTable, RadioConfig, RadioEffect, RadioLine, RadioPlace, RadioProgram, RadioWhen } from '@pokejs/core';
import { visitedFlag } from './common';
import type { MapHeader } from './headers';
import { convertTags, textSlot } from './messages';
import type { HeartGoldSource } from './source';
import { PASSWORD, RADIO_FLAG, badgeFlag, flagName } from './translate';

const DIR = 'src/application/pokegear/radio';

/** Lo que se lee de los programas. */
export interface RadioData {
  /** Los mapas con emisora propia, y los que no se nombran en el programa de Oak. */
  readonly alph: readonly string[];
  readonly mahogany: readonly string[];
  readonly unlisted: readonly string[];
  /** La música de GAME BOY. */
  readonly oldSongs: readonly string[];
  /** Cada anuncio: cuándo sale, en qué regiones y en qué emisora. */
  readonly ads: readonly (readonly [unlock: string, region: string, station: string])[];
  /** Cuándo sale cada capítulo de la patrulla y cada pueblo. */
  readonly searches: readonly string[];
  readonly towns: readonly string[];
}

/** Lo que hay entre las llaves de una tabla de C, sin sus comentarios. */
const tableOf = (code: string, name: string): string => new RegExp(`\\b${name}\\[\\](?:\\[\\d+\\])? = \\{([\\s\\S]*?)\\n\\};`).exec(code)?.[1]?.replace(/\/\/.*$/gm, '') ?? '';
/** Los nombres de una lista. */
const namesOf = (code: string, name: string): string[] => [...tableOf(code, name).matchAll(/\w+/g)].map((m) => m[0]);

/** Lee la radio; `null` si el decompilado no la trae. */
export const readRadio = (source: HeartGoldSource): RadioData | null => {
  if (!source.exists(`${DIR}/pokegear_radio.c`)) return null;
  const main = source.text(`${DIR}/pokegear_radio.c`);
  /** El código de un programa. */
  const show = (name: string): string => source.text(`${DIR}/shows/${name}.c`);
  return {
    alph: namesOf(main, 'sAlphMaps'), mahogany: namesOf(main, 'sMahoganyMaps'), unlisted: namesOf(show('pokemon_talk'), 'sFilterLandmarks'), oldSongs: namesOf(show('pokemon_music'), 'sMusicIDS_GBSounds'),
    // Cada fila: `{ cuándo, regiones, emisora }`.
    ads: [...tableOf(show('commercials'), 'sCommercialsData').matchAll(/\{([^}]*)\}/g)].map((m) => {
      const [unlock = '', region = '', station = ''] = (m[1] ?? '').split(',').map((c) => c.trim());
      return [unlock, region, station] as const;
    }),
    searches: namesOf(show('pokemon_search_party'), 'sEpisodeUnlockFlags'), towns: namesOf(show('that_town_these_people'), 'sEpisodeUnlockFlags'),
  };
};

/** Cuándo se desbloquea algo, por el final de su constante. Lo que no está aquí vale siempre. */
const UNLOCKS: Readonly<Record<string, RadioWhen>> = {
  POKEDEX: { flags: ['FLAG_SYS_POKEDEX_GET'] }, GAME_CLEAR: { flags: [flagName('FLAG_GAME_CLEAR')] }, RESTORED_POWER: { flags: ['FLAG_RESTORED_POWER'] },
  AZALEA_ROCKETS: { flags: ['FLAG_BEAT_AZALEA_ROCKETS'] }, TOWER_ROCKETS: { flags: ['FLAG_BEAT_RADIO_TOWER_ROCKETS'] }, PLAINBADGE: { flags: [badgeFlag('BADGE_PLAIN')] },
  '8BADGES': { badges: 8 }, '9BADGES': { badges: 9 }, '16BADGES': { badges: 16 },
  // Los sitios valen desde que se ha estado en ellos.
  ...Object.fromEntries(['ECRUTEAK', 'CIANWOOD', 'OLIVINE', 'VERMILION', 'GOLDENROD', 'MAHOGANY', 'BLACKTHORN'].map((c) => [c, { flags: [visitedFlag(`HEAL_LOCATION_${c}`)] }])),
};
/** La condición de una constante (`COMM_UNLOCK_…`, `PSP_EPISODE_UNLOCK_…`, `TTTP_COND_…`). */
const unlockOf = (constant: string): RadioWhen => UNLOCKS[constant.replace(/^(COMM_UNLOCK|PSP_EPISODE_UNLOCK|TTTP_COND)_/, '')] ?? {};

/** Las emisoras por su número, y su sitio en el dial (de medio en medio punto, como en los juegos de GAME BOY). */
const STATIONS = ['music', 'talk', 'people', 'variety', 'flute'] as const;
const PLACES = { talk: 9, music: 15, variety: 21, unown: 27, people: 33, flute: 40 } as const;
/** Los diales de cada región. */
const DIALS = { johto: ['johto'], kanto: ['kanto', 'kanto_expn'] } as const;
/** Las canciones con efecto, con el número que usan los guiones (`enum RadioMusicPlayingSeq`). */
const EFFECTS: readonly (readonly [songs: readonly string[], effect: RadioEffect])[] = [
  [['seq_gs_radio_march', 'seq_gs_p_radio_march'], { rate: 'up', code: 1 }], [['seq_gs_radio_komoriuta', 'seq_gs_p_radio_komoriuta'], { rate: 'down', code: 2 }],
  [['seq_gs_radio_r_101'], { broadcast: 'hoenn', code: 3 }], [['seq_gs_radio_r_201'], { broadcast: 'sinnoh', code: 4 }], [['seq_gs_hue', 'seq_gs_p_hue'], { code: 5 }], [['seq_gs_radio_unknown'], { code: 6 }],
];

export interface RadioParts {
  readonly data: RadioData;
  readonly headers: readonly MapHeader[];
  /** El nombre en el motor de un mapa del original, si se saca. */
  readonly mapName: (constant: string) => string | null;
  /** Los textos de un banco. */
  readonly bank: (number: string) => readonly string[];
  /** Los salvajes de cada banco de encuentros. */
  readonly encounters: ReadonlyMap<string, readonly EncounterTable[]>;
  /** La bandera de la Pokédex Nacional. */
  readonly national: string;
}

/** Un texto de la radio: sin saltos de renglón, que se parten al enseñarlo. */
const plain = (raw: string): string => convertTags(raw).replace(/\\[nrf]/g, ' ').replace(/ +/g, ' ').trim();

/** La radio entera, con sus textos. */
export const radioConfig = ({ data, headers, mapName, bank, encounters, national }: RadioParts): { readonly config: RadioConfig; readonly texts: Readonly<Record<string, string>> } => {
  const texts: Record<string, string> = {};
  /** Apunta un texto y devuelve su clave. */
  const say = (number: string, index: number): string => {
    const key = `radio.${number}_${index}`;
    texts[key] = plain(bank(number)[index] ?? '');
    return key;
  };
  /** Los textos de un banco desde uno, cada uno con su condición. */
  const list = (number: string, first: number, count: number, when: (i: number) => RadioWhen = () => ({})): RadioLine[] => Array.from({ length: count }, (_, i) => ({ text: say(number, first + i), when: when(i) }));
  /** Los mapas cuya cabecera cumple algo. */
  const mapsWhere = (test: (h: MapHeader) => boolean): string[] => [...new Set(headers.filter(test).flatMap((h) => mapName(h.constant) ?? []))];
  const kanto = mapsWhere((h) => h.fields['regionNo'] === 'MAP_REGION_KANTO');

  // De qué sitios habla Oak: los que tienen salvajes, con todos los que salen en ellos.
  const places = headers.flatMap((h): RadioPlace[] => {
    const tables = encounters.get((h.fields['wildEncounterBank'] ?? '').replace(/^ENCDATA_/, '')) ?? [];
    if (tables.length === 0 || data.unlisted.includes(h.constant) || !mapName(h.constant)) return [];
    // Las Rutas 47 y 48 no se nombran hasta llegar a la Zona Safari.
    const far = /^MAP_ROUTE_4[78]$/.test(h.constant) ? { flags: [visitedFlag('HEAL_LOCATION_SAFARI_ZONE_GATE')] } : {};
    return [{ section: h.fields['mapsec'] ?? '', species: [...new Set(tables.flatMap((t) => t.slots.map((s) => String(s.speciesId))))], when: { dials: DIALS[h.fields['regionNo'] === 'MAP_REGION_KANTO' ? 'kanto' : 'johto'], ...far } }];
  });

  /** Un programa: presentación, lo suyo y despedida, con anuncios detrás. */
  const show = (number: string, song: string, ...parts: RadioProgram['parts']): RadioProgram => ({
    title: say(number, 0), host: say(number, 1), music: [{ songs: [song] }], parts: [{ kind: 'say', count: 1, lines: [{ text: say(number, 2) }] }, ...parts], closing: say(number, 3), ads: true,
  });
  /** Una emisión sin palabras. */
  const signal = (number: string, song: string): RadioProgram => ({ title: say(number, 0), music: [{ songs: [song] }], parts: [] });
  const programs: Record<string, RadioProgram> = {
    music: {
      title: say('0416', 0), host: say('0416', 1), loopsLast: true,
      // Cada día, lo suyo: los domingos, la de GAME BOY si se tiene; con la Pokédex Nacional, las de Hoenn y Sinnoh; si no, marcha o nana.
      music: [
        { songs: data.oldSongs.map((s) => s.toLowerCase()), when: { days: [0], item: 'gb_sounds' } }, { songs: ['seq_gs_radio_r_101'], when: { days: [3], flags: [national] } },
        { songs: ['seq_gs_radio_r_201'], when: { days: [4], flags: [national] } }, { songs: ['seq_gs_radio_komoriuta'], when: { days: [2, 4, 6] } }, { songs: ['seq_gs_radio_march'] },
      ],
      parts: [
        { kind: 'say', count: 1, lines: [{ text: say('0416', 2) }] },
        { kind: 'say', count: 1, lines: dayLines(say, national) },
      ],
    },
    talk: show('0414', 'seq_gs_ohkido_rabo', {
      kind: 'sightings', swarm: say('0414', 32), count: 5, places, seen: say('0414', 4), remark: say('0414', 5), phrases: [list('0414', 6, 13).map((l) => l.text), list('0414', 19, 13).map((l) => l.text)],
      slots: [2, 3].map((n) => Number(textSlot(n).replace('STR_VAR_', ''))) as [number, number],
    }),
    profiles: show('0420', 'seq_gs_radio_trainer', { kind: 'say', count: 3, lines: list('0420', 4, 16) }),
    towns: show('0415', 'seq_gs_radio_pt', { kind: 'say', count: 3, lines: list('0415', 4, data.towns.length, (i) => unlockOf(data.towns[i] ?? '')) }),
    search: show('0419', 'seq_gs_radio_variety', { kind: 'say', count: 1, lines: list('0419', 4, data.searches.length, (i) => unlockOf(data.searches[i] ?? '')) }),
    drama: show('0413', 'seq_gs_radio_variety', { kind: 'say', count: 1, lines: list('0413', 4, 22) }),
    // Con la Tarjeta Azul se oye la contraseña de hoy; sin ella, dónde conseguirla.
    password: show('0411', 'seq_gs_aikotoba', { kind: 'say', count: 1, lines: [
      { text: say('0411', 4), when: { item: 'blue_card' }, sets: 'FLAG_DAILY_HEARD_BUENAS_PASSWORD', fill: { variable: PASSWORD.variable, texts: list(PASSWORD.bank, PASSWORD.first, PASSWORD.count).map((l) => l.text) } },
      { text: say('0411', 5), when: { lacks: 'blue_card' } },
    ] }),
    flute: signal('0417', 'seq_gs_hue'), unown: signal('0410', 'seq_gs_radio_unknown'), signal: signal('0409', 'seq_gs_kaidenpa'),
    rocket: { title: say('0418', 0), host: say('0418', 1), music: [{ songs: ['seq_gs_senkyo_r'] }], parts: [{ kind: 'say', count: 1, lines: [{ text: say('0418', 2) }] }], loopsLast: true },
  };
  const config: RadioConfig = {
    flag: RADIO_FLAG, badges: Array.from({ length: 16 }, (_, i) => badgeFlag(String(i))), length: 40,
    // El orden de Radio_GetAvailableChannels.
    dials: [
      { id: 'none', stations: [], when: { maps: mapsWhere((h) => h.fields['radioSignal'] === 'FALSE') } },
      { id: 'alph', stations: ['unown'], when: { maps: data.alph.flatMap((c) => mapName(c) ?? []) } },
      { id: 'dark', stations: [], when: { maps: kanto, unless: ['FLAG_RESTORED_POWER'] } },
      { id: 'kanto_expn', stations: STATIONS, when: { maps: kanto, flags: ['FLAG_GOT_EXPN_CARD'] } },
      { id: 'kanto', stations: STATIONS.slice(0, 3), when: { maps: kanto } },
      { id: 'mahogany', stations: ['signal'], when: { maps: data.mahogany.flatMap((c) => mapName(c) ?? []), unless: ['FLAG_ROCKET_HIDEOUT_CLEARED'] } },
      { id: 'rocket', stations: ['rocket'], when: { range: { variable: 'VAR_SCENE_ROCKET_TAKEOVER', from: 2, to: 4 } } },
      { id: 'johto', stations: STATIONS.slice(0, 4) },
    ],
    stations: {
      music: { programs: ['music'], at: PLACES.music }, talk: { programs: ['talk'], at: PLACES.talk }, people: { programs: ['profiles', 'towns'], at: PLACES.people },
      variety: { programs: ['search', 'drama', 'password'], at: PLACES.variety }, flute: { programs: ['flute'], at: PLACES.flute }, unown: { programs: ['unown'], at: PLACES.unown },
      // Estas dos se tragan todo el dial.
      signal: { programs: ['signal'] }, rocket: { programs: ['rocket'] },
    },
    programs,
    ads: {
      title: say('0412', 0),
      lines: list('0412', 2, data.ads.length, (i) => {
        const [unlock, region, station] = data.ads[i] as RadioData['ads'][number];
        const dials = [...(region.includes('JOHTO') ? DIALS.johto : []), ...(region.includes('KANTO') ? DIALS.kanto : [])];
        const only = STATIONS[Number(station)];
        return { ...unlockOf(unlock), dials, ...(only ? { stations: [only] } : {}) };
      }),
    },
    jingle: 'seq_gs_radio_jingle', effects: Object.fromEntries(EFFECTS.flatMap(([songs, effect]) => songs.map((s) => [s, effect]))),
    daily: [{ variable: PASSWORD.variable, count: PASSWORD.count }],
  };
  return { config, texts };
};

/** Lo que dice el locutor de la música según el día (`RadioShow_PokemonMusic_Setup`). */
const dayLines = (say: (bank: string, index: number) => string, national: string): RadioLine[] => [
  // Domingo, miércoles y jueves tienen dos versiones: con su música especial o con la de siempre.
  { text: say('0416', 3), when: { days: [0], item: 'gb_sounds' } }, { text: say('0416', 12), when: { days: [0], lacks: 'gb_sounds' } }, { text: say('0416', 10), when: { days: [3], flags: [national] } }, { text: say('0416', 11), when: { days: [4], flags: [national] } },
  { text: say('0416', 6), when: { days: [3], unless: [national] } }, { text: say('0416', 7), when: { days: [4], unless: [national] } },
  { text: say('0416', 4), when: { days: [1] } }, { text: say('0416', 5), when: { days: [2] } }, { text: say('0416', 8), when: { days: [5] } }, { text: say('0416', 9), when: { days: [6] } },
];
