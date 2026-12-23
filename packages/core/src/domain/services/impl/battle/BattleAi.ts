import type { BattleAction, BattlerRef } from '../../../battle/BattleTypes';
import type { Move } from '../../../pokemon/Move';
import type { PokemonUid } from '../../../pokemon/PokemonInstance';
import type { DamageCalculator } from '../../DamageCalculator';
import type { RandomSource } from '../../RandomSource';
import type { BattleCatalog } from './BattleCatalog';
import { opponentOf, type BattleDraft } from './BattleDraft';
import { forcedMoveSlot } from './BattleRestrictions';

/**
 * IA del rival. Salvajes: movimiento aleatorio entre los utilizables.
 * Entrenadores: el movimiento con más daño esperado (tirada media), evitando inmunidades;
 * si ninguno hace daño, uno aleatorio. Equivale aproximadamente a AI_FLAG_CHECK_BAD_MOVE + TRY_TO_FAINT.
 */
export class BattleAi {
  constructor(
    private readonly catalog: BattleCatalog,
    private readonly damage: DamageCalculator,
    private readonly random: RandomSource,
  ) {}

  chooseAction(draft: BattleDraft, actor: BattlerRef, legal: readonly BattleAction[]): BattleAction {
    // Entrenadores: objetos de su mochila (pociones, Restaurar Todo, objetos X) cuando toca.
    // Solo cuenta como «forzado» un movimiento bloqueado (Otra Vez, recarga, carga...), no tener un único movimiento.
    const forced = forcedMoveSlot(draft.toState(), actor) !== null;
    const item = forced ? null : this.itemChoice(draft, actor);
    if (item) return item;
    const fights = legal.filter((a): a is Extract<BattleAction, { kind: 'fight' }> => a.kind === 'fight');
    if (fights.length === 0) {
      const fallback = legal[0];
      if (!fallback) throw new Error('El rival no tiene acciones legales');
      return fallback;
    }
    if (draft.kind === 'wild') return fights[this.random.nextInt(fights.length)] ?? fights[0]!;

    const user = draft.pokemon(actor);
    const userB = draft.battler(actor);
    // En dobles se mira cada rival en pie como objetivo posible.
    const foes = draft.activeRefs(opponentOf(actor.side)).filter((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0);
    if (!user || !userB || foes.length === 0) return fights[0]!;

    const typesOf = (id: string) => this.catalog.species.get(id)?.types ?? ['normal' as const];
    let best: { action: (typeof fights)[number]; score: number } | null = null;
    for (const action of fights) {
      const slot = user.moves[action.moveSlot];
      const move = slot ? this.catalog.moves.get(slot.moveId) : undefined;
      if (!move) continue;
      const candidates = move.target === 'selected' ? foes : [foes.find((f) => f.slot === action.target.slot) ?? foes[0]!];
      for (const targetRef of candidates) {
        const target = draft.pokemon(targetRef);
        const targetB = draft.battler(targetRef);
        if (!target || !targetB) continue;
        let score = 0;
        if (move.category !== 'status' && move.power > 0) {
          const result = this.damage.calculate(
            {
              attacker: { pokemon: user, types: typesOf(user.speciesId), stages: userB.stages, abilityId: user.abilityId },
              defender: { pokemon: target, types: typesOf(target.speciesId), stages: targetB.stages, abilityId: target.abilityId },
              move, weather: draft.weather.weather, typeChart: this.catalog.typeChart,
              isDoubleBattle: draft.isDouble, targetsCount: 1, screens: { reflect: false, lightScreen: false },
              forceCritical: false, fixedRoll: 92,
            },
            this.random,
          );
          score = result.immune ? -1 : Math.min(result.damage, target.currentHp) * ((move.accuracy || 100) / 100);
          if (result.damage >= target.currentHp) score += 1000; // puede debilitar
        } else {
          score = 1 + this.random.nextInt(10); // relleno: movimientos de estado con baja prioridad
        }
        if (!best || score > best.score) best = { action: { ...action, target: targetRef }, score };
      }
    }
    // Sin nada que haga daño (todo inmune o sin efecto), o con Canto Mortal a punto: cambia a uno mejor.
    if (draft.kind === 'trainer' && ((best?.score ?? 0) <= 0 || draft.num(actor, 'perish') === 1)) {
      const switches = legal.filter((a): a is Extract<BattleAction, { kind: 'switch' }> => a.kind === 'switch');
      const uid = this.chooseReplacement(draft, actor);
      const pick = switches.find((a) => draft.parties[actor.side][a.partyIndex]?.uid === uid);
      if (pick) return pick;
    }
    return best?.action ?? fights[0]!;
  }

  /** ¿Lo debilitaría ya ese movimiento (tirada media)? */
  wouldFaint(draft: BattleDraft, actor: BattlerRef, targetRef: BattlerRef, move: Move): boolean {
    const user = draft.pokemon(actor);
    const target = draft.pokemon(targetRef);
    if (!user || !target) return false;
    const typesOf = (id: string) => this.catalog.species.get(id)?.types ?? ['normal' as const];
    const result = this.damage.calculate(
      {
        attacker: { pokemon: user, types: typesOf(user.speciesId), stages: draft.battler(actor)!.stages, abilityId: user.abilityId },
        defender: { pokemon: target, types: typesOf(target.speciesId), stages: draft.battler(targetRef)!.stages, abilityId: target.abilityId },
        move, weather: draft.weather.weather, typeChart: this.catalog.typeChart, isDoubleBattle: draft.isDouble, targetsCount: 1,
        screens: { reflect: false, lightScreen: false }, forceCritical: false, fixedRoll: 92,
      },
      this.random,
    );
    return result.damage >= target.currentHp;
  }

  /** ShouldUseItem (battle_ai_switch_items.c), simplificado: curar a 1/4, curar estados, objetos X el primer turno. */
  private itemChoice(draft: BattleDraft, actor: BattlerRef): BattleAction | null {
    if (draft.kind !== 'trainer' || actor.side !== 'opponent') return null;
    const side = draft.side('opponent');
    const trainer = side.owners && actor.slot === 1 ? side.trainerB : side.trainer;
    const mon = draft.pokemon(actor);
    const b = draft.battler(actor);
    if (!trainer || !mon || !b || trainer.items.length === 0) return null;
    const left = (id: string): number => trainer.items.filter((i) => i === id).length - draft.fieldNum(`trainerItemCount:${actor.slot}:${id}`);
    const status = mon.status.kind;
    for (const id of [...new Set(trainer.items)]) {
      if (left(id) <= 0) continue;
      const item = this.catalog.items.get(id);
      if (!item) continue;
      const e = item.effect;
      const curesNow = (list: readonly string[] | 'all' | undefined): boolean => list !== undefined && status !== 'none' && (list === 'all' || list.includes(status));
      const use =
        (e.kind === 'heal_hp' && mon.currentHp > 0 && (mon.currentHp <= Math.floor(mon.stats.hp / 4) || (curesNow(e.cure) && mon.currentHp < mon.stats.hp))) ||
        (e.kind === 'cure_status' && curesNow(e.statuses)) ||
        (e.kind === 'stat_boost' && b.turnsOnField === 0 && b.stages[e.stat] < 6) ||
        (e.kind === 'dire_hit' && b.turnsOnField === 0 && !draft.hasVolatile(actor, 'focus_energy')) ||
        (e.kind === 'guard_spec' && b.turnsOnField === 0 && draft.conditions.opponent.mistTurns === 0);
      if (use) return { kind: 'item', actor, itemId: item.id, targetPartyIndex: null };
    }
    return null;
  }

  /**
   * A quién saca el rival cuando se retira a mitad de turno (Ida y Vuelta, Relevo): el siguiente que pueda luchar,
   * como GetMostSuitableMonToSwitchInto sin más criterios (la IA de cambios llega con la tanda 4).
   */
  chooseReplacement(draft: BattleDraft, ref: BattlerRef): PokemonUid | null {
    const owners = draft.side(ref.side).owners;
    const bench = draft.parties[ref.side].filter((p, i) => p.currentHp > 0 && !p.isEgg && !draft.active[ref.side].some((b) => b?.pokemonUid === p.uid) && (!owners || owners[i] === ref.slot));
    if (bench.length === 0) return null;
    // GetMostSuitableMonToSwitchInto (simplificado): el que mejor le pega al rival y peor recibe sus golpes.
    const foes = draft.activeRefs(opponentOf(ref.side)).map((r) => draft.pokemon(r)).filter((m): m is NonNullable<typeof m> => !!m && m.currentHp > 0);
    const typesOf = (id: string) => this.catalog.species.get(id)?.types ?? ['normal' as const];
    const score = (p: (typeof bench)[number]): number => {
      let s = 0;
      for (const foe of foes) {
        const offense = Math.max(0, ...p.moves.map((m) => this.catalog.moves.get(m.moveId)).filter((m) => !!m && m.category !== 'status' && m.power > 0).map((m) => this.catalog.typeChart.effectiveness(m!.type, typesOf(foe.speciesId))));
        const defense = Math.max(0, ...foe.moves.map((m) => this.catalog.moves.get(m.moveId)).filter((m) => !!m && m.category !== 'status' && m.power > 0).map((m) => this.catalog.typeChart.effectiveness(m!.type, typesOf(p.speciesId))));
        s += offense - defense;
      }
      return s;
    };
    return [...bench].sort((a, b) => score(b) - score(a))[0]!.uid;
  }
}
