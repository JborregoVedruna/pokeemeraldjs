import { coached } from './Coach';
import { matchupPoints } from '../../../battle/BringPick';
import type { BattleAction, BattlerRef } from '../../../battle/BattleTypes';
import type { CustomAi } from '../../../battle/CustomAi';
import type { Move } from '../../../pokemon/Move';
import type { PokemonData, PokemonUid } from '../../../pokemon/PokemonInstance';
import type { PokemonType } from '../../../pokemon/PokemonType';
import { feature } from '../../../config/Features';
import { AI_FLAG_BITS, type TrainerAiFlag } from '../../../trainer/Trainer';
import { NEUTRAL_STAGES } from '../../../pokemon/Stats';
import { AiMind, isExplosion, UNKNOWN_HITS, type AiTools, type KnownMon } from './AiMind';
import { attacksPartner } from './AiTempers';
import { AiScoring, SCORE_DEFAULT } from './AiScoring';
import { STRUGGLE, STRUGGLE_SLOT } from './BattleCatalog';
import { BattleDraft, refKey } from './BattleDraft';
import { forcedMoveSlot } from './BattleRestrictions';

const BASIC: readonly TrainerAiFlag[] = ['check_bad_move', 'try_to_faint', 'check_viability'];
/** AI_BAD_SCORE_THRESHOLD */
const BAD_SCORE = 90;

type Fight = Extract<BattleAction, { kind: 'fight' }>;
type Switch = Extract<BattleAction, { kind: 'switch' }>;

/**
 * IA del rival (battle_ai_main.c, battle_ai_switch.c y battle_ai_items.c). Salvajes: un movimiento cualquiera de los que
 * puede usar. Entrenadores: puntúa cada movimiento contra cada objetivo según sus banderas (AiScoring), se queda con el
 * mejor (al azar entre los empatados) y antes de atacar mira si le conviene cambiar o gastar un objeto.
 */
export class BattleAi {
  /** Lo que ha decidido cada uno este turno: el compañero que elige después lo tiene en cuenta (SetAllyMove). */
  private decided = new WeakMap<BattleDraft, Map<string, BattleAction>>();

  constructor(private readonly tools: AiTools) {}

  /** La acción que elige la IA para ese combatiente entre las legales: atacar, cambiar o usar un objeto. */
  chooseAction(draft: BattleDraft, actor: BattlerRef, legal: readonly BattleAction[]): BattleAction {
    const fights = legal.filter((a): a is Fight => a.kind === 'fight');
    const first = fights[0] ?? legal[0];
    if (!first) throw new Error('El rival no tiene acciones legales');
    if (fights.length === 0) return first;
    if (draft.kind === 'wild' && actor.side === 'opponent' && draft.fieldNum('smartWild') === 0) return this.wildAction(draft, actor, fights);

    const mind = this.mind(draft, actor);
    if (mind.foes.length === 0) return first;
    this.predict(mind);
    const { action: choice, top } = this.deepChoice(draft, mind, fights) ?? this.chooseMove(mind, fights);
    // Un movimiento bloqueado (Otra Vez, recarga, carga…) no deja ni cambiar ni usar objetos.
    const forced = forcedMoveSlot(draft.toState(), actor) !== null;
    const action = forced ? choice : (this.switchChoice(mind, legal, choice, top, this.partnerSwitch(draft, actor)) ?? this.itemChoice(draft, mind, choice) ?? choice);
    this.decisions(draft).set(refKey(actor), action);
    return action;
  }

  /**
   * OpponentHandleChooseMove sin IA: un movimiento cualquiera y, contra dos, un objetivo cualquiera; si va con su enemigo
   * natural, lo ataca a él.
   */
  private wildAction(draft: BattleDraft, actor: BattlerRef, fights: readonly Fight[]): Fight {
    const action = fights[this.tools.random.nextInt(fights.length)] ?? fights[0]!;
    if (!draft.isDouble) return action;
    const alive = (ref: BattlerRef): boolean => (draft.pokemon(ref)?.currentHp ?? 0) > 0;
    const ally = { side: actor.side, slot: 1 - actor.slot };
    const target = this.moveOf(draft, action).target;
    if (draft.fieldNum(`naturalEnemy:${actor.slot}`) > 0 && alive(ally) && target !== 'all_opponents') return { ...action, target: ally };
    const foes = draft.activeRefs('player').filter(alive);
    return foes.length > 1 ? { ...action, target: foes[this.tools.random.nextInt(foes.length)]! } : action;
  }

  /** GetWildAiFlags: lo listo que es un salvaje según el nivel medio de los que salen. */
  private wildFlags(draft: BattleDraft): TrainerAiFlag[] {
    const levels = draft.activeRefs('opponent').flatMap((r) => draft.pokemon(r)?.level ?? []);
    const average = levels.reduce((a, b) => a + b, 0) / Math.max(1, levels.length);
    const extra = draft.fieldNum('wildAiFlags');
    return [
      'check_bad_move', ...(average >= 20 ? ['check_viability' as const] : []), ...(average >= 60 ? ['try_to_2hko' as const] : []), ...(average >= 80 ? ['hp_aware' as const] : []),
      // Las que añade el juego (`wild.extraAiFlags`), por su bit.
      ...AI_FLAG_BITS.flatMap((flag, bit) => (flag && extra & (1 << bit) ? [flag] : [])),
    ];
  }

  /** Lo ya decidido este turno por los demás de su lado, para no estorbarse en dobles. */
  private decisions(draft: BattleDraft): Map<string, BattleAction> {
    let map = this.decided.get(draft);
    if (!map) this.decided.set(draft, (map = new Map()));
    return map;
  }

  /** El movimiento de una acción de luchar, ya convertido por el Dinamax o el Movimiento Z si toca. */
  private moveOf(draft: BattleDraft, action: Fight): Move {
    if (action.moveSlot === STRUGGLE_SLOT) return STRUGGLE;
    return this.tools.catalog.moves.get(draft.pokemon(action.actor)?.moves[action.moveSlot]?.moveId ?? '') ?? STRUGGLE;
  }

  /** Lo que ese combatiente sabe del equipo contrario (AiMind.partyKnowledge). */
  knowledge(draft: BattleDraft, actor: BattlerRef): readonly KnownMon[] {
    return AiMind.partyKnowledge(draft, actor, this.flagsOf(draft, actor));
  }

  /** Las banderas de quien lleva a ese combatiente, con las que van incluidas en otras (GetAiFlags). */
  private flagsOf(draft: BattleDraft, actor: BattlerRef): Set<TrainerAiFlag> {
    // AI_FLAG_FIRST_BATTLE: en el combate que guía el profesor, el rival ataca al azar.
    if (coached(draft) && actor.side === 'opponent') return new Set();
    const side = draft.side(actor.side);
    const trainer = side.owners && actor.slot === 1 ? side.trainerB : side.trainer;
    const flags = new Set<TrainerAiFlag>(trainer?.aiFlags ?? (actor.side === 'player' && draft.fieldNum('aiPlays') > 0 ? BASIC : draft.kind === 'wild' && actor.side === 'opponent' ? this.wildFlags(draft) : []));
    if (draft.kind === 'wild' && actor.side === 'opponent' && draft.fieldNum(`naturalEnemy:${actor.slot}`) > 0) flags.add('attacks_partner');
    if (flags.has('smart_switching')) flags.add('smart_mon_choices');
    if (flags.has('predict_incoming_mon')) flags.add('predict_switch');
    return flags;
  }

  /**
   * SetupAIPredictionData: se pone en el lugar de cada rival, con lo que sabe de él, y ve qué haría. Que se retira solo se lo
   * plantea la mitad de los turnos (PREDICT_SWITCH_CHANCE).
   */
  private predict(mind: AiMind): void {
    const guessMove = mind.has('predict_move');
    const guessSwitch = mind.has('predict_switch') && mind.chance(50);
    if (!guessMove && !guessSwitch) return;
    const flags = new Set([...mind.flags].filter((f) => f !== 'predict_move' && f !== 'predict_switch' && f !== 'predict_incoming_mon'));
    for (const foe of mind.foes) {
      const slots = mind.mon(foe).moves;
      const fights = slots.flatMap((s, moveSlot): Fight[] => (s.pp > 0 && mind.any(foe, (m) => m.id === s.moveId) ? [{ kind: 'fight', actor: foe, moveSlot, target: mind.me }] : []));
      if (fights.length === 0) continue;
      const other = new AiMind(this.tools, mind.view, foe, flags, null, mind);
      const { action, top } = this.chooseMove(other, fights);
      const owners = mind.view.side(foe.side).owners;
      const benched = guessSwitch && !mind.trapped(foe) ? mind.view.parties[foe.side].flatMap((p, partyIndex): Switch[] => (p.currentHp > 0 && !p.isEgg && !mind.view.active[foe.side].some((b) => b?.pokemonUid === p.uid) && (!owners || owners[partyIndex] === foe.slot) ? [{ kind: 'switch', actor: foe, partyIndex }] : [])) : [];
      const out = benched.length > 0 ? this.switchChoice(other, benched, action, top, null) : null;
      mind.foresee(foe, { move: guessMove ? this.moveOf(mind.view, action) : null, leavingFor: out?.kind === 'switch' ? out.partyIndex : null });
    }
  }

  /** Lo que sabe quien decide: la situación, su compañero y sus banderas. */
  private mind(draft: BattleDraft, actor: BattlerRef): AiMind {
    const ally = this.decisions(draft).get(refKey({ side: actor.side, slot: 1 - actor.slot }));
    const partner = ally?.kind === 'fight' ? { move: this.moveOf(draft, ally), target: ally.target } : null;
    return new AiMind(this.tools, draft, actor, this.flagsOf(draft, actor), partner);
  }

  /**
   * AI_FLAG_DEEP_PARTNER_THINKING (BattleAI_DeepPartnerThinking y ChooseMoveOrAction_DoublesDeep): si piensa antes que su
   * compañero, da por hecho cada uno de los movimientos propios, mira qué haría entonces el compañero y se queda con la
   * pareja de movimientos que más puntúa. `null` si no hay nada que adivinar (sin la bandera, solo o con el otro ya decidido).
   */
  private deepChoice(draft: BattleDraft, mind: AiMind, fights: readonly Fight[]): { action: Fight; top: number } | null {
    const { ally, me } = mind;
    if (!mind.has('deep_partner_thinking') || !ally || mind.partner || mind.foes.length === 0 || this.decisions(draft).has(refKey(ally))) return null;
    let highest = 0;
    let plans: { move: Move; target: BattlerRef }[] = [];
    for (const mine of fights) {
      const other = new AiMind(this.tools, draft, ally, this.flagsOf(draft, ally), { move: this.moveOf(draft, mine), target: mind.foes[0]! });
      const moves = other.moves(ally);
      for (const { target, scores } of this.scoreTable(other, moves)) {
        scores.forEach((score, i) => {
          const move = moves[i]!;
          if (score < highest || score <= 0) return;
          if (score > highest) [highest, plans] = [score, []];
          if (!plans.some((p) => p.move.id === move.id && refKey(p.target) === refKey(target))) plans.push({ move, target });
        });
      }
    }
    let best: { action: Fight; top: number } | null = null;
    for (const plan of plans) {
      const stage = new AiMind(this.tools, mind.view, me, mind.flags, plan, mind);
      for (const foe of mind.foes) {
        const seen = mind.foresight(foe);
        if (seen) stage.foresee(foe, seen);
      }
      const found = this.chooseMove(stage, fights);
      if (!best || found.top > best.top) best = found;
    }
    return best;
  }

  /** La función propia del juego para esa decisión en este combate, si un guion la ha pedido (gDynamicAi*Func); no vale para adivinar al rival. */
  private custom<K extends keyof CustomAi>(mind: AiMind, decision: K): CustomAi[K] | undefined {
    const name = mind.guessing ? undefined : mind.view.field[`customAi:${decision}`];
    return name === undefined ? undefined : this.tools.catalog.customAi?.[String(name)]?.[decision];
  }

  /** AI_DynamicFunc: la tabla de puntos, ya repasada por la función propia del juego. */
  private scoreTable(mind: AiMind, moves: readonly Move[]): { readonly target: BattlerRef; readonly scores: readonly number[] }[] {
    const table = this.ownTable(mind, moves);
    const score = this.custom(mind, 'score');
    // Los puntos nunca bajan de cero; los -1 son objetivos que no valen y se quedan como están.
    return score ? table.map(({ target, scores }) => ({ target, scores: scores.map((s, i) => (s < 0 ? s : Math.max(0, score(mind, moves[i]!, target, s)))) })) : table;
  }

  /** La puntuación de cada movimiento contra cada objetivo posible: los rivales y, si puede salir a cuenta, el de al lado. */
  private ownTable(mind: AiMind, moves: readonly Move[]): { readonly target: BattlerRef; readonly scores: readonly number[] }[] {
    const scoring = new AiScoring(mind);
    const table: { target: BattlerRef; scores: readonly number[] }[] = [];
    for (const foe of mind.foes) {
      const incoming = mind.has('predict_incoming_mon') ? this.incoming(mind, foe) : null;
      const scores = (incoming ? new AiScoring(incoming) : scoring).scores(moves, foe);
      table.push({ target: foe, scores: mind.has('pp_stall_prevention') && mind.me.side === 'opponent' ? scores.map((s, i) => Math.max(0, s + this.ppStall(mind, moves[i]!, foe))) : scores });
    }
    // AI_FLAG_ATTACKS_PARTNER: el de al lado es un objetivo más.
    const enemy = mind.has('attacks_partner') ? this.tools.moves.allyOf(mind.view, mind.me) : null;
    if (enemy) {
      const focused = mind.view.fieldNum(`naturalEnemy:${mind.me.slot}`) > 0 || feature(this.tools.catalog, 'ai.attacksPartnerFirst');
      table.push({ target: enemy, scores: scoring.scores(moves, enemy).map((s, i) => (moves[i]!.target === 'all_opponents' ? -1 : focused ? s + attacksPartner(mind, moves[i]!, enemy) : s)) });
    }
    if (mind.ally) {
      const scores = moves.map((m) => scoring.allyScore(m));
      if (Math.max(...scores) >= SCORE_DEFAULT) table.push({ target: mind.ally, scores });
    }
    return table;
  }

  /** ChooseMoveOrAction_Singles / _Doubles: el mejor de cada objetivo y, de esos, el objetivo donde más vale. */
  private chooseMove(mind: AiMind, fights: readonly Fight[]): { action: Fight; /** La puntuación más alta. */ top: number } {
    if (fights.length === 1 && !mind.view.isDouble) return { action: fights[0]!, top: SCORE_DEFAULT };
    const moves = fights.map((f) => this.moveOf(mind.view, f));
    const pick = <T>(list: readonly T[]): T => list[list.length > 1 ? this.tools.random.nextInt(list.length) : 0]!;
    const candidates: { action: Fight; score: number }[] = [];
    for (const { target, scores } of this.scoreTable(mind, moves)) {
      const top = Math.max(...scores);
      if (top < 0) continue;
      const i = pick(scores.flatMap((s, n) => (s === top ? [n] : [])));
      candidates.push({ action: { ...fights[i]!, target }, score: top });
    }
    const best = Math.max(...candidates.map((c) => c.score));
    return { action: pick(candidates.filter((c) => c.score === best)).action, top: best };
  }

  /** El combate con el que cree que va a salir en lugar de ese rival (BattleAI_DoAIProcessing_PredictedSwitchin). */
  private incoming(mind: AiMind, foe: BattlerRef): AiMind | null {
    const index = mind.foresight(foe)?.leavingFor;
    const mon = index === null || index === undefined ? undefined : mind.view.parties[foe.side][index];
    if (!mon) return null;
    const next = new AiMind(this.tools, this.withMon(mind.view, foe, mon), mind.me, mind.flags, mind.partner, mind);
    next.foresee(foe, { move: null, leavingFor: index! });
    return next;
  }

  /** ¿Lo debilitaría ya ese movimiento? (para no gastar un movimiento Z). */
  wouldFaint(draft: BattleDraft, actor: BattlerRef, target: BattlerRef, move: Move): boolean {
    if (!draft.pokemon(actor) || !draft.pokemon(target)) return false;
    return this.tools.moves.estimate(draft, actor, target, move).median >= draft.pokemon(target)!.currentHp;
  }

  // ------------------------------------------------------------ cambios (battle_ai_switch.c)

  /** ShouldSwitch: por qué se retiraría un entrenador, en el orden del original. */
  private switchChoice(mind: AiMind, legal: readonly BattleAction[], choice: Fight, top: number, taken: number | null): BattleAction | null {
    const draft = mind.view;
    const { me } = mind;
    // AI_FLAG_SEQUENCE_SWITCHING: solo salen al caer el anterior, por orden.
    if (mind.has('sequence_switching')) return null;
    const switches = legal.filter((a): a is Switch => a.kind === 'switch' && a.partyIndex !== taken && !this.isAce(mind, a.partyIndex));
    if (switches.length === 0) return null;
    const foe = mind.foes[0]!;
    const to = (index: number | null): BattleAction | null => switches.find((a) => a.partyIndex === index) ?? null;
    // gDynamicAiSwitchFunc: antes que nada, lo que diga la del juego.
    const own = to(this.custom(mind, 'switchTo')?.(mind, switches.map((a) => a.partyIndex)) ?? null);
    if (own) return own;
    const suited = this.mostSuitable(mind, switches.map((a) => a.partyIndex), true);
    /** El que mejor encaja o, si no hay ninguno claro, el último que le queda. */
    const relief = (): BattleAction => to(suited) ?? switches[switches.length - 1]!;
    const mon = mind.mon(me);
    const ability = mind.ability(me);
    const raised = mind.stage(me, 'speed') > 0 || (mind.stage(me, 'attack') > 0 && mind.hasCategory(me, 'physical')) || (mind.stage(me, 'spAttack') > 0 && mind.hasCategory(me, 'special'));
    const winning = mind.faster(me, foe, this.moveOf(draft, choice)) && choice.target.side === foe.side && mind.kills(me, choice.target, this.moveOf(draft, choice));

    // Superguarda y nada supereficaz.
    if (!draft.isDouble && mind.ability(foe) === 'wonder_guard' && !mind.any(me, (m) => m.category !== 'status' && mind.estimate(me, foe, m).effectiveness >= 2)) {
      const answer = suited ?? this.partyWith(mind, switches, foe, 2);
      if (answer !== null) return to(answer);
    }
    // Pereza: el turno que descansa, si el otro se aprovecha.
    if (ability === 'truant' && draft.num(me, 'truant') > 0 && mon.currentHp >= mon.stats.hp / 2 && suited !== null && mind.any(foe, (m) => ['protect', 'semi_invulnerable'].includes(m.effect.kind) || mind.damage(foe, me, m) > 0)) return to(suited);
    // Ninguno de sus movimientos le hace nada a nadie.
    if (mind.moves(me).every((m) => mind.foes.every((f) => !this.affects(mind, m, f)))) {
      const answer = suited ?? (feature(this.tools.catalog, 'ai.badMovesNeedSwitchin') ? null : this.partyWith(mind, switches, foe, 1));
      if (answer !== null) return to(answer);
    }
    // Canto Mortal a punto de acabar con él.
    if (draft.num(me, 'perish') === 1 && ability !== 'soundproof') return relief();
    if (mind.infatuated(me) && !winning && suited !== null) return to(suited);
    // Cura Natural y Regeneración: se retira para recuperarse.
    const status = mon.status.kind;
    if (suited !== null) {
      if (ability === 'natural_cure' && ['sleep', 'freeze', 'toxic'].includes(status) && mind.chance(raised ? 10 : 66)) return to(suited);
      if (ability === 'natural_cure' && status !== 'none' && mon.currentHp >= mon.stats.hp / 2 && mind.chance(raised ? 10 : 25)) return to(suited);
      if (ability === 'regenerator' && status === 'none' && mon.currentHp <= Math.floor((mon.stats.hp * 2) / 3) && mind.chance(raised ? 20 : 50)) return to(suited);
    }
    // Encadenado por su objeto de elección a uno que no sirve.
    const last = mind.incoming(me);
    if (last && /^choice_/.test(mind.item(me) ?? '') && (last.category === 'status' || mind.foes.every((f) => !this.affects(mind, last, f)))) return relief();
    // ShouldSwitchIfAllScoresBad: nada de lo que puede hacer merece la pena.
    if (mind.has('smart_switching') && top <= BAD_SCORE && (suited !== null || !feature(this.tools.catalog, 'ai.badScoresNeedSwitchin'))) return relief();
    return mind.has('smart_switching') ? this.smartSwitch(mind, foe, winning, raised, suited === null ? null : to(suited)) : null;
  }

  /** Lo que añade AI_FLAG_SMART_SWITCHING: malos cruces, estados que lo desgastan y ataques por los suelos. */
  private smartSwitch(mind: AiMind, foe: BattlerRef, winning: boolean, raised: boolean, answer: BattleAction | null): BattleAction | null {
    if (!answer || winning) return null;
    const { me } = mind;
    const draft = mind.view;
    const mon = mind.mon(me);
    if (mon.status.kind === 'toxic' && mon.status.counter >= 2 && mon.currentHp >= mon.stats.hp / 3 && mind.ability(me) !== 'magic_guard' && mind.chance(raised ? 20 : 50)) return answer;
    if (draft.num(me, 'cursed') > 0 && mind.chance(raised ? 20 : 50)) return answer;
    if (mind.seeded(me) && mind.chance(raised ? 10 : 25)) return answer;
    if (draft.num(me, 'yawn') > 0 && mon.currentHp > mon.stats.hp / 3 && !mind.usableAsleep(me)) return answer;
    const healthy = mon.currentHp >= mon.stats.hp / 2;
    if (!draft.isDouble && healthy && mind.canFaint(foe, me) && mind.chance(50)) return answer;
    const strong = mind.any(me, (m) => m.category !== 'status' && mind.estimate(me, foe, m).effectiveness >= 2);
    if (!draft.isDouble && healthy && !strong && this.matchup(mind.types(foe), mind.types(me)) > 2 && mind.chance(50)) return answer;
    const encored = draft.num(me, 'encore') > 0 ? mind.incoming(me) : null;
    if (encored && (encored.category === 'status' || (mind.estimate(me, foe, encored).effectiveness < 2 && mind.chance(50)))) return answer;
    const stage = mind.stage(me, mon.stats.attack > mon.stats.spAttack ? 'attack' : 'spAttack');
    if (stage < -2 || (stage === -2 && mind.chance(50))) return answer;
    // ShouldSwitchIfLoses1v1 (`ai.switchLosing`): uno contra uno, caería antes él.
    if (!draft.isDouble) {
      const mine = mind.leastHits(me, foe, undefined, true);
      const theirs = mind.leastHits(foe, me, undefined, true);
      if (!(mind.faster(me, foe) ? mine <= theirs : mine < theirs) && mind.chance(feature(this.tools.catalog, 'ai.switchLosing'))) return answer;
    }
    return null;
  }

  /** El que ya va a sacar el compañero este turno (IsPartyMonPlannedToBeSwitchedInByPartner). */
  private partnerSwitch(draft: BattleDraft, actor: BattlerRef): number | null {
    const ally = this.decisions(draft).get(refKey({ side: actor.side, slot: 1 - actor.slot }));
    return ally?.kind === 'switch' ? ally.partyIndex : null;
  }

  /** CanMoveAffectTarget: ni inmune por tipo ni bloqueado por su habilidad (los de estado sobre sí mismo, siempre). */
  private affects(mind: AiMind, move: Move, foe: BattlerRef): boolean {
    if (move.category !== 'status') return mind.estimate(mind.me, foe, move).effectiveness > 0 && !(mind.ability(foe) === 'wonder_guard' && mind.estimate(mind.me, foe, move).effectiveness < 2);
    if (feature(this.tools.catalog, 'ai.badMovesIgnoreStatus') || !['selected', 'all_opponents', 'random'].includes(move.target)) return true;
    return this.tools.catalog.typeChart.effectiveness(move.type, mind.types(foe)) > 0;
  }

  /** IsAceMon: el as (o los dos) espera a ser el último. */
  private isAce(mind: AiMind, index: number): boolean {
    const count = mind.view.parties[mind.me.side].length;
    return (mind.has('ace_pokemon') && index === count - 1) || (mind.has('double_ace_pokemon') && index >= count - 2);
  }

  /** FindMonWithMoveOfEffectiveness: uno del equipo con un movimiento así de eficaz. */
  private partyWith(mind: AiMind, switches: readonly Switch[], foe: BattlerRef, atLeast: number): number | null {
    const types = mind.types(foe);
    const found = switches.find((s) => mind.view.parties[mind.me.side][s.partyIndex]?.moves.some((slot) => {
      const move = this.tools.catalog.moves.get(slot.moveId);
      return !!move && move.category !== 'status' && move.power > 0 && this.tools.catalog.typeChart.effectiveness(move.type, types) >= atLeast;
    }));
    return found?.partyIndex ?? null;
  }

  /** GetBattlerTypeMatchup: la suma de lo eficaces que son sus tipos contra los de otro (2 es lo neutro). */
  private matchup(attacker: readonly PokemonType[], defender: readonly PokemonType[]): number {
    const chart = this.tools.catalog.typeChart;
    const first = chart.effectiveness(attacker[0] ?? 'normal', defender);
    return first + (attacker[1] && attacker[1] !== attacker[0] ? chart.effectiveness(attacker[1], defender) : first);
  }

  /**
   * GetBestMonVanilla: primero uno con Relevo; si no, el que mejor resiste al rival y tiene algo supereficaz; si no, el que
   * más daño le haría. `optional`: a mitad de combate y sin ninguno así, no hay candidato (null).
   */
  private mostSuitable(mind: AiMind, indexes: readonly number[], optional: boolean): number | null {
    const { me, view } = mind;
    // gDynamicAiMonChoiceFunc: el que elija la función del juego, si puede salir.
    const own = this.custom(mind, 'choose')?.(mind, indexes, !optional) ?? null;
    if (own !== null && indexes.includes(own)) return own;
    // AI_FLAG_SMART_MON_CHOICES: solo en individuales.
    if (mind.has('smart_mon_choices') && !view.isDouble) return this.smartest(mind, indexes, optional);
    const foe = mind.foes.find((f) => f.slot === me.slot) ?? mind.foes[0];
    if (indexes.length === 0) return null;
    const last = indexes[indexes.length - 1]!;
    if (!foe) return optional ? null : last;
    const foeTypes = mind.types(foe);
    let baton: number | null = null;
    let resists: number | null = null;
    let bestResist = 2;
    let strongest: number | null = null;
    let bestDamage = 0;
    for (const index of indexes) {
      const mon = view.parties[me.side][index]!;
      const matchup = this.matchup(foeTypes, this.tools.catalog.species.get(mon.speciesId)?.types ?? ['normal']);
      const moves = mon.moves.filter((s) => s.pp > 0).flatMap((s) => this.tools.catalog.moves.get(s.moveId) ?? []);
      const stage = this.withMon(view, me, mon);
      for (const move of moves) {
        if (move.effect.kind === 'baton_pass') baton = index;
        if (move.category === 'status') continue;
        const estimate = this.tools.moves.estimate(stage, me, foe, move);
        if (matchup < bestResist && estimate.effectiveness >= 2) {
          bestResist = matchup;
          resists = index;
        }
        if (estimate.median > bestDamage) {
          bestDamage = estimate.median;
          strongest = index;
        }
      }
    }
    return baton ?? resists ?? strongest ?? (optional ? null : last);
  }

  /**
   * GetBestMonIntegrated: mira a cada suplente contra el rival y lo mete en los grupos en los que encaja (encierra, remata, lo
   * amenaza, resiste, aguanta, releva…); gana el primer grupo con alguien, en un orden u otro según salga gratis (tras caer el
   * anterior) o a mitad de combate. De cada grupo, el mejor o el último; con AI_FLAG_RANDOMIZE_SWITCHIN, cualquiera.
   */
  private smartest(mind: AiMind, indexes: readonly number[], optional: boolean): number | null {
    const { me, view } = mind;
    const foe = mind.foes[0];
    if (indexes.length === 0) return null;
    const random = mind.has('randomize_switchin');
    const pick = (list: readonly number[]): number => (random ? list[this.tools.random.nextInt(list.length)]! : list[list.length - 1]!);
    if (!foe) return optional ? null : pick(indexes);
    const free = !optional;
    const groups: Record<'trapper' | 'revenge' | 'slowRevenge' | 'threat' | 'slowThreat' | 'counter' | 'resist' | 'wall' | 'baton' | 'winner' | 'damage', number[]> = {
      trapper: [], revenge: [], slowRevenge: [], threat: [], slowThreat: [], counter: [], resist: [], wall: [], baton: [], winner: [], damage: [],
    };
    const best = { counter: 2, resist: 2, wall: 3, damage: 0 };
    const top: Partial<Record<keyof typeof best, number>> = {};
    const join = (group: keyof typeof groups, index: number): void => void (groups[group].includes(index) || groups[group].push(index));
    const winsWith = (taken: number, dealt: number, first: boolean): boolean => {
      if (dealt === 0) return false;
      if (taken === 0) return true;
      const spare = free ? 0 : 1;
      return taken > dealt + spare || (taken === dealt + spare && first);
    };
    for (const index of indexes) {
      const mon = view.parties[me.side][index]!;
      const stage = new AiMind(this.tools, this.withMon(view, me, mon), me, mind.flags, null, mind);
      const taken = (moves: readonly Move[]): number => Math.min(UNKNOWN_HITS, ...moves.map((m) => stage.hits(foe, me, m)).filter((n) => n > 0)) % UNKNOWN_HITS;
      const threats = stage.moves(foe).filter((m) => m.category !== 'status' && m.effect.kind !== 'focus_punch');
      const hits = taken(threats);
      const quickHits = taken(threats.filter((m) => stage.priority(foe, m) > 0));
      const matchup = this.matchup(stage.types(foe), stage.types(me));
      for (const move of stage.moves(me)) {
        const dealt = stage.hits(me, foe, move);
        const damage = stage.damage(me, foe, move);
        const first = stage.faster(me, foe, move);
        const wins = winsWith(hits, dealt, first) && winsWith(quickHits, dealt, first);
        if (move.effect.kind === 'baton_pass' && ((first && hits !== 1) || hits > 2 || hits === 0)) join('baton', index);
        if (wins) join('winner', index);
        if (wins && matchup < 2) {
          join('resist', index);
          if (matchup < best.resist) [best.resist, top.resist] = [matchup, index];
        }
        const endured = hits === 0 ? UNKNOWN_HITS : hits;
        if (endured > 3 && (wins || mind.has('stall'))) {
          join('wall', index);
          if (endured > best.wall) [best.wall, top.wall] = [endured, index];
        }
        if (move.category === 'status') continue;
        if (wins && matchup < 2 && stage.estimate(me, foe, move).effectiveness >= 2) {
          join('counter', index);
          if (matchup < best.counter) [best.counter, top.counter] = [matchup, index];
        }
        const hp = stage.mon(foe).currentHp;
        if (isExplosion(move) && damage < hp) continue;
        if (damage > 0 && (endured > 2 || (free && endured > 1))) {
          join('damage', index);
          if (damage > best.damage) [best.damage, top.damage] = [damage, index];
        }
        if (!wins) continue;
        if (damage >= hp) join(first ? 'revenge' : 'slowRevenge', index);
        if (damage >= Math.ceil(hp / 2)) join(first ? 'threat' : 'slowThreat', index);
        if (this.tools.moves.abilities.trapsFoe(stage.view, foe)) join('trapper', index);
      }
    }
    const order = free
      ? (['trapper', 'revenge', 'slowRevenge', 'threat', 'slowThreat', 'counter', 'resist', 'baton', 'winner', 'damage'] as const)
      : (['trapper', 'counter', 'resist', 'wall', 'baton', 'winner'] as const);
    for (const group of order) if (groups[group].length > 0) return random ? pick(groups[group]) : (top[group as keyof typeof best] ?? pick(groups[group]));
    return optional ? null : pick(indexes);
  }

  /** PpStallReduction: huye de un movimiento si el jugador ya le ha sacado a alguien que ni lo nota; una tirada por cada vez. */
  private ppStall(mind: AiMind, move: Move, foe: BattlerRef): number {
    let times = 0;
    for (const mon of mind.view.parties[foe.side]) {
      const count = mind.view.fieldNum(`stallMons:${mon.uid}`);
      if (count === 0 || mon.currentHp === 0) continue;
      if (this.tools.moves.estimate(this.withMon(mind.view, foe, mon), mind.me, foe, move).effectiveness === 0) times += count;
    }
    for (let i = 0; i < times; i++) if (mind.chance(50)) return -20;
    return 0;
  }

  /**
   * DecideTerastal y ShouldTeraFromCalcs (AI_FLAG_SMART_TERA, uno contra uno): si le da la victoria, si lo salva de un golpe
   * que lo tumbaba o si quita de en medio los fuertes; a más Pokémon que puedan, más se lo guarda. Sin la bandera, siempre.
   */
  wantsTera(draft: BattleDraft, actor: BattlerRef, action: Fight): boolean {
    if (this.moveOf(draft, action).effect.kind === 'protect') return false;
    const mind = this.mind(draft, actor);
    const foe = mind.foes[0];
    if (!mind.has('smart_tera') || !mind.oneOnOne || !foe) return true;
    const mon = mind.mon(actor);
    const stage = new BattleDraft(mind.view.toState());
    stage.setField(`gimmick:${actor.side}:${mon.uid}`, 'tera');
    const tera = new AiMind(this.tools, stage, actor, mind.flags, null, mind);
    const candidates = draft.parties[actor.side].filter((p) => p.currentHp > 0 && !p.isEgg && p.teraType !== undefined).length;
    const hp = mon.currentHp;
    const enemy = mind.mon(foe).currentHp;
    const quickest = (who: BattlerRef, moves: readonly Move[]): number | null => (moves.length === 0 ? null : Math.max(...moves.map((m) => mind.priority(who, m))));
    const dealt = mind.moves(actor).filter((m) => m.category !== 'status').map((move) => ({ move, before: mind.damage(actor, foe, move, 'median'), after: tera.damage(actor, foe, move, 'median') }));
    const taken = mind.moves(foe).filter((m) => m.category !== 'status').map((move) => ({ move, before: mind.estimate(foe, actor, move), after: tera.estimate(foe, actor, move) }));
    const kills = dealt.filter((d) => d.after >= enemy).map((d) => d.move);
    const punish = quickest(foe, taken.filter((t) => t.after.max >= hp).map((t) => t.move));
    if (kills.length > 0 && !dealt.some((d) => d.before >= enemy)) {
      const best = kills.reduce((a, b) => (mind.priority(actor, b) > mind.priority(actor, a) ? b : a));
      if (punish === null || (mind.faster(actor, foe, best) && mind.priority(actor, best) >= punish)) return true;
    }
    if (mind.chance(10 * (candidates - 1))) return false;
    const saved = taken.some((t) => t.before.max >= hp && t.after.max < hp) && !taken.some((t) => t.before.max >= hp && t.after.max >= hp);
    if (saved && (punish === null || mind.chance(40))) return true;
    if (punish !== null) return false;
    const big = taken.filter((t) => t.before.median > hp / 2);
    if (big.length > 0 && big.every((t) => t.after.median <= hp / 4)) return true;
    if (candidates > 1) return false;
    return dealt.some((d) => d.after > d.before) || (taken.some((t) => t.after.median < t.before.median) && !taken.some((t) => t.after.median > t.before.median));
  }

  /** El combate como si ese hubiera salido ya (InitializeSwitchinCandidate). */
  private withMon(view: BattleDraft, ref: BattlerRef, mon: PokemonData): BattleDraft {
    const stage = new BattleDraft(view.toState());
    stage.active[ref.side][ref.slot] = { pokemonUid: mon.uid, stages: NEUTRAL_STAGES, volatiles: [], turnsOnField: 0, lastMoveId: null };
    return stage;
  }

  /** GetMostSuitableMonToSwitchInto: a quién saca cuando el suyo cae o se retira a mitad de turno (Ida y Vuelta, Relevo). */
  chooseReplacement(draft: BattleDraft, ref: BattlerRef): PokemonUid | null {
    const owners = draft.side(ref.side).owners;
    const party = draft.parties[ref.side];
    const indexes = party.flatMap((p, i) => (p.currentHp > 0 && !p.isEgg && !draft.active[ref.side].some((b) => b?.pokemonUid === p.uid) && (!owners || owners[i] === ref.slot) ? [i] : []));
    if (indexes.length === 0) return null;
    // Arena Batalla: siempre el siguiente.
    const mind = this.mind(draft, ref);
    const others = indexes.filter((i) => !this.isAce(mind, i));
    const index = draft.rules?.arena || mind.has('sequence_switching') ? indexes[0]! : this.mostSuitable(mind, others.length > 0 ? others : indexes, false);
    return party[index ?? indexes[0]!]?.uid ?? null;
  }

  /**
   * BXPY_ScorePartyMons: los puntos de cada uno del equipo de ese combatiente (por su sitio) contra todos los del otro lado; los
   * que no pueden luchar, 0. Los movimientos del rival los conoce: los ha visto en la hoja de equipo.
   */
  teamScores(draft: BattleDraft, ref: BattlerRef): number[] {
    const flags = this.flagsOf(draft, ref).add('move_omniscience');
    const owners = draft.side(ref.side).owners;
    const other = ref.side === 'player' ? 'opponent' : 'player';
    const foeOwners = draft.side(other).owners;
    const foes = draft.parties[other].flatMap((mon, i) => (mon.currentHp > 0 && !mon.isEgg ? [{ mon, at: { side: other, slot: draft.isDouble ? foeOwners?.[i] ?? 0 : 0 } as BattlerRef }] : []));
    return draft.parties[ref.side].map((mon, i) => {
      if (mon.currentHp === 0 || mon.isEgg || (owners && owners[i] !== ref.slot)) return 0;
      let score = 1;
      for (const { mon: foe, at } of foes) {
        const mind = new AiMind(this.tools, this.withMon(this.withMon(draft, ref, mon), at, foe), ref, flags);
        const least = (list: readonly Move[]): number => Math.min(UNKNOWN_HITS, ...list.map((m) => mind.hits(at, ref, m)).filter((n) => n > 0));
        const threats = mind.moves(at).filter((m) => m.effect.kind !== 'focus_punch');
        const taken = least(threats);
        const quick = least(threats.filter((m) => mind.priority(at, m) > 0));
        const wins = mind.moves(ref).some((m) => {
          const dealt = mind.hits(ref, at, m);
          const first = mind.faster(ref, at, m);
          return dealt > 0 && [taken, quick].every((n) => (first ? dealt <= n : dealt < n));
        });
        score += matchupPoints(this.tools.catalog, {
          wins, resists: this.matchup(mind.types(at), mind.types(ref)) < 2, hitsHard: this.matchup(mind.types(ref), mind.types(at)) > 2, faster: mind.speed(ref) >= mind.speed(at),
        });
      }
      return score;
    });
  }

  // ------------------------------------------------------------ objetos (battle_ai_items.c)

  /** ShouldUseItem: si no va a debilitarlo ya, el primer objeto de su mochila que le haga falta. */
  private itemChoice(draft: BattleDraft, mind: AiMind, choice: Fight): BattleAction | null {
    const { me } = mind;
    if (me.side !== 'opponent' || draft.num(me, 'embargo') > 0) return null;
    const side = draft.side('opponent');
    const trainer = side.owners && me.slot === 1 ? side.trainerB : side.trainer;
    if (!trainer || trainer.items.length === 0) return null;
    const move = this.moveOf(draft, choice);
    if (choice.target.side !== me.side && move.category !== 'status' && mind.kills(me, choice.target, move) && mind.faster(me, choice.target, move)) return null;
    const mon = mind.mon(me);
    const status = mon.status.kind;
    const setup = mind.has('force_setup_first_turn');
    const danger = (heal = 0): boolean => mind.foes.some((f) => mind.canFaint(f, me, heal));
    const left = (id: string): number => trainer.items.filter((i) => i === id).length - draft.fieldNum(`trainerItemCount:${me.slot}:${id}`);
    for (const id of [...new Set(trainer.items)]) {
      const item = left(id) > 0 ? this.tools.catalog.items.get(id) : undefined;
      if (!item) continue;
      const e = item.effect;
      let use = false;
      if (e.kind === 'heal_hp') use = this.shouldHeal(mind, e.amount === 'full' ? mon.stats.hp : Number(e.amount), danger);
      else if (e.kind === 'cure_status') use = status !== 'none' && (e.statuses === 'all' || (e.statuses as readonly string[]).includes(status)) && mind.shouldCure(me, true);
      else if (e.kind === 'stat_boost') use = (mind.firstTurn(me) || !danger()) && (setup || mind.foes.some((f) => mind.statUpScore(me, f, e.stat, 2) > 0));
      else if (e.kind === 'dire_hit') use = mind.firstTurn(me) && !mind.view.hasVolatile(me, 'focus_energy') && !danger() && (setup || ['super_luck', 'sniper'].includes(mind.ability(me)) || mind.item(me) === 'scope_lens' || mind.any(me, (m) => m.criticalHitStage > 0));
      else if (e.kind === 'guard_spec') use = mind.firstTurn(me) && mind.view.conditions[me.side].mistTurns === 0;
      if (use) return { kind: 'item', actor: me, itemId: item.id, targetPartyIndex: null };
    }
    return null;
  }

  /** AI_ShouldHeal: le queda menos de un cuarto (o cabe entera la cura) y no lo debilitarían igualmente. */
  private shouldHeal(mind: AiMind, amount: number, danger: (heal?: number) => boolean): boolean {
    const mon = mind.mon(mind.me);
    if ((mon.currentHp < Math.floor(mon.stats.hp / 4) || mon.stats.hp - mon.currentHp > amount) && !danger(amount)) return true;
    if (!danger() || danger(amount)) return false;
    return amount > 2 * Math.max(...mind.foes.map((f) => mind.bestDamage(f, mind.me))) || mind.bench(mind.me) === 0;
  }
}
