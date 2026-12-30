import { afterAll, describe, expect, it } from 'vitest';
import { followerPictures, followerScripts, followerTalkTexts, readFollowerTalk, readGesture, readRule, readScene, type TalkNames } from '../../src/heartgold/followerTalk';
import { cleanUp, narcOf, sourceOf, u16, u32 } from './nitro';

afterAll(cleanUp);

const names: TalkNames = { map: (id) => ({ 4: 'Town' })[id], flag: (id) => ({ 9: 'FLAG_A' })[id], sound: (id) => ({ 7: 'SEQ_SE_A' })[id], lastSound: 100 };

/** Una regla de 20 bytes: la escena 5, siempre, y lo que se le cambie (posición y valor). */
const rule = (...changes: readonly (readonly [number, number])[]): Buffer => {
  const out = Buffer.alloc(20);
  out.writeUInt16LE(5 << 6, 10);
  out[17] = 100;
  for (const [at, value] of changes) out[at] = (out[at] ?? 0) | value;
  return out;
};
/** Un paso: gesto, texto, sonido, bocadillo y espera. */
const step = (move: number, text: number, sound: number, emote: number, wait: number): Buffer => Buffer.concat([u16(move, text, sound), Buffer.from([emote, wait])]);
/** El final: si pregunta, sus dos escenas y lo que cambia y da. */
const tail = (ask: number, yes: number, no: number, ...bytes: number[]): Buffer => Buffer.concat([u32(ask), u16(yes, no), Buffer.from(bytes.map((n) => n & 255))]);
const empty = (n: number): Buffer => Buffer.concat(Array.from({ length: n }, () => u16(0xffff, 0, 0, 0)));

describe('las reglas', () => {
  it('sin condiciones, solo la escena; vacía, sin suerte o con una roca, ninguna', () => {
    expect(readRule(rule(), 0, names)).toEqual({ scene: 5, chance: 100 });
    expect(readRule(Buffer.alloc(20), 0, names)).toBeNull();
    expect(readRule(rule([16, 1 << 3]), 0, names)).toBeNull();
  });

  it('cada número es lo que dice su tabla', () => {
    const made = readRule(rule(
      [0, 3], [1, 2 | (1 << 4)], [2, 1 | (2 << 3) | (5 << 5)], [3, 9], [4, 2 | (4 << 5)], [5, 2], [6, 250], [7, 3], [8, 3], [9, 2 << 5], [10, 5 | (1 << 3)], [12, 5], [14, 2], [16, 4 << 5], [18, 9],
    ), 0, names)!;
    expect(made).toMatchObject({
      hp: [50, 74], mood: [100, 126], friendship: [255, 255], gender: 'other', statuses: ['poison', 'toxic'], held: 'any', type: 'fire', best: 2, wild: false, trait: [0, 19], lacksToken: 3,
      weathers: ['rain', 'rain_thunderstorm', 'downpour'], facing: 'left', near: [5, 255], hours: [4, 10], map: 'Town', behaviors: ['tall_grass'], hidden: [4, 255], flag: 'FLAG_A',
    });
    // Las del primer grupo de gNatureGroups.
    expect(made.natures).toEqual(['naughty', 'impish', 'jolly', 'naive', 'sassy']);
  });

  it('un mapa o una flag que no están no se cumplen nunca; una especie, por su número', () => {
    expect(readRule(rule([12, 9], [18, 3], [6, 30]), 0, names)).toMatchObject({ map: '', flag: '', trait: [30, 30] });
  });
});

describe('las escenas y los gestos', () => {
  it('sus pasos hasta el que cierra, y lo que pasa al acabar', () => {
    const made = readScene(Buffer.concat([step(3, 5, 7, 1, 4), step(0, 0, 101, 0, 0), empty(3), tail(1, 8, 0, 5, -2, 0, 0)]), names);
    expect(made).toEqual({ steps: [{ move: 3, emote: 'love', text: 'follower_talk.4', sound: 'SEQ_SE_A', wait: 8 }, { sound: { cry: true } }], ask: { yes: 8 }, friendship: 5, mood: -2 });
    expect(readScene(Buffer.concat([empty(5), tail(0, 0, 0, 0, 0, 10, 2)]), names)).toEqual({ steps: [], accessory: 9, token: 2 });
  });

  it('la altura cuenta hacia arriba, y cada momento dura al menos uno', () => {
    expect(readGesture(Buffer.from([1, 4, 254, 3, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0]))).toEqual([{ face: 'up', x: -2, y: -2, frames: 8, sound: true }, { x: 0, y: 0, frames: 2 }]);
  });
});

describe('todo junto', () => {
  const files = {
    'include/constants/maps.h': '#define MAP_TOWN 4\n', 'include/constants/flags.h': '#define FLAG_A 9\n', 'include/constants/sndseq.h': '#define SEQ_SE_A 7\n#define SEQ_SE_END 100\n',
    'files/itemtool/itemdata/item_data.csv': 'item,price,fieldPocket\nITEM_POTION,1,POCKET_MEDICINE\nITEM_ROPE,1,POCKET_ITEMS\n',
    'files/a/2/2/0': narcOf(Buffer.concat(Array.from({ length: 13 }, () => rule())), Buffer.concat([rule(), Buffer.alloc(20)]), Buffer.alloc(20)),
    'files/a/2/2/1': narcOf(Buffer.concat([empty(5), tail(0, 0, 0, 0, 0, 0, 0)])), 'files/a/2/2/2': narcOf(Buffer.from([255, 0, 0, 0, 0, 0, 0, 0])), 'files/a/2/3/1': narcOf(Buffer.from([7, 8, 0, 0])),
  };

  it('las de todas partes, las de cada zona y lo de cada especie', () => {
    const made = readFollowerTalk(sourceOf(files), ['MAPSEC_A', 'MAPSEC_B'], new Map([[1, 'uno'], [2, 'dos'], [90, 'otro']]))!;
    expect([made.first.length, made.rest.length, Object.keys(made.zones)]).toEqual([12, 1, ['MAPSEC_A']]);
    expect(made).toMatchObject({ zones: { MAPSEC_A: [{ scene: 5 }] }, scenes: { 1: { steps: [] } }, moves: { 1: [] }, traits: { uno: 7, dos: 8 }, kinds: { potion: 'medicine' } });
  });

  it('sin sus ficheros no hay nada, ni dibujos', () => {
    const none = sourceOf({ 'x.txt': '' });
    expect([readFollowerTalk(none, [], new Map()), followerPictures(none)]).toEqual([null, []]);
  });

  it('los textos y los del diploma', () => {
    const bank = (id: string): string[] => ({ '0265': ['hola'], '0040': Array.from({ length: 99 }, (_, i) => `t${i}`), '0004': ['', '', '', '', '{ALN_CENTER}{STRVAR_1 3, 0, 0} y {STRVAR_1 1, 1, 0}', '{ALN_CENTER}a\\n{ALN_CENTER}b'] })[id] ?? [];
    expect(followerTalkTexts(bank, (raw) => raw)).toEqual({
      'follower_talk.0': 'hola', 'follower_talk.token': 't97', 'follower_talk.token_again': 't98', 'diploma.bond': '{STR_VAR_1} y {STR_VAR_2}\\na\\nb',
    });
  });

  it('el guion se queda sin el grito', () => {
    const base = { EventScript_Follower: { kind: 'script', commands: [{ op: 'lock', args: [] }, { op: 'playfirstmoncry', args: [] }] } } as never;
    expect(followerScripts(base)).toEqual({ EventScript_Follower: { kind: 'script', commands: [{ op: 'lock', args: [] }] } });
    expect(followerScripts({})).toEqual({});
  });
});
