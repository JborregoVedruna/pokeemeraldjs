import type { DemoBag, DemoScript, DemoStep, Lesson, LessonsConfig } from '@pokejs/core';
import { cTexts, incTexts } from './c/texts';
import { plain, pokedudeBattles, type PokedudeMenus } from './demoBattles';
import type { OriginalSource } from './OriginalSource';
import type { SourceContext } from './SourceContext';
import { exportedMachines } from './machines';

/** Los programas del Poké Tele, en el orden de su lista (teachy_tv.h): el nombre de cada uno en los textos y si pide el Tubo MT-MO. */
const SHOWS = [
  { id: 'battle', title: 'TeachBattle', script: 'Battle' }, { id: 'status', title: 'StatusProblems', script: 'Status' }, { id: 'matchups', title: 'TypeMatchups', script: 'Matchups' },
  { id: 'catching', title: 'CatchPkmn', script: 'Catching' }, { id: 'tms', title: 'AboutTMs', script: 'TMs' }, { id: 'register', title: 'RegisterItem', script: 'Register' },
] as const;

/** Las veces que se repite un botón. */
const times = (n: number, step: DemoStep): DemoStep[] => Array<DemoStep>(n).fill(step);
/** POKEDUDE_INPUT_DELAY: lo que tarda en cada paso de la mochila y del Tubo MT-MO. */
const EVERY = 102;
/** Lo que se oscurece el Tubo MT-MO (BeginNormalPaletteFade(…, 6)) y lo que se queda a la luz: el tipo y lo demás de cada MT y, luego, también su descripción. */
const DIM = 6 / 16;
const INFO = { x: 4, y: 101, width: 91, height: 56 };
const DESCRIPTION = { x: 0, y: 96, width: 240, height: 64 };

/** Los guiones de la mochila (Task_Bag_TeachyTv*, Task_Pokedude_Run) con los bolsillos de la de expansion: OBJETOS, BOLAS y CLAVE. */
const BAG_SCRIPTS: Readonly<Record<'tms' | 'register', DemoScript>> = {
  // A OBJETOS CLAVE, el Tubo MT-MO, ABRIR; dentro, recorre las MT dos veces.
  tms: {
    every: EVERY, steps: [
      'left', 'down', 'a', 'a', { shade: DIM, light: INFO }, ...times(3, 'down'), ...times(3, 'up'), { say: 'lesson.tms.types' },
      { shade: DIM, light: DESCRIPTION }, ...times(3, 'down'), ...times(3, 'up'), { shade: DIM, light: INFO }, { say: 'lesson.tms.description' },
    ],
  },
  // A OBJETOS CLAVE, el Poké Tele, REGISTRAR (a la derecha de USAR) y CERRAR.
  register: { every: EVERY, steps: ['left', 'a', 'right', 'a', 'down', 'down', 'a'] },
};

/** La mochila y el equipo durante los combates (Task_Bag_TeachyTvStatus, _Catching, Task_PartyMenu_Pokedude*). */
const MENUS: PokedudeMenus = {
  item: { item: 'antidote', bag: { every: EVERY, steps: ['down', 'a', 'a'] }, party: { every: 80, steps: ['a'] } },
  throw: { ball: 'poke_ball', bag: { every: EVERY, steps: ['right', 'down', 'down', 'up', 'up', 'a', 'a'] } },
  party: { every: 80, steps: ['right', 'a', 'a'] },
};

/** Los `AddBagItem` de una función: lo que lleva quien enseña. */
const added = (code: string, fn: string): { item: string; quantity: number }[] =>
  [...(new RegExp(String.raw`void ${fn}\([^)]*\)\s*\{([\s\S]*?)\n\}`).exec(code)?.[1] ?? '').matchAll(/AddBagItem\((ITEM_\w+), (\d+)\)/g)].map((m) => ({ item: m[1] ?? '', quantity: Number(m[2]) }));

/** La mochila que se enseña (InitPokedudeBag) y, en el Tubo, sus MT (Pokedude_InitTMCase), que en expansion se llaman como su movimiento. */
export const pokedudeBag = (original: OriginalSource, source: SourceContext): DemoBag => {
  const machines = [...exportedMachines(source.root).keys()].filter((id) => id.startsWith('ITEM_TM_'));
  const all = added(original.read('src/item_menu.c'), 'InitPokedudeBag').map((s) => ({ ...s, item: plain(s.item, 'ITEM_') }));
  const pocketOf = (item: string): 'poke_balls' | 'key_items' | 'items' => (item.endsWith('_ball') ? 'poke_balls' : ['teachy_tv', 'tm_case'].includes(item) ? 'key_items' : 'items');
  const pocket = (name: string): typeof all => all.filter((s) => pocketOf(s.item) === name);
  return {
    items: pocket('items'), poke_balls: pocket('poke_balls'), key_items: pocket('key_items'),
    tm_hm: added(original.read('src/tm_case.c'), 'Pokedude_InitTMCase').map((s) => ({ ...s, item: plain(machines[Number(s.item.replace('ITEM_TM', '')) - 1], 'ITEM_') })),
  };
};

/** El nombre de un comentario: Pokedude_Text_LetMeThrowBall → lesson.say.let_me_throw_ball. */
const comment = (label: string): string => `lesson.say.${label.replace(/^Pokedude_Text_/, '').replace(/([a-z])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase()}`;

/** El Poké Tele (teachy_tv.c): sus seis programas. */
export const lessonsConfig = (original: OriginalSource, source: SourceContext): LessonsConfig => {
  const bag = pokedudeBag(original, source);
  const battles = pokedudeBattles(original.read('src/battle_controller_pokedude.c'), MENUS, bag, comment);
  return {
    lessons: SHOWS.map(({ id }): Lesson => {
      const battle = battles.get(id);
      const texts = { title: `lesson.${id}.title`, before: `lesson.${id}.before`, after: `lesson.${id}.after` };
      if (battle) return { ...texts, demo: { kind: 'battle', battle } };
      return { ...texts, needs: 'tm_case', demo: { kind: 'bag', bag, script: BAG_SCRIPTS[id as keyof typeof BAG_SCRIPTS] } };
    }),
    greeting: 'lesson.greeting', cancel: 'lesson.cancel', music: { list: 'mus_rg_teachy_tv_menu', lesson: 'mus_rg_follow_me' },
  };
};

/** Los textos del Poké Tele con el nombre que les da el motor (`lesson.<programa>.title`, `.before` y `.after`, `lesson.say.<comentario>`…). */
export const lessonsStrings = (original: OriginalSource): Readonly<Record<string, string>> => {
  const texts = cTexts(original.read('src/data/text/teachy_tv.h'));
  const of = (name: string): string => texts.get(name) ?? '';
  const out: Record<string, string> = {
    // El saludo acaba en «\p»: detrás va lo de cada programa.
    'lesson.greeting': of('gTeachyTvText_PokedudeSaysHello').replace(/\\p$/, ''), 'lesson.cancel': of('gTeachyTvString_Cancel'),
    'lesson.tms.types': of('gPokedudeText_TMTypes'), 'lesson.tms.description': of('gPokedudeText_ReadTMDescription'),
    'lesson.used_item': cTexts(original.read('src/battle_message.c')).get('sText_PokedudeUsedItem') ?? '',
  };
  for (const { id, title, script } of SHOWS) {
    out[`lesson.${id}.title`] = of(`gTeachyTvString_${title}`);
    out[`lesson.${id}.before`] = of(`gTeachyTvText_${script}Script1`);
    out[`lesson.${id}.after`] = of(`gTeachyTvText_${script}Script2`);
  }
  for (const [label, text] of incTexts(original.read('data/text/pokedude.inc'))) out[comment(label)] = text;
  return out;
};
