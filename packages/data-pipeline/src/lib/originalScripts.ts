import type { OriginalSource } from './OriginalSource';
import { PREVIOUS_VOICE } from '@pokejs/core';

/** Un trozo de guiones del decompilado original y qué etiquetas se toman de él (sin poner, todas). */
export interface OriginalScripts {
  readonly text: string;
  readonly only?: readonly string[];
}

/** Líneas que se añaden a un guion de expansion: detrás (`after`) o delante (`before`) de la primera que contenga eso. */
export interface ScriptAddition {
  readonly label: string;
  readonly after?: string;
  readonly before?: string;
  readonly lines: readonly string[];
}

/** Lo que en el original se llama de otra forma que en expansion. */
const RENAMED: readonly (readonly [RegExp, string])[] = [
  [/^\s*goto_if_questlog .*$/gm, ''],
];

/** Lo que devuelve en el menú del PC el del PROF. OAK: los demás números son los de expansion. */
export const OAK_PC = 4;

/**
 * Los guiones que faltan en expansion: el PC del PROF. OAK, el aviso del PC sin servicio al llegar a la Isla Primera, y las sintonías de Kanto al
 * conseguir objetos (los mensajes son los de expansion).
 */
export const kantoOriginalScripts = (original: OriginalSource): readonly OriginalScripts[] => {
  const read = (file: string): string => RENAMED.reduce((text, [from, to]) => text.replace(from, to), original.read(file));
  return [
    { text: read('data/scripts/pc.inc'), only: ['EventScript_PCDisabled', 'EventScript_AccessProfOaksPC', 'EventScript_ExitOaksPC'] },
    { text: read('data/event_scripts.s'), only: ['Text_AccessedProfOaksPC', 'Text_HavePokedexRated', 'Text_ClosedLinkToProfOaksPC'] },
    { text: read('data/scripts/obtain_item.inc'), only: ['EventScript_PlayFanfareObtainedItem', 'EventScript_PlayFanfareObtainedTMHM'] },
  ];
};

/** Las órdenes que ponen el contexto de la ayuda. */
const helpPlace = (context: string): readonly string[] => [`setvar VAR_0x8004, HELPCONTEXT_${context}`, 'special Script_SetHelpContext'];

/** Lo que se añade a los guiones de expansion para llegar al PC del PROF. OAK y para que la ayuda y el resumen sepan qué pasa. */
export const KANTO_ADDITIONS: readonly ScriptAddition[] = [
  { label: 'EventScript_PC', after: 'lockall', lines: ['goto_if_set FLAG_SYS_PC_STORAGE_DISABLED, EventScript_PCDisabled', ...helpPlace('PC')] },
  { label: 'EventScript_AccessPC', after: 'switch VAR_RESULT', lines: [`case ${OAK_PC}, EventScript_AccessProfOaksPC`] },
  { label: 'EventScript_AccessPokemonStorage', after: 'special ShowPokemonStorageSystemPC', lines: helpPlace('PC') },
  { label: 'EventScript_TurnOffPC', before: 'releaseall', lines: ['special SetHelpContextForMap'] },
  { label: 'EventScript_PalletTown_PlayersHouse_2F_TurnOnPC', after: 'lockall', lines: helpPlace('BEDROOM_PC') },
  { label: 'EventScript_PalletTown_PlayersHouse_2F_ShutDownPC', before: 'releaseall', lines: ['special SetHelpContextForMap'] },
  { label: 'PokedexRating_EventScript_Rate', before: 'specialvar VAR_RESULT, GetFrlgPokedexCount', lines: ['setvar VAR_0x8004, HELPCONTEXT_PC_MISC', 'special BackupHelpContext', 'special Script_SetHelpContext', 'setvar VAR_0x8004, 0'] },
  // El resumen de la aventura cuenta que se ha curado al equipo.
  { label: 'EventScript_PkmnCenterNurse_TakeAndHealPkmn_Frlg', after: 'special HealPlayerParty', lines: ['special SetUsedPkmnCenterQuestLogEvent'] },
  // copyvar VAR_TEXT_COLOR, VAR_PREV_TEXT_COLOR: en expansion esas variables no existen.
  { label: 'EventScript_RestorePrevTextColor', before: 'return', lines: [`textcolor ${PREVIOUS_VOICE}`] },
  { label: 'PokedexRating_EventScript_EndRating', before: 'return', lines: ['special RestoreHelpContext'] },
];

/**
 * Las líneas de un guion con lo añadido.
 * @throws Si el guion no tiene la línea junto a la que va.
 */
export const withAdditions = (label: string, lines: readonly string[], additions: readonly ScriptAddition[]): string[] => {
  const out = [...lines];
  for (const { after, before, lines: added } of additions.filter((a) => a.label === label)) {
    const mark = after ?? before ?? '';
    const at = out.findIndex((line) => line.trim().replace(/\s+/g, ' ').includes(mark));
    if (at < 0) throw new Error(`${label}: sin «${mark}»`);
    out.splice(after === undefined ? at : at + 1, 0, ...added);
  }
  return out;
};

/** Los contextos de la ayuda (HELPCONTEXT_*) por su número. */
export const helpContexts = (original: OriginalSource): ReadonlyMap<string, string> =>
  new Map([...original.read('include/constants/help_system.h').matchAll(/#define\s+(HELPCONTEXT_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', m[2] ?? '0']));
