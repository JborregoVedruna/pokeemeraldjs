import { describe, expect, it } from 'vitest';
import { BerryBlenderGame, MIN_ARROW_SPEED, arrowSpeedToRpm, blenderRanking, calculatePokeblock, opponentBerryIds, type BlenderBerry } from '../src';

// FASE 20, tanda 2: la licuadora de bayas (berry_blender.c).

const berry = (item: string, id: number, flavors: [number, number, number, number, number, number]): BlenderBerry => ({ item, name: item, id, flavors });
const CHERI = berry('cheri_berry', 1, [10, 0, 0, 0, 0, 25]);
const CHESTO = berry('chesto_berry', 2, [0, 10, 0, 0, 0, 25]);
const PECHA = berry('pecha_berry', 3, [0, 0, 10, 0, 0, 25]);
const fixed = (value: number) => ({ nextInt: (n: number) => Math.min(n - 1, value) });

describe('licuadora de bayas', () => {
  it('SetOpponentsBerryData: las bayas de los rivales y las del Maestro', () => {
    expect(opponentBerryIds(1, 4, false)).toEqual([5, 4, 3]);
    expect(opponentBerryIds(7, 3, false)).toEqual([2, 4]);
    expect(opponentBerryIds(1, 2, true)).toEqual([31]);
    // Con una baya del Maestro, el Maestro usa la de 5 números antes.
    expect(opponentBerryIds(32, 2, true)).toEqual([27]);
  });

  it('CalculatePokeblock: un sabor da su color; la velocidad sube el nivel; la suavidad se reparte', () => {
    const block = calculatePokeblock([CHERI, CHESTO], 0, fixed(0));
    // Picante 10 - seco 10 = 0, seco 10 - 0 = 10, ácido 0 - 10 < 0: un negativo que resta 1 al resto.
    expect(block).toEqual({ color: 2, spicy: 0, dry: 9, sweet: 0, bitter: 0, sour: 0, feel: 23 });
    expect(calculatePokeblock([CHERI, CHESTO], 10000, fixed(0)).dry).toBe(12);
  });

  it('dos bayas iguales dan un Pokécubo negro con tres sabores a 2', () => {
    const block = calculatePokeblock([CHERI, CHERI], 0, fixed(0));
    expect(block.color).toBe(12);
    expect([block.spicy, block.dry, block.sweet, block.bitter, block.sour].filter((v) => v === 2)).toHaveLength(3);
  });

  it('tres sabores dan un Pokécubo gris', () => {
    expect(calculatePokeblock([CHERI, CHESTO, PECHA], 0, fixed(0)).color).not.toBe(12);
  });

  it('la flecha gira con la velocidad, frena sola y A en la zona central es MUY BIEN', () => {
    const game = new BerryBlenderGame(2, false, fixed(65535));
    expect(game.speed).toBe(MIN_ARROW_SPEED);
    expect(arrowSpeedToRpm(MIN_ARROW_SPEED)).toBe(703);
    // El jugador es la flecha 0 en 2 jugadores (arriba a la derecha): zona de 224 a 272, centro 244–251.
    game.arrowPos = ((244 - 24) * 256 - game.speed) & 0xffff;
    const events = game.step(true);
    expect(events).toEqual([{ player: 0, arrow: 1, score: 'best' }]);
    expect(game.scores[0]).toEqual([1, 0, 0]);
    expect(game.speed).toBeGreaterThan(MIN_ARROW_SPEED);
  });

  it('la clasificación: más MUY BIEN, luego BIEN, luego menos fallos', () => {
    expect(blenderRanking([[1, 5, 0], [2, 0, 9], [1, 5, 3]], 3)).toEqual([1, 0, 2]);
  });
});
