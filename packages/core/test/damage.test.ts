import { describe, expect, it } from 'vitest';
import { NEUTRAL_STAGES, statBlock, type DamageContext, type Move, type PokemonData, type PokemonType } from '../src';
import { MidRandom, TYPE_CHART, makePokemon, move, newDamageCalculator } from './helpers';

const calc = newDamageCalculator();
const random = new MidRandom();

/** Pokémon sintético con stats exactos para comprobar la fórmula a mano. */
const withStats = (base: PokemonData, value: number, level = 50): PokemonData => ({
  ...base,
  level,
  stats: { ...statBlock(value), hp: 200 },
  currentHp: 200,
});

const ctx = (
  attacker: PokemonData,
  attackerTypes: readonly PokemonType[],
  defender: PokemonData,
  defenderTypes: readonly PokemonType[],
  m: Move,
  extra: Partial<DamageContext> = {},
): DamageContext => ({
  attacker: { pokemon: attacker, types: attackerTypes, stages: NEUTRAL_STAGES, abilityId: 'none' },
  defender: { pokemon: defender, types: defenderTypes, stages: NEUTRAL_STAGES, abilityId: 'none' },
  move: m,
  weather: 'none',
  typeChart: TYPE_CHART,
  isDoubleBattle: false,
  targetsCount: 1,
  screens: { reflect: false, lightScreen: false },
  forceCritical: false,
  ...extra,
});

describe('DamageCalculator', () => {
  const a = withStats(makePokemon('zigzagoon', 50), 100);
  const d = withStats(makePokemon('zigzagoon', 50), 100);
  const tackle = move('tackle'); // 40 de potencia, físico, normal

  it('fórmula base: ⌊⌊40·100·22/100⌋/50⌋+2 = 19 y STAB x1.5 -> 28 (tirada 100)', () => {
    const r = calc.calculate(ctx(a, ['normal'], d, ['normal'], tackle, { fixedRoll: 100 }), random);
    expect(r.damage).toBe(28);
    expect(r.stab).toBe(true);
    expect(r.critical).toBe(false);
  });

  it('tirada mínima (85): ⌊19·85/100⌋ = 16 -> STAB 24', () => {
    expect(calc.calculate(ctx(a, ['normal'], d, ['normal'], tackle, { fixedRoll: 85 }), random).damage).toBe(24);
  });

  it('sin STAB, el daño es la base con tirada', () => {
    expect(calc.calculate(ctx(a, ['water'], d, ['normal'], tackle, { fixedRoll: 100 }), random).damage).toBe(19);
  });

  it('crítico x1.5 antes de la tirada: ⌊19·1.5⌋ = 28 -> STAB 42', () => {
    expect(calc.calculate(ctx(a, ['normal'], d, ['normal'], tackle, { fixedRoll: 100, forceCritical: true }), random).damage).toBe(42);
  });

  it('efectividad de tipos y la inmunidad devuelven 0', () => {
    const ghost = calc.calculate(ctx(a, ['normal'], d, ['ghost'], tackle, { fixedRoll: 100 }), random);
    expect(ghost.immune).toBe(true);
    expect(ghost.damage).toBe(0);
    const rock = calc.calculate(ctx(a, ['normal'], d, ['rock'], tackle, { fixedRoll: 100 }), random);
    expect(rock.effectiveness).toBe(0.5);
    expect(rock.damage).toBe(14);
  });

  it('el clima potencia/debilita fuego y agua', () => {
    const ember = move('ember');
    const sunny = calc.calculate(ctx(a, ['fire'], d, ['normal'], ember, { fixedRoll: 100, weather: 'sun' }), random).damage;
    const rainy = calc.calculate(ctx(a, ['fire'], d, ['normal'], ember, { fixedRoll: 100, weather: 'rain' }), random).damage;
    const clear = calc.calculate(ctx(a, ['fire'], d, ['normal'], ember, { fixedRoll: 100 }), random).damage;
    expect(sunny).toBeGreaterThan(clear);
    expect(rainy).toBeLessThan(clear);
  });

  it('la quemadura reduce a la mitad el daño físico', () => {
    const burned = { ...a, status: { kind: 'burn' } as const };
    expect(calc.calculate(ctx(a, ['water'], d, ['normal'], tackle, { fixedRoll: 100 }), random).damage).toBe(19);
    expect(calc.calculate(ctx(burned, ['water'], d, ['normal'], tackle, { fixedRoll: 100 }), random).damage).toBe(9); // 9.5 -> 9
  });

  it('las etapas de stat modifican el daño y el crítico ignora las desfavorables', () => {
    const boosted = calc.calculate(
      { ...ctx(a, ['water'], d, ['normal'], tackle, { fixedRoll: 100 }), attacker: { pokemon: a, types: ['water'], stages: { ...NEUTRAL_STAGES, attack: 2 }, abilityId: 'none' } },
      random,
    );
    expect(boosted.damage).toBeGreaterThan(19);
    const lowered = { ...ctx(a, ['water'], d, ['normal'], tackle, { fixedRoll: 100, forceCritical: true }), attacker: { pokemon: a, types: ['water'] as const, stages: { ...NEUTRAL_STAGES, attack: -6 }, abilityId: 'none' } };
    expect(calc.calculate(lowered, random).damage).toBe(28); // como si no tuviera la bajada
  });

  it('probabilidad de crítico (7.ª gen): 1/24, 1/8, 1/2, 1/1', () => {
    expect(calc.criticalHitChance(0)).toBeCloseTo(1 / 24);
    expect(calc.criticalHitChance(1)).toBeCloseTo(1 / 8);
    expect(calc.criticalHitChance(2)).toBeCloseTo(1 / 2);
    expect(calc.criticalHitChance(3)).toBe(1);
  });

  it('los movimientos de estado no hacen daño', () => {
    expect(calc.calculate(ctx(a, ['normal'], d, ['normal'], move('growl')), random).damage).toBe(0);
  });
});
