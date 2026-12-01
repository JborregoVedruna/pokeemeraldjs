import type { BattlerRef } from '../../../battle/BattleTypes';
import type { Weather } from '../../../battle/Weather';
import { applyAccuracyStage } from '../../../mechanics/StatStages';
import type { Move, MoveEffect } from '../../../pokemon/Move';
import type { PokemonData } from '../../../pokemon/PokemonInstance';
import type { PokemonType } from '../../../pokemon/PokemonType';
import { clampStage, type BattleStat } from '../../../pokemon/Stats';
import type { MajorStatusKind } from '../../../pokemon/StatusCondition';
import type { DamageCalculator } from '../../DamageCalculator';
import type { RandomSource } from '../../RandomSource';
import type { BattleCatalog } from './BattleCatalog';
import { STRUGGLE } from './BattleCatalog';
import { opponentOf, refKey, type BattleDraft } from './BattleDraft';
import { buildStatus, canReceiveStatus, statusFromEffect } from './StatusRules';

/** Claves de stats tal y como aparecen en moves.json -> BattleStat. */
const STAT_KEYS: Readonly<Record<string, BattleStat>> = {
  attack: 'attack', defense: 'defense', speed: 'speed',
  spAttack: 'spAttack', spAtk: 'spAttack', spDefense: 'spDefense', spDef: 'spDefense',
  accuracy: 'accuracy', evasion: 'evasion',
};

const SELF_TARGETS = new Set(['user', 'users_field', 'user_and_ally', 'field', 'user_or_ally']);

const WEATHER_FROM_PARAM: Readonly<Record<string, Weather>> = { rain: 'rain', sun: 'sun', sandstorm: 'sandstorm', hail: 'hail', snow: 'snow' };

/**
 * Ejecuta un movimiento sobre el borrador del combate. Implementa los efectos
 * más frecuentes de los datos exportados; el resto se comporta como un golpe
 * normal (si hace daño) o informa de que aún no está implementado.
 */
export class MoveExecutor {
  constructor(
    private readonly catalog: BattleCatalog,
    private readonly damage: DamageCalculator,
    private readonly random: RandomSource,
  ) {}

  typesOf(pokemon: PokemonData): readonly PokemonType[] {
    return this.catalog.species.get(pokemon.speciesId)?.types ?? ['normal'];
  }

  /** Devuelve false si el usuario no llega a actuar (dormido, congelado, paralizado...). */
  canAct(draft: BattleDraft, ref: BattlerRef): boolean {
    const mon = draft.pokemon(ref);
    if (!mon || mon.currentHp === 0) return false;
    const battleId = draft.id;
    const name = { pokemon: this.nameOf(draft, ref) };

    if (draft.hasVolatile(ref, 'recharging')) {
      draft.removeVolatile(ref, 'recharging');
      draft.message('must_recharge', name);
      return false;
    }
    const status = mon.status;
    if (status.kind === 'sleep') {
      const turnsLeft = status.turnsLeft - 1;
      if (turnsLeft > 0) {
        draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'sleep', turnsLeft } });
        draft.message('fast_asleep', name);
        return false;
      }
      draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
      draft.emit({ type: 'battle.status_cured', battleId, target: ref, status: 'sleep' });
      draft.message('woke_up', name);
    }
    if (status.kind === 'freeze') {
      if (this.random.nextInt(5) !== 0) {
        draft.message('frozen_solid', name);
        return false;
      }
      draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
      draft.emit({ type: 'battle.status_cured', battleId, target: ref, status: 'freeze' });
      draft.message('thawed', name);
    }
    if (draft.hasVolatile(ref, 'flinch')) {
      draft.message('flinched', name);
      return false;
    }
    if (status.kind === 'paralysis' && this.random.nextInt(4) === 0) {
      draft.message('fully_paralyzed', name);
      return false;
    }
    return true;
  }

  execute(draft: BattleDraft, userRef: BattlerRef, moveSlot: number, requestedTarget: BattlerRef): void {
    draft.acted.add(refKey(userRef));
    if (!this.canAct(draft, userRef)) return;
    const user = draft.pokemon(userRef);
    if (!user) return;

    const slot = user.moves[moveSlot];
    const move = slot ? this.catalog.moves.get(slot.moveId) : STRUGGLE;
    if (!move) throw new Error(`Movimiento desconocido ${slot?.moveId}`);
    if (slot) {
      draft.updatePokemon(userRef.side, user.uid, {
        moves: user.moves.map((m, i) => (i === moveSlot ? { ...m, pp: Math.max(0, m.pp - 1) } : m)),
      });
    }
    const repeated = draft.battler(userRef)?.lastMoveId === move.id;
    draft.updateBattler(userRef, { lastMoveId: move.id });

    const selfTarget = SELF_TARGETS.has(move.target);
    const targetRef = selfTarget ? userRef : this.resolveTarget(draft, userRef, requestedTarget);
    draft.emit({ type: 'battle.move_used', battleId: draft.id, user: userRef, moveId: move.id, targets: targetRef ? [targetRef] : [] });
    if (!targetRef) {
      draft.message('no_target');
      return;
    }

    if (!selfTarget && draft.hasVolatile(targetRef, 'protect') && move.flags.protectable) {
      draft.message('protected', { pokemon: this.nameOf(draft, targetRef) });
      return;
    }

    if (!selfTarget && !this.hits(draft, userRef, targetRef, move)) {
      draft.emit({ type: 'battle.move_missed', battleId: draft.id, user: userRef, target: targetRef });
      if (move.effect.kind === 'recoil_if_miss') {
        this.dealDamage(draft, userRef, Math.floor((draft.pokemon(userRef)?.stats.hp ?? 0) / 2), 1, false);
        draft.message('kept_going_and_crashed', { pokemon: this.nameOf(draft, userRef) });
      }
      return;
    }

    if (move.category !== 'status' || move.power > 0 || move.effect.kind === 'level_damage' || move.effect.kind === 'ohko') {
      this.executeDamaging(draft, userRef, targetRef, move);
    } else {
      this.executeStatus(draft, userRef, targetRef, move, repeated);
    }
  }

  // ----------------------------------------------------------------- daño

  private executeDamaging(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): void {
    const user = draft.pokemon(userRef);
    const target = draft.pokemon(targetRef);
    const userB = draft.battler(userRef);
    const targetB = draft.battler(targetRef);
    if (!user || !target || !userB || !targetB) return;
    const effectiveness = this.catalog.typeChart.effectiveness(move.type, this.typesOf(target));

    let amount: number;
    let critical = false;
    let finalEffectiveness = move.type === 'mystery' ? 1 : effectiveness;
    if (move.effect.kind === 'level_damage') {
      if (effectiveness === 0) return this.immune(draft, targetRef);
      amount = user.level;
      finalEffectiveness = 1;
    } else if (move.effect.kind === 'ohko') {
      if (effectiveness === 0 || target.level > user.level) return this.immune(draft, targetRef);
      amount = target.currentHp;
      draft.message('one_hit_ko');
    } else {
      const sideConditions = draft.side(targetRef.side).conditions;
      const result = this.damage.calculate(
        {
          attacker: { pokemon: user, types: this.typesOf(user), stages: userB.stages, abilityId: user.abilityId },
          defender: { pokemon: target, types: this.typesOf(target), stages: targetB.stages, abilityId: target.abilityId },
          move,
          weather: draft.weather.weather,
          typeChart: this.catalog.typeChart,
          isDoubleBattle: draft.isDouble,
          targetsCount: 1,
          screens: { reflect: sideConditions.reflectTurns > 0, lightScreen: sideConditions.lightScreenTurns > 0 },
          extraCritStages: draft.hasVolatile(userRef, 'focus_energy') ? 2 : 0,
        },
        this.random,
      );
      if (result.immune) return this.immune(draft, targetRef);
      amount = result.damage;
      critical = result.critical;
      finalEffectiveness = move.type === 'mystery' ? 1 : result.effectiveness;
    }

    if (move.effect.kind === 'false_swipe') amount = Math.min(amount, target.currentHp - 1);
    const dealt = this.dealDamage(draft, targetRef, amount, finalEffectiveness, critical);
    if (critical) draft.message('critical_hit');
    if (finalEffectiveness > 1) draft.message('super_effective');
    else if (finalEffectiveness > 0 && finalEffectiveness < 1) draft.message('not_very_effective');

    const recoilPct = move.effect.kind === 'recoil' ? Number(move.effect.params?.['recoilPercentage'] ?? 25) : 0;
    if (recoilPct > 0 && dealt > 0 && user.abilityId !== 'rock_head') {
      this.dealDamage(draft, userRef, Math.max(1, Math.floor((dealt * recoilPct) / 100)), 1, false);
      draft.message('hit_with_recoil', { pokemon: this.nameOf(draft, userRef) });
    }
    if (move.effect.kind === 'struggle') {
      this.dealDamage(draft, userRef, Math.max(1, Math.floor(user.stats.hp / 4)), 1, false);
      draft.message('hit_with_recoil', { pokemon: this.nameOf(draft, userRef) });
    }

    for (const effect of move.secondaryEffects) this.applySecondary(draft, userRef, targetRef, move, effect, dealt);
  }

  private applySecondary(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move, effect: MoveEffect, dealt: number): void {
    const self = effect.params?.['self'] === true;
    const ref = self ? userRef : targetRef;
    const mon = draft.pokemon(ref);
    if (!mon || (mon.currentHp === 0 && effect.kind !== 'absorb')) return;
    if (effect.chance !== null && effect.chance < 100 && this.random.nextInt(100) >= effect.chance) return;
    if (!self && mon.abilityId === 'shield_dust') return;

    const status = statusFromEffect(effect.kind);
    if (status) {
      this.tryStatus(draft, ref, status, move, false);
      return;
    }
    switch (effect.kind) {
      case 'flinch':
        // Solo hace retroceder si el objetivo aún no ha actuado este turno.
        if (!draft.acted.has(refKey(ref)) && mon.abilityId !== 'inner_focus') draft.addVolatile(ref, 'flinch');
        return;
      case 'absorb': {
        const pct = Number(effect.params?.['absorbPercentage'] ?? 50);
        this.heal(draft, userRef, Math.max(1, Math.floor((dealt * pct) / 100)));
        draft.message('drained', { pokemon: this.nameOf(draft, targetRef) });
        return;
      }
      case 'recharge':
        draft.addVolatile(userRef, 'recharging');
        return;
      case 'stat_minus':
      case 'stat_plus':
      case 'stat_change_effect_minus':
      case 'stat_change_effect_plus':
        this.applyStatParams(draft, ref, effect, effect.kind.endsWith('minus') ? -1 : 1);
        return;
      default:
        // confusion, wrap, thrash… pendientes de implementar.
        return;
    }
  }

  // --------------------------------------------------------------- estado

  private executeStatus(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move, repeated: boolean): void {
    switch (move.effect.kind) {
      case 'stat_change':
        // Subidas sobre uno mismo (Danza Espada), bajadas sobre el rival (Gruñido).
        for (const e of move.secondaryEffects) {
          const lowering = e.kind.endsWith('minus');
          const ref = lowering ? (move.target === 'user' ? userRef : this.resolveTarget(draft, userRef, targetRef) ?? targetRef) : userRef;
          this.applyStatParams(draft, ref, e, lowering ? -1 : 1);
        }
        return;
      case 'non_volatile_status': {
        const status = statusFromEffect(move.effect.params?.['nonVolatileStatus']);
        if (status) this.tryStatus(draft, targetRef, status, move, true);
        return;
      }
      case 'restore_hp': {
        const mon = draft.pokemon(userRef);
        if (!mon) return;
        if (mon.currentHp === mon.stats.hp) {
          draft.message('hp_full', { pokemon: this.nameOf(draft, userRef) });
          return;
        }
        this.heal(draft, userRef, Math.floor(mon.stats.hp / 2));
        return;
      }
      case 'weather': {
        const w = WEATHER_FROM_PARAM[String(move.effect.params?.['weatherType'] ?? '')];
        if (!w || draft.weather.weather === w) {
          draft.message('but_it_failed');
          return;
        }
        draft.weather = { weather: w, turnsLeft: 5 };
        draft.emit({ type: 'battle.weather_changed', battleId: draft.id, weather: w });
        return;
      }
      case 'focus_energy':
        draft.addVolatile(userRef, 'focus_energy');
        draft.message('getting_pumped', { pokemon: this.nameOf(draft, userRef) });
        return;
      case 'protect':
        // Uso consecutivo: falla (simplificado; el original usa probabilidad decreciente).
        if (repeated) {
          draft.message('but_it_failed');
          return;
        }
        draft.addVolatile(userRef, 'protect');
        draft.message('protected_itself', { pokemon: this.nameOf(draft, userRef) });
        return;
      default:
        draft.message('move_not_implemented', { move: move.id });
    }
  }

  // ------------------------------------------------------------- utilidades

  private resolveTarget(draft: BattleDraft, userRef: BattlerRef, requested: BattlerRef): BattlerRef | null {
    for (const ref of [requested, ...draft.activeRefs(opponentOf(userRef.side))]) {
      if (ref.side === userRef.side) continue;
      const mon = draft.pokemon(ref);
      if (mon && mon.currentHp > 0) return ref;
    }
    return null;
  }

  private hits(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): boolean {
    const user = draft.pokemon(userRef);
    const target = draft.pokemon(targetRef);
    if (!user || !target) return false;
    if (move.effect.kind === 'ohko') return this.random.nextInt(100) < 30 + (user.level - target.level);
    if (move.accuracy === 0) return true;
    const acc = applyAccuracyStage(move.accuracy, draft.battler(userRef)?.stages.accuracy ?? 0, draft.battler(targetRef)?.stages.evasion ?? 0);
    return this.random.nextInt(100) < acc;
  }

  private immune(draft: BattleDraft, targetRef: BattlerRef): void {
    draft.message('doesnt_affect', { pokemon: this.nameOf(draft, targetRef) });
  }

  /** Resta PS y emite el evento. Devuelve el daño realmente infligido. */
  dealDamage(draft: BattleDraft, ref: BattlerRef, amount: number, effectiveness: number, critical: boolean): number {
    const mon = draft.pokemon(ref);
    if (!mon) return 0;
    const hpBefore = mon.currentHp;
    const hpAfter = Math.max(0, hpBefore - Math.max(0, Math.floor(amount)));
    draft.updatePokemon(ref.side, mon.uid, { currentHp: hpAfter });
    draft.emit({
      type: 'battle.damage_dealt', battleId: draft.id, target: ref, amount: hpBefore - hpAfter,
      hpBefore, hpAfter, maxHp: mon.stats.hp, effectiveness, critical,
    });
    return hpBefore - hpAfter;
  }

  heal(draft: BattleDraft, ref: BattlerRef, amount: number): void {
    const mon = draft.pokemon(ref);
    if (!mon || mon.currentHp === 0) return;
    const hpBefore = mon.currentHp;
    const hpAfter = Math.min(mon.stats.hp, hpBefore + Math.max(0, Math.floor(amount)));
    if (hpAfter === hpBefore) return;
    draft.updatePokemon(ref.side, mon.uid, { currentHp: hpAfter });
    draft.emit({ type: 'battle.healed', battleId: draft.id, target: ref, hpBefore, hpAfter, maxHp: mon.stats.hp });
  }

  tryStatus(draft: BattleDraft, ref: BattlerRef, kind: MajorStatusKind, move: Move, announceFailure: boolean): boolean {
    const mon = draft.pokemon(ref);
    if (!mon) return false;
    const types = this.typesOf(mon);
    // Onda Trueno y similares no afectan a quien es inmune al tipo del movimiento.
    const typeImmune = move.category === 'status' && move.type !== 'normal' && this.catalog.typeChart.effectiveness(move.type, types) === 0;
    if (typeImmune || !canReceiveStatus(mon, types, kind, draft.weather.weather)) {
      if (announceFailure) draft.message(mon.status.kind === kind ? 'already_has_status' : 'but_it_failed', { pokemon: this.nameOf(draft, ref) });
      return false;
    }
    draft.updatePokemon(ref.side, mon.uid, { status: buildStatus(kind, this.random) });
    draft.emit({ type: 'battle.status_applied', battleId: draft.id, target: ref, status: kind });
    return true;
  }

  private applyStatParams(draft: BattleDraft, ref: BattlerRef, effect: MoveEffect, sign: 1 | -1): void {
    const mon = draft.pokemon(ref);
    if (!draft.battler(ref) || !mon || mon.currentHp === 0) return;
    for (const [key, raw] of Object.entries(effect.params ?? {})) {
      const stat = STAT_KEYS[key];
      const amount = typeof raw === 'number' ? raw : 0;
      if (!stat || amount <= 0) continue;
      if (sign < 0 && (mon.abilityId === 'clear_body' || mon.abilityId === 'white_smoke')) {
        draft.message('stats_protected', { pokemon: this.nameOf(draft, ref) });
        return;
      }
      const stages = draft.battler(ref)?.stages;
      if (!stages) return;
      const current = stages[stat];
      const next = clampStage(current + sign * amount);
      if (next === current) {
        draft.message(sign > 0 ? 'stat_wont_go_higher' : 'stat_wont_go_lower', { pokemon: this.nameOf(draft, ref), stat });
        continue;
      }
      draft.updateBattler(ref, { stages: { ...stages, [stat]: next } });
      draft.emit({ type: 'battle.stat_changed', battleId: draft.id, target: ref, stat, delta: next - current, newStage: next });
    }
  }

  nameOf(draft: BattleDraft, ref: BattlerRef): string {
    const mon = draft.pokemon(ref);
    if (!mon) return '';
    return mon.nickname ?? this.catalog.species.get(mon.speciesId)?.name ?? mon.speciesId;
  }
}
