import { describe, expect, it } from 'vitest';
import type { BreedingCatalog, DaycareSlot, FeatureConfig, FieldRule, PokemonData, RandomSource, Species } from '../src';
import { addEffortValues, childNature, DEFAULT_BREEDING_RULES, DefaultPokemonFactory, depositInDaycare, determineEggSpecies, eggMoveset, EMPTY_DAYCARE, evolutionTarget, evsPerStat, fieldGen, inheritedAbilitySlot, inheritedBall, planFishing, pokedexListing, poisonedOut, poisonHurtsWalking, poisonParty, speciesWith } from '../src';
import { ITEMS, mon, MOVES, SPECIES } from './battlePlay';

/** Lo que hace fuera del combate cada generación (los ajustes GEN_* de expansion que no son B_*). */
const CATALOG = { species: SPECIES, moves: MOVES, items: ITEMS } as unknown as BreedingCatalog;
const roll = (value: number): RandomSource => ({ nextInt: (n) => Math.min(n - 1, value), range: (min) => min, chance: () => false, nextUint32: () => 0 });
const old = (rule: FieldRule, generation: number): { features: FeatureConfig } => ({ features: { [`mechanics.${rule}`]: generation } });
const bred = (rule: FieldRule, generation: number) => ({ ...DEFAULT_BREEDING_RULES, ...old(rule, generation) });
const one = (id: string, sex: 'f' | 'm', more: Partial<PokemonData> = {}, moves = ['tackle']): PokemonData => ({ ...mon(id, moves), personality: sex === 'f' ? 0 : 255, ...more });
const pair = (...mons: PokemonData[]): DaycareSlot[] => mons.map((m) => ({ mon: m, steps: 0 }));
const stone = { heldItemId: 'everstone' as never };

describe('las reglas de fuera del combate', () => {
  it('sin elegir nada, las de siempre; o la generación que se pida', () => {
    expect([fieldGen({}, 'evCap'), fieldGen(null, 'fishingMinigame'), fieldGen(old('evCap', 4), 'evCap')]).toEqual([9, 3, 4]);
  });
});

describe('la crianza', () => {
  it('antes de la 9.ª generación, sin el incienso nace ya crecido', () => {
    const rules = { ...bred('incenseBreeding', 8), incenseBabies: [{ parent: 'marill', item: 'sea_incense', baby: 'azurill' }] };
    const egg = (held: string | null, by = rules) => determineEggSpecies(pair(one('marill', 'f', held ? { heldItemId: held as never } : {}), one('marill', 'm')), CATALOG, roll(0), by).species;
    expect([egg(null), egg('sea_incense'), egg(null, { ...rules, features: {} })]).toEqual(['marill', 'azurill', 'azurill']);
  });

  it('hasta la 4.ª, Nidoran macho con Ditto solo cría machos', () => {
    const egg = (generation: number) => [0, 99].map((r) => determineEggSpecies(pair(one('nidoran_m', 'm'), one('ditto', 'f')), CATALOG, roll(r), bred('maleSpeciesOffspring', generation)).species);
    expect([egg(4), egg(5)]).toEqual([['nidoran_m', 'nidoran_m'], ['nidoran_m', 'nidoran_f']]);
  });

  it('la naturaleza, con la Piedra Eterna: nunca, la mitad de las veces o siempre', () => {
    const child = (generation: number, r: number, slots = pair(one('zigzagoon', 'f', { ...stone, nature: 'bold' }), one('zigzagoon', 'm'))) => childNature(slots, CATALOG, roll(r), bred('natureInheritance', generation));
    expect([child(2, 0), child(3, 0), child(3, 1), child(4, 0), child(4, 1), child(5, 1)]).toEqual([null, 'bold', null, 'bold', null, 'bold']);
    // En la 3.ª solo vale la de la madre o la de Ditto, no la del padre.
    const father = pair(one('zigzagoon', 'f'), one('zigzagoon', 'm', { ...stone, nature: 'bold' }));
    expect([child(3, 0, father), child(4, 0, father)]).toEqual([null, 'bold']);
    expect(child(3, 0, pair(one('ditto', 'f', { ...stone, nature: 'calm' }), one('zigzagoon', 'f')))).toBe('calm');
    expect(child(3, 0, pair(one('ditto', 'f', { ...stone, nature: 'calm' }), one('ditto', 'f')))).toBe('calm');
  });

  it('la Ball: siempre la normal, la de la madre o también la del padre', () => {
    const ball = (generation: number, slots: DaycareSlot[], r = 1) => inheritedBall(slots, CATALOG, roll(r), bred('ballInheritance', generation));
    const both = pair(one('zigzagoon', 'f', { caughtBall: 'net_ball' as never }), one('zigzagoon', 'm', { caughtBall: 'dive_ball' as never }));
    expect([ball(5, both), ball(6, both), ball(7, both)]).toEqual(['poke_ball', 'net_ball', 'dive_ball']);
    // En la 6.ª, un macho con Ditto no la pasa.
    const ditto = pair(one('zigzagoon', 'm', { caughtBall: 'net_ball' as never }), one('ditto', 'f'));
    expect([ball(6, ditto), ball(7, ditto)]).toEqual(['poke_ball', 'net_ball']);
  });

  it('la habilidad: desde la 5.ª, y en esa solo la de la madre con un macho', () => {
    const slot = (generation: number, slots: DaycareSlot[]) => inheritedAbilitySlot(slots, CATALOG, roll(0), bred('abilityInheritance', generation));
    const couple = pair(one('zigzagoon', 'f'), one('zigzagoon', 'm'));
    const ditto = pair(one('zigzagoon', 'f'), one('ditto', 'f'));
    expect(slot(4, couple)).toBeNull();
    expect(slot(5, ditto)).toBeNull();
    expect(slot(5, couple)).not.toBeNull();
    expect(slot(6, ditto)).not.toBeNull();
  });

  it('los movimientos: hasta la 5.ª, los de huevo del padre y los de sus máquinas; no los de la madre', () => {
    const species = SPECIES.get('zigzagoon')!;
    const [first, second] = species.eggMoves!.map(String);
    const machine = [...ITEMS.values()].flatMap((i) => (i.effect.kind === 'teach_move' ? [String(i.effect.moveId)] : [])).find((m) => species.teachableMoves?.includes(m as never) && !species.levelUpMoves.some((l) => l.moveId === m) && !species.eggMoves!.map(String).includes(m))!;
    const moves = (generation: number) => eggMoveset(species, one('zigzagoon', 'm', {}, [first!, machine]), one('zigzagoon', 'f', {}, [second!]), 1, CATALOG, bred('moveInheritance', generation)).map(String);
    expect(moves(5)).toEqual(expect.arrayContaining([first, machine]));
    expect(moves(5)).not.toContain(second);
    expect(moves(6)).toEqual(expect.arrayContaining([first, second]));
    expect(moves(6)).not.toContain(machine);
  });

  it('pasarse movimientos huevo: nunca, los de la misma especie o con la Hierba Copia', () => {
    const eggMove = String(SPECIES.get('zigzagoon')!.eggMoves![0]);
    const learnt = (generation: number, receiver: string, held?: string) =>
      depositInDaycare(depositInDaycare(EMPTY_DAYCARE, one(receiver, 'f', held ? { heldItemId: held as never } : {}), CATALOG, old('eggMoveTransfer', generation)), one('zigzagoon', 'm', {}, [eggMove]), CATALOG, old('eggMoveTransfer', generation))
        .slots[0]!.mon.moves.length;
    expect([learnt(7, 'zigzagoon'), learnt(8, 'zigzagoon'), learnt(8, 'poochyena'), learnt(9, 'zigzagoon'), learnt(9, 'zigzagoon', 'mirror_herb')]).toEqual([1, 2, 1, 1, 2]);
  });
});

describe('cómo es cada Pokémon', () => {
  const factory = new DefaultPokemonFactory();
  const ivsOf = (species: Species, ivs?: object) => Object.values(factory.create({ species, level: 5, moves: MOVES, originalTrainer: { name: 'A', id: 1 }, ...(ivs ? { template: { speciesId: species.id, level: 5, ivs } as never } : {}) } as never, roll(0)).toJSON().ivs);

  it('los legendarios tienen tres IV perfectos desde la 6.ª generación; los demás, ninguno', () => {
    const count = (ivs: number[]) => ivs.filter((v) => v === 31).length;
    const mewtwo = SPECIES.get('mewtwo')!;
    expect([count(ivsOf(mewtwo)), count(ivsOf(speciesWith(mewtwo, old('legendaryIvs', 5).features))), count(ivsOf(SPECIES.get('zigzagoon')!))]).toEqual([3, 0, 0]);
    // Los que se piden no se tocan.
    expect(ivsOf(mewtwo, { hp: 1, attack: 2, defense: 3, spAttack: 4, spDefense: 5, speed: 6 })).not.toContain(31);
  });

  it('evolucionar por amistad pide 160 o, antes de la 8.ª, 220; y Shedinja, una Ball desde la 4.ª', () => {
    const friendship = (generation: number) => speciesWith(SPECIES.get('golbat')!, old('friendshipEvolution', generation).features).evolutions[0]!.conditions!.find((c) => c.kind === 'min_friendship');
    expect([friendship(7), friendship(8)]).toMatchObject([{ value: 220 }, { value: 160 }]);
    const ball = (generation: number) => speciesWith(SPECIES.get('nincada')!, old('splitEvolutionBall', generation).features).evolutions.flatMap((e) => e.conditions ?? []).some((c) => c.kind === 'bag_item_count');
    expect([ball(3), ball(4)]).toEqual([false, true]);
  });

  it('a quien no le hace nada la Piedra Eterna, evoluciona igual', () => {
    const kadabra = one('kadabra', 'm', stone);
    const target = (ignores: boolean) => evolutionTarget(kadabra, SPECIES.get('kadabra')!, { kind: 'trade' } as never, { holdEffect: () => 'prevent_evolve', ...(ignores ? { ignoresEverstone: () => true } : {}) } as never);
    expect([target(false), target(true)]).toEqual([null, 'alakazam']);
  });

  it('caben 252 EV en cada característica o, hasta la 5.ª, 255', () => {
    const max = (generation: number) => addEffortValues({ hp: 250, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 }, { hp: 20, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 }, 510, evsPerStat(old('evCap', generation))).hp;
    expect([max(5), max(6)]).toEqual([255, 252]);
  });

  it('con P_BASE_HP_1_SHEDINJA_HANDLING, el que tiene 1 PS de base tiene siempre 1', () => {
    const base = { ...SPECIES.get('zigzagoon')!, baseStats: { ...SPECIES.get('zigzagoon')!.baseStats, hp: 1 } };
    expect([speciesWith(base, { 'pokemon.singleHp': true }).singleHp, speciesWith(base, {}).singleHp]).toEqual([true, undefined]);
  });
});

describe('el veneno al andar', () => {
  const party = [one('zigzagoon', 'f', { currentHp: 2, status: { kind: 'poison' } }), one('zigzagoon', 'f', { currentHp: 1, status: { kind: 'toxic', counter: 0 } }), one('zigzagoon', 'f', { currentHp: 5 }), one('zigzagoon', 'f', { currentHp: 5, isEgg: true, status: { kind: 'poison' } })];

  it('desde la 5.ª generación no hace nada', () => {
    expect([poisonHurtsWalking({}), poisonHurtsWalking(old('poisonDamage', 4))]).toEqual([false, true]);
  });

  it('en la 3.ª debilita; en la 4.ª se queda a 1 y se pasa', () => {
    const third = poisonParty(party, old('poisonDamage', 3));
    expect([third.party.map((m) => m.currentHp), third.hurt, third.done]).toEqual([[1, 0, 5, 5], 2, 1]);
    expect(third.party.map((m) => poisonedOut(m, old('poisonDamage', 3)))).toEqual([false, true, false, false]);
    const fourth = poisonParty(party, old('poisonDamage', 4));
    expect([fourth.party.map((m) => m.currentHp), fourth.done]).toEqual([[1, 1, 5, 5], 2]);
    expect(fourth.party.map((m) => poisonedOut(m, old('poisonDamage', 4)))).toEqual([true, true, false, false]);
  });
});

describe('la pesca y la Pokédex', () => {
  it('sin minijuego, una sola ronda y sin prisa', () => {
    const plan = planFishing('super', { biteOdds: { old: 100, good: 100, super: 100 }, stickyMode: 'none' } as never, roll(0), { hasMons: true, stickyLead: false, simple: true });
    expect([plan.simple, plan.bite, plan.dots.length, plan.reelFrames > 1e9]).toEqual([true, true, 1, true]);
  });

  it('los huecos sin ver: todos, uno por grupo, los de los lados o ninguno', () => {
    const tables = { numerical: [], alphabetical: [], heaviest: [], lightest: [], tallest: [], smallest: [] };
    const seen = ['bulbasaur', 'charmander', 'pidgey'];
    const numbers = (gaps: 'all' | 'one' | 'around' | 'none') => pokedexListing({ species: SPECIES.values(), seen: new Set(seen), caught: new Set(), mode: 'national', order: 'numerical', tables, gaps } as never).entries.map((e) => e.number).slice(0, 8);
    expect(numbers('all')).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(numbers('none')).toEqual([1, 4, 16]);
    expect(numbers('one').slice(0, 6)).toEqual([1, 2, 4, 5, 16, 17]);
    expect(numbers('around').slice(0, 7)).toEqual([1, 2, 3, 4, 5, 15, 16]);
  });
});
