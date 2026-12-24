import { monStats } from './MonStats';
import type { Weather } from '../battle/Weather';
import type { AbilityId } from './Ability';
import type { PokemonData } from './PokemonInstance';
import type { SpeciesId, Species } from './Species';

/**
 * Cambios de forma de pokeemerald-expansion leídos de `Species.formChanges`
 * (src/data/pokemon/form_change_tables.h) y la letra de Unown (GET_UNOWN_LETTER).
 */

/** Climas de combate que cubre cada máscara B_WEATHER_* de las tablas de cambio de forma. */
const WEATHER_MASKS: Readonly<Record<string, readonly Weather[]>> = {
  B_WEATHER_NONE: ['none'],
  B_WEATHER_SUN: ['sun', 'harsh_sun'],
  B_WEATHER_SUN_PRIMAL: ['harsh_sun'],
  B_WEATHER_RAIN: ['rain', 'heavy_rain'],
  B_WEATHER_RAIN_PRIMAL: ['heavy_rain'],
  B_WEATHER_SANDSTORM: ['sandstorm'],
  B_WEATHER_HAIL: ['hail'],
  B_WEATHER_SNOW: ['snow'],
  B_WEATHER_ICY_ANY: ['hail', 'snow'],
  B_WEATHER_FOG: ['fog'],
  B_WEATHER_STRONG_WINDS: ['strong_winds'],
};

/** ¿El clima entra en la máscara? Admite `A | B` y la negación `~A` / `~(A | B)`. */
export const weatherMatches = (mask: string, weather: Weather): boolean => {
  const text = mask.trim();
  if (text.startsWith('~')) return !weatherMatches(text.slice(1), weather);
  const inner = text.replace(/^\((.*)\)$/s, '$1');
  return inner.split('|').some((term) => (WEATHER_MASKS[term.trim()] ?? []).includes(weather));
};

/** El identificador que sale de una constante del original, sin su prefijo y en minúsculas. */
const constId = (constant: string, prefix: string): string => constant.replace(new RegExp(`^${prefix}`), '').toLowerCase();

/**
 * FORM_CHANGE_BATTLE_WEATHER (Predicción de Castform, Don Floral de Cherrim): la forma que toca con
 * este clima, o null si la especie no cambia con el clima o no tiene la habilidad que lo exige.
 */
export const battleWeatherForm = (species: Species, weather: Weather, abilityId: AbilityId | string, anyAbility = false): SpeciesId | null => {
  for (const change of species.formChanges ?? []) {
    if (change.method !== 'battle_weather') continue;
    const [mask = '', ability] = change.args ?? [];
    // Hasta la 4.ª daba igual la habilidad (B_WEATHER_FORMS).
    if (!anyAbility && ability && constId(ability, 'ABILITY_') !== abilityId) continue;
    if (weatherMatches(mask, weather)) return change.into;
  }
  return null;
};

/** Forma a la que vuelve al retirarse, debilitarse o acabar el combate (FORM_CHANGE_BATTLE_SWITCH_OUT, FAINT, END_BATTLE). */
export const revertedForm = (species: Species, moment: 'battle_switch_out' | 'faint' | 'end_battle'): SpeciesId | null =>
  (species.formChanges ?? []).find((c) => c.method === moment && c.into !== species.id)?.into ?? null;

/**
 * El Pokémon con la forma nueva: misma naturaleza, IV, EV y nivel, con las estadísticas de la forma
 * (los PS que le faltaban se conservan) y la habilidad que ocupa el mismo hueco en la forma nueva.
 */
export const withForm = (mon: PokemonData, from: Species, to: Species): PokemonData => {
  const stats = monStats(to, mon);
  const missing = mon.stats.hp - mon.currentHp;
  const slot = from.abilities.indexOf(mon.abilityId);
  const abilityId =
    slot >= 0 ? to.abilities[slot] ?? to.abilities[0] ?? mon.abilityId
      : mon.abilityId === from.hiddenAbility ? to.hiddenAbility ?? mon.abilityId
        : mon.abilityId;
  return { ...mon, speciesId: to.id, stats, abilityId, currentHp: mon.currentHp <= 0 ? 0 : Math.max(1, stats.hp - missing) };
};

/** Formas de Unown (NUM_UNOWN_FORMS): A-Z, ! y ?. */
export const UNOWN_FORMS = 28;

/** GET_UNOWN_LETTER (include/pokemon.h): la letra sale de 2 bits de cada byte de la personalidad. */
export const unownLetter = (personality: number): number =>
  ((((personality & 0x03000000) >>> 18) | ((personality & 0x00030000) >>> 12) | ((personality & 0x00000300) >>> 6) | (personality & 0x00000003)) >>> 0) %
  UNOWN_FORMS;

/**
 * Especie con la que se dibuja un Pokémon (GetUnownSpeciesId): Unown sigue siendo Unown, pero su
 * aspecto es el de su letra; el resto se dibuja como su especie.
 */
/** Los sprites con los que se dibuja un Pokémon: los de hembra si los tiene y lo es (P_GENDER_DIFFERENCES). */
export const monSprites = (species: Species, mon: { readonly gender?: string }): Species['sprites'] =>
  mon.gender === 'female' && species.sprites.female ? { ...species.sprites, ...species.sprites.female } : species.sprites;

/** La especie que se ve: algunas (Spinda, Unown…) cambian de dibujo con su personalidad. */
export const appearanceSpeciesId = (species: Species | undefined, speciesId: string, personality: number): string => {
  if (!species || species.id !== 'unown') return speciesId;
  const letter = unownLetter(personality);
  return letter === 0 ? speciesId : (species.forms?.[letter - 1] as string | undefined) ?? speciesId;
};


/** Lo que mira GetFormChangeTargetSpecies_Internal (struct FormChangeContext). */
export interface FormChangeContext {
  readonly heldItemId?: string | null;
  readonly abilityId?: string;
  /** El estado (STATUS1_*: sleep, poison, burn, freeze, frostbite, paralysis, toxic). */
  readonly status?: string;
  readonly hp?: number;
  readonly maxHp?: number;
  readonly level?: number;
  readonly moves?: readonly string[];
  /** gCurrentMove y su categoría (los cambios antes o después de un movimiento, o al recibir un golpe). */
  readonly move?: string;
  readonly moveCategory?: 'physical' | 'special' | 'status';
  readonly gmaxFactor?: boolean;
  readonly teraType?: string;
  /** gBattleEnvironment (BATTLE_ENVIRONMENT_*), en minúsculas sin prefijo. */
  readonly environment?: string;
  readonly night?: boolean;
  /** El objeto usado y la opción del menú (FORM_CHANGE_ITEM_USE / _MULTICHOICE). */
  readonly itemUsed?: string;
  readonly multichoice?: number;
  readonly learnedMove?: string;
}

const STATUS_MASKS: Readonly<Record<string, readonly string[]>> = {
  STATUS1_SLEEP: ['sleep'], STATUS1_POISON: ['poison'], STATUS1_BURN: ['burn'], STATUS1_FREEZE: ['freeze'],
  STATUS1_PARALYSIS: ['paralysis'], STATUS1_TOXIC_POISON: ['toxic'], STATUS1_FROSTBITE: ['frostbite'],
  STATUS1_ICY_ANY: ['freeze', 'frostbite'], STATUS1_PSN_ANY: ['poison', 'toxic'],
};
/** ¿Tiene el Pokémon alguno de los estados de esa máscara `STATUS1_*`? */
const statusMatches = (mask: string, status: string | undefined): boolean =>
  !!status && mask.split('|').some((m) => (STATUS_MASKS[m.trim()] ?? []).includes(status));
/** Una constante sin su prefijo y en minúsculas; vacía si no hay. */
const lower = (c: string | undefined, prefix: string): string => (c ?? '').replace(new RegExp(`^${prefix}`), '').toLowerCase();
/** ¿Es la constante «ninguno» de su tipo? */
const isNone = (c: string | undefined, prefix: string): boolean => !c || c === `${prefix}NONE` || c === '0';

/**
 * GetFormChangeTargetSpecies_Internal: la forma a la que cambia `species` por `method` con `ctx` (la última entrada que
 * se cumple de la tabla; si ninguna, la misma). FORM_CHANGE_BATTLE_WEATHER va aparte (battleWeatherForm).
 */
export const formChangeTarget = (species: Species, method: string, ctx: FormChangeContext): SpeciesId => {
  let target = species.id;
  const changes = species.formChanges ?? [];
  const hpCheck = (cmp: string | undefined, percent: string | undefined): boolean => {
    if (!ctx.maxHp) return false;
    const check = Math.floor((((ctx.hp ?? 0) * 100 * 100) / ctx.maxHp));
    const p = Number(percent ?? 0) * 100;
    return cmp === 'HP_HIGHER_THAN' ? check > p : cmp === 'HP_LOWER_EQ_THAN' ? check <= p : false;
  };
  for (const c of changes) {
    if (c.method !== method || c.into === species.id) continue;
    const [a1, a2, a3, a4] = c.args ?? [];
    let ok = false;
    switch (method) {
      case 'item_hold': {
        const itemOk = isNone(a1, 'ITEM_') || lower(a1, 'ITEM_') === (ctx.heldItemId ?? '');
        const abilityOk = isNone(a2, 'ABILITY_') || lower(a2, 'ABILITY_') === ctx.abilityId;
        // No vuelve a la forma base si ya está en la del objeto que lleva (dar una Tabla a un Arceus de su tipo).
        const currentItemForm = changes.some((o) => o.into === species.id && !isNone(o.args?.[0], 'ITEM_') && lower(o.args?.[0], 'ITEM_') === (ctx.heldItemId ?? ''));
        ok = itemOk && abilityOk && !currentItemForm;
        break;
      }
      case 'item_use':
        ok = lower(a1, 'ITEM_') === ctx.itemUsed && !(a2 === 'DAY' && ctx.night) && !(a2 === 'NIGHT' && !ctx.night) && !(a3 && !isNone(a3, 'STATUS1_') && statusMatches(a3, ctx.status));
        break;
      case 'item_use_multichoice':
        ok = lower(a1, 'ITEM_') === ctx.itemUsed && Number(a2 ?? 0) === ctx.multichoice;
        break;
      // FORM_CHANGE_MOVE (Keldeo con Espada Mística): fuera del combate, al aprender u olvidar el movimiento.
      case 'move':
        ok = false;
        break;
      case 'begin_battle':
      case 'end_battle':
        ok = isNone(a1, 'ITEM_') || lower(a1, 'ITEM_') === (ctx.heldItemId ?? '');
        break;
      case 'end_battle_environment':
        ok = lower(a1, 'BATTLE_ENVIRONMENT_') === ctx.environment;
        break;
      case 'withdraw': case 'deposit': case 'faint': case 'days_passed': case 'begin_wild_encounter':
        ok = true;
        break;
      case 'status':
        ok = statusMatches(a1 ?? '', ctx.status);
        break;
      case 'time_of_day':
        ok = (a1 === 'DAY' && !ctx.night) || (a1 === 'NIGHT' && !!ctx.night);
        break;
      case 'battle_mega_evolution_item': case 'battle_primal_reversion': case 'battle_ultra_burst':
        ok = lower(a1, 'ITEM_') === (ctx.heldItemId ?? '');
        break;
      case 'battle_mega_evolution_move':
        ok = (ctx.moves ?? []).includes(lower(a1, 'MOVE_'));
        break;
      case 'battle_switch_out':
        ok = isNone(a1, 'ABILITY_') || lower(a1, 'ABILITY_') === ctx.abilityId;
        break;
      case 'battle_hp_percent_during_move':
        ok = lower(a1, 'ABILITY_') === ctx.abilityId && lower(a4, 'MOVE_') === ctx.move && hpCheck(a2, a3);
        break;
      case 'battle_hp_percent_turn_end':
      case 'battle_hp_percent_send_out':
        ok = lower(a1, 'ABILITY_') === ctx.abilityId && (ctx.level ?? 0) >= Number(a4 ?? 0) && hpCheck(a2, a3);
        break;
      case 'battle_gigantamax':
        ok = !!ctx.gmaxFactor;
        break;
      case 'battle_hit_by_move_category':
        ok = lower(a1, 'ABILITY_') === ctx.abilityId && lower(a2, 'DAMAGE_CATEGORY_') === ctx.moveCategory;
        break;
      case 'battle_switch_in': case 'battle_turn_end': case 'battle_hit_by_confusion_self_dmg': case 'battle_bond':
        ok = lower(a1, 'ABILITY_') === ctx.abilityId;
        break;
      case 'battle_terastallization':
        ok = lower(a1, 'TYPE_') === ctx.teraType;
        break;
      case 'battle_before_move': case 'battle_after_move':
        ok = lower(a1, 'MOVE_') === ctx.move && (isNone(a2, 'ABILITY_') || lower(a2, 'ABILITY_') === ctx.abilityId);
        break;
      case 'battle_before_move_category':
        ok = lower(a1, 'DAMAGE_CATEGORY_') === ctx.moveCategory && (isNone(a2, 'ABILITY_') || lower(a2, 'ABILITY_') === ctx.abilityId);
        break;
      default:
        ok = false;
    }
    if (ok) target = c.into;
  }
  return target;
};

/** ¿Tiene la especie cambios de forma por este método (DoesSpeciesHaveFormChangeMethod)? */
export const hasFormChangeMethod = (species: Species, method: string): boolean => (species.formChanges ?? []).some((c) => c.method === method);

/** El objeto equipado, la habilidad y el estado de un Pokémon, para `formChangeTarget`. */
const contextOf = (mon: PokemonData): FormChangeContext => ({ heldItemId: mon.heldItemId, abilityId: String(mon.abilityId), status: mon.status.kind });

/**
 * TryFormChange fuera del combate: el Pokémon con la forma que le toca por `method` (o el mismo). Si la forma nueva
 * dura unos días (FORM_CHANGE_DAYS_PASSED: Furfrou, Hoopa), los apunta (TrySetDayLimitToFormChange).
 */
export const tryFormChange = (mon: PokemonData, method: string, speciesOf: (id: string) => Species | undefined, extra: FormChangeContext = {}): PokemonData => {
  if (mon.isEgg) return mon;
  const species = speciesOf(mon.speciesId);
  if (!species?.formChanges) return mon;
  const into = formChangeTarget(species, method, { ...contextOf(mon), ...extra });
  const target = into !== species.id ? speciesOf(into) : undefined;
  if (!target) return mon;
  const changed = withForm(mon, species, target);
  const days = target.formChanges?.find((c) => c.method === 'days_passed' && c.into !== target.id)?.args?.[0];
  return days ? { ...changed, formChangeDays: Number(days) } : changed;
};

/** UpdateDaysPassedSinceFormChange: pasan los días y, al acabarse, vuelve a su forma. */
export const formDaysPassed = (party: readonly PokemonData[], days: number, speciesOf: (id: string) => Species | undefined): readonly PokemonData[] =>
  party.map((mon) => {
    if (!mon.formChangeDays) return mon;
    const left = Math.max(0, mon.formChangeDays - days);
    const next = { ...mon, formChangeDays: left };
    return left === 0 ? tryFormChange(next, 'days_passed', speciesOf) : next;
  });
