import { NEUTRAL_STAGES, type BattleStat } from '../../../pokemon/Stats';
import { refKey } from './BattleDraft';
import type { BattlerRef } from '../../../battle/BattleTypes';
import type { Move } from '../../../pokemon/Move';
import type { PokemonType } from '../../../pokemon/PokemonType';
import type { MajorStatusKind } from '../../../pokemon/StatusCondition';
import { isExplosion, stagesOf, trait, UNKNOWN_HITS, type AiMind } from './AiMind';
import { feature } from '../../../config/Features';
import { hpAware, powerfulStatus, predictSwitch, preferBatonPass, tryTo2hko } from './AiTempers';
import { AiViability, BEST, DECENT, GOOD, majorOf, targetsSelf, WEAK } from './AiViability';
import { SEMI_INVULNERABLE_HIT } from './MoveEffects';
import { statusFromEffect } from './StatusRules';

/**
 * Las puntuaciones de battle_ai_main.c: cada movimiento empieza con 100 y cada bandera del entrenador le suma o le quita
 * (sBattleAiFuncTable). Los números son los de enum AIScore y las constantes de battle_ai_main.h.
 */
export const SCORE_DEFAULT = 100;
const FAST_KILL = 6;
const SLOW_KILL = 4;
const LAST_CHANCE = 2;

/** Los que no se pueden probar en seco: dependen de lo que haga el otro o de a quién le toque antes. */
const UNPROBED: ReadonlySet<string> = new Set([
  'protect', 'endure', 'me_first', 'after_you', 'quash', 'instruct', 'copycat', 'mirror_move', 'metronome', 'sleep_talk', 'assist', 'nature_power',
  'snatch', 'magic_coat', 'follow_me', 'helping_hand', 'destiny_bond', 'ally_switch', 'electrify', 'powder', 'recycle', 'heal_pulse',
]);

/** AI_FORCE_SETUP_FIRST_TURN: los que prefiere el primer turno del combate. */
const FIRST_TURN_SETUP: ReadonlySet<string> = new Set([
  'conversion', 'light_screen', 'focus_energy', 'confuse', 'reflect', 'non_volatile_status', 'substitute', 'leech_seed', 'curse', 'swagger', 'camouflage', 'yawn', 'torment',
  'ingrain', 'imprison', 'acupressure', 'terrain', 'stealth_rock', 'toxic_spikes', 'trick_room', 'wonder_room', 'magic_room', 'tailwind', 'tidy_up', 'sticky_web', 'weather',
  'weather_and_switch', 'ceaseless_edge', 'stone_axe',
]);

/** Habilidades del compañero a las que les viene bien recibir un golpe de ese tipo. */
const ALLY_GAINS: Readonly<Record<string, PokemonType>> = {
  lightning_rod: 'electric', motor_drive: 'electric', volt_absorb: 'electric', dry_skin: 'water', water_absorb: 'water', storm_drain: 'water',
  flash_fire: 'fire', well_baked_body: 'fire', sap_sipper: 'grass', earth_eater: 'ground',
};

/** Se debilita al usarlo (IsSelfSacrificeEffect). */
const sacrifices = (move: Move): boolean => isExplosion(move) || move.effect.kind === 'final_gambit';

/** La nota que la IA le pone a cada movimiento contra cada objetivo (battle_ai_main.c), sumando lo que opina cada bandera. */
export class AiScoring {
  private readonly viability: AiViability;
  /** Si este turno se plantea explotar (más probable cuantos menos PS le quedan) o usar Sacrificio. */
  private readonly explosive: boolean;
  private readonly gambit: boolean;

  constructor(private readonly mind: AiMind) {
    this.viability = new AiViability(mind);
    const hp = mind.hpPercent(mind.me);
    const boom = mind.any(mind.me, sacrifices);
    this.explosive = (boom && mind.has('will_suicide')) || boom && mind.chance(hp >= 90 ? 0 : hp <= 10 ? 90 : 90 - hp);
    this.gambit = boom && (mind.has('will_suicide') || mind.chance(50));
  }

  /** Lo que vale cada uno de esos movimientos contra ese objetivo (BattleAI_DoAIProcessing y AI_CompareDamagingMoves). */
  scores(moves: readonly Move[], foe: BattlerRef): number[] {
    const { mind } = this;
    const scores = moves.map((move) => {
      let score = SCORE_DEFAULT;
      const add = (n: number): void => void (score = Math.max(0, score + n));
      if (mind.has('check_bad_move')) add(this.badMove(move, foe));
      if (mind.has('try_to_faint')) add(this.tryToFaint(move, foe));
      if (mind.has('check_viability')) add(this.viability.score(move, foe));
      if (mind.has('force_setup_first_turn') && mind.view.turn <= 1 && FIRST_TURN_SETUP.has(move.effect.kind)) add(DECENT);
      if (mind.has('risky')) add(this.risky(move, foe));
      if (mind.has('try_to_2hko')) add(tryTo2hko(mind, move, foe));
      if (mind.has('prefer_baton_pass')) add(preferBatonPass(mind, move, foe));
      if (mind.has('hp_aware')) add(hpAware(mind, move, foe));
      if (mind.has('powerful_status')) add(powerfulStatus(mind, this.viability, move, foe));
      if (mind.foresight(foe)?.leavingFor != null) add(predictSwitch(mind, move, foe));
      // AI_FLAG_DOUBLE_BATTLE: siempre en dobles, tenga las banderas que tenga.
      if (mind.view.isDouble) add(this.doubles(move, foe));
      return score;
    });
    if (mind.has('check_viability')) for (const i of this.bestDamaging(moves, foe)) scores[i] = scores[i]! + WEAK;
    return scores;
  }

  // ------------------------------------------------------------ AI_CheckBadMove

  /** Los puntos que pierde un movimiento que no serviría de nada (AI_CheckBadMove). */
  private badMove(move: Move, foe: BattlerRef, depth = 0): number {
    const { mind } = this;
    const me = mind.me;
    const kind = move.effect.kind;
    const mon = mind.mon(me);
    const view = mind.view;
    const incoming = mind.incoming(foe);
    const faster = mind.faster(me, foe, move);
    const damaging = move.category !== 'status';
    const major = majorOf(move);
    const selfTarget = targetsSelf(move);
    const bench = mind.bench(me);
    const foeBench = mind.bench(foe);
    const hp = mind.hpPercent(me);
    const noGuard = mind.ability(me) === 'no_guard' || mind.ability(foe) === 'no_guard';

    // Contra uno que está bajo tierra, en el aire… si va antes, falla.
    const semi = view.vol(foe, 'semi');
    if (!selfTarget && move.target !== 'field' && typeof semi === 'string' && faster && kind !== 'semi_invulnerable' && !noGuard && !(SEMI_INVULNERABLE_HIT[semi] ?? []).some((t) => trait(move, t))) return -10;
    // Los de carga, si el otro lo puede debilitar mientras.
    if (this.charges(move) && mind.canFaint(foe, me)) return -10;
    // No entretenerse si se espera un Puño Certero.
    if (!damaging && major !== 'sleep' && incoming?.effect.kind !== 'focus_punch' && mind.any(foe, (m) => m.effect.kind === 'focus_punch' && mind.isBest(foe, me, m)) && mind.chance(50)) return -20;
    const estimate = mind.estimate(me, foe, move);
    let score = 0;
    // Descongelar a un rival congelado, solo si es muy eficaz.
    if (damaging && mind.mon(foe).status.kind === 'freeze' && move.type === 'fire' && estimate.effectiveness < 2 && mind.any(me, (m) => m.category !== 'status' && m.type !== 'fire')) score -= 1;
    if (damaging && estimate.effectiveness === 0) return -20;
    if (!selfTarget && move.target !== 'field') {
      const ability = mind.ability(foe);
      if (ability === 'magic_bounce' && trait(move, 'magicCoatAffected')) return -20;
      if (ability === 'wonder_guard' && damaging && estimate.effectiveness < 2) return -20;
      if (ability === 'contrary' && !damaging && move.secondaryEffects.some((e) => e.kind === 'stat_change_effect_minus')) return -20;
      if (damaging && ability === 'justified' && move.type === 'dark') return -10;
      if (damaging && ability === 'rattled' && ['dark', 'ghost', 'bug'].includes(move.type)) return -10;
      if (ability === 'magic_guard' && (kind === 'leech_seed' || ['poison', 'toxic', 'burn'].includes(major ?? '') || (kind === 'curse' && mind.types(me).includes('ghost')))) score -= 5;
      // Pararrayos y Colector del otro rival se lo llevarían.
      const other = mind.otherFoe(foe);
      const rod = other && move.target === 'selected' ? mind.ability(other) : '';
      if ((rod === 'lightning_rod' && move.type === 'electric') || (rod === 'storm_drain' && move.type === 'water')) return -20;
    }
    if (isExplosion(move)) {
      if (!this.explosive) score -= 5;
      if (mind.sideHasAbility(foe, 'damp') || mind.sideHasAbility(me, 'damp')) score -= 10;
      else score -= this.lastStand(foeBench);
    }
    // Probado en seco: si falla o no cambiaría nada, no.
    if (!damaging && !UNPROBED.has(kind) && !mind.tools.moves.wouldWork(view, me, selfTarget ? me : foe, move)) score -= 10;
    if (this.partnerSame(move, foe)) score -= 10;

    switch (kind) {
      case 'hit':
        // Tiro Vital: irá después aunque sea más rápido.
        if (mind.priority(me, move) < 0 && mind.faster(me, foe) && hp < 40) score -= 2;
        break;
      case 'final_gambit':
        if (!this.gambit) score -= 5;
        score -= this.lastStand(foeBench);
        break;
      case 'curse':
        if (mind.types(me).includes('ghost') && hp <= 50) score -= 10;
        break;
      case 'belly_drum':
      case 'stat_change_half_hp':
        if (mind.sideHasAbility(foe, 'unaware') || hp <= 60) score -= 10;
        break;
      case 'clangorous_soul':
        if (hp <= 50) score -= 10;
        break;
      case 'charge':
        if (!mind.any(me, (m) => m.type === 'electric')) score -= 10;
        break;
      case 'psych_up': {
        // Copiar los cambios del rival solo si, sumando los que importan, se sale ganando.
        const gain = (Object.keys(NEUTRAL_STAGES) as BattleStat[])
          .filter((st) => (st !== 'attack' || mind.hasCategory(me, 'physical')) && (st !== 'spAttack' || mind.hasCategory(me, 'special')))
          .reduce((sum, st) => sum + mind.stage(foe, st) - mind.stage(me, st), 0);
        if (gain < 0) score -= 10;
        break;
      }
      case 'haze':
        // No perder lo que se ha subido ni regalarle lo que se le ha bajado.
        if ([me, ...(mind.ally ? [mind.ally] : [])].some((r) => mind.positiveStages(r) > 0)) score -= 10;
        if (mind.foes.some((r) => Object.values(view.battler(r)?.stages ?? {}).some((n) => n < 0))) score -= 10;
        break;
      case 'focus_punch':
        if (mind.hasDamaging(foe) && !(view.num(me, 'substitute') > 0 || mind.incapacitated(foe) || mind.infatuated(foe) || mind.confused(foe))) score -= 10;
        if (mind.hasEffect(me, 'substitute') && view.num(me, 'substitute') === 0) score -= 10;
        if (mind.hasStatusMove(me, 'sleep') && mind.mon(foe).status.kind !== 'sleep') score -= 10;
        break;
      case 'reflect_damage':
        if (mind.incapacitated(foe) || mind.infatuated(foe) || mind.confused(foe)) score -= 1;
        if (incoming ? incoming.category === 'status' : !mind.has('risky')) score -= 10;
        break;
      case 'roar':
        if (foeBench === 0 || mind.ability(foe) === 'suction_cups') score -= 10;
        break;
      case 'ohko':
        if (!this.shouldTryOhko(move, foe)) score -= 10;
        break;
      case 'substitute':
      case 'shed_tail':
        if (kind === 'shed_tail' && bench === 0) score -= 10;
        if (view.num(me, 'substitute') > 0 || mind.ability(foe) === 'infiltrator') score -= 8;
        else if (hp <= (kind === 'substitute' ? 25 : 50)) score -= 10;
        else if (mind.any(foe, (m) => trait(m, 'ignoresSubstitute') || m.flags.sound)) score -= 8;
        break;
      case 'leech_seed':
        if (mind.ability(foe) === 'liquid_ooze') score -= 3;
        break;
      case 'disable':
      case 'encore':
        if (!incoming) score -= 10;
        break;
      case 'snore':
      case 'sleep_talk':
        if (!(mon.status.kind === 'sleep' && mon.status.turnsLeft > 1) && mind.ability(me) !== 'comatose') score -= 10;
        break;
      case 'perish_song': {
        const deaf = (r: BattlerRef | null): boolean => !!r && mind.ability(r) === 'soundproof';
        if (bench === 0 && foeBench >= 1 && !deaf(me) && !deaf(mind.ally)) score -= 10;
        if (mind.foes.every((r) => deaf(r) || view.num(r, 'perish') > 0)) score -= 10;
        break;
      }
      case 'weather_and_switch':
      case 'parting_shot':
      case 'healing_wish':
      case 'lunar_dance':
      case 'assist':
        if (bench === 0) score -= 10;
        break;
      case 'baton_pass':
        if (bench === 0) score -= 10;
        else if (mind.positiveStages(me) === 0 && !['substitute', 'magnetRise', 'aquaRing', 'ingrain'].some((v) => view.num(me, v) > 0)) score -= 6;
        break;
      case 'future_sight':
        score += mind.foes.some((r) => view.field[`future:${r.side}:${r.slot}`] !== undefined) ? -12 : GOOD;
        break;
      case 'teleport':
      case 'heal_pulse':
        score -= 10;
        break;
      case 'first_turn_only':
        if (!mind.firstTurn(me)) score -= 10;
        if (/^choice_/.test(mind.item(me) ?? '')) score -= 5;
        break;
      case 'swallow':
        if (hp >= 80) score -= 5;
        break;
      case 'memento':
        if (bench === 0 || (mind.stage(foe, 'attack') === -6 && mind.stage(foe, 'spAttack') === -6)) score -= 10;
        break;
      case 'follow_me':
      case 'helping_hand':
        if (!mind.ally || mind.partner?.move.category === 'status') score -= 20;
        break;
      case 'knock_off':
        if (mind.ability(foe) === 'sticky_hold') score -= 10;
        break;
      case 'refresh':
        if (!mind.shouldCure(me)) score -= 10;
        break;
      case 'copycat':
      case 'mirror_move':
        if (!incoming || incoming.effect.kind === kind || depth > 0) score -= 10;
        else return this.badMove(incoming, foe, depth + 1);
        break;
      case 'me_first':
        if (!incoming || !faster || depth > 0) score -= 10;
        else return this.badMove(incoming, foe, depth + 1);
        break;
      case 'bide':
        if (!mind.hasDamaging(foe) || hp < 30 || mind.incapacitated(foe)) score -= 10;
        break;
      case 'hit_switch_target':
        if (view.num(foe, 'perish') > 0 || (mind.hpPercent(foe) < 10 && mind.secondaryDamage(foe) > 0)) score -= 10;
        break;
      case 'moonlight':
      case 'morning_sun':
      case 'synthesis':
      case 'rest':
      case 'restore_hp':
      case 'roost': {
        if (hp >= 90 && mon.currentHp < mon.stats.hp) score -= 9;
        const dim = ['rain', 'heavy_rain', 'sandstorm', 'hail', 'snow', 'fog'].includes(view.weather.weather);
        if (hp < 90 && dim && ['moonlight', 'morning_sun', 'synthesis'].includes(kind)) score -= 3;
        break;
      }
      case 'recoil_if_miss':
        if (mind.ability(me) !== 'magic_guard' && mind.accuracy(me, foe, move) < 75 && !mind.has('risky')) score -= 6;
        break;
      case 'laser_focus':
        if (['shell_armor', 'battle_armor'].includes(mind.ability(foe))) score -= 8;
        break;
      case 'lock_on':
        if (noGuard) score -= 10;
        break;
      case 'destiny_bond':
        if (view.num(me, 'destinyBond') > 0) score -= 10;
        break;
      case 'endure':
        if (mon.currentHp === 1 || mind.secondaryDamage(me) > 0) score -= 10;
        break;
      case 'protect':
        score += this.badProtect(move, foe, incoming);
        break;
      case 'court_change':
      case 'defog': {
        const ours = view.conditions[me.side];
        const theirs = view.conditions[foe.side];
        const hazards = theirs.spikesLayers > 0 || theirs.toxicSpikesLayers > 0 || theirs.stealthRock || theirs.stickyWeb === true;
        if (hazards && (kind === 'defog' || bench !== 0)) score -= 10;
        if (kind === 'court_change' && (ours.reflectTurns > 0 || ours.lightScreenTurns > 0 || ours.tailwindTurns > 0)) score -= 1;
        break;
      }
      case 'semi_invulnerable':
        if (incoming?.effect.kind === 'semi_invulnerable' && !faster) score -= 10;
        if (move.effect.params?.['state'] === 'STATE_ON_AIR' && mind.secondaryDamage(me) >= mon.currentHp) score -= 10;
        break;
      case 'magic_coat':
        if (!mind.any(foe, (m) => trait(m, 'magicCoatAffected'))) score -= 10;
        break;
      case 'snatch':
        if (!mind.any(foe, (m) => trait(m, 'snatchAffected'))) score -= 10;
        break;
      case 'power_trick':
        if (mon.stats.defense >= mon.stats.attack && !mind.hasCategory(me, 'physical')) score -= 10;
        break;
      case 'power_swap':
        if (mind.stage(me, 'attack') >= mind.stage(foe, 'attack') && mind.stage(me, 'spAttack') >= mind.stage(foe, 'spAttack')) score -= 10;
        break;
      case 'guard_swap':
        if (mind.stage(me, 'defense') >= mind.stage(foe, 'defense') && mind.stage(me, 'spDefense') >= mind.stage(foe, 'spDefense')) score -= 10;
        break;
      case 'speed_swap':
        if (view.fieldNum('trickRoom') > 0 ? mon.stats.speed <= mind.mon(foe).stats.speed : mon.stats.speed >= mind.mon(foe).stats.speed) score -= 10;
        break;
      case 'heart_swap':
        if (mind.positiveStages(me) >= mind.positiveStages(foe)) score -= 10;
        break;
      case 'power_split':
        if (mon.stats.attack + mon.stats.spAttack >= mind.mon(foe).stats.attack + mind.mon(foe).stats.spAttack) score -= 10;
        break;
      case 'guard_split':
        if (mon.stats.defense + mon.stats.spDefense >= mind.mon(foe).stats.defense + mind.mon(foe).stats.spDefense) score -= 10;
        break;
      case 'natural_gift':
        if (!mind.tools.moves.items.isBerryItem(mon.heldItemId)) score -= 10;
        break;
      case 'fling':
        if (!mon.heldItemId || !((mind.tools.catalog.items.get(mon.heldItemId)?.flingPower ?? 0) > 0)) score -= 10;
        break;
      case 'trick_room': {
        // Ni poner uno que no le conviene ni quitar el que le viene bien.
        const left = view.fieldNum('trickRoom');
        if (left === 0 ? !this.viability.wantsTrickRoom() : left > 1 && this.viability.wantsTrickRoom()) score -= 10;
        break;
      }
      case 'topsy_turvy': {
        const up = mind.positiveStages(foe);
        const down = Object.values(view.battler(foe)?.stages ?? {}).reduce((n, s) => n + Math.max(0, -s), 0);
        if (up === 0) score -= 10;
        else if (down < up) score -= 5;
        break;
      }
      case 'quash':
        if (!mind.ally || !faster) score -= 10;
        break;
      case 'after_you':
      case 'instruct':
        score -= 10;
        break;
      case 'electrify':
        if (!faster) score -= 10;
        break;
      case 'powder':
        if (!mind.any(foe, (m) => m.type === 'fire')) score -= 10;
        break;
      case 'recycle':
        if (mon.heldItemId || view.field[`consumed:${me.side}:${mon.uid}`] === undefined) score -= 10;
        break;
      case 'sucker_punch':
        if (!faster || (mind.hasCategory(foe, 'status') && mind.chance(50)) || (mind.foresight(foe)?.move?.category === 'status' && mind.chance(50))) score -= 10;
        break;
      case 'synchronoise':
        if (mind.item(foe) !== 'ring_target' && !mind.types(foe).some((t) => mind.types(me).includes(t))) score -= 10;
        break;
      case 'flail':
        if (!faster || hp > 50) score -= 4;
        break;
      case 'revival_blessing':
        if (mind.canFaint(me, foe) || (mind.canFaint(foe, me) && !faster)) score -= 10;
        break;
      default:
        break;
    }
    if (major && major !== 'sleep' && !this.shouldInflict(major, foe)) score -= 5;
    // Con un objeto de elección no se encadena a uno de estado.
    if (/^choice_/.test(mind.item(me) ?? '') && !damaging) {
      if (selfTarget ? !['destiny_bond', 'wish', 'healing_wish', 'aurora_veil'].includes(kind) : bench < 1 || mind.trapped(me)) score -= 30;
    }
    return score;
  }

  /** Se queda un turno preparándose, a la vista (IsTwoTurnNotSemiInvulnerableMove). */
  private charges(move: Move): boolean {
    const { mind } = this;
    if (move.effect.kind !== 'two_turns_attack' && move.effect.kind !== 'solar_beam') return false;
    const weather = move.effect.params?.['weather'];
    const ready = (weather === 'sun' && ['sun', 'harsh_sun'].includes(mind.view.weather.weather)) || (weather === 'rain' && ['rain', 'heavy_rain'].includes(mind.view.weather.weather));
    return !ready && mind.item(mind.me) !== 'power_herb';
  }

  /** El compañero ya va a hacer lo mismo (DoesPartnerHaveSameMoveEffect), con los que no se suman. */
  private partnerSame(move: Move, foe: BattlerRef): boolean {
    const partner = this.mind.partner;
    if (!partner || move.category !== 'status' || partner.move.effect.kind !== move.effect.kind || move.target === 'user' || move.effect.kind === 'stat_change') return false;
    return move.target !== 'selected' || partner.target.slot === foe.slot;
  }

  /** ShouldPoison, ShouldBurn, ShouldParalyze: hay a quien el estado le viene bien. */
  private shouldInflict(kind: MajorStatusKind, foe: BattlerRef): boolean {
    const { mind } = this;
    const ability = mind.ability(foe);
    if (['marvel_scale', 'quick_feet', 'magic_guard'].includes(ability) || (ability === 'guts' && mind.hasCategory(foe, 'physical'))) return false;
    if (kind === 'poison' || kind === 'toxic') return !(ability === 'poison_heal' || (ability === 'toxic_boost' && mind.hasCategory(foe, 'physical')));
    if (kind === 'burn') return !(ability === 'heatproof' || (ability === 'flare_boost' && mind.hasCategory(foe, 'special')));
    return true;
  }

  /** ¿Merece la pena jugársela con un golpe fulminante? (ShouldTryOHKO). */
  private shouldTryOhko(move: Move, foe: BattlerRef): boolean {
    const { mind } = this;
    const user = mind.mon(mind.me);
    const target = mind.mon(foe);
    if (mind.ability(foe) === 'sturdy' || target.level > user.level) return false;
    if (mind.item(foe) === 'focus_sash' && target.currentHp === target.stats.hp) return false;
    if (mind.view.num(mind.me, 'lockOn') > 0 || mind.ability(mind.me) === 'no_guard' || mind.ability(foe) === 'no_guard') return true;
    return mind.chance(mind.accuracy(mind.me, foe, move) - 1);
  }

  /** Los puntos que pierde protegerse cuando no toca: seguidas, sin amenaza o contra quien atraviesa la protección. */
  private badProtect(move: Move, foe: BattlerRef, incoming: Move | null): number {
    const { mind } = this;
    const method = String(move.effect.params?.['protectMethod'] ?? '');
    if (method === 'quick_guard' && (incoming?.priority ?? 0) <= 0) return -10;
    if (method === 'wide_guard' && !['all_opponents', 'all_others'].includes(incoming?.target ?? '')) return -10;
    if (method === 'crafty_shield' && !mind.ally) return -10;
    if (method === 'mat_block' && !mind.firstTurn(mind.me)) return -10;
    if (incoming && !incoming.flags.protectable && incoming.category !== 'status') return -10;
    if (mind.incapacitated(foe)) return -10;
    if (['quick_guard', 'wide_guard', 'crafty_shield'].includes(method)) return 0;
    if (mind.secondaryDamage(mind.me) >= mind.mon(mind.me).currentHp) return -10;
    const uses = mind.view.num(mind.me, 'protectStreak');
    if (uses === 1 && mind.chance(50)) return mind.oneOnOne ? -6 : -10;
    return uses >= 2 ? -10 : 0;
  }

  // ------------------------------------------------------------ AI_TryToFaint

  /** Los puntos por poder debilitar al rival este turno (AI_TryToFaint). */
  private tryToFaint(move: Move, foe: BattlerRef): number {
    const { mind } = this;
    const me = mind.me;
    if (move.category === 'status') return 0;
    const faster = mind.faster(me, foe, move);
    if (mind.kills(me, foe, move) && (!sacrifices(move) || this.considersSacrifice(move, foe, faster))) return faster ? FAST_KILL : SLOW_KILL;
    // Lo van a debilitar antes: al menos, uno de prioridad.
    if (mind.canFaint(foe, me) && !mind.faster(me, foe) && mind.priority(me, move) > 0) return !mind.view.isDouble && mind.chance(50) ? SLOW_KILL + 2 : LAST_CHANCE;
    return 0;
  }

  /** LAST_MON_PREFERS_NOT_SACRIFICE (`ai.lastMonSpares`): el último que le queda no se sacrifica. */
  private lastStand(foeBench: number): number {
    const { mind } = this;
    if (!feature(mind.tools.catalog, 'ai.lastMonSpares') || mind.bench(mind.me) > 0) return 0;
    return foeBench > 0 ? 10 : 1;
  }

  /** ShouldConsiderSelfSacrificeDamageEffect. */
  private considersSacrifice(move: Move, foe: BattlerRef, faster: boolean): boolean {
    const { mind } = this;
    if (mind.has('will_suicide')) return true;
    if (isExplosion(move)) return !mind.view.isDouble && this.explosive;
    const base = (r: BattlerRef): number => mind.tools.catalog.species.get(mind.mon(r).speciesId)?.baseStats.hp ?? 0;
    return this.gambit && faster && mind.hpPercent(mind.me) >= mind.hpPercent(foe) && base(mind.me) >= base(foe);
  }

  // ------------------------------------------------------------ AI_CompareDamagingMoves

  /**
   * De los que hacen daño, el que lo debilita en menos golpes; si empatan, por este orden: que no lo frene una baya, que
   * no haya que cargarlo, que vaya antes, que no lo debilite a él, que lo debilite seguro, que acierte más y que su efecto
   * sea mejor. Devuelve los que ganan (más de uno si siguen empatados).
   */
  private bestDamaging(moves: readonly Move[], foe: BattlerRef): number[] {
    const { mind } = this;
    const me = mind.me;
    const entries = moves.flatMap((move, index) => {
      if (move.category === 'status' || move.power === 0 || ((mind.has('risky') || mind.has('prefer_highest_damage_move')) && mind.isBest(me, foe, move))) return [];
      const faster = mind.faster(me, foe, move);
      const plain = mind.hits(me, foe, move);
      const hits = plain > 0 && sacrifices(move) && !this.considersSacrifice(move, foe, faster) ? UNKNOWN_HITS : plain;
      return hits > 0 ? [{ move, index, hits, faster }] : [];
    });
    if (entries.length === 0) return [];
    const least = Math.min(...entries.map((e) => e.hits));
    const best = entries.filter((e) => e.hits === least);
    if (best.length === 1) return [best[0]!.index];
    const ko = least === 1;
    const costly = (m: Move): boolean => sacrifices(m) || this.recoilKills(m);
    const sure = (m: Move): boolean => mind.damage(me, foe, m, 'min') >= mind.mon(foe).currentHp;
    // Cada criterio, como un número: el orden de la lista es el de MOVE_COMPARISON (PRIORITY_*).
    const keys = best.map((e) => [
      ko ? Number(!mind.estimate(me, foe, e.move).resisted) : 0,
      Number(!this.charges(e.move)),
      ko ? Number(e.faster) : 0,
      Number(!costly(e.move)),
      ko && mind.has('try_to_faint') ? Number(sure(e.move)) : 0,
      mind.accuracy(me, foe, e.move),
      this.effectRank(e.move, foe, least),
    ]);
    const compare = (a: readonly number[], b: readonly number[]): number => a.map((v, i) => v - b[i]!).find((d) => d !== 0) ?? 0;
    const top = [...keys].sort((a, b) => compare(b, a))[0]!;
    return best.filter((_e, i) => compare(keys[i]!, top) === 0).map((e) => e.index);
  }

  /** ¿Se debilitaría por el retroceso? (AI_IsDamagedByRecoil). */
  private recoilKills(move: Move): boolean {
    const { mind } = this;
    const mon = mind.mon(mind.me);
    if (['rock_head', 'magic_guard'].includes(mind.ability(mind.me)) || mind.foes.every((f) => mind.bench(f) === 0)) return false;
    const kind = move.effect.kind;
    if (kind === 'max_hp_50_recoil' || kind === 'chloroblast') return Math.ceil(mon.stats.hp / 2) >= mon.currentHp;
    return kind === 'recoil' && Math.floor((mon.stats.hp * Number(move.effect.params?.['recoilPercentage'] ?? 25)) / 100) >= mon.currentHp;
  }

  /** CompareMoveEffects: 2 si su efecto ayuda, 1 si ni una cosa ni otra, 0 si perjudica. */
  private effectRank(move: Move, foe: BattlerRef, hits: number): number {
    const { mind } = this;
    const me = mind.me;
    const kind = move.effect.kind;
    const contact = move.flags.makesContact && mind.ability(me) !== 'long_reach' && mind.item(me) !== 'protective_pads';
    if (contact && (mind.item(foe) === 'rocky_helmet' || ['iron_barbs', 'rough_skin'].includes(mind.ability(foe)))) return 0;
    if (isExplosion(move) || ['max_hp_50_recoil', 'chloroblast', 'final_gambit'].includes(kind)) return 0;
    if ((kind === 'recoil' || kind === 'recoil_if_miss') && !['rock_head', 'magic_guard'].includes(mind.ability(me))) return 0;
    let plus = (kind === 'fell_stinger' || kind === 'pursuit') && hits === 1;
    for (const effect of move.secondaryEffects) {
      const self = effect.params?.['self'] === true;
      const sign = mind.ability(self ? me : foe) === 'contrary' ? -1 : 1;
      if (effect.kind === 'recharge') return 0;
      if (effect.kind === 'absorb') {
        if (mind.ability(foe) === 'liquid_ooze') return 0;
        plus ||= mind.mon(me).currentHp < mind.mon(me).stats.hp || !mind.faster(me, foe, move);
      }
      for (const [stat, raw] of stagesOf(effect)) {
        const n = raw * sign;
        if (self ? n < 0 : n > 0 && hits > 1) return 0;
        plus ||= self ? mind.stage(me, stat) < 6 : hits > 1 && mind.stage(foe, stat) > -6;
      }
      const status = statusFromEffect(effect.kind);
      if (!self && status) plus ||= mind.canInflict(me, foe, status, move);
      if (effect.kind === 'confusion') plus ||= !mind.confused(foe) && mind.ability(foe) !== 'own_tempo';
      if (effect.kind === 'flinch') plus ||= this.viability.shouldFlinch(move, foe);
    }
    return plus && mind.ability(me) !== 'sheer_force' ? 2 : 1;
  }

  // ------------------------------------------------------------ AI_Risky

  /** Los puntos que le da un entrenador que arriesga (AI_Risky). */
  private risky(move: Move, foe: BattlerRef): number {
    const { mind } = this;
    const base = (r: BattlerRef) => mind.tools.catalog.species.get(mind.mon(r).speciesId)?.baseStats;
    const mine = base(mind.me);
    const theirs = base(foe);
    const hp = mind.hpPercent(mind.me);
    const score = move.criticalHitStage > 0 ? DECENT : 0;
    if (isExplosion(move)) return score + 3;
    switch (move.effect.kind) {
      case 'reflect_damage': {
        const categories = String(move.effect.params?.['reflectDamage.damageCategories'] ?? '');
        const lean = (theirs?.attack ?? 0) - (theirs?.spAttack ?? 0);
        return score + ((categories.includes('PHYSICAL') && lean >= 10) || (categories.includes('SPECIAL') && lean <= -10) ? 3 : 0);
      }
      case 'memento':
        return score + (hp < 50 && mind.chance(50) ? DECENT : 0);
      case 'revenge':
        return score + ((theirs?.speed ?? 0) >= (mine?.speed ?? 0) + 10 ? DECENT : 0);
      case 'belly_drum':
      case 'stat_change_half_hp':
        return score + (hp >= 90 ? DECENT : 0);
      case 'clangorous_soul':
        return score + (hp >= 70 ? DECENT : 0);
      case 'max_hp_50_recoil':
      case 'chloroblast':
      case 'swagger':
      case 'attract':
      case 'ohko':
        return score + DECENT;
      case 'hit':
        return score + (move.secondaryEffects.some((e) => e.kind === 'stat_plus') && mind.chance(50) ? DECENT : 0);
      default:
        return score;
    }
  }

  // ------------------------------------------------------------ AI_DoubleBattle

  /** Lo que cambia por tener un compañero al lado (contra un rival; al aliado, `allyScore`). */
  private doubles(move: Move, foe: BattlerRef): number {
    const { mind } = this;
    const me = mind.me;
    const ally = mind.ally;
    if (!ally) return move.effect.kind === 'helping_hand' ? -10 : 0;
    const partner = mind.partner;
    let score = 0;
    if (partner && partner.move.id === move.id && move.category === 'status' && move.target !== 'user' && (move.target !== 'selected' || partner.target.slot === foe.slot)) score -= 10;
    if (partner?.move.effect.kind === 'helping_hand' && move.category === 'status') score -= 7;
    if (this.redundantTarget(move, foe, ally)) score -= 1;
    switch (move.effect.kind) {
      case 'round':
      case 'fusion_combo':
        if (mind.hasEffect(ally, move.effect.kind)) score += BEST;
        break;
      case 'helping_hand':
        score += this.helpingHandScore(ally);
        break;
      case 'magnet_rise':
        if (mind.grounded(me) && mind.hasEffect(ally, 'earthquake', 'magnitude')) score += DECENT;
        break;
      case 'trick_room':
        if (mind.view.fieldNum('trickRoom') === 1 && this.viability.wantsTrickRoom() && mind.hasEffect(ally, 'trick_room') && mind.chance(35)) score += 10;
        break;
      default:
        break;
    }
    if (move.target === 'all_others' && move.category !== 'status') score += this.friendlyFire(move, ally);
    return score;
  }

  /** Los que también le dan al compañero (Terremoto, Explosión, Surf). */
  /**
   * AI_DOUBLE_TARGET_COORDINATION: el compañero ya ha elegido un golpe que debilita seguro a ese rival; mejor repartirse.
   * No cuenta si puede fallar, si el rival puede aguantarlo, si el compañero no va a poder atacar o si un rival más rápido
   * puede tumbar antes a uno de los dos.
   */
  private redundantTarget(move: Move, foe: BattlerRef, ally: BattlerRef): boolean {
    const { mind } = this;
    const plan = mind.partner;
    if (!plan || mind.foes.length < 2 || move.category === 'status' || move.target !== 'selected') return false;
    if (plan.move.category === 'status' || plan.move.target !== 'selected' || refKey(plan.target) !== refKey(foe)) return false;
    if (mind.damage(ally, foe, plan.move, 'min') < mind.mon(foe).currentHp || mind.view.num(foe, 'substitute') > 0 || mind.endures(ally, foe, plan.move)) return false;
    if (!mind.has('risky') && mind.accuracy(ally, foe, plan.move) < (mind.has('conservative') ? 100 : 75)) return false;
    if (mind.incapacitated(ally) || ['semi_invulnerable', 'two_turns_attack', 'solar_beam', 'future_sight', 'focus_punch'].includes(plan.move.effect.kind)) return false;
    return !mind.foes.some((f) => mind.moves(f).some((m) => mind.faster(f, ally, m) && (mind.kills(f, ally, m) || (refKey(f) === refKey(foe) && mind.kills(f, mind.me, m)))));
  }

  /** Lo que opina de usarlo sobre el compañero o dándole de paso (AI_DoubleBattle). */
  private friendlyFire(move: Move, ally: BattlerRef): number {
    const { mind } = this;
    const me = mind.me;
    if (mind.partner?.move.effect.kind === 'protect') return 0;
    if (!mind.kills(me, ally, move)) return mind.item(ally) === 'weakness_policy' && mind.estimate(me, ally, move).effectiveness >= 2 && mind.hits(me, ally, move) > (mind.has('risky') ? 2 : mind.has('conservative') ? 4 : 3) ? GOOD : 0;
    const falls = mind.foes.filter((f) => mind.kills(me, f, move)).length;
    if (mind.foes.length > 1 && falls === mind.foes.length) return isExplosion(move) && !mind.has('risky') && !mind.has('will_suicide') ? 0 : 10;
    // Si al compañero lo iban a tumbar igualmente, se pierde menos.
    if (mind.foes.every((f) => mind.canFaint(f, ally))) return (falls > 0 ? WEAK : 0) + (['moxie', 'beast_boost', 'chilling_neigh', 'grim_neigh'].includes(mind.ability(me)) ? GOOD : 0);
    return falls > 0 ? -3 : -10;
  }

  /** Lo que vale Refuerzo con ese compañero. */
  private helpingHandScore(ally: BattlerRef): number {
    const { mind } = this;
    if (!mind.hasDamaging(ally) || mind.ability(ally) === 'good_as_gold' || mind.partner?.move.category === 'status') return -10;
    let score = 0;
    if (mind.foes.every((f) => mind.canFaint(f, mind.me) && !mind.faster(mind.me, f))) score += GOOD;
    if (mind.foes.every((f) => mind.leastHits(mind.me, f) > mind.leastHits(ally, f) && mind.leastHits(ally, f) > 1)) score += GOOD;
    return score;
  }

  /** Un movimiento apuntado al compañero: solo si le hace un favor (más de 100); si no, -1 y no se usa contra él. */
  allyScore(move: Move): number {
    const { mind } = this;
    const { ally, me } = mind;
    const foe = mind.foes[0];
    if (!ally || !foe || !['selected', 'ally', 'user_or_ally'].includes(move.target) || mind.partner?.move.effect.kind === 'protect') return -1;
    const mon = mind.mon(ally);
    const ability = mind.ability(ally);
    let score = 0;
    if (move.category !== 'status' && move.effect.kind !== 'hit_enemy_heal_ally') {
      // Darle con lo que su habilidad aprovecha (Absorbe Agua, Electromotor, Absorbe Fuego, Herbívoro…).
      if (ALLY_GAINS[ability] !== move.type) return -1;
      const heals = ['volt_absorb', 'water_absorb', 'dry_skin', 'earth_eater'].includes(ability);
      const stat = ability === 'motor_drive' ? 'speed' : ability === 'sap_sipper' ? 'attack' : ability === 'well_baked_body' ? 'defense' : 'spAttack';
      if (heals) score += mind.shouldRecover(ally, foe, move, 25) ? WEAK : 0;
      else if (ability === 'flash_fire') score += mind.view.num(ally, 'flashFire') === 0 && mind.hasDamagingType(ally, 'fire') ? WEAK : 0;
      else score += mind.statUpScore(ally, foe, stat, 1) > 0 ? WEAK : 0;
      return score > 0 ? SCORE_DEFAULT + score : -1;
    }
    switch (move.effect.kind) {
      case 'heal_pulse':
      case 'hit_enemy_heal_ally':
        if (mon.currentHp < mon.stats.hp / 2 && mind.foes.every((f) => mind.faster(me, f, move))) score += WEAK;
        break;
      case 'stat_change':
        for (const [stat, n] of move.secondaryEffects.flatMap((e) => stagesOf(e))) score += n > 0 ? mind.statUpScore(ally, foe, stat, n) : -10;
        break;
      case 'purify':
        if (mind.shouldCure(ally)) score += DECENT;
        break;
      case 'swagger':
        if (mind.hasCategory(ally, 'physical') && (ability === 'own_tempo' || ['cure_confusion', 'cure_status'].includes(mind.item(ally) ?? ''))) score += WEAK;
        break;
      case 'skill_swap':
      case 'gastro_acid':
      case 'overwrite_ability':
      case 'entrainment':
        if (['truant', 'slow_start', 'defeatist'].includes(ability)) score += DECENT;
        break;
      case 'after_you':
        if (mind.hasEffect(ally, 'trick_room') && mind.view.fieldNum('trickRoom') === 0) score += DECENT;
        break;
      default:
        break;
    }
    return score > 0 ? SCORE_DEFAULT + score : -1;
  }
}
