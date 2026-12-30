/** Los guiones de Torbellino y Golpe Cabeza (scr_seq_0146.s): los que lanza el motor ante un remolino o un árbol de los que se sacuden. */
import type { ScriptCommand } from '@pokejs/core';
import { namedScript, textLabel } from './refs';
import type { AnyLabel } from './scripts';

/** Cómo se llaman aquí, y la orden que suelta lo que cae del árbol. */
export const FIELD_SCRIPTS = { whirlpool: 'EventScript_UseWhirlpool', headbutt: 'EventScript_UseHeadbutt', fall: 'TryHeadbuttEncounter', voice: 'EventScript_UseChatter' } as const;
/** El fichero donde Chatot aprende a decir algo, y el banco y el número del texto que en DS dice de tocar la pantalla. */
export const VOICE_BANK = '0165';
export const VOICE_TEXT = textLabel('0268', 1);

/** El banco de los textos de los movimientos de campo. */
const TEXTS = '0211';
/** Lo que devuelve `checkfieldmove` cuando nadie sabe el movimiento o falta la medalla. */
const NOBODY = 6;

/** Una orden de guion del motor. */
const cmd = (op: string, ...args: (string | number)[]): ScriptCommand => ({ op, args }) as ScriptCommand;

/**
 * Un movimiento de campo que se ofrece al mirar algo: sin quien lo use, solo se describe; si no, se pregunta y se hace.
 * @param texts Los números de sus textos: la pregunta, el aviso de que se ha usado y la descripción.
 * @param after Lo que pasa cuando acaba el efecto.
 */
const offered = (name: string, move: string, effect: string, texts: readonly [ask: number, used: number, look: number], after: readonly ScriptCommand[] = []): Record<string, AnyLabel> => {
  const [ask, used, look] = texts.map((n) => textLabel(TEXTS, n)) as [string, string, string];
  const [cannot, end] = [`${name}_Cannot`, `${name}_End`];
  return {
    [name]: {
      kind: 'script', commands: [
        // ¿Quién lo sabe? Su puesto en el equipo queda en VAR_RESULT y su nombre, en el primer hueco del texto.
        cmd('lockall'), cmd('checkfieldmove', move, 1), cmd('goto_if_eq', 'VAR_RESULT', NOBODY, cannot),
        cmd('bufferpartymonnick', 'STR_VAR_1', 'VAR_RESULT'), cmd('setfieldeffectargument', 0, 'VAR_RESULT'),
        // La pregunta; con NO no pasa nada.
        cmd('msgbox', ask, 'MSGBOX_YESNO'), cmd('goto_if_eq', 'VAR_RESULT', 'NO', end),
        // «… usó …» y el efecto; el guion espera a que acabe.
        cmd('msgbox', used, 'MSGBOX_DEFAULT'), cmd('closemessage'), cmd('dofieldeffect', effect), cmd('waitstate'), ...after, cmd('goto', end),
      ],
    },
    [cannot]: { kind: 'script', commands: [cmd('msgbox', look, 'MSGBOX_DEFAULT'), cmd('goto', end)] },
    [end]: { kind: 'script', commands: [cmd('releaseall'), cmd('end')] },
  };
};

/** Los guiones, con sus nombres. Tras el cabezazo puede caer un Pokémon. */
export const fieldMoveScripts = (): Record<string, AnyLabel> => ({
  ...offered(FIELD_SCRIPTS.whirlpool, 'FIELD_MOVE_WHIRLPOOL', 'FLDEFF_USE_WHIRLPOOL', [29, 30, 31]),
  ...offered(FIELD_SCRIPTS.headbutt, 'FIELD_MOVE_HEADBUTT', 'FLDEFF_SHAKE_TREE', [32, 33, 34], [cmd('special', FIELD_SCRIPTS.fall)]),
  // Cháchara: el del original, con el puesto de quien lo usa donde lo busca.
  [FIELD_SCRIPTS.voice]: { kind: 'script', commands: [cmd('copyvar', 'VAR_0x8000', 'VAR_0x8004'), cmd('goto', namedScript(VOICE_BANK, '000'))] },
});
