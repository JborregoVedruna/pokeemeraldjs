import { feature } from '../../../config/Features';
import type { BattlerRef } from '../../../battle/BattleTypes';
import type { AiSituation } from '../../../battle/CustomAi';
import type { TrainerAiFlag } from '../../../trainer/Trainer';
import type { Move } from '../../../pokemon/Move';
import type { Species } from '../../../pokemon/Species';
import type { PokemonData } from '../../../pokemon/PokemonInstance';
import type { PokemonType } from '../../../pokemon/PokemonType';
import type { BattleStat } from '../../../pokemon/Stats';
import type { MajorStatusKind } from '../../../pokemon/StatusCondition';
import type { RandomSource } from '../../RandomSource';
import type { BattleCatalog } from './BattleCatalog';
import { BattleDraft, opponentOf, refKey } from './BattleDraft';
import { isTrappedIn } from './BattleRestrictions';
import type { MoveEstimate, MoveExecutor } from './MoveExecutor';

/** GetNoOfHitsToKO cuando no hay golpe que lo debilite (UNKNOWN_NO_OF_HITS). */
export const UNKNOWN_HITS = 0xffff;
/** Por debajo de este tanto por ciento de PS se plantea curarse aunque no corra peligro (ENABLE_RECOVERY_THRESHOLD). */
const RECOVERY_THRESHOLD = 60;

export type Roll = 'min' | 'median' | 'max';
export const STATS: readonly BattleStat[] = ['attack', 'defense', 'speed', 'spAttack', 'spDefense', 'accuracy', 'evasion'];
const STAT_PARAMS: Readonly<Record<string, BattleStat>> = {
  attack: 'attack', defense: 'defense', speed: 'speed', spAtk: 'spAttack', spDef: 'spDefense', accuracy: 'accuracy', evasion: 'evasion',
};

/** ¿Tiene el movimiento esa propiedad? */
export const trait = (move: Move, name: string): boolean => move.traits?.includes(name) ?? false;
/** ¿Se debilita quien lo usa? */
export const isExplosion = (move: Move): boolean => trait(move, 'explosion');

/** Los cambios de características de un efecto: [característica, etapas con su signo]. */
export const stagesOf = (effect: { readonly kind: string; readonly params?: Readonly<Record<string, number | string | boolean>> }): readonly (readonly [BattleStat, number])[] => {
  if (!/^(stat_plus|stat_minus|stat_change_effect_plus|stat_change_effect_minus)$/.test(effect.kind)) return [];
  const sign = effect.kind.endsWith('minus') ? -1 : 1;
  return Object.entries(effect.params ?? {}).flatMap(([key, value]) => (STAT_PARAMS[key] && typeof value === 'number' && value > 0 ? [[STAT_PARAMS[key]!, sign * value] as const] : []));
};

/** Azar sin azar para las pruebas en seco de la IA: siempre la mitad, así pensar no gasta tiradas del combate. */
export const STEADY_RANDOM: RandomSource = {
  nextInt: (max) => Math.floor(max / 2),
  range: (min, max) => Math.floor((min + max) / 2),
  chance: (percent) => percent > 50,
  nextUint32: () => 0x7fffffff,
};

/** Lo que espera de un rival este turno: su movimiento y, si cree que se va a retirar, por quién (su sitio en el equipo). */
export interface Foresight {
  readonly move: Move | null;
  readonly leavingFor: number | null;
}

/** ASSUME_STATUS_HIGH_ODDS / _MEDIUM_ODDS / _LOW_ODDS: los movimientos que suelen llevar (ShouldRecordStatusMove). */
const HIGH_ODDS: ReadonlySet<string> = new Set(['aurora_veil', 'weather_and_switch', 'first_turn_only', 'follow_me', 'instruct', 'jungle_healing', 'shed_tail']);
const MEDIUM_ODDS: ReadonlySet<string> = new Set([
  'after_you', 'doodle', 'encore', 'haze', 'parting_shot', 'protect', 'rest', 'roar', 'roost', 'sleep_talk', 'taunt', 'tailwind', 'trick', 'trick_room',
  'light_screen', 'reflect', 'spikes', 'stealth_rock', 'sticky_web', 'toxic_spikes',
]);
const LOW_ODDS: ReadonlySet<string> = new Set(['entrainment', 'fixed_percent_damage', 'gastro_acid', 'imprison', 'teleport']);

/** Con qué probabilidad supone un movimiento sin haberlo visto (AI_FLAG_ASSUME_STATUS_MOVES). */
const assumedOdds = (move: Move): number => {
  const kind = move.effect.kind;
  const status = move.effect.params?.['nonVolatileStatus'];
  if (status !== undefined) return status === 'sleep' ? 90 : 70;
  return HIGH_ODDS.has(kind) ? 90 : MEDIUM_ODDS.has(kind) ? 70 : LOW_ODDS.has(kind) ? 40 : move.category === 'status' ? 25 : 0;
};

/** Lo que la IA tiene apuntado de uno del equipo contrario (struct AiPartyMon); `null`, lo que aún no sabe. */
export interface KnownMon {
  /** Su sitio en el equipo. */
  readonly partyIndex: number;
  readonly fainted: boolean;
  readonly speciesId: string | null;
  readonly abilityId: string | null;
  readonly heldItemId: string | null;
  /** Los movimientos que le conoce. */
  readonly moves: readonly string[];
}

/** Con lo que la IA hace las cuentas (gAiLogicData): su propio ejecutor, con su propio azar, y la Velocidad del motor. */
export interface AiTools {
  readonly catalog: BattleCatalog;
  readonly moves: MoveExecutor;
  readonly random: RandomSource;
  readonly speed: (draft: BattleDraft, ref: BattlerRef) => number;
}

/**
 * Lo que un entrenador sabe del combate antes de decidir (gAiLogicData y gBattleHistory): de los suyos, todo; de los del
 * otro lado, solo los movimientos que les ha visto usar, la habilidad que se ha dejado ver (si no, supone una de las que
 * puede tener la especie) y el objeto que ya ha actuado. Todas las cuentas salen de esa versión del combate (`view`).
 */
export class AiMind implements AiSituation {
  readonly view: BattleDraft;
  /** ¿Se está poniendo en el lugar de un rival? */
  readonly guessing: boolean;
  readonly ally: BattlerRef | null;
  private readonly estimates = new Map<string, MoveEstimate>();
  private readonly known = new Map<string, readonly Move[]>();
  /** Lo que cree que va a hacer cada rival este turno (AI_FLAG_PREDICT_MOVE y _PREDICT_SWITCH). */
  private readonly foreseen = new Map<string, Foresight>();

  constructor(
    readonly tools: AiTools,
    draft: BattleDraft,
    readonly me: BattlerRef,
    readonly flags: ReadonlySet<TrainerAiFlag>,
    /** Lo que ya ha elegido el compañero este turno. */
    readonly partner: { readonly move: Move; readonly target: BattlerRef } | null = null,
    /** Otra mente que ya ha separado lo que se sabe de lo que no: `draft` se toma tal cual. */
    from: AiMind | null = null,
  ) {
    this.view = new BattleDraft(draft.toState());
    this.guessing = from !== null && from.me.side !== me.side;
    const { moves, catalog, random } = tools;
    moves.items.look(this.view);
    this.ally = this.has('attacks_partner') ? null : moves.allyOf(this.view, me);
    // Pensando como un rival: de los suyos sabe lo que `from` ha visto; de los de `from`, todo.
    if (from && from.me.side !== me.side) {
      for (const ref of this.view.activeRefs(me.side)) this.known.set(refKey(ref), from.moves(ref));
      return;
    }
    const hidden = opponentOf(me.side);
    for (const ref of this.view.activeRefs(hidden)) {
      const mon = this.view.pokemon(ref);
      if (!mon) continue;
      const seen = String(this.view.field[`seenMoves:${mon.uid}`] ?? '').split(',').filter(Boolean);
      if (from && from.view.active[hidden][ref.slot]?.pokemonUid === mon.uid) {
        this.known.set(refKey(ref), from.moves(ref));
        continue;
      }
      const knowsMoves = this.has('omniscient') || this.has('move_omniscience');
      if (!knowsMoves) this.known.set(refKey(ref), mon.moves.flatMap((m) => catalog.moves.get(m.moveId) ?? []).filter((m) => seen.includes(String(m.id)) || this.assumes(mon, m)));
      // SetBattlerData: si se cree su Ilusión, piensa con los tipos y las habilidades de quien aparenta ser.
      const looks = this.believes(ref, mon, seen);
      if (looks && this.view.vol(ref, 'types') === undefined) this.view.setVol(ref, 'types', looks.types.join(','));
      const patch: { -readonly [K in keyof PokemonData]?: PokemonData[K] } = {};
      const real = String(mon.abilityId);
      const shown = this.has('omniscient') || this.has('ability_omniscience') || this.view.field[`seenAbility:${mon.uid}`] === real || typeof this.view.vol(ref, 'ability') === 'string' || ['shadow_tag', 'magnet_pull', 'arena_trap'].includes(real);
      if (!shown) {
        const species = looks ?? catalog.species.get(mon.speciesId);
        const options = [...(species?.abilities ?? []), ...(species?.hiddenAbility ? [species.hiddenAbility] : [])].filter((a) => a && String(a) !== 'none');
        const guess = options.length > 1 ? (this.has('weigh_ability_prediction') ? this.likeliest(options) : options[random.nextInt(options.length)]) : options[0];
        if (guess) patch.abilityId = guess;
      }
      if (mon.heldItemId && !this.has('omniscient') && !this.has('item_omniscience') && this.view.field[`seenItem:${mon.uid}`] !== String(mon.heldItemId)) patch.heldItemId = null;
      if (Object.keys(patch).length > 0) this.view.updatePokemon(ref.side, mon.uid, patch);
    }
  }

  /**
   * Ai_InitPartyStruct: lo que sabe de todo el equipo contrario, haya salido o no. Con AI_FLAG_KNOW_OPPONENT_PARTY conoce la
   * especie de cada uno, como en una vista previa del equipo; el resto, según lo visto y lo que sus otras banderas le dejen
   * saber. En el original tampoco lo consulta ninguna decisión: es la ficha que enseña de cada uno.
   */
  static partyKnowledge(draft: BattleDraft, me: BattlerRef, flags: ReadonlySet<TrainerAiFlag>): readonly KnownMon[] {
    const side = opponentOf(me.side);
    const all = flags.has('omniscient');
    return draft.parties[side].map((mon, partyIndex): KnownMon => {
      const seen = (what: string): string => String(draft.field[`seen${what}:${mon.uid}`] ?? '');
      const moves = seen('Moves').split(',').filter(Boolean);
      const met = draft.active[side].some((b) => b?.pokemonUid === mon.uid) || moves.length > 0 || seen('Ability') !== '' || seen('Item') !== '';
      const item = mon.heldItemId ? String(mon.heldItemId) : null;
      return {
        partyIndex,
        fainted: mon.currentHp === 0,
        speciesId: all || flags.has('know_opponent_party') || met ? String(mon.speciesId) : null,
        abilityId: all || flags.has('ability_omniscience') || seen('Ability') === String(mon.abilityId) ? String(mon.abilityId) : null,
        heldItemId: all || flags.has('item_omniscience') || seen('Item') === item ? item : null,
        moves: all || flags.has('move_omniscience') ? mon.moves.map((m) => String(m.moveId)) : moves,
      };
    });
  }

  /** El lado de los rivales. */
  get other(): BattlerRef['side'] {
    return opponentOf(this.me.side);
  }

  /** AI_FLAG_WEIGH_ABILITY_PREDICTION: al azar, más las que mejor nota tienen (RandomWeighted con sus aiRating). */
  private likeliest<T extends string>(options: readonly T[]): T | undefined {
    const weights = options.map((a) => Math.max(0, this.tools.catalog.abilities?.get(a)?.aiRating ?? 0));
    const total = weights.reduce((a, b) => a + b, 0);
    if (total === 0) return options[this.tools.random.nextInt(options.length)];
    let roll = this.tools.random.nextInt(total);
    return options.find((_, i) => (roll -= weights[i]!) < 0);
  }

  /**
   * ShouldFailForIllusion: la especie que cree tener delante, o `null` si no lleva una Ilusión o ya no cuela: ha visto la
   * habilidad, o un movimiento que esa especie no puede aprender ni subiendo de nivel ni con una máquina o un tutor.
   */
  private believes(ref: BattlerRef, mon: PokemonData, seen: readonly string[]): Species | null {
    const other = this.view.illusion(ref);
    const species = other && this.tools.catalog.species.get(other.speciesId);
    if (!species || this.view.field[`seenAbility:${mon.uid}`] === 'illusion') return null;
    const learns = (id: string): boolean => species.levelUpMoves.some((m) => String(m.moveId) === id) || (species.teachableMoves ?? []).some((m) => String(m) === id);
    return seen.every(learns) ? species : null;
  }

  /** ShouldRecordStatusMove: ¿supone que ese Pokémon tiene ese movimiento? La misma respuesta todo el combate. */
  private assumes(mon: PokemonData, move: Move): boolean {
    const species = this.tools.catalog.species.get(mon.speciesId);
    if (this.has('assume_stab') && move.category !== 'status' && move.power > 0 && species?.types.includes(move.type)) return true;
    if (!this.has('assume_status_moves')) return false;
    const odds = assumedOdds(move);
    return odds > 0 && [...`${mon.uid}:${move.id}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7) % 100 < odds;
  }

  /** Guarda lo que cree que hará ese rival. */
  foresee(ref: BattlerRef, what: Foresight): void {
    this.foreseen.set(refKey(ref), what);
  }

  /** Lo que la IA prevé que hará ese rival, si predice. */
  foresight(ref: BattlerRef): Foresight | null {
    return this.foreseen.get(refKey(ref)) ?? null;
  }

  /** ¿Tiene este entrenador esa bandera de la IA? (AI_FLAG_*). */
  has(flag: TrainerAiFlag): boolean {
    return this.flags.has(flag);
  }

  /** Sí, con esa probabilidad en tanto por ciento. */
  chance(percent: number): boolean {
    return this.tools.random.nextInt(100) < percent;
  }

  /** El Pokémon de un combatiente. */
  mon(ref: BattlerRef): PokemonData {
    return this.view.pokemon(ref)!;
  }

  /** Los rivales que siguen en pie. */
  get foes(): readonly BattlerRef[] {
    return this.view.activeRefs(opponentOf(this.me.side)).filter((r) => this.alive(r));
  }

  /** El otro rival, en combates dobles. */
  otherFoe(ref: BattlerRef): BattlerRef | null {
    return this.foes.find((r) => r.slot !== ref.slot) ?? null;
  }

  /** ¿Sigue en pie? */
  alive(ref: BattlerRef): boolean {
    return (this.view.pokemon(ref)?.currentHp ?? 0) > 0;
  }

  /** Su habilidad de ahora mismo. */
  ability(ref: BattlerRef): string {
    return this.tools.moves.abilityOf(this.view, ref);
  }

  /** El efecto de su objeto, si funciona. */
  item(ref: BattlerRef): string | null {
    return this.tools.moves.items.effectOf(this.view, ref);
  }

  /** Sus tipos de ahora mismo. */
  types(ref: BattlerRef): readonly PokemonType[] {
    return this.tools.moves.typesOf(this.mon(ref), this.view, ref);
  }

  /** ¿Toca el suelo? */
  grounded(ref: BattlerRef): boolean {
    return this.tools.moves.grounded(this.view, ref);
  }

  /** Los PS que le quedan, en tanto por ciento. */
  hpPercent(ref: BattlerRef): number {
    const mon = this.mon(ref);
    return Math.floor((mon.currentHp * 100) / mon.stats.hp);
  }

  /** El nivel de una de sus características (−6 a +6). */
  stage(ref: BattlerRef, stat: BattleStat): number {
    return this.view.battler(ref)?.stages[stat] ?? 0;
  }

  /** La suma de sus subidas de características (CountPositiveStatStages). */
  positiveStages(ref: BattlerRef): number {
    return STATS.reduce((n, s) => n + Math.max(0, this.stage(ref, s)), 0);
  }

  /** Acaba de salir (IsBattlersFirstTurn). */
  firstTurn(ref: BattlerRef): boolean {
    return (this.view.battler(ref)?.turnsOnField ?? 0) === 0;
  }

  /** ¿Está confuso? */
  confused(ref: BattlerRef): boolean {
    return this.view.num(ref, 'confusion') > 0;
  }

  /** ¿Está enamorado? */
  infatuated(ref: BattlerRef): boolean {
    return this.view.vol(ref, 'infatuatedWith') !== undefined;
  }

  /** ¿Tiene Drenadoras? */
  seeded(ref: BattlerRef): boolean {
    return this.view.vol(ref, 'leechSeedBy') !== undefined;
  }

  /** ¿No puede irse del combate? */
  trapped(ref: BattlerRef): boolean {
    return isTrappedIn(this.view.toState(), ref, this.tools.catalog);
  }

  /** Dormido, congelado o con Letargo Perenne: este turno no hará nada. */
  incapacitated(ref: BattlerRef): boolean {
    return ['sleep', 'freeze'].includes(this.mon(ref).status.kind) || this.ability(ref) === 'comatose';
  }

  /** Los que le quedan sin salir (CountUsablePartyMons). */
  bench(ref: BattlerRef): number {
    const owners = this.view.side(ref.side).owners;
    return this.view.parties[ref.side].filter((p, i) => p.currentHp > 0 && !p.isEgg && !this.view.active[ref.side].some((b) => b?.pokemonUid === p.uid) && (!owners || owners[i] === ref.slot)).length;
  }

  /** ¿Es ya un uno contra uno? */
  get oneOnOne(): boolean {
    return this.ally === null && this.foes.length <= 1;
  }

  // ------------------------------------------------------------ movimientos

  /** GetMovesArray: los suyos con PP, o los que se le han visto usar. */
  moves(ref: BattlerRef): readonly Move[] {
    const key = refKey(ref);
    let list = this.known.get(key);
    if (!list) {
      list = this.mon(ref).moves.filter((m) => m.pp > 0).flatMap((m) => this.tools.catalog.moves.get(m.moveId) ?? []);
      this.known.set(key, list);
    }
    return list;
  }

  /** GetIncomingMove: el que cree que va a usar o, si no adivina, el último que ha usado. */
  incoming(ref: BattlerRef): Move | null {
    const guess = this.foresight(ref)?.move;
    if (guess) return guess;
    const id = this.view.battler(ref)?.lastMoveId;
    return id ? this.tools.catalog.moves.get(id) ?? null : null;
  }

  /** ¿Algún movimiento suyo que se conozca cumple la condición? */
  any(ref: BattlerRef, test: (move: Move) => boolean): boolean {
    return this.moves(ref).some(test);
  }

  /** ¿Conoce un movimiento con alguno de esos efectos? (HasMoveWithEffect). */
  hasEffect(ref: BattlerRef, ...kinds: readonly string[]): boolean {
    return this.any(ref, (m) => kinds.includes(m.effect.kind));
  }

  /** Él o su compañero (HasBattlerSideMoveWithEffect). */
  sideHasEffect(ref: BattlerRef, ...kinds: readonly string[]): boolean {
    return this.view.activeRefs(ref.side).some((r) => this.alive(r) && this.hasEffect(r, ...kinds));
  }

  /** ¿La tiene alguien de su lado? (AI_IsAbilityOnSide). */
  sideHasAbility(ref: BattlerRef, ability: string): boolean {
    return this.view.activeRefs(ref.side).some((r) => this.alive(r) && this.ability(r) === ability);
  }

  /** ¿Conoce un ataque de esa categoría? (HasMoveWithCategory). */
  hasCategory(ref: BattlerRef, category: Move['category']): boolean {
    return this.any(ref, (m) => m.category === category && (category === 'status' || m.power > 0));
  }

  /** ¿Conoce algún ataque? */
  hasDamaging(ref: BattlerRef): boolean {
    return this.any(ref, (m) => m.category !== 'status');
  }

  /** ¿Conoce un ataque de ese tipo? (HasDamagingMoveOfType). */
  hasDamagingType(ref: BattlerRef, type: PokemonType): boolean {
    return this.any(ref, (m) => m.category !== 'status' && m.type === type);
  }

  /** Movimientos cuyo único efecto es ese estado (HasNonVolatileMoveEffect). */
  hasStatusMove(ref: BattlerRef, ...kinds: readonly string[]): boolean {
    return this.any(ref, (m) => kinds.includes(String(m.effect.params?.['nonVolatileStatus'] ?? '')));
  }

  /** ¿Conoce algo que se use dormido? (HasUsableWhileAsleepMove). */
  usableAsleep(ref: BattlerRef): boolean {
    return this.hasEffect(ref, 'sleep_talk', 'snore');
  }

  // ------------------------------------------------------------ orden

  /** La prioridad con la que usaría ese movimiento. */
  priority(ref: BattlerRef, move: Move): number {
    return this.tools.moves.abilities.priorityOf(this.view, ref, move);
  }

  /** AI_WhoStrikesFirst: ¿va antes? A igual Velocidad cuenta que sí. `move`: el que piensa usar (su prioridad cuenta). */
  faster(a: BattlerRef, b: BattlerRef, move: Move | null = null): boolean {
    const priority = move ? this.priority(a, move) : 0;
    if (priority !== 0) return priority > 0;
    const last = (r: BattlerRef): boolean => this.item(r) === 'lagging_tail' || this.ability(r) === 'stall';
    if (last(a) !== last(b)) return last(b);
    const sa = this.speed(a);
    const sb = this.speed(b);
    return sa === sb || (this.view.fieldNum('trickRoom') > 0 ? sa < sb : sa > sb);
  }

  /** Su velocidad efectiva. */
  speed(ref: BattlerRef): number {
    return this.tools.speed(this.view, ref);
  }

  // ------------------------------------------------------------ daño

  /** Lo que la IA calcula que haría ese movimiento: daño, efectividad y golpes. Se calcula una vez por decisión. */
  estimate(from: BattlerRef, to: BattlerRef, move: Move): MoveEstimate {
    const key = `${refKey(from)}>${refKey(to)}:${move.id}`;
    let result = this.estimates.get(key);
    if (!result) {
      const status = move.category === 'status' || (move.power === 0 && !['ohko', 'level_damage', 'fixed_hp_damage', 'fixed_percent_damage', 'psywave', 'endeavor', 'final_gambit'].includes(move.effect.kind));
      result = status ? { min: 0, median: 0, max: 0, effectiveness: 1, resisted: false } : this.tools.moves.estimate(this.view, from, to, move, refKey(from) === refKey(this.me) && this.has('risky'));
      this.estimates.set(key, result);
    }
    return result;
  }

  /**
   * AI_GetDamage: al atacar cuenta con la tirada más alta y al recibir con la media; el arriesgado (AI_FLAG_RISKY) supone
   * que él recibe la más baja; el prudente (AI_FLAG_CONSERVATIVE), que pega con la más baja y recibe la más alta.
   */
  damage(from: BattlerRef, to: BattlerRef, move: Move, roll?: Roll): number {
    const mine = from.side === this.me.side;
    return this.estimate(from, to, move)[roll ?? this.roll(mine)];
  }

  /** Con qué tirada de daño cuenta: la mejor si arriesga, la peor si es prudente (GetDamageByRollType). */
  private roll(mine: boolean): Roll {
    const risky = this.has('risky');
    const careful = this.has('conservative');
    if (risky !== careful) return risky === mine ? 'max' : 'min';
    return mine ? 'max' : 'median';
  }

  /** Aguanta ese golpe con 1 PS (Banda Focus, Robustez, Disfraz) por tener los PS al máximo. */
  endures(from: BattlerRef, to: BattlerRef, move: Move): boolean {
    const target = this.mon(to);
    if (target.currentHp < target.stats.hp || move.multiHit || (move.strikeCount ?? 1) > 1 || this.ability(from) === 'parental_bond') return false;
    if (this.item(to) === 'focus_sash') return true;
    const ignores = !this.has('negate_unaware') && (['mold_breaker', 'teravolt', 'turboblaze'].includes(this.ability(from)) || trait(move, 'ignoresTargetAbility'));
    return !ignores && (this.ability(to) === 'sturdy' || this.tools.moves.forms.negatesDamage(this.view, to, move));
  }

  /** Golpes que necesita ese movimiento para debilitarlo (0 = no le hace nada). */
  hits(from: BattlerRef, to: BattlerRef, move: Move, roll?: Roll, endure = true): number {
    const damage = this.damage(from, to, move, roll);
    if (damage <= 0) return 0;
    const n = Math.ceil(this.mon(to).currentHp / damage);
    return n === 1 && endure && this.endures(from, to, move) ? 2 : n;
  }

  /** CanIndexMoveFaintTarget. */
  kills(from: BattlerRef, to: BattlerRef, move: Move): boolean {
    return this.hits(from, to, move) === 1;
  }

  /** CanTargetFaintAi / CanAIFaintTarget: ¿lo debilitaría alguno de los que tiene? `heal`: PS que recuperaría antes. */
  canFaint(from: BattlerRef, to: BattlerRef, heal = 0): boolean {
    const hp = Math.min(this.mon(to).stats.hp, this.mon(to).currentHp + heal);
    return this.any(from, (m) => this.damage(from, to, m) >= hp && !this.endures(from, to, m));
  }

  /** El mayor daño que le puede hacer uno al otro (GetBestDmgFromBattler). */
  bestDamage(from: BattlerRef, to: BattlerRef): number {
    return Math.max(0, ...this.moves(from).map((m) => this.damage(from, to, m)));
  }

  /** IsBestDmgMove: lo debilita, o es el que más daño hace. */
  isBest(from: BattlerRef, to: BattlerRef, move: Move): boolean {
    return this.kills(from, to, move) || (this.damage(from, to, move) > 0 && this.damage(from, to, move) >= this.bestDamage(from, to));
  }

  /** Golpes que aguanta `to` del mejor de `from`. */
  leastHits(from: BattlerRef, to: BattlerRef, roll?: Roll, endure = false, hp?: number): number {
    let least = UNKNOWN_HITS;
    for (const m of this.moves(from)) {
      const n = hp === undefined ? this.hits(from, to, m, roll, endure) : this.damage(from, to, m, roll) > 0 ? Math.ceil(hp / this.damage(from, to, m, roll)) : 0;
      if (n > 0) least = Math.min(least, n);
    }
    return least;
  }

  /** Lo que perderá al final del turno (GetBattlerSecondaryDamage). */
  secondaryDamage(ref: BattlerRef): number {
    const mon = this.mon(ref);
    if (this.ability(ref) === 'magic_guard') return 0;
    const part = (n: number): number => Math.max(1, Math.floor(mon.stats.hp / n));
    let total = 0;
    if (this.seeded(ref)) total += part(8);
    if (this.view.num(ref, 'nightmare') > 0 && mon.status.kind === 'sleep') total += part(4);
    if (this.view.num(ref, 'cursed') > 0) total += part(4);
    if (this.view.num(ref, 'wrapTurns') > 0) total += part(8);
    if (this.ability(ref) !== 'poison_heal') {
      if (mon.status.kind === 'poison') total += part(8);
      if (mon.status.kind === 'toxic') total += part(16) * (mon.status.counter + 1);
    }
    const weather = this.tools.moves.abilities.weatherFor(this.view, ref);
    const safe = this.item(ref) === 'safety_goggles' || this.ability(ref) === 'overcoat';
    if (weather === 'sandstorm' && !safe && !this.types(ref).some((t) => ['rock', 'ground', 'steel'].includes(t)) && !['sand_veil', 'sand_force', 'sand_rush'].includes(this.ability(ref))) total += part(16);
    if (weather === 'hail' && !safe && !this.types(ref).includes('ice') && !['snow_cloak', 'ice_body'].includes(this.ability(ref))) total += part(16);
    return total;
  }

  /** La precisión con la que le daría. */
  accuracy(from: BattlerRef, to: BattlerRef, move: Move): number {
    return this.tools.moves.accuracyOf(this.view, from, to, move);
  }

  /** Alguno falla a menudo (HasMoveWithLowAccuracy). */
  hasInaccurate(from: BattlerRef, to: BattlerRef, below: number, ignoreStatus: boolean): boolean {
    return this.any(from, (m) => !(ignoreStatus && m.category === 'status') && !['user', 'opponents_field', 'field', 'users_field'].includes(m.target) && !(m.category !== 'status' && m.accuracy === 0) && this.accuracy(from, to, m) <= below);
  }

  // ------------------------------------------------------------ decisiones que se repiten

  /** ¿Le puede causar ese problema de estado? */
  canInflict(from: BattlerRef, to: BattlerRef, kind: MajorStatusKind, move: Move): boolean {
    return this.tools.moves.canInflict(this.view, from, to, kind, move);
  }

  /** RecoveryEnablesWinning1v1: curarse esos PS le hace aguantar más. */
  recoveryHelps(from: BattlerRef, foe: BattlerRef, move: Move, heal: number): boolean {
    const doomed = this.canFaint(foe, from);
    const low = !doomed && this.hpPercent(from) < RECOVERY_THRESHOLD;
    if (this.faster(from, foe, move)) return doomed ? !this.canFaint(foe, from, heal) : low && this.chance(50);
    if (doomed) return false;
    const mon = this.mon(from);
    if (this.bestDamage(foe, from) < heal && this.leastHits(foe, from, undefined, true) < this.leastHits(foe, from, undefined, false, mon.currentHp + heal)) return true;
    return low && this.chance(50);
  }

  /** ShouldRecover. */
  shouldRecover(from: BattlerRef, foe: BattlerRef, move: Move, percent: number): boolean {
    const mon = this.mon(from);
    if (mon.currentHp === mon.stats.hp) return false;
    const heal = this.view.num(from, 'healBlock') > 0 ? 0 : Math.min(Math.floor((percent * mon.stats.hp) / 100), mon.stats.hp - mon.currentHp);
    return this.recoveryHelps(from, foe, move, heal);
  }

  /** ShouldCureStatus: ¿le vendría bien quitarse el estado? `item`: con un objeto, que también despierta. */
  shouldCure(ref: BattlerRef, item = false): boolean {
    const kind = this.mon(ref).status.kind;
    const ability = this.ability(ref);
    if (kind === 'none') return false;
    if (kind === 'sleep') return !this.usableAsleep(ref) && (item || ref !== this.me);
    if (kind === 'freeze') return !this.any(ref, (m) => trait(m, 'thawsUser')) && (item || ref !== this.me);
    if (['marvel_scale', 'quick_feet', 'magic_guard'].includes(ability) || (ability === 'guts' && this.hasCategory(ref, 'physical'))) return false;
    if (kind === 'poison' || kind === 'toxic') return !(this.item(ref) === 'toxic_orb' || ability === 'poison_heal' || (ability === 'toxic_boost' && this.hasCategory(ref, 'physical')));
    if (kind === 'burn') return !(this.item(ref) === 'flame_orb' || (ability === 'flare_boost' && this.hasCategory(ref, 'special')));
    return true;
  }

  /** ShouldRaiseAnyStat: ¿merece la pena subirse algo delante de ese rival? */
  shouldRaise(ref: BattlerRef, foe: BattlerRef): boolean {
    if (this.sideHasAbility(foe, 'unaware') || this.sideHasAbility(foe, 'opportunist')) return false;
    if (this.view.num(ref, 'yawn') > 0 || this.secondaryDamage(ref) >= this.mon(ref).currentHp) return false;
    if (this.sideHasEffect(foe, 'haze') && !this.chance(feature(this.tools.catalog, 'ai.boostIntoHaze'))) return false;
    if (this.positiveStages(ref) > 0 && this.sideHasEffect(foe, 'roar', 'hit_switch_target', 'psych_up', 'topsy_turvy')) return false;
    // Ya lo debilitaría si no fuera porque aguanta con 1 PS.
    return !this.any(ref, (m) => this.damage(ref, foe, m) >= this.mon(foe).currentHp && this.endures(ref, foe, m));
  }

  /** IncreaseStatUpScore: lo que vale subirse esa característica. */
  statUpScore(ref: BattlerRef, foe: BattlerRef, stat: BattleStat, amount: number): number {
    if (this.ability(ref) === 'contrary' || !this.shouldRaise(ref, foe)) return 0;
    const hits = this.leastHits(foe, ref, this.has('risky') ? 'min' : 'max');
    const faster = this.faster(ref, foe);
    const safe = hits === UNKNOWN_HITS || hits >= (faster ? 2 : 3);
    if (this.hpPercent(ref) < 70 && hits === UNKNOWN_HITS) return 0;
    // Un golpe de prioridad o que baje la Velocidad le quitaría la ventaja.
    if (faster && hits <= 2 && this.any(foe, (m) => m.priority > 0 || m.secondaryEffects.some((e) => e.kind === 'stat_minus' && e.params?.['self'] !== true && Number(e.params?.['speed'] ?? 0) > 0))) return 0;
    if (this.stage(ref, stat) >= 4) return 0;
    const n = this.ability(ref) === 'simple' ? amount * 2 : amount;
    let score = 0;
    switch (stat) {
      case 'attack':
        if (this.hasCategory(ref, 'physical') && safe) score += n === 1 ? 2 : n === 6 ? 4 : 3;
        break;
      case 'spAttack':
        if (this.hasCategory(ref, 'special') && safe) score += n === 1 ? 2 : 3;
        break;
      case 'defense':
      case 'spDefense': {
        const against = stat === 'defense' ? 'physical' : 'special';
        const other = stat === 'defense' ? 'special' : 'physical';
        const relevant = this.hasCategory(foe, against) || !this.hasCategory(foe, other);
        const press = safe && this.hasEffect(ref, 'body_press') && (this.view.fieldNum('wonderRoom') > 0) === (stat === 'spDefense');
        if (relevant || press) score += (n === 1 ? 1 : 2) + (press ? 1 : 0) + (relevant && this.has('stall') ? 1 : 0);
        break;
      }
      case 'speed':
        if (hits === UNKNOWN_HITS || (hits >= 3 && !faster)) score += n === 1 ? 2 : 3;
        break;
      case 'accuracy':
        if (this.stage(ref, 'accuracy') <= -3) score += 2;
        break;
      case 'evasion':
        score += hits > 3 ? 3 : 2;
        break;
    }
    return score > 0 && this.hasEffect(ref, 'stored_power') ? score + 1 : score;
  }

  /** IncreaseStatDownScore: lo que vale bajársela al rival. */
  statDownScore(foe: BattlerRef, stat: BattleStat): number {
    if (stat !== 'speed' && this.stage(foe, stat) <= -3) return 0;
    if (this.secondaryDamage(foe) >= this.mon(foe).currentHp) return 0;
    if (['competitive', 'defiant', 'contrary'].includes(this.ability(foe))) return 0;
    if (this.bestDamage(this.me, foe) >= this.mon(foe).currentHp) return 0;
    const mine = [this.me, ...(this.ally ? [this.ally] : [])];
    let score = 0;
    switch (stat) {
      case 'attack':
        if (this.hasCategory(foe, 'physical')) score += 2;
        break;
      case 'spAttack':
        if (this.hasCategory(foe, 'special')) score += 2;
        break;
      case 'defense':
        if (mine.some((r) => this.hasCategory(r, 'physical'))) score += 2;
        break;
      case 'spDefense':
        if (mine.some((r) => this.hasCategory(r, 'special'))) score += 2;
        break;
      case 'speed':
        if (mine.some((r) => !this.faster(r, foe))) score += 2;
        break;
      case 'accuracy':
        score += 1 + (this.trapped(foe) ? 2 : 0) + (this.seeded(foe) ? 1 : 0) + (this.view.num(foe, 'cursed') > 0 ? 1 : 0);
        break;
      case 'evasion':
        score += (['poison', 'toxic'].includes(this.mon(foe).status.kind) ? 1 : 0) + (this.seeded(foe) ? 1 : 0) + (this.view.num(foe, 'ingrain') > 0 ? 1 : 0) + (this.view.num(foe, 'cursed') > 0 ? 1 : 0);
        break;
    }
    return Math.min(4, score);
  }
}
