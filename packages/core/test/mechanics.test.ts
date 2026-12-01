import { describe, expect, it } from 'vitest';
import {
  addEffortValues,
  applyAccuracyStage,
  applyModifier,
  applyStatStage,
  attemptCapture,
  calculateStats,
  captureOdds,
  experienceGain,
  expForLevel,
  levelForExp,
  natureEffect,
  SeededRandom,
  statBlock,
  tryEscape,
  uq,
} from '../src';

describe('Punto fijo 4.12', () => {
  it('redondea medio hacia abajo como pokeemerald', () => {
    expect(uq(1.5)).toBe(6144);
    expect(applyModifier(uq(1.5), 19)).toBe(28); // 28.5 -> 28
    expect(applyModifier(uq(1.5), 16)).toBe(24);
    expect(applyModifier(uq(0.5), 7)).toBe(3); // 3.5 -> 3
    expect(applyModifier(uq(2), 21)).toBe(42);
  });
});

describe('Cálculo de stats', () => {
  it('coincide con valores de referencia (Garchomp Nv.100 Firme, 252 EV Atq)', () => {
    const stats = calculateStats(
      { hp: 108, attack: 130, defense: 95, speed: 102, spAttack: 80, spDefense: 85 },
      statBlock(31),
      { ...statBlock(0), attack: 252 },
      100,
      'adamant',
    );
    expect(stats.hp).toBe(357);
    expect(stats.attack).toBe(394);
    expect(stats.spAttack).toBe(176); // (160+31+5)*0.9 = 176.4
    expect(stats.defense).toBe(226);
  });

  it('respeta las naturalezas neutras y la matriz 5x5', () => {
    expect(natureEffect('hardy')).toEqual({ increased: null, decreased: null });
    expect(natureEffect('adamant')).toEqual({ increased: 'attack', decreased: 'spAttack' });
    expect(natureEffect('timid')).toEqual({ increased: 'speed', decreased: 'attack' });
  });
});

describe('Experiencia', () => {
  it('reproduce las tablas de crecimiento', () => {
    expect(expForLevel('medium_fast', 100)).toBe(1_000_000);
    expect(expForLevel('medium_slow', 5)).toBe(135);
    expect(expForLevel('medium_slow', 100)).toBe(1_059_860);
    expect(expForLevel('fast', 100)).toBe(800_000);
    expect(expForLevel('slow', 100)).toBe(1_250_000);
    expect(expForLevel('erratic', 100)).toBe(600_000);
    expect(expForLevel('fluctuating', 100)).toBe(1_640_000);
    expect(expForLevel('medium_fast', 1)).toBe(0);
  });

  it('calcula el nivel a partir de la experiencia', () => {
    expect(levelForExp('medium_fast', 999)).toBe(9);
    expect(levelForExp('medium_fast', 1000)).toBe(10);
    expect(levelForExp('medium_slow', 135)).toBe(5);
  });

  it('escala la experiencia según la diferencia de nivel', () => {
    const equal = experienceGain({ baseExpYield: 56, defeatedLevel: 10, receiverLevel: 10 });
    const higher = experienceGain({ baseExpYield: 56, defeatedLevel: 10, receiverLevel: 30 });
    const lower = experienceGain({ baseExpYield: 56, defeatedLevel: 10, receiverLevel: 3 });
    expect(equal).toBe(Math.floor(Math.floor((56 * 10) / 5) * (30 / 30) ** 2.5) + 1);
    expect(higher).toBeLessThan(equal);
    expect(lower).toBeGreaterThan(equal);
  });

  it('limita los EV a 252 por stat y 510 en total (se reparten en orden PS, Atq, Def…)', () => {
    const evs = addEffortValues({ ...statBlock(0), attack: 251, speed: 250 }, { ...statBlock(0), attack: 3, speed: 10 });
    expect(evs.attack).toBe(252);
    expect(evs.speed).toBe(252);
    const capped = addEffortValues(evs, { ...statBlock(0), hp: 100, defense: 100 });
    expect(capped.hp).toBe(6); // 510 - 504
    expect(capped.defense).toBe(0);
  });
});

describe('Etapas de stats', () => {
  it('aplica las fracciones del original', () => {
    expect(applyStatStage(100, 1)).toBe(150);
    expect(applyStatStage(100, -1)).toBe(66);
    expect(applyStatStage(100, 6)).toBe(400);
    expect(applyStatStage(100, -6)).toBe(25);
    expect(applyAccuracyStage(100, 0, 1)).toBe(75);
    expect(applyAccuracyStage(90, 1, 0)).toBe(119);
  });
});

describe('Captura', () => {
  it('un Pokémon de nivel bajo con ratio 255 se captura siempre', () => {
    const input = { maxHp: 15, currentHp: 15, level: 2, catchRate: 255, status: { kind: 'none' } as const, ballMultiplier: 1 };
    expect(captureOdds(input)).toBeGreaterThan(254);
    expect(attemptCapture(input, new SeededRandom(1)).success).toBe(true);
  });

  it('ratio 45 a PS completos ronda el 6 % por intento', () => {
    const input = { maxHp: 150, currentHp: 150, level: 50, catchRate: 45, status: { kind: 'none' } as const, ballMultiplier: 1 };
    expect(captureOdds(input)).toBe(15);
    const random = new SeededRandom(2024);
    let caught = 0;
    for (let i = 0; i < 2000; i++) if (attemptCapture(input, random).success) caught++;
    expect(caught / 2000).toBeGreaterThan(0.03);
    expect(caught / 2000).toBeLessThan(0.1);
  });

  it('dormido multiplica por 2.5 y paralizado por 1.5', () => {
    const base = { maxHp: 150, currentHp: 150, level: 50, catchRate: 45, ballMultiplier: 1 };
    expect(captureOdds({ ...base, status: { kind: 'sleep', turnsLeft: 2 } })).toBe(37);
    expect(captureOdds({ ...base, status: { kind: 'paralysis' } })).toBe(22);
  });
});

describe('Huida', () => {
  it('siempre se huye si eres más rápido', () => {
    expect(tryEscape(100, 50, 0, new SeededRandom(3))).toBe(true);
  });
  it('la probabilidad aumenta con los intentos', () => {
    const random = new SeededRandom(9);
    let first = 0;
    let fourth = 0;
    for (let i = 0; i < 1000; i++) {
      if (tryEscape(20, 100, 0, random)) first++;
      if (tryEscape(20, 100, 3, random)) fourth++;
    }
    expect(fourth).toBeGreaterThan(first);
  });
});
