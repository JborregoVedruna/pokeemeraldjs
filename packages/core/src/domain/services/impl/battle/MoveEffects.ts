import { gen } from '../../../config/BattleRules';
import type { BattlerRef } from '../../../battle/BattleTypes';
import { applyStatStage } from '../../../mechanics/StatStages';
import type { Item } from '../../../items/Item';
import type { Move } from '../../../pokemon/Move';
import type { PokemonData } from '../../../pokemon/PokemonInstance';
import type { PokemonType } from '../../../pokemon/PokemonType';
import type { BattleCatalog } from './BattleCatalog';
import { refKey, type BattleDraft } from './BattleDraft';

/**
 * Cálculos de los movimientos que no dependen de la ejecución en sí: potencia variable (CalcMoveBasePower /
 * GetMoveBasePower de battle_util.c), tipo de Poder Oculto y los movimientos que dan a los semiinvulnerables.
 */

/** Movimientos de dos turnos: primero se preparan (y algunos se ocultan) y al siguiente atacan. */
export const isTwoTurnMove = (move: Move): boolean =>
  move.effect.kind === 'semi_invulnerable' || move.effect.kind === 'two_turns_attack' || move.effect.kind === 'solar_beam' || move.effect.kind === 'sky_drop';

/** Marcas (traits) de los movimientos que alcanzan a cada estado semiinvulnerable. */
export const SEMI_INVULNERABLE_HIT: Readonly<Record<string, readonly string[]>> = {
  STATE_ON_AIR: ['damagesAirborne', 'damagesAirborneDoubleDamage'],
  STATE_UNDERGROUND: ['damagesUnderground'],
  STATE_UNDERWATER: ['damagesUnderwater'],
  STATE_PHANTOM_FORCE: [],
  STATE_SKY_DROP_ATTACKER: ['damagesAirborne', 'damagesAirborneDoubleDamage'],
  STATE_SKY_DROP_TARGET: ['damagesAirborne', 'damagesAirborneDoubleDamage'],
};

/** Los tipos de Poder Oculto en el orden de la fórmula (sin Normal ni Hada). */
const HIDDEN_POWER_TYPES: readonly PokemonType[] = [
  'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel',
  'fire', 'water', 'grass', 'electric', 'psychic', 'ice', 'dragon', 'dark',
];

/** Tipo de Poder Oculto según el bit bajo de cada IV (PS, Ataque, Defensa, Velocidad, At. Esp., Def. Esp.). */
export const hiddenPowerType = (mon: PokemonData): PokemonType => {
  const iv = mon.ivs;
  const bits = (iv.hp & 1) | ((iv.attack & 1) << 1) | ((iv.defense & 1) << 2) | ((iv.speed & 1) << 3) | ((iv.spAttack & 1) << 4) | ((iv.spDefense & 1) << 5);
  return HIDDEN_POWER_TYPES[Math.floor((bits * 15) / 63)] ?? 'fighting';
};

/** Lo que MoveEffects necesita del ejecutor. */
export interface PowerContext {
  readonly catalog: BattleCatalog;
  /** ¿Toca el suelo? (para los campos). */
  readonly grounded?: (ref: BattlerRef) => boolean;
  /** Campo activo (electric, grassy, misty, psychic) o null. */
  readonly terrain?: string | null;
  readonly itemOf?: (mon: PokemonData | null) => Item | null;
  readonly abilityOf?: (ref: BattlerRef) => string;
}

/** Tipo de Pulso de Campo / Mimetismo según el campo. */
export const TERRAIN_TYPE: Readonly<Record<string, PokemonType>> = { electric: 'electric', grassy: 'grass', misty: 'fairy', psychic: 'psychic' };

/** Tipo que potencia cada campo (×1,3 si el atacante pisa el suelo). */
const TERRAIN_BOOST: Readonly<Record<string, PokemonType>> = { electric: 'electric', grassy: 'grass', psychic: 'psychic' };

/** ¿Tiene el movimiento esa propiedad? */
const has = (move: Move, trait: string): boolean => move.traits?.includes(trait) ?? false;

/** Velocidad con sus etapas (Bola Giro y Bola Voltio). */
const speedOf = (draft: BattleDraft, ref: BattlerRef, rules: BattleCatalog): number => {
  const mon = draft.pokemon(ref);
  const b = draft.battler(ref);
  if (!mon || !b) return 1;
  let speed = applyStatStage(mon.stats.speed, b.stages.speed);
  if (mon.status.kind === 'paralysis') speed = Math.floor(speed / (gen(rules, 'paralysisSpeed') >= 7 ? 2 : 4));
  return Math.max(1, speed);
};

/** Peso en hectogramos (Patada Baja, Golpe Calor…), menos lo que ha quitado Aligerar. */
export const weightOf = (ctx: PowerContext, draft: BattleDraft, ref: BattlerRef, mon: PokemonData): number =>
  Math.max(1, Math.floor(((ctx.catalog.species.get(mon.speciesId)?.weightHg ?? 1) - draft.num(ref, 'weightCut')) * (ctx.itemOf?.(mon)?.holdEffect === 'float_stone' ? 0.5 : 1) * (ctx.abilityOf?.(ref) === 'heavy_metal' ? 2 : ctx.abilityOf?.(ref) === 'light_metal' ? 0.5 : 1)));

/** La suma de sus subidas de características (Poder Reserva). */
const positiveStages = (draft: BattleDraft, ref: BattlerRef): number =>
  Object.values(draft.battler(ref)?.stages ?? {}).reduce((sum, s) => sum + Math.max(0, s), 0);

/**
 * Potencia del golpe `hit` (0 el primero) de `move` sobre `targetRef`. Devuelve 0 si el movimiento no hace daño
 * (Presente cuando cura).
 */
export const basePowerOf = (draft: BattleDraft, ctx: PowerContext, userRef: BattlerRef, targetRef: BattlerRef, move: Move, hit: number): number => {
  const user = draft.pokemon(userRef);
  const target = draft.pokemon(targetRef);
  if (!user || !target) return move.power;
  let power = move.power;
  const kind = move.effect.kind;
  switch (kind) {
    case 'tera_blast':
      if (draft.field[`gimmick:${userRef.side}:${user.uid}`] === 'tera' && move.type === 'stellar') power = 100;
      break;
    case 'facade':
      if (['burn', 'poison', 'toxic', 'paralysis', 'frostbite'].includes(user.status.kind)) power *= 2;
      break;
    case 'double_power_on_arg_status': {
      // Infortunio (cualquiera), Carga Tóxica (veneno), Estímulo (parálisis), Espabila (sueño).
      const wanted = String(move.effect.params?.['status'] ?? 'any');
      const s = target.status.kind;
      const match = wanted === 'any' ? s !== 'none' : wanted === 'psn_any' ? s === 'poison' || s === 'toxic' : s === wanted;
      if (match) power *= 2;
      break;
    }
    case 'lash_out':
      // Desahogo: el doble si este turno le han bajado alguna característica.
      if (draft.vol(userRef, 'statLoweredTurn') === draft.turn) power *= 2;
      break;
    case 'brine':
      if (target.currentHp <= Math.floor(target.stats.hp / 2)) power *= 2;
      break;
    case 'return':
    case 'frustration': {
      // CalcMoveBasePower: 10 × amistad / 25 (o lo que le falta); en la 2.ª generación podía no hacer nada.
      const love = Math.floor((10 * (kind === 'return' ? user.friendship : 255 - user.friendship)) / 25);
      power = gen(ctx.catalog, 'returnFrustrationDmg') >= 3 ? Math.max(1, love) : love;
      break;
    }
    case 'hidden_power': {
      // Hasta la 5.ª generación, de 30 a 70 según el segundo bit de cada IV.
      if (gen(ctx.catalog, 'hiddenPowerDmg') >= 6) break;
      const iv = user.ivs;
      const bits = [iv.hp, iv.attack, iv.defense, iv.speed, iv.spAttack, iv.spDefense].reduce((n, v, i) => n + (((v >> 1) & 1) << i), 0);
      power = 30 + Math.floor((40 * bits) / 63);
      break;
    }
    case 'payback':
      // Hasta la 4.ª, también contra el que acababa de entrar.
      if (draft.acted.has(refKey(targetRef)) || (gen(ctx.catalog, 'paybackSwitchBoost') < 5 && draft.turn > 1 && (draft.battler(targetRef)?.turnsOnField ?? 1) === 0)) power *= 2;
      break;
    case 'revenge':
      if (draft.num(userRef, 'hitThisTurn') > 0 && draft.vol(userRef, 'lastHitBy') === refKey(targetRef)) power *= 2;
      break;
    case 'assurance':
      if (draft.num(targetRef, 'hitThisTurn') > 0) power *= 2;
      break;
    case 'bolt_beak':
      if (!draft.acted.has(refKey(targetRef))) power *= 2;
      break;
    case 'stomping_tantrum':
      if (draft.num(userRef, 'lastFailed') > 0) power *= 2;
      break;
    case 'pursuit':
      if (draft.num(targetRef, 'switchingOut') > 0) power *= 2;
      break;
    case 'stored_power':
      power = 20 + 20 * positiveStages(draft, userRef);
      break;
    case 'punishment':
      power = Math.min(200, 60 + 20 * positiveStages(draft, targetRef));
      break;
    case 'acrobatics':
      if (!user.heldItemId) power *= 2;
      break;
    case 'weather_ball':
      if (draft.weather.weather !== 'none') power *= 2;
      break;
    case 'solar_beam':
      // Con lluvia, arena, granizo o nieve, la mitad.
      if (!['none', 'sun', 'harsh_sun'].includes(draft.weather.weather) && !(draft.weather.weather === 'sandstorm' && gen(ctx.catalog, 'sandstormSolarBeam') < 3)) power = Math.floor(power / 2);
      break;
    case 'magnitude':
    case 'present':
      power = draft.num(userRef, 'rolledPower');
      break;
    case 'rollout':
      power = power * 2 ** draft.num(userRef, 'rollout') * (draft.num(userRef, 'defenseCurl') > 0 ? 2 : 1);
      break;
    case 'fury_cutter':
      power = Math.min(160, power * 2 ** draft.num(userRef, 'furyCutter'));
      break;
    case 'flail': {
      const r = Math.floor((48 * user.currentHp) / user.stats.hp);
      power = r <= 1 ? 200 : r <= 4 ? 150 : r <= 9 ? 100 : r <= 16 ? 80 : r <= 32 ? 40 : 20;
      break;
    }
    case 'power_based_on_user_hp':
      power = Math.max(1, Math.floor((power * user.currentHp) / user.stats.hp));
      break;
    case 'power_based_on_target_hp':
      power = Math.max(1, Math.floor((power * target.currentHp) / target.stats.hp));
      break;
    case 'low_kick': {
      const w = weightOf(ctx, draft, targetRef, target);
      power = w < 100 ? 20 : w < 250 ? 40 : w < 500 ? 60 : w < 1000 ? 80 : w < 2000 ? 100 : 120;
      break;
    }
    case 'heat_crash': {
      const ratio = weightOf(ctx, draft, userRef, user) / Math.max(1, weightOf(ctx, draft, targetRef, target));
      power = ratio >= 5 ? 120 : ratio >= 4 ? 100 : ratio >= 3 ? 80 : ratio >= 2 ? 60 : 40;
      break;
    }
    case 'gyro_ball':
      power = speedOf(draft, userRef, ctx.catalog) > 0 ? Math.min(150, Math.floor((25 * speedOf(draft, targetRef, ctx.catalog)) / speedOf(draft, userRef, ctx.catalog)) + 1) : 1;
      break;
    case 'electro_ball': {
      // Con la Velocidad del objetivo a 0, la potencia mínima.
      const foeSpeed = speedOf(draft, targetRef, ctx.catalog);
      const ratio = foeSpeed > 0 ? speedOf(draft, userRef, ctx.catalog) / foeSpeed : 0;
      power = ratio >= 4 ? 150 : ratio >= 3 ? 120 : ratio >= 2 ? 80 : ratio >= 1 ? 60 : 40;
      break;
    }
    case 'trump_card': {
      // PP que le quedan después de usarlo.
      const pp = user.moves.find((m) => m.moveId === move.id)?.pp ?? 0;
      power = pp === 0 ? 200 : pp === 1 ? 80 : pp === 2 ? 60 : pp === 3 ? 50 : 40;
      break;
    }
    case 'spit_up':
      power = 100 * draft.num(userRef, 'stockpile');
      break;
    case 'knock_off':
      if (target.heldItemId && gen(ctx.catalog, 'knockOffDmg') >= 6) power = Math.floor((power * 3) / 2);
      break;
    case 'triple_kick':
      power *= hit + 1;
      break;
    case 'beat_up': {
      // Paliza (Gen 5+): 5 + Ataque base / 10 del Pokémon que golpea.
      const base = ctx.catalog.species.get(user.speciesId)?.baseStats.attack ?? 50;
      power = 5 + Math.floor(base / 10);
      break;
    }
    case 'echoed_voice':
      power = Math.min(200, power * (1 + draft.fieldNum('echoedVoice')));
      break;
    case 'species_power_override':
      // Shuriken de Agua de Greninja Ash: otra potencia.
      if (String(user.speciesId) === move.effect.params?.['speciesPowerOverride.species']) power = Number(move.effect.params?.['speciesPowerOverride.power'] ?? power);
      break;
    case 'fickle_beam':
      power *= Math.max(1, draft.num(userRef, 'rolledPower'));
      break;
    case 'grav_apple':
      if (draft.fieldNum('gravity') > 0) power = Math.floor((power * 3) / 2);
      break;
    case 'fusion_combo':
      if (draft.num(userRef, 'fusionBoost') > 0) power *= 2;
      break;
    case 'round':
      if (draft.num(userRef, 'roundBoost') > 0) power *= 2;
      break;
    case 'last_respects': {
      // Homenaje Póstumo: +50 por cada uno del equipo debilitado.
      const fainted = draft.parties[userRef.side].filter((p) => p.currentHp === 0 && !p.isEgg).length;
      power = Math.min(5000, 50 + 50 * fainted);
      break;
    }
    case 'rage_fist':
      power = Math.min(350, 50 + 50 * draft.fieldNum(`rageFist:${user.uid}`));
      break;
    case 'retaliate':
      // Represalia: el doble si cayó un aliado el turno anterior.
      if (draft.fieldNum(`faintedTurn:${userRef.side}`) === draft.turn - 1 && draft.field[`faintedTurn:${userRef.side}`] !== undefined) power *= 2;
      break;
    case 'hydro_steam':
      // Hidrovapor: con sol ×1,5 en lugar de ×0,5.
      if (draft.weather.weather === 'sun' || draft.weather.weather === 'harsh_sun') power *= 3;
      break;
    case 'natural_gift': {
      const id = draft.vol(userRef, 'usedItem');
      power = (typeof id === 'string' ? ctx.catalog.items.get(id)?.naturalGift?.power : undefined) ?? power;
      break;
    }
    case 'fling': {
      const id = draft.vol(userRef, 'usedItem');
      power = (typeof id === 'string' ? ctx.catalog.items.get(id)?.flingPower : undefined) ?? power;
      break;
    }
    case 'terrain_boost': {
      // Fuerza Expansiva, Psicohojas, Alto Voltaje: más potencia con su campo.
      const params = move.effect.params ?? {};
      const check = String(params['groundCheck'] ?? 'none');
      const ground = check === 'user' ? (ctx.grounded?.(userRef) ?? true) : check === 'target' ? (ctx.grounded?.(targetRef) ?? true) : true;
      if (ctx.terrain === params['terrain'] && ground) power = Math.floor((power * (100 + Number(params['percent'] ?? 50))) / 100);
      break;
    }
    case 'terrain_pulse':
      if (ctx.terrain && (ctx.grounded?.(userRef) ?? true)) power *= 2;
      break;
    default:
      break;
  }
  // Contra semiinvulnerables y Reducción: el doble.
  const semi = draft.vol(targetRef, 'semi');
  if (semi === 'STATE_UNDERGROUND' && has(move, 'damagesUnderground')) power *= 2;
  if (semi === 'STATE_UNDERWATER' && has(move, 'damagesUnderwater')) power *= 2;
  if ((semi === 'STATE_ON_AIR' || semi === 'STATE_SKY_DROP_ATTACKER' || semi === 'STATE_SKY_DROP_TARGET') && has(move, 'damagesAirborneDoubleDamage')) power *= 2;
  if (has(move, 'minimizeDoubleDamage') && draft.num(targetRef, 'minimized') > 0) power *= 2;
  // Campos: ×1,3 a su tipo si el atacante pisa el suelo; Niebla reduce Dragón y Hierba los terremotos.
  const terrain = ctx.terrain ?? null;
  if (terrain && TERRAIN_BOOST[terrain] === move.type && (ctx.grounded?.(userRef) ?? true)) power = Math.floor((power * (gen(ctx.catalog, 'terrainTypeBoost') >= 8 ? 5325 : 6144)) / 4096);
  if (terrain === 'misty' && move.type === 'dragon' && (ctx.grounded?.(targetRef) ?? true)) power = Math.floor(power / 2);
  if (terrain === 'grassy' && ['earthquake', 'bulldoze', 'magnitude'].includes(move.id) && (ctx.grounded?.(targetRef) ?? true)) power = Math.floor(power / 2);
  // Chapoteo Lodo / Hidrochorro: un tercio a la electricidad / al fuego.
  const sport = gen(ctx.catalog, 'sportDmgReduction') >= 5 ? 1352 : 2048;
  if (draft.fieldNum('mudSport') > 0 && move.type === 'electric') power = Math.floor((power * sport) / 4096);
  if (draft.fieldNum('waterSport') > 0 && move.type === 'fire') power = Math.floor((power * sport) / 4096);
  // Yo Primero: ×1,5.
  if (draft.num(userRef, 'meFirst') > 0) power = Math.floor((power * 3) / 2);
  // Carga: el siguiente movimiento eléctrico, el doble. Refuerzo (Mano Amiga): ×1.5.
  if (draft.num(userRef, 'charged') > 0 && move.type === 'electric') power *= 2;
  if (draft.num(userRef, 'helpingHand') > 0) power = Math.floor((power * 3) / 2);
  return power;
};

/** Magnitud: 4-10 (5 %, 10 %, 20 %, 30 %, 20 %, 10 %, 5 %) con su potencia. */
export const rollMagnitude = (r: number): { magnitude: number; power: number } => {
  const table: readonly [number, number, number][] = [[5, 4, 10], [15, 5, 30], [35, 6, 50], [65, 7, 70], [85, 8, 90], [95, 9, 110], [100, 10, 150]];
  const row = table.find(([limit]) => r < limit) ?? table[6]!;
  return { magnitude: row[1], power: row[2] };
};

/** Presente: 40 % potencia 40, 30 % 80, 10 % 120 y 20 % cura (0). */
export const rollPresent = (r: number): number => (r < 40 ? 40 : r < 70 ? 80 : r < 80 ? 120 : 0);
