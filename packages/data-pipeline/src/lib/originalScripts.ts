import type { OriginalSource } from './OriginalSource';

/** Un trozo de guiones del decompilado original y qué etiquetas se toman de él (sin poner, todas). */
export interface OriginalScripts {
  readonly text: string;
  readonly only?: readonly string[];
  /** Con qué nombre se guardan, si aquí se llaman de otra forma. */
  readonly names?: Readonly<Record<string, string>>;
}

/** Lo que en el original se llama de otra forma que en expansion. */
const RENAMED: readonly (readonly [RegExp, string])[] = [
  // Las grabaciones para el resumen de la aventura: las hace el motor.
  [/^\s*goto_if_questlog .*$/gm, ''], [/^\s*special QuestLog_CutRecording\s*$/gm, ''],
  [/\bFLAG_SYS_NOT_SOMEONES_PC\b/g, 'FLAG_SYS_PC_LANETTE'], [/\bSCR_MENU_CANCEL\b/g, 'MULTI_B_PRESSED'],
  [/\bGetPokedexCount\b/g, 'GetFrlgPokedexCount'], [/\bMUS_DEX_RATING\b/g, 'MUS_RG_DEX_RATING'],
];

/**
 * Lo de Kanto que se lee del decompilado original, porque expansion pone lo de Esmeralda en los dos juegos: el PC (con el del PROF. OAK y sus
 * contextos de ayuda), la valoración de la Pokédex, y la sintonía y los mensajes al conseguir objetos.
 */
export const kantoOriginalScripts = (original: OriginalSource): readonly OriginalScripts[] => {
  const read = (file: string): string => RENAMED.reduce((text, [from, to]) => text.replace(from, to), original.read(file));
  const common = read('data/event_scripts.s');
  return [
    { text: read('data/scripts/pc.inc') },
    { text: read('data/text/pc.inc') },
    { text: read('data/scripts/pokedex_rating.inc') },
    { text: common, only: ['Text_AccessedProfOaksPC', 'Text_HavePokedexRated', 'Text_ClosedLinkToProfOaksPC'] },
    { text: read('data/scripts/obtain_item.inc'), only: ['EventScript_PlayFanfareObtainedItem', 'EventScript_PlayFanfareObtainedTMHM'] },
    { text: read('data/text/obtain_item.inc'), only: ['Text_PutItemAway'], names: { Text_PutItemAway: 'gText_PutItemInPocket' } },
    // Aquí el objeto va en STR_VAR_1 y su movimiento en STR_VAR_2.
    {
      text: common.replace(/Text_FoundTMHMContainsMove::[\s\S]*?\$"/, (t) => t.replace(/\{STR_VAR_(\d)\}/g, (_, n: string) => `{STR_VAR_${n === '1' ? 2 : 1}}`)),
      only: ['Text_FoundTMHMContainsMove'], names: { Text_FoundTMHMContainsMove: 'gText_PlayerFoundOneTMHM' },
    },
  ];
};

/** Los contextos de la ayuda (HELPCONTEXT_*) por su número. */
export const helpContexts = (original: OriginalSource): ReadonlyMap<string, string> =>
  new Map([...original.read('include/constants/help_system.h').matchAll(/#define\s+(HELPCONTEXT_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', m[2] ?? '0']));
