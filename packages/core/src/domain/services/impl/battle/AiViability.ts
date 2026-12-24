import type { BattlerRef } from '../../../battle/BattleTypes';
import type { Move } from '../../../pokemon/Move';
import type { PokemonType } from '../../../pokemon/PokemonType';
import type { BattleStat } from '../../../pokemon/Stats';
import type { MajorStatusKind } from '../../../pokemon/StatusCondition';
import { fieldBenefit, weatherScore } from './AiFieldSense';
import { isExplosion, stagesOf, trait, type AiMind } from './AiMind';
import { statusFromEffect } from './StatusRules';

/** enum AIScore de battle_ai_main.h. */
export const WEAK = 1;
export const DECENT = 2;
export const GOOD = 3;
export const BEST = 4;

/** El estado que pone un movimiento de estado (GetMoveNonVolatileStatus), o null. */
export const majorOf = (move: Move): MajorStatusKind | null => statusFromEffect(move.effect.params?.['nonVolatileStatus'] as string | undefined);
/** ¿Se usa sobre uno mismo o los suyos? */
export const targetsSelf = (move: Move): boolean => ['user', 'user_and_ally', 'users_field'].includes(move.target);

const HEALS_HALF: ReadonlySet<string> = new Set(['restore_hp', 'roost', 'moonlight', 'morning_sun', 'synthesis']);
const HAZARDS: ReadonlySet<string> = new Set(['spikes', 'stealth_rock', 'sticky_web', 'toxic_spikes', 'ceaseless_edge', 'stone_axe']);
const ABILITY_CHANGERS: ReadonlySet<string> = new Set(['doodle', 'entrainment', 'gastro_acid', 'role_play', 'skill_swap', 'overwrite_ability']);
const PINCH_BERRIES: ReadonlySet<string> = new Set([
  'attack_up', 'defense_up', 'speed_up', 'sp_attack_up', 'sp_defense_up', 'critical_up', 'random_stat_up', 'custap_berry', 'micle_berry',
]);

/** encourageEncore: si el rival tiene Otra Vez, estos no suman (y si el rival acaba de usar uno, encadenárselo compensa). */
const ENCORE_BAIT: ReadonlySet<string> = new Set([
  'stat_change', 'defense_curl', 'minimize', 'autotomize', 'geomancy', 'non_volatile_status', 'dream_eater', 'mirror_move', 'haze', 'bide', 'roar', 'conversion',
  'restore_hp', 'light_screen', 'rest', 'mist', 'focus_energy', 'confuse', 'transform', 'reflect', 'metronome', 'leech_seed', 'do_nothing', 'conversion_2', 'lock_on',
  'sketch', 'sleep_talk', 'snore', 'heal_bell', 'mean_look', 'nightmare', 'curse', 'lunar_dance', 'protect', 'spikes', 'foresight', 'perish_song', 'endure', 'swagger',
  'attract', 'safeguard', 'captivate', 'morning_sun', 'synthesis', 'moonlight', 'weather', 'belly_drum', 'stat_change_half_hp', 'psych_up', 'stockpile',
  'swallow', 'spit_up', 'overwrite_ability', 'torment', 'follow_me', 'nature_power', 'charge', 'helping_hand', 'trick', 'role_play', 'assist', 'ingrain', 'magic_coat',
  'recycle', 'skill_swap', 'imprison', 'refresh', 'grudge', 'mud_sport', 'water_sport', 'camouflage', 'roost', 'gravity', 'miracle_eye', 'tailwind', 'aqua_ring',
  'magic_room', 'magnet_rise', 'gastro_acid', 'stealth_rock', 'power_swap', 'guard_swap', 'guard_split', 'sticky_web', 'lucky_chant', 'entrainment', 'heal_pulse', 'quash',
  'electrify', 'reflect_type', 'overwrite_type', 'growth', 'copycat', 'defog', 'psycho_shift', 'power_trick', 'after_you', 'bestow', 'aurora_veil', 'parting_shot', 'instruct',
  'laser_focus', 'stat_change_magnetic', 'strength_sap', 'purify', 'shore_up', 'jungle_healing', 'stuff_cheeks', 'no_retreat', 'dark_void', 'teatime', 'shed_tail', 'tidy_up',
  'first_turn_only', 'future_sight', 'reflect_damage', 'fixed_hp_damage', 'psywave', 'hit_escape', 'fell_stinger', 'fury_cutter', 'rollout', 'false_swipe', 'earthquake',
]);

/** Habilidades que un entrenador quiere quitarse y las que quiere quitarle al otro (los extremos de aiRating). */
const BAD_ABILITIES: ReadonlySet<string> = new Set(['truant', 'slow_start', 'defeatist', 'klutz', 'stall']);
const GREAT_ABILITIES: ReadonlySet<string> = new Set([
  'huge_power', 'pure_power', 'wonder_guard', 'speed_boost', 'adaptability', 'protean', 'libero', 'imposter', 'shadow_tag', 'arena_trap', 'magic_guard', 'regenerator', 'multiscale',
  'moody', 'simple', 'prankster',
]);

/** AI_CheckViability: lo que suma cada movimiento por su efecto principal y por los secundarios que salen seguro. */
export class AiViability {
  constructor(private readonly mind: AiMind) {}

  /** Lo que ayuda el movimiento a ganar, con puntos (AI_CheckViability y AI_CalcMoveEffectScore). */
  score(move: Move, foe: BattlerRef): number {
    const { mind } = this;
    const me = mind.me;
    let score = 0;
    if (move.category !== 'status') {
      if (mind.hits(me, foe, move) === 0) return -20;
      if ((mind.has('risky') || mind.has('prefer_highest_damage_move')) && mind.isBest(me, foe, move)) score += WEAK;
      if (mind.view.isDouble && move.target === 'selected' && mind.view.num(me, 'lockOn') > 0) score += WEAK;
    }
    if (mind.has('prefer_status_moves') && move.category === 'status') score += 10;
    // AI_FLAG_WILL_SUICIDE: no le importa caer.
    if (mind.has('will_suicide') && mind.stage(foe, 'evasion') <= 0 && (isExplosion(move) || move.effect.kind === 'memento' || move.effect.kind === 'final_gambit')) score += DECENT;
    score += this.effectScore(move, foe) + this.secondaryScore(move, foe);
    if (mind.item(me) === 'blunder_policy') score += mind.accuracy(me, foe, move) <= 75 ? GOOD : -3;
    return score;
  }

  /** AI_CalcMoveEffectScore: lo que vale el efecto principal. */
  private effectScore(move: Move, foe: BattlerRef, depth = 0): number {
    const { mind } = this;
    const me = mind.me;
    const kind = move.effect.kind;
    const view = mind.view;
    const mon = mind.mon(me);
    const incoming = mind.incoming(foe);
    const faster = mind.faster(me, foe, move);
    const spread = mind.foes.length > 1 && ['all_opponents', 'all_others', 'field'].includes(move.target);
    // No caer en Otra Vez.
    if (ENCORE_BAIT.has(kind) && mind.sideHasEffect(foe, 'encore')) return 0;
    let score = 0;
    if (mon.status.kind === 'freeze' && trait(move, 'thawsUser')) score += 10;
    if (!view.isDouble && kind === 'first_turn_only' && move.secondaryEffects.some((e) => e.kind === 'flinch') && mind.firstTurn(me) && !this.flinchProof(foe, move)) score += BEST;
    const major = majorOf(move);
    if (major) score += this.statusScore(major, move, foe);
    if (HEALS_HALF.has(kind) && mind.shouldRecover(me, foe, move, 50)) score += GOOD;
    if (HAZARDS.has(kind) && this.shouldSetHazards(move, foe)) score += mind.firstTurn(me) ? BEST : DECENT;
    if (ABILITY_CHANGERS.has(kind)) score += this.abilityScore(kind, foe);

    switch (kind) {
      case 'aqua_ring':
        if (mind.item(me) === 'big_root') score += DECENT;
        break;
      case 'strength_sap': {
        const stage = mind.stage(foe, 'attack');
        const attack = (mind.mon(foe).stats.attack * Math.max(2, 2 + stage)) / Math.max(2, 2 - stage);
        if (mind.shouldRecover(me, foe, move, Math.floor((attack * 100) / mon.stats.hp))) score += GOOD + (mind.item(me) === 'big_root' ? WEAK : 0);
        break;
      }
      case 'mirror_move':
      case 'copycat':
        if (incoming && incoming.effect.kind !== kind && depth === 0) return this.effectScore(incoming, foe, depth + 1);
        break;
      case 'mimic':
        if (faster && incoming && incoming.effect.kind !== kind && depth === 0) return this.effectScore(incoming, foe, depth + 1);
        break;
      case 'belly_drum':
      case 'stat_change_half_hp':
        if (mind.bestDamage(foe, me) < Math.floor(mon.stats.hp / 2)) score += this.statChangeScore(move, foe);
        break;
      case 'clangorous_soul':
        if (mind.bestDamage(foe, me) < Math.floor((33 * mon.stats.hp) / 100)) score += this.statChangeScore(move, foe);
        break;
      case 'stuff_cheeks':
      case 'stat_change_magnetic':
      case 'minimize':
      case 'growth':
      case 'autotomize':
      case 'stat_change':
      case 'extreme_evoboost':
      case 'no_retreat':
      case 'stat_change_on_status':
      case 'tar_shot':
        score += this.statChangeScore(move, foe);
        break;
      case 'stockpile':
        score += (mind.hasEffect(me, 'swallow', 'spit_up') ? DECENT : 0) + this.statChangeScore(move, foe);
        break;
      case 'charge':
        score += (mind.hasDamagingType(me, 'electric') ? DECENT : 0) + this.statChangeScore(move, foe);
        break;
      case 'defense_curl':
        score += (mind.hasEffect(me, 'rollout') && view.num(me, 'defenseCurl') === 0 ? DECENT : 0) + this.statChangeScore(move, foe);
        break;
      case 'tidy_up':
        score += (this.hazardsOn(me) && mind.bench(me) !== 0 ? GOOD : 0) + this.statChangeScore(move, foe);
        break;
      case 'toxic_thread':
        score += this.statusScore('poison', move, foe) + this.statChangeScore(move, foe);
        break;
      case 'geomancy':
        if (mind.item(me) === 'power_herb') score += this.statChangeScore(move, foe);
        break;
      case 'curse':
        score += mind.types(me).includes('ghost') ? (mind.trapped(foe) ? GOOD : WEAK) : this.statChangeScore(move, foe);
        break;
      case 'swagger':
        if (mind.sideHasEffect(me, 'foul_play', 'psych_up')) score += DECENT;
        if (mind.ability(foe) === 'contrary') score += GOOD;
        score += this.confusionScore(foe);
        break;
      case 'confuse':
        score += this.confusionScore(foe);
        break;
      case 'bide':
        if (mind.hpPercent(me) < 90) score -= 2;
        break;
      case 'haze':
        if (!(mind.ally && mind.positiveStages(mind.ally) > 0)) score += this.clearStats(foe, spread);
        break;
      case 'roar':
        if (!(move.flags.sound && mind.ability(foe) === 'soundproof') && mind.ability(foe) !== 'suction_cups') score += this.clearStats(foe, spread);
        break;
      case 'conversion':
        if (!mind.types(me).includes(mind.moves(me)[0]?.type ?? 'mystery')) score += WEAK + (mind.ability(me) === 'adaptability' ? WEAK : 0);
        break;
      case 'swallow': {
        const stock = view.num(me, 'stockpile');
        if (stock > 0 && mind.shouldRecover(me, foe, move, [0, 25, 50, 100][stock] ?? 100)) score += DECENT;
        break;
      }
      case 'life_dew':
        if (mind.shouldRecover(me, foe, move, 25)) score += GOOD;
        if (mind.ally && mind.shouldRecover(mind.ally, foe, move, 25)) score += GOOD;
        break;
      case 'light_screen':
      case 'reflect':
      case 'aurora_veil':
        if (this.shouldScreen(kind, foe)) score += BEST + (mind.item(me) === 'light_clay' ? DECENT : 0);
        break;
      case 'rest':
        if (!mind.shouldRecover(me, foe, move, 100)) break;
        if (['cure_slp', 'cure_status'].includes(mind.item(me) ?? '') || (mind.ability(me) === 'hydration' && ['rain', 'heavy_rain'].includes(view.weather.weather))) score += BEST;
        else if (mind.usableAsleep(me)) score += GOOD;
        else if (['shed_skin', 'early_bird'].includes(mind.ability(me))) score += DECENT;
        break;
      case 'ohko':
        if (view.num(me, 'lockOn') > 0) score += BEST;
        break;
      case 'mean_look':
        if (this.shouldTrap(foe, false)) score += GOOD;
        break;
      case 'fairy_lock':
        if (this.shouldTrap(foe, false)) score += BEST;
        break;
      case 'focus_energy':
        if (mind.ability(me) === 'super_luck' || mind.item(me) === 'scope_lens' || mind.any(me, (m) => m.criticalHitStage > 0)) score += GOOD;
        if (mind.ability(me) === 'sniper') score += GOOD;
        if (this.critsHelp(me, foe)) score += GOOD;
        break;
      case 'spite':
        score += this.spiteScore(foe, incoming, faster);
        break;
      case 'laser_focus':
        if (mind.ability(me) === 'sniper') score += GOOD;
        if (this.critsHelp(me, foe)) score += GOOD;
        break;
      case 'substitute':
      case 'shed_tail':
        score += this.substituteScore(kind, foe);
        break;
      case 'leech_seed':
        if (mind.types(foe).includes('grass') || mind.seeded(foe) || mind.hasEffect(foe, 'rapid_spin') || ['liquid_ooze', 'magic_guard'].includes(mind.ability(foe))) break;
        score += GOOD;
        if (!mind.hasDamaging(foe) || mind.trapped(foe) || mind.item(me) === 'big_root') score += DECENT;
        break;
      case 'hit_escape':
      case 'parting_shot':
      case 'weather_and_switch': {
        // ShouldPivot: retirarse rompiendo una Banda Focus o curándose con Regeneración.
        const relief = mind.bench(me) > 0;
        if (relief && ((move.category !== 'status' && mind.endures(me, foe, move) && mind.chance(50)) || (mind.ability(me) === 'regenerator' && mind.shouldRecover(me, foe, move, 33)))) score += BEST;
        else if (!relief && mind.hits(me, foe, move) > 0) score -= 5;
        break;
      }
      case 'disable':
        if (view.num(foe, 'disable') === 0 && incoming && faster && mind.kills(foe, me, incoming)) score += GOOD;
        break;
      case 'encore':
        if (view.num(foe, 'encore') === 0 && incoming && ENCORE_BAIT.has(incoming.effect.kind)) score += BEST;
        break;
      case 'snore':
      case 'sleep_talk':
        if ((mon.status.kind === 'sleep' && mon.status.turnsLeft > 1) || mind.ability(me) === 'comatose') score += BEST;
        break;
      case 'lock_on':
        if (mind.hasEffect(me, 'ohko') || mind.hasInaccurate(me, foe, 85, true)) score += GOOD;
        break;
      case 'destiny_bond':
        if (faster && mind.canFaint(foe, me)) score += GOOD;
        break;
      case 'wish':
        if (this.shouldWish(foe, move)) score += DECENT;
        break;
      case 'heal_bell':
        if (view.parties[me.side].some((p) => p.currentHp > 0 && p.status.kind !== 'none') && !(mind.bench(me) === 0 && mind.canFaint(foe, me))) score += DECENT;
        break;
      case 'purify':
        if (mind.mon(foe).status.kind !== 'none' && mind.shouldRecover(me, foe, move, 50)) score += WEAK;
        break;
      case 'protect':
        score += this.protectScore(move, foe, incoming);
        break;
      case 'endure':
        if (!mind.canFaint(foe, me)) break;
        if ((mon.currentHp > mon.stats.hp / 4 && PINCH_BERRIES.has(mind.item(me) ?? '')) || (mon.currentHp > 1 && mind.hasEffect(me, 'flail', 'endeavor'))) score += GOOD;
        break;
      case 'foresight':
        if (['scrappy', 'minds_eye'].includes(mind.ability(me))) break;
        if (mind.stage(foe, 'evasion') > 0 || (mind.types(foe).includes('ghost') && mind.any(me, (m) => m.type === 'normal' || m.type === 'fighting'))) score += DECENT;
        break;
      case 'miracle_eye':
        if (mind.stage(foe, 'evasion') > 0 || (mind.types(foe).includes('dark') && mind.any(me, (m) => m.type === 'psychic'))) score += DECENT;
        break;
      case 'perish_song':
        if (mind.trapped(foe)) score += GOOD;
        break;
      case 'weather':
        score += weatherScore(mind, move, foe, this.shouldScreen('aurora_veil', foe));
        break;
      case 'fell_stinger':
        if (mind.stage(me, 'attack') < 6 && mind.ability(me) !== 'contrary' && mind.kills(me, foe, move)) score += BEST;
        break;
      case 'psych_up':
        if (this.shouldCopyStats(foe)) score += WEAK;
        break;
      case 'semi_invulnerable':
        if (!incoming || !mind.oneOnOne || mind.ability(me) === 'no_guard' || mind.ability(foe) === 'no_guard') break;
        if (faster && (isExplosion(incoming) || incoming.effect.kind === 'protect')) score += GOOD;
        else if (incoming.effect.kind === 'semi_invulnerable' && view.vol(foe, 'semi') === undefined) score += GOOD;
        break;
      case 'first_turn_only':
        if (!mind.firstTurn(me)) break;
        if (view.isDouble && !this.flinchProof(foe, move)) score += this.fakeOutScore(foe);
        else if (mind.isBest(me, foe, move)) score += BEST;
        break;
      case 'fury_cutter':
        if (mind.oneOnOne && mind.item(me) === 'metronome') score += GOOD;
        break;
      case 'attract':
        if (mind.oneOnOne && !faster && mind.secondaryDamage(foe) >= mind.mon(foe).currentHp) break;
        score += mind.mon(foe).status.kind !== 'none' || mind.confused(foe) || mind.trapped(foe) ? GOOD : DECENT;
        break;
      case 'safeguard':
        if (!(mind.tools.moves.terrain(view) === 'misty' && mind.grounded(me))) score += DECENT;
        break;
      case 'court_change': {
        const c = view.conditions[foe.side];
        if (c.reflectTurns > 0 || c.lightScreenTurns > 0 || c.tailwindTurns > 0 || c.safeguardTurns > 0) score += WEAK;
        if (this.hazardsOn(me)) score += WEAK + (mind.bench(me) !== 0 ? DECENT : 0);
        break;
      }
      case 'defog': {
        const c = view.conditions[foe.side];
        if ((this.hazardsOn(me) && mind.bench(me) !== 0) || c.reflectTurns > 0 || c.lightScreenTurns > 0 || (c.auroraVeilTurns ?? 0) > 0 || c.safeguardTurns > 0 || c.mistTurns > 0) score += GOOD;
        else if (!this.hazardsOn(foe) || mind.bench(foe) === 0) score += mind.statDownScore(foe, 'evasion');
        break;
      }
      case 'follow_me': {
        const last = mind.ally ? mind.incoming(mind.ally) : null;
        if (last && last.category !== 'status' && !mind.incapacitated(foe)) score += GOOD;
        break;
      }
      case 'taunt':
        if (incoming?.category === 'status') score += GOOD;
        else if (mind.hasCategory(foe, 'status')) score += DECENT;
        break;
      case 'trick':
      case 'bestow':
        score += this.trickScore(kind, foe);
        break;
      case 'ingrain':
        score += WEAK + (mind.item(me) === 'big_root' ? GOOD : 0);
        break;
      case 'magic_coat':
        if (incoming && trait(incoming, 'magicCoatAffected')) score += GOOD;
        break;
      case 'recycle': {
        const used = view.field[`consumed:${me.side}:${mon.uid}`];
        if (used !== undefined) score += WEAK + (mind.tools.moves.items.isBerryItem(String(used)) ? WEAK : 0);
        break;
      }
      case 'imprison':
        if (incoming && mind.any(me, (m) => m.id === incoming.id)) score += DECENT;
        else if (!mind.firstTurn(me)) score += WEAK;
        break;
      case 'refresh':
        if (mind.shouldCure(me)) score += DECENT;
        break;
      case 'take_heart':
      case 'revival_blessing':
        score += DECENT;
        break;
      case 'psycho_shift':
        if (mon.status.kind !== 'none') score += this.statusScore(mon.status.kind, move, foe);
        break;
      case 'snatch':
        if (incoming && trait(incoming, 'snatchAffected')) score += GOOD;
        break;
      case 'mud_sport':
      case 'water_sport': {
        const type: PokemonType = kind === 'mud_sport' ? 'electric' : 'fire';
        if (!mind.any(me, (m) => m.type === type) && mind.any(foe, (m) => m.type === type)) score += WEAK;
        break;
      }
      case 'guard_swap':
      case 'power_swap': {
        const [a, b]: readonly [BattleStat, BattleStat] = kind === 'guard_swap' ? ['defense', 'spDefense'] : ['attack', 'spAttack'];
        const da = mind.stage(foe, a) - mind.stage(me, a);
        const db = mind.stage(foe, b) - mind.stage(me, b);
        if (Math.max(da, db) > 0 && Math.min(da, db) >= 0) score += DECENT;
        break;
      }
      case 'power_trick':
        if (mon.stats.defense > mon.stats.attack && mind.hasCategory(me, 'physical')) score += DECENT;
        break;
      case 'heart_swap':
        if (mind.positiveStages(foe) > mind.positiveStages(me)) score += DECENT;
        break;
      case 'speed_swap':
        if (mind.mon(foe).stats.speed > mon.stats.speed) score += DECENT;
        break;
      case 'power_split':
      case 'guard_split':
        score += this.splitHelps(kind, foe) ? GOOD : -10;
        break;
      case 'terrain': {
        const terrain = String(move.effect.params?.['terrainType'] ?? '');
        if (fieldBenefit(mind, terrain) <= 0) break;
        score += GOOD;
        if (['electric', 'misty'].includes(terrain) && view.num(me, 'yawn') > 0 && mind.grounded(me)) score += BEST;
        if (mind.item(me) === 'terrain_extender' || mind.sideHasEffect(me, 'terrain_pulse')) score += WEAK;
        break;
      }
      case 'steel_roller':
      case 'ice_spinner': {
        const terrain = mind.tools.moves.terrain(view);
        if (terrain && fieldBenefit(mind, terrain) < 0) score += GOOD;
        break;
      }
      case 'trick_room':
        if (view.fieldNum('trickRoom') === 0) score += this.wantsTrickRoom() ? GOOD : !mind.ally && mind.bench(me) !== 0 ? DECENT : 0;
        else if (view.fieldNum('trickRoom') > 1 && !this.wantsTrickRoom()) score += GOOD;
        break;
      case 'magic_room':
        score += WEAK + (!mind.item(me) && mind.item(foe) ? WEAK : 0);
        break;
      case 'wonder_room':
        if ((mind.hasCategory(foe, 'physical') && mon.stats.defense < mon.stats.spDefense) || (mind.hasCategory(foe, 'special') && mon.stats.spDefense < mon.stats.defense)) score += DECENT;
        break;
      case 'gravity':
        if (mind.hasInaccurate(me, foe, 90, true)) score += WEAK;
        if (!mind.grounded(foe) && mind.hasDamagingType(me, 'ground')) score += DECENT;
        break;
      case 'ion_deluge':
      case 'electrify':
        if (['volt_absorb', 'motor_drive', 'lightning_rod'].includes(mind.ability(me)) && incoming && (kind === 'electrify' || incoming.type === 'normal')) score += DECENT;
        break;
      case 'powder':
        if (incoming && incoming.category !== 'status' && incoming.type === 'fire') score += DECENT;
        break;
      case 'heal_block':
        if (mind.any(foe, (m) => trait(m, 'healingMove')) || mind.item(foe) === 'leftovers') score += DECENT;
        break;
      case 'overwrite_type': {
        const type = String(move.effect.params?.['type'] ?? 'water') as PokemonType;
        if (mind.any(me, (m) => m.category !== 'status' && mind.tools.catalog.typeChart.effectiveness(m.type, [type]) > 1)) score += DECENT;
        break;
      }
      case 'third_type':
        if (mind.ability(foe) === 'wonder_guard') score += DECENT;
        break;
      case 'topsy_turvy':
        if (mind.positiveStages(foe) > 0) score += DECENT;
        break;
      case 'quash':
        if (mind.ally && !mind.faster(mind.ally, foe, mind.partner?.move ?? null)) score += DECENT;
        break;
      case 'tailwind':
        score += this.tailwindScore(foe);
        break;
      case 'lucky_chant':
        if (mind.oneOnOne && mind.bench(foe) > 0) score += GOOD;
        break;
      case 'magnet_rise':
        if (mind.grounded(me) && mind.hasDamagingType(foe, 'ground')) score += faster ? (incoming?.type === 'ground' ? GOOD : 0) : DECENT;
        break;
      case 'reflect_damage': {
        const categories = String(move.effect.params?.['reflectDamage.damageCategories'] ?? '');
        if (incoming && !mind.incapacitated(foe) && mind.hits(foe, me, incoming) >= 2 && categories.includes(incoming.category.toUpperCase())) score += GOOD;
        break;
      }
      case 'shore_up':
        if (mind.shouldRecover(me, foe, move, view.weather.weather === 'sandstorm' ? 67 : 50)) score += DECENT;
        break;
      case 'endeavor':
        if (!faster && !mind.canFaint(foe, me)) score += DECENT;
        break;
      case 'jungle_healing':
        if ([me, ...(mind.ally ? [mind.ally] : [])].some((r) => mind.shouldRecover(r, foe, move, 25) || mind.shouldCure(r))) score += GOOD;
        break;
      case 'rapid_spin':
        if ((this.hazardsOn(me) && mind.bench(me) !== 0) || mind.seeded(me) || view.num(me, 'wrapTurns') > 0) score += GOOD;
        break;
      case 'smack_down':
        if (!mind.grounded(foe) && mind.hasDamagingType(me, 'ground') && !mind.canFaint(foe, me)) score += DECENT;
        break;
      case 'knock_off':
        if (mind.mon(foe).heldItemId && mind.ability(foe) !== 'sticky_hold' && !['lagging_tail', 'sticky_barb', 'iron_ball'].includes(mind.item(foe) ?? '')) score += DECENT;
        break;
      case 'steal_item':
        if (!mon.heldItemId && mind.mon(foe).heldItemId && mind.ability(foe) !== 'sticky_hold') score += /^choice_/.test(mind.item(foe) ?? '') ? DECENT : WEAK;
        break;
      default:
        break;
    }
    return score;
  }

  /** AI_CalcAdditionalEffectScore: los efectos secundarios que salen seguro. */
  private secondaryScore(move: Move, foe: BattlerRef): number {
    const { mind } = this;
    const me = mind.me;
    const view = mind.view;
    if (move.category === 'status') return 0;
    if (mind.ability(me) === 'sheer_force' && move.secondaryEffects.some((e) => (e.chance ?? 100) < 100)) return 0;
    const shielded = mind.ability(foe) === 'shield_dust' || mind.item(foe) === 'covert_cloak' || view.num(foe, 'substitute') > 0;
    let score = 0;
    for (const effect of move.secondaryEffects) {
      if ((effect.chance ?? 100) * (mind.ability(me) === 'serene_grace' ? 2 : 1) < 100) continue;
      if (effect.params?.['self'] === true) {
        for (const [stat, n] of stagesOf(effect)) if (n > 0) score += mind.statUpScore(me, foe, stat, n);
        continue;
      }
      if (effect.kind === 'absorb') {
        if (this.shouldAbsorb(move, foe, Number(effect.params?.['argument.absorbPercentage'] ?? 50))) score += DECENT;
        continue;
      }
      if (shielded) continue;
      switch (effect.kind) {
        case 'stat_minus':
          for (const [stat, n] of stagesOf(effect)) if (mind.tools.moves.stageChange(view, me, foe, stat, n) < 0) score += mind.statDownScore(foe, stat);
          break;
        case 'flinch':
          if (this.shouldFlinch(move, foe)) score += DECENT;
          break;
        case 'poison':
          score += this.statusScore('poison', move, foe);
          break;
        case 'clear_smog':
          score += this.clearStats(foe, false);
          break;
        case 'bug_bite':
        case 'incinerate':
          if (mind.ability(foe) !== 'sticky_hold' && mind.tools.moves.items.isBerryItem(mind.mon(foe).heldItemId)) score += DECENT;
          break;
        case 'stealth_rock':
          if (this.shouldSetHazards(move, foe)) score += mind.firstTurn(me) ? BEST : DECENT;
          break;
        case 'feint':
          if (mind.incoming(foe)?.effect.kind === 'protect') score += GOOD;
          break;
        case 'throat_chop':
          if (mind.any(foe, (m) => m.flags.sound && mind.isBest(foe, me, m))) score += mind.faster(me, foe, move) ? GOOD : DECENT;
          break;
        case 'wrap':
          if (!mind.hasEffect(foe, 'rapid_spin') && this.shouldTrap(foe, true)) score += BEST;
          break;
        case 'salt_cure':
          if (mind.types(foe).some((t) => t === 'water' || t === 'steel')) score += DECENT;
          break;
        case 'remove_status':
          if (mind.mon(foe).status.kind !== 'none') score -= 1;
          break;
        case 'break_screen': {
          const c = view.conditions[foe.side];
          score += DECENT * [c.reflectTurns > 0, c.lightScreenTurns > 0, (c.auroraVeilTurns ?? 0) > 0].filter(Boolean).length;
          break;
        }
        case 'steal_stats':
          if (this.shouldCopyStats(foe)) score += WEAK;
          break;
        case 'electric_terrain':
        case 'grassy_terrain':
        case 'misty_terrain':
        case 'psychic_terrain':
        case 'sun':
        case 'rain':
        case 'sandstorm':
        case 'hail': {
          const what = effect.kind.replace('_terrain', '');
          const benefit = fieldBenefit(mind, what);
          if (benefit > 0 && view.weather.weather !== what) score += DECENT;
          else if (benefit < 0) score -= 1;
          break;
        }
        default:
          break;
      }
    }
    return score;
  }

  /** IncreasePoisonScore, IncreaseBurnScore, IncreaseParalyzeScore, IncreaseSleepScore. */
  private statusScore(kind: MajorStatusKind, move: Move, foe: BattlerRef): number {
    const { mind } = this;
    const me = mind.me;
    const cures: Readonly<Record<string, string>> = { poison: 'cure_psn', toxic: 'cure_psn', burn: 'cure_brn', paralysis: 'cure_par', sleep: 'cure_slp' };
    if (mind.item(foe) === cures[kind] || mind.item(foe) === 'cure_status') return 0;
    if (mind.has('try_to_faint') && mind.canFaint(me, foe)) return 0;
    if (!mind.canInflict(me, foe, kind, move)) return 0;
    const punishes = (r: BattlerRef | null, status: string): boolean => !!r && mind.any(r, (m) => m.effect.kind === 'double_power_on_arg_status' && String(m.effect.params?.['status'] ?? '').includes(status));
    switch (kind) {
      case 'poison':
      case 'toxic':
        if (mind.hpPercent(foe) <= 20) return 0;
        return (mind.hasDamaging(foe) ? 0 : DECENT) + (mind.has('stall') && mind.hasEffect(me, 'protect') ? WEAK : 0) + (punishes(me, 'psn') || mind.hasEffect(me, 'stat_change_on_status') || mind.ability(me) === 'merciless' ? DECENT : WEAK);
      case 'burn': {
        const base = mind.tools.catalog.species.get(mind.mon(foe).speciesId)?.baseStats;
        let score = 0;
        if (mind.hasCategory(foe, 'physical') || (base && base.attack >= base.spAttack + 10)) score += mind.any(foe, (m) => m.category === 'physical' && mind.isBest(foe, me, m)) ? DECENT : WEAK;
        return score + (punishes(me, 'burn') || punishes(mind.ally, 'burn') ? WEAK : 0);
      }
      case 'paralysis': {
        const mine = mind.speed(me);
        const theirs = mind.speed(foe);
        return (theirs >= mine && theirs / 2 < mine) || punishes(me, 'paralysis') || this.hasFlinch() || mind.infatuated(foe) || mind.confused(foe) ? GOOD : DECENT;
      }
      case 'sleep':
        return DECENT + (mind.hasEffect(me, 'dream_eater', 'nightmare') && !mind.usableAsleep(foe) ? WEAK : 0) + (punishes(me, 'sleep') || punishes(mind.ally, 'sleep') ? WEAK : 0);
      default:
        return 0;
    }
  }

  /** ¿Tiene un movimiento que haga retroceder? */
  private hasFlinch(): boolean {
    return this.mind.any(this.mind.me, (m) => m.effect.kind !== 'first_turn_only' && m.secondaryEffects.some((e) => e.kind === 'flinch'));
  }

  /** ShouldBoostCritRate: un crítico se saltaría las subidas de defensa del rival o las bajadas de ataque propias. */
  critsHelp(from: BattlerRef, foe: BattlerRef): boolean {
    const { mind } = this;
    return ([['physical', 'attack', 'defense'], ['special', 'spAttack', 'spDefense']] as const)
      .some(([category, atk, def]) => mind.hasCategory(from, category) && (mind.stage(foe, def) > 0 || mind.stage(from, atk) < 0));
  }

  /** Rencor: dejar sin PP el movimiento que el rival va a usar, sobre todo si con él debilitaría a alguien. */
  private spiteScore(foe: BattlerRef, incoming: Move | null, faster: boolean): number {
    const { mind } = this;
    const pp = incoming ? mind.mon(foe).moves.find((m) => m.moveId === incoming.id)?.pp ?? 0 : 0;
    if (!incoming || pp === 0) return 0;
    if (!faster || mind.canFaint(mind.me, foe)) return pp <= 5 && pp > 1 ? DECENT : 0;
    if (pp > 4) return 0;
    if (mind.view.battler(foe)?.lastMoveId !== incoming.id) return WEAK;
    const deadly = mind.kills(foe, mind.me, incoming) || (mind.ally !== null && mind.ally !== undefined && mind.kills(foe, mind.ally, incoming));
    return WEAK + (deadly ? BEST : DECENT);
  }

  /** Lo que vale confundir a ese rival (IncreaseConfusionScore). */
  private confusionScore(foe: BattlerRef): number {
    const { mind } = this;
    if (mind.has('try_to_faint') && mind.canFaint(mind.me, foe)) return 0;
    if (['cure_confusion', 'cure_status'].includes(mind.item(foe) ?? '') || mind.confused(foe) || mind.ability(foe) === 'own_tempo') return 0;
    if (mind.view.num(foe, 'substitute') > 0 || mind.view.conditions[foe.side].safeguardTurns > 0) return 0;
    return mind.mon(foe).status.kind === 'paralysis' || mind.infatuated(foe) || (mind.ability(mind.me) === 'serene_grace' && this.hasFlinch()) ? GOOD : DECENT;
  }

  /** GetStatChangeScore: subírselas o bajárselas (como mucho, +4). */
  private statChangeScore(move: Move, foe: BattlerRef): number {
    const { mind } = this;
    const me = mind.me;
    let score = 0;
    const changes = move.secondaryEffects.flatMap((e) => stagesOf(e));
    if (targetsSelf(move) || move.target === 'field') {
      if (!mind.shouldRaise(me, foe)) return 0;
      for (const [stat, n] of changes) {
        if (n > 0) score += mind.statUpScore(me, foe, stat, n);
        else if (mind.item(me) !== 'white_herb') {
          // Bajarse lo que usa para atacar no compensa.
          if ((stat === 'attack' && mind.hasCategory(me, 'physical')) || (stat === 'spAttack' && mind.hasCategory(me, 'special'))) return 0;
          score -= 1;
        }
      }
      return Math.min(BEST, score);
    }
    for (const [stat, n] of changes) {
      const change = mind.tools.moves.stageChange(mind.view, me, foe, stat, n);
      if (change > 0 && ((stat === 'attack' && mind.hasCategory(foe, 'physical')) || (stat === 'spAttack' && mind.hasCategory(foe, 'special')))) return -10;
      if (change < 0) {
        if (mind.item(foe) === 'white_herb') return -10;
        score += mind.statDownScore(foe, stat);
      }
    }
    return Math.min(BEST, score);
  }

  /** Lo que vale quitarle las subidas al rival (Niebla, Neblina Clara…). */
  private clearStats(foe: BattlerRef, both: boolean): number {
    const other = both ? this.mind.otherFoe(foe) : null;
    return Math.min(this.mind.positiveStages(foe) + (other ? this.mind.positiveStages(other) : 0), both ? 7 : 4);
  }

  /** ¿Conviene copiarle las características? (ShouldCopyStats de Más Psique). */
  private shouldCopyStats(foe: BattlerRef): boolean {
    const { mind } = this;
    const more = (stat: BattleStat): boolean => mind.stage(foe, stat) > mind.stage(mind.me, stat);
    return (more('attack') && mind.hasCategory(mind.me, 'physical')) || (more('spAttack') && mind.hasCategory(mind.me, 'special')) || more('speed') || more('evasion');
  }

  /** ¿Hay trampas de entrada en su lado? (AreAnyHazardsOnSide). */
  private hazardsOn(ref: BattlerRef): boolean {
    const c = this.mind.view.conditions[ref.side];
    return c.spikesLayers > 0 || c.toxicSpikesLayers > 0 || c.stealthRock || c.stickyWeb === true || c.steelsurge === true;
  }

  /** ¿Conviene poner esa trampa? Hace falta que al rival le queden Pokémon por salir. */
  shouldSetHazards(move: Move, foe: BattlerRef): boolean {
    const { mind } = this;
    if (mind.bench(foe) === 0 || mind.sideHasEffect(foe, 'rapid_spin', 'defog', 'tidy_up')) return false;
    return move.category !== 'status' ? mind.ability(foe) !== 'shield_dust' : !mind.hasEffect(foe, 'magic_coat') && mind.ability(foe) !== 'magic_bounce';
  }

  /** ¿Conviene poner Reflejo, Pantalla de Luz o Velo Aurora? (ShouldSetScreen). */
  shouldScreen(kind: string, foe: BattlerRef): boolean {
    const { mind } = this;
    if (mind.any(foe, (m) => m.secondaryEffects.some((e) => e.kind === 'break_screen') || m.effect.kind === 'defog')) return false;
    const c = mind.view.conditions[mind.me.side];
    const veil = (c.auroraVeilTurns ?? 0) > 0;
    if (kind === 'aurora_veil') return ['hail', 'snow'].includes(mind.view.weather.weather) && !veil && c.reflectTurns === 0 && c.lightScreenTurns === 0;
    return kind === 'reflect' ? mind.hasCategory(foe, 'physical') && c.reflectTurns === 0 && !veil : mind.hasCategory(foe, 'special') && c.lightScreenTurns === 0 && !veil;
  }

  /** ShouldTrap: solo compensa si el daño de cada turno lo va a rematar. */
  private shouldTrap(foe: BattlerRef, wrap: boolean): boolean {
    const { mind } = this;
    if (mind.trapped(foe) || mind.types(foe).includes('ghost') || mind.item(foe) === 'shed_shell') return false;
    const extra = wrap && mind.ability(foe) !== 'magic_guard' ? Math.max(1, Math.floor(mind.mon(foe).stats.hp / 8)) : 0;
    return mind.secondaryDamage(foe) + extra >= mind.mon(foe).currentHp || (mind.has('stall') && !mind.canFaint(foe, mind.me));
  }

  /** ¿Conviene un ataque que recupera PS? (ShouldAbsorb). */
  private shouldAbsorb(move: Move, foe: BattlerRef, percent: number): boolean {
    const { mind } = this;
    const me = mind.me;
    const mon = mind.mon(me);
    if (mind.ability(foe) === 'liquid_ooze' || mind.view.num(me, 'healBlock') > 0) return false;
    if (mon.currentHp === mon.stats.hp && (mind.faster(me, foe, move) || mind.incoming(foe)?.category === 'status')) return false;
    const drained = Math.max(1, Math.floor((mind.damage(me, foe, move) * percent * (mind.item(me) === 'big_root' ? 1.3 : 1)) / 100));
    const heal = Math.min(drained, mon.stats.hp - mon.currentHp);
    if (mind.recoveryHelps(me, foe, move, heal)) return true;
    // ShouldDrainHPToWithstandHit: con lo que absorbe aguanta un golpe que si no lo tumbaría.
    const worst = mind.bestDamage(foe, me);
    return worst < mon.stats.hp + heal && worst >= mon.currentHp && mon.currentHp + heal > worst;
  }

  /** ¿Está a salvo de retroceder? (IsFlinchGuaranteed al revés). */
  private flinchProof(foe: BattlerRef, move: Move): boolean {
    const { mind } = this;
    return ['inner_focus', 'shield_dust'].includes(mind.ability(foe)) || mind.item(foe) === 'covert_cloak' || (mind.view.num(foe, 'substitute') > 0 && !trait(move, 'ignoresSubstitute'));
  }

  /** ¿Puede hacer retroceder y además va antes? (ShouldTryToFlinch). */
  shouldFlinch(move: Move, foe: BattlerRef): boolean {
    const { mind } = this;
    if (this.flinchProof(foe, move) || !mind.faster(mind.me, foe, move)) return false;
    return mind.ability(mind.me) === 'serene_grace' || mind.mon(foe).status.kind === 'paralysis' || mind.infatuated(foe) || mind.confused(foe) || mind.canFaint(foe, mind.me);
  }

  /** Sorpresa en dobles: para que el compañero, que va después, remate o se salve. */
  private fakeOutScore(foe: BattlerRef): number {
    const { mind } = this;
    const ally = mind.ally;
    if (!ally) return DECENT;
    const other = mind.otherFoe(foe);
    if (other && mind.canFaint(ally, other) && mind.canFaint(foe, ally) && !mind.faster(ally, foe) && !mind.canFaint(mind.me, foe)) return mind.faster(ally, other) ? 8 : 6;
    return mind.canFaint(ally, foe) && !mind.faster(ally, foe) && !mind.canFaint(mind.me, foe) ? GOOD : DECENT;
  }

  /** Lo que vale hacer un Sustituto (IncreaseSubstituteMoveScore). */
  private substituteScore(kind: string, foe: BattlerRef): number {
    const { mind } = this;
    const mon = mind.mon(mind.me);
    let score = 0;
    if (kind === 'substitute' && mind.moves(foe).length > 0 && mind.bestDamage(foe, mind.me) < Math.floor(mon.stats.hp / 4)) score += GOOD;
    if (mind.view.num(foe, 'perish') > 0) score += GOOD;
    const status = mind.mon(foe).status.kind;
    if (status === 'sleep') score += GOOD;
    else if (['poison', 'toxic', 'burn', 'frostbite'].includes(status)) score += DECENT;
    if (mind.hasStatusMove(foe, 'sleep', 'toxic', 'paralysis', 'burn') || mind.hasEffect(foe, 'confuse', 'leech_seed')) score += GOOD;
    return score + (mind.hpPercent(mind.me) > 70 ? WEAK : 0);
  }

  /** ProtectChecks. */
  private protectScore(move: Move, foe: BattlerRef, incoming: Move | null): number {
    const { mind } = this;
    const method = String(move.effect.params?.['protectMethod'] ?? '');
    if (method === 'quick_guard' && !((incoming?.priority ?? 0) > 0)) return 0;
    if (method === 'wide_guard' && !['all_opponents', 'all_others'].includes(incoming?.target ?? '')) return 0;
    if (method === 'crafty_shield' && incoming?.category !== 'status') return 0;
    if (method === 'mat_block' && (!mind.firstTurn(mind.me) || !incoming || incoming.category === 'status')) return 0;
    if (incoming && !incoming.flags.protectable && incoming.category !== 'status') return -10;
    const uses = Math.min(3, mind.view.num(mind.me, 'protectStreak'));
    const hurt = (r: BattlerRef): boolean => ['poison', 'toxic', 'burn', 'frostbite'].includes(mind.mon(r).status.kind) || mind.seeded(r) || mind.view.num(r, 'cursed') > 0;
    let score = 0;
    if (uses === 0) score += incoming && incoming.category !== 'status' ? DECENT : mind.chance(39) ? WEAK : 0;
    else score -= mind.oneOnOne ? uses : 2 * uses;
    if (hurt(mind.me)) score -= 1;
    if (hurt(foe)) score += DECENT;
    if (method === 'kings_shield' && String(mind.mon(mind.me).speciesId) === 'aegislash_blade' && !mind.incapacitated(foe)) score += GOOD;
    return score;
  }

  /** ¿Conviene Deseo: aguantará, o le servirá al siguiente? */
  private shouldWish(foe: BattlerRef, move: Move): boolean {
    const { mind } = this;
    if (mind.bench(mind.me) === 0 && (mind.canFaint(foe, mind.me) || mind.secondaryDamage(mind.me) >= mind.mon(mind.me).currentHp)) return false;
    if (!mind.oneOnOne) return mind.shouldRecover(mind.me, foe, move, 50);
    return mind.view.parties[mind.me.side].some((p) => p.currentHp > 0 && !p.isEgg && p.currentHp * 100 < p.stats.hp * 65);
  }

  /** Lo que vale cambiarle el objeto por el propio (Truco, Trapicheo). */
  private trickScore(kind: string, foe: BattlerRef): number {
    const { mind } = this;
    const theirs = mind.item(foe);
    switch (mind.item(mind.me)) {
      case 'choice_scarf':
      case 'lagging_tail':
      case 'sticky_barb':
      case 'iron_ball':
      case 'eject_button':
      case 'toxic_orb':
      case 'flame_orb':
        return DECENT;
      case 'choice_band':
        return mind.hasCategory(foe, 'physical') ? 0 : DECENT;
      case 'choice_specs':
        return mind.hasCategory(foe, 'special') ? 0 : DECENT;
      case 'black_sludge':
        return mind.types(foe).includes('poison') || mind.ability(foe) === 'magic_guard' ? 0 : DECENT;
      case null:
        return kind === 'trick' && theirs && !['choice_band', 'toxic_orb', 'flame_orb', 'black_sludge', 'iron_ball', 'lagging_tail', 'sticky_barb'].includes(theirs) ? WEAK : 0;
      default:
        return 0;
    }
  }

  /** ¿Gana repartiendo características? (Isoguardia, Isofuerza, Isoataque). */
  private splitHelps(kind: string, foe: BattlerRef): boolean {
    const { mind } = this;
    const mine = mind.mon(mind.me).stats;
    const theirs = mind.mon(foe).stats;
    const check = (stat: 'attack' | 'defense' | 'spAttack' | 'spDefense', gain: number, useful: boolean): boolean => {
      const mean = (mine[stat] + theirs[stat]) / 2;
      return (useful && mean > mine[stat] * gain) || mean < theirs[stat] / 2;
    };
    if (kind === 'power_split') return check('attack', 1.5, mind.hasCategory(mind.me, 'physical')) || check('spAttack', 1.5, mind.hasCategory(mind.me, 'special'));
    return check('defense', 2, true) || check('spDefense', 2, true);
  }

  /** BenefitsFromTrickRoom: todos los rivales van antes que él. */
  wantsTrickRoom(): boolean {
    const { mind } = this;
    return mind.foes.every((f) => mind.speed(mind.me) < mind.speed(f));
  }

  /** Lo que vale Viento Afín: a cuántos rivales se pasaría a adelantar (GetTailwindScore). */
  private tailwindScore(foe: BattlerRef): number {
    const { mind } = this;
    if (mind.view.fieldNum('trickRoom') > 1) return 0;
    let score = mind.sideHasEffect(mind.me, 'electro_ball') ? WEAK : 0;
    if (mind.oneOnOne) {
      if (mind.speed(mind.me) * 2 > mind.speed(foe)) score += mind.statUpScore(mind.me, foe, 'speed', 1);
      return score + (mind.bench(mind.me) !== 0 ? WEAK : 0);
    }
    let gains = 0;
    for (const r of [mind.me, ...(mind.ally ? [mind.ally] : [])]) for (const f of mind.foes) if (mind.speed(r) <= mind.speed(f) && mind.speed(r) * 2 > mind.speed(f)) gains++;
    return score + (gains > 0 ? gains + 1 : 0);
  }

  /** AbilityChangeScore, con lo que más pesa: quitarse una mala o quitarle una buena. */
  private abilityScore(kind: string, foe: BattlerRef): number {
    const { mind } = this;
    const mine = mind.ability(mind.me);
    const theirs = mind.ability(foe);
    if (kind === 'gastro_acid' || kind === 'overwrite_ability') return GREAT_ABILITIES.has(theirs) ? DECENT : 0;
    if (kind === 'entrainment') return BAD_ABILITIES.has(mine) || GREAT_ABILITIES.has(theirs) ? DECENT : 0;
    if (BAD_ABILITIES.has(mine)) return GOOD;
    return GREAT_ABILITIES.has(theirs) && !GREAT_ABILITIES.has(mine) ? DECENT : 0;
  }
}
