import type { BattleAction, BattlerRef } from '../../../battle/BattleTypes';
import type { DamageCalculator } from '../../DamageCalculator';
import type { RandomSource } from '../../RandomSource';
import type { BattleCatalog } from './BattleCatalog';
import { opponentOf, type BattleDraft } from './BattleDraft';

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
    const fights = legal.filter((a): a is Extract<BattleAction, { kind: 'fight' }> => a.kind === 'fight');
    if (fights.length === 0) {
      const fallback = legal[0];
      if (!fallback) throw new Error('El rival no tiene acciones legales');
      return fallback;
    }
    if (draft.kind === 'wild') return fights[this.random.nextInt(fights.length)] ?? fights[0]!;

    const user = draft.pokemon(actor);
    const targetRef = draft.activeRefs(opponentOf(actor.side))[0];
    const target = targetRef ? draft.pokemon(targetRef) : null;
    const userB = draft.battler(actor);
    const targetB = targetRef ? draft.battler(targetRef) : null;
    if (!user || !target || !userB || !targetB) return fights[0]!;

    const typesOf = (id: string) => this.catalog.species.get(id)?.types ?? ['normal' as const];
    let best: { action: (typeof fights)[number]; score: number } | null = null;
    for (const action of fights) {
      const slot = user.moves[action.moveSlot];
      const move = slot ? this.catalog.moves.get(slot.moveId) : undefined;
      if (!move) continue;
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
      if (!best || score > best.score) best = { action, score };
    }
    return best?.action ?? fights[0]!;
  }
}
