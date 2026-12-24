import { gen } from '../../config/BattleRules';
import { applyModifier, uq } from '../../mechanics/FixedPoint';
import { applyStatStage } from '../../mechanics/StatStages';
import type { DamageCalculator, DamageContext, DamageResult } from '../DamageCalculator';
import type { RandomSource } from '../RandomSource';

/** Probabilidad de crítico 1/X por etapa (sGen7CriticalHitOdds y compañía); de la 6.ª en adelante, 3 o más etapas = siempre. */
const critOdds = (generation: number): readonly number[] =>
  generation >= 7 ? [24, 8, 2, 1, 1] : generation === 6 ? [16, 8, 2, 1, 1] : generation === 2 ? [256 / 17, 8, 4, 256 / 85, 2] : [16, 8, 4, 3, 2];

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
  /** La probabilidad de golpe crítico en ese nivel, según la generación elegida. */
  criticalHitChance(stage: number, rules?: DamageContext['rules']): number {
    return 1 / (critOdds(gen(rules, 'critChance'))[Math.max(0, Math.min(4, stage))] ?? 1);
  }

  /** El daño de un golpe (CalculateMoveDamage): fórmula, crítico, clima, STAB, tipos y tirada al azar. */
  calculate(ctx: DamageContext, random: RandomSource): DamageResult {
    const { move, attacker, defender } = ctx;
    const effectiveness = this.effectiveness(ctx);
    const stab = attacker.types.includes(move.type) && move.type !== 'mystery';
    if (move.category === 'status' || move.power <= 0) {
      return { ...NO_DAMAGE, critical: false, effectiveness, stab };
    }
    if (effectiveness === 0) return { ...NO_DAMAGE, immune: true, critical: false, effectiveness, stab };

    const critical = ctx.forceCritical ?? this.rollCritical(ctx, random);
    const physical = move.category === 'physical';
    const level = attacker.pokemon.level;
    const atkItem = ctx.items?.attacker ?? null;
    const defItem = ctx.items?.defender ?? null;
    const species = attacker.pokemon.speciesId as string;
    const defSpecies = defender.pokemon.speciesId as string;

    // --- Potencia (CalcMoveBasePowerAfterModifiers: objetos del atacante) ---
    let powerMod = uq(1);
    let gemUsed = false;
    switch (atkItem?.effect) {
      case 'type_power':
      case 'plate':
        if (atkItem.type === move.type) powerMod = uq(1 + (atkItem.param || 20) / 100);
        break;
      case 'gems':
        if (atkItem.type === move.type) {
          powerMod = uq(1 + (atkItem.param || 30) / 100);
          gemUsed = true;
        }
        break;
      case 'muscle_band':
        if (physical) powerMod = uq(1 + (atkItem.param || 10) / 100);
        break;
      case 'wise_glasses':
        if (!physical) powerMod = uq(1 + (atkItem.param || 10) / 100);
        break;
      case 'punching_glove':
        if (move.flags.punch) powerMod = uq(1.1);
        break;
      case 'soul_dew':
        // B_SOUL_DEW_BOOST Gen 7+: +20 % a los movimientos Psíquico y Dragón de Latios y Latias; antes, +50 % a los especiales.
        if (gen(ctx.rules, 'soulDewBoost') < 7) powerMod = (species === 'latios' || species === 'latias') && !physical ? uq(1.5) : powerMod;
        else if ((species === 'latios' || species === 'latias') && (move.type === 'psychic' || move.type === 'dragon')) powerMod = uq(1.2);
        break;
      case 'adamant_orb':
        if (species.startsWith('dialga') && (move.type === 'dragon' || move.type === 'steel')) powerMod = uq(1.2);
        break;
      case 'lustrous_orb':
        if (species.startsWith('palkia') && (move.type === 'dragon' || move.type === 'water')) powerMod = uq(1.2);
        break;
      case 'griseous_orb':
        if (species.startsWith('giratina') && (move.type === 'dragon' || move.type === 'ghost')) powerMod = uq(1.2);
        break;
      default:
        break;
    }
    // Habilidades que cambian la potencia (CalcMoveBasePowerAfterModifiers).
    const ac = ctx.abilityContext ?? {};
    const atkAb = attacker.abilityId;
    const defAb = defender.abilityId;
    const traits = move.traits ?? [];
    const mods: number[] = [];
    if (atkAb === 'technician' && move.power <= 60) mods.push(1.5);
    if (atkAb === 'flare_boost' && !physical && attacker.pokemon.status.kind === 'burn') mods.push(1.5);
    if (atkAb === 'toxic_boost' && physical && (attacker.pokemon.status.kind === 'poison' || attacker.pokemon.status.kind === 'toxic')) mods.push(1.5);
    if (atkAb === 'reckless' && (move.effect.kind === 'recoil' || move.effect.kind === 'recoil_if_miss')) mods.push(1.2);
    if (atkAb === 'iron_fist' && move.flags.punch) mods.push(1.2);
    if (atkAb === 'sheer_force' && ac.sheerForce) mods.push(5325 / 4096);
    if (atkAb === 'sand_force' && ctx.weather === 'sandstorm' && ['rock', 'ground', 'steel'].includes(move.type)) mods.push(5325 / 4096);
    if (atkAb === 'rivalry' && attacker.pokemon.gender !== 'genderless' && defender.pokemon.gender !== 'genderless') mods.push(attacker.pokemon.gender === defender.pokemon.gender ? 1.25 : 0.75);
    if (atkAb === 'analytic' && ac.attackerMovesLast) mods.push(5325 / 4096);
    if (atkAb === 'tough_claws' && ac.contact) mods.push(5325 / 4096);
    if (atkAb === 'strong_jaw' && move.flags.bite) mods.push(1.5);
    if (atkAb === 'mega_launcher' && traits.includes('pulseMove')) mods.push(1.5);
    if (atkAb === 'sharpness' && traits.includes('slicingMove')) mods.push(1.5);
    if (atkAb === 'punk_rock' && move.flags.sound) mods.push(5325 / 4096);
    if (atkAb === 'fire_mane' && move.type === 'fire') mods.push(1.5);
    if (atkAb === 'steelworker' && move.type === 'steel') mods.push(1.5);
    if ((atkAb === 'steely_spirit' || ac.attackerAlly === 'steely_spirit') && move.type === 'steel') mods.push(1.5);
    if (atkAb === 'water_bubble' && move.type === 'water') mods.push(2);
    if (atkAb === 'dragons_maw' && move.type === 'dragon') mods.push(1.5);
    if (atkAb === 'transistor' && move.type === 'electric') mods.push(gen(ctx.rules, 'transistorBoost') >= 9 ? 5325 / 4096 : 1.5);
    if (atkAb === 'rocky_payload' && move.type === 'rock') mods.push(1.5);
    if (atkAb === 'stakeout' && ac.defenderJustEntered) mods.push(2);
    if (atkAb === 'supreme_overlord' && (ac.faintedAllies ?? 0) > 0) mods.push(1 + 0.1 * Math.min(5, ac.faintedAllies ?? 0));
    if (ac.attackerAlly === 'battery' && !physical) mods.push(5325 / 4096);
    if (ac.attackerAlly === 'power_spot') mods.push(5325 / 4096);
    if (defAb === 'heatproof' && move.type === 'fire') mods.push(0.5);
    if (defAb === 'dry_skin' && move.type === 'fire') mods.push(1.25);
    // Aura Feérica / Oscura (×1,33; con Rompeaura ×0,75).
    const auras = ac.auras ?? [];
    if ((move.type === 'fairy' && auras.includes('fairy_aura')) || (move.type === 'dark' && auras.includes('dark_aura'))) mods.push(auras.includes('aura_break') ? 0.75 : 5448 / 4096);
    let abilityPower = move.power;
    for (const m of mods) abilityPower = applyModifier(uq(m), abilityPower);
    const power = Math.max(1, ctx.minimumPower ?? 1, applyModifier(powerMod, abilityPower));

    // --- Stat de ataque ---
    // Ignorante: el atacante no mira las subidas de Defensa del objetivo; el defensor, las de Ataque del atacante.
    const atkStage = defAb === 'unaware' ? 0 : physical ? attacker.stages.attack : attacker.stages.spAttack;
    let attack = applyStatStage(physical ? attacker.pokemon.stats.attack : attacker.pokemon.stats.spAttack, critical ? Math.max(0, atkStage) : atkStage);
    let atkMod = uq(1);
    if (physical && (attacker.abilityId === 'huge_power' || attacker.abilityId === 'pure_power')) atkMod = uq(2);
    if (physical && attacker.abilityId === 'guts' && attacker.pokemon.status.kind !== 'none') atkMod = uq(1.5);
    const pinchType = PINCH_ABILITIES[attacker.abilityId];
    if (pinchType === move.type && attacker.pokemon.currentHp <= Math.floor(attacker.pokemon.stats.hp / 3)) atkMod = uq(1.5);
    if (defender.abilityId === 'thick_fat' && (move.type === 'fire' || move.type === 'ice')) atkMod = uq(0.5);
    attack = applyModifier(atkMod, attack);
    // Más habilidades de CalcAttackStat.
    const attackMods: number[] = [];
    if (atkAb === 'hustle' && physical) attackMods.push(1.5);
    if (atkAb === 'gorilla_tactics' && physical) attackMods.push(1.5);
    if (atkAb === 'solar_power' && !physical && (ctx.weather === 'sun' || ctx.weather === 'harsh_sun')) attackMods.push(1.5);
    if (atkAb === 'defeatist' && attacker.pokemon.currentHp <= Math.floor(attacker.pokemon.stats.hp / 2)) attackMods.push(0.5);
    if (atkAb === 'slow_start' && physical && ac.slowStart) attackMods.push(0.5);
    if ((atkAb === 'plus' || atkAb === 'minus') && !physical && (ac.attackerAlly === (atkAb === 'plus' ? 'minus' : 'plus') || (ac.attackerAlly === atkAb && gen(ctx.rules, 'plusMinusInteraction') >= 5))) attackMods.push(1.5);
    if (ac.flashFire && move.type === 'fire') attackMods.push(1.5);
    if ((atkAb === 'flower_gift' || ac.attackerAlly === 'flower_gift') && physical && (ctx.weather === 'sun' || ctx.weather === 'harsh_sun')) attackMods.push(1.5);
    if (atkAb === 'orichalcum_pulse' && physical && (ctx.weather === 'sun' || ctx.weather === 'harsh_sun')) attackMods.push(5461 / 4096);
    if (atkAb === 'hadron_engine' && !physical && ac.terrain === 'electric') attackMods.push(5461 / 4096);
    if (ac.attackerParadox === (physical ? 'attack' : 'spAttack')) attackMods.push(5325 / 4096);
    if (defAb === 'water_bubble' && move.type === 'fire') attackMods.push(0.5);
    if (defAb === 'purifying_salt' && move.type === 'ghost') attackMods.push(0.5);
    // Espada / Tablilla / Vasija de la ruina de otros: ×0,75 al Ataque / At. Esp. del atacante.
    if ((ac.ruinAgainstAttacker ?? []).includes(physical ? 'tablets_of_ruin' : 'vessel_of_ruin')) attackMods.push(0.75);
    for (const m of attackMods) attack = applyModifier(uq(m), attack);
    // CalcAttackStat: Cinta Elegida, Gafas Elegidas, Hueso Grueso (Cubone/Marowak), Diente Marino (Clamperl), Bolaluminosa (Pikachu).
    if (physical && atkItem?.effect === 'choice_band') attack = applyModifier(uq(1.5), attack);
    if (!physical && atkItem?.effect === 'choice_specs') attack = applyModifier(uq(1.5), attack);
    if (physical && atkItem?.effect === 'thick_club' && (species.startsWith('cubone') || species.startsWith('marowak'))) attack = applyModifier(uq(2), attack);
    if (!physical && atkItem?.effect === 'deep_sea_tooth' && species === 'clamperl') attack = applyModifier(uq(2), attack);
    if (atkItem?.effect === 'light_ball' && species.startsWith('pikachu') && (!physical || gen(ctx.rules, 'lightBallAttackBoost') >= 4)) attack = applyModifier(uq(2), attack);

    // --- Stat de defensa ---
    const defStage = atkAb === 'unaware' ? 0 : physical ? defender.stages.defense : defender.stages.spDefense;
    let defense = applyStatStage(physical ? defender.pokemon.stats.defense : defender.pokemon.stats.spDefense, critical ? Math.min(0, defStage) : defStage);
    if (!physical && ctx.weather === 'sandstorm' && defender.types.includes('rock') && gen(ctx.rules, 'sandstormSpdefBoost') >= 4) defense = applyModifier(uq(1.5), defense);
    if (physical && ctx.weather === 'snow' && defender.types.includes('ice')) defense = applyModifier(uq(1.5), defense);
    // CalcDefenseStat: Escama Marina (Clamperl), Polvo Metálico (Ditto), Mineral Evolutivo y Chaleco Asalto.
    if (!physical && defItem?.effect === 'deep_sea_scale' && defSpecies === 'clamperl') defense = applyModifier(uq(2), defense);
    if (physical && defItem?.effect === 'metal_powder' && defSpecies === 'ditto') defense = applyModifier(uq(2), defense);
    if (defItem?.effect === 'eviolite' && ctx.defenderCanEvolve) defense = applyModifier(uq(1.5), defense);
    if (!physical && defItem?.effect === 'assault_vest') defense = applyModifier(uq(1.5), defense);
    if (!physical && defItem?.effect === 'soul_dew' && (defSpecies === 'latios' || defSpecies === 'latias') && gen(ctx.rules, 'soulDewBoost') < 7) defense = applyModifier(uq(1.5), defense);
    // Explosión y Autodestrucción, hasta la 4.ª generación, bajaban la Defensa a la mitad.
    if (traits.includes('explosion') && gen(ctx.rules, 'explosionDefense') < 5) defense = Math.floor(defense / 2);
    // Habilidades de CalcDefenseStat: Escama Especial, Pelaje Recio, Pelaje Hierba, Don Floral, Paleosíntesis, ruina.
    const defMods: number[] = [];
    if (defAb === 'marvel_scale' && physical && defender.pokemon.status.kind !== 'none') defMods.push(1.5);
    if (defAb === 'fur_coat' && physical) defMods.push(2);
    if (defAb === 'grass_pelt' && physical && ac.terrain === 'grassy') defMods.push(1.5);
    if ((defAb === 'flower_gift' || ac.defenderAlly === 'flower_gift') && !physical && (ctx.weather === 'sun' || ctx.weather === 'harsh_sun')) defMods.push(1.5);
    if (ac.defenderParadox === (physical ? 'defense' : 'spDefense')) defMods.push(5325 / 4096);
    if ((ac.ruinAgainstDefender ?? []).includes(physical ? 'sword_of_ruin' : 'beads_of_ruin')) defMods.push(0.75);
    for (const m of defMods) defense = applyModifier(uq(m), defense);
    defense = Math.max(1, defense);

    // --- Daño base y modificadores (en el orden del original) ---
    // Mismo orden de operaciones enteras que CalculateBaseDamage: Pot·Atq·(2N/5+2) / Def / 50 + 2
    let dmg = Math.floor(Math.floor((power * attack * (Math.floor((2 * level) / 5) + 2)) / defense) / 50) + 2;
    // B_MULTIPLE_TARGETS_DMG: antes de la 4.ª, la mitad a los dos rivales y entero a todos los del campo.
    const spread = gen(ctx.rules, 'multipleTargetsDmg') >= 4 ? 0.75 : move.target === 'all_others' ? 1 : 0.5;
    if (ctx.isDoubleBattle && ctx.targetsCount >= 2) dmg = applyModifier(uq(spread), dmg);
    dmg = applyModifier(this.weatherModifier(ctx), dmg);
    // Francotirador: el crítico hace ×2,25 (antes de la 6.ª, ×2 y ×3).
    if (critical) dmg = applyModifier(uq((gen(ctx.rules, 'critMultiplier') >= 6 ? 1.5 : 2) * (atkAb === 'sniper' ? 1.5 : 1)), dmg);

    const roll = ctx.fixedRoll ?? 100 - random.nextInt(16);
    dmg = Math.floor((dmg * roll) / 100);

    if (ctx.stabMultiplier !== undefined) dmg = applyModifier(uq(ctx.stabMultiplier), dmg);
    else if (stab) dmg = applyModifier(attacker.abilityId === 'adaptability' ? uq(2) : uq(1.5), dmg);
    dmg = applyModifier(uq(effectiveness), dmg);
    if (physical && attacker.pokemon.status.kind === 'burn' && attacker.abilityId !== 'guts' && (move.effect.kind !== 'facade' || gen(ctx.rules, 'burnFacadeDmg') < 6)) dmg = applyModifier(uq(0.5), dmg);
    if (!physical && attacker.pokemon.status.kind === 'frostbite') dmg = applyModifier(uq(0.5), dmg);
    const screen = physical ? ctx.screens.reflect : ctx.screens.lightScreen;
    if (screen && !critical && atkAb !== 'infiltrator') dmg = applyModifier(ctx.isDoubleBattle ? uq(0.667) : uq(0.5), dmg);
    // Modificadores finales de habilidades (CalcFinalModifier).
    const finals: number[] = [];
    if (atkAb === 'tinted_lens' && effectiveness < 1) finals.push(2);
    if (atkAb === 'neuroforce' && effectiveness > 1) finals.push(1.25);
    if ((defAb === 'multiscale' || defAb === 'shadow_shield') && defender.pokemon.currentHp === defender.pokemon.stats.hp) finals.push(0.5);
    if ((defAb === 'filter' || defAb === 'solid_rock' || defAb === 'prism_armor') && effectiveness > 1) finals.push(0.75);
    if (defAb === 'aura_guard' && ac.contact) finals.push(0.5);
    if (defAb === 'fluffy' && ac.contact && move.type !== 'fire') finals.push(0.5);
    if (defAb === 'fluffy' && move.type === 'fire' && !ac.contact) finals.push(2);
    if (defAb === 'ice_scales' && !physical) finals.push(0.5);
    if (defAb === 'punk_rock' && move.flags.sound) finals.push(0.5);
    if (ac.defenderAlly === 'friend_guard') finals.push(0.75);
    for (const m of finals) dmg = applyModifier(uq(m), dmg);
    // Modificadores finales de objetos: Cinta Experto (+20 % si es supereficaz), Vidasfera (×5324/4096) y las bayas
    // que reducen a la mitad un golpe supereficaz de su tipo (la Baya Chilan, cualquier golpe Normal).
    if (atkItem?.effect === 'expert_belt' && effectiveness > 1) dmg = applyModifier(uq(1 + (atkItem.param || 20) / 100), dmg);
    if (atkItem?.effect === 'life_orb') dmg = applyModifier(uq(5324 / 4096), dmg);
    let resistBerryUsed = false;
    if (defItem?.effect === 'resist_berry' && defItem.type === move.type && (effectiveness > 1 || move.type === 'normal')) {
      dmg = applyModifier(uq(0.5), dmg);
      resistBerryUsed = true;
    }

    return {
      damage: Math.max(1, dmg), critical, effectiveness, stab, randomFactor: roll / 100, immune: false,
      ...(gemUsed ? { gemUsed } : {}),
      ...(resistBerryUsed ? { resistBerryUsed } : {}),
    };
  }

  /** La efectividad de su tipo contra el defensor, con las inmunidades por habilidad. */
  private effectiveness(ctx: DamageContext): number {
    if (ctx.defender.abilityId === 'levitate' && ctx.move.type === 'ground') return 0;
    // Intrépido / Ojo Mental: Normal y Lucha dan a los Fantasma.
    if ((ctx.attacker.abilityId === 'scrappy' || ctx.attacker.abilityId === 'minds_eye') && (ctx.move.type === 'normal' || ctx.move.type === 'fighting') && ctx.typeChart.multiplier(ctx.move.type, 'ghost') === 0) {
      return ctx.typeChart.effectiveness(ctx.move.type, ctx.defender.types.filter((t) => t !== 'ghost'));
    }
    if (ctx.defender.abilityId === 'wonder_guard') {
      const e = ctx.typeChart.effectiveness(ctx.move.type, ctx.defender.types);
      return e > 1 ? e : 0;
    }
    return ctx.typeChart.effectiveness(ctx.move.type, ctx.defender.types);
  }

  /** Lo que el sol o la lluvia le cambian al daño de Fuego y Agua (GetWeatherDamageModifier). */
  private weatherModifier(ctx: DamageContext): number {
    const type = ctx.move.type;
    if (type !== 'fire' && type !== 'water') return uq(1);
    const sun = ctx.weather === 'sun' || ctx.weather === 'harsh_sun';
    const rain = ctx.weather === 'rain' || ctx.weather === 'heavy_rain';
    if (sun) return type === 'fire' ? uq(1.5) : uq(0.5);
    if (rain) return type === 'water' ? uq(1.5) : uq(0.5);
    return uq(1);
  }

  /** ¿Es golpe crítico? (CalcCritChanceStage y su tirada). */
  private rollCritical(ctx: DamageContext, random: RandomSource): boolean {
    const extra = ctx.extraCritStages ?? 0;
    // CalcCritChanceStageGen1: la mitad de la Velocidad base (sobre 256), ×8 los que son dados al crítico.
    if (gen(ctx.rules, 'critChance') === 1) return random.nextInt(256) < Math.min(255, Math.floor((ctx.attackerBaseSpeed ?? 100) / 2) * (ctx.move.criticalHitStage > 0 ? 8 * ctx.move.criticalHitStage : 1) * (extra > 0 ? 2 * extra : 1));
    const chance = this.criticalHitChance(ctx.move.criticalHitStage + extra, ctx.rules);
    if (chance === 1) return true;
    return Number.isInteger(1 / chance) ? random.nextInt(1 / chance) === 0 : random.nextInt(256) < Math.round(chance * 256);
  }
}
