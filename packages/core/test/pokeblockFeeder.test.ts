import { describe, expect, it } from 'vitest';
import { EMPTY_CONDITION, feedPokeblock, addPokeblock, feederAt, feederWithinRange, movePokeblock, placeOnFeeder, pokeblockFeel, pokeblockGain, pokeblockLevel, removePokeblock, safariFeederNature, safariPokeblockReaction, stepFeeders, type Pokeblock } from '../src';

// FASE 19, tanda 3: comederos de Pokécubos de la Zona Safari (safari_zone.c) y PokeblockGetGain (pokeblock.c).

const RED: Pokeblock = { color: 1, spicy: 20, dry: 0, sweet: 0, bitter: 0, sour: 0, feel: 10 };

describe('comederos de Pokécubos', () => {
  it('PokeblockGetGain: picante gusta a Firme (+Ataque) y no a Modesta (-Ataque)', () => {
    expect(pokeblockGain('adamant', RED)).toBe(20);
    expect(pokeblockGain('modest', RED)).toBe(-20);
    expect(pokeblockGain('hardy', RED)).toBe(0);
  });

  it('se pone delante, dura 100 pasos y como mucho hay 10', () => {
    let feeders = placeOnFeeder([], 'SafariZone_South', 5, 6, RED);
    expect(feederAt(feeders, 'SafariZone_South', 5, 6)).toBe(0);
    expect(feederAt(feeders, 'SafariZone_North', 5, 6)).toBe(-1);
    for (let i = 0; i < 99; i++) feeders = stepFeeders(feeders);
    expect(feeders).toHaveLength(1);
    expect(stepFeeders(feeders)).toHaveLength(0);
    let many = feeders;
    for (let i = 0; i < 12; i++) many = placeOnFeeder(many, 'm', i, 0, RED);
    expect(many).toHaveLength(10);
  });

  it('GetPokeblockFeederWithinRange: a 5 casillas o menos, con el fallo de restar de un comedero a otro', () => {
    const feeders = [...placeOnFeeder([], 'm', 20, 20, RED), ...placeOnFeeder([], 'm', 10, 10, RED)];
    expect(feederWithinRange(feeders, 'm', 22, 23)).toBe(0);
    expect(feederWithinRange(feeders, 'm', 40, 40)).toBe(-1);
    // El fallo también encuentra comederos lejanos: desde (30,30) queda (10,10) tras restar (20,20).
    expect(feederWithinRange(feeders, 'm', 30, 30)).toBe(1);
    // Sin el fallo, (12,12) está a 2 casillas del segundo (10,10); con él, tras restar el primero, a 16.
    expect(feederWithinRange([...placeOnFeeder([], 'm', 30, 30, RED), ...placeOnFeeder([], 'm', 10, 10, RED)], 'm', 12, 12)).toBe(-1);
    expect(feederWithinRange(placeOnFeeder([], 'm', 10, 10, RED), 'm', 12, 12)).toBe(0);
  });

  it('PickWildMonNature: el 80 % de las veces, una naturaleza a la que le gusta el Pokécubo', () => {
    const low = { nextInt: () => 0 };
    const nature = safariFeederNature(RED, low);
    expect(nature && pokeblockGain(nature, RED)).toBeGreaterThan(0);
    expect(safariFeederNature(RED, { nextInt: (n: number) => n - 1 })).toBeNull();
    expect(safariFeederNature(null, low)).toBeNull();
  });
});

describe('Estuche de Pokécubos (pokeblock.c)', () => {
  const block = (color: number, spicy: number, feel = 10): Pokeblock => ({ color, spicy, dry: 3, sweet: 0, bitter: 0, sour: 0, feel });
  it('el nivel es el sabor más fuerte y la suavidad no pasa de 99', () => {
    expect(pokeblockLevel(block(1, 20))).toBe(20);
    expect(pokeblockLevel(block(1, 1))).toBe(3);
    expect(pokeblockFeel(block(1, 1, 120))).toBe(99);
  });

  it('SELECT mueve un Pokécubo encima de la fila elegida', () => {
    const blocks = [1, 2, 3, 4].map((c) => block(c, c));
    expect(movePokeblock(blocks, 0, 3).map((b) => b.color)).toEqual([2, 3, 1, 4]);
    expect(movePokeblock(blocks, 3, 1).map((b) => b.color)).toEqual([1, 4, 2, 3]);
    expect(removePokeblock(blocks, 1).map((b) => b.color)).toEqual([1, 3, 4]);
    expect(addPokeblock(Array.from({ length: 40 }, () => RED), RED)).toBeNull();
  });

  it('en la Zona Safari: curioso si le da igual, encantado si le gusta y lo ignora si no', () => {
    expect(safariPokeblockReaction('hardy', RED)).toBe(0);
    expect(safariPokeblockReaction('adamant', RED)).toBe(1);
    expect(safariPokeblockReaction('modest', RED)).toBe(2);
  });
});

describe('dar un Pokécubo (use_pokeblock.c)', () => {
  const RED20: Pokeblock = { color: 1, spicy: 20, dry: 0, sweet: 0, bitter: 0, sour: 0, feel: 15 };
  it('sube la condición del sabor y el brillo con la suavidad', () => {
    const r = feedPokeblock(EMPTY_CONDITION, 'hardy', RED20);
    expect(r?.condition).toEqual({ ...EMPTY_CONDITION, cool: 20, sheen: 15 });
    expect(r?.enhancements.cool).toBe(20);
  });
  it('a la naturaleza que le gusta, un 10 % más; a la que no, un 10 % menos', () => {
    expect(feedPokeblock(EMPTY_CONDITION, 'adamant', RED20)?.condition.cool).toBe(22);
    expect(feedPokeblock(EMPTY_CONDITION, 'modest', RED20)?.condition.cool).toBe(18);
  });
  it('con el brillo al máximo no se lo come', () => {
    expect(feedPokeblock({ ...EMPTY_CONDITION, sheen: 255 }, 'hardy', RED20)).toBeNull();
  });
});
