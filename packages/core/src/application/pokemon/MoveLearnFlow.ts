import { feature } from '../../domain/config/Features';
import type { GameConfig } from '../../domain/config/GameConfig';
import { textPages } from '../../shared/Texts';
import { MAX_MOVES, type PokemonData } from '../../domain/pokemon/PokemonInstance';
import type { MoveId } from '../../domain/pokemon/Move';

/** Lo que la ficha en modo olvidar movimiento (pokemon_summary_screen.c, SUMMARY_MODE_SELECT_MOVE) necesita. */
export interface ForgetMoveRequest {
  readonly mon: PokemonData;
  readonly moveId: MoveId;
  /** Movimientos que la ficha no deja elegir ("¡No se pueden olvidar las MO!"). */
  readonly unforgettable: readonly string[];
}

/** Las pantallas donde se pregunta: el cuadro de texto, el sí/no y la ficha para olvidar. */
export interface MoveLearnDialog {
  message(pages: readonly string[]): Promise<void>;
  /** La última página lleva el sí/no. */
  ask(pages: readonly string[]): Promise<boolean>;
  /** Hueco que se olvida (0..3), o MAX_MOVES / -1 si se sale sin elegir. */
  chooseMoveToForget(request: ForgetMoveRequest): Promise<number>;
  /** Efecto de sonido del original ({PLAY_SE SE_BALL_BOUNCE_1} del "¡Puf!"). */
  playSe?(id: string): void;
}

/**
 * Textos de cada sitio: en combate y en la evolución salen los de battle_message.c (BattleScript_AskToLearnMove);
 * en el equipo (MT/MO, Caramelo Raro) los de party_menu.c; 'box' es LearnMove de chooseboxmon.c (Recordador de
 * Movimientos y tutores): los textos del equipo, siempre pregunta si dejar de enseñarlo y "aprendió" con su pausa.
 */
export type MoveLearnStyle = 'battle' | 'party' | 'box';

export interface MoveLearnNames {
  readonly mon: string;
  readonly move: string;
  /** Nombre de cada movimiento que sabe (para "X olvidó Y"). */
  readonly known: readonly string[];
}

export interface MoveLearnOptions {
  readonly style: MoveLearnStyle;
  readonly unforgettable: readonly string[];
  /** P_ASK_MOVE_CONFIRMATION: "¿Dejar de aprenderlo?" antes de renunciar. */
  readonly askStopConfirmation: boolean;
}

/** Lo que dice este juego de olvidar movimientos: los que no se pueden y si se pregunta antes de renunciar. */
export const forgetRules = (config: GameConfig): Pick<MoveLearnOptions, 'unforgettable' | 'askStopConfirmation'> => ({
  unforgettable: feature(config, 'moves.forgetHidden') ? [] : config.unforgettableMoves,
  askStopConfirmation: feature(config, 'moves.confirmStop'),
});

/** Las variables del texto, con el nombre que tienen en combate o fuera de él. */
const vars = (style: MoveLearnStyle, mon: string, move: string): Record<string, string> =>
  style === 'battle' ? { B_BUFF1: mon, B_BUFF2: move } : { STR_VAR_1: mon, STR_VAR_2: move };

/**
 * Pregunta qué movimiento olvidar para aprender uno nuevo cuando ya sabe cuatro, como el original:
 *  - combate (BattleScript_AskToLearnMove): "X quiere aprender Y. / Pero ya sabe cuatro. / ¿Olvidar otro?" →
 *    sí: la ficha; elegido: "Uno… dos… y… ¡ta-da!", "X olvidó Z…", "Y…"; no (o salir de la ficha): con
 *    P_ASK_MOVE_CONFIRMATION, "¿Dejar de aprender Y?" (no → vuelve a empezar), y "X no aprendió Y.";
 *  - equipo (party_menu.c): "X quiere aprender Y… ¿Borrar uno?" → sí: "¿Qué movimiento olvidar?" y la ficha;
 *    elegido: "1, 2 y… ¡Puf! X olvidó Z. Y…"; no: lo mismo que en combate con sus textos.
 * Las MO no se pueden elegir en la ficha (y, si llegara una, se avisa y se vuelve a elegir).
 * Devuelve el hueco a sustituir, o null si no lo aprende. El "¡X aprendió Y!" lo dice quien lo aplica.
 */
export const chooseMoveToReplace = async (
  dialog: MoveLearnDialog,
  request: ForgetMoveRequest,
  names: MoveLearnNames,
  options: MoveLearnOptions,
): Promise<number | null> => {
  const { style } = options;
  const v = vars(style, names.mon, names.move);
  for (;;) {
    const wants = style === 'battle'
      ? (await dialog.message(textPages('STRINGID_TRYTOLEARNMOVE1', v)), await dialog.message(textPages('STRINGID_TRYTOLEARNMOVE2', v)), await dialog.ask(textPages('STRINGID_TRYTOLEARNMOVE3', v)))
      : await dialog.ask(textPages('gText_PkmnNeedsToReplaceMove', v));
    if (wants) {
      if (style !== 'battle') await dialog.message(textPages('gText_WhichMoveToForget'));
      let slot = await dialog.chooseMoveToForget(request);
      // La ficha no deja elegir una MO; por si acaso, se avisa y se vuelve a elegir (yesnoboxlearnmove, estado 6).
      while (slot >= 0 && slot < MAX_MOVES && options.unforgettable.includes(String(request.mon.moves[slot]?.moveId ?? ''))) {
        await dialog.message(textPages(style === 'battle' ? 'STRINGID_HMMOVESCANTBEFORGOTTEN' : 'gText_HMMovesCantBeForgotten2'));
        slot = await dialog.chooseMoveToForget(request);
      }
      if (slot >= 0 && slot < MAX_MOVES && request.mon.moves[slot]) {
        const forgotten = names.known[slot] ?? '';
        dialog.playSe?.('SE_BALL_BOUNCE_1');
        if (style === 'battle') {
          await dialog.message(textPages('STRINGID_123POOF'));
          await dialog.message(textPages('STRINGID_PKMNFORGOTMOVE', { B_BUFF1: names.mon, B_BUFF2: forgotten }));
          await dialog.message(textPages('STRINGID_ANDELLIPSIS'));
        } else {
          await dialog.message(textPages('gText_12PoofForgotMove', { STR_VAR_1: names.mon, STR_VAR_2: forgotten }));
        }
        return slot;
      }
    }
    // StopLearningMovePrompt / yesnoboxstoplearningmove.
    // LearnMove de chooseboxmon.c (Recordador y tutores) siempre lo pregunta (REFUSE_REPLACE_1).
    if (options.askStopConfirmation || style === 'box') {
      const stop = await dialog.ask(textPages(style === 'battle' ? 'STRINGID_STOPLEARNINGMOVE' : 'gText_StopLearningMove2', v));
      if (!stop) continue;
    }
    await dialog.message(textPages(style === 'battle' ? 'STRINGID_DIDNOTLEARNMOVE' : 'gText_MoveNotLearned', v));
    return null;
  }
};

/** Texto de "¡X aprendió Y!" de cada sitio. */
export const learnedMoveText = (style: MoveLearnStyle, mon: string, move: string): string[] =>
  textPages(style === 'battle' ? 'STRINGID_PKMNLEARNEDMOVE' : style === 'box' ? 'gText_PkmnLearnedMove4' : 'gText_PkmnLearnedMove3', vars(style, mon, move));
