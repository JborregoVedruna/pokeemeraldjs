import { FOLLOWER_EMOTIONS, type FollowerCondition, type FollowerConditionalMessage, type FollowerEmotion, type FollowersConfig } from '@pokejs/core';
import type { ExtractContext } from '../lib/Extractor';
import { constToId } from '../lib/names';
import { toBehavior } from './maps';

/** Una constante sin su prefijo y en minúsculas. */
const lower = (s: string, prefix: string): string => s.replace(prefix, '').toLowerCase();
const STATUS: Readonly<Record<string, string>> = { STATUS1_FREEZE: 'freeze', STATUS1_BURN: 'burn', STATUS1_PARALYSIS: 'paralysis', STATUS1_POISON: 'poison', STATUS1_SLEEP: 'sleep' };

/** SPECIES_* -> id, con sus alias (SPECIES_CHERRIM = SPECIES_CHERRIM_OVERCAST). */
export const speciesIdOf = (source: ExtractContext['source']): ((constant: string) => string) => {
  const aliases = new Map([...source.read('include/constants/species.h').matchAll(/(SPECIES_\w+)\s*=\s*(SPECIES_\w+),/g)].filter((m) => (m[2] ?? '').startsWith(m[1] ?? '')).map((m) => [m[2] ?? '', m[1] ?? '']));
  return (constant) => constToId(aliases.get(constant) ?? constant, 'SPECIES_');
};

/**
 * El Pokémon que sigue al jugador (follower_helper.c, data/text/follower_messages.h y GetFollowerAction de
 * event_object_movement.c) y el personaje acompañante (follower_npc_alternate_sprites.h). `mapIds`: la carpeta de cada
 * MAP_*; `speciesId`: el id de cada SPECIES_*.
 */
export const followersConfig = (source: ExtractContext['source'], mapIds: { get(constant: string): string | undefined }, speciesId: (constant: string) => string): FollowersConfig => {
  const helper = source.read('src/follower_helper.c');
  const messagesFile = source.read('src/data/text/follower_messages.h');
  const counts = source.read('include/constants/followers.h');
  const movement = source.read('src/event_object_movement.c');
  const constants = source.read('include/constants/event_objects.h');
  const id = (name: string): number => Number(new RegExp(`#define ${name}\\s+(0x\\w+|\\d+)`).exec(constants)?.[1] ?? 0);
  const emotionOf = (name: string): FollowerEmotion => name.replace('FOLLOWER_EMOTION_', '').toLowerCase() as FollowerEmotion;

  const condition = (name: string, args: readonly string[]): FollowerCondition => {
    const [a = '', b = ''] = args;
    const types = (): string[] => [...new Set([a, b].map((t) => lower(t, 'TYPE_')))];
    switch (name) {
      case 'SPECIES': return { kind: 'species', species: speciesId(a) };
      case 'NOT_SPECIES': return { kind: 'species', species: speciesId(a), not: true };
      case 'TYPES': return { kind: 'types', types: types() };
      case 'NOT_TYPES': return { kind: 'types', types: types(), not: true };
      case 'STATUS': return { kind: 'status', status: STATUS[a] ?? a };
      case 'MAPSEC': return { kind: 'map_section', section: a };
      case 'MAP': return { kind: 'map', map: mapIds.get(a) ?? a };
      case 'ON_MB': return { kind: 'on_tile', behaviors: [...new Set([a, b].map((mb) => toBehavior(mb)))] };
      case 'WEATHER': return { kind: 'weather', weathers: [a, b].map((w) => lower(w, 'WEATHER_')) };
      case 'MUSIC': return { kind: 'music', music: a.toLowerCase() };
      case 'TIME_OF_DAY': return { kind: 'time', time: lower(a, 'TIME_') as 'day' };
      case 'NEAR_MB': return { kind: 'near_tile', behavior: toBehavior(a), distance: Number(b) };
      default: throw new Error(`Condición de seguidor desconocida: MATCH_${name}`);
    }
  };
  // Las listas de textos (static const u8* const sFireTexts[] = {…, NULL}).
  const lists = new Map([...helper.matchAll(/static const u8\s*\*\s*const (s\w+)\[\]\s*=\s*\{([^}]*)\}/g)]
    .map((m) => [m[1] ?? '', [...(m[2] ?? '').matchAll(/sCondMsg\d+/g)].map((x) => x[0])] as const));
  const table = /gFollowerConditionalMessages\[COND_MSG_COUNT\]\s*=\s*\{([\s\S]*?)\n\};/.exec(helper)?.[1] ?? '';
  const conditional = table.split(/\n {4}\[COND_MSG_\w+\]\s*=/).slice(1).map((body): FollowerConditionalMessage => {
    const text = /\.text = (?:\(u8\s*\*\))?(\w+)/.exec(body)?.[1] ?? '';
    const script = /\.script = (\w+)/.exec(body)?.[1];
    return {
      texts: (lists.get(text) ?? [text]).map((t) => `follower_helper.${t}`),
      ...(script ? { script } : {}),
      emotion: emotionOf(/\.emotion = (\w+)/.exec(body)?.[1] ?? ''),
      weight: Number(/\.weight = (\d+)/.exec(body)?.[1] ?? 1),
      ...(/\.orFlag = 1/.test(body) ? { any: true as const } : {}),
      conditions: [...body.matchAll(/MATCH_(\w+)\(([^)]*)\)/g)].map((m) => condition(m[1] ?? '', (m[2] ?? '').split(',').map((x) => x.trim()))),
    };
  });

  const messages = Object.fromEntries(FOLLOWER_EMOTIONS.map((e) => {
    const name = e.charAt(0).toUpperCase() + e.slice(1);
    const body = new RegExp(`gFollower${name}Messages\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(messagesFile)?.[1] ?? '';
    const list = [...body.matchAll(/\{(s\w+)(?:\s*,\s*(\w+))?\s*\}/g)].map((m) => ({ text: `follower.${m[1] ?? ''}`, ...(m[2] ? { script: m[2] } : {}) }));
    if (list.length === 0) throw new Error(`gFollower${name}Messages: sin mensajes`);
    const script = new RegExp(`\\[FOLLOWER_EMOTION_${e.toUpperCase()}\\]\\s*=\\s*\\{\\w+,\\s*(\\w+)`).exec(helper)?.[1] ?? 'EventScript_FollowerGeneric';
    const random = Number(new RegExp(`#define FOLLOWER_${e.toUpperCase()}_MESSAGE_COUNT\\s+(\\d+)`).exec(counts)?.[1] ?? 1);
    return [e, { script, random, list }];
  })) as unknown as FollowersConfig['messages'];

  // GetFollowerAction: los mensajes que elige el código, en su orden.
  const action = /void GetFollowerAction\([\s\S]*?\n\}/.exec(movement)?.[0] ?? '';
  const picks = [...action.matchAll(/\{\.emotion = (\w+), \.index = (\d+)\}/g)].map((m) => ({ emotion: emotionOf(m[1] ?? ''), index: Number(m[2]) }));
  if (picks.length !== 6) throw new Error(`GetFollowerAction: se esperaban 6 mensajes especiales y hay ${picks.length}`);
  const gymTypes: Record<string, string> = {};
  let sections: string[] = [];
  for (const m of action.matchAll(/case (MAPSEC_\w+):|multi = (TYPE_\w+);/g)) {
    if (m[1]) sections.push(m[1]);
    else {
      for (const s of sections) gymTypes[s] = lower(m[2] ?? '', 'TYPE_');
      sections = [];
    }
  }

  // FORM_CHANGE_OVERWORLD_WEATHER: están tras OW_FOLLOWERS_WEATHER_FORMS (aquí se leen siempre; los enciende el motor).
  const weatherForms: Record<string, Record<string, string>> = {};
  for (const t of source.read('src/data/pokemon/form_change_tables.h').matchAll(/static const struct FormChange s\w+\[\]\s*=\s*\{([\s\S]*?)\n\};/g)) {
    const forms = [...(t[1] ?? '').matchAll(/FORM_CHANGE_OVERWORLD_WEATHER,\s*(SPECIES_\w+),\s*(WEATHER_\w+)/g)].map((m) => [lower(m[2] ?? '', 'WEATHER_'), speciesId(m[1] ?? '')] as const);
    for (const [, species] of forms) weatherForms[species] = Object.fromEntries(forms);
  }

  const npcSprites: Record<string, FollowersConfig['npcSprites'][string]> = {};
  for (const m of source.read('include/follower_npc_alternate_sprites.h').matchAll(/\{\s*\.normalId = OBJ_EVENT_GFX_(\w+),([\s\S]*?)\}/g)) {
    const gfx = (name: string): string => (new RegExp(`\\.${name} = OBJ_EVENT_GFX_(\\w+)`).exec(m[2] ?? '')?.[1] ?? '').toLowerCase();
    npcSprites[(m[1] ?? '').toLowerCase()] = { mach_bike: gfx('machBikeId'), acro_bike: gfx('acroBikeId'), surf: gfx('surfId'), underwater: gfx('underwaterId') };
  }
  const copy = /static bool32 TryStartFollowerTransformEffect[\s\S]*?\n\}/.exec(movement)?.[0] ?? '';
  const mapSections = (JSON.parse(source.read('src/data/region_map/region_map_sections.json')) as { map_sections: { id: string }[] }).map_sections.map((s) => s.id);
  return {
    localId: id('OBJ_EVENT_ID_FOLLOWER'),
    npcLocalId: id('OBJ_EVENT_ID_NPC_FOLLOWER'),
    script: 'EventScript_Follower',
    hideFlag: 'FLAG_TEMP_HIDE_FOLLOWER',
    // ST_OAM_SIZE_2 (32×32).
    indoorMaxSize: 32,
    messages,
    conditional,
    special: { goodWeather: picks[0]!, veryLowHp: picks[1]!, veryLowHp2: picks[2]!, lowHp: picks[3]!, gymAdvantage: picks[4]!, gymDisadvantage: picks[5]! },
    goodWeather: lower(/GetCurrentWeather\(\) == (WEATHER_\w+)/.exec(action)?.[1] ?? '', 'WEATHER_'),
    gymMusic: [...action.matchAll(/GetCurrentMapMusic\(\) == (MUS_\w+)/g)].map((m) => (m[1] ?? '').toLowerCase()),
    gymTypes,
    mapSections,
    weatherForms,
    copycats: {
      moves: [...copy.matchAll(/\bMOVE_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase()),
      abilities: [...copy.matchAll(/\bABILITY_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase()),
      odds: Number(/& 0xFFFF\) < (\d+)/.exec(copy)?.[1] ?? 0) / 0x10000,
    },
    transformSound: (/PlaySE\((\w+)\)/.exec(copy)?.[1] ?? '').toLowerCase(),
    npcSprites,
  };
};
