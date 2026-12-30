import { monStats } from '../../pokemon/MonStats';
import { expForLevel } from '../../mechanics/Experience';
import { maxPp, MoveId, type Move, type MoveSlot } from '../../pokemon/Move';
import { natureFromPersonality } from '../../pokemon/Nature';
import { MAX_MOVES, PokemonInstance, PokemonUid, type Gender } from '../../pokemon/PokemonInstance';
import { AbilityId } from '../../pokemon/Ability';
import { GENDERLESS, type Species } from '../../pokemon/Species';
import { MAX_IV, STAT_NAMES, statBlock, type IndividualValues } from '../../pokemon/Stats';
import { NO_STATUS } from '../../pokemon/StatusCondition';
import type { CreatePokemonInput, PokemonFactory } from '../PokemonFactory';
import type { RandomSource } from '../RandomSource';

/** Probabilidad shiny de la 6.ª generación en adelante: 16/65536 = 1/4096. */
const SHINY_ODDS = 16;

/** Movimientos por defecto: los 4 últimos aprendidos por nivel hasta `level`, sin duplicados. */
export const defaultMoveset = (species: Species, level: number): MoveId[] => {
  const learned: MoveId[] = [];
  for (const { level: at, moveId } of species.levelUpMoves) {
    if (at > level) continue;
    const i = learned.indexOf(moveId);
    if (i >= 0) learned.splice(i, 1);
    learned.push(moveId);
  }
  return learned.slice(-MAX_MOVES);
};

/** El sexo que le toca por su personalidad (GetGenderFromSpeciesAndPersonality). */
export const genderFor = (genderRatio: number, personality: number): Gender => {
  if (genderRatio === GENDERLESS) return 'genderless';
  if (genderRatio === 254) return 'female';
  if (genderRatio === 0) return 'male';
  return genderRatio > (personality & 0xff) ? 'female' : 'male';
};

/** ¿Es variocolor? Por el ID de su entrenador y su personalidad. */
export const isShiny = (otId: number, personality: number): boolean =>
  (((otId >>> 16) ^ (otId & 0xffff) ^ (personality >>> 16) ^ (personality & 0xffff)) >>> 0) < SHINY_ODDS;

/** ComputePlayerShinyOdds: lo decide su personalidad o, si no sale, cada tirada de más. */
const rollShiny = (otId: number, personality: number, odds: CreatePokemonInput['shiny'], random: RandomSource): boolean => {
  if (odds && 'forced' in odds) return odds.forced;
  let value = personality;
  for (let left = odds?.rerolls ?? 0; !isShiny(otId, value) && left > 0; left--) value = random.nextUint32();
  return isShiny(otId, value);
};

/** Equivalente limpio a CreateMon de pokemon.c. */
export class DefaultPokemonFactory implements PokemonFactory {
  /** Crea un Pokémon de esa especie y nivel (CreateMon); lo que no diga `input` sale al azar. */
  create(input: CreatePokemonInput, random: RandomSource): PokemonInstance {
    const { species, level, template } = input;
    let personality = random.nextUint32();
    // GetMonPersonality: se tira hasta que salga el sexo pedido (si la especie tiene los dos).
    if (template?.gender && species.genderRatio !== GENDERLESS && species.genderRatio !== 0 && species.genderRatio !== 254) {
      for (let i = 0; i < 1000 && genderFor(species.genderRatio, personality) !== template.gender; i++) personality = random.nextUint32();
    }
    const otId = input.originalTrainer?.id ?? random.nextUint32();
    const nature = template?.nature ?? natureFromPersonality(personality);

    const rolled = {} as Record<keyof IndividualValues, number>;
    for (const stat of STAT_NAMES) rolled[stat] = template?.ivs?.[stat] ?? random.nextInt(MAX_IV + 1);
    // SetBoxMonPerfectIVs: algunos de los que han salido al azar pasan a ser perfectos (los que se piden, no).
    const free = STAT_NAMES.filter((stat) => template?.ivs?.[stat] === undefined);
    for (let left = species.perfectIvs ?? 0; left > 0 && free.length > 0; left--) rolled[free.splice(random.nextInt(free.length), 1)[0]!] = MAX_IV;
    const ivs: IndividualValues = rolled;
    const evs = { ...statBlock(0), ...template?.evs };

    const every = [...species.abilities, ...(species.hiddenAbility ? [species.hiddenAbility] : [])];
    const abilityId = template?.abilityId
      ? AbilityId(template.abilityId)
      : input.ability === 'first' ? species.abilities[0] ?? AbilityId('none')
      : input.ability === 'any' && every.length > 0 ? every[random.nextInt(every.length)]!
      : species.abilities[(personality & 1) % Math.max(1, species.abilities.length)] ?? species.abilities[0] ?? AbilityId('none');

    const moveIds = template?.moves?.slice(0, MAX_MOVES) ?? defaultMoveset(species, level);
    const moves: MoveSlot[] = moveIds.map((moveId) => {
      const move: Move | undefined = input.moves.get(moveId);
      return { moveId, pp: move ? maxPp(move, 0) : 0, ppUps: 0 };
    });
    if (moves.length === 0) throw new Error(`${species.id} no tiene movimientos a nivel ${level}`);

    const stats = monStats(species, { ivs, evs, level, nature, friendship: species.baseFriendship });
    return PokemonInstance.create({
      uid: PokemonUid(`${species.id}-${personality.toString(16).padStart(8, '0')}-${random.nextUint32().toString(16)}`),
      speciesId: species.id,
      nickname: template?.nickname ?? null,
      level,
      experience: expForLevel(species.growthRate, level),
      personality,
      nature,
      gender: genderFor(species.genderRatio, personality),
      shiny: rollShiny(otId, personality, input.shiny, random),
      abilityId,
      ivs,
      evs,
      stats,
      currentHp: stats.hp,
      status: NO_STATUS,
      moves,
      heldItemId: template?.heldItemId ?? null,
      friendship: species.baseFriendship,
      originalTrainer: input.originalTrainer ?? null,
      caughtBall: null,
      ...(template?.dynamaxLevel !== undefined ? { dynamaxLevel: template.dynamaxLevel } : {}),
      ...(template?.gigantamaxFactor ? { gigantamaxFactor: true } : {}),
      ...(template?.teraType ? { teraType: template.teraType } : {}),
      ...(template?.capsule ? { capsule: template.capsule } : {}),
    });
  }
}
