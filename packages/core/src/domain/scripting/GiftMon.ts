import { AbilityId } from '../pokemon/Ability';
import { ItemId } from '../items/Item';
import { MoveId } from '../pokemon/Move';
import { NATURES } from '../pokemon/Nature';
import type { Species } from '../pokemon/Species';
import { MAX_IV, STAT_NAMES } from '../pokemon/Stats';
import type { TrainerPokemonTemplate } from '../trainer/Trainer';
import type { ScriptArg } from './ScriptData';

/** Las características, en el orden en que las lleva la orden. */
const STATS = ['hp', 'attack', 'defense', 'speed', 'spAttack', 'spDefense'] as const;
/** Lo que puede ir detrás de la especie y el nivel en `givemon` y `createmon` (asm/macros/event.inc), en su orden: también se pueden nombrar. */
export const GIFT_FIELDS = [
  'item', 'ball', 'nature', 'abilityNum', 'gender',
  'hpEv', 'atkEv', 'defEv', 'speedEv', 'spAtkEv', 'spDefEv', 'hpIv', 'atkIv', 'defIv', 'speedIv', 'spAtkIv', 'spDefIv',
  'move1', 'move2', 'move3', 'move4', 'shinyMode', 'gmaxFactor', 'teraType', 'dmaxLevel', 'isEgg',
] as const;
/** Uno de esos datos. */
export type GiftField = (typeof GIFT_FIELDS)[number];
/** Lo que dice un guion de un Pokémon que regala, ya sin variables: números o nombres de constante (`ITEM_…`). */
export type GiftDetails = Readonly<Partial<Record<GiftField, number | string>>>;

/** Los prefijos de los datos que el original escribe con una constante. */
const PREFIX: Readonly<Partial<Record<GiftField, string>>> = {
  item: 'ITEM_', ball: 'ITEM_', nature: 'NATURE_', move1: 'MOVE_', move2: 'MOVE_', move3: 'MOVE_', move4: 'MOVE_', teraType: 'TYPE_',
};
/** El tope de esfuerzo entre todas las características (MAX_TOTAL_EVS) y de cada una (MAX_PER_STAT_EVS). */
const [MAX_EVS, MAX_EV] = [510, 252] as const;
/** El número de cada sexo (MON_MALE y MON_FEMALE): con otro, sale al azar. */
const GENDERS: Readonly<Record<string, 'male' | 'female'>> = { 0: 'male', 254: 'female', MON_MALE: 'male', MON_FEMALE: 'female' };
/** Qué se hace con el color (enum ShinyMode): nunca, siempre o lo que toque. */
const SHINY: Readonly<Record<string, boolean>> = { 0: false, 1: true, SHINY_MODE_NEVER: false, SHINY_MODE_ALWAYS: true, FALSE: false, TRUE: true };

/**
 * Lee lo que va detrás de la especie y el nivel: por orden (`ITEM_ORAN_BERRY`) o por su nombre (`move1 = MOVE_SURF`).
 * `read` da el valor de una variable y pasa el número de una constante con ese prefijo a su nombre.
 */
export const readGift = (args: readonly ScriptArg[], read: (arg: ScriptArg, prefix: string | undefined) => number | string): GiftDetails => {
  const out: Partial<Record<GiftField, number | string>> = {};
  let next = 0;
  for (const arg of args) {
    const [, name, given] = /^(\w+)\s*=\s*(.+)$/.exec(String(arg)) ?? [];
    const field = name === undefined ? GIFT_FIELDS[next] : GIFT_FIELDS.find((f) => f === name);
    // Detrás de uno con nombre, los que no lo llevan siguen por donde iban.
    if (name === undefined) next++;
    // Uno en blanco (`givemon X, 5, , ITEM_LUXURY_BALL`) es como no ponerlo.
    if (field === undefined || arg === '') continue;
    out[field] = read(given === undefined ? arg : /^-?\d+$/.test(given) ? Number(given) : given, PREFIX[field]);
  }
  return out;
};

/** El nombre interno de una constante (`ITEM_ORAN_BERRY` → `oran_berry`), o `undefined` si no hay ninguna. */
const idOf = (value: number | string | undefined, prefix: string): string | undefined => {
  const id = typeof value === 'string' ? value.replace(new RegExp(`^${prefix}`), '').toLowerCase() : undefined;
  return id === 'none' || id === 'default' ? undefined : id;
};

/** Los valores de las seis características, sin los que no se dicen. */
const statsOf = (details: GiftDetails, suffix: 'Ev' | 'Iv', max: number): Partial<Record<(typeof STAT_NAMES)[number], number>> =>
  Object.fromEntries(STATS.flatMap((stat, i) => {
    const value = details[GIFT_FIELDS[(suffix === 'Ev' ? 5 : 11) + i] as GiftField];
    // Un IV por encima del tope (USE_RANDOM_IVS) es al azar.
    return typeof value === 'number' && (suffix === 'Ev' || value <= max) ? [[stat, Math.max(0, Math.min(max, value))]] : [];
  }));

/** Lo que se pide a la fábrica para un regalo así (CreateMonFromTemplate). */
export const giftTemplate = (species: Species, level: number, details: GiftDetails): TrainerPokemonTemplate => {
  const item = idOf(details.item, 'ITEM_');
  const nature = typeof details.nature === 'number' ? NATURES[details.nature] : NATURES.find((n) => n === idOf(details.nature, 'NATURE_'));
  // La habilidad va por su hueco: la primera, la segunda o la oculta. Un hueco vacío es el primero.
  const abilities = [species.abilities[0], species.abilities[1], species.hiddenAbility];
  const ability = typeof details.abilityNum === 'number' ? abilities[details.abilityNum] ?? abilities[0] : undefined;
  const gender = GENDERS[String(details.gender)];
  const evs = statsOf(details, 'Ev', MAX_EV);
  // El esfuerzo no pasa del total: lo que sobre se pierde, empezando por el final.
  let left = MAX_EVS;
  for (const stat of STATS) if (evs[stat] !== undefined) left -= evs[stat] = Math.min(left, evs[stat]);
  // Con algún movimiento puesto, sus huecos vacíos se saltan; sin ninguno, los de su nivel.
  const moves = [details.move1, details.move2, details.move3, details.move4].flatMap((move) => idOf(move, 'MOVE_') ?? []);
  const tera = idOf(details.teraType, 'TYPE_');
  return {
    speciesId: species.id, level, evs, ivs: statsOf(details, 'Iv', MAX_IV),
    ...(item ? { heldItemId: ItemId(item) } : {}),
    ...(nature ? { nature } : {}),
    ...(ability ? { abilityId: String(AbilityId(ability)) } : {}),
    ...(gender ? { gender } : {}),
    ...(moves.length > 0 ? { moves: moves.map((move) => MoveId(move)) } : {}),
    ...(typeof details.dmaxLevel === 'number' ? { dynamaxLevel: details.dmaxLevel } : {}),
    ...(details.gmaxFactor === 1 || details.gmaxFactor === 'TRUE' ? { gigantamaxFactor: true } : {}),
    ...(tera ? { teraType: tera } : {}),
  };
};

/** Si tiene que ser variocolor sí o sí (o nunca); `undefined`, lo que toque. */
export const giftShiny = (details: GiftDetails): boolean | undefined => SHINY[String(details.shinyMode)];

/** La bola en la que viene: la que se diga o una Poké Ball. */
export const giftBall = (details: GiftDetails): string => idOf(details.ball, 'ITEM_') ?? 'poke_ball';
