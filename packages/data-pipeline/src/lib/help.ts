import type { HelpCondition, HelpConfig, HelpData, HelpMapRule, HelpPlace, HelpTopic } from '@pokejs/core';
import { cTexts, incTexts } from './c/texts';
import type { OriginalSource } from './OriginalSource';

/** Cómo llama el motor a los sitios de help_system.h; los que no están aquí son de sus mapas y se quedan con su nombre. */
const PLACES: Readonly<Record<string, HelpPlace>> = {
  TITLE_SCREEN: 'title', NEW_GAME: 'new_game', NAMING_SCREEN: 'naming', POKEDEX: 'pokedex', PARTY_MENU: 'party', POKEMON_INFO: 'summary.info', POKEMON_SKILLS: 'summary.skills', POKEMON_MOVES: 'summary.moves',
  BAG: 'bag', TRAINER_CARD_FRONT: 'trainer_card.front', TRAINER_CARD_BACK: 'trainer_card.back', SAVE: 'save', OPTIONS: 'options',
  WILD_BATTLE: 'battle.wild', TRAINER_BATTLE_SINGLE: 'battle.trainer', TRAINER_BATTLE_DOUBLE: 'battle.double', SAFARI_BATTLE: 'battle.safari',
  PC: 'pc', BILLS_PC: 'pc.pokemon', PLAYERS_PC_ITEMS: 'pc.items', PLAYERS_PC_MAILBOX: 'pc.mail', PC_MISC: 'pc.misc', BEDROOM_PC: 'pc.bedroom', BEDROOM_PC_ITEMS: 'pc.bedroom_items', BEDROOM_PC_MAILBOX: 'pc.bedroom_mail',
};
/** El sitio de una constante HELPCONTEXT_*. */
const placeOf = (context: string): string => PLACES[context.replace(/^HELPCONTEXT_/, '')] ?? context.replace(/^HELPCONTEXT_/, '').toLowerCase();

/** Los temas: sus tablas de preguntas y respuestas, y su columna en sHelpSystemSubmenuItemLists. */
const TOPICS: Readonly<Record<string, { readonly questions: string; readonly answers: string; readonly column: number }>> = {
  WHAT_TO_DO: { questions: 'sHelpSystemSpecializedQuestionTextPtrs', answers: 'sHelpSystemSpecializedAnswerTextPtrs', column: 0 },
  HOW_TO_DO: { questions: 'sHelpSystemMenuTopicTextPtrs', answers: 'sHelpSystemHowToUseMenuTextPtrs', column: 1 },
  TERMS: { questions: 'sHelpSystemTermTextPtrs', answers: 'sHelpSystemTermDefinitionsTextPtrs', column: 2 },
  ABOUT_GAME: { questions: 'sHelpSystemGeneralTopicTextPtrs', answers: 'sHelpSystemGeneralTopicDescriptionTextPtrs', column: 3 },
  TYPE_MATCHUP: { questions: 'sHelpSystemTypeMatchupTextPtrs', answers: 'sHelpSystemTypeMatchupDescriptionTextPtrs', column: 4 },
};

/** Una pregunta tal como la da el original: su constante (o su número) y los nombres de sus dos textos. */
interface EntrySource { readonly id: string; readonly question: string; readonly answer: string }
interface TopicSource { readonly id: string; readonly column: number; readonly entries: ReadonlyMap<string, EntrySource> }

/** El código de la ayuda. */
const code = (original: OriginalSource): string => original.read('src/help_system.c');
/** Lo que hay entre las llaves de una tabla o una función. */
const body = (text: string, start: RegExp): string => new RegExp(String.raw`${start.source}[^\n]*\n?\{([\s\S]*?)\n\}`).exec(text)?.[1] ?? '';
/** Lo que hay en una tabla. */
const table = (text: string, name: string): string => body(text, new RegExp(String.raw`\b${name}\[[^\]]*\]\s*=\s*`));
/** Los nombres de un trozo de código. */
const words = (text: string, pattern: RegExp): string[] => [...text.matchAll(pattern)].map((m) => m[1] ?? m[0]);
/** Help_Text_OwnMoveDark → own_move_dark. */
const snake = (label: string): string => label.replace(/^Help_Text_/, '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();

/** Los temas del original, en el orden en que salen (sHelpSystemContextTopicOrder). */
const topicSources = (text: string): readonly TopicSource[] =>
  words(table(text, 'sHelpSystemContextTopicOrder'), /TOPIC_(\w+)/g).filter((t) => t in TOPICS).map((topic) => {
    const { questions, answers, column } = TOPICS[topic]!;
    const pointers = (name: string): ReadonlyMap<string, string> => new Map([...table(text, name).matchAll(/\[(\w+)\]\s*=\s*(Help_Text_\w+)/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
    const answerOf = pointers(answers);
    return {
      id: topic.toLowerCase(), column,
      // Las de los tipos no tienen constante, solo un número: se llaman como su texto.
      entries: new Map([...pointers(questions)].map(([constant, question]) => [constant, { id: /^\d/.test(constant) ? snake(question) : constant.replace(/^HELP_(TERM_)?/, '').toLowerCase(), question, answer: answerOf.get(constant) ?? '' }])),
    };
  });

/** Las preguntas de una lista (`sTerms_Bag[]`), hasta HELP_END. */
const listed = (text: string, name: string, topic: TopicSource): readonly string[] =>
  words(body(text, new RegExp(String.raw`\b${name}\[\]\s*=\s*`)), /\bHELP_\w+/g).filter((c) => c !== 'HELP_END')
    .flatMap((c) => (c === 'HELP_TYPE_MATCHUPS' ? [...topic.entries.keys()] : [c]));

/** Cuándo sale cada pregunta de un tema (el `switch` de IsHelpSystemSubmenuEnabled) y si salen las que no nombra. */
const conditions = (text: string, topic: string): { readonly of: ReadonlyMap<string, HelpCondition>; readonly others: boolean } => {
  const all = body(text, /static bool8 IsHelpSystemSubmenuEnabled\(u8 id\)/);
  const block = new RegExp(String.raw`topic == TOPIC_${topic}\)\n {4}\{([\s\S]*?)\n {4}\}`).exec(all)?.[1] ?? '';
  const machines = words(body(text, /static bool8 HasGottenAtLeastOneHM\(void\)/), /FLAG_\w+/g);
  const of = new Map<string, HelpCondition>();
  for (const m of block.matchAll(/((?:\s*case HELP_\w+:)+)([\s\S]*?)(?=\n {8}case |\n {8}\})/g)) {
    const [, cases = '', test = ''] = m;
    const flag = /return FlagGet\((FLAG_\w+)\)/.exec(test)?.[1];
    const item = /CheckBagHasItem\(ITEM_(\w+)/.exec(test)?.[1];
    const caught = /GetKantoPokedexCount\(1\) > (\d+)/.exec(test)?.[1];
    const condition: HelpCondition = flag ? { flags: [flag] } : item ? { item: item.toLowerCase() } : caught ? { caught: Number(caught) + 1 } : test.includes('HasGottenAtLeastOneHM') ? { flags: machines } : {};
    for (const constant of words(cases, /HELP_\w+/g)) of.set(constant, condition);
  }
  // Lo que se responde al salir del `switch`.
  return { of, others: /return TRUE;\s*$/.test(block) || block.trim() === 'return TRUE;' };
};

/** Qué sitio es cada mapa (SetHelpContextForMap y sus listas), en su orden. */
const mapRules = (original: OriginalSource, text: string, folder: (constant: string) => string): readonly HelpMapRule[] => {
  const groups = JSON.parse(original.read('data/maps/map_groups.json')) as { group_order: string[] } & Record<string, string[]>;
  const constants = (list: string): string[] => words(list, /\bMAP_(?!GROUP|NUM|UNDEFINED)\w+/g);
  const folders = (list: string): string[] => [...new Set(constants(list).map(folder))];
  // sDungeonMaps: desde ese mapa, los siguientes de su grupo.
  const names = groups.group_order.map((g) => groups[g] ?? []);
  const ids = new Map<string, string>();
  const idOf = (name: string): string => {
    const id = ids.get(name) ?? (JSON.parse(original.read(`data/maps/${name}/map.json`)) as { id: string }).id;
    ids.set(name, id);
    return id;
  };
  const dungeons = [...table(text, 'sDungeonMaps\\[\\]').matchAll(/MAP_NUM\((MAP_\w+)\),\s*(\d+)/g)].map((m) => {
    const group = names.find((g) => g.some((name) => idOf(name) === m[1])) ?? [];
    const first = group.findIndex((name) => idOf(name) === m[1]);
    return group.slice(first, first + Number(m[2])).map((name) => folder(idOf(name)));
  });
  // Una de ellas, solo desde que se abre.
  const special = /i != (\d+)[^|]*\|\| FlagGet\((FLAG_\w+)\)/.exec(text);
  const later = Number(special?.[1] ?? -1);
  const macro = (name: string): string => new RegExp(String.raw`#define ${name}\b([\s\S]*?)\n\s*\n`).exec(text)?.[1] ?? '';
  return [
    { place: 'surfing', surfing: true },
    { place: 'dungeon', maps: dungeons.filter((_, i) => i !== later).flat() },
    ...(special ? [{ place: 'dungeon', maps: dungeons[later] ?? [], flag: special[2] ?? '' }] : []),
    { place: 'players_house', indoors: true, maps: folders(macro('IN_PLAYERS_HOUSE')) },
    { place: 'oaks_lab', indoors: true, maps: folders(macro('IN_OAKS_LAB')) },
    { place: 'pokecenter', indoors: true, maps: folders(body(original.read('src/save_location.c'), /sSaveLocationPokeCenterList\[\]\s*=\s*/)) },
    { place: 'mart', indoors: true, maps: folders(table(text, 'sMartMaps')) },
    { place: 'gym', indoors: true, maps: folders(table(text, 'sGymMaps')) },
    { place: 'indoors', indoors: true },
    { place: 'overworld' },
  ];
};

/**
 * La ayuda de Rojo Fuego (help_system.c): sus temas, cuándo sale cada pregunta, cuáles tiene cada sitio y qué sitio es cada mapa.
 * @param folder El mapa de una constante del original.
 */
export const helpData = (original: OriginalSource, folder: (constant: string) => string): HelpData => {
  const text = code(original);
  const sources = topicSources(text);
  const places: Record<string, Record<string, readonly string[]>> = {};
  const allowed = new Map(sources.map((t) => [t.id, conditions(text, t.id.toUpperCase())]));
  const shown = (topic: TopicSource, constants: readonly string[]): string[] =>
    constants.filter((c) => allowed.get(topic.id)?.of.has(c) || allowed.get(topic.id)?.others).map((c) => topic.entries.get(c)?.id ?? '').filter(Boolean);
  for (const m of table(text, 'sHelpSystemSubmenuItemLists').matchAll(/^\s*(.+?),?\s*\/\/ (HELPCONTEXT_\w+)/gm)) {
    const lists = (m[1] ?? '').split(',').map((s) => s.trim());
    const topics = sources.filter((t) => lists[t.column] && lists[t.column] !== 'NULL').map((t) => [t.id, shown(t, listed(text, lists[t.column]!, t))] as const);
    if (topics.length > 0) places[placeOf(m[2] ?? '')] = Object.fromEntries(topics);
  }
  const basics = /FlagGet\((FLAG_\w+)\) == TRUE && gHelpSystemState\.topic == TOPIC_(\w+)/.exec(text);
  const topics = sources.map((t): HelpTopic => ({
    id: t.id,
    // Solo las que piden algo: las demás salen siempre.
    entries: Object.fromEntries([...(allowed.get(t.id)?.of ?? [])].filter(([, c]) => Object.keys(c).length > 0).map(([constant, c]) => [t.entries.get(constant)?.id ?? constant, c])),
    ...(basics?.[2]?.toLowerCase() === t.id ? { basics: { flag: basics[1] ?? '', entries: listed(text, 'sTerms_Basic', t).map((c) => t.entries.get(c)?.id ?? '') } } : {}),
  }));
  return { topics, places, maps: mapRules(original, text, folder) };
};

/** Cómo se abre y se cierra (help_system_util.c), y los sitios que ponen los guiones por su número. */
export const helpConfig = (original: OriginalSource): HelpConfig => {
  const text = code(original);
  const util = original.read('src/help_system_util.c');
  const sound = (constant: string): string => (new RegExp(String.raw`PlaySE\((SE_HELP_${constant})\)`).exec(util)?.[1] ?? '').toLowerCase().replace(/^se_/, 'se_rg_');
  const numbers = [...original.read('include/constants/help_system.h').matchAll(/#define\s+(HELPCONTEXT_\w+)\s+(\d+)/g)].filter((m) => m[1] !== 'HELPCONTEXT_COUNT').sort((a, b) => Number(a[2]) - Number(b[2]));
  return {
    seenFlag: /FlagSet\((FLAG_\w+)\)/.exec(body(text, /bool8 HelpSystem_UpdateHasntSeenIntro\(void\)/))?.[1] ?? '',
    sounds: { open: sound('OPEN'), close: sound('CLOSE'), error: sound('ERROR') },
    scriptPlaces: numbers.map((m) => placeOf(m[1] ?? '')),
    keptInBattle: words(body(text, /void SetHelpContext\(u8 contextId\)/), /contextId == (HELPCONTEXT_\w+)/g).map((c) => placeOf(c) as HelpPlace),
    // FLAG_SYS_NOT_SOMEONES_PC, que en expansion se llama como en Esmeralda (originalScripts).
    someoneFlag: 'FLAG_SYS_PC_LANETTE',
  };
};

/** Cómo llama el motor a cada opción del menú START (STARTMENU_*). */
const START_ENTRIES: Readonly<Record<string, string>> = { POKEDEX: 'pokedex', POKEMON: 'pokemon', BAG: 'bag', PLAYER: 'player', SAVE: 'save', OPTION: 'options', EXIT: 'exit', RETIRE: 'retire' };

/** Lo que se dice de cada opción del menú START en la barra de abajo (sStartMenuDescPointers, por su orden). */
export const startMenuNotes = (original: OriginalSource): Readonly<Record<string, string>> => {
  const text = original.read('src/start_menu.c');
  const order = words(/enum StartMenuOption\s*\{([\s\S]*?)\};/.exec(text)?.[1] ?? '', /STARTMENU_(\w+)/g);
  const notes = words(/sStartMenuDescPointers\[\]\s*=\s*\{([\s\S]*?)\};/.exec(text)?.[1] ?? '', /g\w+/g);
  return Object.fromEntries(order.flatMap((option, i) => (START_ENTRIES[option] && notes[i] ? [[START_ENTRIES[option], notes[i]] as const] : [])));
};

/** Los símbolos que en expansion se llaman de otra forma, y los saltos de página, que aquí son de línea. */
const clean = (text: string): string => text.replace(/\{(LEFT|RIGHT)_PAREN\}/g, '{ROUND_$1_PAREN}').replace(/\\[lp]/g, '\n');

/** Los textos de la ayuda, con el nombre que les da el motor. */
export const helpStrings = (original: OriginalSource): Readonly<Record<string, string>> => {
  const text = code(original);
  const help = incTexts(original.read('data/text/help_system.inc'));
  const own = cTexts(original.read('src/strings.c'));
  const of = (label: string | undefined): string => clean(help.get(label ?? '') ?? own.get(label ?? '') ?? '');
  const pointers = (name: string): ReadonlyMap<string, string> => new Map([...table(text, name).matchAll(/\[TOPIC_(\w+)\]\s*=\s*(\w+)/g)].map((m) => [(m[1] ?? '').toLowerCase(), m[2] ?? '']));
  const [titles, about] = [pointers('sHelpSystemTopicPtrs'), pointers('sHelpSystemTopicMouseoverDescriptionPtrs')];
  const out: Record<string, string> = {
    'help.title': of('gString_Help'), 'help.greeting': of('Help_Text_Greetings'), 'help.cancel': of('Help_Text_Cancel'),
    'help.someone': of('gString_Someone'), 'help.someone.known': of('gString_Bill'),
    'help.controls.greeting': of('gText_HelpSystemControls_A_Next'), 'help.controls.topics': of('gText_HelpSystemControls_PickOkEnd'),
    'help.controls.entries': of('gText_HelpSystemControls_PickOkCancel'), 'help.controls.answer': of('gText_HelpSystemControls_AorBtoCancel'),
  };
  for (const [id, label] of titles) {
    out[`help.${id}`] = of(label);
    out[`help.${id}.about`] = of(about.get(id));
  }
  for (const topic of topicSources(text)) {
    for (const { id, question, answer } of topic.entries.values()) {
      out[`help.${topic.id}.${id}`] = of(question);
      out[`help.${topic.id}.${id}.answer`] = of(answer);
    }
  }
  return out;
};
