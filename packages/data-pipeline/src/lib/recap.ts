import type { RecapConfig, RecapPlace } from '@pokejs/core';
import { cTexts } from './c/texts';
import type { OriginalSource } from './OriginalSource';

/** Lo que hay en una tabla o una función de C, entre sus llaves. */
const body = (code: string, name: string): string => {
  const found = new RegExp(String.raw`\b${name}(?:\[[^\]]*\]\s*=\s*|\([^)]*\)\s*)\{([\s\S]*?)\n\}`).exec(code)?.[1];
  if (found === undefined) throw new Error(`El resumen de la aventura: sin ${name}`);
  return found;
};
/** Las parejas `[CONSTANTE] = nombre` de una tabla. */
const entries = (code: string, name: string): ReadonlyMap<string, string> => new Map([...body(code, name).matchAll(/\[(\w+)\]\s*=\s*(\w+)/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
/** ITEM_TOWN_MAP → town_map. */
const plain = (constant: string, prefix: string): string => constant.replace(prefix, '').toLowerCase();

/** Los sitios de los que se cuenta que se ha salido. Los que están dos veces porque tienen dos puertas dicen lo mismo en las dos. */
const places = (events: string, specials: string, folder: (constant: string) => string): readonly RecapPlace[] => {
  const [names, kinds, texts] = [entries(events, 'sLocationNameTexts'), entries(events, 'sLocationToDepartedTextId'), entries(events, 'sDepartedLocationTexts')];
  const gyms = [...body(events, 'sGymCityMapSecs').matchAll(/MAPSEC_(\w+)/g)].map((m) => `MAP_${m[1] ?? ''}`);
  const found = new Map<string, RecapPlace>();
  for (const [, id = '', inside = '', outside = ''] of body(specials, 'sInsideOutsidePairs').matchAll(/\[(\w+)\]\s*=\s*\{\s*MAP\((\w+)\),\s*MAP\((\w+)\)/g)) {
    const kind = kinds.get(id) ?? '';
    const place: RecapPlace = {
      inside: folder(inside), outside: folder(outside), name: names.get(id) ?? '', text: texts.get(kind) ?? '',
      // Con la medalla de ese gimnasio, solo que se ha salido.
      ...(kind === 'QL_DEPARTED_GYM' ? { when: { flag: `FLAG_BADGE0${gyms.indexOf(outside) + 1}_GET`, text: 'gText_QuestLog_DepartedGym' } } : {}),
      ...(kind === 'QL_DEPARTED_GAME_CORNER' ? { afterSlots: true } : {}),
    };
    found.set(`${place.inside}>${place.outside}`, place);
  }
  return [...found.values()];
};

/**
 * Lo que Rojo Fuego decide del resumen de la aventura (quest_log.c, quest_log_events.c).
 * @param folder El mapa de expansion de una constante del original.
 * @param aliases Los objetos que en expansion se llaman de otra forma (el PAQUETE DE OAK).
 */
export const recapConfig = (original: OriginalSource, folder: (constant: string) => string, aliases: ReadonlyMap<string, string>): RecapConfig => {
  const events = original.read('src/quest_log_events.c');
  const items = body(original.read('src/item.c'), 'TrySetObtainedItemQuestLogEvent');
  const only = new Map([...items.matchAll(/itemId != (ITEM_\w+) \|\| \(gSaveBlock1Ptr->location\.mapGroup == MAP_GROUP\((MAP_\w+)\)/g)].map((m) => [m[1], folder(m[2] ?? '')]));
  return {
    scenes: 4, steps: 32,
    places: places(events, original.read('src/field_specials.c'), folder),
    arrivals: [...body(events, 'sWorldMapFlags').matchAll(/FLAG_\w+/g)].map((m) => m[0]),
    storyItems: [...items.matchAll(/itemId == (ITEM_\w+)/g)].map((m) => ({ item: plain(aliases.get(m[1] ?? '') ?? m[1] ?? '', 'ITEM_'), ...(only.has(m[1]) ? { map: only.get(m[1]) ?? '' } : {}) })),
    quietMaps: [...new Set([...body(events, 'InQuestLogDisabledLocation').matchAll(/MAP_NUM\((MAP_\w+)\)/g)].map((m) => folder(m[1] ?? '')))],
    quietSpecies: [...body(events, 'IsSpeciesFromSpecialEncounter').matchAll(/case (SPECIES_\w+)/g)].map((m) => plain(m[1] ?? '', 'SPECIES_')),
    clearFlag: 'FLAG_SYS_GAME_CLEAR',
    // FLAG_SYS_CAN_LINK_WITH_RS: en expansion, el guion de la Isla Primera pone esta en su lugar.
    itemsFlag: 'FLAG_IS_CHAMPION',
    classes: { leader: 'LEADER', elite: 'ELITE FOUR', champion: 'CHAMPION', story: ['RIVAL', 'BOSS'] },
    fieldMoves: Object.fromEntries(entries(events, 'sUsedFieldMoveTexts')),
    home: folder('MAP_PALLET_TOWN'),
  };
};

/** Las frases del resumen, con los huecos como los escribe el motor. La de Buceo sigue en japonés en el original: Kanto no lo tiene. */
export const recapStrings = (original: OriginalSource): Readonly<Record<string, string>> =>
  Object.fromEntries([...cTexts(original.read('src/data/text/quest_log.h'))].filter(([name]) => name !== 'gText_QuestLog_UsedDive').map(([name, text]) => [name, text.replace(/\{DYNAMIC 0x0?(\d)\}/g, '{DYNAMIC_$1}')]));
