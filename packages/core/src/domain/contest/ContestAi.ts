import type { ContestGame } from './ContestEngine';

/** data/contest_ai_scripts.s exportado (contest.json > ai). */
export interface ContestAiScripts {
  /** gContestAI_ScriptsTable: la etiqueta de cada bit de CONTEST_AI_*. */
  readonly table: readonly string[];
  readonly labels: Readonly<Record<string, number>>;
  readonly commands: readonly { readonly op: string; readonly args: readonly (string | number)[] }[];
}

/** contest.json: efectos, rivales, ganadores de inicio y la IA. */
export interface ContestJson {
  readonly effects: Readonly<Record<string, { readonly type: string; readonly appeal: number; readonly jam: number; readonly fn: string }>>;
  readonly opponents: readonly {
    readonly id: string;
    readonly filter: string;
    readonly species: string;
    readonly nickname: string;
    readonly trainerName: string;
    readonly trainerGfx: number;
    readonly aiFlags: readonly string[];
    readonly rank: string;
    readonly categories: readonly string[];
    readonly moves: readonly string[];
    readonly condition: { readonly cool: number; readonly beauty: number; readonly cute: number; readonly smart: number; readonly tough: number; readonly sheen: number };
  }[];
  readonly defaultWinners: readonly { readonly species: string; readonly category: string; readonly monName: string; readonly trainerName: string; readonly rank: string }[];
  readonly ai: ContestAiScripts;
}

/** El orden de los bits de CONTEST_AI_* (CHECK_BAD_MOVE = bit 0…). */
export const CONTEST_AI_FLAGS = ['check_bad_move', 'check_combo', 'check_boring', 'check_excitement', 'check_order', 'check_good_move', 'erratic'] as const;

/**
 * La IA de los rivales (contest_ai.c): cada script de sus flags puntúa cada movimiento (empiezan en 100, entre 0 y
 * 255) y se elige al azar uno de los de más puntuación (ContestAI_GetActionToUse). Con BUGFIX y UBFIX, como el
 * decompilado configurado: if_random_less_than compara con su número e if_user_doesnt_have_move con el efecto.
 */
export const chooseContestMove = (game: ContestGame, contestant: number, scripts: ContestAiScripts, random: { nextInt(n: number): number }): number => {
  const mon = game.contestants[contestant];
  if (!mon) return 0;
  const moves = mon.moves;
  const scores = [100, 100, 100, 100];
  const me = game.status[contestant]!;
  const byTurn = (turn: number): number => {
    for (let i = 0; i < 4; i++) if (game.appealTurnOf(i) === turn) return i;
    return 4;
  };
  for (let bit = 0; bit < CONTEST_AI_FLAGS.length; bit++) {
    if (!mon.aiFlags.includes(CONTEST_AI_FLAGS[bit]!)) continue;
    const start = scripts.labels[scripts.table[bit] ?? ''];
    if (start === undefined) continue;
    for (let m = 0; m < 4; m++) {
      const move = moves[m] ?? null;
      if (!move) {
        scores[m] = 0;
        continue;
      }
      const info = game.moveInfo(move);
      const effect = game.moveEffect(move);
      const stack: number[] = [];
      let pc = start;
      for (let guard = 0; guard < 10000; guard++) {
        const cmd = scripts.commands[pc];
        if (!cmd) break;
        const a = cmd.args;
        const target = (k: number): number => scripts.labels[String(a[k])] ?? pc + 1;
        const jumpIf = (cond: boolean, k: number): void => {
          pc = cond ? target(k) : pc + 1;
        };
        const cmp = (op: string, value: number, against: number): boolean =>
          op.endsWith('_not_eq') ? value !== against : op.endsWith('_eq') ? value === against : op.endsWith('_less_than') ? value < against : value > against;
        const op = cmd.op;
        if (op === 'end') {
          const back = stack.pop();
          if (back === undefined) break;
          pc = back;
          continue;
        }
        if (op === 'score') {
          scores[m] = Math.max(0, Math.min(255, scores[m]! + Number(a[0])));
          pc++;
          continue;
        }
        if (op === 'goto') {
          pc = target(0);
          continue;
        }
        if (op === 'call') {
          stack.push(pc + 1);
          pc = target(0);
          continue;
        }
        if (op === 'if_random_less_than') {
          jumpIf((random.nextInt(65536) & 0xff) < Number(a[0]), 1);
          continue;
        }
        if (op === 'if_last_appeal' || op === 'if_not_last_appeal') {
          jumpIf((game.appealNumber === 4) === (op === 'if_last_appeal'), 0);
          continue;
        }
        if (op === 'if_most_appealing_move') {
          const appeal = effect?.appeal ?? 0;
          jumpIf(moves.every((x) => !x || appeal >= (game.moveEffect(x)?.appeal ?? 0)), 0);
          continue;
        }
        if (op === 'if_can_participate' || op === 'if_cannot_participate') {
          const i = byTurn(Number(a[0]));
          const can = i < 4 && game.canUseTurn(i);
          jumpIf(can === (op === 'if_can_participate'), 1);
          continue;
        }
        if (op === 'if_used_combo_starter' || op === 'if_not_used_combo_starter') {
          const i = byTurn(Number(a[0]));
          const s = game.status[i];
          const used = !!s && game.canCombo(i) && !!game.moveInfo(s.prevMove)?.comboStarter;
          jumpIf(used === (op === 'if_used_combo_starter'), 1);
          continue;
        }
        if (op === 'if_not_completed_combo') {
          const s = game.status[byTurn(Number(a[0]))];
          jumpIf(!s?.completedComboFlag, 1);
          continue;
        }
        if (op === 'if_would_finish_combo') {
          jumpIf(!!me.prevMove && game.isCombo(me.prevMove, move), 0);
          continue;
        }
        if (op === 'if_not_combo_starter') {
          jumpIf(!moves.some((x) => !!x && game.isCombo(move, x)), 0);
          continue;
        }
        if (op === 'if_not_combo_finisher') {
          jumpIf(!moves.some((x) => !!x && game.isCombo(x, move)), 0);
          continue;
        }
        if (op === 'if_user_has_exciting_move') {
          jumpIf(moves.some((x) => !!x && excitementOf(game, x) === 1), 0);
          continue;
        }
        if (op === 'if_user_doesnt_have_move') {
          jumpIf(!moves.some((x) => !!x && game.moveInfo(x)?.effect === a[0]), 1);
          continue;
        }
        if (op === 'if_condition_eq') {
          const s = game.status[byTurn(Number(a[0]))];
          jumpIf(Math.floor((s?.condition ?? 0) / 10) === Number(a[1]), 2);
          continue;
        }
        // Comparaciones: if_<valor>_<eq|not_eq|less_than|more_than> valor, destino.
        const value = ((): number | string | null => {
          if (op.startsWith('if_appeal_num_')) return game.appealNumber;
          if (op.startsWith('if_excitement_')) return game.applauseLevel;
          if (op.startsWith('if_user_order_')) return game.appealTurnOf(contestant);
          if (op.startsWith('if_user_condition_')) return Math.floor(me.condition / 10);
          if (op.startsWith('if_move_excitement_')) return excitementOf(game, move);
          if (op.startsWith('if_move_used_count_')) return move !== me.prevMove ? 0 : me.moveRepeatCount + 1;
          if (op.startsWith('if_effect_type_')) return effect?.type ?? '';
          if (op.startsWith('if_effect_')) return info?.effect ?? '';
          if (op.startsWith('if_contest_type_')) return game.category;
          return null;
        })();
        if (value === null) {
          pc++;
          continue;
        }
        if (typeof value === 'string') {
          const eq = value === String(a[0]);
          jumpIf(op.endsWith('_not_eq') ? !eq : eq, 1);
        } else jumpIf(cmp(op, value, Number(a[0])), 1);
      }
    }
  }
  // Uno al azar de los de mayor puntuación.
  for (;;) {
    const i = random.nextInt(65536) % 4;
    if (scores.every((s) => scores[i]! >= s)) return i;
  }
};

/** Lo que ese movimiento anima o enfría al público, según la categoría del concurso. */
const excitementOf = (game: ContestGame, move: string): number => {
  const cat = game.moveInfo(move)?.category;
  if (!cat) return 0;
  const order = ['cool', 'beauty', 'cute', 'smart', 'tough'];
  const d = (order.indexOf(cat) - order.indexOf(game.category) + 5) % 5;
  return d === 0 ? 1 : d === 1 || d === 4 ? 0 : -1;
};
