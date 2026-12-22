import { describe, expect, it } from 'vitest';
import {
  initialTrainerHillState, trainerHillPrize, trainerHillSpeech, trainerHillTimeParts, trainerHillTimer, type TrainerHillData,
} from '../src';

const floor = (a: number, b: number) => ({ trainerNum1: a, trainerNum2: b, trainers: [] });
const lists = (grand: string) => Array.from({ length: 10 }, (_, i) => [i === 0 ? grand : `g${i}`, 'ether', 'max_potion', 'revive', 'fluffy_tail', 'great_ball']);

const data: TrainerHillData = {
  // Normal: 17..24 (suma 164 → juego 0; XOR 8 → lista 8). Experto: 57..64 (suma 484 → juego 1; XOR 24 → lista 4 + 1).
  modes: [
    { mode: 'NORMAL', numTrainers: 8, numFloors: 4, floors: [floor(17, 18), floor(19, 20), floor(21, 22), floor(23, 24)] },
    { mode: 'EXPERT', numTrainers: 8, numFloors: 4, floors: [floor(57, 58), floor(59, 60), floor(61, 62), floor(63, 64)] },
  ],
  prizeListSets: [lists('set0'), lists('set1')],
  maxTime: 215_999,
};

describe('Colina Entrenador', () => {
  it('el reloj corre con el tiempo de juego y no pasa del máximo', () => {
    const state = { ...initialTrainerHillState(data.maxTime, 2), timer: 60, runningSince: 1000 };
    expect(trainerHillTimer(state, 3000, data.maxTime)).toBe(60 + 120);
    expect(trainerHillTimer(state, 1000 + 10_000_000, data.maxTime)).toBe(data.maxTime);
    expect(trainerHillTimer({ ...state, runningSince: null }, 99_999, data.maxTime)).toBe(60);
  });

  it('el tiempo en minutos, segundos y centésimas (× 168 / 100)', () => {
    expect(trainerHillTimeParts(12 * 3600 + 34 * 60 + 30, data.maxTime)).toEqual({ minutes: 12, seconds: 34, fraction: 50 });
  });

  it('el premio sale de los números de entrenador, el modo y el tiempo', () => {
    // Normal, menos de 12 minutos: juego 0, lista 8 → su gran premio.
    expect(trainerHillPrize(data, 0, 11 * 3600, true, 1)).toBe('g8');
    // Más de 18 minutos: siempre la Super Ball.
    expect(trainerHillPrize(data, 0, 20 * 3600, true, 1)).toBe('great_ball');
    // Experto: juego 1, XOR 24 → lista 4, y una más allá (sPrizeListSets[1][5]).
    expect(trainerHillPrize(data, 1, 0, true, 1)).toBe('g5');
    // 13 minutos: la Max Poción.
    expect(trainerHillPrize(data, 0, 13 * 3600, true, 1)).toBe('max_potion');
  });

  it('las frases en dos líneas de tres palabras, o en tres de dos si no caben', () => {
    const words = ['I', 'WILL', 'DISAPPEAR', 'IN', 'THE', 'DARK'];
    expect(trainerHillSpeech(words, () => true)).toEqual(['I WILL DISAPPEAR', 'IN THE DARK']);
    expect(trainerHillSpeech(words, (l) => l.length < 10)).toEqual(['I WILL', 'DISAPPEAR IN', 'THE DARK']);
    expect(trainerHillSpeech(['A', '', '', 'B', '', ''], () => true)).toEqual(['A', 'B']);
  });
});
