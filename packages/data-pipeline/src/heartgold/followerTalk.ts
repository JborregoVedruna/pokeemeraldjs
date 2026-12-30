/** Lo que hace el Pokémon que sigue al jugador al hablarle (src/field/follow_mon_interaction.c): reglas, escenas, gestos y textos. */
import { ATHLETIC_STAT, NATURES, type Emote, type FollowerGesture, type FollowerScene, type FollowerSceneStep, type FollowerTalkData, type FollowerTalkRule, type Range } from '@pokejs/core';
import { BEHAVIORS } from './behaviors';
import { drawCell, firstCells } from './cells';
import { convertTags } from './messages';
import { mapName } from './names';
import type { Picture } from './characters';
import { encodeRgba } from '../lib/png';
import type { AnyLabel } from './scripts';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';
import { texturesOf } from './textures';
import { flagName } from './translate';

/** Los ficheros: las reglas de cada zona, las escenas, los gestos y lo que tiene cada especie; y dónde están los bocadillos. */
const FILES = { rules: 'a/2/2/0', scenes: 'a/2/2/1', moves: 'a/2/2/2', traits: 'a/2/3/1', bubbles: 'a/1/0/3', tokens: 'a/1/6/2' } as const;
/** El de las reglas: con él se sabe si está. */
export const TALK_FILE = FILES.rules;
/** Los textos: los de las escenas y, en el banco común, los de cuando da una hoja. */
export const TALK_BANK = '0265';
const GIFTS = { bank: '0040', token: 97, again: 98 } as const;
/** Los del diploma de la corona de hojas. */
const BOND = { bank: '0004', names: 4, text: 5 } as const;
/** Cuántas reglas de la lista común se miran antes que las de la zona. */
const FIRST = 12;
/** La consola va a la mitad de fotogramas que el motor. */
const FRAMES = 2;
/** Lo que ocupan una regla, un paso de una escena y un momento de un gesto. */
const [RULE_SIZE, STEP_SIZE, GESTURE_SIZE] = [20, 8, 8] as const;
/** Detrás de los pasos de una escena, si pregunta y lo que cambia y da. */
const STEPS = 5;
/** Aquí acaba la lista de pasos, y la de momentos. */
const [LAST_STEP, LAST_GESTURE] = [0xffff, 0xff] as const;

/** Lo que valen los números de las reglas: cada tabla empieza por el 1 (el 0 es «da igual»). */
const HP: readonly Range[] = [[100, 100], [75, 99], [50, 74], [25, 49], [0, 24]];
const FRIENDSHIP: readonly Range[] = [[255, 255], [200, 254], [150, 199], [90, 149], [60, 89], [30, 59], [1, 29], [0, 0], [90, 255], [0, 59]];
const MOOD: readonly Range[] = [[127, 127], [100, 126], [50, 99], [30, 49], [-29, 29], [-49, -30], [-126, -50], [-127, -127], [0, 127], [-127, -1]];
const STATUSES: readonly (readonly string[])[] = [['none'], ['burn'], ['freeze'], ['paralysis'], ['poison', 'toxic'], [], ['burn', 'freeze', 'paralysis', 'poison', 'toxic', 'sleep']];
const HELD = ['poke_balls', 'medicine', 'battle_items', 'items', 'mail', 'berries', 'tm_hm', 'none', 'any'] as const;
const TYPES = ['normal', 'fire', 'water', 'electric', 'grass', 'ice', 'fighting', 'poison', 'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel'] as const;
const WEATHERS: readonly (readonly string[])[] = [['sunny'], [], ['rain', 'rain_thunderstorm', 'downpour']];
const HOURS: readonly Range[] = [[4, 10], [10, 17], [17, 20], [20, 24], [0, 4]];
const FACING = ['right', 'left', 'up', 'down'] as const;
/** Las competiciones, por su lugar en el motor (`ATHLETIC_STAT`). */
const BEST = [ATHLETIC_STAT.power, ATHLETIC_STAT.stamina, ATHLETIC_STAT.skill, ATHLETIC_STAT.jump, ATHLETIC_STAT.speed] as const;
/** gNatureGroups: de qué grupo es cada naturaleza. */
const NATURE_GROUPS = [4, 5, 4, 4, 1, 4, 3, 2, 1, 2, 5, 6, 3, 1, 1, 3, 6, 3, 5, 6, 2, 2, 1, 3, 6];
/** Hacia dónde mira cada momento de un gesto. */
const DIRECTIONS = ['up', 'down', 'left', 'right'] as const;
/** Los catorce bocadillos: once son los que ya trae el motor. */
const EMOTES: readonly Emote[] = ['love', 'happy', 'upset', 'sad', 'neutral', 'angry', 'music', 'curious', 'surprise', 'sweat', 'crying', 'poisoned', 'pensive', 'asleep'];
/** Los ficheros de los tres que no trae, y lo que mide cada uno. */
const EXTRA = { files: [11, 12, 15], size: 32 } as const;

/** Qué es cada objeto, por el bolsillo que tiene en el original (FollowMonSituation_ConvertItemPocket). */
const KINDS: Readonly<Record<string, (typeof HELD)[number]>> = {
  POCKET_BALLS: 'poke_balls', POCKET_MEDICINE: 'medicine', POCKET_BATTLE_ITEMS: 'battle_items', POCKET_MAIL: 'mail', POCKET_BERRIES: 'berries',
};
/** Los de la tabla de objetos que tienen su propia clase; los demás van por su bolsillo. */
const itemKinds = (csv: string): Record<string, string> => {
  const [head = '', ...rows] = csv.split('\n').map((line) => line.trim());
  const at = head.split(',').indexOf('fieldPocket');
  return Object.fromEntries(rows.flatMap((row) => {
    const cells = row.split(',');
    const kind = KINDS[cells[at] ?? ''];
    return kind ? [[(cells[0] ?? '').replace(/^ITEM_/, '').toLowerCase(), kind]] : [];
  }));
};

/** La hoja y la corona: su paleta, sus casillas, sus piezas y sus animaciones, y cuáles son. */
const TOKENS = { files: [65, 66, 67, 68], shown: [6, 7], palette: 1 } as const;

/** Un número de la especie: el mismo, o desde y hasta cuáles (FollowMonRule_CheckSpeciesAttr). */
const traitRange = (value: number): Range => ({ 250: [0, 19], 251: [0, 130], 252: [140, 149], 253: [160, 255], 254: [220, 255] } as const)[value] ?? [value, value];
/** Un número que, en su tope, vale «eso o más». */
const orMore = (value: number, top: number): Range => [value, value === top ? 255 : value];

/** Los nombres de las cosas que en las reglas son números. */
export interface TalkNames {
  readonly map: (id: number) => string | undefined;
  readonly flag: (id: number) => string | undefined;
  readonly sound: (id: number) => string | undefined;
  /** El último de los efectos: por encima, los números son gritos. */
  readonly lastSound: number;
}

/** Una regla (FollowMonRule, 20 bytes), o `null` si está vacía o no se puede cumplir nunca. */
export const readRule = (data: Buffer, at: number, names: TalkNames): FollowerTalkRule | null => {
  const byte = (n: number): number => data[at + n] ?? 0;
  const half = (n: number): number => data.readUInt16LE(at + n);
  const [scene, chance] = [half(10) >> 6, byte(17)];
  // Las que piden una roca al lado no salen nunca: el original las rechaza siempre.
  if (scene === 0 || chance === 0 || (byte(16) >> 3) & 3) return null;
  /** Una condición: si su número no es 0, lo que diga su tabla. */
  const when = <T>(value: number, key: keyof FollowerTalkRule, table: (index: number) => T): object => (value ? { [key]: table(value - 1) } : {});
  const [status, gender] = [byte(2) >> 5, (byte(2) >> 3) & 3];
  return {
    scene, chance,
    ...when(byte(0), 'hp', (n) => HP[n]),
    ...when(byte(1) & 15, 'mood', (n) => MOOD[n]),
    ...when(byte(1) >> 4, 'friendship', (n) => FRIENDSHIP[n]),
    ...when(byte(2) & 7, 'natures', (n) => NATURES.filter((_, i) => NATURE_GROUPS[i] === n + 1)),
    ...when(gender, 'gender', (n) => (n === 0 ? 'male' : 'other')),
    ...when(status, 'statuses', (n) => STATUSES[n]),
    ...when(byte(3) & 31, 'held', (n) => HELD[n]),
    ...when(byte(4) & 31, 'type', (n) => TYPES[n]),
    ...when(byte(4) >> 5, 'best', (n) => BEST[n]),
    ...when(byte(5), 'wild', (n) => n === 0),
    ...when(byte(6), 'trait', (n) => traitRange(n + 1)),
    ...when(byte(7), 'lacksToken', (n) => n + 1),
    ...when(half(8) & 7, 'weathers', (n) => WEATHERS[n]),
    ...when(half(8) >> 13, 'facing', (n) => FACING[n]),
    ...when(half(10) & 7, 'near', (n) => orMore(n + 1, 5)),
    ...when((half(10) >> 3) & 7, 'hours', (n) => HOURS[n]),
    ...when(half(12), 'map', (n) => names.map(n) ?? ''),
    ...when(half(14), 'behaviors', (n) => [BEHAVIORS[n + 1] ?? 'normal']),
    ...when(byte(16) >> 5, 'hidden', (n) => orMore(n + 1, 4)),
    ...when(half(18), 'flag', (n) => names.flag(n + 1) ?? ''),
  };
};

/** Una escena: cinco pasos como mucho (FollowMonInteractionStep) y lo que pasa al acabar. */
export const readScene = (data: Buffer, names: TalkNames): FollowerScene => {
  const steps: FollowerSceneStep[] = [];
  for (let at = 0; at < STEPS * STEP_SIZE && data.readUInt16LE(at) !== LAST_STEP; at += STEP_SIZE) {
    const [move, text, sound, emote, wait] = [data.readUInt16LE(at), data.readUInt16LE(at + 2), data.readUInt16LE(at + 4), data[at + 6] ?? 0, data[at + 7] ?? 0];
    const noise = sound > names.lastSound ? { cry: true as const } : names.sound(sound);
    steps.push({
      ...(move ? { move } : {}), ...(EMOTES[emote - 1] ? { emote: EMOTES[emote - 1] as Emote } : {}), ...(text ? { text: `follower_talk.${text - 1}` } : {}),
      ...(sound && noise ? { sound: noise } : {}), ...(wait ? { wait: wait * FRAMES } : {}),
    });
  }
  const end = STEPS * STEP_SIZE;
  const [yes, no] = [data.readUInt16LE(end + 4), data.readUInt16LE(end + 6)];
  const [friendship, mood, accessory, token] = [data.readInt8(end + 8), data.readInt8(end + 9), data[end + 10] ?? 0, data[end + 11] ?? 0];
  return {
    steps, ...(data.readUInt32LE(end) ? { ask: { ...(yes ? { yes } : {}), ...(no ? { no } : {}) } } : {}),
    ...(friendship ? { friendship } : {}), ...(mood ? { mood } : {}), ...(accessory ? { accessory: accessory - 1 } : {}), ...(token ? { token } : {}),
  };
};

/** Un gesto: sus momentos (FollowMonMovementStep). La altura y el fondo son las dos hacia arriba en pantalla. */
export const readGesture = (data: Buffer): FollowerGesture[] => {
  const out: FollowerGesture[] = [];
  for (let at = 0; at + GESTURE_SIZE <= data.length && data[at] !== LAST_GESTURE; at += GESTURE_SIZE) {
    const face = DIRECTIONS[(data[at] ?? 0) - 1];
    // Aunque dure 0, se ve un fotograma.
    out.push({ ...(face ? { face } : {}), x: data.readInt8(at + 2), y: data.readInt8(at + 4) - data.readInt8(at + 3), frames: Math.max(1, data[at + 1] ?? 0) * FRAMES, ...(data[at + 5] ? { sound: true as const } : {}) });
  }
  return out;
};

/** Todo lo de un juego. `species`: la especie de cada número de la Pokédex; `zones`, las zonas en su orden. `null`, si faltan los ficheros. */
export const readFollowerTalk = (source: HeartGoldSource, zones: readonly string[], species: ReadonlyMap<number, string>): FollowerTalkData | null => {
  if (![FILES.rules, FILES.scenes, FILES.moves, FILES.traits].every((path) => source.exists(`files/${path}`))) return null;
  /** Una tabla de constantes al revés: su nombre por su número. */
  const byNumber = (file: string, prefix: string): Map<number, string> => new Map([...source.constants(`include/constants/${file}.h`)].filter(([name]) => name.startsWith(prefix)).reverse().map(([name, n]) => [n, name]));
  const [maps, flags, sounds] = [byNumber('maps', 'MAP_'), byNumber('flags', 'FLAG_'), byNumber('sndseq', 'SEQ_SE_')];
  const lastSound = source.constants('include/constants/sndseq.h').get('SEQ_SE_END') ?? 0xffff;
  const names: TalkNames = {
    map: (id) => { const name = maps.get(id); return name && mapName(name); },
    flag: (id) => { const name = flags.get(id); return name && flagName(name); },
    sound: (id) => sounds.get(id), lastSound,
  };
  // Cada fichero es una lista de reglas: el primero, las de todas partes; los demás, los de cada zona.
  const [common = [], ...others] = source.narc(FILES.rules).map((file) =>
    Array.from({ length: Math.floor(file.length / RULE_SIZE) }, (_, i) => readRule(file, i * RULE_SIZE, names)));
  const kept = (rules: readonly (FollowerTalkRule | null)[]): FollowerTalkRule[] => rules.filter((rule) => rule !== null);
  const traits = source.narc(FILES.traits)[0] ?? Buffer.alloc(0);
  return {
    first: kept(common.slice(0, FIRST)), rest: kept(common.slice(FIRST)),
    zones: Object.fromEntries(others.flatMap((rules, i) => { const [zone, list] = [zones[i], kept(rules)]; return zone && list.length > 0 ? [[zone, list]] : []; })),
    scenes: Object.fromEntries(source.narc(FILES.scenes).map((file, i) => [i + 1, readScene(file, names)])),
    moves: Object.fromEntries(source.narc(FILES.moves).map((file, i) => [i + 1, readGesture(file)])),
    traits: Object.fromEntries([...species].flatMap(([n, id]) => (traits[n - 1] === undefined ? [] : [[id, traits[n - 1] as number]]))),
    kinds: itemKinds(source.text('files/itemtool/itemdata/item_data.csv')), fanfare: 'SEQ_ME_ACCE', tokenFlag: 'FLAG_UNK_99C',
  };
};

/** Los textos: los de las escenas y los de las hojas. */
export const followerTalkTexts = (bank: (id: string) => readonly string[], fit: (raw: string) => string): Record<string, string> => {
  const gifts = bank(GIFTS.bank);
  return {
    ...Object.fromEntries(bank(TALK_BANK).map((raw, i) => [`follower_talk.${i}`, fit(raw)])),
    // El diploma: quiénes son y lo que se dice de los dos, en renglones sueltos.
    'diploma.bond': [bank(BOND.bank)[BOND.names] ?? '', bank(BOND.bank)[BOND.text] ?? ''].map(convertTags).join('\\n'),
    'follower_talk.token': fit(gifts[GIFTS.token] ?? ''), 'follower_talk.token_again': fit(gifts[GIFTS.again] ?? ''),
  };
};

/** Los dibujos: los bocadillos que no trae el motor (`FOLLOWER_EXTRA_EMOTES`), dos de cada uno en fila, y la hoja brillante y su corona. */
export const followerPictures = (source: HeartGoldSource): Picture[] => {
  const out: Picture[] = [];
  const { size } = EXTRA;
  if (source.exists(`files/${FILES.bubbles}`)) {
    const files = source.narc(FILES.bubbles);
    out.push(row('field_effects/emotes_extra.png', size, EXTRA.files.flatMap((file) => {
      const set = texturesOf(files[file] ?? Buffer.alloc(0));
      const [palette = ''] = set?.palettes.keys() ?? [];
      return [0, 1].map((k) => set?.paint([...set.textures.keys()][k] ?? '', palette) ?? null);
    })));
  }
  if (source.exists(`files/${FILES.tokens}`)) {
    const files = source.narc(FILES.tokens);
    const [palette, tiles, cells, moves] = TOKENS.files.map((n) => files[n] ?? Buffer.alloc(0)) as [Buffer, Buffer, Buffer, Buffer];
    if (moves.length > 0) out.push(row('summary/tokens.png', size, TOKENS.shown.map((n) => withoutShade(drawCell({ tiles, palette, cells }, firstCells(moves)[n] ?? 0, size, TOKENS.palette)))));
  }
  return out;
};

/** Sin la sombra azul que llevan pintada, que solo pega con el fondo de la ficha del original. */
const withoutShade = ({ width, height, rgba }: Texture): Texture => {
  const out = rgba.slice();
  for (let at = 0; at < out.length; at += 4) if ((out[at + 2] ?? 0) > (out[at] ?? 0) + 60) out[at + 3] = 0;
  return { width, height, rgba: out };
};

/** Varios dibujos del mismo tamaño, en fila. El que falta deja su hueco. */
const row = (path: string, size: number, drawings: readonly (Texture | null)[]): Picture => {
  const width = size * drawings.length;
  const rgba = new Uint8Array(width * size * 4);
  drawings.forEach((drawn, i) => {
    for (let y = 0; drawn && y < size; y++) rgba.set(drawn.rgba.subarray(y * drawn.width * 4, y * drawn.width * 4 + size * 4), (y * width + i * size) * 4);
  });
  return { path, png: encodeRgba(width, size, rgba) };
};

/** El guion al hablarle, sin su grito: aquí lo da la escena cuando toca. */
export const followerScripts = (base: Readonly<Record<string, AnyLabel>>): Record<string, AnyLabel> => {
  const name = 'EventScript_Follower';
  const label = base[name];
  return label?.kind === 'script' ? { [name]: { ...label, commands: label.commands.filter(({ op }) => op !== 'playfirstmoncry') } } : {};
};
