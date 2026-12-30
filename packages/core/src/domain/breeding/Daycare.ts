import { fieldGen, type FieldRuled } from '../config/FieldRules';
import { monStats } from '../pokemon/MonStats';
import type { Item } from '../items/Item';
import { expForLevel, levelForExp } from '../mechanics/Experience';
import { maxPp, type Move, type MoveId, type MoveSlot } from '../pokemon/Move';
import { MAX_MOVES, PokemonUid, type PokemonData } from '../pokemon/PokemonInstance';
import type { Species, SpeciesId } from '../pokemon/Species';
import { STAT_NAMES, type IndividualValues } from '../pokemon/Stats';
import { NO_STATUS } from '../pokemon/StatusCondition';
import { natureFromPersonality, type Nature } from '../pokemon/Nature';
import { defaultMoveset, genderFor, isShiny } from '../services/impl/DefaultPokemonFactory';
import type { RandomSource } from '../services/RandomSource';
import { withForm } from '../pokemon/FormChanges';

/**
 * Guardería y crianza (src/daycare.c de pokeemerald-expansion, con la configuración GEN_LATEST de
 * include/config/pokemon.h): dejar y recoger Pokémon, la experiencia por pasos, la compatibilidad,
 * los huevos (especie, naturaleza, IV, Poké Ball, habilidad y movimientos) y la cuenta atrás de la eclosión.
 */

/** Pokémon en la guardería y los pasos que lleva (cada paso es un punto de experiencia). */
export interface DaycareSlot {
  readonly mon: PokemonData;
  readonly steps: number;
}

export interface DaycareData {
  /** Hasta DAYCARE_MON_COUNT (2); el primero siempre ocupado si hay alguno (ShiftDaycareSlots). */
  readonly slots: readonly DaycareSlot[];
  /** Pasos del ciclo de huevo (daycare->stepCounter): al llegar a la longitud del ciclo, los huevos avanzan. */
  readonly stepCounter: number;
}

export const EMPTY_DAYCARE: DaycareData = { slots: [], stepCounter: 0 };
export const DAYCARE_MON_COUNT = 2;

/** GetDaycareState: DAYCARE_NO_MONS, DAYCARE_EGG_WAITING, DAYCARE_ONE_MON, DAYCARE_TWO_MONS. */
export const DAYCARE_STATE = { noMons: 0, eggWaiting: 1, oneMon: 2, twoMons: 3 } as const;

/** PARENTS_* de include/constants/daycare.h: probabilidad (%) de huevo cada 256 pasos. */
export const PARENTS = { incompatible: 0, low: 20, medium: 50, max: 70 } as const;

/** Reglas que dependen de la configuración del juego (game_config.json). */
export interface BreedingRules {
  /** P_EGG_CYCLE_LENGTH: pasos de cada ciclo de huevo (128 desde la 8.ª generación). */
  readonly eggCycleLength: number;
  /** EGG_HATCH_LEVEL (1 desde la 4.ª generación). */
  readonly hatchLevel: number;
  /** sIncreaseHatchingSpeedAbilities: con uno en el equipo, los ciclos bajan de 2 en 2. */
  readonly incubatorAbilities: readonly string[];
  /** P_SCATTERBUG_LINE_FORM_BREED: la forma de Scatterbug en la que nacen todos los de su línea. */
  readonly scatterbugForm: string;
  /** sBreedingSpecialMoveItemTable: la cría aprende `move` si un padre lleva `item`. */
  readonly specialMoveItems: readonly { readonly offspring: string; readonly item: string; readonly move: string }[];
  /** sIncenseBabyTable: antes de la 9.ª generación, sin su incienso no nace la cría (`baby`) sino `parent`. */
  readonly incenseBabies?: readonly { readonly parent: string; readonly item: string; readonly baby: string }[];
  /** La generación de cada regla de la guardería. */
  readonly features?: NonNullable<FieldRuled['features']>;
}

export const DEFAULT_BREEDING_RULES: BreedingRules = {
  eggCycleLength: 128,
  hatchLevel: 1,
  incubatorAbilities: ['magma_armor', 'flame_body', 'steam_engine'],
  scatterbugForm: 'scatterbug_fancy',
  specialMoveItems: [{ offspring: 'pichu', item: 'light_ball', move: 'volt_tackle' }],
};

/** Catálogos que necesita la crianza. */
export interface BreedingCatalog {
  readonly species: ReadonlyMap<string, Species>;
  readonly moves: ReadonlyMap<string, Move>;
  readonly items: ReadonlyMap<string, Item>;
}

/** ¿Es Ditto, que cría con casi cualquiera? */
const isDitto = (id: string): boolean => id === 'ditto';
/** El efecto del objeto que lleva equipado, o nada. */
const holdEffectOf = (catalog: BreedingCatalog, mon: PokemonData): string | undefined =>
  mon.heldItemId ? catalog.items.get(mon.heldItemId)?.holdEffect : undefined;

// ------------------------------------------------------------------ estado y pasos

/**
 * Lo que pasa en la guardería, como número para los scripts (GetDaycareState): vacía, con uno, con dos o con un huevo
 * esperando.
 */
export const daycareState = (daycare: DaycareData, eggPending: boolean): number => {
  if (eggPending) return DAYCARE_STATE.eggWaiting;
  if (daycare.slots.length === 0) return DAYCARE_STATE.noMons;
  return daycare.slots.length + 1;
};

/** Nivel que tendría con la experiencia de los pasos (GetLevelAfterDaycareSteps, sin pasar del tope de nivel). */
const levelAfterSteps = (slot: DaycareSlot, species: Species | undefined, cap: number): number =>
  species ? Math.min(Math.max(cap, slot.mon.level), levelForExp(species.growthRate, slot.mon.experience + slot.steps)) : slot.mon.level;

/** GetNumLevelsGainedFromSteps. */
export const levelsGained = (slot: DaycareSlot, catalog: BreedingCatalog, cap = 100): number =>
  levelAfterSteps(slot, catalog.species.get(slot.mon.speciesId), cap) - slot.mon.level;

/** PrepareDaycareCostStringForSelectedMon: 100 + 100 por nivel ganado. */
export const daycareCost = (slot: DaycareSlot, catalog: BreedingCatalog, cap = 100): number => 100 + 100 * levelsGained(slot, catalog, cap);

/**
 * StorePokemonInDaycare: entra en el primer hueco con 0 pasos (y, si puede, vuelve a su forma base:
 * FORM_CHANGE_DEPOSIT). Con dos dentro, se pasan los movimientos huevo (transferEggMoves).
 */
export const depositInDaycare = (daycare: DaycareData, mon: PokemonData, catalog: BreedingCatalog, rules: FieldRuled = DEFAULT_BREEDING_RULES): DaycareData => {
  if (daycare.slots.length >= DAYCARE_MON_COUNT) return daycare;
  const species = catalog.species.get(mon.speciesId);
  const into = species ? (species.formChanges ?? []).find((c) => c.method === 'deposit' && c.into !== species.id)?.into : undefined;
  const target = into ? catalog.species.get(into) : undefined;
  const stored = species && target ? withForm(mon, species, target) : mon;
  let slots = [...daycare.slots, { mon: stored, steps: 0 }];
  if (slots.length === DAYCARE_MON_COUNT) slots = transferEggMoves(slots, catalog, rules);
  return { ...daycare, slots };
};

/**
 * TransferEggMoves: quien tiene un hueco aprende los movimientos huevo del otro. En la 9.ª generación, si lleva Hierba Copia; en la
 * 8.ª, si los dos son de la misma especie; antes, nunca.
 */
const transferEggMoves = (slots: DaycareSlot[], catalog: BreedingCatalog, rules: FieldRuled): DaycareSlot[] => {
  const generation = fieldGen(rules, 'eggMoveTransfer');
  if (generation < 8) return slots;
  const give = (receiver: PokemonData, giver: PokemonData): PokemonData => {
    if (receiver.moves.length >= MAX_MOVES) return receiver;
    if (generation >= 9 ? holdEffectOf(catalog, receiver) !== 'mirror_herb' : baseOf(receiver.speciesId, catalog) !== baseOf(giver.speciesId, catalog)) return receiver;
    const eggMoves = catalog.species.get(eggSpeciesOf(receiver.speciesId, catalog))?.eggMoves ?? [];
    let moves = [...receiver.moves];
    for (const slot of giver.moves) {
      if (moves.length >= MAX_MOVES) break;
      if (moves.some((m) => m.moveId === slot.moveId) || !eggMoves.includes(slot.moveId)) continue;
      moves = [...moves, newSlot(slot.moveId, catalog)];
    }
    return { ...receiver, moves };
  };
  const [a, b] = slots;
  if (!a || !b) return slots;
  const first = give(a.mon, b.mon);
  const second = give(b.mon, first);
  return [{ ...a, mon: first }, { ...b, mon: second }];
};

/** El hueco de un movimiento recién aprendido, con todos sus PP. */
const newSlot = (moveId: MoveId, catalog: BreedingCatalog): MoveSlot => {
  const move = catalog.moves.get(moveId);
  return { moveId, pp: move ? maxPp(move, 0) : 0, ppUps: 0 };
};

/**
 * TakeSelectedPokemonFromDaycare: suma los pasos a la experiencia, sube los niveles que toquen aprendiendo
 * por el camino los movimientos de cada nivel (si ya tiene cuatro, olvida el primero) y recalcula sus
 * estadísticas. Devuelve el Pokémon y la guardería sin él (el segundo pasa al primer hueco).
 */
export const withdrawFromDaycare = (daycare: DaycareData, index: number, catalog: BreedingCatalog, cap = 100): { mon: PokemonData; daycare: DaycareData } | null => {
  const slot = daycare.slots[index];
  if (!slot) return null;
  const species = catalog.species.get(slot.mon.speciesId);
  let mon = slot.mon;
  if (species && mon.level < cap) {
    const experience = Math.min(mon.experience + slot.steps, expForLevel(species.growthRate, cap));
    const newLevel = levelForExp(species.growthRate, experience);
    let moves = [...mon.moves];
    for (let level = mon.level + 1; level <= newLevel; level++) {
      for (const learn of species.levelUpMoves) {
        if (learn.level !== level || moves.some((m) => m.moveId === learn.moveId)) continue;
        // DeleteFirstMoveAndGiveMoveToMon: con cuatro, se va el primero y el nuevo entra el último.
        moves = moves.length >= MAX_MOVES ? [...moves.slice(1), newSlot(learn.moveId, catalog)] : [...moves, newSlot(learn.moveId, catalog)];
      }
    }
    const stats = monStats(species, { ...mon, level: newLevel });
    const missing = mon.stats.hp - mon.currentHp;
    mon = { ...mon, experience, level: newLevel, moves, stats, currentHp: mon.currentHp <= 0 ? 0 : Math.max(1, stats.hp - missing) };
  }
  const slots = daycare.slots.filter((_, i) => i !== index);
  return { mon, daycare: { ...daycare, slots } };
};

/**
 * _IncrementDaycareSteps: un paso más para cada uno; con dos dentro y sin huevo pendiente, cada 256 pasos del
 * segundo hay una tirada con la compatibilidad (mejorada por el Amuleto Oval). Devuelve si aparece un huevo.
 */
export const daycareStep = (
  daycare: DaycareData,
  eggPending: boolean,
  hasOvalCharm: boolean,
  catalog: BreedingCatalog,
  random: RandomSource,
): { daycare: DaycareData; eggTriggered: boolean } => {
  if (daycare.slots.length === 0) return { daycare, eggTriggered: false };
  const slots = daycare.slots.map((s) => ({ ...s, steps: s.steps + 1 }));
  const next = { ...daycare, slots };
  const second = slots[1];
  if (slots.length !== DAYCARE_MON_COUNT || eggPending || !second || (second.steps & 0xff) !== 0xff) return { daycare: next, eggTriggered: false };
  const score = withOvalCharm(compatibility(slots, catalog), hasOvalCharm);
  return { daycare: next, eggTriggered: random.nextInt(100) < score };
};

/** ModifyBreedingScoreForOvalCharm. */
const withOvalCharm = (score: number, hasCharm: boolean): number => {
  if (!hasCharm) return score;
  return score === 20 ? 40 : score === 50 ? 80 : score === 70 ? 88 : score;
};

// ------------------------------------------------------------------ compatibilidad

/** GetDaycareCompatibilityScore: PARENTS_* según grupos huevo, sexos, especie y entrenador original. */
export const compatibility = (slots: readonly DaycareSlot[], catalog: BreedingCatalog): number => {
  const [a, b] = slots;
  if (!a || !b) return PARENTS.incompatible;
  const sa = catalog.species.get(a.mon.speciesId);
  const sb = catalog.species.get(b.mon.speciesId);
  if (!sa || !sb) return PARENTS.incompatible;
  const ga = sa.eggGroups ?? [];
  const gb = sb.eggGroups ?? [];
  if (ga[0] === 'no_eggs_discovered' || gb[0] === 'no_eggs_discovered' || ga.length === 0 || gb.length === 0) return PARENTS.incompatible;
  if (ga[0] === 'ditto' && gb[0] === 'ditto') return PARENTS.incompatible;
  const sameTrainer = (a.mon.originalTrainer?.id ?? -1) === (b.mon.originalTrainer?.id ?? -2);
  if (ga[0] === 'ditto' || gb[0] === 'ditto') return sameTrainer ? PARENTS.low : PARENTS.medium;
  const genderA = genderFor(sa.genderRatio, a.mon.personality);
  const genderB = genderFor(sb.genderRatio, b.mon.personality);
  if (genderA === genderB || genderA === 'genderless' || genderB === 'genderless') return PARENTS.incompatible;
  if (!ga.some((g) => gb.includes(g))) return PARENTS.incompatible;
  if (sa.id === sb.id) return sameTrainer ? PARENTS.medium : PARENTS.max;
  return sameTrainer ? PARENTS.low : PARENTS.medium;
};

/** SetDaycareCompatibilityString: el texto que toca (sCompatibilityMessages). */
export const compatibilityTextIndex = (score: number): number =>
  score === PARENTS.max ? 0 : score === PARENTS.medium ? 1 : score === PARENTS.low ? 2 : 3;

// ------------------------------------------------------------------ el huevo

/** Especie de la que evoluciona cada una (para GetEggSpecies). */
const preEvolutions = new WeakMap<ReadonlyMap<string, Species>, Map<string, string>>();
/** De cada especie, aquella de la que evoluciona. Se calcula una vez por catálogo. */
const preEvolutionOf = (catalog: BreedingCatalog): Map<string, string> => {
  let map = preEvolutions.get(catalog.species);
  if (!map) {
    map = new Map();
    for (const s of catalog.species.values()) {
      for (const e of s.evolutions) if (!map.has(e.into)) map.set(e.into, s.id);
    }
    preEvolutions.set(catalog.species, map);
  }
  return map;
};

/** GetEggSpecies: la primera fase de su línea evolutiva. */
export const eggSpeciesOf = (speciesId: string, catalog: BreedingCatalog): string => {
  const pre = preEvolutionOf(catalog);
  let current = speciesId;
  for (let i = 0; i < 5; i++) {
    const before = pre.get(current);
    if (!before) break;
    current = before;
  }
  return current;
};

const REGIONAL_KINDS = new Set(['alola', 'galar', 'hisui', 'paldea']);
/** La especie base de una forma, o ella misma. */
const baseOf = (id: string, catalog: BreedingCatalog): string => (catalog.species.get(id)?.baseSpecies as string | undefined) ?? id;

/**
 * IsSpeciesForeignRegionalForm en Hoenn: es una forma regional, o la especie tiene formas regionales (ninguna es
 * de Hoenn), así que GetRegionalFormByRegion devuelve la primera de su tabla, la base.
 */
const isForeignRegional = (id: string, catalog: BreedingCatalog): boolean => {
  const species = catalog.species.get(id);
  if (!species) return false;
  if (species.formKind && REGIONAL_KINDS.has(species.formKind)) return true;
  const base = catalog.species.get(baseOf(id, catalog));
  return (base?.forms ?? []).some((f) => REGIONAL_KINDS.has(catalog.species.get(f)?.formKind ?? ''));
};

/** sGenderDivergentSpecies: estas especies tienen una pareja, la hembra y el macho; hasta la 4.ª generación, el macho solo cría a los suyos. */
const GENDER_DIVERGENT: readonly (readonly [string, string])[] = [['nidoran_f', 'nidoran_m'], ['illumise', 'volbeat']];

/** ¿Es hembra? */
const isFemale = (mon: PokemonData, catalog: BreedingCatalog): boolean => {
  const species = catalog.species.get(mon.speciesId);
  return !!species && genderFor(species.genderRatio, mon.personality) === 'female';
};

/** Padres: [madre, padre] (la hembra o, con Ditto, el otro), como DetermineEggSpeciesAndParentSlots. */
const parentSlots = (slots: readonly DaycareSlot[], catalog: BreedingCatalog): [number, number] => {
  let parents: [number, number] = [0, 0];
  slots.forEach((slot, i) => {
    const species = catalog.species.get(slot.mon.speciesId);
    if (isDitto(slot.mon.speciesId)) parents = [i ^ 1, i];
    else if (species && genderFor(species.genderRatio, slot.mon.personality) === 'female') parents = [i, i ^ 1];
  });
  return parents;
};

/** DetermineEggSpeciesAndParentSlots y AlterEggSpeciesWithIncenseItem. */
export const determineEggSpecies = (
  slots: readonly DaycareSlot[],
  catalog: BreedingCatalog,
  random: RandomSource,
  rules: BreedingRules = DEFAULT_BREEDING_RULES,
): { species: string; mother: number; father: number } => {
  let [mother, father] = parentSlots(slots, catalog);
  const motherMon = slots[mother]?.mon;
  const fatherMon = slots[father]?.mon;
  if (!motherMon || !fatherMon) return { species: '', mother, father };
  const motherEgg = eggSpeciesOf(motherMon.speciesId, catalog);
  const fatherEgg = eggSpeciesOf(fatherMon.speciesId, catalog);
  const motherEverstone = holdEffectOf(catalog, motherMon) === 'prevent_evolve';
  const fatherEverstone = holdEffectOf(catalog, fatherMon) === 'prevent_evolve';
  let species: string;
  if (motherEverstone) species = motherEgg;
  else if (isForeignRegional(fatherEgg, catalog) && fatherEverstone && baseOf(motherEgg, catalog) === baseOf(fatherEgg, catalog)) species = fatherEgg;
  else if (isForeignRegional(motherEgg, catalog)) species = baseOf(motherEgg, catalog);
  else species = motherEgg;
  for (const pair of GENDER_DIVERGENT) {
    if (species === pair[0] || (species === pair[1] && fieldGen(rules, 'maleSpeciesOffspring') >= 5)) {
      species = pair[random.nextInt(100) < 50 ? 1 : 0];
      break;
    }
  }
  const base = baseOf(species, catalog);
  if (species === 'manaphy') species = 'phione';
  else if (base === 'rotom' || base === 'furfrou') species = base;
  else if (base === 'scatterbug' && catalog.species.has(rules.scatterbugForm)) species = rules.scatterbugForm;
  else if (species === 'sinistea_antique' || species === 'poltchageist_artisan' || species === 'mimikyu_totem_disguised' || species === 'togedemaru_totem') {
    species = base;
  }
  // P_INCENSE_BREEDING: antes de la 9.ª generación, si ninguno lleva el incienso, nace ya crecido.
  const incense = fieldGen(rules, 'incenseBreeding') < 9 ? rules.incenseBabies?.find((b) => b.baby === species) : undefined;
  if (incense && !slots.some((s) => s.mon.heldItemId === incense.item)) species = incense.parent;
  // Ditto hace de "madre" si el otro es macho.
  const motherSpecies = catalog.species.get(motherMon.speciesId);
  if (isDitto(fatherMon.speciesId) && motherSpecies && genderFor(motherSpecies.genderRatio, motherMon.personality) !== 'female') {
    [mother, father] = [father, mother];
  }
  return { species, mother, father };
};

/** GetEligibleParentToPassNatureVanilla: en la 3.ª generación la pasa el Ditto (si son dos, uno al azar) o, si no hay, la hembra. */
const oldNatureParent = (slots: readonly DaycareSlot[], catalog: BreedingCatalog, random: RandomSource): number => {
  const dittos = slots.flatMap((s, i) => (isDitto(s.mon.speciesId) ? [i] : []));
  if (dittos.length === DAYCARE_MON_COUNT) return random.nextInt(2);
  return dittos[0] ?? slots.findIndex((s) => isFemale(s.mon, catalog));
};

/**
 * GetChildNature: con Piedra Eterna, la naturaleza de quien la lleva (si las dos, una al azar). Hasta la 4.ª generación, solo la mitad
 * de las veces; en la 3.ª, además, solo la de uno de los padres; antes no había naturalezas que pasar.
 */
export const childNature = (slots: readonly DaycareSlot[], catalog: BreedingCatalog, random: RandomSource, rules: FieldRuled = DEFAULT_BREEDING_RULES): Nature | null => {
  const generation = fieldGen(rules, 'natureInheritance');
  if (generation < 3) return null;
  const parent = generation === 3 ? oldNatureParent(slots, catalog, random) : null;
  const holders = slots.map((s, i) => (holdEffectOf(catalog, s.mon) === 'prevent_evolve' && (parent === null || parent === i) ? i : -1)).filter((i) => i >= 0);
  if (holders.length === 0 || (generation < 5 && random.nextInt(2) !== 0)) return null;
  const slot = holders.length === DAYCARE_MON_COUNT ? random.nextInt(2) : holders[0] ?? 0;
  return slots[slot]?.mon.nature ?? null;
};

const STAT_ORDER = STAT_NAMES;

/** InheritIVs: 3 IV de los padres (5 con Lazo Destino); un Objeto Recio fija la suya. */
export const inheritIvs = (slots: readonly DaycareSlot[], base: IndividualValues, catalog: BreedingCatalog, random: RandomSource): IndividualValues => {
  const ivs: Record<string, number> = { ...base };
  let randParents = random.range(0, 31);
  let randIv = random.range(0, 719);
  const available = [...STAT_ORDER];
  let howMany = 3;
  const power: { slot: number; stat: string }[] = [];
  slots.forEach((s, i) => {
    const item = s.mon.heldItemId ? catalog.items.get(s.mon.heldItemId) : undefined;
    if (item?.holdEffect === 'destiny_knot') howMany = 5;
    if (item?.holdEffect === 'power_item' && item.holdStat) power.push({ slot: i, stat: item.holdStat });
  });
  let start = 0;
  if (power.length > 0) {
    let chosen = power[0];
    if (power.length === 2) {
      chosen = power[randParents & 1];
      randParents >>>= 1;
    }
    if (chosen) {
      const parent = slots[chosen.slot]?.mon;
      if (parent) ivs[chosen.stat] = parent.ivs[chosen.stat as keyof IndividualValues];
      available.splice(available.indexOf(chosen.stat as never), 1);
      start = 1;
    }
  }
  const selected: string[] = [];
  for (let i = start; i < howMany; i++) {
    const remaining = STAT_ORDER.length - i;
    const index = randIv % remaining;
    randIv = Math.floor(randIv / remaining);
    selected[i] = available[index] as string;
    available.splice(index, 1);
  }
  for (let i = start; i < howMany; i++) {
    const parent = slots[randParents & 1]?.mon;
    randParents >>>= 1;
    const stat = selected[i];
    if (parent && stat) ivs[stat] = parent.ivs[stat as keyof IndividualValues];
  }
  return ivs as unknown as IndividualValues;
};

/**
 * InheritPokeball: la de la madre (o del que no es Ditto); si son de la misma especie, la de uno al azar. En la 6.ª generación, solo la
 * de la madre; antes, siempre una Poké Ball.
 */
export const inheritedBall = (slots: readonly DaycareSlot[], catalog: BreedingCatalog, random: RandomSource, rules: FieldRuled = DEFAULT_BREEDING_RULES): string => {
  const generation = fieldGen(rules, 'ballInheritance');
  if (generation < 6 || (generation === 6 && !slots.some((s) => isFemale(s.mon, catalog)))) return 'poke_ball';
  let slot = -1;
  slots.forEach((s, i) => {
    const species = catalog.species.get(s.mon.speciesId);
    if (species && genderFor(species.genderRatio, s.mon.personality) === 'female') slot = i;
    if (slot < 0 && !isDitto(s.mon.speciesId)) slot = i;
  });
  const [a, b] = slots;
  if (generation >= 7 && a && b && baseOf(a.mon.speciesId, catalog) === baseOf(b.mon.speciesId, catalog)) slot = random.nextInt(100) < 50 ? 1 : 0;
  const ball = slots[Math.max(0, slot)]?.mon.caughtBall ?? 'poke_ball';
  return ball === 'master_ball' || ball === 'cherish_ball' || ball === 'strange_ball' ? 'poke_ball' : ball;
};

/** Hueco de habilidad (MON_DATA_ABILITY_NUM): 0, 1 o 2 (oculta). */
const abilitySlot = (mon: PokemonData, species: Species | undefined): number => {
  if (!species) return 0;
  if (species.hiddenAbility && mon.abilityId === species.hiddenAbility && !species.abilities.includes(mon.abilityId)) return 2;
  return Math.max(0, species.abilities.indexOf(mon.abilityId));
};

/**
 * InheritAbility: el hueco de la madre (o del que no es Ditto), un 80 % de las veces (la oculta, un 60 %). En la 5.ª generación, solo
 * la de la madre con un macho, siempre un 80 %; antes no se heredaba.
 */
export const inheritedAbilitySlot = (slots: readonly DaycareSlot[], catalog: BreedingCatalog, random: RandomSource, rules: FieldRuled = DEFAULT_BREEDING_RULES): number | null => {
  const generation = fieldGen(rules, 'abilityInheritance');
  if (generation < 5) return null;
  // Con Ditto (que no tiene sexo) no hay una hembra y un macho.
  const couple = slots.some((s) => isFemale(s.mon, catalog)) && slots.some((s) => catalog.species.get(s.mon.speciesId) && genderFor(catalog.species.get(s.mon.speciesId)!.genderRatio, s.mon.personality) === 'male');
  if (generation === 5 && !couple) return null;
  let slot = -1;
  slots.forEach((s, i) => {
    const species = catalog.species.get(s.mon.speciesId);
    if (species && genderFor(species.genderRatio, s.mon.personality) === 'female') slot = i;
    if (slot < 0 && !isDitto(s.mon.speciesId)) slot = i;
  });
  const parent = slots[slot]?.mon;
  if (!parent) return null;
  const inherit = abilitySlot(parent, catalog.species.get(parent.speciesId));
  if (random.nextInt(100) >= (inherit === 2 && generation > 5 ? 60 : 80)) return null;
  return inherit;
};

/**
 * BuildEggMoveset: los iniciales, los comunes de los dos que aprende por nivel y los de huevo del padre y de la madre. Hasta la 5.ª
 * generación: los de huevo del padre, los de máquina del padre y los comunes de los dos.
 */
export const eggMoveset = (
  species: Species,
  father: PokemonData,
  mother: PokemonData,
  level: number,
  catalog: BreedingCatalog,
  rules: Pick<BreedingRules, 'specialMoveItems' | 'features'> = DEFAULT_BREEDING_RULES,
): MoveId[] => {
  let moves: MoveId[] = defaultMoveset(species, level);
  const add = (move: MoveId): void => {
    if (moves.includes(move)) return;
    moves = moves.length >= MAX_MOVES ? [...moves.slice(1), move] : [...moves, move];
  };
  const fatherMoves = father.moves.map((m) => m.moveId);
  const motherMoves = mother.moves.map((m) => m.moveId);
  const levelUp = new Set(species.levelUpMoves.map((m) => m.moveId as string));
  const eggMoves = new Set((species.eggMoves ?? []) as readonly string[]);
  // GiveParentSharedLevelUpMoves, GiveParentEggMoves y GiveParentTmMoves.
  const shared = (): void => fatherMoves.filter((m) => motherMoves.includes(m) && levelUp.has(m)).forEach(add);
  const fromEgg = (known: readonly MoveId[]): void => known.filter((m) => eggMoves.has(m)).forEach(add);
  if (fieldGen(rules, 'moveInheritance') < 6) {
    const machines = new Set([...catalog.items.values()].flatMap((i) => (i.effect.kind === 'teach_move' ? [String(i.effect.moveId)] : [])));
    fromEgg(fatherMoves);
    fatherMoves.filter((m) => machines.has(m) && species.teachableMoves?.includes(m)).forEach(add);
    shared();
  } else {
    shared();
    fromEgg(fatherMoves);
    fromEgg(motherMoves);
  }
  for (const special of rules.specialMoveItems) {
    if (special.offspring === species.id && (father.heldItemId === special.item || mother.heldItemId === special.item) && catalog.moves.has(special.move)) {
      add(special.move as MoveId);
    }
  }
  return moves;
};

/**
 * _GiveEggFromDaycare: el huevo de los dos que hay en la guardería, o null si no son compatibles.
 * El huevo nace a EGG_HATCH_LEVEL, con el jugador como entrenador, y sus ciclos en `friendship`.
 */
export const createDaycareEgg = (
  slots: readonly DaycareSlot[],
  trainer: { readonly name: string; readonly id: number },
  catalog: BreedingCatalog,
  random: RandomSource,
  rules: BreedingRules = DEFAULT_BREEDING_RULES,
): PokemonData | null => {
  if (compatibility(slots, catalog) === PARENTS.incompatible) return null;
  const { species: speciesId, mother, father } = determineEggSpecies(slots, catalog, random, rules);
  const species = catalog.species.get(speciesId);
  const motherMon = slots[mother]?.mon;
  const fatherMon = slots[father]?.mon;
  if (!species || !motherMon || !fatherMon) return null;
  const personality = random.nextUint32();
  const nature = childNature(slots, catalog, random, rules) ?? natureFromPersonality(personality);
  const rolled = {} as Record<keyof IndividualValues, number>;
  for (const stat of STAT_NAMES) rolled[stat] = random.nextInt(32);
  const ivs = inheritIvs(slots, rolled, catalog, random);
  const ball = inheritedBall(slots, catalog, random, rules);
  const moveIds = eggMoveset(species, fatherMon, motherMon, rules.hatchLevel, catalog, rules);
  const inherited = inheritedAbilitySlot(slots, catalog, random, rules);
  const slot = inherited ?? (personality & 1) % Math.max(1, species.abilities.length);
  const abilityId = (slot === 2 ? species.hiddenAbility : species.abilities[slot]) ?? species.abilities[0] ?? species.hiddenAbility;
  const stats = monStats(species, { ivs, evs: { hp: 0, attack: 0, defense: 0, speed: 0, spAttack: 0, spDefense: 0 }, level: rules.hatchLevel, nature, friendship: species.baseFriendship });
  return {
    uid: PokemonUid(`${species.id}-${personality.toString(16).padStart(8, '0')}-${random.nextUint32().toString(16)}`),
    speciesId: species.id as SpeciesId,
    nickname: null,
    level: rules.hatchLevel,
    experience: expForLevel(species.growthRate, rules.hatchLevel),
    personality,
    nature,
    gender: genderFor(species.genderRatio, personality),
    shiny: isShiny(trainer.id, personality),
    abilityId: abilityId as never,
    ivs,
    evs: { hp: 0, attack: 0, defense: 0, speed: 0, spAttack: 0, spDefense: 0 },
    stats,
    currentHp: stats.hp,
    status: NO_STATUS,
    moves: moveIds.map((m) => newSlot(m, catalog)),
    heldItemId: null,
    friendship: species.eggCycles,
    originalTrainer: { name: trainer.name, id: trainer.id },
    caughtBall: ball,
    met: { level: 0, mapSection: null },
    isEgg: true,
  };
};

// ------------------------------------------------------------------ eclosión

/**
 * TryToHatchEgg: cada `eggCycleLength` pasos, los huevos del equipo pierden un ciclo (dos con Cuerpo Llama,
 * Escudo Magma o Motor Vapor en el equipo). El primero que ya estaba a 0 eclosiona: se devuelve su posición.
 */
export const eggCycleStep = (
  stepCounter: number,
  party: readonly PokemonData[],
  rules: BreedingRules = DEFAULT_BREEDING_RULES,
): { stepCounter: number; party: readonly PokemonData[]; hatchIndex: number | null } => {
  const counter = stepCounter + 1;
  if (counter < rules.eggCycleLength) return { stepCounter: counter, party, hatchIndex: null };
  const incubator = party.some((p) => !p.isEgg && rules.incubatorAbilities.includes(p.abilityId));
  const toSub = incubator ? 2 : 1;
  const next = [...party];
  for (let i = 0; i < next.length; i++) {
    const mon = next[i];
    if (!mon?.isEgg) continue;
    if (mon.friendship !== 0) next[i] = { ...mon, friendship: mon.friendship >= toSub ? mon.friendship - toSub : mon.friendship - 1 };
    else return { stepCounter: 0, party: next, hatchIndex: i };
  }
  return { stepCounter: 0, party: next, hatchIndex: null };
};

/** AddHatchedMonToParty: deja de ser huevo, amistad 120, conocido en esta zona a nivel 0 ("eclosionó en…"). */
export const hatchEgg = (egg: PokemonData, trainer: { readonly name: string; readonly id: number }, mapSection: string | null): PokemonData => ({
  ...egg,
  isEgg: false,
  nickname: null,
  friendship: 120,
  met: { level: 0, mapSection },
  originalTrainer: { name: trainer.name, id: trainer.id },
});
