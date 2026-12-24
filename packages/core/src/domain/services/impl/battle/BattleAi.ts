import type { BattleAction, BattlerRef } from '../../../battle/BattleTypes';
import type { Move } from '../../../pokemon/Move';
import type { PokemonData, PokemonUid } from '../../../pokemon/PokemonInstance';
import type { PokemonType } from '../../../pokemon/PokemonType';
import { feature } from '../../../config/Features';
import { AI_FLAG_BITS, type TrainerAiFlag } from '../../../trainer/Trainer';
import { NEUTRAL_STAGES } from '../../../pokemon/Stats';
import { AiMind, type AiTools } from './AiMind';
import { AiScoring, SCORE_DEFAULT } from './AiScoring';
import { STRUGGLE, STRUGGLE_SLOT } from './BattleCatalog';
import { BattleDraft, refKey } from './BattleDraft';
import { forcedMoveSlot } from './BattleRestrictions';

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

  chooseAction(draft: BattleDraft, actor: BattlerRef, legal: readonly BattleAction[]): BattleAction {
    const fights = legal.filter((a): a is Fight => a.kind === 'fight');
    const first = fights[0] ?? legal[0];
    if (!first) throw new Error('El rival no tiene acciones legales');
    if (fights.length === 0) return first;
    if (draft.kind === 'wild' && actor.side === 'opponent' && draft.fieldNum('smartWild') === 0) return this.wildAction(draft, actor, fights);

    const mind = this.mind(draft, actor);
    if (mind.foes.length === 0) return first;
    const { action: choice, top } = this.chooseMove(mind, fights);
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

  private decisions(draft: BattleDraft): Map<string, BattleAction> {
    let map = this.decided.get(draft);
    if (!map) this.decided.set(draft, (map = new Map()));
    return map;
  }

  private moveOf(draft: BattleDraft, action: Fight): Move {
    if (action.moveSlot === STRUGGLE_SLOT) return STRUGGLE;
    return this.tools.catalog.moves.get(draft.pokemon(action.actor)?.moves[action.moveSlot]?.moveId ?? '') ?? STRUGGLE;
  }

  private mind(draft: BattleDraft, actor: BattlerRef): AiMind {
    const side = draft.side(actor.side);
    const trainer = side.owners && actor.slot === 1 ? side.trainerB : side.trainer;
    const ally = this.decisions(draft).get(refKey({ side: actor.side, slot: 1 - actor.slot }));
    const partner = ally?.kind === 'fight' ? { move: this.moveOf(draft, ally), target: ally.target } : null;
    return new AiMind(this.tools, draft, actor, new Set<TrainerAiFlag>(trainer?.aiFlags ?? (actor.side === 'player' && draft.fieldNum('aiPlays') > 0 ? ['check_bad_move', 'try_to_faint', 'check_viability'] as const : draft.kind === 'wild' && actor.side === 'opponent' ? this.wildFlags(draft) : [])), partner);
  }

  /** ChooseMoveOrAction_Singles / _Doubles: el mejor de cada objetivo y, de esos, el objetivo donde más vale. */
  private chooseMove(mind: AiMind, fights: readonly Fight[]): { action: Fight; /** La puntuación más alta. */ top: number } {
    if (fights.length === 1 && !mind.view.isDouble) return { action: fights[0]!, top: SCORE_DEFAULT };
    const scoring = new AiScoring(mind);
    const moves = fights.map((f) => this.moveOf(mind.view, f));
    const pick = <T>(list: readonly T[]): T => list[list.length > 1 ? this.tools.random.nextInt(list.length) : 0]!;
    const candidates: { action: Fight; score: number }[] = [];
    const consider = (scores: readonly number[], target: BattlerRef): void => {
      const top = Math.max(...scores);
      if (top < 0) return;
      const i = pick(scores.flatMap((s, n) => (s === top ? [n] : [])));
      candidates.push({ action: { ...fights[i]!, target }, score: top });
    };
    for (const foe of mind.foes) consider(scoring.scores(moves, foe), foe);
    if (mind.ally) {
      const scores = moves.map((m) => scoring.allyScore(m));
      if (Math.max(...scores) >= SCORE_DEFAULT) consider(scores, mind.ally);
    }
    const best = Math.max(...candidates.map((c) => c.score));
    return { action: pick(candidates.filter((c) => c.score === best)).action, top: best };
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
