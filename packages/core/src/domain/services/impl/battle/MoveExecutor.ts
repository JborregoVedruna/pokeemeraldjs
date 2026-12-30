import { dropIllusion, illusionTarget } from './Illusions';
import { noteHit } from './SlideCues';
import { noCrits, spared, surelyHits } from './Coach';
import { CHAMPIONS, gen } from '../../../config/BattleRules';
import { abilityMoveType, ownMoveType, weatherBallType } from './MoveTypes';
import { affectionHearts } from '../../../pokemon/Friendship';
import type { ActiveBattler, BattlerRef, SideConditions, SideId } from '../../../battle/BattleTypes';
import type { Weather } from '../../../battle/Weather';
import { applyAccuracyStage, applyStatStage } from '../../../mechanics/StatStages';
import { categoryOfType, type Move, type MoveEffect } from '../../../pokemon/Move';
import type { PokemonData } from '../../../pokemon/PokemonInstance';
import { POKEMON_TYPES, type PokemonType } from '../../../pokemon/PokemonType';
import { clampStage, NEUTRAL_STAGES, type BattleStat } from '../../../pokemon/Stats';
import type { EvolutionCondition } from '../../../pokemon/Species';
import type { MajorStatusKind, VolatileStatus } from '../../../pokemon/StatusCondition';
import type { DamageCalculator, DamageContext } from '../../DamageCalculator';
import type { RandomSource } from '../../RandomSource';
import type { BattleCatalog } from './BattleCatalog';
import { STRUGGLE, STRUGGLE_SLOT } from './BattleCatalog';
import { environmentValue } from './BattleCatalog';
import { BattleDraft, opponentOf, refKey } from './BattleDraft';
import { buildStatus, canReceiveStatus, statusFromEffect } from './StatusRules';
import { applyWeatherForms } from './FormRules';
import { PRIMAL_WEATHER_BLOCK } from './Abilities';
import { BattleForms } from './BattleForms';
import { FieldEffects } from './FieldEffects';
import { Gimmicks, activeGimmick, withoutDynamax, zMovePower } from './Gimmicks';
import { HeldItems } from './HeldItems';
import { Abilities } from './Abilities';
import { COMMANDER_STATE, isCommanderActive, orderUpStat } from './Commander';
import { basePowerOf, isTwoTurnMove, rollMagnitude, rollPresent, SEMI_INVULNERABLE_HIT, TERRAIN_TYPE, weightOf, type PowerContext } from './MoveEffects';

/** Claves de stats tal y como aparecen en moves.json -> BattleStat. */
const STAT_KEYS: Readonly<Record<string, BattleStat>> = {
  attack: 'attack', defense: 'defense', speed: 'speed',
  spAttack: 'spAttack', spAtk: 'spAttack', spDefense: 'spDefense', spDef: 'spDefense',
  accuracy: 'accuracy', evasion: 'evasion',
};

/** Lo que no afecta a un Pokémon con Dinamax (por peso, fulminantes, echarlo, copiar o cambiar habilidades, Mandato, Tormento). */
const BLOCKED_BY_DYNAMAX = new Set(['low_kick', 'heat_crash', 'ohko', 'roar', 'skill_swap', 'entrainment', 'instruct', 'torment']);

/** Los efectos de campo y de lado son seguros (los que tienen probabilidad siguen el camino normal). */
const FIELD_CHANCE = (effect: MoveEffect): boolean => effect.chance === null || effect.chance >= 100;

/** DoesSpeciesUseHoldItemToChangeForm: los cambios de forma por el objeto que se lleva. */
const ITEM_FORM_METHODS = new Set(['battle_mega_evolution_item', 'battle_primal_reversion', 'battle_ultra_burst', 'item_hold', 'begin_battle']);

const SELF_TARGETS = new Set(['user', 'users_field', 'user_and_ally', 'field', 'user_or_ally']);

const WEATHER_FROM_PARAM: Readonly<Record<string, Weather>> = { rain: 'rain', sun: 'sun', sandstorm: 'sandstorm', hail: 'hail', snow: 'snow' };

/** Objeto que alarga cada clima (Roca Lluvia, Roca Calor, Roca Suave, Roca Helada). */
const WEATHER_ROCK: Readonly<Record<string, string>> = { rain: 'damp_rock', sun: 'heat_rock', sandstorm: 'smooth_rock', hail: 'icy_rock', snow: 'icy_rock' };

/** Movimientos que una Sombra/Imitación/Metrónomo no pueden sacar se marcan en los datos (metronomeBanned…). */
/** Texto de cada movimiento que atrapa (gWrappedStringIds). */
const WRAP_TEXT: Readonly<Record<string, string>> = {
  bind: 'STRINGID_PKMNSQUEEZEDBYBIND', wrap: 'STRINGID_PKMNWRAPPEDBY', fire_spin: 'STRINGID_PKMNTRAPPEDINVORTEX',
  clamp: 'STRINGID_PKMNCLAMPED', whirlpool: 'STRINGID_PKMNTRAPPEDINVORTEX', sand_tomb: 'STRINGID_PKMNTRAPPEDBYSANDTOMB',
  magma_storm: 'STRINGID_TRAPPEDBYSWIRLINGMAGMA', infestation: 'STRINGID_INFESTATION', snap_trap: 'STRINGID_PKMNINSNAPTRAP',
  thunder_cage: 'STRINGID_THUNDERCAGETRAPPED',
};

/** Protecciones que solo paran los movimientos que hacen daño (Escudo Real, Obstrucción, Telatrampa). */
const DAMAGE_ONLY_PROTECT = new Set(['kings_shield', 'obstruct', 'silk_trap', 'burning_bulwark']);
/** Los que protegen a todo el lado y no a uno (PROTECT_TYPE_SIDE). */
const SIDE_PROTECT = ['wide_guard', 'quick_guard', 'crafty_shield', 'mat_block'] as const;

/** Estados del combatiente que pasa Relevo (Baton Pass) al que entra. */
const BATON_PASS_VOL = ['confusion', 'substitute', 'leechSeedBy', 'trappedBy', 'cursed', 'perish', 'ingrain', 'aquaRing', 'magnetRise', 'telekinesis', 'embargo', 'lockOn', 'healBlock', 'ability', 'noRetreat', 'octolock'];

/** IsTelekinesisBannedSpecies. */
const NO_TELEKINESIS: ReadonlySet<string> = new Set(['diglett', 'dugtrio', 'diglett_alola', 'dugtrio_alola', 'sandygast', 'palossand', 'gengar_mega']);

/** gBattleTerrainInfo: qué sale de Adaptación y qué hace Poder Secreto con cada campo. */
const TERRAIN_NATURE_POWER: Readonly<Record<string, string>> = { grassy: 'energy_ball', misty: 'moonblast', electric: 'thunderbolt', psychic: 'psychic' };
const TERRAIN_SECRET_POWER: Readonly<Record<string, string>> = { grassy: 'sleep', misty: 'sp_attack_down', electric: 'paralysis', psychic: 'speed_down' };

const STAT_NAME: Readonly<Record<string, string>> = { attack: 'Attack', defense: 'Defense', speed: 'Speed', spAttack: 'Sp. Atk', spDefense: 'Sp. Def', accuracy: 'accuracy', evasion: 'evasiveness' };

/** ¿Tiene el movimiento esa propiedad? */
const has = (move: Move, trait: string): boolean => move.traits?.includes(trait) ?? false;

/** Los golpes que da siempre esa especie con ese movimiento (Shuriken de Agua de Greninja Ash: 3); null = los de siempre. */
const ownHits = (move: Move, user: PokemonData): number | null => {
  const params = move.effect.kind === 'species_power_override' ? move.effect.params : undefined;
  // Solo si es la especie que dicen los datos.
  return params && params['speciesPowerOverride.species'] === String(user.speciesId) ? Number(params['speciesPowerOverride.numOfHits'] ?? 0) || null : null;
};
/** Golpes de los movimientos de 2 a 5 (generación 5+): 2 y 3 un 35 %, 4 y 5 un 15 %. */
const multiHitCount = (random: RandomSource, generation: number): number => {
  // Antes de la 5.ª: 3/8, 3/8, 1/8 y 1/8.
  if (generation < 5) return [2, 2, 2, 3, 3, 3, 4, 5][random.nextInt(8)]!;
  const r = random.nextInt(100);
  return r < 35 ? 2 : r < 70 ? 3 : r < 85 ? 4 : 5;
};

/**
 * Ejecuta un movimiento sobre el borrador del combate: el orden de comprobaciones de AtkCanceller (dormido, congelado,
 * recarga, retroceso, anulado, mofa, confusión, parálisis, enamoramiento), los movimientos de dos turnos y de varios
 * golpes, Protección, Sustituto, la semiinvulnerabilidad (Vuelo, Excavar, Buceo), el daño con sus variantes y los
 * efectos de cada movimiento (MoveEffects).
 */
/** Lo que cree la IA que hará un golpe. */
export interface MoveEstimate {
  readonly min: number;
  readonly median: number;
  readonly max: number;
  readonly effectiveness: number;
  /** La baya del objetivo lo reduciría a la mitad. */
  readonly resisted: boolean;
}

const ALWAYS_HITS = 101;

/** Señales de que un movimiento probado ha hecho algo o no ha servido de nada (wouldWork). */
const PROBE_EFFECTS: ReadonlySet<string> = new Set(['battle.stat_changed', 'battle.status_applied', 'battle.healed', 'battle.substitute', 'battle.damage_dealt']);
const PROBE_FAILURES: ReadonlySet<string> = new Set([
  'STRINGID_BUTITFAILED', 'but_it_failed', 'already_has_status', 'hp_full', 'doesnt_affect', 'no_target', 'stat_wont_go_higher', 'stat_wont_go_lower',
  'STRINGID_ITDOESNTAFFECT', 'STRINGID_PKMNUSEDSAFEGUARD', 'STRINGID_PKMNPROTECTEDBYMIST', 'STRINGID_PKMNSXMADEITINEFFECTIVE', 'STRINGID_PKMNSXBLOCKSY',
  'STRINGID_PKMNPREVENTSUSAGE', 'STRINGID_PSYCHICTERRAINPREVENTS', 'STRINGID_PKMNAVOIDEDATTACK', 'STRINGID_PKMNMOVEBOUNCEDABILITY',
]);

/**
 * Ejecuta un movimiento de principio a fin: si puede usarlo, si acierta, el daño, los efectos y sus mensajes
 * (battle_script_commands.c).
 */
export class MoveExecutor {
  /** Objetos equipados (bayas, Restos, Vidasfera…). */
  readonly items: HeldItems;
  /** Habilidades (Intimidación, Absorbe Agua, Nado Rápido…). */
  readonly abilities: Abilities;
  /** Los cambios de forma en combate (FORM_CHANGE_BATTLE_*). */
  readonly forms: BattleForms;
  /** Megaevolución, Ultraexplosión… y la regresión primigenia. */
  readonly gimmicks: Gimmicks;
  /** Clima, campo y efectos de lado de los movimientos Z y Dinamax. */
  readonly fieldEffects: FieldEffects;
  /** Quién está usando un movimiento ahora (Rompemoldes, quién causa los cambios de estadística o de estado). */
  private currentUser: BattlerRef | null = null;
  private moldBreaking = false;
  /** El movimiento que usa por su cuenta el que no obedece. */
  private ownIdea: number | null = null;
  /** Copiando subidas con Oportunista. */
  private copying = false;

  constructor(
    private readonly catalog: BattleCatalog,
    private readonly damage: DamageCalculator,
    private readonly random: RandomSource,
  ) {
    this.items = new HeldItems(catalog, random);
    this.abilities = new Abilities(this, catalog, random);
    this.forms = new BattleForms(this, catalog);
    this.gimmicks = new Gimmicks(this, catalog);
    this.fieldEffects = new FieldEffects(this, catalog, random);
    // Lo que los objetos necesitan saber de las habilidades (Nerviosismo, Gula, Maduración, Carrillo, Liviano…).
    this.items.hooks = {
      ability: (draft, ref) => this.abilityOf(draft, ref),
      heal: (draft, ref, n) => this.heal(draft, ref, n, false, true),
      popup: (draft, ref) => this.abilities.popup(draft, ref),
      unnerved: (draft, ref) => this.foesOf(draft, ref).some((f) => ['unnerve', 'as_one_ice_rider', 'as_one_shadow_rider'].includes(this.abilityOf(draft, f))),
      ally: (draft, ref) => this.allyOf(draft, ref),
    };
  }

  /**
   * CanBattlerGetOrLoseItem: no se puede quitar ni dar el objeto que cambia de forma a uno de los dos (megapiedras, orbes,
   * tablas…), los cristales Z, la Energía Potenciadora con un Pokémon paradoja ni las máscaras de Ogerpon.
   */
  canMoveItem(a: BattlerRef, b: BattlerRef, itemId: string | null | undefined, draft: BattleDraft): boolean {
    // Desarme de antes de la 5.ª: a quien le han tirado el suyo no se le puede dar otro.
    if ([a, b].some((r) => draft.field[`knockedOff:${r.side}:${draft.pokemon(r)?.uid}`] !== undefined)) return false;
    if (!itemId) return true;
    const constant = `ITEM_${String(itemId).toUpperCase()}`;
    const effect = this.catalog.items.get(itemId)?.holdEffect;
    if (effect === 'z_crystal') return false;
    const species = [a, b].map((r) => this.catalog.species.get(draft.pokemon(r)?.speciesId ?? ''));
    if (species.some((s) => (s?.formChanges ?? []).some((c) => ITEM_FORM_METHODS.has(c.method) && c.args?.[0] === constant))) return false;
    if (effect === 'booster_energy' && species.some((s) => [s?.abilities[0], s?.hiddenAbility].some((x) => x === 'protosynthesis' || x === 'quark_drive'))) return false;
    return !(effect === 'ogerpon_mask' && String(species[0]?.id ?? '').startsWith('ogerpon'));
  }

  /** Parámetros de los textos STRINGID_*: el Pokémon del que se habla ({B_SCR_NAME_WITH_PREFIX}) y su bando. */
  scr(draft: BattleDraft, ref: BattlerRef): Record<string, string> {
    return { scr: this.nameOf(draft, ref), scrSide: ref.side };
  }

  /** Atacante y defensor de un texto ({B_ATK_…} y {B_DEF_…}/{B_EFF_…}). */
  private pair(draft: BattleDraft, atk: BattlerRef, def: BattlerRef): Record<string, string> {
    return {
      atk: this.nameOf(draft, atk), atkSide: atk.side,
      def: this.nameOf(draft, def), defSide: def.side,
      eff: this.nameOf(draft, def), effSide: def.side,
      scr: this.nameOf(draft, atk), scrSide: atk.side,
    };
  }

  /** Sube una estadística por un objeto que lleva el Pokémon de ese hueco. */
  raiseByItem(draft: BattleDraft, ref: BattlerRef): (stat: BattleStat, amount: number) => boolean {
    const item = this.items.info(draft.pokemon(ref))?.item.name ?? '';
    return (stat, amount) => HeldItems.raiseStat(draft, ref, stat, amount, item);
  }

  /** Las bayas que miran los PS o el estado del Pokémon de ese hueco (si toca, se las come). */
  checkBerries(draft: BattleDraft, ref: BattlerRef): boolean {
    return this.items.checkBerries(draft, ref, (n) => this.heal(draft, ref, n, false, true), () => this.scr(draft, ref), this.raiseByItem(draft, ref));
  }

  /**
   * Habilidad efectiva (Intercambio, Imitación, Abatidoras… la cambian mientras está en el campo; Gas Reactivo la
   * anula y Rompemoldes ignora las defensivas del objetivo mientras ataca).
   */
  abilityOf(draft: BattleDraft, ref: BattlerRef): string {
    const v = draft.vol(ref, 'ability');
    const raw = typeof v === 'string' ? v : String(draft.pokemon(ref)?.abilityId ?? '');
    if (raw === 'none' || !raw) return '';
    if (this.abilities.suppressed(draft, ref, raw)) return '';
    const user = this.currentUser;
    if (this.moldBreaking && user && refKey(user) !== refKey(ref) && this.abilities.breakable(raw)) return '';
    return raw;
  }

  /** Daño indirecto (clima, estados, trampas, retroceso…): Muro Mágico lo evita. */
  indirect(draft: BattleDraft, ref: BattlerRef, amount: number, raw = false): number {
    if (this.abilityOf(draft, ref) === 'magic_guard') return 0;
    return this.dealDamage(draft, ref, raw ? amount : this.fraction(draft, ref, amount), 1, false);
  }

  /** Una fracción de sus PS sin contar el aumento de Dinamax (GetNonDynamaxMaxHP), al menos 1. */
  fraction(draft: BattleDraft, ref: BattlerRef, amount: number): number {
    const mon = draft.pokemon(ref);
    const n = mon && activeGimmick(draft, ref) === 'dynamax' ? withoutDynamax(mon, amount) : amount;
    return Math.max(1, Math.floor(n));
  }

  /** GetMaxHpWithRounding: la parte de los PS que cura un movimiento, redondeada hacia arriba (Gen 5+) y sin Dinamax. */
  healShare(draft: BattleDraft, ref: BattlerRef, share: number): number {
    const mon = draft.pokemon(ref);
    if (!mon) return 0;
    const max = activeGimmick(draft, ref) === 'dynamax' ? withoutDynamax(mon, mon.stats.hp) : mon.stats.hp;
    // Con un margen para que 2/3 y 3/4 no pierdan un PS por los decimales.
    return Math.max(1, Math.floor((max + (gen(this.catalog, 'hpRestorationRounding') >= 5 ? 1 : 0)) * share + 1e-9));
  }

  /** Se come la baya ya (Cosecha, Rumia). */
  checkBerriesForced(draft: BattleDraft, ref: BattlerRef): void {
    this.eatBerry(draft, ref);
  }

  /** Impostor: se transforma al entrar. */
  transformInto(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef): void {
    this.transform(draft, userRef, targetRef);
  }

  /** El Pokémon con sus estadísticas de combate (Truco Fuerza, Isoguardia, Isofuerza, Cambiavelocidad). */
  statsOf(draft: BattleDraft, ref: BattlerRef): PokemonData | null {
    const mon = draft.pokemon(ref);
    if (!mon) return null;
    const over: Record<string, number> = {};
    for (const stat of ['attack', 'defense', 'speed', 'spAttack', 'spDefense']) {
      const v = draft.vol(ref, `stat:${stat}`);
      if (typeof v === 'number') over[stat] = v;
    }
    // Las medallas, hasta la 3.ª generación: un 10 % más a la suya.
    const badges = ref.side === 'player' && draft.fieldNum('facility') === 0 ? String(draft.field['badgeBoost'] ?? '') : '';
    for (const stat of badges.split(',').filter(Boolean) as BattleStat[]) over[stat] = Math.floor(((over[stat] ?? mon.stats[stat as 'attack']) * 110) / 100);
    return Object.keys(over).length > 0 ? { ...mon, stats: { ...mon.stats, ...over } } : mon;
  }

  /** B_OVERWORLD_WEATHER_OVERRIDE (9.ª en adelante): el clima que trae el mapa no se puede cambiar. */
  weatherFixed(draft: BattleDraft): boolean {
    return draft.fieldNum('overworldWeather') > 0;
  }

  /** Campo activo (electric, grassy, misty, psychic) o null. */
  terrain(draft: BattleDraft): string | null {
    return draft.fieldNum('terrainTurns') > 0 ? String(draft.field['terrain'] ?? '') || null : null;
  }

  /** Lo que MoveEffects necesita del ejecutor. */
  private powerContext(draft: BattleDraft): PowerContext {
    return {
      catalog: this.catalog,
      grounded: (ref) => this.grounded(draft, ref),
      terrain: this.terrain(draft),
      itemOf: (mon) => (mon?.heldItemId ? this.catalog.items.get(mon.heldItemId) ?? null : null),
      abilityOf: (ref) => this.abilityOf(draft, ref),
    };
  }

  /** Tipos del Pokémon (o los que le ha dado Conversión/Camuflaje mientras está en el campo). */
  typesOf(pokemon: PokemonData, draft?: BattleDraft, ref?: BattlerRef): readonly PokemonType[] {
    // GetBattlerTypes: teracristalizado, solo su teratipo (el Astral conserva los suyos).
    const tera = draft && ref ? this.gimmicks.activeTera(draft, ref) : null;
    if (tera && tera !== 'stellar') return [tera];
    const types = this.baseTypesOf(pokemon, draft, ref);
    // Respiro: ese turno no es de tipo Volador; el que solo era Volador se queda en Normal (hasta la 4.ª, sin tipo).
    if (!draft || !ref || draft.num(ref, 'roosting') === 0 || !types.includes('flying')) return types;
    const rest = types.filter((t) => t !== 'flying');
    return rest.length > 0 ? rest : [gen(this.catalog, 'roostPureFlying') >= 5 ? 'normal' : 'mystery'];
  }

  /** Los tipos sin contar la Teracristalización (IS_BATTLER_OF_BASE_TYPE). */
  baseTypesOf(pokemon: PokemonData, draft?: BattleDraft, ref?: BattlerRef): readonly PokemonType[] {
    const changed = draft && ref ? draft.vol(ref, 'types') : undefined;
    if (typeof changed === 'string' && changed) return changed.split(',') as PokemonType[];
    return this.catalog.species.get(pokemon.speciesId)?.types ?? ['normal'];
  }

  /** ¿Toca el suelo? (Volador o Levitón no; Gravedad e Inmersión aparte). */
  grounded(draft: BattleDraft, ref: BattlerRef, forGroundMove = false): boolean {
    const mon = draft.pokemon(ref);
    if (!mon) return false;
    // Gravedad, Antiaéreo y Arraigo lo dejan en el suelo.
    if (this.items.info(mon)?.effect === 'iron_ball' || draft.fieldNum('gravity') > 0 || draft.num(ref, 'smackedDown') > 0 || (draft.num(ref, 'ingrain') > 0 && gen(this.catalog, 'rootedGrounding') >= 4)) return true;
    // Telequinesis lo tiene en el aire.
    if (draft.num(ref, 'telekinesis') > 0) return false;
    // IsBattlerGroundedInverseCheck: en un combate inverso, los de tipo Volador reciben los de Tierra.
    const flies = this.typesOf(mon, draft, ref).includes('flying') && !(forGroundMove && draft.fieldNum('inverse') > 0);
    if (flies || this.abilityOf(draft, ref) === 'levitate' || this.items.info(mon)?.effect === 'air_balloon') return false;
    return draft.num(ref, 'magnetRise') === 0;
  }

  /**
   * Palacio Batalla, no puede usar el movimiento (BattleScript_MoveUsedLoafingAround + BattlePalace_TryEscapeStatus):
   * dormido, baja el sueño (y si despierta, lo dice); congelado, puede descongelarse; y "parece incapaz de usar su poder".
   */
  palaceLoaf(draft: BattleDraft, ref: BattlerRef): void {
    const mon = draft.pokemon(ref);
    if (!mon || mon.currentHp === 0) return;
    const name = this.who(draft, ref);
    if (mon.status.kind === 'sleep') {
      const turnsLeft = mon.status.turnsLeft - (this.abilityOf(draft, ref) === 'early_bird' ? 2 : 1);
      if (turnsLeft > 0) {
        draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'sleep', turnsLeft } });
        draft.message('fast_asleep', name);
        draft.anim(ref, 'sleep');
        return;
      }
      draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
      draft.message('woke_up', name);
    } else if (mon.status.kind === 'freeze') {
      if (this.thaws(draft, mon.uid)) {
        draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
        draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: ref, status: 'freeze' });
        draft.message('thawed', name);
      } else {
        draft.message('frozen_solid', name);
        draft.anim(ref, 'freeze');
        return;
      }
    }
    draft.message('STRINGID_PKMNINCAPABLEOFPOWER', { atk: this.nameOf(draft, ref), atkSide: ref.side });
  }

  // ---------------------------------------------------------- antes de actuar

  /** Un 20 % de las veces se descongela; en Champions, un 25 % y como mucho al tercer turno (B_FREEZE_TURNS). */
  private thaws(draft: BattleDraft, uid: PokemonData['uid']): boolean {
    if (gen(this.catalog, 'freezeTurns') < CHAMPIONS) return this.random.nextInt(5) === 0;
    const key = `freezeTurns:${uid}`;
    const free = draft.fieldNum(key) >= 2 || this.random.nextInt(4) === 0;
    draft.setField(key, free ? undefined : draft.fieldNum(key) + 1);
    return free;
  }

  /** AtkCanceller: devuelve false si el usuario no llega a actuar. */
  canAct(draft: BattleDraft, ref: BattlerRef, move: Move | null): boolean {
    const mon = draft.pokemon(ref);
    if (!mon || mon.currentHp === 0) return false;
    const battleId = draft.id;
    const name = this.who(draft, ref);
    const status = mon.status;
    // CancelerGhost: contra un fantasma sin identificar nadie ataca.
    if (draft.fieldNum('ghost') === 1) {
      if (ref.side === 'player') draft.message('STRINGID_MONTOOSCAREDTOMOVE', { atk: this.nameOf(draft, ref), atkSide: ref.side });
      else draft.message('STRINGID_GHOSTGETOUTGETOUT', {});
      draft.anim(ref, ref.side === 'player' ? 'mon_scared' : 'ghost_get_out');
      return false;
    }
    // Caída Libre: al que llevan en el aire no puede moverse.
    if (draft.vol(ref, 'semi') === 'STATE_SKY_DROP_TARGET') return false;
    // Hiper Rayo y similares: el turno siguiente se recarga.
    if (draft.hasVolatile(ref, 'recharging')) {
      draft.removeVolatile(ref, 'recharging');
      // Recargar ya cuenta como su turno de vaguear (B_TRUANT Gen 5+).
      if (gen(this.catalog, 'truant') >= 5) draft.setVol(ref, 'truant', undefined);
      draft.message('must_recharge', name);
      return false;
    }
    // Hasta la 4.ª, el Alboroto de cualquiera lo despierta antes de actuar (UproarWakeUpCheck).
    if (status.kind === 'sleep' && gen(this.catalog, 'uproar') < 5 && this.wokenByUproar(draft, ref)) this.wakeInUproar(draft, ref);
    // Dormido: Ronquido y Sonámbulo sí se pueden usar (Madrugar despierta el doble de rápido).
    else if (status.kind === 'sleep') {
      const turnsLeft = status.turnsLeft - (this.abilityOf(draft, ref) === 'early_bird' ? 2 : 1);
      if (turnsLeft > 0) {
        draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'sleep', turnsLeft } });
        draft.message('fast_asleep', name);
        draft.anim(ref, 'sleep');
        if (!move || (move.effect.kind !== 'snore' && move.effect.kind !== 'sleep_talk')) return false;
      } else {
        draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
        draft.emit({ type: 'battle.status_cured', battleId, target: ref, status: 'sleep' });
        draft.message('woke_up', name);
        draft.setVol(ref, 'nightmare', undefined);
      }
    }
    if (status.kind === 'freeze') {
      // Los que descongelan (Llama Embrujada, Escaldar…) se descongelan solos.
      if (move && has(move, 'thawsUser')) {
        draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
        draft.emit({ type: 'battle.status_cured', battleId, target: ref, status: 'freeze' });
        draft.message('thawed', name);
      } else if (!this.thaws(draft, mon.uid)) {
        draft.message('frozen_solid', name);
        draft.anim(ref, 'freeze');
        return false;
      } else {
        draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
        draft.emit({ type: 'battle.status_cured', battleId, target: ref, status: 'freeze' });
        draft.message('thawed', name);
      }
    }
    if (move && !this.obeys(draft, ref, move)) return false;
    // Ausente: un turno sí y otro no. Solo avanza cuando llega a intentar moverse: dormido o congelado, no (B_TRUANT Gen 5+).
    if (this.abilityOf(draft, ref) === 'truant') {
      // Hasta la 4.ª avanza al final de cada turno (endOfTurn).
      const advances = gen(this.catalog, 'truant') >= 5;
      if (draft.num(ref, 'truant') > 0) {
        if (advances) draft.setVol(ref, 'truant', undefined);
        this.endLocks(draft, ref);
        this.abilities.popup(draft, ref);
        draft.message('STRINGID_PKMNLOAFING', { atk: this.nameOf(draft, ref), atkSide: ref.side });
        return false;
      }
      if (advances) draft.setVol(ref, 'truant', 1);
    }
    // CancelerFocusGen5: Puño Certero pierde la concentración antes de gastar PP.
    if (gen(this.catalog, 'focusPunchFailure') >= 5 && this.lostFocus(draft, ref, move)) {
      draft.message('STRINGID_PKMNLOSTFOCUS', { atk: this.nameOf(draft, ref), atkSide: ref.side });
      this.endLocks(draft, ref);
      return false;
    }
    if (draft.hasVolatile(ref, 'flinch')) {
      draft.message('flinched', name);
      // Impasible: +1 Velocidad al retroceder.
      if (this.abilityOf(draft, ref) === 'steadfast') {
        this.abilities.popup(draft, ref);
        this.changeStatBy(draft, ref, 'speed', 1, null);
      }
      return false;
    }
    if (move) {
      if (draft.vol(ref, 'disableMove') === move.id) {
        draft.message('STRINGID_PKMNMOVEISDISABLED', { ...this.scr(draft, ref), atk: this.nameOf(draft, ref), atkSide: ref.side, move: move.name });
        return false;
      }
      if (draft.num(ref, 'taunt') > 0 && move.category === 'status' && (move.effect.kind !== 'me_first' || gen(this.catalog, 'tauntMeFirst') < 5)) {
        draft.message('STRINGID_PKMNCANTUSEMOVETAUNT', { ...this.scr(draft, ref), move: move.name });
        return false;
      }
      const atkMove = { atk: this.nameOf(draft, ref), atkSide: ref.side, move: move.name };
      // Gravedad, Anticura, Sellar y Golpe Garganta.
      if (draft.fieldNum('gravity') > 0 && has(move, 'gravityBanned')) return void draft.message('STRINGID_GRAVITYPREVENTSUSAGE', atkMove), false;
      if (draft.num(ref, 'healBlock') > 0 && has(move, 'healingMove')) return void draft.message('STRINGID_HEALBLOCKPREVENTSUSAGE', atkMove), false;
      if (this.foesOf(draft, ref).some((f) => draft.num(f, 'imprison') > 0 && draft.pokemon(f)!.moves.some((m) => m.moveId === move.id))) return void draft.message('STRINGID_PKMNCANTUSEMOVESEALED', atkMove), false;
      if (draft.num(ref, 'throatChop') > 0 && move.flags.sound) return void draft.message('STRINGID_PKMNCANTUSEMOVETHROATCHOP', atkMove), false;
    }
    // Confusión: 2-5 turnos; un tercio de las veces se golpea a sí mismo (B_CONFUSION_SELF_DMG_CHANCE Gen 7+).
    if (draft.num(ref, 'confusion') > 0) {
      const left = draft.num(ref, 'confusion') - 1;
      if (left <= 0) {
        draft.setVol(ref, 'confusion', undefined);
        draft.removeVolatile(ref, 'confusion');
        draft.message('STRINGID_PKMNHEALEDCONFUSION', this.scr(draft, ref));
      } else {
        draft.setVol(ref, 'confusion', left);
        draft.message('STRINGID_PKMNISCONFUSED', this.scr(draft, ref));
        draft.anim(ref, 'confusion');
        if (this.random.nextInt(gen(this.catalog, 'confusionSelfDmgChance') >= 7 ? 3 : 2) === 0) {
          draft.message('STRINGID_ITHURTCONFUSION', {});
          // Disfraz y Cara de Hielo también aguantan el golpe de la confusión (y caen).
          if (!this.forms.onConfusionHit(draft, ref)) this.dealDamage(draft, ref, this.confusionDamage(draft, ref), 1, false);
          this.endLocks(draft, ref);
          return false;
        }
      }
    }
    if (status.kind === 'paralysis' && !(gen(this.catalog, 'magicGuard') === 4 && this.abilityOf(draft, ref) === 'magic_guard') && this.random.nextInt(gen(this.catalog, 'paralysisChance') >= CHAMPIONS ? 8 : 4) === 0) {
      draft.message('fully_paralyzed', name);
      draft.anim(ref, 'paralysis');
      this.endLocks(draft, ref);
      return false;
    }
    // Enamorado: la mitad de las veces no ataca.
    const lover = draft.vol(ref, 'infatuatedWith');
    if (typeof lover === 'string') {
      const target = draft.refOf(lover);
      if (!target) draft.setVol(ref, 'infatuatedWith', undefined);
      else {
        draft.message('STRINGID_PKMNINLOVE', { ...this.scr(draft, target), atk: this.nameOf(draft, ref), atkSide: ref.side });
        draft.anim(ref, 'infatuation', { from: target });
        if (this.random.nextInt(2) === 0) {
          draft.message('STRINGID_PKMNIMMOBILIZEDBYLOVE', { atk: this.nameOf(draft, ref), atkSide: ref.side });
          return false;
        }
      }
    }
    return true;
  }

  /** ¿Lo despierta un Alboroto? (hasta la 4.ª, Insonorizar no lo oye). */
  wokenByUproar(draft: BattleDraft, ref: BattlerRef): boolean {
    return draft.activeRefs().some((r) => draft.vol(r, 'uproaring') !== undefined) && (gen(this.catalog, 'uproarIgnoreSoundproof') >= 5 || this.abilityOf(draft, ref) !== 'soundproof');
  }

  /** Lo despierta el Alboroto, con su texto (BattleScript_MonWokeUpInUproar). */
  wakeInUproar(draft: BattleDraft, ref: BattlerRef): void {
    const mon = draft.pokemon(ref);
    if (!mon) return;
    draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
    draft.setVol(ref, 'nightmare', undefined);
    draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: ref, status: 'sleep' });
    draft.message('STRINGID_PKMNWOKEUPINUPROAR', { eff: this.nameOf(draft, ref), effSide: ref.side });
  }

  /**
   * CancelerFocus (B_FOCUS_PUNCH_FAILURE): le han golpeado este turno y… hasta la 4.ª, está usando Puño Certero; en la 5.ª y la
   * 6.ª, lo había elegido (aunque le hayan hecho usar otro); desde la 7.ª, las dos cosas.
   */
  private lostFocus(draft: BattleDraft, ref: BattlerRef, move: Move | null): boolean {
    if (draft.num(ref, 'hitThisTurn') === 0) return false;
    const rule = gen(this.catalog, 'focusPunchFailure');
    const chosen = this.catalog.moves.get(draft.planned.get(refKey(ref))?.moveId ?? '')?.effect.kind === 'focus_punch';
    const using = move?.effect.kind === 'focus_punch';
    return rule < 5 ? using : rule < 7 ? chosen : chosen && using;
  }

  /**
   * GetAttackerObedienceForAction: los de otro entrenador por encima del nivel que dan las medallas (y los propios, según el que
   * tenían al conseguirlos) pueden no hacer caso: usan otro movimiento, se duermen, se golpean o no hacen nada.
   */
  private obeys(draft: BattleDraft, ref: BattlerRef, move: Move): boolean {
    this.ownIdea = null;
    const limit = draft.fieldNum('obeyLevel');
    const mon = draft.pokemon(ref);
    if (!mon || limit === 0 || ref.side !== 'player' || draft.fieldNum('facility') > 0 || draft.fieldNum('aiPlays') > 0 || (ref.slot === 1 && draft.side('player').trainerB)) return true;
    // El segundo turno de uno de dos (y lo que obliga a seguir) ya está decidido.
    if (this.forcedMove(draft, ref)) return true;
    const foreign = mon.originalTrainer !== null && mon.originalTrainer.id !== draft.playerTrainerId;
    if (!foreign && gen(this.catalog, 'obedienceMechanics') < 8) return true;
    const level = foreign ? mon.level : mon.met?.level ?? 0;
    if (level <= limit) return true;
    const roll = (): number => ((level + limit) * this.random.nextInt(256)) >> 8;
    if (roll() < limit) return true;
    const say = (key: string): false => (draft.message(key, { atk: this.nameOf(draft, ref), atkSide: ref.side }), false);
    if (move.effect.kind === 'rage' || move.id === 'rage') draft.setVol(ref, 'rage', undefined);
    if (mon.status.kind === 'sleep' && (move.effect.kind === 'snore' || move.effect.kind === 'sleep_talk')) return say('STRINGID_PKMNIGNORESASLEEP');
    const loaf = (): false => say((['STRINGID_PKMNLOAFING', 'STRINGID_PKMNWONTOBEY', 'STRINGID_PKMNTURNEDAWAY', 'STRINGID_PKMNPRETENDNOTNOTICE'] as const)[this.random.nextInt(4)] ?? 'STRINGID_PKMNLOAFING');
    if (roll() < limit) {
      const others = mon.moves.flatMap((m, i) => (m.pp > 0 && draft.vol(ref, 'disableMove') !== m.moveId ? [i] : []));
      if (others.length === 0) return loaf();
      this.ownIdea = others[this.random.nextInt(others.length)] ?? null;
      say('STRINGID_PKMNIGNOREDORDERS');
      return true;
    }
    const excess = level - limit;
    const chance = this.random.nextInt(256);
    if (chance < excess && mon.status.kind === 'none' && !draft.activeRefs().some((r) => draft.vol(r, 'lockMove') === 'uproar')) {
      say('STRINGID_PKMNBEGANTONAP');
      this.tryStatus(draft, ref, 'sleep', move, false);
      return false;
    }
    if (chance - excess >= excess) return loaf();
    say('STRINGID_PKMNWONTOBEY');
    draft.message('hurt_itself_in_confusion', this.who(draft, ref));
    this.dealDamage(draft, ref, this.confusionDamage(draft, ref), 1, false);
    return false;
  }

  /** Lo que toca según el sitio (gBattleEnvironmentInfo), con la generación de su regla. */
  private environment(draft: BattleDraft, what: 'secretPower' | 'naturePower' | 'camouflage', rule: 'secretPowerEffect' | 'naturePowerMoves' | 'camouflageTypes'): string | null {
    return environmentValue(this.catalog, String(draft.field['environment'] ?? ''), what, rule);
  }

  /** Daño de la confusión: Placaje de 40 sin tipo, con su Ataque y su Defensa. */
  private confusionDamage(draft: BattleDraft, ref: BattlerRef): number {
    const mon = draft.pokemon(ref);
    const b = draft.battler(ref);
    if (!mon || !b) return 0;
    const fake: Move = { ...STRUGGLE, power: 40, type: 'mystery', category: 'physical', effect: { kind: 'hit', chance: null }, secondaryEffects: [] };
    return this.damage.calculate(
      {
        attacker: { pokemon: mon, types: [], stages: b.stages, abilityId: mon.abilityId },
        defender: { pokemon: mon, types: [], stages: b.stages, abilityId: mon.abilityId },
        move: fake, weather: 'none', typeChart: this.catalog.typeChart, rules: this.catalog, isDoubleBattle: false, targetsCount: 1,
        screens: { reflect: false, lightScreen: false }, forceCritical: false,
      },
      this.random,
    ).damage;
  }

  /** GetBattlerAffectionHearts: los corazones de uno del jugador (no cuentan megaevolucionado ni en el Frente). */
  affection(draft: BattleDraft, ref: BattlerRef): number {
    const mon = ref.side === 'player' && draft.fieldNum('facility') === 0 ? draft.pokemon(ref) : null;
    if (!mon || /mega/.test(this.catalog.species.get(mon.speciesId)?.formKind ?? '')) return 0;
    return affectionHearts(mon.friendship);
  }

  /** Al fallar o terminar: se acaban Golpe/Enfado/Rodar y lo que estuviera cargando. */
  private endLocks(draft: BattleDraft, ref: BattlerRef): void {
    // CancelMultiTurnMoves: desde la 5.ª, el último turno de Golpe o Enfado se queda para confundirse después.
    const last = draft.num(ref, 'rampage') > 0 && draft.num(ref, 'lockTurns') === 1 && gen(this.catalog, 'rampageConfusion') >= 5;
    for (const key of [...(last ? [] : ['lockMove', 'lockTurns', 'rampage']), 'uproaring', 'rollout', 'charging', 'bide', 'bideDamage']) draft.setVol(ref, key, undefined);
    if (draft.vol(ref, 'semi')) this.setSemi(draft, ref, undefined);
  }

  /** Lo esconde (o lo vuelve a enseñar) sin que sea por un movimiento. */
  setSemiInvulnerable(draft: BattleDraft, ref: BattlerRef, state: string | undefined): void {
    this.setSemi(draft, ref, state);
  }

  /** GET_BASE_SPECIES_ID. */
  baseSpeciesOf(mon: PokemonData): string {
    return String(this.catalog.species.get(mon.speciesId)?.baseSpecies ?? mon.speciesId);
  }

  /** `afterMove`: se ve al acabar la animación del movimiento con el que ataca. */
  private setSemi(draft: BattleDraft, ref: BattlerRef, state: string | undefined, afterMove = false): void {
    const held = draft.vol(ref, 'skyDropTarget');
    if (state === undefined && typeof held === 'string') {
      draft.setVol(ref, 'skyDropTarget', undefined);
      const target = draft.refOf(held);
      if (target && draft.vol(target, 'semi') === 'STATE_SKY_DROP_TARGET') {
        this.setSemi(draft, target, undefined, afterMove);
        // MoveEndConfusionAfterSkyDrop: si le ha cortado Golpe o Enfado, se queda confuso.
        if (draft.num(target, 'confuseAfterDrop') > 0) {
          draft.setVol(target, 'confuseAfterDrop', undefined);
          this.confuse(draft, target, target, false);
        }
      }
    }
    draft.setVol(ref, 'semi', state);
    const event = { type: 'battle.semi_invulnerable', battleId: draft.id, at: ref, hidden: state !== undefined } as const;
    if (afterMove) draft.afterAnimation(event);
    else draft.emit(event);
  }

  /** Prepara la animación de un movimiento contra un objetivo; el turno, el que lleva gBattleScripting.animTurn. */
  private armAnimation(draft: BattleDraft, user: BattlerRef, target: BattlerRef, move: Move, turn: number, damageOnly: boolean): void {
    const mon = draft.pokemon(user);
    draft.armAnimation({
      type: 'battle.move_animation', battleId: draft.id, user, target, moveId: move.id, turn: this.animationTurn(draft, user, target, move, turn), damage: 0, power: move.power ?? 0,
      moveType: this.moveType(draft, user, move), category: move.category, weather: draft.weather.weather, friendship: mon?.friendship ?? 0,
    }, damageOnly);
  }

  /** Qué variante de su animación toca: cambia con el turno, la potencia o los PS (gAnimMoveTurn). */
  private animationTurn(draft: BattleDraft, user: BattlerRef, target: BattlerRef, move: Move, turn: number): number {
    const mon = draft.pokemon(user);
    switch (move.effect.kind) {
      // Maldición: la de los Fantasma y la otra.
      case 'curse': return mon && this.typesOf(mon, draft, user).includes('ghost') ? 0 : 1;
      case 'spit_up': case 'swallow': return Math.max(1, draft.num(user, 'stockpile'));
      // Fuerza Expansiva a los dos rivales.
      case 'terrain_boost': return move.effect.params?.['hitsBothFoes'] === true && this.terrain(draft) === 'psychic' && this.grounded(draft, user) && this.foesOf(draft, user).length > 1 ? 1 : turn;
      default:
    }
    // Demolición, Psicocolmillo…: rompiendo las pantallas del otro lado.
    if (move.secondaryEffects.some((e) => e.kind === 'break_screen')) {
      const c = draft.conditions[target.side];
      return target.side !== user.side && (c.reflectTurns > 0 || c.lightScreenTurns > 0 || (c.auroraVeilTurns ?? 0) > 0) ? 1 : 0;
    }
    return turn;
  }

  // --------------------------------------------------------------- ejecución

  /** El movimiento que tiene que usar sí o sí (Golpe, Rodar, el segundo turno de Vuelo…), o null. */
  forcedMove(draft: BattleDraft, ref: BattlerRef): string | null {
    const lock = draft.vol(ref, 'lockMove') ?? draft.vol(ref, 'charging');
    return typeof lock === 'string' ? lock : null;
  }

  /** Usa un movimiento contra un objetivo. `called`: el que se usa a través de otro (Metrónomo, Copión…). */
  execute(draft: BattleDraft, userRef: BattlerRef, moveSlot: number, requestedTarget: BattlerRef, called: Move | null = null): void {
    const uid = draft.battler(userRef)?.pokemonUid;
    const previousUser = this.currentUser;
    const previousBreaking = this.moldBreaking;
    try {
      this.executeMove(draft, userRef, moveSlot, requestedTarget, called);
      if (!called && uid) this.dance(draft, userRef);
    } finally {
      if (!called && uid) this.gimmicks.clearZMove(draft, userRef, uid);
      this.currentUser = previousUser;
      this.moldBreaking = previousBreaking;
    }
  }

  /**
   * Pareja de Baile: cuando otro acaba un movimiento de danza, quien la tiene lo repite sin gastar su turno, del más rápido
   * al más lento (B_DANCER_ORDER Gen 8+). Una danza repetida no hace bailar a nadie más.
   */
  private dance(draft: BattleDraft, userRef: BattlerRef): void {
    const move = this.catalog.moves.get(draft.battler(userRef)?.lastMoveId as Move['id']);
    if (!move || !has(move, 'danceMove') || draft.vol(userRef, 'danced') !== move.id) return;
    draft.setVol(userRef, 'danced', undefined);
    const modern = gen(this.catalog, 'dancerOrder') >= 8;
    // Hasta la 7.ª, del más lento al más rápido por su Velocidad sin cambios.
    const speed = (r: BattlerRef): number => (!modern ? -(draft.pokemon(r)?.stats.speed ?? 0) : applyStatStage(this.statsOf(draft, r)?.stats.speed ?? 0, draft.battler(r)?.stages.speed ?? 0) * this.abilities.speedMultiplier(draft, r));
    const dancers = draft.activeRefs().filter((r) => refKey(r) !== refKey(userRef) && (draft.pokemon(r)?.currentHp ?? 0) > 0 && this.abilityOf(draft, r) === 'dancer' && !draft.vol(r, 'semi')).sort((a, b) => speed(b) - speed(a));
    for (const r of dancers) {
      if ((draft.pokemon(r)?.currentHp ?? 0) === 0) continue;
      this.abilities.popup(draft, r);
      // Al que la bailó si es rival; si la bailó el aliado, a uno de los de enfrente.
      this.execute(draft, r, STRUGGLE_SLOT, r.side !== userRef.side && !SELF_TARGETS.has(move.target) ? userRef : this.foesOf(draft, r)[0] ?? r, move);
    }
  }

  /** El movimiento ya elegido: comprobaciones previas, PP, objetivos y golpes. */
  private executeMove(draft: BattleDraft, userRef: BattlerRef, moveSlot: number, requestedTarget: BattlerRef, called: Move | null): void {
    this.currentUser = null;
    this.moldBreaking = false;
    draft.acted.add(refKey(userRef));
    const user = draft.pokemon(userRef);
    if (!user) return;

    // Movimientos que obligan (Golpe, Rodar, segundo turno de los de carga) o llamados por otro (Metrónomo…).
    const forced = called ? null : this.forcedMove(draft, userRef);
    const forcedIndex = forced ? user.moves.findIndex((m) => m.moveId === forced) : -1;
    let index = forced && forcedIndex >= 0 ? forcedIndex : moveSlot;
    let slot = called ? undefined : user.moves[index];
    // Otra Vez en mitad del turno: ya le hace repetir ahora (HandleAction_UseMove).
    const encored = called || forced ? -1 : this.encoredSlot(draft, userRef);
    if (encored >= 0) {
      index = encored;
      slot = user.moves[index];
    }
    let base = called ?? (slot ? this.catalog.moves.get(slot.moveId) : (forced ? this.catalog.moves.get(forced) : STRUGGLE)) ?? STRUGGLE;

    // Hasta la 6.ª, Cambio Táctico cambia de forma aunque luego no llegue a atacar (B_STANCE_CHANGE_FAIL).
    const earlyStance = !called && gen(this.catalog, 'stanceChangeFail') < 7;
    if (earlyStance) this.forms.beforeMove(draft, userRef, base);
    if (!called && !this.canAct(draft, userRef, base)) return;
    // Sin hacer caso: el que él ha elegido, contra quien le parece.
    if (!called && this.ownIdea !== null) {
      index = this.ownIdea;
      this.ownIdea = null;
      slot = user.moves[index];
      base = (slot ? this.catalog.moves.get(slot.moveId) : undefined) ?? base;
      requestedTarget = this.foesOf(draft, userRef)[0] ?? requestedTarget;
    }
    this.currentUser = userRef;
    // Movimiento Z: el de daño pasa a ser el suyo; el de estado hace antes su efecto Z.
    const move = called ? base : this.gimmicks.maxMove(draft, userRef, this.gimmicks.unleashZMove(draft, userRef, base));
    // Rompemoldes, Terravoltaje, Turbollama (y los movimientos que ignoran habilidades, como Meteoimpacto).
    const own = this.abilityOf(draft, userRef);
    this.moldBreaking = ['mold_breaker', 'teravolt', 'turboblaze'].includes(own) || has(move, 'ignoresTargetAbility');

    const continuing = forced === move.id;
    // Los PP se gastan al empezar (no en el segundo turno ni mientras dura Golpe o Rodar); Presión gasta uno más.
    if (slot && !continuing) {
      // Presión: un PP más por cada rival que la tenga y reciba el movimiento; los que afectan a su lado o a todos
      // (forcePressure: Púas, Sellar, Robo…) también la notan. Los que usa sobre sí mismo o su aliado, no.
      const foes = this.foesOf(draft, userRef);
      const felt = has(move, 'forcePressure') || ['field', 'opponents_field', 'all_opponents', 'all_others'].includes(move.target) ? foes
        : SELF_TARGETS.has(move.target) || move.target === 'ally' ? [] : foes.filter((f) => refKey(f) === refKey(requestedTarget));
      // Hasta la 4.ª, la de su compañero también.
      const ally = gen(this.catalog, 'pressureAllies') < 5 ? this.allyOf(draft, userRef) : null;
      if (ally && (move.target === 'ally' || move.target === 'all_others' || refKey(requestedTarget) === refKey(ally))) felt.push(ally);
      const pressure = 1 + felt.filter((f) => this.abilityOf(draft, f) === 'pressure').length;
      draft.updatePokemon(userRef.side, user.uid, {
        moves: draft.pokemon(userRef)!.moves.map((m, i) => (i === index ? { ...m, pp: Math.max(0, m.pp - pressure) } : m)),
      });
    }
    // Mutatipo / Líbero: cambia a su tipo antes de usarlo (una vez al salir, Gen 9).
    if ((own === 'protean' || own === 'libero') && activeGimmick(draft, userRef) !== 'tera' && (draft.num(userRef, 'protean') === 0 || gen(this.catalog, 'proteanLibero') < 9) && move.id !== 'struggle') {
      const mt = this.moveType(draft, userRef, move);
      const types = this.typesOf(user, draft, userRef);
      if (!(types.length === 1 && types[0] === mt)) {
        draft.setVol(userRef, 'types', mt);
        draft.setVol(userRef, 'protean', 1);
        this.abilities.popup(draft, userRef);
        draft.message('STRINGID_PROTEANTYPECHANGE', { atk: this.nameOf(draft, userRef), atkSide: userRef.side, atkAbility: this.abilities.name(own), buff1: mt.toUpperCase() });
      }
    }
    // gLastMoves guarda el movimiento elegido, no el Z o Dinamax en que se convierte (Otra Vez, Anulación, Copión, Esquema…).
    const repeated = draft.battler(userRef)?.lastMoveId === base.id;
    if (!called) {
      draft.updateBattler(userRef, { lastMoveId: base.id });
      draft.setVol(userRef, 'choiceFree', undefined);
    }
    // gLastUsedMoveType (Conversión 2).
    draft.setVol(userRef, 'lastMoveType', this.moveType(draft, userRef, move));
    // Movimientos ya usados desde que salió (Último Recurso).
    const used = String(draft.vol(userRef, 'usedMoves') ?? '').split(',').filter(Boolean);
    if (!used.includes(base.id)) draft.setVol(userRef, 'usedMoves', [...used, base.id].join(','));
    // Lo que la IA rival ya le ha visto usar (gBattleHistory->usedMoves; se recuerda aunque se retire).
    if (!called) draft.setField(`seenMoves:${user.uid}`, [...new Set([...String(draft.field[`seenMoves:${user.uid}`] ?? '').split(',').filter(Boolean), base.id])].join(','));
    // Mismo Destino, Rabia, Rencor y Asalto Espadón acaban cuando vuelve a actuar.
    draft.setVol(userRef, 'destinyBond', undefined);
    draft.setVol(userRef, 'grudge', undefined);
    draft.setVol(userRef, 'glaiveRush', undefined);
    if (move.id !== 'rage') draft.setVol(userRef, 'rage', undefined);
    // Hasta la 3.ª, Furia vale aunque falle.
    else if (gen(this.catalog, 'rageBuilds') <= 3) draft.setVol(userRef, 'rage', 1);
    // Polvo Explosivo: si usa un movimiento de fuego, explota.
    if (draft.num(userRef, 'powder') > 0 && this.moveType(draft, userRef, move) === 'fire' && (draft.weather.weather !== 'heavy_rain' || gen(this.catalog, 'powderStatusHeavyRain') < 7)) {
      draft.emit({ type: 'battle.move_used', battleId: draft.id, user: userRef, moveId: move.id, targets: [] });
      draft.message('STRINGID_POWDEREXPLODES', {});
      this.dealDamage(draft, userRef, Math.max(1, Math.floor(user.stats.hp / 4)), 1, false);
      return;
    }
    // Robo: el primero que esté esperando se queda el movimiento (los que suben estadísticas, curan…).
    if (has(move, 'snatchAffected')) {
      const thieves = draft.activeRefs().filter((r) => refKey(r) !== refKey(userRef) && draft.num(r, 'snatch') > 0 && (draft.pokemon(r)?.currentHp ?? 0) > 0);
      // Hasta la 4.ª, a un ladrón se lo puede quitar otro.
      const thief = gen(this.catalog, 'snatch') < 5 ? thieves[thieves.length - 1] : thieves[0];
      if (thief) {
        for (const other of thieves) if (gen(this.catalog, 'snatch') < 5) draft.setVol(other, 'snatch', undefined);
        draft.setVol(thief, 'snatch', undefined);
        draft.emit({ type: 'battle.move_used', battleId: draft.id, user: userRef, moveId: move.id, targets: [] });
        draft.anim(thief, 'snatch', { from: userRef });
        draft.message('STRINGID_PKMNSNATCHEDMOVE', { atk: this.nameOf(draft, thief), atkSide: thief.side, scr: this.nameOf(draft, userRef), scrSide: userRef.side });
        const stolen = SELF_TARGETS.has(move.target) ? thief : this.foesOf(draft, thief)[0] ?? thief;
        this.armAnimation(draft, thief, stolen, move, 0, false);
        this.executeStatus(draft, thief, stolen, move, false);
        draft.endAnimation();
        return;
      }
    }

    // CancelerSkyBattle: los que necesitan el suelo no salen en un combate aéreo.
    if (draft.fieldNum('skyBattle') > 0 && has(move, 'skyBattleBanned')) {
      draft.emit({ type: 'battle.move_used', battleId: draft.id, user: userRef, moveId: move.id, targets: [] });
      draft.message('STRINGID_BUTITFAILED', {});
      draft.setVol(userRef, 'lastFailed', 1);
      this.endLocks(draft, userRef);
      return;
    }

    // ---- movimientos de dos turnos (SolarBeam, Vuelo, Excavar…): primer turno, se prepara
    const dropped = move.effect.kind === 'sky_drop' ? this.skyDropTarget(draft, userRef, move, requestedTarget) : null;
    if (move.effect.kind === 'sky_drop' && !dropped) return;
    if ((isTwoTurnMove(move) || move.effect.kind === 'geomancy') && draft.vol(userRef, 'charging') !== move.id) {
      const instant = move.effect.kind === 'solar_beam' && move.effect.params?.['weather'] === 'sun' && (draft.weather.weather === 'sun' || draft.weather.weather === 'harsh_sun' || own === 'mega_sol');
      const textId = String(move.effect.params?.['stringId'] ?? 'STRINGID_PKMNCHARGINGPOWER');
      draft.emit({ type: 'battle.move_used', battleId: draft.id, user: userRef, moveId: move.id, targets: [] });
      // BattleScript_TwoTurnMoveCharging: la animación del primer turno y su texto.
      this.armAnimation(draft, userRef, dropped ?? this.foesOf(draft, userRef)[0] ?? userRef, move, 0, false);
      draft.message(textId, { ...this.scr(draft, userRef), atk: this.nameOf(draft, userRef), atkSide: userRef.side, ...(dropped ? { def: this.nameOf(draft, dropped), defSide: dropped.side } : {}) });
      const state = move.effect.params?.['state'];
      // Hierba Única: se salta la carga.
      const herb = !dropped && this.items.info(user)?.effect === 'power_herb';
      if (!instant && !herb) {
        draft.setVol(userRef, 'charging', move.id);
        if (typeof state === 'string') this.setSemi(draft, userRef, state);
        if (dropped) {
          if (typeof draft.vol(dropped, 'lockMove') === 'string' && draft.vol(dropped, 'lockMove') !== 'uproar') draft.setVol(dropped, 'confuseAfterDrop', 1);
          this.endLocks(draft, dropped);
          draft.setVol(userRef, 'skyDropTarget', refKey(dropped));
          this.setSemi(draft, dropped, 'STATE_SKY_DROP_TARGET');
          const follow = draft.followMe[dropped.side];
          if (follow && refKey(follow) === refKey(dropped)) delete draft.followMe[dropped.side];
        }
        // Cabezazo sube la Defensa al cargar; Rayo Meteórico, el Ataque Especial.
        for (const e of move.secondaryEffects) if (e.params?.['onChargeTurnOnly'] === true) this.applyStatParams(draft, userRef, e, e.kind.endsWith('minus') ? -1 : 1);
        return;
      }
      if (herb) {
        draft.anim(userRef, 'held_item');
        draft.message('STRINGID_POWERHERB', { atk: this.nameOf(draft, userRef), atkSide: userRef.side, item: this.items.info(user)?.item.name ?? '' });
        this.items.consume(draft, userRef);
      }
    } else if (draft.vol(userRef, 'charging') === move.id) {
      draft.setVol(userRef, 'charging', undefined);
      if (draft.vol(userRef, 'semi')) this.setSemi(draft, userRef, undefined, true);
    }
    if (dropped && this.typesOf(draft.pokemon(dropped)!, draft, dropped).includes('flying')) {
      // A los de tipo Volador los sube, pero no les hace nada.
      draft.emit({ type: 'battle.move_used', battleId: draft.id, user: userRef, moveId: move.id, targets: [dropped] });
      draft.message('STRINGID_ITDOESNTAFFECT', this.pair(draft, userRef, dropped));
      return;
    }
    const attackTurn = isTwoTurnMove(move) || move.effect.kind === 'geomancy' ? 1 : 0;

    // Venganza (Bide): dos turnos aguantando y al tercero devuelve el doble.
    if (move.effect.kind === 'bide') return this.bide(draft, userRef, move, continuing);

    const selfTarget = SELF_TARGETS.has(move.target);
    let targets = selfTarget ? [userRef] : dropped ? [dropped] : this.targetsOf(draft, userRef, move, requestedTarget);
    // Señuelo / Polvo Ira: los movimientos de un solo objetivo van a quien lo usó (Disparo Certero no se desvía).
    const follow = draft.followMe[opponentOf(userRef.side)];
    if (follow && move.target === 'selected' && move.effect.kind !== 'snipe_shot' && !dropped && (draft.pokemon(follow)?.currentHp ?? 0) > 0) targets = [follow];
    // Pararrayos / Colector atraen los de un solo objetivo de su tipo.
    if (targets.length === 1 && move.target === 'selected' && move.effect.kind !== 'pledge' && !dropped) targets = [this.abilities.redirect(draft, userRef, move, this.moveType(draft, userRef, move), targets[0]!)];
    // Fuerza Expansiva con Campo Psíquico: a los dos rivales.
    if (move.effect.kind === 'terrain_boost' && move.effect.params?.['hitsBothFoes'] === true && this.terrain(draft) === 'psychic' && this.grounded(draft, userRef)) targets = this.foesOf(draft, userRef);
    // Contraataque / Manto Espejo / Repr. Metal: al último que le golpeó.
    if (move.effect.kind === 'reflect_damage') {
      const by = draft.vol(userRef, 'lastHitBy');
      const back = typeof by === 'string' ? draft.refOf(by) : null;
      // B_COUNTER_TRY_HIT_PARTNER: si ya no está, a su compañero.
      const fallen = !back || (draft.pokemon(back)?.currentHp ?? 0) === 0;
      const other = fallen && typeof by === 'string' && gen(this.catalog, 'counterTryHitPartner') >= 5 ? this.foesOf(draft, userRef)[0] : undefined;
      targets = other ? [other] : back ? [back] : [];
    }
    // Cambio Táctico (TryFormChangeBeforeMove): la forma Filo para atacar, la Escudo con Escudo Real.
    if (!earlyStance) this.forms.beforeMove(draft, userRef, move);
    draft.emit({ type: 'battle.move_used', battleId: draft.id, user: userRef, moveId: move.id, targets: move.effect.kind === 'metronome' || move.effect.kind === 'sleep_talk' ? [] : targets });

    // CancelerWeatherPrimal: el fuego se apaga con el diluvio y el agua se evapora con el sol abrasador.
    if (move.category !== 'status') {
      const w = this.abilities.weather(draft);
      const mt = this.moveType(draft, userRef, move);
      if ((w === 'heavy_rain' && mt === 'fire') || (w === 'harsh_sun' && mt === 'water')) {
        draft.message(mt === 'fire' ? 'STRINGID_MOVEFIZZLEDOUTINTHEHEAVYRAIN' : 'STRINGID_MOVEEVAPORATEDINTHEHARSHSUNLIGHT', {});
        this.endLocks(draft, userRef);
        return;
      }
    }

    // ---- movimientos que fallan por sus condiciones
    const failure = this.failsBeforeHit(draft, userRef, targets[0] ?? null, move);
    if (failure) {
      if (failure !== 'silent') draft.message(failure === true ? 'STRINGID_BUTITFAILED' : failure, this.pair(draft, userRef, targets[0] ?? userRef));
      draft.setVol(userRef, 'lastFailed', 1);
      this.endLocks(draft, userRef);
      return;
    }
    draft.setVol(userRef, 'lastFailed', undefined);
    if (targets.length === 0) {
      draft.message(move.target === 'ally' ? 'STRINGID_BUTITFAILED' : 'no_target');
      return;
    }
    // Votos (Agua, Fuego y Planta): dos distintos en el mismo turno se hacen uno.
    if (move.effect.kind === 'pledge' && this.pledge(draft, userRef, targets[0]!, move)) return;
    // Movimientos que llaman a otro (Metrónomo, Sonámbulo, Espejo, Copión).
    const calledMove = this.callsMove(draft, userRef, move);
    if (calledMove !== undefined) {
      this.armAnimation(draft, userRef, targets[0] ?? userRef, move, 0, false);
      if (!calledMove) draft.message('STRINGID_BUTITFAILED', {});
      else draft.playAnimation();
      if (!calledMove) return;
      // Un movimiento Z de estado que llama a otro de daño (Metrónomo Z…): sale el Z de su tipo.
      if (move.special?.kind === 'z' && calledMove.category !== 'status') {
        const z = [...this.catalog.moves.values()].find((m) => m.special?.kind === 'z' && m.special.byType && m.type === calledMove.type);
        this.execute(draft, userRef, -1, this.foesOf(draft, userRef)[0] ?? userRef, z ? { ...z, power: zMovePower(calledMove), category: calledMove.category } : calledMove);
      }
      else this.execute(draft, userRef, -1, this.foesOf(draft, userRef)[0] ?? userRef, calledMove);
      return;
    }
    draft.lastMoveUsed = base.id;
    if (!called && has(move, 'danceMove')) draft.setVol(userRef, 'danced', base.id);
    draft.setField(`lastUsedMove:${userRef.side}`, move.id);
    if (!called) this.trackEvolution(draft, userRef, (c) => (c.kind === 'used_move' && c.moveId === base.id ? 1 : 0));
    // Para Fusión (Llama/Rayo Fusión), Canon y Eco Voz: qué se ha usado este turno.
    const lastThisTurn = draft.fieldNum('lastMoveTurn') === draft.turn ? String(draft.field['lastMoveThisTurn'] ?? '') : '';
    draft.setVol(userRef, 'fusionBoost', (move.id === 'fusion_bolt' && lastThisTurn === 'fusion_flare') || (move.id === 'fusion_flare' && lastThisTurn === 'fusion_bolt') ? 1 : undefined);
    draft.setVol(userRef, 'roundBoost', move.effect.kind === 'round' && draft.fieldNum('roundTurn') === draft.turn ? 1 : undefined);
    draft.setField('lastMoveTurn', draft.turn);
    draft.setField('lastMoveThisTurn', move.id);
    if (move.effect.kind === 'round') draft.setField('roundTurn', draft.turn);
    if (move.effect.kind === 'echoed_voice') {
      const last = draft.fieldNum('echoedTurn');
      draft.setField('echoedVoice', last === draft.turn || last === draft.turn - 1 ? Math.min(4, draft.fieldNum('echoedVoice') + 1) : 0);
      draft.setField('echoedTurn', draft.turn);
    }
    // Rayo Veleta: un 30 % de las veces, el doble.
    if (move.effect.kind === 'fickle_beam') draft.setVol(userRef, 'rolledPower', this.random.nextInt(100) < 30 ? 2 : 1);
    // Lanzamiento y Don Natural: el objeto se gasta al acabar el movimiento, acierte o no (MOVEEND_FLING… y
    // MOVEEND_NATURAL_GIFT_ITEM_REMOVAL).
    const spendsItem = move.effect.kind === 'fling' || move.effect.kind === 'natural_gift';
    if (spendsItem) {
      const item = user.heldItemId ? this.catalog.items.get(user.heldItemId) : undefined;
      draft.setVol(userRef, 'usedItem', user.heldItemId ?? undefined);
      if (move.effect.kind === 'fling') draft.message('STRINGID_PKMNFLUNG', { eff: this.nameOf(draft, userRef), effSide: userRef.side, item: item?.name ?? '' });
    }
    // Ida y Vuelta, Relevo, Última Palabra…: quién se tiene que retirar después.
    draft.switchOut = null;
    draft.moreSwitchOuts = [];
    draft.emergencies = [];
    // Magnitud y Presente: una tirada por uso.
    if (move.effect.kind === 'magnitude') {
      const m = rollMagnitude(this.random.nextInt(100));
      draft.setVol(userRef, 'rolledPower', m.power);
      draft.message('STRINGID_MAGNITUDESTRENGTH', { buff1: String(m.magnitude) });
    } else if (move.effect.kind === 'present') draft.setVol(userRef, 'rolledPower', rollPresent(this.random.nextInt(100)));
    // Premonición / Deseo Oculto: el golpe llega dos turnos después.
    if (move.effect.kind === 'future_sight') {
      const target = targets[0];
      const key = target ? `future:${refKey(target)}` : '';
      if (!target || draft.field[key] !== undefined) return void draft.message('STRINGID_BUTITFAILED', {});
      draft.setField(key, 3);
      draft.setField(`${key}:move`, move.id);
      draft.setField(`${key}:user`, `${userRef.side}:${user.uid}`);
      draft.message(move.id === 'doom_desire' ? 'STRINGID_PKMNCHOSEXASDESTINY' : 'STRINGID_PKMNFORESAWATTACK', { atk: this.nameOf(draft, userRef), atkSide: userRef.side });
      return;
    }

    // Poltergeist avisa de con qué objeto ataca (preAttackEffect).
    if (move.effect.kind === 'poltergeist') draft.message('STRINGID_ABOUTTOUSEPOLTERGEIST', { eff: this.nameOf(draft, targets[0]!), effSide: targets[0]!.side, item: this.catalog.items.get(draft.pokemon(targets[0]!)?.heldItemId ?? '')?.name ?? '' });
    draft.animated = false;
    if (selfTarget) {
      this.armAnimation(draft, userRef, userRef, move, attackTurn, false);
      this.executeStatus(draft, userRef, userRef, move, repeated);
      draft.endAnimation();
      this.afterMove(draft, userRef, move);
      return;
    }
    // Movimientos de área: cada objetivo por separado (con el daño reducido si hay más de uno).
    let dealtTotal = 0;
    for (const targetRef of targets) {
      const target = draft.pokemon(targetRef);
      if (!target || target.currentHp === 0) continue;
      // Semiinvulnerables: solo les dan los movimientos que pueden (Terremoto bajo tierra, Surf bajo el agua…).
      const semi = draft.vol(targetRef, 'semi');
      if (typeof semi === 'string' && targetRef !== userRef && draft.num(userRef, 'lockOn') === 0 && !this.reachesHidden(draft, userRef, targetRef, move, semi) && !(SEMI_INVULNERABLE_HIT[semi] ?? []).some((t) => has(move, t))) {
        draft.message('STRINGID_PKMNAVOIDEDATTACK', this.pair(draft, userRef, targetRef));
        continue;
      }
      const protection = this.protectionAgainst(draft, userRef, targetRef, move);
      if (protection) {
        draft.endAnimation();
        draft.anim(targetRef, 'protected');
        draft.message('protected', this.who(draft, targetRef));
        if (this.makesContact(draft, userRef, move)) this.protectContact(draft, userRef, targetRef, protection);
        if (move.effect.kind === 'recoil_if_miss') this.crash(draft, userRef, targetRef, move);
        continue;
      }
      // Habilidades que paran el movimiento (Absorbe Agua, Pararrayos, Insonorizar, Cuerpo Vívido…).
      if (this.abilities.blocksMove(draft, userRef, targetRef, move, this.moveType(draft, userRef, move))) continue;
      // Espejo Mágico: como Capa Mágica, siempre.
      if (move.category === 'status' && has(move, 'magicCoatAffected') && targetRef.side !== userRef.side && this.abilityOf(draft, targetRef) === 'magic_bounce') {
        this.abilities.popup(draft, targetRef);
        draft.message('STRINGID_PKMNMOVEBOUNCEDABILITY', { def: this.nameOf(draft, userRef), defSide: userRef.side, move: move.name });
        this.armAnimation(draft, targetRef, userRef, move, 0, false);
        this.executeStatus(draft, targetRef, userRef, move, false);
        draft.endAnimation();
        continue;
      }
      // Campo Psíquico: los de prioridad no tocan a los que pisan el suelo del otro lado.
      if (this.terrain(draft) === 'psychic' && move.priority > 0 && targetRef.side !== userRef.side && this.grounded(draft, targetRef)) {
        draft.message('STRINGID_PSYCHICTERRAINPREVENTS', this.scr(draft, targetRef));
        continue;
      }
      // Capa Mágica: los de estado que se pueden reflejar vuelven al que los usó.
      if (move.category === 'status' && has(move, 'magicCoatAffected') && draft.num(targetRef, 'magicCoat') > 0 && targetRef.side !== userRef.side) {
        draft.message('STRINGID_PKMNMOVEBOUNCED', { atk: this.nameOf(draft, targetRef), atkSide: targetRef.side, move: move.name });
        this.armAnimation(draft, targetRef, userRef, move, 0, false);
        this.executeStatus(draft, targetRef, userRef, move, false);
        draft.endAnimation();
        continue;
      }
      // Polinización: al aliado lo cura en vez de golpearlo.
      if (move.effect.kind === 'hit_enemy_heal_ally' && targetRef.side === userRef.side) {
        if (draft.num(targetRef, 'healBlock') > 0 || target.currentHp === target.stats.hp) draft.message('STRINGID_BUTITFAILED', {});
        else {
          this.heal(draft, targetRef, this.healShare(draft, targetRef, 1 / 2));
          draft.message('STRINGID_PKMNREGAINEDHEALTH', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
        }
        continue;
      }
      // Sincrorruido: solo a los que comparten algún tipo.
      if (move.effect.kind === 'synchronoise' && !this.typesOf(target, draft, targetRef).some((t) => this.typesOf(user, draft, userRef).includes(t))) {
        this.immune(draft, targetRef, userRef);
        continue;
      }
      if (!this.hits(draft, userRef, targetRef, move)) {
        draft.emit({ type: 'battle.move_missed', battleId: draft.id, user: userRef, target: targetRef });
        // Seguro Fallo: +2 Velocidad al fallar.
        if (move.effect.kind !== 'ohko' && this.items.info(draft.pokemon(userRef))?.effect === 'blunder_policy' && this.raiseByItem(draft, userRef)('speed', 2)) this.items.consume(draft, userRef);
        if (move.effect.kind === 'recoil_if_miss') this.crash(draft, userRef, targetRef, move);
        this.endLocks(draft, userRef);
        continue;
      }
      if (move.category !== 'status' || this.isFixedDamage(move)) {
        // Una sola animación aunque dé a varios.
        if (!draft.animated) this.armAnimation(draft, userRef, targetRef, move, attackTurn, true);
        dealtTotal += this.executeDamaging(draft, userRef, targetRef, move, targets.length);
      } else {
        // Sustituto: los de estado contra un rival que lo tiene fallan (salvo los de sonido y los que lo ignoran).
        if (draft.num(targetRef, 'substitute') > 0 && targetRef.side !== userRef.side && !this.passesSubstitute(draft, userRef, move)) {
          draft.message('STRINGID_BUTITFAILED', {});
          continue;
        }
        if (!draft.animated) this.armAnimation(draft, userRef, targetRef, move, attackTurn, false);
        this.executeStatus(draft, userRef, targetRef, move, repeated);
        this.mentalHerb(draft, targetRef);
      }
      if ((draft.pokemon(userRef)?.currentHp ?? 0) === 0) break;
    }
    draft.endAnimation();
    if (spendsItem && draft.pokemon(userRef)?.heldItemId === draft.vol(userRef, 'usedItem')) this.items.consume(draft, userRef);
    // Explosión / Autodestrucción: el usuario se debilita (aunque falle).
    if (has(move, 'explosion')) this.dealDamage(draft, userRef, draft.pokemon(userRef)?.currentHp ?? 0, 1, false);
    // Ida y Vuelta / Voltiocambio / Viraje: si ha golpeado y sigue en pie, vuelve.
    // Retirada y Huida van antes; si ya se va alguien (también por Botón Escape), hasta la 9.ª el que ataca se queda.
    this.emergencyExits(draft);
    if (move.effect.kind === 'hit_escape' && dealtTotal > 0 && (!draft.switchOut || gen(this.catalog, 'queuedSwitchTimings') >= CHAMPIONS)) this.requestSwitchOut(draft, userRef, false, false, true);
    if (move.category !== 'status') this.gimmicks.expendStellar(draft, userRef, this.moveType(draft, userRef, move));
    // Carga solo dura hasta el siguiente movimiento eléctrico.
    if (move.type === 'electric' || gen(this.catalog, 'charge') < 8) draft.setVol(userRef, 'charged', undefined);
    if (move.effect.kind === 'spit_up') this.releaseStockpile(draft, userRef, draft.num(userRef, 'stockpile'));
    // Concha Campana y Vidasfera, una vez por movimiento.
    // Potencia Bruta: con un movimiento al que afecta, ni lo cura una ni lo daña la otra.
    if (!this.sheerForced(draft, userRef, move)) this.items.afterAttack(draft, userRef, dealtTotal, {
      heal: (n) => this.heal(draft, userRef, n, false, true),
      hurt: (n) => this.indirect(draft, userRef, n),
      who: () => this.scr(draft, userRef),
    });
    this.items.passPending(draft, userRef);
    this.afterMove(draft, userRef, move, dealtTotal > 0);
  }

  /**
   * MoveEndEmergencyExit: se retira quien ha bajado de la mitad de los PS. Hasta la 9.ª, solo el más rápido y si nadie se va ya
   * por otra cosa; en Champions, todos.
   */
  private emergencyExits(draft: BattleDraft): void {
    const all = gen(this.catalog, 'emergencyExit') >= CHAMPIONS;
    const speed = (r: BattlerRef): number => this.statsOf(draft, r)?.stats.speed ?? 0;
    const leaving = draft.emergencies.filter((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0).sort((a, b) => speed(b) - speed(a));
    draft.emergencies = [];
    if (leaving.length === 0 || (draft.switchOut && !all)) return;
    for (const ref of all ? leaving : leaving.slice(0, 1)) {
      this.abilities.popup(draft, ref);
      if (draft.kind === 'wild' && ref.side === 'opponent') draft.forcedEnd = 'opponent_fled';
      else this.requestSwitchOut(draft, ref, false, false, true);
    }
  }

  /** La ranura del movimiento al que obliga Otra Vez (-1: ninguno). Los movimientos Z y Dinamax no hacen caso. */
  private encoredSlot(draft: BattleDraft, ref: BattlerRef): number {
    const id = draft.num(ref, 'encore') > 0 ? draft.vol(ref, 'encoreMove') : undefined;
    const gimmick = activeGimmick(draft, ref);
    if (typeof id !== 'string' || gimmick === 'z_move' || gimmick === 'dynamax') return -1;
    return draft.pokemon(ref)?.moves.findIndex((m) => m.moveId === id && m.pp > 0) ?? -1;
  }

  /** IsSheerForceAffected: Potencia Bruta con un movimiento que pierde sus efectos secundarios. */
  sheerForced(draft: BattleDraft, ref: BattlerRef, move: Move): boolean {
    return this.abilityOf(draft, ref) === 'sheer_force' && move.secondaryEffects.some((e) => (e.chance !== null && e.chance < 100) || e.params?.['sheerForceOverride'] === true);
  }

  /** ¿Frena Potencia Bruta lo que pasa después del golpe? (Tarjeta Roja, Botón Escape, Cólera, Carterista, Retirada…; en Champions, no). */
  sheerForceStops(draft: BattleDraft, ref: BattlerRef, move: Move): boolean {
    return gen(this.catalog, 'sheerForceTiming') < CHAMPIONS && this.sheerForced(draft, ref, move);
  }

  /** CanBreakThroughSemiInvulnerablity: Indefenso (de cualquiera de los dos) y Tóxico de uno de tipo Veneno llegan a los que se esconden. */
  private reachesHidden(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move, state: string): boolean {
    if (state === COMMANDER_STATE) return false;
    if (has(move, 'alwaysHitsOnSameType') && gen(this.catalog, 'toxicNeverMiss') >= 6 && this.typesOf(draft.pokemon(userRef)!, draft, userRef).includes(move.type)) return true;
    return !/SKY_DROP/.test(state) && (this.abilityOf(draft, userRef) === 'no_guard' || this.abilityOf(draft, targetRef) === 'no_guard');
  }

  /**
   * Caída Libre (CancelerCharging): el primer turno, a quién se lleva (nada si es su aliado, está escondido, tiene sustituto o
   * pesa 200 kg o más); el segundo, a quien llevaba, si sigue ahí. Null: ha fallado.
   */
  private skyDropTarget(draft: BattleDraft, userRef: BattlerRef, move: Move, requested: BattlerRef): BattlerRef | null {
    const failed = (key: string, target: BattlerRef | null): null => {
      draft.emit({ type: 'battle.move_used', battleId: draft.id, user: userRef, moveId: move.id, targets: [] });
      draft.message(key, target ? this.pair(draft, userRef, target) : {});
      draft.setVol(userRef, 'lastFailed', 1);
      this.endLocks(draft, userRef);
      return null;
    };
    if (draft.vol(userRef, 'charging') === move.id) {
      const held = draft.vol(userRef, 'skyDropTarget');
      const target = typeof held === 'string' ? draft.refOf(held) : null;
      return target && draft.vol(target, 'semi') === 'STATE_SKY_DROP_TARGET' ? target : failed('STRINGID_BUTITFAILED', null);
    }
    const target = this.targetsOf(draft, userRef, move, requested)[0];
    if (!target || target.side === userRef.side || draft.vol(target, 'semi') || draft.num(target, 'substitute') > 0) return failed('STRINGID_BUTITFAILED', null);
    if (weightOf(this.powerContext(draft), draft, target, draft.pokemon(target)!) >= 2000) return failed('STRINGID_TARGETTOOHEAVY', target);
    return target;
  }

  /** El primer Voto espera al del compañero; el segundo sale con los dos: 150 de potencia y lo que deja en un lado del campo. */
  private pledge(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): boolean {
    const ally = this.allyOf(draft, userRef);
    const key = `pledge:${userRef.side}`;
    const waiting = draft.fieldNum(`${key}:turn`) === draft.turn ? draft.field[key] : undefined;
    draft.setField(key, undefined);
    draft.setField(`${key}:turn`, undefined);
    const first = typeof waiting === 'string' ? this.catalog.moves.get(waiting) : undefined;
    if (first) {
      const result = [move, first].find((m, i) => m.effect.params?.['comboMove'] === [first, move][i]!.id)?.effect.params?.['resultMove'];
      const combined = this.catalog.moves.get(String(result));
      if (!combined) return false;
      draft.message('STRINGID_THETWOMOVESBECOMEONE', {});
      // El tipo es el del que resulta y cuenta como propio si lo es de cualquiera de los dos.
      const own = ally && this.typesOf(draft.pokemon(ally)!, draft, ally).includes(combined.type);
      if (own) draft.setVol(userRef, 'pledgeStab', 1);
      this.execute(draft, userRef, STRUGGLE_SLOT, targetRef, { ...combined, power: 150, effect: { kind: 'hit', chance: null }, secondaryEffects: combined.secondaryEffects.map((e) => ({ ...e, params: { ...e.params, combined: true } })) });
      draft.setVol(userRef, 'pledgeStab', undefined);
      return true;
    }
    const plan = ally && !draft.acted.has(refKey(ally)) ? draft.planned.get(refKey(ally)) : undefined;
    const other = plan?.moveId ? this.catalog.moves.get(plan.moveId) : undefined;
    if (!ally || other?.effect.kind !== 'pledge' || other.id === move.id) return false;
    draft.setField(key, move.id);
    draft.setField(`${key}:turn`, draft.turn);
    draft.reorder = { ref: ally, to: 'next' };
    draft.message('STRINGID_WAITINGFORPARTNERSMOVE', { atk: this.nameOf(draft, userRef), atkSide: userRef.side, atkPartner: this.nameOf(draft, ally) });
    return true;
  }

  /** Golpe/Enfado (2-3 turnos, luego confusión), Alboroto y Rodar (5 turnos). `landed`: ha golpeado a alguien. */
  private afterMove(draft: BattleDraft, userRef: BattlerRef, move: Move, landed = true): void {
    // Canto Arcaico (FORM_CHANGE_BATTLE_AFTER_MOVE) y Tragamisil con Surf o Buceo.
    this.forms.afterMove(draft, userRef, move);
    if (!draft.pokemon(userRef) || draft.pokemon(userRef)!.currentHp === 0) return;
    if (move.secondaryEffects.some((e) => e.kind === 'thrash')) this.rampage(draft, userRef, move, landed);
    if (landed && move.secondaryEffects.some((e) => e.kind === 'uproar') && draft.vol(userRef, 'uproaring') === undefined) this.startUproar(draft, userRef, move);
    if (move.effect.kind === 'rollout') {
      const hits = draft.num(userRef, 'rollout') + 1;
      if (hits >= 5) {
        draft.setVol(userRef, 'rollout', undefined);
        draft.setVol(userRef, 'lockMove', undefined);
      } else {
        draft.setVol(userRef, 'rollout', hits);
        draft.setVol(userRef, 'lockMove', move.id);
      }
    }
    // Corte Furia: cuenta los aciertos seguidos.
    if (move.effect.kind === 'fury_cutter') draft.setVol(userRef, 'furyCutter', Math.min(5, draft.num(userRef, 'furyCutter') + 1));
    else draft.setVol(userRef, 'furyCutter', undefined);
  }

  /**
   * MoveEndRampage: el primer acierto lo encadena dos o tres turnos. Desde la 5.ª generación la cuenta baja al acabar cada
   * golpe, un fallo la corta (menos el último turno) y al final se confunde; antes, todo eso pasa al final del turno.
   */
  private rampage(draft: BattleDraft, ref: BattlerRef, move: Move, landed: boolean): void {
    const locked = draft.vol(ref, 'lockMove') === move.id;
    if (!locked) {
      if (!landed) return;
      draft.setVol(ref, 'lockMove', move.id);
      draft.setVol(ref, 'lockTurns', 2 + this.random.nextInt(2));
      draft.setVol(ref, 'rampage', 1);
    }
    if (gen(this.catalog, 'rampageConfusion') < 5) return;
    const left = draft.num(ref, 'lockTurns') - 1;
    if (left > 0 && landed) draft.setVol(ref, 'lockTurns', left);
    else this.endRampage(draft, ref, left <= 0);
  }

  /** Se acaba Golpe o Enfado y, si toca, se confunde por el cansancio (BattleScript_ConfusionAfterRampage). */
  endRampage(draft: BattleDraft, ref: BattlerRef, tired: boolean): void {
    for (const key of ['lockMove', 'lockTurns', 'rampage']) draft.setVol(ref, key, undefined);
    if (!tired || draft.num(ref, 'confusion') > 0) return;
    draft.setVol(ref, 'confusion', 2 + this.random.nextInt(4));
    draft.addVolatile(ref, 'confusion');
    draft.message('STRINGID_PKMNFATIGUECONFUSION', this.scr(draft, ref));
  }

  /** HandleSetEffectUproar: tres turnos (antes de la 5.ª, de dos a cinco) y, desde la 5.ª, despierta ya a todos (B_UPROAR). */
  private startUproar(draft: BattleDraft, ref: BattlerRef, move: Move): void {
    draft.setVol(ref, 'lockMove', move.id);
    draft.setVol(ref, 'lockTurns', gen(this.catalog, 'uproarTurns') >= 5 ? 3 : this.random.range(2, 5));
    draft.setVol(ref, 'uproaring', 1);
    draft.message('STRINGID_PKMNCAUSEDUPROAR', { eff: this.nameOf(draft, ref), effSide: ref.side });
    if (gen(this.catalog, 'uproar') < 5) return;
    for (const other of draft.activeRefs()) if (draft.pokemon(other)?.status.kind === 'sleep' && this.wokenByUproar(draft, other)) this.wakeInUproar(draft, other);
  }

  /** Lo que se hace el que falla una Patada Salto (B_RECOIL_IF_MISS_DMG): media vida; antes, según el daño que habría hecho. */
  private crash(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): void {
    const generation = gen(this.catalog, 'recoilIfMissDmg');
    const wouldDo = generation >= 5 || generation === 1 ? 0 : this.estimate(draft, userRef, targetRef, move).median;
    const half = Math.floor((draft.pokemon(targetRef)?.stats.hp ?? 0) / 2);
    const own = Math.floor((draft.pokemon(userRef)?.stats.hp ?? 0) / 2);
    this.currentUser = userRef;
    this.indirect(draft, userRef, generation >= 5 ? own : generation >= 3 ? Math.max(half, wouldDo) : generation === 2 ? Math.max(1, Math.floor(wouldDo / 8)) : 1);
    draft.message('kept_going_and_crashed', this.who(draft, userRef));
  }

  /** ¿Su daño no sale de la fórmula, sino que es fijo? */
  private isFixedDamage(move: Move): boolean {
    return ['level_damage', 'ohko', 'fixed_hp_damage', 'fixed_percent_damage', 'psywave', 'endeavor', 'final_gambit', 'reflect_damage'].includes(move.effect.kind);
  }

  /** Condiciones que hacen fallar el movimiento antes de golpear: texto (o true = "¡Pero falló!") o null. */
  private failsBeforeHit(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef | null, move: Move): string | true | null {
    const user = draft.pokemon(userRef)!;
    const b = draft.battler(userRef);
    const target = targetRef ? draft.pokemon(targetRef) : null;
    // BattleScript_MoveBlockedByDynamax.
    if (targetRef && activeGimmick(draft, targetRef) === 'dynamax' && BLOCKED_BY_DYNAMAX.has(move.effect.kind)) return 'STRINGID_MOVEBLOCKEDBYDYNAMAX';
    switch (move.effect.kind) {
      case 'first_turn_only':
        // Sorpresa / Escaramuza: solo el primer turno en el campo.
      case 'mat_block':
        // Y Escudo Tatami.
        return (b?.turnsOnField ?? 0) > 0 ? true : null;
      case 'sucker_punch': {
        // Golpe Bajo: el objetivo tiene que ir a atacar y no haber actuado.
        const plan = targetRef ? draft.planned.get(refKey(targetRef)) : undefined;
        const planned = plan?.moveId ? this.catalog.moves.get(plan.moveId) : undefined;
        return !targetRef || draft.acted.has(refKey(targetRef)) || !planned || planned.category === 'status' ? true : null;
      }
      case 'upper_hand': {
        // Superioridad: el objetivo va a usar ya uno de ataque con prioridad (de 1 a 3).
        const plan = targetRef ? draft.planned.get(refKey(targetRef)) : undefined;
        const planned = plan?.moveId ? this.catalog.moves.get(plan.moveId) : undefined;
        if (!targetRef || !planned || planned.category === 'status' || draft.acted.has(refKey(targetRef))) return true;
        const priority = this.abilities.priorityOf(draft, targetRef, planned);
        return priority >= 1 && priority <= 3 ? null : true;
      }
      case 'poltergeist':
        return target?.heldItemId ? null : true;
      case 'focus_punch':
        return gen(this.catalog, 'focusPunchFailure') < 5 && this.lostFocus(draft, userRef, move) ? 'STRINGID_PKMNLOSTFOCUS' : null;
      case 'beak_blast':
        // Si no se ha calentado al principio del turno (le han obligado con Otra Vez), falla; en Champions, se calienta al obligarlo.
        return draft.num(userRef, 'beakBlast') === 0 && gen(this.catalog, 'moveEffectsBeforeMoves') < CHAMPIONS ? true : null;
      case 'dream_eater':
        if (gen(this.catalog, 'dreamEaterSubstitute') < 5 && targetRef && draft.num(targetRef, 'substitute') > 0) return true;
        return target?.status.kind !== 'sleep' ? true : null;
      case 'snore':
        return user.status.kind !== 'sleep' ? true : null;
      case 'last_resort': {
        // Último Recurso: hay que haber usado ya todos los demás.
        const used = String(draft.vol(userRef, 'usedMoves') ?? '').split(',');
        return user.moves.length < 2 || user.moves.some((m) => m.moveId !== move.id && !used.includes(m.moveId)) ? true : null;
      }
      case 'spit_up':
        return draft.num(userRef, 'stockpile') === 0 ? true : null;
      case 'hit':
        // Humedad: nadie puede usar Explosión ni Autodestrucción.
        if (has(move, 'explosion') || has(move, 'dampBanned')) {
          const damp = draft.activeRefs().find((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0 && this.abilityOf(draft, r) === 'damp');
          if (damp) {
            this.abilities.popup(draft, damp);
            draft.message('STRINGID_PKMNPREVENTSUSAGE', { def: this.nameOf(draft, damp), defSide: damp.side, defAbility: this.abilities.name('damp'), atk: this.nameOf(draft, userRef), atkSide: userRef.side, move: move.name });
            return 'silent';
          }
        }
        return null;
      case 'belch':
        // Eructo: hay que haberse comido una baya en este combate.
        return draft.num(userRef, 'ateBerry') > 0 ? null : true;
      case 'shell_trap':
        return draft.num(userRef, 'shellTrapHit') > 0 ? null : 'STRINGID_SHELLTRAPDIDNTWORK';
      case 'steel_roller':
        return this.terrain(draft) ? null : true;
      case 'hyperspace_fury':
        // Cerco Dimensión: solo Hoopa desatado.
        return String(user.speciesId) === 'hoopa_unbound' ? null : true;
      case 'fail_if_not_arg_type':
        return this.typesOf(user, draft, userRef).includes(String(move.effect.params?.['type'] ?? '') as PokemonType) ? null : true;
      case 'fling': {
        // CanFling: lleva algo que se puede lanzar y quitar, sin Embargo, Torpe ni Zona Mágica.
        const id = user.heldItemId;
        return id && this.items.info(user, gen(this.catalog, 'klutzFlingInteraction') < 5) && (this.catalog.items.get(id)?.flingPower ?? 0) > 0 && this.canMoveItem(userRef, userRef, id, draft) ? null : true;
      }
      case 'natural_gift': {
        return this.items.info(user) && this.catalog.items.get(user.heldItemId ?? '')?.naturalGift ? null : true;
      }
      case 'me_first': {
        const plan = targetRef ? draft.planned.get(refKey(targetRef)) : undefined;
        const planned = plan?.moveId ? this.catalog.moves.get(plan.moveId) : undefined;
        return !targetRef || draft.acted.has(refKey(targetRef)) || !planned || planned.category === 'status' || has(planned, 'meFirstBanned') ? true : null;
      }
      case 'reflect_damage':
        return targetRef ? null : true;
      default:
        return null;
    }
  }

  /** Metrónomo, Sonámbulo, Espejo y Copión: el movimiento que sale (null = falla), o undefined si no llama a ninguno. */
  private callsMove(draft: BattleDraft, userRef: BattlerRef, move: Move): Move | null | undefined {
    const user = draft.pokemon(userRef)!;
    switch (move.effect.kind) {
      case 'metronome': {
        const last = gen(this.catalog, 'metronomeMoves');
        const pool = [...this.catalog.moves.values()].filter((m) => !has(m, 'metronomeBanned') && !m.special && m.id !== move.id && (last >= 9 || (m.generation ?? 1) <= last));
        return pool[this.random.nextInt(Math.max(1, pool.length))] ?? null;
      }
      case 'sleep_talk': {
        if (user.status.kind !== 'sleep') return null;
        const pool = user.moves.map((m) => this.catalog.moves.get(m.moveId)).filter((m): m is Move => !!m && !has(m, 'sleepTalkBanned') && !isTwoTurnMove(m));
        return pool[this.random.nextInt(Math.max(1, pool.length))] ?? null;
      }
      case 'mirror_move': {
        const last = draft.vol(userRef, 'lastHitMove');
        const m = typeof last === 'string' ? this.catalog.moves.get(last) : undefined;
        return m && m.flags.mirrorMove ? m : null;
      }
      case 'assist': {
        // Ayuda: un movimiento al azar de los demás del equipo.
        const pool = draft.parties[userRef.side].filter((p) => p.uid !== user.uid && !p.isEgg).flatMap((p) => p.moves.map((m) => this.catalog.moves.get(m.moveId))).filter((m): m is Move => !!m && !has(m, 'assistBanned'));
        return pool[this.random.nextInt(Math.max(1, pool.length))] ?? null;
      }
      case 'me_first': {
        // Yo Primero: el movimiento que iba a usar el objetivo, con ×1,5.
        const target = this.foesOf(draft, userRef)[0];
        const plan = target ? draft.planned.get(refKey(target)) : undefined;
        const m = plan?.moveId ? this.catalog.moves.get(plan.moveId) : undefined;
        if (m) draft.setVol(userRef, 'meFirst', 1);
        return m ?? null;
      }
      case 'nature_power':
        // GetNaturePowerMove: el del campo o el del sitio; si no hay, Triataque (hasta la 3.ª, Rapidez).
        return this.catalog.moves.get((TERRAIN_NATURE_POWER[this.terrain(draft) ?? ''] ?? this.environment(draft, 'naturePower', 'naturePowerMoves') ?? (gen(this.catalog, 'naturePowerMoves') >= 4 ? 'tri_attack' : 'swift')) as Move['id']) ?? null;
      case 'copycat': {
        const m = draft.lastMoveUsed ? this.catalog.moves.get(draft.lastMoveUsed) : undefined;
        return m && !has(m, 'copycatBanned') ? m : null;
      }
      default:
        return undefined;
    }
  }

  // ----------------------------------------------------------------- daño

  /** Devuelve el daño hecho (sumando todos los golpes). */
  private executeDamaging(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, baseMove: Move, targetsCount: number): number {
    const user = draft.pokemon(userRef);
    if (!user || !draft.pokemon(targetRef)) return 0;
    // Tipo variable: Bola Clima, Poder Oculto…
    const type = this.moveType(draft, userRef, baseMove);
    // Géiser Fotónico y Moluscañón: físico si el Ataque es mayor que el Ataque Especial.
    const category = this.categoryOf(draft, userRef, baseMove);
    // Encadenado: siempre 5; Dado Trucado: 4 o 5; Amor Filial: un segundo golpe de 1/4.
    const loaded = this.items.info(user)?.effect === 'loaded_dice';
    const parentalBond = this.abilityOf(draft, userRef) === 'parental_bond' && !has(baseMove, 'parentalBondBanned') && !baseMove.strikeCount && !baseMove.multiHit && targetsCount === 1 && !this.isFixedDamage(baseMove) && !isTwoTurnMove(baseMove);
    const beaters = baseMove.effect.kind === 'beat_up' ? draft.parties[userRef.side].filter((p) => p.currentHp > 0 && !p.isEgg && (p.status.kind === 'none' || p.uid === user.uid)) : null;
    const strikes = beaters ? beaters.filter((p) => p.status.kind === 'none').length : baseMove.strikeCount ?? (baseMove.multiHit ? ownHits(baseMove, user) ?? (this.abilityOf(draft, userRef) === 'skill_link' ? 5 : loaded ? 4 + this.random.nextInt(2) : multiHitCount(this.random, gen(this.catalog, 'multiHitChance'))) : parentalBond ? 2 : 1);
    let total = 0;
    let hits = 0;
    let lastEffectiveness = 1;
    for (let i = 0; i < strikes; i++) {
      const target = draft.pokemon(targetRef);
      if (!target || target.currentHp === 0 || (draft.pokemon(userRef)?.currentHp ?? 0) === 0) break;
      // Triple Patada / Triple Axel: cada golpe más fuerte y con su propia precisión.
      if (i > 0 && (baseMove.effect.kind === 'triple_kick' || baseMove.effect.kind === 'population_bomb') && !this.hits(draft, userRef, targetRef, baseMove)) break;
      const beater = beaters?.filter((p) => p.status.kind === 'none')[i];
      if (beater && gen(this.catalog, 'beatUp') < 5) {
        // CalcBeatUpDamage: hasta la 4.ª se dice quién pega, con su Ataque y su nivel y sin tipo.
        draft.message('STRINGID_PKMNATTACK', { buff1: beater.nickname ?? this.catalog.species.get(beater.speciesId)?.name ?? '' });
        const raw = Math.floor((this.baseStat(beater, 'attack') * 10 * (Math.floor((beater.level * 2) / 5) + 2)) / this.baseStat(target, 'defense'));
        total += this.dealDamage(draft, targetRef, Math.floor(raw / 50) + 2, 1, false);
        hits++;
        continue;
      }
      // CalcBeatUpPower: el Ataque base del que pega entre 10, más 5.
      const power = beater ? Math.floor(this.baseStat(beater, 'attack') / 10) + 5 : basePowerOf(draft, this.powerContext(draft), userRef, targetRef, baseMove, i);
      if (i > 0 && draft.animated) this.armAnimation(draft, userRef, targetRef, { ...baseMove, power }, i, true);
      // Presente que cura: una cuarta parte de los PS del objetivo.
      if (power === 0 && baseMove.effect.kind === 'present') {
        const t = draft.pokemon(targetRef)!;
        if (t.currentHp === t.stats.hp) draft.message('STRINGID_BUTITFAILED', {});
        else {
          this.heal(draft, targetRef, Math.floor(t.stats.hp / 4));
          draft.message('STRINGID_PKMNREGAINEDHEALTH', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
        }
        return 0;
      }
      // Piel Celeste, Piel Feérica, Piel Helada, Piel Eléctrica, Normalidad, Voz Fluida, Piel Dragón: ×1,2.
      const ate = this.ateBoost(draft, userRef, baseMove);
      const move: Move = { ...baseMove, type, power: Math.max(1, Math.floor((parentalBond && i === 1 ? power / (gen(this.catalog, 'parentalBondDmg') >= 7 ? 4 : 2) : power) * ate)), category };
      this.announceEffectiveness = strikes === 1;
      const result = this.strike(draft, userRef, targetRef, move, targetsCount);
      if (result === null) {
        // Hasta la 4.ª, Demolición rompe las pantallas aunque el objetivo sea inmune.
        const shatter = gen(this.catalog, 'brickBreak') < 5 ? baseMove.secondaryEffects.find((e) => e.kind === 'break_screen') : undefined;
        if (shatter) this.applySecondary(draft, userRef, targetRef, baseMove, shatter, 0);
        // B_CRASH_IF_TARGET_IMMUNE: contra quien es inmune también se estrella.
        if (baseMove.effect.kind === 'recoil_if_miss' && gen(this.catalog, 'crashIfTargetImmune') >= 4) this.crash(draft, userRef, targetRef, baseMove);
        return total;
      }
      total += result.dealt;
      lastEffectiveness = result.effectiveness;
      hits++;
    }
    if (hits > 0 && this.partlyProtected(draft, targetRef, baseMove)) draft.message('STRINGID_COULDNTFULLYPROTECT', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
    if (strikes > 1 || this.announceEffectiveness) this.sayEffectiveness(draft, lastEffectiveness);
    this.announceEffectiveness = false;
    if (strikes > 1) draft.message('STRINGID_HITXTIMES', { buff1: String(hits), buff2: hits === 1 ? '' : 's' });
    // Lanzamiento al vacío: Seguro Fallo y Espray Bucal.
    if (total > 0 && baseMove.flags.sound && this.items.info(draft.pokemon(userRef))?.effect === 'throat_spray' && this.raiseByItem(draft, userRef)('spAttack', 1)) this.items.consume(draft, userRef);

    const move = baseMove;
    const recoilPct = move.effect.kind === 'recoil' ? Number(move.effect.params?.['recoilPercentage'] ?? 25) : 0;
    if (recoilPct > 0 && total > 0 && this.abilityOf(draft, userRef) !== 'rock_head') {
      const lost = this.indirect(draft, userRef, Math.max(1, Math.floor((total * recoilPct) / 100)), true);
      this.trackEvolution(draft, userRef, (c) => (c.kind === 'recoil_damage' ? lost : 0));
      draft.message('hit_with_recoil', this.who(draft, userRef));
    }
    if (move.effect.kind === 'struggle' || move.effect.kind === 'max_hp_50_recoil' || move.effect.kind === 'chloroblast') {
      // Forcejeo: 1/4 de sus PS (redondeando desde la 5.ª); antes de la 4.ª, parte de lo que hace.
      const generation = gen(this.catalog, 'struggleRecoil');
      const own = generation >= 5 ? Math.round(user.stats.hp / 4) : generation === 4 ? Math.floor(user.stats.hp / 4) : Math.floor(total / (generation === 1 ? 2 : 4));
      this.dealDamage(draft, userRef, Math.max(1, move.effect.kind === 'struggle' ? own : Math.floor(user.stats.hp / 2)), 1, false);
      draft.message('hit_with_recoil', this.who(draft, userRef));
    }
    if (move.effect.kind === 'final_gambit') this.dealDamage(draft, userRef, draft.pokemon(userRef)?.currentHp ?? 0, 1, false);
    this.afterDamageEffects(draft, userRef, targetRef, move, total);
    return total;
  }

  /** El Ataque o la Defensa base de una especie. */
  private baseStat(mon: PokemonData, stat: 'attack' | 'defense'): number {
    return this.catalog.species.get(mon.speciesId)?.baseStats[stat] ?? 50;
  }

  /** Todo lo que cuenta en el cálculo de un golpe (lo usan el golpe de verdad y las cuentas de la IA). */
  private damageContext(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move, targetsCount: number, targetTypes: readonly PokemonType[], foresight: boolean): DamageContext {
    const user = draft.pokemon(userRef)!;
    const target = draft.pokemon(targetRef)!;
    const sideConditions = draft.conditions[targetRef.side];
    const sides = this.calcSides(draft, userRef, targetRef, move);
    const crit = noCrits(draft) ? 'never' : this.abilities.critStages(draft, userRef, targetRef);
    return {
      attacker: { pokemon: sides.attacker, types: this.typesOf(user, draft, userRef), stages: sides.attackerStages, abilityId: this.abilityOf(draft, userRef) },
      defender: { pokemon: sides.defender, types: foresight ? targetTypes.filter((t) => t !== 'ghost' || (move.type !== 'normal' && move.type !== 'fighting')) : targetTypes, stages: sides.defenderStages, abilityId: this.abilityOf(draft, targetRef) },
      move,
      // Megasol: sus movimientos salen como si hiciera sol.
      weather: this.abilityOf(draft, userRef) === 'mega_sol' ? 'sun' : this.abilities.weatherFor(draft, targetRef),
      typeChart: this.catalog.typeChart, rules: this.catalog, attackerBaseSpeed: this.catalog.species.get(user.speciesId)?.baseStats.speed ?? 100,
      isDoubleBattle: draft.isDouble,
      targetsCount,
      abilityContext: this.abilityContext(draft, userRef, targetRef, move),
      ...this.teraContext(draft, userRef, move),
      screens: {
        reflect: (sideConditions.reflectTurns > 0 || (sideConditions.auroraVeilTurns ?? 0) > 0) && !move.secondaryEffects.some((e) => e.kind === 'break_screen'),
        lightScreen: (sideConditions.lightScreenTurns > 0 || (sideConditions.auroraVeilTurns ?? 0) > 0) && !move.secondaryEffects.some((e) => e.kind === 'break_screen'),
      },
      extraCritStages: (this.affection(draft, userRef) === 5 ? 2 : 0) + draft.num(userRef, 'bonusCrit') + draft.num(userRef, 'dragonCheer') + (draft.hasVolatile(userRef, 'focus_energy') ? (gen(this.catalog, 'focusEnergyCritRatio') >= 3 ? 2 : 1) : 0) + this.items.critStages(user) + (typeof crit === 'number' ? crit : 0),
      // Siempre crítico (y Aguzar, Ensañamiento); nunca con Conjuro del otro lado ni con Armadura Batalla.
      ...(draft.fieldNum(`luckyChant:${targetRef.side}`) > 0 || crit === 'never' ? { forceCritical: false } : has(move, 'alwaysCriticalHit') || draft.num(userRef, 'laserFocus') > 0 || crit === 'always' ? { forceCritical: true } : {}),
      // Los objetos de elección no cuentan con Dinamax.
      items: { attacker: activeGimmick(draft, userRef) === 'dynamax' && /^choice_/.test(this.items.info(user)?.effect ?? '') ? null : this.items.info(user), defender: this.items.info(target) },
      defenderCanEvolve: (this.catalog.species.get(target.speciesId)?.evolutions.length ?? 0) > 0,
    };
  }

  /** Físico o especial al usarlo: Géiser Fotónico, Moluscañón y los de Teracristal miran la mejor estadística. */
  private categoryOf(draft: BattleDraft, userRef: BattlerRef, move: Move): Move['category'] {
    const kind = move.effect.kind;
    const best = kind === 'photon_geyser' || kind === 'shell_side_arm' || (activeGimmick(draft, userRef) === 'tera' && (kind === 'tera_blast' || (kind === 'tera_starstorm' && String(draft.pokemon(userRef)?.speciesId).startsWith('terapagos'))));
    if (best) return this.bestCategory(draft, userRef);
    // Hasta la 3.ª generación lo dice su tipo.
    return gen(this.catalog, 'physicalSpecialSplit') >= 4 ? move.category : categoryOfType(this.moveType(draft, userRef, move), move.category);
  }

  /**
   * AI_CalcDamage: el daño mínimo, medio y máximo que haría un movimiento ahora, sin usarlo (0 si no le afecta o no puede
   * salir). Trabaja sobre un borrador de usar y tirar: las comprobaciones de las habilidades y los objetos dejan mensajes.
   */
  estimate(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, base: Move, risky = false): MoveEstimate {
    const scratch = new BattleDraft(draft.toState());
    const none = (effectiveness: number): MoveEstimate => ({ min: 0, median: 0, max: 0, effectiveness, resisted: false });
    const user = scratch.pokemon(userRef);
    const target = scratch.pokemon(targetRef);
    if (!user || !target) return none(1);
    const own = this.abilityOf(scratch, userRef);
    this.currentUser = userRef;
    this.moldBreaking = ['mold_breaker', 'teravolt', 'turboblaze'].includes(own) || has(base, 'ignoresTargetAbility');
    const type = this.moveType(scratch, userRef, base);
    const probe: Move = { ...base, type };
    const targetTypes = this.defendingTypes(scratch, targetRef, probe);
    const foresight = scratch.fieldNum('inverse') === 0 && (scratch.num(targetRef, 'foresight') > 0 || this.items.info(target)?.effect === 'ring_target');
    const plain = foresight && (type === 'normal' || type === 'fighting') ? targetTypes.filter((t) => t !== 'ghost') : targetTypes;
    let effectiveness = type === 'mystery' ? 1 : this.catalog.typeChart.effectiveness(type, plain);
    const extraType = this.extraFactor(scratch, userRef, targetRef, probe, targetTypes, effectiveness).type;
    effectiveness *= extraType;
    if (type === 'ground' && base.effect.kind !== 'smack_down' && !this.grounded(scratch, targetRef, true)) return none(0);
    if (effectiveness === 0 || this.abilities.blocksMove(new BattleDraft(draft.toState()), userRef, targetRef, base, type)) return none(0);
    const weather = this.abilities.weather(scratch);
    if ((weather === 'heavy_rain' && type === 'fire') || (weather === 'harsh_sun' && type === 'water')) return none(effectiveness);
    // Los que dependen de lo que haga el otro (Golpe Bajo, Puño Certero…) los juzga la puntuación, no el daño.
    const waits = ['sucker_punch', 'focus_punch', 'shell_trap', 'me_first', 'reflect_damage', 'fling', 'natural_gift'].includes(base.effect.kind);
    if (!waits && this.failsBeforeHit(scratch, userRef, targetRef, base)) return none(effectiveness);
    if (base.effect.kind === 'reflect_damage') return { min: 1, median: 1, max: 1, effectiveness, resisted: false };
    const fixed = this.fixedDamage(scratch, userRef, targetRef, probe, effectiveness);
    if (fixed !== null) return fixed <= 0 ? none(effectiveness) : { min: fixed, median: fixed, max: fixed, effectiveness, resisted: false };
    if (base.effect.kind === 'magnitude') scratch.setVol(userRef, 'rolledPower', 70);
    if (base.effect.kind === 'present') scratch.setVol(userRef, 'rolledPower', 80);
    const ate = this.ateBoost(scratch, userRef, base);
    const category = this.categoryOf(scratch, userRef, base);
    const targetsCount = this.targetsOf(scratch, userRef, base, targetRef).length;
    const hit = (index: number, roll: number, berry: boolean): { damage: number; resisted: boolean } => {
      const power = basePowerOf(scratch, this.powerContext(scratch), userRef, targetRef, base, index);
      const move: Move = { ...base, type, category, power: Math.max(1, Math.floor(power * ate)) };
      const context = this.damageContext(scratch, userRef, targetRef, move, targetsCount, targetTypes, foresight);
      const crit = context.forceCritical === true || (risky && context.forceCritical === undefined && move.criticalHitStage + (context.extraCritStages ?? 0) >= 2);
      const items = berry || !context.items ? context.items : { ...context.items, defender: null };
      const result = this.damage.calculate({ ...context, ...(items ? { items } : {}), forceCritical: crit, fixedRoll: roll }, this.random);
      if (result.immune) return { damage: 0, resisted: false };
      const extra = this.extraFactor(scratch, userRef, targetRef, move, targetTypes, result.effectiveness);
      return { damage: Math.max(1, Math.floor(result.damage * extra.type * extra.other)), resisted: result.resistBerryUsed === true };
    };
    const bond = own === 'parental_bond' && !has(base, 'parentalBondBanned') && !base.strikeCount && !base.multiHit && targetsCount === 1 && !isTwoTurnMove(base);
    const loaded = this.items.info(user)?.effect === 'loaded_dice';
    const strikes = (roll: number): number => base.strikeCount ?? (base.multiHit ? ownHits(base, user) ?? (own === 'skill_link' ? 5 : roll === 85 ? (loaded ? 4 : 2) : roll === 100 ? 5 : loaded ? 4 : 3) : 1);
    let resisted = false;
    const total = (roll: number): number => {
      let sum = 0;
      const n = strikes(roll);
      for (let i = 0; i < n; i++) {
        const one = hit(base.effect.kind === 'triple_kick' ? i : 0, roll, i === 0);
        let damage = one.damage;
        if (one.resisted) {
          // AI_DAMAGES_THROUGH_BERRIES: si aun con la baya caería en dos golpes, cuenta como si no la llevara.
          resisted = true;
          const whole = hit(0, roll, false).damage;
          if (damage + whole >= target.currentHp) damage = whole;
        }
        sum += damage;
      }
      return bond ? sum + Math.floor(sum / (gen(this.catalog, 'parentalBondDmg') >= 7 ? 4 : 2)) : sum;
    };
    return { min: total(85), median: total(92), max: total(100), effectiveness, resisted };
  }

  /**
   * ¿Serviría de algo usar ese movimiento de estado ahora? Lo prueba en un borrador de usar y tirar, acertando siempre:
   * falso si falla, no afecta o no cambia nada.
   */
  wouldWork(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): boolean {
    const scratch = new BattleDraft(draft.toState());
    if (move.effect.kind !== 'lock_on') scratch.setVol(userRef, 'lockOn', 1);
    scratch.setVol(userRef, 'charging', undefined);
    this.execute(scratch, userRef, STRUGGLE_SLOT, targetRef, move);
    // La habilidad del objetivo se lo queda (Pararrayos, Absorbe Agua…): pasa algo, pero no lo que se quería.
    if (userRef.side !== targetRef.side && this.abilities.blocksMove(new BattleDraft(draft.toState()), userRef, targetRef, move, this.moveType(draft, userRef, move))) return false;
    const did = scratch.events.some((e) => PROBE_EFFECTS.has(e.type));
    const failed = scratch.num(userRef, 'lastFailed') > 0 || scratch.events.some((e) => e.type === 'battle.message' && PROBE_FAILURES.has(e.key));
    return did || !failed;
  }

  /** ¿Podría recibir ese estado de ese movimiento? (tipo, habilidad, Velo Sagrado, Sustituto, el clima, el campo…). */
  canInflict(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, kind: MajorStatusKind, move: Move): boolean {
    const scratch = new BattleDraft(draft.toState());
    const self = refKey(userRef) === refKey(targetRef);
    if (!self && targetRef.side !== userRef.side && scratch.conditions[targetRef.side].safeguardTurns > 0) return false;
    if (!self && scratch.num(targetRef, 'substitute') > 0 && !this.passesSubstitute(scratch, userRef, move)) return false;
    this.currentUser = userRef;
    this.moldBreaking = false;
    return this.tryStatus(scratch, targetRef, kind, move, false);
  }

  /** Lo que cambiaría de verdad una estadística (0 si está protegida o al tope). */
  stageChange(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, stat: BattleStat, amount: number): number {
    const scratch = new BattleDraft(draft.toState());
    if (userRef.side !== targetRef.side && amount < 0 && (scratch.conditions[targetRef.side].mistTurns > 0 || scratch.num(targetRef, 'substitute') > 0)) return 0;
    const before = scratch.battler(targetRef)?.stages[stat] ?? 0;
    this.currentUser = userRef;
    this.moldBreaking = false;
    this.changeStatBy(scratch, targetRef, stat, amount, userRef);
    return (scratch.battler(targetRef)?.stages[stat] ?? 0) - before;
  }

  /** Probabilidad de acertar (0-100), sin tirar: CalcMoveAccuracy para la IA. */
  accuracyOf(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): number {
    return this.hitChance(new BattleDraft(draft.toState()), userRef, targetRef, move);
  }

  /**
   * Los tipos que cuentan al recibir un golpe: sin Volador con Ráfaga Delta si el golpe era supereficaz contra él, y sin
   * Volador para los de Tierra si está en el suelo (Gravedad, Arraigo, Antiaéreo…) o si es Mil Flechas. Con Bola Férrea
   * como única causa, los de Tierra le hacen daño normal (B_IRON_BALL Gen 5+).
   */
  private defendingTypes(draft: BattleDraft, targetRef: BattlerRef, move: Move): readonly PokemonType[] {
    const target = draft.pokemon(targetRef)!;
    const types = this.typesOf(target, draft, targetRef);
    if (!types.includes('flying')) return types;
    const rest = types.filter((t) => t !== 'flying');
    if (this.weakenedByWinds(draft, targetRef, move)) return rest;
    if (move.type !== 'ground' || draft.fieldNum('inverse') > 0) return types;
    const grounded = this.grounded(draft, targetRef);
    if (grounded && this.items.info(target)?.effect === 'iron_ball' && draft.fieldNum('gravity') === 0 && draft.num(targetRef, 'smackedDown') === 0 && draft.num(targetRef, 'ingrain') === 0) return gen(this.catalog, 'ironBall') >= 5 ? [] : rest;
    return grounded || has(move, 'ignoreTypeIfFlyingAndUngrounded') ? rest : types;
  }

  /** B_WEATHER_STRONG_WINDS debilita los golpes supereficaces contra el tipo Volador. */
  private weakenedByWinds(draft: BattleDraft, targetRef: BattlerRef, move: Move): boolean {
    const target = draft.pokemon(targetRef);
    return !!target && this.abilities.weather(draft) === 'strong_winds' && this.typesOf(target, draft, targetRef).includes('flying') && this.catalog.typeChart.effectiveness(move.type, ['flying']) > 1;
  }

  /** El próximo golpe dice él mismo si es muy eficaz (movimientos de un golpe). */
  private announceEffectiveness = false;

  /** El mensaje de «es muy eficaz» o «no es muy eficaz». */
  private sayEffectiveness(draft: BattleDraft, effectiveness: number): void {
    if (effectiveness > 1) draft.message('super_effective');
    else if (effectiveness > 0 && effectiveness < 1) draft.message('not_very_effective');
  }

  /** Un golpe: daño (con Sustituto, Banda Focus…), crítico y efectos secundarios. null si no afecta. */
  private strike(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move, targetsCount: number): { dealt: number; effectiveness: number } | null {
    const user = draft.pokemon(userRef)!;
    const target = draft.pokemon(targetRef)!;
    // Ráfaga Delta: lo que es supereficaz contra Volador pasa a ser normal contra ese tipo.
    const targetTypes = this.defendingTypes(draft, targetRef, move);
    // Profecía / Detector: los Fantasma reciben Normal y Lucha.
    // Diana: el que la lleva pierde sus inmunidades de tipo (como con Profecía).
    const foresight = draft.fieldNum('inverse') === 0 && (draft.num(targetRef, 'foresight') > 0 || this.items.info(target)?.effect === 'ring_target');
    let effectiveness = this.catalog.typeChart.effectiveness(move.type, foresight && (move.type === 'normal' || move.type === 'fighting') ? targetTypes.filter((t) => t !== 'ghost') : targetTypes);
    if (move.type === 'mystery') effectiveness = 1;
    this.noticeIllusion(draft, targetRef, move, effectiveness);
    // Lo que pueden comentar los entrenadores: un movimiento del tipo de quien lo usa.
    if (this.typesOf(user, draft, userRef).includes(move.type)) noteHit(draft, userRef, targetRef, 'stab_move');

    let amount = 0;
    let critical = false;
    const fixed = this.fixedDamage(draft, userRef, targetRef, move, effectiveness);
    if (fixed !== null) {
      if (fixed < 0) return this.immune(draft, targetRef, userRef), null;
      amount = fixed;
      effectiveness = 1;
    } else {
      // Espectro Ladrón: se queda con las subidas del objetivo antes de golpear.
      if (move.secondaryEffects.some((e) => e.kind === 'steal_stats')) this.stealStats(draft, userRef, targetRef);
      const result = this.damage.calculate(this.damageContext(draft, userRef, targetRef, move, targetsCount, targetTypes, foresight), this.random);
      if (result.immune) return this.immune(draft, targetRef, userRef), null;
      // La gema se gasta antes del golpe ("La gema potenció el ataque de X") y la baya que lo reduce, al recibirlo.
      if (result.gemUsed) {
        draft.anim(userRef, 'held_item');
        draft.message('STRINGID_GEMACTIVATES', { ...this.scr(draft, userRef), item: this.items.info(user)?.item.name ?? '' });
        // Simbiosis pasa el suyo después del golpe; hasta la 6.ª, antes, y ya cuenta (B_SYMBIOSIS_GEMS).
        const late = gen(this.catalog, 'symbiosisGems') >= 7;
        const boost = 1 + (this.items.info(user)?.param ?? 0) / 100;
        this.items.consume(draft, userRef, late);
        if (!late && draft.pokemon(userRef)?.heldItemId) amount = Math.floor(this.damage.calculate(this.damageContext(draft, userRef, targetRef, move, targetsCount, targetTypes, foresight), this.random).damage * boost);
      }
      if (result.resistBerryUsed) {
        draft.message('STRINGID_BERRYDMGREDUCES', { ...this.scr(draft, targetRef), item: this.items.info(target)?.item.name ?? '' });
        this.items.consume(draft, targetRef);
      }
      amount ||= result.damage;
      critical = result.critical;
      effectiveness = move.type === 'mystery' ? 1 : result.effectiveness;
      // Liofilización, Plancha Voladora, Alquitranazo, Colisión, Asalto Espadón: factores que no lleva el cálculo.
      const extra = this.extraFactor(draft, userRef, targetRef, move, targetTypes, effectiveness);
      if (extra.type === 0) return this.immune(draft, targetRef, userRef), null;
      amount = Math.max(1, Math.floor(amount * extra.type * extra.other));
      effectiveness *= extra.type;
      if (draft.num(userRef, 'laserFocus') > 0) draft.setVol(userRef, 'laserFocus', undefined);
    }

    // Sustituto: recibe el golpe en lugar del Pokémon.
    const sub = draft.num(targetRef, 'substitute');
    if (sub > 0 && targetRef !== userRef && !this.passesSubstitute(draft, userRef, move)) {
      const taken = Math.min(sub, amount);
      draft.message('STRINGID_SUBSTITUTEDAMAGED', this.scr(draft, targetRef));
      if (sub - taken <= 0) {
        draft.setVol(targetRef, 'substitute', undefined);
        draft.emit({ type: 'battle.substitute', battleId: draft.id, at: targetRef, active: false });
        draft.message('STRINGID_PKMNSUBSTITUTEFADED', this.scr(draft, targetRef));
      } else draft.setVol(targetRef, 'substitute', sub - taken);
      if (critical) draft.message('critical_hit');
      return { dealt: taken, effectiveness };
    }

    // DoesBattlerNegateDamage: Disfraz y Cara de Hielo no reciben el daño; cambian de forma.
    if (targetRef.side !== userRef.side && this.forms.negatesDamage(draft, targetRef, move)) {
      if (critical) draft.message('critical_hit');
      this.forms.onHit(draft, userRef, targetRef, move);
      return { dealt: 0, effectiveness };
    }
    if (move.effect.kind === 'false_swipe') amount = Math.min(amount, target.currentHp - 1);
    // Aguante: se queda con 1 PS.
    if (draft.num(targetRef, 'enduring') > 0 && amount >= target.currentHp) {
      amount = target.currentHp - 1;
      draft.message('STRINGID_PKMNENDUREDHIT', this.scr(draft, targetRef));
    }
    // Robustez: con los PS al máximo aguanta con 1.
    if (this.abilityOf(draft, targetRef) === 'sturdy' && gen(this.catalog, 'sturdy') >= 5 && target.currentHp === target.stats.hp && amount >= target.currentHp && target.currentHp > 1) {
      amount = target.currentHp - 1;
      this.abilities.popup(draft, targetRef);
      draft.message('STRINGID_ENDUREDSTURDY', { def: this.nameOf(draft, targetRef), defSide: targetRef.side, defAbility: this.abilities.name('sturdy') });
    }
    // Cinta Focus / Banda Focus: aguanta con 1 PS.
    amount = this.items.endure(draft, targetRef, amount, () => this.scr(draft, targetRef));
    // Afecto: aguanta con 1 PS un 10, 15 o 20 % de las veces "para que no te pongas triste".
    if (amount >= target.currentHp && target.currentHp > 1) {
      const chance = [0, 0, 0, 10, 15, 20][this.affection(draft, targetRef)] ?? 0;
      if (chance > 0 && this.random.nextInt(100) < chance) {
        amount = target.currentHp - 1;
        draft.anim(targetRef, 'affection');
        draft.message('STRINGID_BATTLERTOUGHEDITOUT', this.scr(draft, targetRef));
      }
    }
    const hpBefore = target.currentHp;
    const dealt = this.dealDamage(draft, targetRef, amount, effectiveness, critical);
    if (critical) noteHit(draft, userRef, targetRef, 'critical_hit');
    if (effectiveness > 1) noteHit(draft, userRef, targetRef, 'super_effective_hit');
    if (critical) draft.message('critical_hit');
    // gPartyCriticalHits: los críticos de cada uno del jugador en este combate (también en los combates con compañero).
    if (critical && userRef.side === 'player') draft.setField(`crits:${user.uid}`, draft.fieldNum(`crits:${user.uid}`) + 1);
    // resultmessage va antes que los efectos secundarios (setadditionaleffects); con varios golpes, al acabar todos.
    if (this.announceEffectiveness) this.sayEffectiveness(draft, effectiveness);
    this.announceEffectiveness = false;
    if (move.effect.kind === 'ohko' && dealt > 0) draft.message('one_hit_ko');
    // Rencor: si cae, el movimiento que lo ha debilitado se queda sin PP.
    if ((draft.pokemon(targetRef)?.currentHp ?? 1) === 0 && draft.num(targetRef, 'grudge') > 0 && targetRef.side !== userRef.side) {
      const attacker = draft.pokemon(userRef);
      if (attacker) {
        draft.updatePokemon(userRef.side, attacker.uid, { moves: attacker.moves.map((m) => (m.moveId === move.id ? { ...m, pp: 0 } : m)) });
        draft.message('STRINGID_PKMNLOSTPPGRUDGE', { atk: this.nameOf(draft, userRef), atkSide: userRef.side, buff1: move.name });
      }
    }
    // Furia: cada golpe sube el Ataque.
    if (dealt > 0 && draft.num(targetRef, 'rage') > 0 && (draft.pokemon(targetRef)?.currentHp ?? 0) > 0) {
      draft.message('STRINGID_PKMNRAGEBUILDING', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
      this.changeStat(draft, targetRef, 'attack', 1);
    }
    // Ira Puño: cuenta los golpes recibidos (en todo el combate).
    if (dealt > 0) draft.setField(`rageFist:${target.uid}`, Math.min(6, draft.fieldNum(`rageFist:${target.uid}`) + 1));
    // Trampa Coraza se activa con un golpe físico; Pico Cañón quema al que lo toca mientras se calienta.
    if (dealt > 0 && move.category === 'physical' && targetRef.side !== userRef.side) draft.setVol(targetRef, 'shellTrapHit', 1);
    if (dealt > 0 && draft.num(targetRef, 'beakBlast') > 0 && this.makesContact(draft, userRef, move)) this.tryStatus(draft, userRef, 'burn', move, false, targetRef);
    // Mismo Destino: si cae, se lleva al atacante.
    if ((draft.pokemon(targetRef)?.currentHp ?? 1) === 0 && draft.num(targetRef, 'destinyBond') > 0 && activeGimmick(draft, userRef) !== 'dynamax' && targetRef.side !== userRef.side && (draft.pokemon(userRef)?.currentHp ?? 0) > 0) {
      draft.message('STRINGID_PKMNTOOKFOE', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
      this.dealDamage(draft, userRef, draft.pokemon(userRef)?.currentHp ?? 0, 1, false);
    }
    // Lo que el objetivo recuerda del golpe (Contraataque, Manto Espejo, Desquite, Represalia, Espejo).
    draft.setVol(targetRef, 'hitThisTurn', 1);
    // B_COUNTER_MIRROR_COAT_ALLY: lo que hace un aliado no cuenta para devolverlo.
    const friendly = targetRef.side === userRef.side && gen(this.catalog, 'counterMirrorCoatAlly') >= 5;
    if (!friendly) draft.setVol(targetRef, 'lastHitBy', refKey(userRef));
    draft.setVol(targetRef, 'lastHitMove', move.id);
    draft.setVol(targetRef, 'lastHitType', move.type);
    const physicalHit = move.category === 'physical' || (move.effect.kind === 'hidden_power' && gen(this.catalog, 'hiddenPowerCounter') < 4);
    if (!friendly) draft.setVol(targetRef, physicalHit ? 'physicalTaken' : 'specialTaken', dealt);
    // Venganza (Bide) acumula.
    if (draft.vol(targetRef, 'bide') !== undefined) draft.setVol(targetRef, 'bideDamage', draft.num(targetRef, 'bideDamage') + dealt);
    // Despertar: un golpe no despierta, pero Furia Dragón… (sin efecto). Congelado: los de fuego descongelan.
    // B_HIT_THAW: desde la 6.ª, también los que descongelan al que los usa (Escaldar); en las dos primeras, los que queman.
    const thawing = gen(this.catalog, 'hitThaw');
    const melts = thawing < 3 ? move.secondaryEffects.some((x) => x.kind === 'burn') : move.type === 'fire' || (thawing >= 6 && has(move, 'thawsUser'));
    if (melts && draft.pokemon(targetRef)?.status.kind === 'freeze' && dealt > 0) {
      draft.updatePokemon(targetRef.side, target.uid, { status: { kind: 'none' } });
      draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: targetRef, status: 'freeze' });
      draft.message('thawed', this.who(draft, targetRef));
    }

    // Potencia Bruta: sin efectos secundarios (los que dependen de la suerte); Capa Furtiva los evita en quien la lleva.
    const sheerForce = this.abilityOf(draft, userRef) === 'sheer_force';
    const cloak = this.items.info(draft.pokemon(targetRef))?.effect === 'covert_cloak';
    for (const effect of move.secondaryEffects) {
      if (effect.params?.['onChargeTurnOnly'] === true) continue;
      if (move.effect.kind === 'rapid_spin' && effect.kind === 'stat_plus' && gen(this.catalog, 'speedBuffingRapidSpin') < 8) continue;
      const chanceBased = effect.chance !== null && effect.chance < 100;
      if (sheerForce && (chanceBased || effect.params?.['sheerForceOverride'] === true)) continue;
      if ((cloak || spared(draft, targetRef.side)) && chanceBased && effect.params?.['self'] !== true) continue;
      this.applySecondary(draft, userRef, targetRef, move, effect, dealt);
    }
    // Hedor: 10 % de hacer retroceder.
    if (dealt > 0 && this.abilityOf(draft, userRef) === 'stench' && !move.secondaryEffects.some((e) => e.kind === 'flinch') && (draft.pokemon(targetRef)?.currentHp ?? 0) > 0 && !draft.acted.has(refKey(targetRef)) && this.random.nextInt(10) === 0) draft.addVolatile(targetRef, 'flinch');
    // Habilidades del que recibe el golpe (y del atacante) y al debilitarlo.
    this.abilities.afterHit(draft, userRef, targetRef, move, move.type, dealt, critical, hpBefore);
    // Un golpe que le llega deshace su Ilusión, aunque lo tumbe.
    if (dealt > 0) dropIllusion(draft, this, targetRef);
    this.mentalHerb(draft, userRef);
    if (dealt > 0 && (draft.pokemon(targetRef)?.currentHp ?? 1) === 0) {
      this.trackEvolution(draft, userRef, (c) => (c.kind === 'defeat_with_item' && String(target.speciesId) === c.speciesId && target.heldItemId === c.itemId ? 1 : 0));
      this.abilities.onKnockOut(draft, userRef);
    }
    // ABILITYEFFECT_FORM_CHANGE_ON_HIT: Tragamisil escupe su presa al que le golpea.
    if (dealt > 0 && (draft.pokemon(targetRef)?.currentHp ?? 0) > 0) this.forms.onHit(draft, userRef, targetRef, move);
    // Globo Helio: estalla al recibir un golpe. Tarjeta Roja y Botón Escape.
    if (dealt > 0) this.hitItems(draft, userRef, targetRef, this.sheerForceStops(draft, userRef, move));
    // Roca del Rey: a veces hace retroceder (si el objetivo aún no ha actuado).
    if (dealt > 0 && (draft.pokemon(targetRef)?.currentHp ?? 0) > 0 && !draft.acted.has(refKey(targetRef)) && !has(move, 'ignoresKingsRock') && this.abilityOf(draft, userRef) !== 'stench' && this.items.flinches(user, (this.abilityOf(draft, userRef) === 'serene_grace' && gen(this.catalog, 'sereneGraceBoost') >= 5) || draft.fieldNum(`rainbow:${userRef.side}`) > 0 ? 2 : 1)) draft.addVolatile(targetRef, 'flinch');
    // Objetos del que recibe el golpe y sus bayas de PS.
    if (dealt > 0) {
      this.items.onHit(draft, targetRef, move, effectiveness, {
        hurtAttacker: (n) => this.indirect(draft, userRef, n),
        heal: (n) => this.heal(draft, targetRef, n, false, true),
        raise: this.raiseByItem(draft, targetRef),
        who: () => this.scr(draft, targetRef),
        attackerWho: () => this.scr(draft, userRef),
        attackerMaxHp: user.stats.hp,
      });
      this.checkBerries(draft, targetRef);
    }
    return { dealt, effectiveness };
  }

  /** ¿Pasa por encima del sustituto? Los de sonido, los que lo dicen y, desde la 6.ª generación, los de quien tiene Allanamiento. */
  private passesSubstitute(draft: BattleDraft, userRef: BattlerRef, move: Move): boolean {
    return has(move, 'ignoresSubstitute') || move.flags.sound || (this.abilityOf(draft, userRef) === 'infiltrator' && move.effect.kind !== 'transform' && gen(this.catalog, 'infiltratorSubstitute') >= 6);
  }

  /** TryUpdateEvolutionTracker: suma a la cuenta de su evolución lo que diga `amount` para cada condición (solo los del jugador). */
  private trackEvolution(draft: BattleDraft, ref: BattlerRef, amount: (c: EvolutionCondition) => number): void {
    const mon = draft.pokemon(ref);
    if (!mon || ref.side !== 'player' || draft.num(ref, 'transformed') > 0) return;
    const conditions = (this.catalog.species.get(mon.speciesId)?.evolutions ?? []).flatMap((e) => e.conditions ?? []);
    const n = Math.max(0, ...conditions.map(amount));
    if (n > 0) draft.updatePokemon(ref.side, mon.uid, { evolutionTracker: Math.min(999, (mon.evolutionTracker ?? 0) + n) });
  }

  /** Daño fijo (Bomba Sónica, Movimiento Sísmico, Superdiente, Psicoonda, Esfuerzo…): cantidad, -1 inmune o null. */
  private fixedDamage(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move, effectiveness: number): number | null {
    const user = draft.pokemon(userRef)!;
    const target = draft.pokemon(targetRef)!;
    // En la 1.ª generación el daño fijo no miraba los tipos.
    if (gen(this.catalog, 'fixedDmgIgnoresType') === 1) effectiveness = 1;
    switch (move.effect.kind) {
      case 'level_damage':
        return effectiveness === 0 ? -1 : user.level;
      case 'fixed_hp_damage':
        return effectiveness === 0 ? -1 : Number(move.effect.params?.['fixedDamage'] ?? 20);
      case 'fixed_percent_damage':
        return effectiveness === 0 ? -1 : Math.max(1, Math.floor((target.currentHp * Number(move.effect.params?.['damagePercentage'] ?? 50)) / 100));
      case 'psywave':
        // Generación 5+: nivel × (50-150) / 100.
        if (effectiveness === 0) return -1;
        if (gen(this.catalog, 'psywaveDmg') < 3) return Math.max(1, this.random.nextInt(user.level + Math.floor(user.level / 2) + 1));
        return Math.max(1, Math.floor((user.level * (50 + (gen(this.catalog, 'psywaveDmg') >= 5 ? this.random.nextInt(101) : this.random.nextInt(11) * 10))) / 100));
      case 'endeavor':
        return effectiveness === 0 || target.currentHp <= user.currentHp ? -1 : target.currentHp - user.currentHp;
      case 'final_gambit':
        return effectiveness === 0 ? -1 : user.currentHp;
      case 'ohko':
        if (this.abilityOf(draft, targetRef) === 'sturdy') {
          this.abilities.popup(draft, targetRef);
          return -1;
        }
        if (effectiveness === 0 || target.level > user.level) return -1;
        // Frío Polar no afecta a los de tipo Hielo.
        if (has(move, 'noAffectOnSameTypeTarget') && gen(this.catalog, 'sheerColdImmunity') >= 7 && this.typesOf(target, draft, targetRef).includes(move.type)) return -1;
        return target.currentHp;
      case 'reflect_damage': {
        const percent = Number(move.effect.params?.['reflectDamage.damagePercent'] ?? 200);
        const cats = String(move.effect.params?.['reflectDamage.damageCategories'] ?? '');
        const physical = cats.includes('PHYSICAL') ? draft.num(userRef, 'physicalTaken') : 0;
        const special = cats.includes('SPECIAL') ? draft.num(userRef, 'specialTaken') : 0;
        const taken = Math.max(physical, special);
        return taken > 0 && effectiveness !== 0 ? Math.floor((taken * percent) / 100) : -1;
      }
      default:
        return null;
    }
  }

  /**
   * GetLostItemState: apunta lo que se quitan en un combate contra un entrenador, para que al acabar cada uno tenga lo suyo: lo que
   * le quitan al jugador vuelve y, desde la 5.ª, lo que él roba se devuelve (B_RETURN_STOLEN_NPC_ITEMS).
   */
  private lentItem(draft: BattleDraft, thiefRef: BattlerRef | null, thief: PokemonData | null, fromRef: BattlerRef, from: PokemonData): void {
    if (draft.kind !== 'trainer' || !from.heldItemId) return;
    if (fromRef.side === 'player' && draft.field[`borrowed:${from.uid}`] !== String(from.heldItemId) && draft.field[`lost:${from.uid}`] === undefined) draft.setField(`lost:${from.uid}`, String(from.heldItemId));
    if (thiefRef?.side === 'player' && thief && fromRef.side === 'opponent' && gen(this.catalog, 'returnStolenNpcItems') >= 5) draft.setField(`borrowed:${thief.uid}`, String(from.heldItemId));
  }

  /** Truco contra el rival: cada uno se queda con lo del otro solo hasta que acabe el combate. */
  private swappedItems(draft: BattleDraft, userRef: BattlerRef, user: PokemonData, targetRef: BattlerRef, target: PokemonData): void {
    this.lentItem(draft, userRef, user, targetRef, target);
    this.lentItem(draft, targetRef, target, userRef, user);
  }

  /** GetChargingSetUpScript: Puño Certero avisa, Pico Cañón se calienta y Trampa Coraza se prepara antes de que nadie actúe. */
  chargeUp(draft: BattleDraft, ref: BattlerRef, move: Move): void {
    // Hasta la 4.ª, el que va a vaguear por Ausente no se prepara.
    if (gen(this.catalog, 'truant') < 5 && this.abilityOf(draft, ref) === 'truant' && draft.num(ref, 'truant') > 0) return;
    const setup = ({ focus_punch: ['focus_punch', 'STRINGID_PKMNTIGHTENINGFOCUS'], beak_blast: ['beak_blast', 'STRINGID_HEATUPBEAK'], shell_trap: ['shell_trap', 'STRINGID_PREPARESHELLTRAP'] } as const)[move.effect.kind as 'focus_punch'];
    if (!setup || draft.num(ref, 'chargedUp') > 0) return;
    draft.setVol(ref, 'chargedUp', 1);
    if (move.effect.kind === 'beak_blast') draft.setVol(ref, 'beakBlast', 1);
    draft.anim(ref, setup[0]);
    draft.message(setup[1], this.scr(draft, ref));
  }

  /** Efectos tras golpear (Giro Rápido, Ladrón, Desarme, Corte Vil…). */
  private afterDamageEffects(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move, dealt: number): void {
    const user = draft.pokemon(userRef);
    const target = draft.pokemon(targetRef);
    if (!user || dealt <= 0) return;
    // B_FAINT_MOVE_EFFECT_TIMING: hasta la 9.ª, si ha caído al golpear (Piel Tosca, Casco Dentado…), estos ya no hacen nada.
    if (user.currentHp === 0 && gen(this.catalog, 'faintMoveEffectTiming') < CHAMPIONS && ['rapid_spin', 'steal_item', 'knock_off', 'ice_spinner'].includes(move.effect.kind)) return;
    switch (move.effect.kind) {
      case 'rapid_spin': {
        // Quita Atadura, Drenadoras y las trampas de su lado; generación 8+: +1 Velocidad.
        this.clearWrap(draft, userRef);
        draft.setVol(userRef, 'leechSeedBy', undefined);
        const c = draft.conditions[userRef.side];
        if (c.spikesLayers) draft.message('STRINGID_PKMNBLEWAWAYSPIKES', this.scr(draft, userRef));
        if (c.toxicSpikesLayers) draft.message('STRINGID_PKMNBLEWAWAYTOXICSPIKES', this.scr(draft, userRef));
        if (c.stealthRock) draft.message('STRINGID_PKMNBLEWAWAYSTEALTHROCK', this.scr(draft, userRef));
        if (c.stickyWeb) draft.message('STRINGID_PKMNBLEWAWAYSTICKYWEB', this.scr(draft, userRef));
        if (c.steelsurge) draft.message('STRINGID_PKMNBLEWAWAYSHARPSTEEL', this.scr(draft, userRef));
        draft.conditions[userRef.side] = { ...c, spikesLayers: 0, toxicSpikesLayers: 0, stealthRock: false, stickyWeb: false, steelsurge: false };
        return;
      }
      case 'steal_item': {
        // Ladrón / Antojo: se queda el objeto si no lleva ninguno.
        if (!target || user.heldItemId || !target.heldItemId || draft.num(targetRef, 'substitute') > 0 || this.abilityOf(draft, targetRef) === 'sticky_hold' || !this.canMoveItem(userRef, targetRef, target.heldItemId, draft)) return;
        const item = this.catalog.items.get(target.heldItemId);
        // B_STEAL_WILD_ITEMS (9.ª generación): lo robado a un salvaje va a la mochila al acabar el combate.
        if (draft.kind === 'wild' && userRef.side === 'player' && gen(this.catalog, 'stealWildItems') >= 9) draft.setField('stolenItems', [draft.field['stolenItems'], target.heldItemId].filter(Boolean).join(','));
        else draft.updatePokemon(userRef.side, user.uid, { heldItemId: target.heldItemId });
        draft.updatePokemon(targetRef.side, target.uid, { heldItemId: null });
        this.lentItem(draft, userRef, user, targetRef, target);
        draft.anim(userRef, 'item_steal', { from: targetRef });
        draft.message('STRINGID_PKMNSTOLEITEM', { atk: this.nameOf(draft, userRef), atkSide: userRef.side, buff2: this.nameOf(draft, targetRef), item: item?.name ?? '' });
        return;
      }
      case 'knock_off': {
        const removal = gen(this.catalog, 'knockOffRemoval');
        // En Champions solo importa que quien lo lleva no lo necesite para su forma. Un salvaje no se lo quita al jugador.
        if (!target || !target.heldItemId || this.abilityOf(draft, targetRef) === 'sticky_hold' || !this.canMoveItem(removal >= CHAMPIONS ? targetRef : userRef, targetRef, target.heldItemId, draft)) return;
        if (removal >= 5 && targetRef.side === 'player' && draft.kind === 'wild') return;
        const item = this.catalog.items.get(target.heldItemId);
        // Hasta la 4.ª no lo pierde: se queda sin poder usarlo (ni llevar otro) hasta el final del combate.
        if (removal < 5) draft.setField(`knockedOff:${targetRef.side}:${target.uid}`, String(target.heldItemId));
        else this.lentItem(draft, null, null, targetRef, target);
        draft.updatePokemon(targetRef.side, target.uid, { heldItemId: null });
        draft.anim(targetRef, 'item_knockoff', { item: String(target.heldItemId) });
        draft.message('STRINGID_PKMNKNOCKEDOFF', { ...this.pair(draft, userRef, targetRef), item: item?.name ?? '' });
        return;
      }
      case 'smack_down':
        if (target && target.currentHp > 0) {
          draft.setVol(targetRef, 'smackedDown', 1);
          draft.setVol(targetRef, 'telekinesis', undefined);
        }
        return;
      case 'ceaseless_edge': {
        // Tajo Inmisericorde: Púas; Hachazo Pétreo: Trampa Rocas, en el lado del objetivo. Solo si quien golpea sigue en pie.
        if (user.currentHp === 0) return;
        const c = draft.conditions[targetRef.side];
        if (c.spikesLayers < 3) {
          draft.conditions[targetRef.side] = { ...c, spikesLayers: c.spikesLayers + 1 };
          draft.message('STRINGID_SPIKESSCATTERED', { def: '', defSide: targetRef.side });
        }
        return;
      }
      case 'stone_axe':
        if (user.currentHp > 0 && !draft.conditions[targetRef.side].stealthRock) {
          draft.conditions[targetRef.side] = { ...draft.conditions[targetRef.side], stealthRock: true };
          draft.message('STRINGID_POINTEDSTONESFLOAT', { def: '', defSide: targetRef.side });
        }
        return;
      case 'fell_stinger':
        // Aguijón Letal: si lo debilita, +3 al Ataque.
        if (target && target.currentHp === 0 && user.currentHp > 0) this.changeStat(draft, userRef, 'attack', gen(this.catalog, 'fellStingerStatRaise') >= 7 ? 3 : 2);
        return;
      case 'ice_spinner':
      case 'steel_roller':
        this.clearTerrain(draft);
        return;
      case 'scale_shot':
        if (user.currentHp > 0) {
          this.changeStat(draft, userRef, 'defense', -1);
          this.changeStat(draft, userRef, 'speed', 1);
        }
        return;
      case 'fling':
        if (target && target.currentHp > 0) this.flingEffect(draft, userRef, targetRef);
        return;
      case 'hit_switch_target':
        // Cola Dragón / Llave Giro: el objetivo sale a la fuerza.
        if (target && target.currentHp > 0 && draft.num(targetRef, 'substitute') === 0) this.forceOut(draft, userRef, targetRef, move);
        return;
      case 'secret_power':
        // Poder Secreto (HandleSetEffectSecretPower): un 30 % de las veces, lo del campo o lo del sitio.
        if (target && target.currentHp > 0) {
          const what = TERRAIN_SECRET_POWER[this.terrain(draft) ?? ''] ?? this.environment(draft, 'secretPower', 'secretPowerEffect') ?? 'paralysis';
          const down = /^(\w+)_down$/.exec(what)?.[1];
          this.applySecondary(draft, userRef, targetRef, move, down
            ? { kind: 'stat_change_effect_minus', chance: 30, params: { [({ attack: 'attack', defense: 'defense', speed: 'speed', sp_attack: 'spAtk', accuracy: 'accuracy' } as Record<string, string>)[down] ?? down]: 1 } }
            : { kind: what, chance: 30 }, dealt);
        }
        return;
      default:
        return;
    }
  }

  /** Aplica un efecto secundario del ataque (SetMoveEffect). */
  private applySecondary(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move, effect: MoveEffect, dealt: number): void {
    const self = effect.params?.['self'] === true;
    const ref = self ? userRef : targetRef;
    if ((FIELD_CHANCE(effect) || effect.params?.['onSide'] === true) && this.fieldEffects.apply(draft, userRef, targetRef, move, effect)) return;
    // Los movimientos Dinamax cambian las estadísticas de todo el lado (.onSide).
    if (effect.params?.['onSide'] === true) {
      for (const r of draft.activeRefs(ref.side)) this.applyStatParams(draft, r, effect, effect.kind.endsWith('minus') ? -1 : 1);
      return;
    }
    const mon = draft.pokemon(ref);
    if (!mon || (mon.currentHp === 0 && effect.kind !== 'absorb' && effect.kind !== 'recharge' && effect.kind !== 'payday')) return;
    if (effect.chance !== null && effect.chance < 100 && this.random.nextInt(100) >= effect.chance * this.secondaryBoost(draft, userRef, effect)) return;
    // Celos Ardientes y Canto Encantador: solo si este turno se ha subido alguna característica.
    if (effect.params?.['onlyIfTargetRaisedStats'] === true && draft.vol(ref, 'statRaisedTurn') !== draft.turn) return;
    // Lo que dejan los Votos, solo si salen juntos.
    if (effect.params?.['pledgeCombo'] === true && effect.params['combined'] !== true) return;
    if (!self && this.abilityOf(draft, ref) === 'shield_dust') return;
    // Los efectos sobre el objetivo no pasan del sustituto.
    if (!self && draft.num(ref, 'substitute') > 0 && !this.passesSubstitute(draft, userRef, move)) return;

    // En la 1.ª generación, los que comparten tipo con el movimiento no sufrían su efecto.
    if (!self && gen(this.catalog, 'statusTypeImmunity') === 1 && this.typesOf(mon, draft, ref).includes(move.type)) return;
    const status = statusFromEffect(effect.kind);
    if (status) {
      if (!self && draft.conditions[ref.side].safeguardTurns > 0) return;
      this.tryStatus(draft, ref, status, move, false);
      return;
    }
    switch (effect.kind) {
      case 'feint':
        this.breakProtection(draft, userRef, targetRef, String(effect.params?.['argument.brokeProtect'] ?? 'B_MSG_FEINT'));
        return;
      case 'flinch':
        // Solo hace retroceder si el objetivo aún no ha actuado este turno.
        if (!draft.acted.has(refKey(ref)) && this.abilityOf(draft, ref) !== 'inner_focus' && activeGimmick(draft, ref) !== 'dynamax') draft.addVolatile(ref, 'flinch');
        return;
      case 'absorb': {
        const pct = Number(effect.params?.['argument.absorbPercentage'] ?? effect.params?.['absorbPercentage'] ?? 50);
        // Raíz Grande: +30 %.
        const root = this.items.info(draft.pokemon(userRef))?.effect === 'big_root' ? 1.3 : 1;
        // B_HP_RESTORATION_ROUNDING (Gen 5+): (daño + 1) × porcentaje.
        const amount = Math.max(1, Math.floor(Math.floor(((dealt + (gen(this.catalog, 'hpRestorationRounding') >= 5 ? 1 : 0)) * pct) / 100) * root));
        // Lodo Líquido: el que absorbe pierde esos PS.
        if (this.abilityOf(draft, targetRef) === 'liquid_ooze' && (move.effect.kind !== 'dream_eater' || gen(this.catalog, 'dreamEaterLiquidOoze') >= 5)) {
          this.abilities.popup(draft, targetRef);
          this.indirect(draft, userRef, amount, true);
          return;
        }
        const full = (draft.pokemon(userRef)?.currentHp ?? 0) === (draft.pokemon(userRef)?.stats.hp ?? 0);
        this.heal(draft, userRef, amount);
        if (!full || gen(this.catalog, 'absorbMessage') < 5) draft.message('drained', this.who(draft, targetRef));
        return;
      }
      case 'recharge':
        if (gen(this.catalog, 'skipRecharge') === 1 && (draft.pokemon(targetRef)?.currentHp ?? 1) === 0) return;
        draft.addVolatile(userRef, 'recharging');
        return;
      case 'stat_minus':
      case 'stat_plus':
      case 'stat_change_effect_minus':
      case 'stat_change_effect_plus':
        this.applyStatParams(draft, ref, effect, effect.kind.endsWith('minus') ? -1 : 1);
        return;
      case 'confusion':
        this.confuse(draft, userRef, ref, false);
        return;
      case 'wrap':
        this.wrap(draft, userRef, ref, move);
        return;
      case 'prevent_escape':
        draft.setVol(ref, 'trappedBy', refKey(userRef));
        return;
      case 'remove_status': {
        // Estímulo (despierta… cura la parálisis), Aria Burbuja (quema).
        const what = String(effect.params?.['status'] ?? effect.params?.['argument'] ?? '');
        if (mon.status.kind !== 'none' && (what === '' || what === mon.status.kind || (what === 'paralysis' && mon.status.kind === 'paralysis'))) {
          const was = mon.status.kind;
          draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
          draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: ref, status: was });
        }
        return;
      }
      case 'clear_smog':
        draft.updateBattler(ref, { stages: NEUTRAL_STAGES });
        draft.message('STRINGID_RESETSTARGETSSTATLEVELS', { eff: this.nameOf(draft, ref), effSide: ref.side });
        return;
      case 'random_from_list': {
        // Triataque, Garra Nociva: uno de la lista (argument.randomMoveEffects).
        const pick = this.randomStatus(effect);
        if (pick && draft.conditions[ref.side].safeguardTurns === 0) this.tryStatus(draft, ref, pick, move, false);
        return;
      }
      case 'rainbow':
      case 'sea_of_fire':
      case 'swamp': {
        // Cuatro turnos: el arcoíris en su lado; el mar de fuego y el pantano, en el del objetivo.
        const [key, text] = ({ rainbow: ['rainbow', 'STRINGID_ARAINBOWAPPEAREDONSIDE'], sea_of_fire: ['seaOfFire', 'STRINGID_SEAOFFIREENVELOPEDSIDE'], swamp: ['swamp', 'STRINGID_SWAMPENVELOPEDSIDE'] } as const)[effect.kind];
        if (draft.fieldNum(`${key}:${ref.side}`) > 0) return;
        draft.setField(`${key}:${ref.side}`, 4);
        draft.message(text, { eff: this.nameOf(draft, ref), effSide: ref.side });
        return;
      }
      case 'psychic_noise':
        // Ruido Psíquico: dos turnos sin poder curarse.
        if (draft.num(ref, 'healBlock') > 0 || this.abilities.aromaVeil(draft, ref)) return;
        draft.setVol(ref, 'healBlock', 2);
        draft.message('STRINGID_PKMNPREVENTEDFROMHEALING', { def: this.nameOf(draft, ref), defSide: ref.side });
        return;
      case 'payday':
        // Día de Pago: 5 × nivel, al final del combate (solo si lo usa el lado del jugador).
        if (userRef.side !== 'player') return;
        draft.payDay += 5 * (draft.pokemon(userRef)?.level ?? 1);
        draft.message('STRINGID_COINSSCATTERED', {});
        return;
      case 'break_screen': {
        // Demolición / Psicocolmillo: rompen Reflejo, Pantalla de Luz y Velo Aurora del rival.
        // Hasta la 3.ª, las de su propio lado no.
        if (ref.side === userRef.side && gen(this.catalog, 'brickBreak') < 4) return;
        const c = draft.conditions[ref.side];
        if (c.reflectTurns || c.lightScreenTurns || c.auroraVeilTurns) {
          draft.conditions[ref.side] = { ...c, reflectTurns: 0, lightScreenTurns: 0, auroraVeilTurns: 0 };
          draft.message('STRINGID_THEWALLSHATTERED', {});
        }
        return;
      }
      case 'incinerate': {
        // Calcinación: quema la baya del objetivo.
        const gem = this.catalog.items.get(mon.heldItemId ?? '')?.holdEffect === 'gems' && gen(this.catalog, 'incinerateGems') >= 6;
        if (mon.heldItemId && (gem || this.items.isBerryItem(mon.heldItemId))) {
          const item = this.catalog.items.get(mon.heldItemId);
          draft.updatePokemon(ref.side, mon.uid, { heldItemId: null });
          draft.message('STRINGID_INCINERATEBURN', { eff: this.nameOf(draft, ref), effSide: ref.side, item: item?.name ?? '' });
        }
        return;
      }
      case 'bug_bite': {
        // Picadura / Picoteo: se come la baya del objetivo.
        const user = draft.pokemon(userRef);
        if (!user || !mon.heldItemId || !this.items.isBerryItem(mon.heldItemId)) return;
        const berry = mon.heldItemId;
        const item = this.catalog.items.get(berry);
        draft.updatePokemon(ref.side, mon.uid, { heldItemId: null });
        draft.message('STRINGID_BUGBITE', { atk: this.nameOf(draft, userRef), atkSide: userRef.side, item: item?.name ?? '' });
        const own = user.heldItemId ?? null;
        draft.updatePokemon(userRef.side, user.uid, { heldItemId: berry });
        // Se activa como si la llevara (las de PS y estado actúan si hacen falta).
        this.checkBerries(draft, userRef);
        draft.updatePokemon(userRef.side, user.uid, { heldItemId: own });
        return;
      }
      case 'eerie_spell': {
        // Conjuro Funesto: 3 PP menos al último movimiento del objetivo.
        const last = draft.battler(ref)?.lastMoveId;
        const i = last ? mon.moves.findIndex((m) => m.moveId === last && m.pp > 0) : -1;
        if (i < 0) return;
        const cut = Math.min(3, mon.moves[i]!.pp);
        draft.updatePokemon(ref.side, mon.uid, { moves: mon.moves.map((m, j) => (j === i ? { ...m, pp: m.pp - cut } : m)) });
        draft.message('STRINGID_PKMNREDUCEDPP', { def: this.nameOf(draft, ref), defSide: ref.side, buff1: this.catalog.moves.get(last!)?.name ?? '', buff2: String(cut) });
        return;
      }
      case 'flame_burst': {
        // Pirotecnia: 1/16 al aliado del objetivo.
        const ally = this.allyOf(draft, ref);
        if (ally) this.dealDamage(draft, ally, Math.max(1, Math.floor((draft.pokemon(ally)?.stats.hp ?? 0) / 16)), 1, false);
        return;
      }
      case 'tera_blast':
        // Teraexplosión con el teratipo Astral: -1 Ataque y At. Esp.
        if (this.gimmicks.activeTera(draft, userRef) === 'stellar') for (const st of ['attack', 'spAttack'] as const) this.changeStatBy(draft, userRef, st, -1, userRef);
        return;
      case 'glaive_rush':
        draft.setVol(userRef, 'glaiveRush', 1);
        return;
      case 'yawn':
        // G-Maxisopor.
        if (mon.status.kind !== 'none' || draft.num(ref, 'yawn') > 0) return;
        draft.setVol(ref, 'yawn', 2);
        draft.message('STRINGID_PKMNWASMADEDROWSY', this.pair(draft, userRef, ref));
        return;
      case 'ion_deluge':
        draft.setField('ionDeluge', draft.turn);
        draft.message('STRINGID_IONDELUGEON', {});
        return;
      case 'rage':
        draft.setVol(userRef, 'rage', 1);
        return;
      case 'remove_arg_type': {
        // Llama Final / Electrocañón: pierde ese tipo.
        const lost = String(move.effect.params?.['type'] ?? '');
        const left = this.typesOf(draft.pokemon(userRef)!, draft, userRef).filter((t) => t !== lost);
        draft.setVol(userRef, 'types', left.length > 0 ? left.join(',') : 'mystery');
        draft.message(lost === 'fire' ? 'STRINGID_ATTACKERLOSTFIRETYPE' : 'STRINGID_ATTACKERLOSTELECTRICTYPE', { eff: this.nameOf(draft, userRef), effSide: userRef.side });
        return;
      }
      case 'salt_cure':
        if (draft.num(ref, 'saltCure') > 0) return;
        draft.setVol(ref, 'saltCure', 1);
        draft.message('STRINGID_TARGETISBEINGSALTCURED', { eff: this.nameOf(draft, ref), effSide: ref.side });
        return;
      case 'syrup_bomb':
        if (draft.num(ref, 'syrupBomb') > 0) return;
        draft.setVol(ref, 'syrupBomb', 3);
        draft.message('STRINGID_TARGETCOVEREDINSTICKYCANDYSYRUP', { eff: this.nameOf(draft, ref), effSide: ref.side });
        return;
      case 'throat_chop':
        draft.setVol(ref, 'throatChop', 2);
        return;
      case 'jaw_lock':
        // Presa Maxilar: ninguno de los dos puede huir.
        if (draft.vol(ref, 'trappedBy') !== undefined || draft.vol(userRef, 'trappedBy') !== undefined) return;
        draft.setVol(ref, 'trappedBy', refKey(userRef));
        draft.setVol(userRef, 'trappedBy', refKey(ref));
        draft.message('STRINGID_BOTHCANNOLONGERESCAPE', {});
        return;
      case 'core_enforcer':
        // Núcleo Castigo: si el objetivo ya ha actuado, anula su habilidad (como Bilis).
        if (draft.acted.has(refKey(ref)) && this.canSuppress(draft, ref)) {
          this.abilities.set(draft, ref, 'none');
          draft.message('STRINGID_PKMNSABILITYSUPPRESSED', { def: this.nameOf(draft, ref), defSide: ref.side });
        }
        return;
      case 'order_up': {
        const stat = orderUpStat(draft, userRef);
        if (stat) this.changeStat(draft, userRef, stat, 1);
        return;
      }
      default:
        // feint (en el bloque de Protección), thrash/uproar (afterMove), steal_stats (antes del golpe), round,
        // beat_up_message e item_message (sin efecto propio).
        return;
    }
  }

  /** MOVE_EFFECT_RANDOM_FROM_LIST: un estado al azar de la lista del efecto. */
  secondaryBoost(draft: BattleDraft, userRef: BattlerRef, effect: MoveEffect): number {
    const grace = this.abilityOf(draft, userRef) === 'serene_grace';
    const rainbow = draft.fieldNum(`rainbow:${userRef.side}`) > 0;
    return grace && rainbow && effect.kind === 'flinch' ? 2 : (grace ? 2 : 1) * (rainbow ? 2 : 1);
  }

  /** Uno de los estados que puede causar, al azar (Triataque, Garra Nociva). */
  randomStatus(effect: MoveEffect): MajorStatusKind | null {
    const list = String(effect.params?.['argument.randomMoveEffects'] ?? '').split(',').map((x) => statusFromEffect(x)).filter((x): x is MajorStatusKind => x !== null);
    return list.length > 0 ? list[this.random.nextInt(list.length)] ?? null : null;
  }

  // --------------------------------------------------------------- estados volátiles

  /** Confusión (2-5 turnos). `announce`: "¡X ya está confuso!" si ya lo estaba. */
  confuse(draft: BattleDraft, userRef: BattlerRef, ref: BattlerRef, announce: boolean): boolean {
    const mon = draft.pokemon(ref);
    if (!mon || mon.currentHp === 0) return false;
    if (draft.num(ref, 'confusion') > 0) {
      if (announce) draft.message('STRINGID_PKMNALREADYCONFUSED', this.pair(draft, userRef, ref));
      return false;
    }
    if (this.abilityOf(draft, ref) === 'own_tempo' || (ref.side !== userRef.side && draft.conditions[ref.side].safeguardTurns > 0) || (this.terrain(draft) === 'misty' && this.grounded(draft, ref))) {
      if (announce) draft.message('STRINGID_BUTITFAILED', {});
      return false;
    }
    draft.setVol(ref, 'confusion', 2 + this.random.nextInt(4));
    draft.addVolatile(ref, 'confusion');
    draft.message('STRINGID_PKMNWASCONFUSED', { eff: this.nameOf(draft, ref), effSide: ref.side });
    this.checkBerries(draft, ref);
    return true;
  }

  /** Atadura, Constricción, Torbellino…: 4-5 turnos (Banda Atadura 7), 1/8 por turno (Gen 6+). */
  private wrap(draft: BattleDraft, userRef: BattlerRef, ref: BattlerRef, move: Move): void {
    if (draft.num(ref, 'wrapTurns') > 0 || (draft.pokemon(ref)?.currentHp ?? 0) === 0) return;
    const claw = this.items.info(draft.pokemon(userRef))?.effect === 'grip_claw';
    draft.setVol(ref, 'wrapTurns', gen(this.catalog, 'bindingTurns') >= 5 ? (claw ? 7 : 4 + this.random.nextInt(2)) : claw ? 5 : this.random.range(2, 5));
    draft.setVol(ref, 'wrapBy', refKey(userRef));
    draft.setVol(ref, 'wrapMove', move.name);
    draft.message(WRAP_TEXT[move.id] ?? 'STRINGID_PKMNWRAPPEDBY', { ...this.pair(draft, userRef, ref), scr: this.nameOf(draft, userRef), scrSide: userRef.side });
  }

  /** Lo libera de Constricción y parecidos. */
  clearWrap(draft: BattleDraft, ref: BattlerRef): void {
    for (const key of ['wrapTurns', 'wrapBy', 'wrapMove']) draft.setVol(ref, key, undefined);
  }

  // --------------------------------------------------------------- estado

  /**
   * CanUseMoveConsecutively: Protección, Aguante, Cambio de Banda… salen cada vez menos si se repiten (1/3, 1/9 y 1/27; antes de
   * la 5.ª, 1/2, 1/4 y 1/8).
   */
  private keepsStreak(draft: BattleDraft, ref: BattlerRef): boolean {
    const streak = draft.num(ref, 'protectTurn') === draft.turn - 1 ? draft.num(ref, 'protectStreak') : 0;
    const works = streak === 0 || this.random.nextInt((gen(this.catalog, 'protectFailureRate') >= 5 ? 3 : 2) ** Math.min(streak, 3)) === 0;
    draft.setVol(ref, 'protectStreak', works ? streak + 1 : undefined);
    draft.setVol(ref, 'protectTurn', works ? draft.turn : undefined);
    return works;
  }

  /** Un movimiento de estado: comprueba si puede funcionar y aplica su efecto. */
  private executeStatus(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move, repeated: boolean): void {
    const user = draft.pokemon(userRef)!;
    const target = draft.pokemon(targetRef);
    const conditions = draft.conditions[userRef.side];
    const foeSide: SideId = opponentOf(userRef.side);
    const fail = (): void => draft.message('STRINGID_BUTITFAILED', {});
    const atk = { atk: this.nameOf(draft, userRef), atkSide: userRef.side };
    const setSide = (side: SideId, patch: Partial<SideConditions>): void => {
      draft.conditions[side] = { ...draft.conditions[side], ...patch };
    };
    const lightClay = this.items.info(user)?.effect === 'light_clay';
    switch (move.effect.kind) {
      case 'stat_change':
        // Subidas sobre uno mismo (Danza Espada), bajadas sobre el rival (Gruñido). Neblina protege las bajadas.
        for (const e of move.secondaryEffects) {
          const lowering = e.kind.endsWith('minus');
          const ref = lowering ? (move.target === 'user' ? userRef : targetRef) : userRef;
          if (lowering && ref.side !== userRef.side && draft.conditions[ref.side].mistTurns > 0) {
            draft.message('STRINGID_PKMNPROTECTEDBYMIST', this.scr(draft, ref));
            continue;
          }
          this.applyStatParams(draft, ref, e, lowering ? -1 : 1);
        }
        return;
      case 'non_volatile_status': {
        const status = statusFromEffect(move.effect.params?.['nonVolatileStatus']);
        if (!status) return;
        if (targetRef.side !== userRef.side && draft.conditions[targetRef.side].safeguardTurns > 0) {
          draft.message('STRINGID_PKMNUSEDSAFEGUARD', this.scr(draft, targetRef));
          return;
        }
        this.tryStatus(draft, targetRef, status, move, true);
        return;
      }
      case 'restore_hp':
      case 'moonlight':
      case 'morning_sun':
      case 'synthesis':
      case 'shore_up':
      case 'roost': {
        if (user.currentHp === user.stats.hp) {
          draft.message('hp_full', this.who(draft, userRef));
          return;
        }
        // Luz Lunar, Sol Matinal y Síntesis: 2/3 al sol, 1/4 con otro clima, 1/2 sin clima. Recogearena: 2/3 con arena.
        const w = this.abilityOf(draft, userRef) === 'mega_sol' ? 'sun' : draft.weather.weather;
        let fraction = 1 / 2;
        if (['moonlight', 'morning_sun', 'synthesis'].includes(move.effect.kind) && w !== 'none') fraction = w === 'sun' || w === 'harsh_sun' ? 2 / 3 : 1 / 4;
        // En la 2.ª, el doble a su hora: Luz Lunar de noche, Sol Matinal por la mañana y Síntesis de día.
        if (['moonlight', 'morning_sun', 'synthesis'].includes(move.effect.kind) && gen(this.catalog, 'timeOfDayHealingMoves') === 2) {
          const hours: Readonly<Record<string, readonly string[]>> = { moonlight: ['night', 'evening'], morning_sun: ['morning'], synthesis: ['day'] };
          const times = hours[move.effect.kind]?.includes(String(draft.field['timeOfDay'] ?? '')) ? 2 : 1;
          fraction = times * (w === 'sun' || w === 'harsh_sun' ? 1 / 2 : w === 'none' ? 1 / 4 : 1 / 8);
        }
        if (move.effect.kind === 'shore_up' && w === 'sandstorm') fraction = 2 / 3;
        this.heal(draft, userRef, this.healShare(draft, userRef, fraction));
        draft.message('STRINGID_PKMNREGAINEDHEALTH', { def: this.nameOf(draft, userRef), defSide: userRef.side });
        if (move.effect.kind === 'roost') draft.setVol(userRef, 'roosting', 1);
        return;
      }
      case 'rest': {
        // Descanso: duerme 2 turnos y recupera todo (falla con los PS al máximo).
        if (user.currentHp === user.stats.hp || user.status.kind === 'sleep' || user.abilityId === 'insomnia' || user.abilityId === 'vital_spirit') return fail();
        // Defensa Hoja al sol y Escudo Limitado tampoco le dejan dormir (B_LEAF_GUARD_PREVENTS_REST).
        if (gen(this.catalog, 'leafGuardPreventsRest') >= 5 && this.abilityOf(draft, userRef) === 'leaf_guard' && ['sun', 'harsh_sun'].includes(this.abilities.weatherFor(draft, userRef))) return fail();
        draft.updatePokemon(userRef.side, user.uid, { status: { kind: 'sleep', turnsLeft: 3 } });
        draft.emit({ type: 'battle.status_applied', battleId: draft.id, target: userRef, status: 'sleep' });
        this.heal(draft, userRef, user.stats.hp);
        draft.message('STRINGID_PKMNSLEPTHEALTHY', atk);
        return;
      }
      case 'weather': {
        const w = WEATHER_FROM_PARAM[String(move.effect.params?.['weatherType'] ?? '')];
        if (!w || draft.weather.weather === w || this.weatherFixed(draft)) return fail();
        // BattleScript_FailOnPrimalWeather: contra el clima primigenio, el movimiento no puede.
        const primal = PRIMAL_WEATHER_BLOCK[draft.weather.weather];
        if (primal) return void draft.message(primal, {});
        const rock = this.items.info(user)?.effect === WEATHER_ROCK[w];
        draft.weather = { weather: w, turnsLeft: rock ? 8 : 5 };
        draft.recordDuration('weather', userRef.side, draft.weather.turnsLeft ?? 0);
        draft.emit({ type: 'battle.weather_changed', battleId: draft.id, weather: w });
        applyWeatherForms(draft, this.catalog);
        return;
      }
      case 'focus_energy':
        if (draft.hasVolatile(userRef, 'focus_energy')) return fail();
        draft.addVolatile(userRef, 'focus_energy');
        draft.message('getting_pumped', this.who(draft, userRef));
        return;
      case 'mat_block':
      case 'protect':
      case 'endure': {
        // Probabilidad que baja a un tercio con cada uso seguido (B_PROTECT_CHANCE Gen 6+).
        const method = String(move.effect.params?.['protectMethod'] ?? 'protect');
        // Si ya han actuado todos los demás, no queda de quién protegerse (IsLastMonToMove).
        const last = move.effect.kind !== 'mat_block' && draft.activeRefs().every((ref) => refKey(ref) === refKey(userRef) || (draft.pokemon(ref)?.currentHp ?? 0) === 0 || draft.acted.has(refKey(ref)));
        // Vasta Guardia y Anticipo solo fallan al repetirse en la 5.ª generación; Truco Defensa, nunca. Escudo Tatami solo sale una vez.
        const free = (method === 'wide_guard' && gen(this.catalog, 'wideGuard') !== 5) || (method === 'quick_guard' && gen(this.catalog, 'quickGuard') !== 5) || method === 'crafty_shield' || method === 'mat_block';
        if (last || (!free && !this.keepsStreak(draft, userRef))) {
          // Al fallar se pierde la cuenta de las veces seguidas.
          draft.setVol(userRef, 'protectStreak', undefined);
          return fail();
        }
        if ((SIDE_PROTECT as readonly string[]).includes(method)) {
          // Protegen a todo el lado este turno.
          draft.setField(`${method}:${userRef.side}`, draft.turn);
          draft.message('STRINGID_PROTECTEDTEAM', { ...atk, move: move.name });
          return;
        }
        draft.setVol(userRef, 'protectMethod', method);
        if (move.effect.kind === 'endure') {
          draft.setVol(userRef, 'enduring', 1);
          draft.message('STRINGID_PKMNBRACEDITSELF', atk);
        } else {
          draft.addVolatile(userRef, 'protect');
          draft.message('protected_itself', this.who(draft, userRef));
        }
        return;
      }
      case 'confuse':
        this.confuse(draft, userRef, targetRef, true);
        return;
      case 'swagger': {
        // Contoneo (+2 Ataque) y Camelo (+1 Ataque Especial) son el mismo efecto: lo que suben va en sus datos.
        if (!target) return;
        for (const rise of move.secondaryEffects) this.applyStatParams(draft, targetRef, rise, 1);
        this.confuse(draft, userRef, targetRef, true);
        return;
      }
      case 'haze':
        for (const ref of draft.activeRefs()) {
          draft.updateBattler(ref, { stages: NEUTRAL_STAGES });
          // B_HAZE_FOCUS_ENERGY: solo en la 1.ª y la 4.ª.
          if ([1, 4].includes(gen(this.catalog, 'hazeFocusEnergy'))) draft.removeVolatile(ref, 'focus_energy');
        }
        draft.message('STRINGID_STATCHANGESGONE', {});
        return;
      case 'belly_drum': {
        // Tambor: la mitad de los PS por el Ataque al máximo.
        const cost = Math.floor(user.stats.hp / 2);
        if (user.currentHp <= cost || draft.battler(userRef)!.stages.attack >= 6) return fail();
        this.dealDamage(draft, userRef, cost, 1, false);
        draft.updateBattler(userRef, { stages: { ...draft.battler(userRef)!.stages, attack: 6 } });
        draft.message('STRINGID_PKMNCUTHPMAXEDATTACK', atk);
        return;
      }
      case 'defense_curl':
        draft.setVol(userRef, 'defenseCurl', 1);
        this.changeStat(draft, userRef, 'defense', 1);
        return;
      case 'minimize':
        draft.setVol(userRef, 'minimized', 1);
        this.changeStat(draft, userRef, 'evasion', gen(this.catalog, 'minimizeEvasion') >= 5 ? 2 : 1);
        return;
      case 'growth': {
        if (gen(this.catalog, 'growthStatRaise') < 5) return void this.changeStat(draft, userRef, 'spAttack', 1);
        const sun = draft.weather.weather === 'sun' || draft.weather.weather === 'harsh_sun';
        this.changeStat(draft, userRef, 'attack', sun ? 2 : 1);
        this.changeStat(draft, userRef, 'spAttack', sun ? 2 : 1);
        return;
      }
      case 'charge':
        draft.setVol(userRef, 'charged', 1);
        draft.message('STRINGID_PKMNCHARGINGPOWER', atk);
        if (gen(this.catalog, 'chargeSpdefRaise') >= 5) this.changeStat(draft, userRef, 'spDefense', 1);
        return;
      case 'curse': {
        if (this.typesOf(user, draft, userRef).includes('ghost')) {
          // Fantasma: la mitad de sus PS y maldice al objetivo (1/4 cada turno).
          if (!target || draft.num(targetRef, 'cursed') > 0) return fail();
          this.dealDamage(draft, userRef, Math.max(1, Math.floor(user.stats.hp / 2)), 1, false);
          draft.setVol(targetRef, 'cursed', 1);
          draft.message('STRINGID_PKMNLAIDCURSE', this.pair(draft, userRef, targetRef));
          return;
        }
        this.changeStat(draft, userRef, 'speed', -1);
        this.changeStat(draft, userRef, 'attack', 1);
        this.changeStat(draft, userRef, 'defense', 1);
        return;
      }
      case 'stockpile': {
        const n = draft.num(userRef, 'stockpile');
        if (n >= 3) return fail();
        draft.setVol(userRef, 'stockpile', n + 1);
        draft.message('STRINGID_PKMNSTOCKPILED', { ...atk, buff1: String(n + 1) });
        if (gen(this.catalog, 'stockpileRaisesDefs') < 4) return;
        this.changeStat(draft, userRef, 'defense', 1);
        this.changeStat(draft, userRef, 'spDefense', 1);
        return;
      }
      case 'swallow': {
        const n = draft.num(userRef, 'stockpile');
        if (n === 0 || user.currentHp === user.stats.hp) return fail();
        this.heal(draft, userRef, Math.floor(user.stats.hp / (n === 1 ? 4 : n === 2 ? 2 : 1)));
        draft.message('STRINGID_PKMNREGAINEDHEALTH', { def: this.nameOf(draft, userRef), defSide: userRef.side });
        this.releaseStockpile(draft, userRef, n);
        return;
      }
      case 'mist':
        if (conditions.mistTurns > 0) return fail();
        setSide(userRef.side, { mistTurns: 5 });
        draft.message('STRINGID_PKMNSHROUDEDINMIST', atk);
        return;
      case 'reflect':
        if (conditions.reflectTurns > 0) return fail();
        setSide(userRef.side, { reflectTurns: lightClay ? 8 : 5 });
        draft.recordDuration(`reflect:${userRef.side}`, userRef.side, lightClay ? 8 : 5);
        draft.message('STRINGID_PKMNRAISEDDEF', { atk: this.nameOf(draft, userRef), atkSide: userRef.side });
        return;
      case 'light_screen':
        if (conditions.lightScreenTurns > 0) return fail();
        setSide(userRef.side, { lightScreenTurns: lightClay ? 8 : 5 });
        draft.recordDuration(`lightScreen:${userRef.side}`, userRef.side, lightClay ? 8 : 5);
        draft.message('STRINGID_PKMNRAISEDSPDEF', { atk: this.nameOf(draft, userRef), atkSide: userRef.side });
        return;
      case 'aurora_veil':
        if ((conditions.auroraVeilTurns ?? 0) > 0 || (draft.weather.weather !== 'hail' && draft.weather.weather !== 'snow')) return fail();
        setSide(userRef.side, { auroraVeilTurns: lightClay ? 8 : 5 });
        draft.recordDuration(`auroraVeil:${userRef.side}`, userRef.side, lightClay ? 8 : 5);
        draft.message('STRINGID_PKMNAURORAVEIL', atk);
        return;
      case 'safeguard':
        if (conditions.safeguardTurns > 0) return fail();
        setSide(userRef.side, { safeguardTurns: 5 });
        draft.message('STRINGID_PKMNCOVEREDBYVEIL', { atk: this.nameOf(draft, userRef), atkSide: userRef.side });
        return;
      case 'tailwind':
        if (conditions.tailwindTurns > 0) return fail();
        setSide(userRef.side, { tailwindTurns: gen(this.catalog, 'tailwindTurns') >= 5 ? 4 : 3 });
        draft.message('STRINGID_TAILWINDBLEW', { atk: this.nameOf(draft, userRef), atkSide: userRef.side });
        this.abilities.tailwindStarted(draft, userRef.side, move);
        return;
      case 'spikes': {
        const c = draft.conditions[foeSide];
        if (c.spikesLayers >= 3) return fail();
        setSide(foeSide, { spikesLayers: c.spikesLayers + 1 });
        draft.message('STRINGID_SPIKESSCATTERED', { def: '', defSide: foeSide });
        return;
      }
      case 'toxic_spikes': {
        const c = draft.conditions[foeSide];
        if (c.toxicSpikesLayers >= 2) return fail();
        setSide(foeSide, { toxicSpikesLayers: c.toxicSpikesLayers + 1 });
        draft.message('STRINGID_POISONSPIKESSCATTERED', { def: '', defSide: foeSide });
        return;
      }
      case 'stealth_rock':
        if (draft.conditions[foeSide].stealthRock) return fail();
        setSide(foeSide, { stealthRock: true });
        draft.message('STRINGID_POINTEDSTONESFLOAT', { def: '', defSide: foeSide });
        return;
      case 'sticky_web':
        if (draft.conditions[foeSide].stickyWeb) return fail();
        setSide(foeSide, { stickyWeb: true });
        draft.setField(`stickyWebBy:${foeSide}`, refKey(userRef));
        draft.message('STRINGID_STICKYWEBUSED', { def: '', defSide: foeSide });
        return;
      case 'leech_seed':
        if (!target || draft.vol(targetRef, 'leechSeedBy') !== undefined) return fail();
        if (this.typesOf(target, draft, targetRef).includes('grass')) {
          draft.message('STRINGID_ITDOESNTAFFECT', this.pair(draft, userRef, targetRef));
          return;
        }
        draft.setVol(targetRef, 'leechSeedBy', refKey(userRef));
        draft.message('STRINGID_PKMNSEEDED', this.pair(draft, userRef, targetRef));
        return;
      case 'substitute': {
        // Sustituto: una cuarta parte de los PS.
        const cost = Math.max(1, Math.floor(user.stats.hp / 4));
        if (draft.num(userRef, 'substitute') > 0) {
          draft.message('STRINGID_PKMNHASSUBSTITUTE', atk);
          return;
        }
        if (user.currentHp <= cost) {
          draft.message('STRINGID_TOOWEAKFORSUBSTITUTE', {});
          return;
        }
        this.dealDamage(draft, userRef, cost, 1, false);
        draft.setVol(userRef, 'substitute', cost);
        this.clearWrap(draft, userRef);
        draft.emit({ type: 'battle.substitute', battleId: draft.id, at: userRef, active: true });
        draft.message('STRINGID_PKMNMADESUBSTITUTE', atk);
        return;
      }
      case 'attract': {
        // Atracción: solo con el sexo contrario.
        if (!target || user.gender === 'genderless' || target.gender === 'genderless' || user.gender === target.gender || draft.vol(targetRef, 'infatuatedWith') !== undefined || this.abilityOf(draft, targetRef) === 'oblivious') return fail();
        if (this.abilities.aromaVeil(draft, targetRef)) return;
        draft.setVol(targetRef, 'infatuatedWith', refKey(userRef));
        draft.message('STRINGID_PKMNFELLINLOVE', this.pair(draft, userRef, targetRef));
        return;
      }
      case 'yawn':
        if (!target || target.status.kind !== 'none' || draft.num(targetRef, 'yawn') > 0 || draft.conditions[targetRef.side].safeguardTurns > 0) return fail();
        draft.setVol(targetRef, 'yawn', 2);
        if (draft.fieldNum('sleepClause') > 0) draft.setVol(targetRef, 'yawnByAlly', targetRef.side === userRef.side ? 1 : undefined);
        draft.message('STRINGID_PKMNWASMADEDROWSY', this.pair(draft, userRef, targetRef));
        return;
      case 'taunt':
        if (!target || draft.num(targetRef, 'taunt') > 0 || (this.abilityOf(draft, targetRef) === 'oblivious' && gen(this.catalog, 'obliviousTaunt') >= 6)) return fail();
        if (this.abilities.aromaVeil(draft, targetRef)) return;
        // Generación 5+: 3 turnos (4 si el objetivo ya ha actuado); en la 4.ª, de 3 a 5; en la 3.ª, 2.
        draft.setVol(targetRef, 'taunt', gen(this.catalog, 'tauntTurns') >= 5 ? (draft.acted.has(refKey(targetRef)) ? 4 : 3) : gen(this.catalog, 'tauntTurns') === 4 ? this.random.range(3, 5) : 2);
        draft.message('STRINGID_PKMNFELLFORTAUNT', this.pair(draft, userRef, targetRef));
        return;
      case 'encore': {
        const last = draft.battler(targetRef)?.lastMoveId;
        const lastMove = last ? this.catalog.moves.get(last) : undefined;
        if (!target || !lastMove || has(lastMove, 'encoreBanned') || draft.num(targetRef, 'encore') > 0 || !target.moves.some((m) => m.moveId === last && m.pp > 0)) return fail();
        if (this.abilities.aromaVeil(draft, targetRef)) return;
        // 3 turnos (4 si ya ha actuado); en la 4.ª, de 3 a 7; antes, de 2 a 6.
        draft.setVol(targetRef, 'encore', gen(this.catalog, 'encoreTurns') >= 5 ? (draft.acted.has(refKey(targetRef)) ? 4 : 3) : gen(this.catalog, 'encoreTurns') === 4 ? this.random.range(3, 7) : this.random.range(2, 6));
        draft.setVol(targetRef, 'encoreMove', last ?? '');
        draft.message('STRINGID_PKMNGOTENCORE', this.pair(draft, userRef, targetRef));
        // TryDoMoveEffectsBeforeMoves (Champions): el que le obligan a usar se prepara ahora.
        if (gen(this.catalog, 'moveEffectsBeforeMoves') >= CHAMPIONS && !draft.acted.has(refKey(targetRef))) this.chargeUp(draft, targetRef, lastMove);
        return;
      }
      case 'disable': {
        const last = draft.battler(targetRef)?.lastMoveId;
        if (!target || !last || draft.vol(targetRef, 'disableMove') !== undefined || !target.moves.some((m) => m.moveId === last && m.pp > 0)) return fail();
        if (this.abilities.aromaVeil(draft, targetRef)) return;
        draft.setVol(targetRef, 'disableMove', last);
        draft.setVol(targetRef, 'disable', this.disableTurns());
        draft.message('STRINGID_PKMNMOVEWASDISABLED', { ...this.pair(draft, userRef, targetRef), buff1: this.catalog.moves.get(last)?.name ?? last });
        return;
      }
      case 'torment':
        if (!target || draft.num(targetRef, 'torment') > 0) return fail();
        if (this.abilities.aromaVeil(draft, targetRef)) return;
        draft.setVol(targetRef, 'torment', 1);
        draft.message('STRINGID_PKMNSUBJECTEDTOTORMENT', this.pair(draft, userRef, targetRef));
        return;
      case 'destiny_bond':
        // B_DESTINY_BOND_FAIL: no sale dos veces seguidas.
        if (repeated && draft.num(userRef, 'destinyBonded') > 0 && gen(this.catalog, 'destinyBondFail') >= 7) {
          draft.setVol(userRef, 'destinyBonded', undefined);
          return fail();
        }
        draft.setVol(userRef, 'destinyBonded', 1);
        draft.setVol(userRef, 'destinyBond', 1);
        draft.message('STRINGID_PKMNTRYINGTOTAKEFOE', atk);
        return;
      case 'perish_song':
        // Desde la 5.ª, a quien lo usa no le para su propio Insonorizar (B_CHECK_USER_FAILURE).
        for (const ref of draft.activeRefs()) if (draft.num(ref, 'perish') === 0 && (this.abilityOf(draft, ref) !== 'soundproof' || (refKey(ref) === refKey(userRef) && gen(this.catalog, 'checkUserFailure') >= 5))) draft.setVol(ref, 'perish', 4);
        draft.message('STRINGID_FAINTINTHREE', {});
        return;
      case 'pain_split': {
        if (!target) return fail();
        const avg = Math.floor((user.currentHp + target.currentHp) / 2);
        for (const [ref, mon] of [[userRef, user], [targetRef, target]] as const) {
          if (avg > mon.currentHp) this.heal(draft, ref, avg - mon.currentHp);
          else this.dealDamage(draft, ref, mon.currentHp - avg, 1, false);
        }
        draft.message('STRINGID_SHAREDPAIN', {});
        return;
      }
      case 'memento':
        if (!target) return fail();
        if (gen(this.catalog, 'mementoFail') < 4 && draft.battler(targetRef)!.stages.attack <= -6 && draft.battler(targetRef)!.stages.spAttack <= -6) return fail();
        this.changeStat(draft, targetRef, 'attack', -2);
        this.changeStat(draft, targetRef, 'spAttack', -2);
        this.dealDamage(draft, userRef, user.currentHp, 1, false);
        return;
      case 'heal_bell': {
        // Campana Cura / Aromaterapia: cura el estado de todo el equipo.
        // B_HEAL_BELL_SOUNDPROOF: Insonorizar no deja oír la Campana Cura al compañero (hasta la 4.ª, a nadie; en la 5.ª, a todos les llega).
        const bell = gen(this.catalog, 'healBellSoundproof');
        for (const mon of draft.parties[userRef.side]) {
          if (mon.status.kind === 'none') continue;
          const ref = draft.activeRefs(userRef.side).find((r) => draft.battler(r)?.pokemonUid === mon.uid);
          const deaf = move.flags.sound && (ref ? this.abilityOf(draft, ref) : String(mon.abilityId)) === 'soundproof';
          if (deaf && (bell < 5 || (bell >= 6 && ref && refKey(ref) !== refKey(userRef)))) continue;
          draft.updatePokemon(userRef.side, mon.uid, { status: { kind: 'none' } });
          if (ref) draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: ref, status: mon.status.kind });
        }
        draft.message(move.id === 'aromatherapy' ? 'STRINGID_SOOTHINGAROMA' : 'STRINGID_BELLCHIMED', {});
        return;
      }
      case 'refresh':
        if (user.status.kind === 'none' || user.status.kind === 'sleep') return fail();
        draft.updatePokemon(userRef.side, user.uid, { status: { kind: 'none' } });
        draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: userRef, status: user.status.kind });
        draft.message('STRINGID_PKMNSTATUSNORMAL', atk);
        return;
      case 'aqua_ring':
        if (draft.num(userRef, 'aquaRing') > 0) return fail();
        draft.setVol(userRef, 'aquaRing', 1);
        draft.message('STRINGID_PKMNSURROUNDEDWITHVEILOFWATER', atk);
        return;
      case 'ingrain':
        if (draft.num(userRef, 'ingrain') > 0) return fail();
        draft.setVol(userRef, 'ingrain', 1);
        draft.message('STRINGID_PKMNPLANTEDROOTS', atk);
        return;
      case 'wish': {
        // Deseo: al final del turno siguiente cura la mitad de los PS de quien lo pidió al que esté en su sitio.
        const key = `wish:${refKey(userRef)}`;
        if (draft.field[key] !== undefined) return fail();
        draft.setField(key, 2);
        if (gen(this.catalog, 'wishHpSource') >= 5) draft.setField(`${key}:hp`, Math.floor(user.stats.hp / 2));
        draft.setField(`${key}:name`, this.nameOf(draft, userRef));
        return;
      }
      case 'do_nothing':
        draft.message('STRINGID_BUTNOTHINGHAPPENED', {});
        return;
      case 'teleport':
      case 'roar':
        this.forceOut(draft, userRef, targetRef, move);
        return;
      case 'mean_look':
        if (!target || draft.vol(targetRef, 'trappedBy') !== undefined) return fail();
        draft.setVol(targetRef, 'trappedBy', refKey(userRef));
        draft.message('STRINGID_TARGETCANTESCAPENOW', this.pair(draft, userRef, targetRef));
        return;
      case 'foresight':
      case 'miracle_eye':
        if (!target) return fail();
        if (draft.num(targetRef, 'foresight') > 0 && (move.effect.kind === 'miracle_eye' ? gen(this.catalog, 'miracleEyeFail') >= 5 : gen(this.catalog, 'foresightFail') >= 5 || gen(this.catalog, 'foresightFail') === 2)) return fail();
        draft.setVol(targetRef, 'foresight', 1);
        draft.updateBattler(targetRef, { stages: { ...draft.battler(targetRef)!.stages, evasion: Math.min(0, draft.battler(targetRef)!.stages.evasion) } });
        draft.message('STRINGID_PKMNIDENTIFIED', this.pair(draft, userRef, targetRef));
        return;
      case 'lock_on':
        draft.setVol(userRef, 'lockOn', 2);
        draft.message('STRINGID_PKMNTOOKAIM', this.pair(draft, userRef, targetRef));
        return;
      case 'psych_up':
        if (!target) return fail();
        draft.updateBattler(userRef, { stages: { ...draft.battler(targetRef)!.stages } });
        // B_PSYCH_UP_CRIT_RATIO: también las ganas de dar críticos.
        if (gen(this.catalog, 'psychUpCritRatio') >= 6) {
          if (draft.hasVolatile(targetRef, 'focus_energy')) draft.addVolatile(userRef, 'focus_energy');
          else draft.removeVolatile(userRef, 'focus_energy');
        }
        draft.message('STRINGID_PKMNCOPIEDSTATCHANGES', { scr: this.nameOf(draft, userRef), scrSide: userRef.side, eff: this.nameOf(draft, targetRef), effSide: targetRef.side });
        return;
      case 'camouflage':
      {
        // Camuflaje: el tipo del campo o el del sitio.
        const type = TERRAIN_TYPE[this.terrain(draft) ?? ''] ?? this.environment(draft, 'camouflage', 'camouflageTypes') ?? 'normal';
        const now = this.typesOf(user, draft, userRef);
        if (now.length === 1 && now[0] === type) return fail();
        draft.setVol(userRef, 'types', type);
        draft.message('STRINGID_PKMNCHANGEDTYPE', { ...atk, buff1: type.toUpperCase() });
        return;
      }
      case 'conversion': {
        // Conversión (Gen 6+): el tipo de su primer movimiento.
        // Conversión: hasta la 5.ª, uno de sus movimientos al azar.
        const from = gen(this.catalog, 'updatedConversion') >= 6 ? user.moves[0] : user.moves[this.random.nextInt(user.moves.length)];
        const first = from ? this.catalog.moves.get(from.moveId) : undefined;
        if (!first || this.typesOf(user, draft, userRef).includes(first.type)) return fail();
        draft.setVol(userRef, 'types', first.type);
        draft.message('STRINGID_PKMNCHANGEDTYPE', { ...atk, buff1: first.type.toUpperCase() });
        return;
      }
      case 'helping_hand': {
        const ally = this.allyOf(draft, userRef);
        if (!ally || draft.acted.has(refKey(ally))) return fail();
        draft.setVol(ally, 'helpingHand', 1);
        draft.message('STRINGID_PKMNREADYTOHELP', this.pair(draft, userRef, ally));
        return;
      }
      case 'follow_me':
        if (!draft.isDouble) return fail();
        draft.followMe[userRef.side] = userRef;
        draft.message('STRINGID_PKMNCENTERATTENTION', atk);
        return;
      case 'nightmare':
        if (!target || target.status.kind !== 'sleep' || draft.num(targetRef, 'nightmare') > 0) return fail();
        draft.setVol(targetRef, 'nightmare', 1);
        draft.message('STRINGID_PKMNFELLINTONIGHTMARE', this.pair(draft, userRef, targetRef));
        return;
      case 'spite': {
        const last = draft.battler(targetRef)?.lastMoveId;
        if (!target || !last) return fail();
        const i = target.moves.findIndex((m) => m.moveId === last && m.pp > 0);
        if (i < 0) return fail();
        if (gen(this.catalog, 'canSpiteFail') < 4 && target.moves[i]!.pp <= 1) return fail();
        const cut = Math.min(gen(this.catalog, 'ppReducedBySpite') >= 4 ? 4 : this.random.range(2, 5), target.moves[i]!.pp);
        draft.updatePokemon(targetRef.side, target.uid, { moves: target.moves.map((m, j) => (j === i ? { ...m, pp: m.pp - cut } : m)) });
        draft.message('STRINGID_PKMNREDUCEDPP', { ...this.pair(draft, userRef, targetRef), buff1: this.catalog.moves.get(last)?.name ?? last, buff2: String(cut) });
        return;
      }
      case 'trick': {
        if (!target || (!user.heldItemId && !target.heldItemId) || this.abilityOf(draft, targetRef) === 'sticky_hold') return fail();
        if (!this.canMoveItem(userRef, targetRef, target.heldItemId, draft) || !this.canMoveItem(userRef, targetRef, user.heldItemId, draft)) return fail();
        const mine = user.heldItemId;
        draft.updatePokemon(userRef.side, user.uid, { heldItemId: target.heldItemId });
        draft.updatePokemon(targetRef.side, target.uid, { heldItemId: mine });
        // El objeto de elección que acaba de recibir le deja elegir; hasta la 4.ª, si cambia uno por otro, sigue atado.
        const isChoice = (id: string | null | undefined): boolean => /^choice_/.test(this.catalog.items.get(id ?? '')?.holdEffect ?? '');
        draft.setVol(targetRef, 'choiceFree', 1);
        if (!isChoice(target.heldItemId) || gen(this.catalog, 'modernTrickChoiceLock') >= 5) draft.setVol(userRef, 'choiceFree', 1);
        if (targetRef.side !== userRef.side) this.swappedItems(draft, userRef, user, targetRef, target);
        draft.message('STRINGID_PKMNSWITCHEDITEMS', atk);
        return;
      }
      case 'recycle': {
        // Reciclaje: recupera el último objeto que gastó.
        const key = `consumed:${userRef.side}:${user.uid}`;
        const id = draft.field[key];
        if (user.heldItemId || typeof id !== 'string') return fail();
        draft.updatePokemon(userRef.side, user.uid, { heldItemId: id });
        draft.setField(key, undefined);
        draft.message('STRINGID_XFOUNDONEY', { ...atk, item: this.catalog.items.get(id)?.name ?? '' });
        return;
      }
      case 'mimic': {
        const last = draft.battler(targetRef)?.lastMoveId;
        const copied = last ? this.catalog.moves.get(last) : undefined;
        if (!copied || has(copied, 'mimicBanned') || user.moves.some((m) => m.moveId === last)) return fail();
        const i = user.moves.findIndex((m) => m.moveId === move.id);
        if (i < 0) return fail();
        // Solo mientras está en el campo: se guarda el original para devolverlo.
        this.saveOriginal(draft, userRef.side, user);
        draft.updatePokemon(userRef.side, user.uid, { moves: user.moves.map((m, j) => (j === i ? { moveId: copied.id, pp: 5, ppUps: 0 } : m)) });
        draft.message('STRINGID_PKMNLEARNEDMOVE2', { ...atk, buff1: copied.name });
        return;
      }
      // ---- FASE 15, tanda 3b
      case 'baton_pass':
        if (!this.requestSwitchOut(draft, userRef, true, false)) return fail();
        return;
      case 'parting_shot': {
        // Última Palabra: baja Ataque y At. Esp. y se retira si alguno ha bajado.
        if (!target) return fail();
        const a = this.changeStat(draft, targetRef, 'attack', -1);
        const b = this.changeStat(draft, targetRef, 'spAttack', -1);
        if (a || b || gen(this.catalog, 'partingShotSwitch') < 7) this.requestSwitchOut(draft, userRef, false, false);
        return;
      }
      case 'shed_tail': {
        // Autotomía de cola: la mitad de sus PS en un sustituto que hereda el que entra.
        const cost = Math.ceil(user.stats.hp / 2);
        if (draft.num(userRef, 'substitute') > 0 || user.currentHp <= cost || !this.canSwitchOut(draft, userRef)) return fail();
        this.dealDamage(draft, userRef, cost, 1, false);
        draft.setVol(userRef, 'substitute', Math.floor(user.stats.hp / 4));
        draft.message('STRINGID_SHEDITSTAIL', atk);
        this.requestSwitchOut(draft, userRef, false, true);
        return;
      }
      case 'weather_and_switch': {
        // Fría Acogida: nieve y se retira.
        const w = WEATHER_FROM_PARAM[String(move.effect.params?.['weatherType'] ?? 'snow')] ?? 'snow';
        const primal = PRIMAL_WEATHER_BLOCK[draft.weather.weather];
        if (primal) draft.message(primal, {});
        else if (draft.weather.weather !== w && !this.weatherFixed(draft)) {
          draft.weather = { weather: w, turnsLeft: this.items.info(user)?.effect === WEATHER_ROCK[w] ? 8 : 5 };
          draft.recordDuration('weather', userRef.side, draft.weather.turnsLeft ?? 0);
          draft.emit({ type: 'battle.weather_changed', battleId: draft.id, weather: w });
          applyWeatherForms(draft, this.catalog);
        }
        this.requestSwitchOut(draft, userRef, false, false);
        return;
      }
      case 'after_you':
        // Hasta la 7.ª falla si el objetivo ya iba a ser el siguiente.
        if (!target || draft.acted.has(refKey(targetRef)) || refKey(targetRef) === refKey(userRef) || (gen(this.catalog, 'afterYouTurnOrder') < 8 && draft.upcoming[0] && refKey(draft.upcoming[0]) === refKey(targetRef))) return fail();
        draft.reorder = { ref: targetRef, to: 'next' };
        draft.message('STRINGID_KINDOFFER', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
        return;
      case 'quash':
        if (!target || draft.acted.has(refKey(targetRef))) return fail();
        draft.reorder = { ref: targetRef, to: 'last' };
        draft.message('STRINGID_QUASHSUCCESS', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
        return;
      case 'instruct': {
        // Mandato: el objetivo repite su último movimiento ahora mismo.
        const last = draft.battler(targetRef)?.lastMoveId;
        const m = last ? this.catalog.moves.get(last) : undefined;
        const slotIndex = target && last ? target.moves.findIndex((x) => x.moveId === last && x.pp > 0) : -1;
        if (!target || !m || slotIndex < 0 || has(m, 'instructBanned') || isTwoTurnMove(m) || this.forcedMove(draft, targetRef)) return fail();
        draft.message('STRINGID_USEDINSTRUCTEDMOVE', { def: this.nameOf(draft, targetRef), defSide: targetRef.side, atk: this.nameOf(draft, userRef), atkSide: userRef.side });
        this.execute(draft, targetRef, slotIndex, this.foesOf(draft, targetRef)[0] ?? targetRef);
        return;
      }
      case 'ally_switch': {
        // Cambio Banda: el usuario y su aliado se cambian de sitio.
        const ally = draft.isDouble ? { side: userRef.side, slot: 1 - userRef.slot } : null;
        if (!ally || !draft.battler(ally) || isCommanderActive(draft, userRef)) return fail();
        if (gen(this.catalog, 'allySwitchFailChance') >= 9 && !this.keepsStreak(draft, userRef)) return fail();
        const mine = draft.active[userRef.side][userRef.slot]!;
        draft.active[userRef.side][userRef.slot] = draft.active[ally.side][ally.slot]!;
        draft.active[ally.side][ally.slot] = mine;
        this.followSwap(draft, userRef.side);
        draft.emit({ type: 'battle.ally_switched', battleId: draft.id, side: userRef.side });
        draft.message('STRINGID_ALLYSWITCHPOSITION', { atk: this.nameOf(draft, ally), atkSide: ally.side, scr: this.nameOf(draft, userRef), scrSide: userRef.side });
        return;
      }
      case 'acupressure': {
        // Acupresión: +2 a una estadística al azar que pueda subir.
        const stages = draft.battler(targetRef)?.stages;
        const options = (['attack', 'defense', 'speed', 'spAttack', 'spDefense', 'accuracy', 'evasion'] as const).filter((st) => (stages?.[st] ?? 6) < 6);
        const pick = options[this.random.nextInt(Math.max(1, options.length))];
        if (!pick) return fail();
        this.changeStat(draft, targetRef, pick, 2);
        return;
      }
      case 'autotomize':
        if (!this.changeStat(draft, userRef, 'speed', 2)) return;
        draft.setVol(userRef, 'weightCut', draft.num(userRef, 'weightCut') + 1000);
        draft.message('STRINGID_BECAMENIMBLE', atk);
        return;
      case 'bestow': {
        // Ofrenda: le da su objeto al objetivo si no lleva ninguno.
        if (!target || !user.heldItemId || target.heldItemId || !this.canMoveItem(userRef, targetRef, user.heldItemId, draft)) return fail();
        const item = this.catalog.items.get(user.heldItemId);
        draft.updatePokemon(targetRef.side, target.uid, { heldItemId: user.heldItemId });
        draft.updatePokemon(userRef.side, user.uid, { heldItemId: null });
        draft.message('STRINGID_BESTOWITEMGIVING', { ...this.pair(draft, userRef, targetRef), item: item?.name ?? '' });
        return;
      }
      case 'captivate':
        // Seducción: solo al sexo contrario.
        if (!target || user.gender === 'genderless' || target.gender === 'genderless' || user.gender === target.gender) return fail();
        for (const e of move.secondaryEffects) this.applyStatParams(draft, targetRef, e, -1);
        return;
      case 'clangorous_soul':
      case 'stat_change_half_hp': {
        // Alma Bélica (1/3 de PS) y Despiece (1/2): suben estadísticas a cambio de PS.
        const cost = Math.floor(user.stats.hp / (move.effect.kind === 'clangorous_soul' ? 3 : 2));
        if (user.currentHp <= cost) return fail();
        this.dealDamage(draft, userRef, cost, 1, false);
        for (const e of move.secondaryEffects) this.applyStatParams(draft, userRef, e, 1);
        return;
      }
      case 'no_retreat':
        if (draft.num(userRef, 'noRetreat') > 0) return fail();
        for (const e of move.secondaryEffects) this.applyStatParams(draft, userRef, e, 1);
        draft.setVol(userRef, 'noRetreat', 1);
        draft.message('STRINGID_CANTESCAPEDUETOUSEDMOVE', atk);
        return;
      case 'extreme_evoboost':
      case 'geomancy':
        for (const e of move.secondaryEffects) this.applyStatParams(draft, userRef, e, 1);
        return;
      case 'conversion_2': {
        // Conversión 2: un tipo que resista el último movimiento que le dio.
        // Desde la 5.ª, el último que ha usado el objetivo; antes, el último que le dio a él (Forcejeo contaba como Normal).
        const foe = refKey(targetRef) === refKey(userRef) ? this.foesOf(draft, userRef)[0] ?? targetRef : targetRef;
        const type = gen(this.catalog, 'updatedConversion_2') >= 5 ? draft.vol(foe, 'lastMoveType') : draft.vol(userRef, 'lastHitMove') === 'struggle' ? 'normal' : draft.vol(userRef, 'lastHitType');
        if (typeof type !== 'string' || type === 'mystery' || type === 'stellar' || activeGimmick(draft, userRef) === 'tera') return fail();
        const resist = POKEMON_TYPES.filter((t) => t !== 'stellar' && t !== 'mystery').filter((t) => this.catalog.typeChart.effectiveness(type as PokemonType, [t]) < 1 && !this.typesOf(user, draft, userRef).includes(t));
        const pick = resist[this.random.nextInt(Math.max(1, resist.length))];
        if (!pick) return fail();
        draft.setVol(userRef, 'types', pick);
        draft.message('STRINGID_PKMNCHANGEDTYPE', { ...atk, buff1: pick.toUpperCase() });
        return;
      }
      case 'court_change': {
        // Cambio de Campo: las condiciones de cada lado pasan al otro.
        const mine = draft.conditions.player;
        draft.conditions.player = draft.conditions.opponent;
        draft.conditions.opponent = mine;
        const lp = draft.field['luckyChant:player'];
        draft.setField('luckyChant:player', draft.field['luckyChant:opponent']);
        draft.setField('luckyChant:opponent', lp);
        const web = draft.field['stickyWebBy:player'];
        draft.setField('stickyWebBy:player', draft.field['stickyWebBy:opponent']);
        draft.setField('stickyWebBy:opponent', web);
        draft.message('STRINGID_COURTCHANGE', atk);
        return;
      }
      case 'dark_void':
        // Brecha Negra: solo Darkrai (B_DARK_VOID_FAIL).
        if (!target || (gen(this.catalog, 'darkVoidFail') >= 7 && this.baseSpeciesOf(user) !== String(move.effect.params?.['species'] ?? 'darkrai'))) return fail();
        this.tryStatus(draft, targetRef, 'sleep', move, true);
        return;
      case 'defog': {
        // Despejar: -1 evasión al objetivo, quita sus barreras y las trampas de los dos lados (y el campo, Gen 8+).
        if (target) this.changeStat(draft, targetRef, 'evasion', -1);
        const t = draft.conditions[targetRef.side];
        draft.conditions[targetRef.side] = { ...t, reflectTurns: 0, lightScreenTurns: 0, auroraVeilTurns: 0, safeguardTurns: 0, mistTurns: 0 };
        this.clearHazards(draft, userRef, targetRef.side);
        if (gen(this.catalog, 'defogEffectClearing') >= 6) this.clearHazards(draft, userRef, opponentOf(targetRef.side));
        if (gen(this.catalog, 'defogEffectClearing') >= 8) this.clearTerrain(draft);
        return;
      }
      case 'tidy_up': {
        // Limpieza General: fuera trampas y sustitutos de todos; +1 Ataque y Velocidad.
        this.clearHazards(draft, userRef, 'player');
        this.clearHazards(draft, userRef, 'opponent');
        for (const r of draft.activeRefs()) {
          if (draft.num(r, 'substitute') === 0) continue;
          draft.setVol(r, 'substitute', undefined);
          draft.emit({ type: 'battle.substitute', battleId: draft.id, at: r, active: false });
        }
        draft.message('STRINGID_TIDYINGUPCOMPLETE', {});
        for (const e of move.secondaryEffects) this.applyStatParams(draft, userRef, e, 1);
        return;
      }
      case 'doodle':
      case 'role_play':
      case 'entrainment':
      case 'skill_swap':
      case 'gastro_acid':
      case 'overwrite_ability':
        return this.abilityMove(draft, userRef, targetRef, move);
      case 'electrify':
        if (!target || draft.acted.has(refKey(targetRef))) return fail();
        draft.setVol(targetRef, 'electrified', 1);
        draft.message('STRINGID_TARGETELECTRIFIED', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
        return;
      case 'ion_deluge':
        draft.setField('ionDeluge', draft.turn);
        draft.message('STRINGID_IONDELUGEON', {});
        return;
      case 'fairy_lock':
        if (draft.fieldNum('fairyLock') > 0) return fail();
        draft.setField('fairyLock', 2);
        draft.message('STRINGID_NOONEWILLBEABLETORUNAWAY', {});
        return;
      case 'flower_shield':
      case 'rototiller': {
        // Defensa Floral (Def.) y Fertilizante (At. y At. Esp., en el suelo): a todos los de tipo Planta.
        const grass = draft.activeRefs().filter((r) => this.typesOf(draft.pokemon(r)!, draft, r).includes('grass') && (move.effect.kind === 'flower_shield' || this.grounded(draft, r)));
        if (grass.length === 0) return fail();
        for (const r of grass) for (const e of move.secondaryEffects) this.applyStatParams(draft, r, e, 1);
        return;
      }
      case 'stat_change_magnetic': {
        // Aumento Magnético / Piñón Auxiliar: solo a los que tienen Más o Menos.
        const ok = [userRef, ...(this.allyOf(draft, userRef) ? [this.allyOf(draft, userRef)!] : [])].filter((r) => ['plus', 'minus'].includes(this.abilityOf(draft, r)));
        if (ok.length === 0) return fail();
        for (const r of ok) for (const e of move.secondaryEffects) this.applyStatParams(draft, r, e, 1);
        return;
      }
      case 'stat_change_on_status':
        // Trampa Venenosa: solo a los envenenados.
        if (!target || (target.status.kind !== 'poison' && target.status.kind !== 'toxic')) return fail();
        for (const e of move.secondaryEffects) this.applyStatParams(draft, targetRef, e, -1);
        return;
      case 'gravity':
        if (draft.fieldNum('gravity') > 0) return fail();
        draft.setField('gravity', 5);
        draft.message('STRINGID_GRAVITYINTENSIFIED', {});
        for (const r of draft.activeRefs()) {
          draft.setVol(r, 'magnetRise', undefined);
          draft.setVol(r, 'telekinesis', undefined);
          if (draft.vol(r, 'semi') === 'STATE_ON_AIR' || draft.vol(r, 'semi') === 'STATE_SKY_DROP_ATTACKER') this.endLocks(draft, r);
        }
        return;
      case 'trick_room':
      case 'wonder_room':
      case 'magic_room': {
        // Espacio Raro, Zona Extraña y Zona Mágica: 5 turnos; si ya está, se acaba.
        const key = move.effect.kind === 'trick_room' ? 'trickRoom' : move.effect.kind === 'wonder_room' ? 'wonderRoom' : 'magicRoom';
        const texts = { trickRoom: ['STRINGID_PKMNTWISTEDDIMENSIONS', 'STRINGID_TRICKROOMENDS'], wonderRoom: ['STRINGID_SWAPSDEFANDSPDEFOFALLPOKEMON', 'STRINGID_WONDERROOMENDS'], magicRoom: ['STRINGID_HELDITEMSLOSEEFFECTS', 'STRINGID_MAGICROOMENDS'] }[key];
        if (draft.fieldNum(key) > 0) {
          draft.setField(key, undefined);
          draft.message(texts[1]!, {});
        } else {
          draft.setField(key, 5);
          draft.message(texts[0]!, atk);
        }
        this.items.look(draft);
        // Servicio de Habitaciones: -1 Velocidad al crearse Espacio Raro.
        if (key === 'trickRoom' && draft.fieldNum('trickRoom') > 0) for (const r of draft.activeRefs()) if (this.items.info(draft.pokemon(r))?.effect === 'room_service' && this.changeStatBy(draft, r, 'speed', -1, null)) this.items.consume(draft, r);
        return;
      }
      case 'mud_sport':
      case 'water_sport': {
        const key = move.effect.kind === 'mud_sport' ? 'mudSport' : 'waterSport';
        if (draft.fieldNum(key) > 0) return fail();
        // Hasta la 5.ª generación duraba mientras siguiera en el campo quien lo usó.
        const lasting = gen(this.catalog, 'sportTurns') < 6;
        draft.setField(key, lasting ? 9999 : 5);
        draft.setField(`${key}:by`, lasting ? refKey(userRef) : undefined);
        draft.message(key === 'mudSport' ? 'STRINGID_ELECTRICITYWEAKENED' : 'STRINGID_FIREWEAKENED', {});
        return;
      }
      case 'terrain': {
        const terrain = String(move.effect.params?.['terrainType'] ?? '');
        if (this.terrain(draft) === terrain) return fail();
        // Extensor de Campo: 8 turnos.
        draft.setField('terrain', terrain);
        draft.setField('terrainTurns', this.items.info(user)?.effect === 'terrain_extender' ? 8 : 5);
        draft.recordDuration('terrain', userRef.side, draft.fieldNum('terrainTurns'));
        draft.emit({ type: 'battle.terrain_changed', battleId: draft.id, terrain });
        draft.message({ electric: 'STRINGID_TERRAINBECOMESELECTRIC', grassy: 'STRINGID_TERRAINBECOMESGRASSY', misty: 'STRINGID_TERRAINBECOMESMISTY', psychic: 'STRINGID_TERRAINBECOMESPSYCHIC' }[terrain] ?? 'STRINGID_BUTITFAILED', {});
        // Lo que se activa con el campo (BattleScript_ActivateTerrainEffects): las semillas y Mimetismo.
        this.abilities.terrainSeeds(draft);
        return;
      }
      case 'grudge':
        draft.setVol(userRef, 'grudge', 1);
        draft.message('STRINGID_PKMNWANTSGRUDGE', atk);
        return;
      case 'guard_split':
      case 'power_split': {
        // Isoguardia / Isofuerza: la media de Defensa y Def. Esp. (o Ataque y At. Esp.) de los dos.
        if (!target) return fail();
        const a = this.statsOf(draft, userRef)!;
        const b = this.statsOf(draft, targetRef)!;
        const stats = move.effect.kind === 'guard_split' ? (['defense', 'spDefense'] as const) : (['attack', 'spAttack'] as const);
        for (const st of stats) {
          const avg = Math.floor((a.stats[st] + b.stats[st]) / 2);
          draft.setVol(userRef, `stat:${st}`, avg);
          draft.setVol(targetRef, `stat:${st}`, avg);
        }
        draft.message(move.effect.kind === 'guard_split' ? 'STRINGID_SHAREDITSGUARD' : 'STRINGID_SHAREDITSPOWER', atk);
        return;
      }
      case 'guard_swap':
      case 'power_swap':
      case 'heart_swap': {
        // Cambia Defensa / Cambia Fuerza / Cambia Almas: se intercambian los cambios de estadísticas.
        if (!target) return fail();
        const a = draft.battler(userRef)!.stages;
        const b = draft.battler(targetRef)!.stages;
        const stats = move.effect.kind === 'guard_swap' ? ['defense', 'spDefense'] : move.effect.kind === 'power_swap' ? ['attack', 'spAttack'] : Object.keys(a);
        const na: Record<string, number> = { ...a };
        const nb: Record<string, number> = { ...b };
        for (const st of stats) {
          na[st] = (b as Record<string, number>)[st]!;
          nb[st] = (a as Record<string, number>)[st]!;
        }
        draft.updateBattler(userRef, { stages: na as typeof a });
        draft.updateBattler(targetRef, { stages: nb as typeof b });
        draft.message('STRINGID_PKMNSWITCHEDSTATCHANGES', atk);
        return;
      }
      case 'speed_swap': {
        if (!target) return fail();
        const a = this.statsOf(draft, userRef)!.stats.speed;
        const b = this.statsOf(draft, targetRef)!.stats.speed;
        draft.setVol(userRef, 'stat:speed', b);
        draft.setVol(targetRef, 'stat:speed', a);
        draft.message('STRINGID_ATTACKERSWITCHEDSTATWITHTARGET', { ...atk, buff1: STAT_NAME['speed']! });
        return;
      }
      case 'power_trick': {
        const s2 = this.statsOf(draft, userRef)!.stats;
        draft.setVol(userRef, 'stat:attack', s2.defense);
        draft.setVol(userRef, 'stat:defense', s2.attack);
        draft.setVol(userRef, 'powerTrick', draft.num(userRef, 'powerTrick') > 0 ? undefined : 1);
        draft.message('STRINGID_PKMNSWITCHEDATKANDDEF', atk);
        return;
      }
      case 'embargo':
        if (!target || draft.num(targetRef, 'embargo') > 0) return fail();
        draft.setVol(targetRef, 'embargo', 5);
        this.items.look(draft);
        draft.message('STRINGID_PKMNCANTUSEITEMSANYMORE', { eff: this.nameOf(draft, targetRef), effSide: targetRef.side });
        return;
      case 'telekinesis':
        // Tres turnos en el aire: todo le acierta (menos los que fulminan) y los de Tierra no le llegan.
        if (!target || draft.num(targetRef, 'telekinesis') > 0 || draft.num(targetRef, 'ingrain') > 0 || draft.num(targetRef, 'smackedDown') > 0 || draft.fieldNum('gravity') > 0 || NO_TELEKINESIS.has(String(target.speciesId))) return fail();
        draft.setVol(targetRef, 'telekinesis', 3);
        draft.message('STRINGID_HURLEDINTOTHEAIR', { eff: this.nameOf(draft, targetRef), effSide: targetRef.side });
        return;
      case 'corrosive_gas': {
        const eff = { atk: atk.atk, atkSide: atk.atkSide, eff: this.nameOf(draft, targetRef), effSide: targetRef.side };
        if (!target?.heldItemId || !this.canMoveItem(userRef, targetRef, target.heldItemId, draft)) return void draft.message('STRINGID_NOEFFECTONTARGET', eff);
        if (this.abilityOf(draft, targetRef) === 'sticky_hold') {
          this.abilities.popup(draft, targetRef);
          draft.message('STRINGID_NOEFFECTONTARGET', eff);
          return;
        }
        const item = this.catalog.items.get(target.heldItemId)?.name ?? '';
        draft.updatePokemon(targetRef.side, target.uid, { heldItemId: null });
        draft.message('STRINGID_PKMNITEMMELTED', { ...eff, item });
        return;
      }
      case 'dragon_cheer':
        // Bramido Dragón: al aliado, más críticos (dos niveles si es de tipo Dragón).
        if (!target || targetRef.side !== userRef.side || refKey(targetRef) === refKey(userRef) || draft.hasVolatile(targetRef, 'focus_energy') || draft.num(targetRef, 'dragonCheer') > 0) return fail();
        draft.setVol(targetRef, 'dragonCheer', this.typesOf(target, draft, targetRef).includes('dragon') ? 2 : 1);
        draft.message('STRINGID_PKMNGETTINGPUMPED', { eff: this.nameOf(draft, targetRef), effSide: targetRef.side });
        return;
      case 'happy_hour':
        // Hora Feliz: el doble de dinero al ganar (una vez por combate).
        if (userRef.side === 'player') draft.setField('happyHour', 1);
        return;
      case 'hold_hands':
        return;
      case 'celebrate':
        draft.message('STRINGID_CELEBRATEMESSAGE', {});
        return;
      case 'heal_block':
        if (!target || draft.num(targetRef, 'healBlock') > 0) return fail();
        if (this.abilities.aromaVeil(draft, targetRef)) return;
        draft.setVol(targetRef, 'healBlock', 5);
        draft.message('STRINGID_PKMNPREVENTEDFROMHEALING', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
        return;
      case 'healing_wish':
      case 'lunar_dance':
        // Deseo Cura / Danza Lunar: se debilita y el que entre en su sitio sale curado del todo.
        if (!this.canSwitchOut(draft, userRef)) return fail();
        draft.setField(`healingWish:${refKey(userRef)}`, move.effect.kind === 'lunar_dance' ? 2 : 1);
        this.dealDamage(draft, userRef, user.currentHp, 1, false);
        return;
      case 'imprison':
        if (draft.num(userRef, 'imprison') > 0 || (gen(this.catalog, 'imprison') < 5 && !this.foesOf(draft, userRef).some((f) => draft.pokemon(f)!.moves.some((m) => user.moves.some((u) => u.moveId === m.moveId))))) return fail();
        draft.setVol(userRef, 'imprison', 1);
        draft.message('STRINGID_PKMNSEALEDOPPONENTMOVE', atk);
        return;
      case 'jungle_healing':
      case 'life_dew': {
        // Cura Selvática / Bendición Lunar / Rocío Vital: 1/4 al usuario y a su aliado (y, los dos primeros, el estado).
        let any = false;
        for (const r of [userRef, ...(this.allyOf(draft, userRef) ? [this.allyOf(draft, userRef)!] : [])]) {
          const m = draft.pokemon(r)!;
          if (m.currentHp < m.stats.hp && draft.num(r, 'healBlock') === 0) {
            this.heal(draft, r, this.healShare(draft, r, 1 / 4));
            draft.message('STRINGID_PKMNREGAINEDHEALTH', { def: this.nameOf(draft, r), defSide: r.side });
            any = true;
          }
          if (move.effect.kind === 'jungle_healing' && m.status.kind !== 'none') {
            draft.updatePokemon(r.side, m.uid, { status: { kind: 'none' } });
            draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: r, status: m.status.kind });
            any = true;
          }
        }
        if (!any) return fail();
        return;
      }
      case 'laser_focus':
        draft.setVol(userRef, 'laserFocus', 2);
        draft.message('STRINGID_LASERFOCUS', atk);
        return;
      case 'lucky_chant':
        if (draft.fieldNum(`luckyChant:${userRef.side}`) > 0) return fail();
        draft.setField(`luckyChant:${userRef.side}`, 5);
        draft.message('STRINGID_SHIELDEDFROMCRITICALHITS', atk);
        return;
      case 'magic_coat':
        draft.setVol(userRef, 'magicCoat', 1);
        draft.message('STRINGID_PKMNSHROUDEDITSELF', atk);
        return;
      case 'snatch':
        draft.setVol(userRef, 'snatch', 1);
        draft.message('STRINGID_PKMNWAITSFORTARGET', atk);
        return;
      case 'magnet_rise':
        if (draft.num(userRef, 'magnetRise') > 0 || draft.num(userRef, 'ingrain') > 0 || draft.fieldNum('gravity') > 0) return fail();
        draft.setVol(userRef, 'magnetRise', 5);
        draft.message('STRINGID_PKMNLEVITATEDONELECTROMAGNETISM', atk);
        return;
      case 'octolock':
        if (!target || draft.num(targetRef, 'octolock') > 0) return fail();
        draft.setVol(targetRef, 'octolock', 1);
        draft.setVol(targetRef, 'trappedBy', refKey(userRef));
        draft.message('STRINGID_CANTESCAPEBECAUSEOFCURRENTMOVE', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
        return;
      case 'powder':
        if (!target) return fail();
        draft.setVol(targetRef, 'powder', 1);
        draft.message('STRINGID_COVEREDINPOWDER', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
        return;
      case 'psycho_shift': {
        // Psicocambio: le pasa su estado al objetivo.
        if (!target || user.status.kind === 'none' || target.status.kind !== 'none') return fail();
        const kind = user.status.kind;
        if (!this.tryStatus(draft, targetRef, kind, move, true)) return;
        draft.updatePokemon(userRef.side, user.uid, { status: { kind: 'none' } });
        draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: userRef, status: kind });
        return;
      }
      case 'purify':
        if (!target || target.status.kind === 'none') return fail();
        draft.updatePokemon(targetRef.side, target.uid, { status: { kind: 'none' } });
        draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: targetRef, status: target.status.kind });
        draft.message('STRINGID_ATTACKERCUREDTARGETSTATUS', this.pair(draft, userRef, targetRef));
        this.heal(draft, userRef, this.healShare(draft, userRef, 1 / 2));
        return;
      case 'reflect_type': {
        // Ni Arceus ni Silvally cambian de tipo, ni nadie teracristalizado.
        if (!target || /^(arceus|silvally)/.test(String(user.speciesId)) || this.gimmicks.activeTera(draft, userRef)) return fail();
        draft.setVol(userRef, 'types', this.typesOf(target, draft, targetRef).join(','));
        draft.message('STRINGID_REFLECTTARGETSTYPE', this.pair(draft, userRef, targetRef));
        return;
      }
      case 'overwrite_type': {
        // Anegar / Polvo Mágico: el objetivo pasa a ser de un solo tipo.
        const type = String(move.effect.params?.['type'] ?? 'water') as PokemonType;
        if (!target) return fail();
        const types = this.typesOf(target, draft, targetRef);
        if (types.length === 1 && types[0] === type) return fail();
        draft.setVol(targetRef, 'types', type);
        draft.message('STRINGID_TARGETCHANGEDTYPE', { def: this.nameOf(draft, targetRef), defSide: targetRef.side, buff1: type.toUpperCase() });
        return;
      }
      case 'third_type': {
        // Halloween / Condena Silvana: añade un tipo.
        const type = String(move.effect.params?.['type'] ?? 'ghost') as PokemonType;
        if (!target) return fail();
        const types = this.typesOf(target, draft, targetRef);
        if (types.includes(type)) return fail();
        draft.setVol(targetRef, 'types', [...types, type].join(','));
        draft.message('STRINGID_THIRDTYPEADDED', { def: this.nameOf(draft, targetRef), defSide: targetRef.side, buff1: type.toUpperCase() });
        return;
      }
      case 'revival_blessing': {
        // Plegaria Vital: revive a un debilitado del equipo con la mitad de los PS. El jugador lo elige
        // (PARTY_ACTION_CHOOSE_FAINTED_MON: battle.revive_choice y BattleEngine.revive); el rival, el primero.
        const owners = draft.side(userRef.side).trainerB ? draft.side(userRef.side).owners : undefined;
        const fainted = draft.parties[userRef.side].find((p, i) => p.currentHp === 0 && !p.isEgg && (!owners || owners[i] === userRef.slot));
        if (!fainted) return fail();
        if (userRef.side === 'player' && userRef.slot === 0 || userRef.side === 'player' && !owners) {
          draft.emit({ type: 'battle.revive_choice', battleId: draft.id, at: userRef });
          return;
        }
        draft.updatePokemon(userRef.side, fainted.uid, { currentHp: Math.max(1, Math.floor(fainted.stats.hp / 2)), status: { kind: 'none' } });
        draft.message('STRINGID_PKMNREVIVEDREADYTOFIGHT', { buff1: fainted.nickname ?? this.catalog.species.get(fainted.speciesId)?.name ?? '' });
        return;
      }
      case 'sketch': {
        // Esquema: copia para siempre el último movimiento del objetivo.
        const last = target ? draft.battler(targetRef)?.lastMoveId : null;
        const copied = last ? this.catalog.moves.get(last) : undefined;
        const i = user.moves.findIndex((m) => m.moveId === move.id);
        if (!copied || i < 0 || has(copied, 'sketchBanned') || user.moves.some((m) => m.moveId === last)) return fail();
        draft.updatePokemon(userRef.side, user.uid, { moves: user.moves.map((m, j) => (j === i ? { moveId: copied.id, pp: copied.pp, ppUps: 0 } : m)) });
        draft.message('STRINGID_PKMNSKETCHEDMOVE', { ...atk, buff1: copied.name });
        return;
      }
      case 'strength_sap': {
        // Absorbefuerza: cura lo que vale el Ataque del objetivo y se lo baja.
        if (!target || draft.battler(targetRef)!.stages.attack <= -6) return fail();
        const amount = applyStatStage(this.statsOf(draft, targetRef)!.stats.attack, draft.battler(targetRef)!.stages.attack);
        this.changeStat(draft, targetRef, 'attack', -1);
        this.heal(draft, userRef, amount);
        draft.message('STRINGID_PKMNENERGYDRAINED', { scr: this.nameOf(draft, targetRef), scrSide: targetRef.side });
        return;
      }
      case 'stuff_cheeks':
        // Atiborramiento: se come su baya y +2 Defensa.
        if (!user.heldItemId || !this.items.isBerryItem(user.heldItemId)) return fail();
        this.eatBerry(draft, userRef);
        this.changeStat(draft, userRef, 'defense', 2);
        return;
      case 'teatime': {
        // Hora del Té: todos se comen su baya.
        const eaters = draft.activeRefs().filter((r) => this.items.isBerryItem(draft.pokemon(r)?.heldItemId));
        if (eaters.length === 0) return fail();
        for (const r of eaters) this.eatBerry(draft, r);
        return;
      }
      case 'take_heart':
        if (user.status.kind !== 'none') {
          draft.updatePokemon(userRef.side, user.uid, { status: { kind: 'none' } });
          draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: userRef, status: user.status.kind });
        }
        this.changeStat(draft, userRef, 'spAttack', 1);
        this.changeStat(draft, userRef, 'spDefense', 1);
        return;
      case 'tar_shot':
        if (!target) return fail();
        this.changeStat(draft, targetRef, 'speed', -1);
        if (draft.num(targetRef, 'tarShot') === 0) {
          draft.setVol(targetRef, 'tarShot', 1);
          draft.message('STRINGID_PKMNBECAMEWEAKERTOFIRE', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
        }
        return;
      case 'topsy_turvy': {
        if (!target) return fail();
        const st = draft.battler(targetRef)!.stages;
        if (Object.values(st).every((v) => v === 0)) return fail();
        draft.updateBattler(targetRef, { stages: Object.fromEntries(Object.entries(st).map(([k, v]) => [k, -v])) as typeof st });
        draft.message('STRINGID_TOPSYTURVYSWITCHEDSTATS', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
        return;
      }
      case 'toxic_thread': {
        if (!target) return fail();
        const poisoned = this.tryStatus(draft, targetRef, 'poison', move, false);
        const slowed = this.changeStat(draft, targetRef, 'speed', -1);
        if (!poisoned && !slowed) return fail();
        return;
      }
      case 'transform':
        return this.transform(draft, userRef, targetRef);
      case 'heal_pulse': {
        // Pulso Cura (3/4 con Megadisparador), Cura Floral (2/3 con Campo de Hierba) y Batido.
        if (!target || target.currentHp === target.stats.hp) return fail();
        const launcher = this.abilityOf(draft, userRef) === 'mega_launcher' && has(move, 'pulseMove');
        const grassy = move.effect.params?.['boostTerrain'] !== undefined && this.terrain(draft) === move.effect.params['boostTerrain'];
        this.heal(draft, targetRef, this.healShare(draft, targetRef, launcher ? 3 / 4 : grassy ? 2 / 3 : 1 / 2));
        draft.message('STRINGID_PKMNREGAINEDHEALTH', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
        return;
      }
      default:
        draft.message('move_not_implemented', { move: move.id });
    }
  }

  // ------------------------------------------------------------- tanda 3b

  /** SwapBattlerMoveData, TrySwapAttractBattlerIds: lo que se sabía de cada uno de los dos se va con él a su sitio nuevo. */
  private followSwap(draft: BattleDraft, side: SideId): void {
    const [a, b] = [`${side}:0`, `${side}:1`];
    const other = (key: string): string => (key === a ? b : key === b ? a : key);
    // Quién ha actuado ya, qué había elegido cada uno y a quién adelanta su Garra Rápida.
    for (const set of [draft.acted, draft.quickClaw]) {
      const keys = [...set].map(other);
      set.clear();
      for (const key of keys) set.add(key);
    }
    const plans = [...draft.planned];
    draft.planned.clear();
    for (const [key, plan] of plans) draft.planned.set(other(key), plan);
    // De quién está enamorado cada rival y a quién lleva por los aires.
    for (const ref of draft.activeRefs(side === 'player' ? 'opponent' : 'player'))
      for (const key of ['infatuatedWith', 'skyDropTarget']) {
        const at = draft.vol(ref, key);
        if (typeof at === 'string') draft.setVol(ref, key, other(at));
      }
    for (const ref of draft.activeRefs(side)) draft.setVol(ref, 'swappedTurn', draft.turn);
    // El motor cambia también lo que falta del turno.
    draft.swapped = side;
  }

  /** Tipo con el que golpea el movimiento (Bola Clima, Poder Oculto, tablas, Don Natural, Electrificación…). */
  moveType(draft: BattleDraft, userRef: BattlerRef, move: Move): PokemonType {
    const user = draft.pokemon(userRef);
    if (!user) return move.type;
    let type: PokemonType = move.type;
    const item = (id: unknown) => (typeof id === 'string' ? this.catalog.items.get(id) : undefined);
    switch (move.effect.kind) {
      case 'weather_ball':
        type = weatherBallType(draft.weather.weather);
        break;
      case 'tera_blast':
        type = this.gimmicks.activeTera(draft, userRef) ?? type;
        break;
      case 'revelation_dance':
        type = this.typesOf(user, draft, userRef)[0] ?? move.type;
        break;
      case 'natural_gift': {
        const gift = item(draft.vol(userRef, 'usedItem') ?? user.heldItemId)?.naturalGift;
        if (gift) type = gift.type as PokemonType;
        break;
      }
      case 'terrain_pulse': {
        const terrain = this.terrain(draft);
        if (terrain && this.grounded(draft, userRef)) type = (TERRAIN_TYPE[terrain] ?? move.type) as PokemonType;
        break;
      }
      default:
        type = ownMoveType(user, move, this.catalog) ?? type;
        break;
    }
    // Piel Celeste, Feérica, Helada, Eléctrica, Dragón, Normalidad y Voz Fluida.
    type = this.ateType(draft, userRef, move, type) ?? type;
    if (draft.num(userRef, 'electrified') > 0) return 'electric';
    if (type === 'normal' && draft.fieldNum('ionDeluge') === draft.turn && draft.field['ionDeluge'] !== undefined) return 'electric';
    return type;
  }

  /** !CanBattlerAvoidContactEffects: Impulso Remoto, los Protectores y el Guante de Boxeo evitan lo que hace el contacto. */
  makesContact(draft: BattleDraft, userRef: BattlerRef, move: Move): boolean {
    const effect = this.items.info(draft.pokemon(userRef))?.effect;
    return move.flags.makesContact && this.abilityOf(draft, userRef) !== 'long_reach' && effect !== 'protective_pads' && !(move.flags.punch && effect === 'punching_glove');
  }

  /** Lo que el cálculo necesita de las habilidades del entorno (aliados, ruina, auras, Cálculo Final…). */
  private abilityContext(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): NonNullable<DamageContext['abilityContext']> {
    const alive = (r: BattlerRef): boolean => (draft.pokemon(r)?.currentHp ?? 0) > 0;
    const allyAbility = (r: BattlerRef): string | undefined => {
      const a = this.allyOf(draft, r);
      return a ? this.abilityOf(draft, a) : undefined;
    };
    const ruin = (exclude: BattlerRef): string[] => draft.activeRefs().filter((r) => refKey(r) !== refKey(exclude) && alive(r)).map((r) => this.abilityOf(draft, r)).filter((a) => a.endsWith('_of_ruin'));
    const contact = this.makesContact(draft, userRef, move);
    const out: Record<string, unknown> = {
      attackerAlly: allyAbility(userRef),
      defenderAlly: allyAbility(targetRef),
      ruinAgainstAttacker: ruin(userRef),
      ruinAgainstDefender: ruin(targetRef),
      auras: draft.activeRefs().filter(alive).map((r) => this.abilityOf(draft, r)).filter((a) => ['fairy_aura', 'dark_aura', 'aura_break'].includes(a)),
      attackerMovesLast: draft.activeRefs().filter(alive).every((r) => refKey(r) === refKey(userRef) || draft.acted.has(refKey(r))),
      defenderJustEntered: (draft.battler(targetRef)?.turnsOnField ?? 1) === 0 && draft.turn > 1,
      faintedAllies: draft.parties[userRef.side].filter((p) => p.currentHp === 0 && !p.isEgg).length,
      flashFire: draft.num(userRef, 'flashFire') > 0,
      attackerParadox: draft.vol(userRef, 'paradoxStat'),
      defenderParadox: draft.vol(targetRef, 'paradoxStat'),
      slowStart: draft.num(userRef, 'slowStart') > 0,
      terrain: this.terrain(draft),
      sheerForce: move.secondaryEffects.some((e) => (e.chance !== null && e.chance < 100) || e.params?.['sheerForceOverride'] === true),
      contact,
    };
    for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
    return out as NonNullable<DamageContext['abilityContext']>;
  }

  /** Tipo que pone una habilidad al movimiento (Piel Celeste…), o null. */
  ateType(draft: BattleDraft, userRef: BattlerRef, move: Move, type: PokemonType): PokemonType | null {
    return abilityMoveType(this.abilityOf(draft, userRef), move, type);
  }

  /** Lo que potencian Piel Celeste, Normalidad y compañía (B_ATE_MULTIPLIER). */
  private ateBoost(draft: BattleDraft, userRef: BattlerRef, move: Move): number {
    const ability = this.abilityOf(draft, userRef);
    if (ability === 'liquid_voice' || !this.ateType(draft, userRef, move, move.type)) return 1;
    return gen(this.catalog, 'ateMultiplier') >= 7 ? 1.2 : ability === 'normalize' ? 1 : 1.3;
  }

  /** Físico o especial según cuál haría más daño (Ataque frente a At. Esp.). */
  private bestCategory(draft: BattleDraft, userRef: BattlerRef): Move['category'] {
    const mon = this.statsOf(draft, userRef)!;
    const st = draft.battler(userRef)!.stages;
    return applyStatStage(mon.stats.attack, st.attack) > applyStatStage(mon.stats.spAttack, st.spAttack) ? 'physical' : 'special';
  }

  /**
   * Atacante y defensor para el cálculo: con las estadísticas cambiadas (Truco Fuerza, Isoguardia…), Zona Extraña
   * (Defensa ↔ Def. Esp.), Plancha Corporal (Defensa como Ataque), Juego Sucio (el Ataque del objetivo) y Psicocarga
   * (la Defensa del objetivo en un movimiento especial).
   */
  private calcSides(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move) {
    let attacker = this.statsOf(draft, userRef)!;
    let defender = this.statsOf(draft, targetRef)!;
    let attackerStages = draft.battler(userRef)!.stages;
    let defenderStages = draft.battler(targetRef)!.stages;
    if (draft.fieldNum('wonderRoom') > 0) defender = { ...defender, stats: { ...defender.stats, defense: defender.stats.spDefense, spDefense: defender.stats.defense } };
    if (move.effect.kind === 'body_press') {
      attacker = { ...attacker, stats: { ...attacker.stats, attack: attacker.stats.defense } };
      attackerStages = { ...attackerStages, attack: attackerStages.defense };
    }
    if (move.effect.kind === 'foul_play') {
      attacker = { ...attacker, stats: { ...attacker.stats, attack: defender.stats.attack } };
      attackerStages = { ...attackerStages, attack: defenderStages.attack };
    }
    if (move.effect.kind === 'psyshock') {
      defender = { ...defender, stats: { ...defender.stats, spDefense: defender.stats.defense } };
      defenderStages = { ...defenderStages, spDefense: defenderStages.defense };
    }
    // Guardia Baja / Espada Santa: ignoran los cambios de Defensa del objetivo.
    if (has(move, 'ignoresTargetDefenseEvasionStages')) defenderStages = { ...defenderStages, defense: Math.min(0, defenderStages.defense), spDefense: Math.min(0, defenderStages.spDefense) };
    return { attacker, defender, attackerStages, defenderStages };
  }

  /** Lo que la Teracristalización cambia en el cálculo: el multiplicador por tipo (GetTeraMultiplier) y los 60 de potencia. */
  private teraContext(draft: BattleDraft, userRef: BattlerRef, move: Move): Pick<DamageContext, 'stabMultiplier' | 'minimumPower'> {
    const tera = this.gimmicks.activeTera(draft, userRef);
    // Los Votos juntos cuentan como propios si lo son de cualquiera de los dos.
    if (!tera) return draft.num(userRef, 'pledgeStab') > 0 && !this.typesOf(draft.pokemon(userRef)!, draft, userRef).includes(move.type) ? { stabMultiplier: 1.5 } : {};
    const base = this.baseTypesOf(draft.pokemon(userRef)!, draft, userRef).includes(move.type);
    const boosted = tera === 'stellar' && this.gimmicks.stellarBoosted(draft, userRef, move.type);
    const adaptable = this.abilityOf(draft, userRef) === 'adaptability';
    const stabMultiplier = tera === 'stellar' ? (base ? (boosted ? 2 : 1.5) : boosted ? 1.2 : 1)
      : move.type === tera ? (base ? (adaptable ? 2.25 : 2) : adaptable ? 2 : 1.5) : base ? 1.5 : 1;
    // Los movimientos flojos del teratipo suben a 60 de potencia (ni de prioridad, ni de varios golpes, ni los que dependen de los PS).
    const lifts = (move.type === tera || boosted) && move.power > 1 && !move.strikeCount && !move.multiHit && move.priority <= 0 && !['power_based_on_user_hp', 'power_based_on_target_hp'].includes(move.effect.kind);
    return { stabMultiplier, ...(lifts ? { minimumPower: 60 } : {}) };
  }

  /** Factores de daño que no lleva el cálculo: de tipo (`type`) y otros (`other`). */
  private extraFactor(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move, targetTypes: readonly PokemonType[], effectiveness: number): { type: number; other: number } {
    let type = 1;
    let other = 1;
    const chart = this.catalog.typeChart;
    // Levitón, Telequinesis y el Globo Helio: los de Tierra no llegan (Mil Flechas sí).
    if (move.type === 'ground' && !has(move, 'ignoreTypeIfFlyingAndUngrounded') && !this.grounded(draft, targetRef, true) && !targetTypes.includes('flying')) type = 0;
    // Liofilización: supereficaz contra el tipo del argumento (Agua).
    if (move.effect.kind === 'super_effective_on_arg') {
      const arg = String(move.effect.params?.['type'] ?? 'water') as PokemonType;
      if (targetTypes.includes(arg)) type *= 2 / chart.effectiveness(move.type, [arg]);
    }
    // Plancha Voladora: también cuenta como Volador.
    if (move.effect.kind === 'two_typed_move') type *= chart.effectiveness(String(move.effect.params?.['type'] ?? 'flying') as PokemonType, targetTypes);
    // Alquitranazo: el fuego le hace el doble.
    if (move.type === 'fire' && draft.num(targetRef, 'tarShot') > 0) type *= 2;
    // Colisión / Electroderrape: ×1,33 si es supereficaz.
    if (move.effect.kind === 'collision_course' && effectiveness * type > 1) other *= 5461 / 4096;
    // El tipo Astral es supereficaz contra los teracristalizados.
    if (move.type === 'stellar' && this.gimmicks.activeTera(draft, targetRef)) type *= 2;
    // Tajo Supremo, Embate Supremo, Cañón Dinamax: el doble contra un Pokémon con Dinamax.
    if (move.effect.kind === 'dynamax_double_dmg' && activeGimmick(draft, targetRef) === 'dynamax') other *= 2;
    // Asalto Espadón: el que lo usó recibe el doble hasta su siguiente turno.
    if (draft.num(targetRef, 'glaiveRush') > 0) other *= 2;
    if (this.partlyProtected(draft, targetRef, move)) other *= 0.25;
    // En Champions, lo que atraviesa una protección con Puño Invisible hace un cuarto.
    else if (gen(this.catalog, 'unseenFistPiercingDrill') >= CHAMPIONS && draft.hasVolatile(targetRef, 'protect') && this.drillsThrough(draft, userRef, move)) other *= 0.25;
    // Teracaparazón (Terapagos con los PS al máximo): todo es poco eficaz, incluido lo de Alquitranazo, salvo lo que no afecta.
    const shell = draft.pokemon(targetRef);
    if (effectiveness * type > 0 && shell?.currentHp === shell?.stats.hp && this.abilityOf(draft, targetRef) === 'tera_shell' && String(shell?.speciesId) === 'terapagos_terastal') type = 0.5 / effectiveness;
    return { type, other };
  }

  /** Protección que para el movimiento contra ese objetivo (protect, spiky_shield, wide_guard…) o null. */
  private protectionAgainst(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): string | null {
    if (targetRef.side === userRef.side && targetRef.slot === userRef.slot) return null;
    // Los movimientos Z y Dinamax de daño atraviesan la protección (un cuarto del daño), salvo Maxibarrera.
    if (this.piercesProtection(move) && draft.vol(targetRef, 'protectMethod') !== 'max_guard') return null;
    const foe = targetRef.side !== userRef.side;
    const guarded = (method: (typeof SIDE_PROTECT)[number]): boolean => draft.field[`${method}:${targetRef.side}`] !== undefined && draft.fieldNum(`${method}:${targetRef.side}`) === draft.turn;
    // Truco Defensa para los de estado, también los que atraviesan lo demás.
    if (guarded('crafty_shield') && move.category === 'status' && foe) return 'crafty_shield';
    // MoveIgnoresProtect: Amago, Golpe Umbrío y los demás que atraviesan cualquier otra protección.
    if (!move.flags.protectable) return null;
    if (guarded('wide_guard') && (move.target === 'all_opponents' || move.target === 'all_others') && move.category !== 'status') return 'wide_guard';
    if (guarded('quick_guard') && move.priority > 0 && foe) return 'quick_guard';
    if (guarded('mat_block') && move.category !== 'status' && foe) return 'mat_block';
    // Puño Invisible y Taladro Perforante: los de contacto atraviesan la protección de uno (Gen 8-9).
    if (this.drillsThrough(draft, userRef, move) && draft.vol(targetRef, 'protectMethod') !== 'max_guard') return null;
    if (!draft.hasVolatile(targetRef, 'protect') || !foe) return null;
    const method = String(draft.vol(targetRef, 'protectMethod') ?? 'protect');
    if (DAMAGE_ONLY_PROTECT.has(method) && move.category === 'status') return null;
    return method;
  }

  /** ¿Atraviesa la protección por su habilidad? (Puño Invisible). */
  private drillsThrough(draft: BattleDraft, userRef: BattlerRef, move: Move): boolean {
    return ['unseen_fist', 'piercing_drill'].includes(this.abilityOf(draft, userRef)) && this.makesContact(draft, userRef, move);
  }

  /** ¿Atraviesa la protección con parte del daño? (Movimientos Z y Dinamax). */
  private piercesProtection(move: Move): boolean {
    return !!move.special && move.category !== 'status';
  }

  /** GetProtectType == PROTECT_TYPE_SINGLE: protegido él mismo ante un movimiento Z o Dinamax (×0,25). */
  private partlyProtected(draft: BattleDraft, targetRef: BattlerRef, move: Move): boolean {
    return this.piercesProtection(move) && draft.hasVolatile(targetRef, 'protect') && draft.vol(targetRef, 'protectMethod') !== 'max_guard';
  }

  /** HandleSetEffectFeint: el golpe deja sin protección a quien la tenía y a todo su lado (Amago, Golpe Umbrío…); si no había, no dice nada. */
  private breakProtection(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, text: string): void {
    let broke = false;
    // La suya, salvo Maxibarrera.
    if (draft.hasVolatile(targetRef, 'protect') && draft.vol(targetRef, 'protectMethod') !== 'max_guard') {
      draft.removeVolatile(targetRef, 'protect');
      draft.setVol(targetRef, 'protectStreak', undefined);
      broke = true;
    }
    // Las de todo el lado.
    for (const method of SIDE_PROTECT) {
      const key = `${method}:${targetRef.side}`;
      if (draft.field[key] === undefined || draft.fieldNum(key) !== draft.turn) continue;
      draft.setField(key, undefined);
      broke = true;
    }
    if (broke) draft.message(text === 'B_MSG_FEINT' ? 'STRINGID_FELLFORFEINT' : 'STRINGID_BROKETHROUGHPROTECTION', this.pair(draft, userRef, targetRef));
  }

  /** Barbed: Barrera Espinosa daña 1/8, Escudo Real baja el Ataque, Búnker envenena, Obstrucción baja la Defensa… */
  private protectContact(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, method: string): void {
    const user = draft.pokemon(userRef);
    if (!user || user.currentHp === 0) return;
    switch (method) {
      case 'spiky_shield':
        this.indirect(draft, userRef, Math.max(1, Math.floor(user.stats.hp / 8)));
        draft.message('STRINGID_PKMNHURTSWITH', { atk: this.nameOf(draft, userRef), atkSide: userRef.side, def: this.nameOf(draft, targetRef), defSide: targetRef.side, buff1: this.catalog.moves.get('spiky_shield')?.name ?? 'Spiky Shield' });
        return;
      case 'kings_shield':
        this.changeStatBy(draft, userRef, 'attack', gen(this.catalog, 'kingsShieldLowerAtk') >= 8 ? -1 : -2, targetRef);
        return;
      case 'obstruct':
        this.changeStatBy(draft, userRef, 'defense', -2, targetRef);
        return;
      case 'silk_trap':
        this.changeStatBy(draft, userRef, 'speed', -1, targetRef);
        return;
      case 'baneful_bunker':
        this.tryStatus(draft, userRef, 'poison', STRUGGLE, false, targetRef);
        return;
      case 'burning_bulwark':
        this.tryStatus(draft, userRef, 'burn', STRUGGLE, false, targetRef);
        return;
      default:
        return;
    }
  }

  /** ¿Tiene a alguien en el banquillo por quien cambiarse? (con dos entrenadores en un lado, de los suyos). */
  canSwitchOut(draft: BattleDraft, ref: BattlerRef): boolean {
    if (isCommanderActive(draft, ref)) return false;
    const owners = draft.side(ref.side).owners;
    return draft.parties[ref.side].some((p, i) => p.currentHp > 0 && !p.isEgg && !draft.active[ref.side].some((b) => b?.pokemonUid === p.uid) && (!owners || owners[i] === ref.slot));
  }

  /** Pide al motor que retire al usuario (Ida y Vuelta, Relevo…) cuando acabe el movimiento. */
  private requestSwitchOut(draft: BattleDraft, ref: BattlerRef, batonPass: boolean, shedTail: boolean, also = false): boolean {
    if ((draft.pokemon(ref)?.currentHp ?? 0) === 0 || !this.canSwitchOut(draft, ref)) return false;
    // En un combate salvaje, el Pokémon salvaje no tiene a quién llamar.
    if (draft.kind === 'wild' && ref.side === 'opponent') return false;
    // `also`: detrás de quien ya se iba, en vez de en su lugar.
    if (also && draft.switchOut) draft.moreSwitchOuts.push({ ref, batonPass, shedTail });
    else draft.switchOut = { ref, batonPass, shedTail };
    return true;
  }

  /** Lo que pasa Relevo (o Autotomía de cola, solo el sustituto) al que entra. */
  passedState(draft: BattleDraft, ref: BattlerRef, batonPass: boolean, shedTail: boolean): { stages?: ActiveBattler['stages']; volatiles: VolatileStatus[]; vol: Record<string, number | string> } {
    const b = draft.battler(ref);
    const vol: Record<string, number | string> = {};
    if (!b) return { volatiles: [], vol };
    if (shedTail) {
      const sub = draft.vol(ref, 'substitute');
      if (sub !== undefined) vol['substitute'] = sub;
      return { volatiles: [], vol };
    }
    if (!batonPass) return { volatiles: [], vol };
    for (const key of BATON_PASS_VOL) {
      const v = b.vol?.[key];
      if (v !== undefined) vol[key] = v;
    }
    for (const [k, v] of Object.entries(b.vol ?? {})) if (k.startsWith('stat:')) vol[k] = v;
    return { stages: b.stages, volatiles: b.volatiles.filter((v) => v === 'confusion' || v === 'focus_energy'), vol };
  }

  /** Quita las trampas (Púas, Púas Tóxicas, Trampa Rocas, Red Viscosa) de un lado, con sus textos. */
  clearHazards(draft: BattleDraft, userRef: BattlerRef, side: SideId): void {
    const c = draft.conditions[side];
    const atk = { atk: this.nameOf(draft, userRef), atkSide: userRef.side };
    if (c.spikesLayers) draft.message('STRINGID_PKMNBLEWAWAYSPIKES', atk);
    if (c.toxicSpikesLayers) draft.message('STRINGID_PKMNBLEWAWAYTOXICSPIKES', atk);
    if (c.stealthRock) draft.message('STRINGID_PKMNBLEWAWAYSTEALTHROCK', atk);
    if (c.stickyWeb) draft.message('STRINGID_PKMNBLEWAWAYSTICKYWEB', atk);
    if (c.steelsurge) draft.message('STRINGID_PKMNBLEWAWAYSHARPSTEEL', atk);
    draft.conditions[side] = { ...c, spikesLayers: 0, toxicSpikesLayers: 0, stealthRock: false, stickyWeb: false, steelsurge: false };
  }

  /** Quita el campo (Despejar, Giro Hielo, Allanador). */
  clearTerrain(draft: BattleDraft): void {
    const terrain = this.terrain(draft);
    if (!terrain) return;
    draft.setField('terrain', undefined);
    draft.setField('terrainTurns', undefined);
    draft.emit({ type: 'battle.terrain_changed', battleId: draft.id, terrain: 'none' });
    draft.message({ electric: 'STRINGID_ELECTRICTERRAINENDS', grassy: 'STRINGID_GRASSYTERRAINENDS', misty: 'STRINGID_MISTYTERRAINENDS', psychic: 'STRINGID_PSYCHICTERRAINENDS' }[terrain] ?? 'STRINGID_GRASSYTERRAINENDS', {});
  }

  /** Espectro Ladrón: las subidas del objetivo pasan al usuario. */
  private stealStats(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef): void {
    const a = { ...draft.battler(userRef)!.stages } as Record<string, number>;
    const b = { ...draft.battler(targetRef)!.stages } as Record<string, number>;
    let any = false;
    for (const [k, v] of Object.entries(b)) {
      if (v <= 0) continue;
      a[k] = clampStage((a[k] ?? 0) + v);
      b[k] = 0;
      any = true;
    }
    if (!any) return;
    draft.message('STRINGID_SPECTRALTHIEFSTEAL', { atk: this.nameOf(draft, userRef), atkSide: userRef.side });
    draft.updateBattler(userRef, { stages: a as ActiveBattler['stages'] });
    draft.updateBattler(targetRef, { stages: b as ActiveBattler['stages'] });
  }

  /** Se come la baya que lleva ya mismo (Atiborramiento, Hora del Té). */
  private eatBerry(draft: BattleDraft, ref: BattlerRef): void {
    const mon = draft.pokemon(ref);
    if (!mon?.heldItemId) return;
    if (!this.items.checkBerries(draft, ref, (n) => this.heal(draft, ref, n, false, true), () => this.scr(draft, ref), this.raiseByItem(draft, ref), true)) this.items.consume(draft, ref);
    draft.setVol(ref, 'ateBerry', 1);
  }

  /** Lanzamiento: el objeto lanzado hace su efecto (orbes, Bola Luminosa, Roca del Rey, bayas…). */
  private flingEffect(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef): void {
    const id = draft.vol(userRef, 'usedItem');
    const item = typeof id === 'string' ? this.catalog.items.get(id) : undefined;
    // Polvo Escudo y el Manto Opaco paran el efecto (IsMoveEffectBlockedByTarget).
    if (!item || this.abilityOf(draft, targetRef) === 'shield_dust' || this.items.info(draft.pokemon(targetRef))?.effect === 'covert_cloak') return;
    switch (item.holdEffect) {
      case 'flame_orb':
        this.tryStatus(draft, targetRef, 'burn', STRUGGLE, false);
        return;
      case 'toxic_orb':
        this.tryStatus(draft, targetRef, 'toxic', STRUGGLE, false);
        return;
      case 'light_ball':
        this.tryStatus(draft, targetRef, 'paralysis', STRUGGLE, false);
        return;
      case 'type_power':
        // Flecha Venenosa.
        if (item.holdType === 'poison') this.tryStatus(draft, targetRef, 'poison', STRUGGLE, false);
        return;
      case 'mental_herb':
        // Las hierbas le hacen su efecto a quien las recibe.
        return this.lend(draft, targetRef, item.id, () => this.mentalHerb(draft, targetRef));
      case 'white_herb':
        return this.lend(draft, targetRef, item.id, () => this.items.whiteHerb(draft, targetRef, () => this.scr(draft, targetRef)));
      case 'flinch':
        if (!draft.acted.has(refKey(targetRef))) draft.addVolatile(targetRef, 'flinch');
        return;
      default:
        // El objetivo se come la baya lanzada.
        if (item.pocket === 'berries') this.lend(draft, targetRef, item.id, () => this.eatBerry(draft, targetRef));
    }
  }

  /** Usa `use` como si llevara ese objeto, y después vuelve a llevar el suyo. */
  private lend(draft: BattleDraft, ref: BattlerRef, itemId: PokemonData['heldItemId'], use: () => void): void {
    const mon = draft.pokemon(ref)!;
    draft.updatePokemon(ref.side, mon.uid, { heldItemId: itemId });
    use();
    draft.updatePokemon(ref.side, mon.uid, { heldItemId: mon.heldItemId });
  }

  /** Bilis y Núcleo Castigo: ¿se le puede anular la habilidad? (no si ya lo está, si es de las que no se dejan o con Escudo Habilidad). */
  private canSuppress(draft: BattleDraft, ref: BattlerRef): boolean {
    const raw = this.abilities.raw(draft, ref);
    return raw !== 'none' && !this.abilities.flagged(raw, 'cantBeSuppressed') && this.items.info(draft.pokemon(ref))?.effect !== 'ability_shield';
  }

  /** Imitación, Decalcomanía, Danza Amiga, Intercambio, Bilis, Onda Simple y Abatidoras (HandleSetEffectOverwriteAbility y compañía). */
  private abilityMove(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): void {
    const fail = (): void => draft.message('STRINGID_BUTITFAILED', {});
    const target = draft.pokemon(targetRef);
    if (!target) return fail();
    const kind = move.effect.kind;
    const ab = this.abilities;
    const shielded = (ref: BattlerRef): boolean => {
      const item = this.items.info(draft.pokemon(ref));
      if (item?.effect !== 'ability_shield') return false;
      draft.message('STRINGID_ABILITYSHIELDPROTECTS', { ...this.scr(draft, ref), atk: this.nameOf(draft, ref), atkSide: ref.side, item: item.item.name });
      return true;
    };
    // Las de verdad, aunque Gas Reactivo las tenga anuladas.
    const mine = ab.raw(draft, userRef);
    const theirs = ab.raw(draft, targetRef);
    const pair = { ...this.pair(draft, userRef, targetRef), atkAbility: ab.name(mine), defAbility: ab.name(theirs) };
    if (kind === 'gastro_acid') {
      if (theirs === 'none' || ab.flagged(theirs, 'cantBeSuppressed')) return fail();
      if (shielded(targetRef)) return;
      ab.set(draft, targetRef, 'none');
      draft.message('STRINGID_PKMNSABILITYSUPPRESSED', pair);
      return;
    }
    if (kind === 'skill_swap') {
      if (ab.flagged(mine, 'cantBeSwapped') || ab.flagged(theirs, 'cantBeSwapped')) return fail();
      if (shielded(userRef) || shielded(targetRef)) return;
      ab.set(draft, userRef, theirs);
      ab.set(draft, targetRef, mine);
      draft.message('STRINGID_PKMNSWAPPEDABILITIES', pair);
      // B_SKILL_SWAP (Gen 4+): cada una actúa como si acabara de salir, una sola vez.
      if (gen(this.catalog, 'skillSwap') >= 4) for (const ref of [userRef, targetRef]) ab.onEntry(draft, ref);
      return;
    }
    // Las demás escriben una habilidad encima: la del objetivo en el usuario (y su aliado), la del usuario en el objetivo o una fija.
    const copies = kind === 'role_play' || kind === 'doodle';
    const fixed = String(move.effect.params?.['overwriteAbility'] ?? '');
    const ability = copies ? theirs : kind === 'entrainment' ? mine : fixed;
    if (!ability || ((copies || kind === 'entrainment') && ab.flagged(ability, 'cantBeCopied'))) return fail();
    const ally = kind === 'doodle' ? this.allyOf(draft, userRef) : null;
    const refs = copies ? [userRef, ...(ally ? [ally] : [])] : [targetRef];
    const open = refs.filter((r) => ab.raw(draft, r) !== ability && !ab.flagged(ab.raw(draft, r), 'cantBeOverwritten'));
    if (open.length === 0) return fail();
    for (const ref of open) {
      if (shielded(ref)) continue;
      ab.set(draft, ref, ability);
      ab.popup(draft, ref, ability);
      const eff = { eff: this.nameOf(draft, ref), effSide: ref.side, defAbility: ab.name(ability) };
      draft.message(copies ? 'STRINGID_PKMNCOPIEDFOE' : 'STRINGID_PKMNACQUIREDABILITY', { ...pair, ...eff, ...(copies ? { atk: eff.eff, atkSide: ref.side } : {}) });
      const mon = draft.pokemon(ref);
      if (mon && ['insomnia', 'vital_spirit'].includes(ability) && mon.status.kind === 'sleep') {
        draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
        draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: ref, status: 'sleep' });
      }
      ab.onEntry(draft, ref);
    }
  }

  /**
   * Guarda lo que tenía el Pokémon antes de cambios que solo duran en el campo (Transformación, Mimético), para
   * devolverlo al retirarse, debilitarse o acabar el combate.
   */
  saveOriginal(draft: BattleDraft, side: SideId, mon: PokemonData): void {
    const key = `original:${side}:${mon.uid}`;
    if (draft.field[key] !== undefined) return;
    draft.setField(key, JSON.stringify({ speciesId: mon.speciesId, stats: mon.stats, moves: mon.moves, abilityId: mon.abilityId, shiny: mon.shiny }));
  }

  /** Devuelve lo guardado por saveOriginal (los PP que gastó transformado no cuentan; los suyos, sí). */
  restoreOriginal(draft: BattleDraft, side: SideId, uid: PokemonData['uid']): void {
    const key = `original:${side}:${uid}`;
    const raw = draft.field[key];
    if (typeof raw !== 'string') return;
    draft.setField(key, undefined);
    const mon = draft.pokemonByUid(side, uid);
    if (!mon) return;
    const original = JSON.parse(raw) as Pick<PokemonData, 'speciesId' | 'stats' | 'moves' | 'abilityId' | 'shiny'>;
    draft.updatePokemon(side, uid, { ...original, stats: { ...original.stats, hp: mon.stats.hp } });
  }

  /** Transformación: copia especie, estadísticas (menos PS), cambios, tipos, habilidad y movimientos con 5 PP. */
  private transform(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef): void {
    const user = draft.pokemon(userRef);
    const target = draft.pokemon(targetRef);
    const blocked = (draft.num(userRef, 'transformed') > 0 && gen(this.catalog, 'transformUserFail') >= 5)
      || (draft.num(targetRef, 'transformed') > 0 && gen(this.catalog, 'transformTargetFail') >= 2)
      || (draft.num(targetRef, 'substitute') > 0 && gen(this.catalog, 'transformSubstituteFail') >= 5)
      || (typeof draft.vol(targetRef, 'semi') === 'string' && gen(this.catalog, 'transformSemiInvFail') >= 2)
      || draft.illusion(targetRef) !== null;
    if (!user || !target || blocked) return void draft.message('STRINGID_BUTITFAILED', {});
    this.saveOriginal(draft, userRef.side, user);
    const copy = this.statsOf(draft, targetRef)!;
    const changed = draft.updatePokemon(userRef.side, user.uid, {
      speciesId: target.speciesId,
      stats: { ...copy.stats, hp: user.stats.hp },
      abilityId: target.abilityId,
      ...(gen(this.catalog, 'transformShiny') >= 4 ? { shiny: target.shiny } : {}),
      moves: target.moves.map((m) => ({ moveId: m.moveId, pp: 5, ppUps: 0 })),
    });
    draft.updateBattler(userRef, { stages: { ...draft.battler(targetRef)!.stages } });
    draft.setVol(userRef, 'types', this.typesOf(target, draft, targetRef).join(','));
    this.abilities.set(draft, userRef, this.abilities.raw(draft, targetRef));
    draft.setVol(userRef, 'transformed', 1);
    draft.emit({ type: 'battle.form_changed', battleId: draft.id, at: userRef, pokemon: changed, silent: true });
    draft.message('STRINGID_PKMNTRANSFORMEDINTO', { atk: this.nameOf(draft, userRef), atkSide: userRef.side, buff1: this.catalog.species.get(target.speciesId)?.name ?? '' });
  }

  /** Venganza (Bide): almacena dos turnos y devuelve el doble del daño recibido al último que le golpeó. */
  private bide(draft: BattleDraft, userRef: BattlerRef, move: Move, continuing: boolean): void {
    const atk = { atk: this.nameOf(draft, userRef), atkSide: userRef.side };
    draft.emit({ type: 'battle.move_used', battleId: draft.id, user: userRef, moveId: move.id, targets: [] });
    if (!continuing || draft.vol(userRef, 'bide') === undefined) {
      draft.setVol(userRef, 'bide', 2);
      draft.setVol(userRef, 'bideDamage', 0);
      draft.setVol(userRef, 'lockMove', move.id);
      draft.message('STRINGID_PKMNSTORINGENERGY', atk);
      return;
    }
    const left = draft.num(userRef, 'bide') - 1;
    if (left > 0) {
      draft.setVol(userRef, 'bide', left);
      draft.message('STRINGID_PKMNSTORINGENERGY', atk);
      return;
    }
    const stored = draft.num(userRef, 'bideDamage');
    const by = draft.vol(userRef, 'lastHitBy');
    for (const key of ['bide', 'bideDamage', 'lockMove']) draft.setVol(userRef, key, undefined);
    draft.message('STRINGID_PKMNUNLEASHEDENERGY', atk);
    const target = typeof by === 'string' ? draft.refOf(by) : null;
    if (stored === 0 || !target || (draft.pokemon(target)?.currentHp ?? 0) === 0) return void draft.message('STRINGID_BUTITFAILED', {});
    if (this.catalog.typeChart.effectiveness('normal', this.typesOf(draft.pokemon(target)!, draft, target)) === 0) return this.immune(draft, target);
    this.dealDamage(draft, target, stored * 2, 1, false);
  }

  /** Golpe de Premonición / Deseo Oculto al llegar: daño calculado ahora, sin las etapas de quien lo usó. */
  futureAttack(draft: BattleDraft, targetRef: BattlerRef, userKey: string, moveId: string): void {
    const move = this.catalog.moves.get(moveId);
    const [side, uid] = userKey.split(':');
    const user = side === 'player' || side === 'opponent' ? draft.pokemonByUid(side, (uid ?? '') as PokemonData['uid']) : null;
    const target = draft.pokemon(targetRef);
    const b = draft.battler(targetRef);
    if (!move || !user || !target || !b) return;
    draft.message('STRINGID_PKMNTOOKATTACK', { def: this.nameOf(draft, targetRef), defSide: targetRef.side, buff1: move.name });
    const c = draft.conditions[targetRef.side];
    const result = this.damage.calculate(
      {
        attacker: { pokemon: user, types: this.typesOf(user), stages: NEUTRAL_STAGES, abilityId: user.abilityId },
        defender: { pokemon: target, types: this.typesOf(target, draft, targetRef), stages: b.stages, abilityId: target.abilityId },
        move, weather: draft.weather.weather, typeChart: this.catalog.typeChart, rules: this.catalog, isDoubleBattle: draft.isDouble, targetsCount: 1,
        screens: { reflect: c.reflectTurns > 0, lightScreen: c.lightScreenTurns > 0 || (c.auroraVeilTurns ?? 0) > 0 },
        forceCritical: false,
      },
      this.random,
    );
    if (result.immune) return this.immune(draft, targetRef);
    this.dealDamage(draft, targetRef, result.damage, result.effectiveness, false);
    this.sayEffectiveness(draft, result.effectiveness);
  }

  /** Trampas al entrar (Púas, Púas Tóxicas, Trampa Rocas, Red Viscosa). */
  entryHazards(draft: BattleDraft, ref: BattlerRef): void {
    const mon = draft.pokemon(ref);
    if (!mon || mon.currentHp === 0) return;
    const c = draft.conditions[ref.side];
    const max = mon.stats.hp;
    const grounded = this.grounded(draft, ref);
    // Botas Gruesas: ninguna trampa le afecta.
    if (this.items.info(mon)?.effect === 'heavy_duty_boots') return;
    if (c.spikesLayers > 0 && grounded) {
      this.indirect(draft, ref, Math.max(1, Math.floor(max / (c.spikesLayers === 1 ? 8 : c.spikesLayers === 2 ? 6 : 4))));
      draft.message('STRINGID_PKMNHURTBYSPIKES', this.scr(draft, ref));
    }
    if (c.stealthRock && (draft.pokemon(ref)?.currentHp ?? 0) > 0) {
      const eff = this.catalog.typeChart.effectiveness('rock', this.typesOf(mon, draft, ref));
      this.indirect(draft, ref, Math.max(1, Math.floor((max * eff) / 8)));
      draft.message('STRINGID_STEALTHROCKDMG', this.scr(draft, ref));
    }
    if (c.steelsurge && (draft.pokemon(ref)?.currentHp ?? 0) > 0) {
      const eff = this.catalog.typeChart.effectiveness('steel', this.typesOf(mon, draft, ref));
      if (eff > 0) {
        this.indirect(draft, ref, Math.max(1, Math.floor((max * eff) / 8)));
        draft.message('STRINGID_SHARPSTEELDMG', { def: this.nameOf(draft, ref), defSide: ref.side });
      }
    }
    if (c.toxicSpikesLayers > 0 && grounded && (draft.pokemon(ref)?.currentHp ?? 0) > 0) {
      const types = this.typesOf(mon, draft, ref);
      if (types.includes('poison')) {
        // Un Pokémon de tipo Veneno las absorbe.
        draft.conditions[ref.side] = { ...draft.conditions[ref.side], toxicSpikesLayers: 0 };
        draft.message('STRINGID_TOXICSPIKESABSORBED', { eff: this.nameOf(draft, ref), effSide: ref.side });
      } else if (c.safeguardTurns === 0) this.tryStatus(draft, ref, c.toxicSpikesLayers >= 2 ? 'toxic' : 'poison', STRUGGLE, false, null);
    }
    if (c.stickyWeb && grounded && (draft.pokemon(ref)?.currentHp ?? 0) > 0) {
      draft.message('STRINGID_STICKYWEBSWITCHIN', { eff: this.nameOf(draft, ref), effSide: ref.side });
      const by = String(draft.field[`stickyWebBy:${ref.side}`] ?? `${opponentOf(ref.side)}:0`);
      const [side = '', slot] = by.split(':');
      // Quien la puso puede no estar ya: a efectos de quién lo causa, vale cualquiera del otro lado.
      this.abilities.webBy = { ref: { side: side as BattlerRef['side'], slot: Number(slot) }, onField: draft.refOf(by) !== null };
      this.changeStatBy(draft, ref, 'speed', -1, { side: opponentOf(ref.side), slot: 0 });
      this.abilities.webBy = null;
    }
  }

  /** Turnos de Anulación (B_DISABLE_TURNS): 4; en la 4.ª, de 4 a 7; en la 3.ª, de 2 a 5; antes, de 1 a 7. */
  disableTurns(): number {
    const generation = gen(this.catalog, 'disableTurns');
    return generation >= 5 ? 4 : generation === 4 ? this.random.range(4, 7) : generation === 3 ? this.random.range(2, 5) : this.random.range(1, 7);
  }

  /** Al irse un combatiente, los demás dejan de estar atrapados o enamorados por él. */
  forgetBattler(draft: BattleDraft, gone: BattlerRef, batonPass = false): void {
    const key = refKey(gone);
    // Chapoteo Lodo e Hidrochorro de antes de la 6.ª se van con quien los usó.
    // Caída Libre: si se va quien lo llevaba, baja.
    const held = draft.vol(gone, 'skyDropTarget');
    if (typeof held === 'string') this.setSemi(draft, gone, undefined);
    for (const sport of ['mudSport', 'waterSport']) if (draft.field[`${sport}:by`] === key) for (const k of [sport, `${sport}:by`]) draft.setField(k, undefined);
    for (const ref of draft.activeRefs()) {
      // Hasta la 4.ª, con Relevo los que tenía atrapados lo siguen estando (B_BATON_PASS_TRAPPING).
      if (draft.vol(ref, 'trappedBy') === key && !(batonPass && gen(this.catalog, 'batonPassTrapping') < 5)) draft.setVol(ref, 'trappedBy', undefined);
      if (draft.vol(ref, 'infatuatedWith') === key) draft.setVol(ref, 'infatuatedWith', undefined);
      if (draft.vol(ref, 'wrapBy') === key) this.clearWrap(draft, ref);
    }
  }

  /** Gasta las Reservas y le quita las defensas que le dieron. */
  private releaseStockpile(draft: BattleDraft, ref: BattlerRef, n: number): void {
    draft.setVol(ref, 'stockpile', undefined);
    if (gen(this.catalog, 'stockpileRaisesDefs') < 4) return;
    this.changeStat(draft, ref, 'defense', -n);
    this.changeStat(draft, ref, 'spDefense', -n);
    draft.message('STRINGID_STOCKPILEDEFFECTWOREOFF', { atk: this.nameOf(draft, ref), atkSide: ref.side });
  }

  /**
   * HandleSetEffectRoar: ¿aguanta en el campo a quien lo quiere echar, sea salvaje o de un entrenador? (Dinamax, Comandar, Perro Guardián,
   * Ventosas y Arraigo.) Si aguanta, ya se ha dicho por qué; Perro Guardián, con un ataque, se calla.
   */
  private staysIn(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): boolean {
    const fails = (key = 'STRINGID_BUTITFAILED', params = {}): true => {
      draft.message(key, params);
      return true;
    };
    // DoesRoarFail: a uno de dos salvajes no se le echa mientras estén los dos, ni se echan entre ellos.
    if (draft.kind === 'wild' && draft.isDouble && targetRef.side === 'opponent' && (userRef.side === 'opponent' || this.foesOf(draft, userRef).length > 1)) return fails();
    if (isCommanderActive(draft, targetRef)) return fails();
    if (this.abilityOf(draft, targetRef) === 'guard_dog') return move.category === 'status' ? fails() : true;
    if (activeGimmick(draft, targetRef) === 'dynamax') return fails('STRINGID_MOVEBLOCKEDBYDYNAMAX');
    if (targetRef.side !== userRef.side && this.abilities.resistsForceOut(draft, targetRef)) return true;
    return draft.num(targetRef, 'ingrain') > 0 && fails('STRINGID_PKMNANCHOREDITSELF', { eff: this.nameOf(draft, targetRef), effSide: targetRef.side });
  }

  /** Rugido / Remolino / Teletransporte: en un salvaje, se acaba el combate; contra un entrenador, sale otro al azar. */
  private forceOut(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): void {
    // Teletransporte (8.ª en adelante): el que tiene a quién sacar se cambia; el salvaje huye.
    if (move.effect.kind === 'teleport' && gen(this.catalog, 'teleportBehavior') >= 8 && !(draft.kind === 'wild' && userRef.side === 'opponent')) {
      if (!this.requestSwitchOut(draft, userRef, false, false)) draft.message('STRINGID_BUTITFAILED', {});
      return;
    }
    const wild = draft.kind === 'wild';
    if (wild && draft.fieldNum('noRunning') > 0) return void draft.message('STRINGID_BUTITFAILED', {});
    if (move.effect.kind !== 'teleport' && this.staysIn(draft, userRef, targetRef, move)) return;
    if (wild) {
      if (move.effect.kind === 'teleport' && userRef.side === 'opponent') draft.message('STRINGID_WILDPKMNFLED', { buff1: this.nameOf(draft, userRef) });
      else if (move.effect.kind === 'teleport') draft.message('got_away_safely');
      draft.forcedEnd = move.effect.kind === 'teleport' && userRef.side === 'opponent' ? 'opponent_fled' : 'fled';
      return;
    }
    if (move.effect.kind === 'teleport') return void draft.message('STRINGID_BUTITFAILED', {});
    const bench = draft.parties[targetRef.side].filter((p) => p.currentHp > 0 && !p.isEgg && !draft.active[targetRef.side].some((b) => b?.pokemonUid === p.uid));
    const next = bench[this.random.nextInt(Math.max(1, bench.length))];
    if (!next) return void draft.message('STRINGID_BUTITFAILED', {});
    draft.forcedSwitch = { ref: targetRef, uid: next.uid };
  }

  // ------------------------------------------------------------- utilidades

  /** Aliado del combatiente en dobles (el otro hueco de su lado). */
  allyOf(draft: BattleDraft, ref: BattlerRef): BattlerRef | null {
    if (!draft.isDouble) return null;
    const ally = { side: ref.side, slot: 1 - ref.slot };
    return (draft.pokemon(ally)?.currentHp ?? 0) > 0 ? ally : null;
  }

  /** Rivales en pie, en el orden de los combatientes del original (izquierda, derecha). */
  foesOf(draft: BattleDraft, ref: BattlerRef): BattlerRef[] {
    return draft.activeRefs(opponentOf(ref.side)).filter((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0);
  }

  /**
   * Objetivos según el tipo de movimiento (MOVE_TARGET_*): el elegido (si ya no está, otro rival), todos los
   * rivales, todos menos el usuario, uno al azar o el aliado.
   */
  targetsOf(draft: BattleDraft, userRef: BattlerRef, move: Move, requested: BattlerRef): BattlerRef[] {
    const foes = this.foesOf(draft, userRef);
    const ally = this.allyOf(draft, userRef);
    // Orden de los combatientes (B_POSITION_*): jugador izq., rival izq., jugador der., rival der.
    const byPosition = (refs: BattlerRef[]) => [...refs].sort((a, b) => a.slot * 2 + (a.side === 'player' ? 0 : 1) - (b.slot * 2 + (b.side === 'player' ? 0 : 1)));
    switch (move.target) {
      case 'all_opponents':
        return byPosition(foes);
      case 'all_others':
        return byPosition([...foes, ...(ally ? [ally] : [])]);
      case 'random_opponent': {
        const pick = foes[this.random.nextInt(Math.max(1, foes.length))];
        return pick ? [pick] : [];
      }
      case 'ally':
        // El que iba a ayudar a su compañero y ya no está donde lo eligió (Cambio Banda) se queda apuntándose a sí mismo: falla.
        return ally && draft.num(userRef, 'swappedTurn') !== draft.turn ? [ally] : [];
      default: {
        const alive = (draft.pokemon(requested)?.currentHp ?? 0) > 0;
        if (alive && !(requested.side === userRef.side && requested.slot === userRef.slot)) return [requested];
        // El elegido ya no está: el movimiento va a otro rival (como en el original).
        const other = foes.find((f) => f.slot === requested.slot) ?? foes[0];
        return other ? [other] : [];
      }
    }
  }

  /** ¿Acierta? Tira la precisión con todo lo que la cambia (Cmd_accuracycheck). */
  private hits(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): boolean {
    if (!draft.pokemon(userRef) || !draft.pokemon(targetRef)) return false;
    if (surelyHits(draft, userRef.side, move.category !== 'status')) return true;
    const chance = this.hitChance(draft, userRef, targetRef, move);
    return chance === ALWAYS_HITS || this.random.nextInt(100) < chance;
  }

  /** Probabilidad de acertar (ALWAYS_HITS si no hay que tirar). */
  private hitChance(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): number {
    const user = draft.pokemon(userRef);
    const target = draft.pokemon(targetRef);
    if (!user || !target) return 0;
    // Frío Polar: solo un 20 % si no lo usa uno de tipo Hielo (accDecreaseIfUserNotSameType, Gen 7+).
    if (move.effect.kind === 'ohko') return (has(move, 'accDecreaseIfUserNotSameType') && gen(this.catalog, 'sheerColdAcc') >= 7 && !this.typesOf(user, draft, userRef).includes(move.type) ? 20 : 30) + (user.level - target.level);
    // Tóxico no falla si lo usa uno de tipo Veneno.
    if (has(move, 'alwaysHitsOnSameType') && gen(this.catalog, 'toxicNeverMiss') >= 6 && this.typesOf(user, draft, userRef).includes(move.type)) return ALWAYS_HITS;
    if (move.accuracy === 0 || (move.special && move.category !== 'status') || this.abilities.alwaysHits(draft, userRef, targetRef)) return ALWAYS_HITS;
    // Fijar Blanco / Telépata: el siguiente acierta seguro. Minimizado: los que lo pisan aciertan siempre.
    if (draft.num(userRef, 'lockOn') > 0 || draft.num(targetRef, 'glaiveRush') > 0) return ALWAYS_HITS;
    if (has(move, 'minimizeDoubleDamage') && draft.num(targetRef, 'minimized') > 0 && gen(this.catalog, 'minimizeDmgAcc') >= 6) return ALWAYS_HITS;
    if (draft.num(targetRef, 'telekinesis') > 0) return ALWAYS_HITS;
    const w = draft.weather.weather;
    if (has(move, 'alwaysHitsInRain') && (w === 'rain' || w === 'heavy_rain')) return ALWAYS_HITS;
    if (has(move, 'alwaysHitsInHailSnow') && gen(this.catalog, 'blizzardHail') >= 4 && (w === 'hail' || w === 'snow')) return ALWAYS_HITS;
    let accuracy = move.accuracy;
    // Con niebla, tres quintos.
    if (w === 'fog') accuracy = Math.floor((accuracy * 3) / 5);
    if (has(move, 'accuracy50InSun') && (w === 'sun' || w === 'harsh_sun')) accuracy = 50;
    // Profecía, Vista Lince y Ignorante no miran las subidas de evasión; Ignorante del objetivo, las de precisión.
    const rawEvasion = draft.battler(targetRef)?.stages.evasion ?? 0;
    const evasion = draft.num(targetRef, 'foresight') > 0 || this.abilities.ignoresEvasion(draft, userRef) ? Math.min(0, rawEvasion) : rawEvasion;
    const accStage = this.abilityOf(draft, targetRef) === 'unaware' ? 0 : draft.battler(userRef)?.stages.accuracy ?? 0;
    const acc = Math.floor(applyAccuracyStage(accuracy, accStage, evasion) * this.abilities.accuracyMultiplier(draft, userRef, targetRef, move));
    // Lupa, Telescopio y, del objetivo, Polvo Brillo.
    // Gravedad: ×5/3.
    const gravity = (draft.fieldNum('gravity') > 0 ? 5 / 3 : 1) * (draft.num(userRef, 'micle') > 0 ? 1.2 : 1) * (this.affection(draft, targetRef) === 5 ? 0.9 : 1);
    draft.setVol(userRef, 'micle', undefined);
    return Math.floor(acc * gravity * this.items.accuracyMultiplier(user, target, draft.acted.has(refKey(targetRef))));
  }

  /** El mensaje de que no le afecta. */
  private immune(draft: BattleDraft, targetRef: BattlerRef, userRef?: BattlerRef): void {
    if (userRef) noteHit(draft, userRef, targetRef, 'ineffective');
    draft.message('doesnt_affect', this.who(draft, targetRef));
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

  /** `passive`: lo cura un objeto o una habilidad, que hasta la 4.ª generación Anticura no paraba (B_HEAL_BLOCKING). */
  heal(draft: BattleDraft, ref: BattlerRef, amount: number, announce = false, passive = false): void {
    const mon = draft.pokemon(ref);
    if (!mon || mon.currentHp === 0 || (draft.num(ref, 'healBlock') > 0 && !(passive && gen(this.catalog, 'healBlocking') < 5))) return;
    const hpBefore = mon.currentHp;
    const hpAfter = Math.min(mon.stats.hp, hpBefore + Math.max(0, Math.floor(amount)));
    if (hpAfter === hpBefore) return;
    draft.updatePokemon(ref.side, mon.uid, { currentHp: hpAfter });
    draft.emit({ type: 'battle.healed', battleId: draft.id, target: ref, hpBefore, hpAfter, maxHp: mon.stats.hp, ...(announce ? { announce } : {}) });
  }

  /**
   * Cláusula del sueño (IsSleepClauseActiveForSide): si el otro lado ya ha dormido a uno y sigue dormido, no puede dormir a
   * otro. Los que se duermen solos o por culpa de su compañero no cuentan.
   */
  private sleepClauseAllows(draft: BattleDraft, ref: BattlerRef, mon: PokemonData, by: BattlerRef | null): boolean {
    if ((by && by.side === ref.side) || draft.num(ref, 'yawnByAlly') > 0) return true;
    const key = `sleepClause:${ref.side}`;
    const first = draft.parties[ref.side].find((p) => String(p.uid) === String(draft.field[key] ?? ''));
    if (first && first.currentHp > 0 && first.status.kind === 'sleep') return false;
    draft.setField(key, String(mon.uid));
    return true;
  }

  /**
   * Intenta causarle un problema de estado. Devuelve si lo ha hecho; `announceFailure`: que diga por qué no; `by`: quién lo
   * causa, si no es quien está usando el movimiento (Elec. Estática, Búnker…): a ese se lo devuelve Sincronía.
   */
  tryStatus(draft: BattleDraft, ref: BattlerRef, kind: MajorStatusKind, move: Move, announceFailure: boolean, by: BattlerRef | null = this.currentUser): boolean {
    const mon = draft.pokemon(ref);
    if (!mon) return false;
    // Corrosión: puede envenenar a los de tipo Veneno y Acero.
    const corrosion = by && (kind === 'poison' || kind === 'toxic') && this.abilityOf(draft, by) === 'corrosion';
    const types = this.typesOf(mon, draft, ref).filter((t) => !corrosion || (t !== 'poison' && t !== 'steel'));
    if (this.abilities.statusImmune(draft, ref, kind)) {
      if (announceFailure) {
        this.abilities.popup(draft, ref);
        draft.message('but_it_failed', this.who(draft, ref));
      }
      return false;
    }
    // Onda Trueno y similares no afectan a quien es inmune al tipo del movimiento.
    const typeImmune = move.category === 'status' && (move.type !== 'normal' || (move.id === 'glare' && gen(this.catalog, 'glareGhost') < 4)) && this.catalog.typeChart.effectiveness(move.type, types) === 0;
    // Alboroto y Campo Eléctrico: nadie se duerme; Campo de Niebla: ningún estado (en el suelo).
    const terrain = this.terrain(draft);
    const uproar = (kind === 'sleep' && ((draft.activeRefs().some((r) => draft.vol(r, 'lockMove') === 'uproar') && (gen(this.catalog, 'uproarIgnoreSoundproof') >= 5 || this.abilityOf(draft, ref) !== 'soundproof')) || (terrain === 'electric' && this.grounded(draft, ref)))) || (terrain === 'misty' && this.grounded(draft, ref));
    if (uproar || typeImmune || !canReceiveStatus({ ...mon, abilityId: this.abilityOf(draft, ref) as PokemonData['abilityId'] }, types, kind, this.abilities.weatherFor(draft, ref), this.catalog)) {
      if (announceFailure) draft.message(mon.status.kind === kind ? 'already_has_status' : 'but_it_failed', this.who(draft, ref));
      return false;
    }
    if (kind === 'sleep' && draft.fieldNum('sleepClause') > 0 && !this.sleepClauseAllows(draft, ref, mon, by)) {
      if (announceFailure) draft.message('STRINGID_BLOCKEDBYSLEEPCLAUSE', this.pair(draft, by ?? ref, ref));
      return false;
    }
    draft.updatePokemon(ref.side, mon.uid, { status: buildStatus(kind, this.random, this.catalog) });
    draft.emit({ type: 'battle.status_applied', battleId: draft.id, target: ref, status: kind });
    // trytriggerstatusform: Shaymin Cielo vuelve a Tierra al congelarse (BattleScript_TargetFormChangeWithStringNoPopup).
    if (this.forms.tryChange(draft, ref, ['status'])) draft.message('STRINGID_PKMNTRANSFORMED', this.scr(draft, ref));
    // Las bayas que curan el estado actúan en seguida; Sincronía se lo devuelve al que lo causó.
    this.checkBerries(draft, ref);
    this.abilities.synchronize(draft, ref, kind, by);
    this.abilities.poisonPuppeteer(draft, ref, kind, by);
    return true;
  }

  /** Cambia una estadística (con su aviso) y devuelve si cambió. La causa quien está usando el movimiento. */
  changeStat(draft: BattleDraft, ref: BattlerRef, stat: BattleStat, amount: number): boolean {
    return this.changeStatBy(draft, ref, stat, amount, this.currentUser);
  }

  /** Como changeStat, diciendo quién lo causa (Espejo Armadura, Respondón, Competitivo, Amuleto Despejado…). */
  changeStatBy(draft: BattleDraft, ref: BattlerRef, stat: BattleStat, amount: number, by: BattlerRef | null): boolean {
    return this.applyStatParams(draft, ref, { kind: amount > 0 ? 'stat_plus' : 'stat_minus', chance: null, params: { [stat]: Math.abs(amount) } }, amount > 0 ? 1 : -1, by);
  }

  /** Sube o baja (`sign`) las características que dice el efecto. */
  private applyStatParams(draft: BattleDraft, ref: BattlerRef, effect: MoveEffect, sign: 1 | -1, by: BattlerRef | null = this.currentUser): boolean {
    const mon = draft.pokemon(ref);
    if (!draft.battler(ref) || !mon || mon.currentHp === 0) return false;
    let changed = false;
    let dropped = false;
    let raised: BattleStat[] = [];
    const gained: Partial<Record<BattleStat, number>> = {};
    for (const [key, raw] of Object.entries(effect.params ?? {})) {
      const stat = STAT_KEYS[key];
      const amount = typeof raw === 'number' ? raw : 0;
      if (!stat || amount <= 0) continue;
      // Habilidades: Respondón, Simple, Cuerpo Puro, Corte Fuerte, Espejo Armadura…
      const n = this.abilities.filterStatChange(draft, ref, stat, sign * amount, by);
      if (n === 0) continue;
      const stages = draft.battler(ref)?.stages;
      if (!stages) return changed;
      const current = stages[stat];
      const next = clampStage(current + n);
      if (next === current) {
        draft.message(n > 0 ? 'stat_wont_go_higher' : 'stat_wont_go_lower', { ...this.who(draft, ref), stat });
        continue;
      }
      changed = true;
      draft.setVol(ref, n < 0 ? 'statLoweredTurn' : 'statRaisedTurn', draft.turn);
      if (n < 0) dropped = true;
      else {
        raised = [...raised, stat];
        gained[stat] = next - current;
      }
      draft.updateBattler(ref, { stages: { ...stages, [stat]: next } });
      draft.emit({ type: 'battle.stat_changed', battleId: draft.id, target: ref, stat, delta: next - current, newStage: next });
    }
    if (dropped) {
      // Hierba Blanca devuelve lo que ha bajado; Competitivo y Tenacidad responden; Mochila Escape lo retira.
      this.items.whiteHerb(draft, ref, () => this.scr(draft, ref));
      this.abilities.afterStatDrop(draft, ref, by);
      if (this.items.info(draft.pokemon(ref))?.effect === 'eject_pack' && !draft.switchOut && this.canSwitchOut(draft, ref)) {
        draft.anim(ref, 'held_item');
        draft.message('STRINGID_EJECTBUTTONACTIVATE', { ...this.scr(draft, ref), item: this.items.info(draft.pokemon(ref))?.item.name ?? '' });
        this.items.consume(draft, ref);
        this.requestSwitchOut(draft, ref, false, false);
      }
    }
    // Hierba Copia: el rival copia las subidas, enteras (gQueuedStatBoosts).
    if (raised.length > 0) {
      for (const foe of this.foesOf(draft, ref)) {
        if (this.items.info(draft.pokemon(foe))?.effect !== 'mirror_herb') continue;
        draft.message('STRINGID_MIRRORHERBCOPIED', this.scr(draft, foe));
        this.items.consume(draft, foe);
        for (const st of raised) this.changeStatBy(draft, foe, st, gained[st] ?? 1, null);
      }
      // Oportunista: copia las subidas del rival (sin que la copia se vuelva a copiar).
      if (!this.copying) {
        this.copying = true;
        for (const foe of this.foesOf(draft, ref)) {
          if (this.abilityOf(draft, foe) !== 'opportunist') continue;
          this.abilities.popup(draft, foe);
          for (const st of raised) this.changeStatBy(draft, foe, st, gained[st] ?? 1, null);
        }
        this.copying = false;
      }
    }
    return changed;
  }

  /** Hierba Mental: cura Atracción, Mofa, Otra Vez, Tormento, Anulación y Anticura. */
  mentalHerb(draft: BattleDraft, ref: BattlerRef): void {
    if (this.items.info(draft.pokemon(ref))?.effect !== 'mental_herb') return;
    const keys = gen(this.catalog, 'mentalHerb') >= 5 ? ['infatuatedWith', 'taunt', 'encore', 'torment', 'disable', 'healBlock'] : ['infatuatedWith'];
    if (!keys.some((k) => draft.vol(ref, k) !== undefined)) return;
    for (const k of [...keys, ...(keys.length > 1 ? ['encoreMove', 'disableMove'] : [])]) draft.setVol(ref, k, undefined);
    draft.message('STRINGID_PKMNSITEMNORMALIZEDSTATUS', { ...this.scr(draft, ref), item: this.items.info(draft.pokemon(ref))?.item.name ?? '' });
    this.items.consume(draft, ref);
  }

  /** Objetos del que recibe un golpe: Globo Helio (estalla), Tarjeta Roja (echa al atacante) y Botón Escape (se va). */
  private hitItems(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, stopped = false): void {
    const target = draft.pokemon(targetRef);
    const hold = this.items.info(target);
    if (!target || !hold) return;
    if (hold.effect === 'air_balloon') {
      draft.message('STRINGID_AIRBALLOONPOP', { def: this.nameOf(draft, targetRef), defSide: targetRef.side });
      this.items.consume(draft, targetRef);
      return;
    }
    if (stopped || target.currentHp === 0 || targetRef.side === userRef.side) return;
    if (hold.effect === 'red_card' && (draft.pokemon(userRef)?.currentHp ?? 0) > 0) {
      draft.anim(targetRef, 'held_item');
      draft.message('STRINGID_REDCARDACTIVATE', { ...this.scr(draft, targetRef), atk: this.nameOf(draft, userRef), atkSide: userRef.side });
      this.items.consume(draft, targetRef);
      if (!this.abilities.resistsForceOut(draft, userRef)) this.forceOut(draft, targetRef, userRef, STRUGGLE);
      return;
    }
    if (hold.effect === 'eject_button' && !draft.switchOut && this.canSwitchOut(draft, targetRef)) {
      draft.anim(targetRef, 'held_item');
      draft.message('STRINGID_EJECTBUTTONACTIVATE', { ...this.scr(draft, targetRef), item: hold.item.name });
      this.items.consume(draft, targetRef);
      this.requestSwitchOut(draft, targetRef, false, false);
    }
  }

  /** Parámetros de mensaje con el nombre del Pokémon y su bando (la escena le pone el prefijo "The wild"…). */
  who(draft: BattleDraft, ref: BattlerRef): { pokemon: string; side: string } {
    return { pokemon: this.nameOf(draft, ref), side: ref.side };
  }

  /** El nombre con el que se le llama en los mensajes. */
  nameOf(draft: BattleDraft, ref: BattlerRef): string {
    const mon = draft.pokemon(ref);
    if (!mon) return '';
    // Con una Ilusión puesta, el nombre de quien aparenta ser.
    const other = draft.illusion(ref);
    if (other) return this.nameFrom(other);
    // Transformado: sigue llamándose como su especie de verdad.
    const original = draft.field[`original:${ref.side}:${mon.uid}`];
    const speciesId = typeof original === 'string' ? (JSON.parse(original) as { speciesId: string }).speciesId : mon.speciesId;
    return mon.nickname ?? this.catalog.species.get(speciesId)?.name ?? speciesId;
  }

  /** TryNoticeIllusionInTypeEffectiveness: si el golpe no hace lo que debería contra quien aparenta ser, la IA cae en la cuenta. */
  private noticeIllusion(draft: BattleDraft, ref: BattlerRef, move: Move, effectiveness: number): void {
    const other = draft.illusion(ref);
    const looks = other && this.catalog.species.get(other.speciesId);
    if (!other || !looks || move.type === 'mystery') return;
    if (this.catalog.typeChart.effectiveness(move.type, looks.types) !== effectiveness) draft.setField(`seenAbility:${draft.pokemon(ref)!.uid}`, 'illusion');
  }

  /** El nombre de un Pokémon: su mote o, si no tiene, el de su especie. */
  private nameFrom(mon: PokemonData): string {
    return mon.nickname ?? this.catalog.species.get(mon.speciesId)?.name ?? String(mon.speciesId);
  }

  /** IllusionNickHack: el nombre con el que saldrá a ese sitio uno del equipo, antes de que salga. */
  entryName(draft: BattleDraft, ref: BattlerRef, mon: PokemonData): string {
    return this.nameFrom(illusionTarget(draft, ref, mon) ?? mon);
  }
}

