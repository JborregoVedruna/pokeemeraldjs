import { applyModifier, uq } from '../../mechanics/FixedPoint';
import { applyStatStage } from '../../mechanics/StatStages';
import type { DamageCalculator, DamageContext, DamageResult } from '../DamageCalculator';
import type { RandomSource } from '../RandomSource';

/** Probabilidad de crítico 1/X por etapa (generación 7+); 3 o más etapas = siempre. */
const CRIT_ODDS = [24, 8, 2, 1, 1] as const;

const PINCH_ABILITIES: Readonly<Record<string, string>> = {
  overgrow: 'grass',
  blaze: 'fire',
  torrent: 'water',
  swarm: 'bug',
};

const NO_DAMAGE: Omit<DamageResult, 'effectiveness' | 'stab' | 'critical'> = { damage: 0, randomFactor: 1, immune: false };

/**
 * Reimplementación del cálculo de daño de pokeemerald-expansion
 * (battle_util.c: CalculateBaseDamage + DAMAGE_APPLY_MODIFIER en el mismo orden):
 *   base = ⌊⌊⌊2·N/5+2⌋·Pot·Atq/Def⌋/50⌋ + 2
 *   → objetivos múltiples → clima → crítico → tirada 85-100 → STAB → tipos → quemadura → pantallas
 * Cubre las habilidades más comunes; el resto se añadirá por demanda.
 */
export class DefaultDamageCalculator implements DamageCalculator {
  criticalHitChance(stage: number): number {
    const odds = CRIT_ODDS[Math.max(0, Math.min(CRIT_ODDS.length - 1, stage))] ?? 1;
    return 1 / odds;
  }

  calculate(ctx: DamageContext, random: RandomSource): DamageResult {
    const { move, attacker, defender } = ctx;
    const effectiveness = this.effectiveness(ctx);
    const stab = attacker.types.includes(move.type) && move.type !== 'mystery';
    if (move.category === 'status' || move.power <= 0) {
      return { ...NO_DAMAGE, critical: false, effectiveness, stab };
    }
    if (effectiveness === 0) return { ...NO_DAMAGE, immune: true, critical: false, effectiveness, stab };

    const critical = ctx.forceCritical ?? this.rollCritical(move.criticalHitStage + (ctx.extraCritStages ?? 0), random);
    const physical = move.category === 'physical';
    const level = attacker.pokemon.level;

    // --- Stat de ataque ---
    const atkStage = physical ? attacker.stages.attack : attacker.stages.spAttack;
    let attack = applyStatStage(physical ? attacker.pokemon.stats.attack : attacker.pokemon.stats.spAttack, critical ? Math.max(0, atkStage) : atkStage);
    let atkMod = uq(1);
    if (physical && (attacker.abilityId === 'huge_power' || attacker.abilityId === 'pure_power')) atkMod = uq(2);
    if (physical && attacker.abilityId === 'guts' && attacker.pokemon.status.kind !== 'none') atkMod = uq(1.5);
    const pinchType = PINCH_ABILITIES[attacker.abilityId];
    if (pinchType === move.type && attacker.pokemon.currentHp <= Math.floor(attacker.pokemon.stats.hp / 3)) atkMod = uq(1.5);
    if (defender.abilityId === 'thick_fat' && (move.type === 'fire' || move.type === 'ice')) atkMod = uq(0.5);
    attack = applyModifier(atkMod, attack);

    // --- Stat de defensa ---
    const defStage = physical ? defender.stages.defense : defender.stages.spDefense;
    let defense = applyStatStage(physical ? defender.pokemon.stats.defense : defender.pokemon.stats.spDefense, critical ? Math.min(0, defStage) : defStage);
    if (!physical && ctx.weather === 'sandstorm' && defender.types.includes('rock')) defense = applyModifier(uq(1.5), defense);
    if (physical && ctx.weather === 'snow' && defender.types.includes('ice')) defense = applyModifier(uq(1.5), defense);
    defense = Math.max(1, defense);

    // --- Daño base y modificadores (en el orden del original) ---
    // Mismo orden de operaciones enteras que CalculateBaseDamage: Pot·Atq·(2N/5+2) / Def / 50 + 2
    let dmg = Math.floor(Math.floor((move.power * attack * (Math.floor((2 * level) / 5) + 2)) / defense) / 50) + 2;
    if (ctx.isDoubleBattle && ctx.targetsCount >= 2) dmg = applyModifier(uq(0.75), dmg);
    dmg = applyModifier(this.weatherModifier(ctx), dmg);
    if (critical) dmg = applyModifier(uq(1.5), dmg);

    const roll = ctx.fixedRoll ?? 100 - random.nextInt(16);
    dmg = Math.floor((dmg * roll) / 100);

    if (stab) dmg = applyModifier(attacker.abilityId === 'adaptability' ? uq(2) : uq(1.5), dmg);
    dmg = applyModifier(uq(effectiveness), dmg);
    if (physical && attacker.pokemon.status.kind === 'burn' && attacker.abilityId !== 'guts') dmg = applyModifier(uq(0.5), dmg);
    if (!physical && attacker.pokemon.status.kind === 'frostbite') dmg = applyModifier(uq(0.5), dmg);
    const screen = physical ? ctx.screens.reflect : ctx.screens.lightScreen;
    if (screen && !critical) dmg = applyModifier(ctx.isDoubleBattle ? uq(0.667) : uq(0.5), dmg);

    return { damage: Math.max(1, dmg), critical, effectiveness, stab, randomFactor: roll / 100, immune: false };
  }

  private effectiveness(ctx: DamageContext): number {
    if (ctx.defender.abilityId === 'levitate' && ctx.move.type === 'ground') return 0;
    if (ctx.defender.abilityId === 'wonder_guard') {
      const e = ctx.typeChart.effectiveness(ctx.move.type, ctx.defender.types);
      return e > 1 ? e : 0;
    }
    return ctx.typeChart.effectiveness(ctx.move.type, ctx.defender.types);
  }

  private weatherModifier(ctx: DamageContext): number {
    const type = ctx.move.type;
    if (type !== 'fire' && type !== 'water') return uq(1);
    const sun = ctx.weather === 'sun' || ctx.weather === 'harsh_sun';
    const rain = ctx.weather === 'rain' || ctx.weather === 'heavy_rain';
    if (sun) return type === 'fire' ? uq(1.5) : uq(0.5);
    if (rain) return type === 'water' ? uq(1.5) : uq(0.5);
    return uq(1);
  }

  private rollCritical(stage: number, random: RandomSource): boolean {
    const odds = CRIT_ODDS[Math.max(0, Math.min(CRIT_ODDS.length - 1, stage))] ?? 1;
    return odds === 1 || random.nextInt(odds) === 0;
  }
}
