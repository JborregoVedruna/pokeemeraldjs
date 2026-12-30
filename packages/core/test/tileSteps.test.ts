import { describe, expect, it } from 'vitest';
import { RouletteGame, type RandomSource, type RouletteRules } from '../src';
import { forcedMovementFor, isLedge, sideStairsLook, sideStairsStep } from '../src/domain/world/TileBehavior';

describe('casillas que empujan', () => {
  it.each([
    ['ice', 'moving', 8, true], ['trick_house_slippery', 'moving', 8, true],
    ['walk_south', 'down', 16, false], ['walk_north', 'up', 16, false], ['walk_west', 'left', 16, false], ['walk_east', 'right', 16, false],
    ['current_south', 'down', 6, false], ['current_north', 'up', 6, false], ['current_west', 'left', 6, false], ['current_east', 'right', 6, false],
    ['slide_south', 'down', 2, true], ['slide_north', 'up', 2, true], ['slide_west', 'left', 2, true], ['slide_east', 'right', 2, true],
  ] as const)('%s: hacia %s en %i fotogramas', (behavior, direction, frames, still) => {
    expect(forcedMovementFor(behavior)).toEqual({ direction, frames, still });
  });

  it('las flechas que hacen girar, girando; las demás casillas no empujan', () => {
    for (const [behavior, direction] of [['spin_down', 'down'], ['spin_up', 'up'], ['spin_left', 'left'], ['spin_right', 'right']] as const)
      expect(forcedMovementFor(behavior)).toEqual({ direction, frames: 8, still: false, spin: true });
    expect(forcedMovementFor('normal')).toBeNull();
    expect([isLedge('ledge_south'), isLedge('normal')]).toEqual([true, false]);
  });
});

describe('escaleras de lado', () => {
  it('sin escaleras de por medio no pintan nada', () => {
    expect(sideStairsStep('normal', 'normal', 'left', false)).toBeNull();
  });

  it('no se entra por arriba ni por abajo del revés', () => {
    const blocked = [
      ['normal', 'side_stairs_left_top', 'right'], ['normal', 'side_stairs_right_top', 'left'], ['normal', 'side_stairs_right_bottom', 'right'], ['normal', 'side_stairs_right_bottom', 'down'],
      ['normal', 'side_stairs_left_bottom', 'left'], ['normal', 'side_stairs_left_bottom', 'down'], ['side_stairs_left_top', 'normal', 'up'], ['normal', 'side_stairs_right_top', 'down'],
      ['normal', 'side_stairs_left_bottom', 'up'],
    ] as const;
    for (const [from, to, direction] of blocked) expect([from, to, direction, sideStairsStep(from, to, direction, false)]).toEqual([from, to, direction, 'blocked']);
    // Hacia arriba o hacia abajo contra algo que no deja pasar, tampoco.
    expect(sideStairsStep('side_stairs_left', 'normal', 'down', true)).toBe('blocked');
  });

  it('la de la izquierda sube yendo a la derecha y baja yendo a la izquierda; la otra, al revés', () => {
    const steps = [
      ['normal', 'side_stairs_left', 'right', -1], ['side_stairs_left', 'side_stairs_left', 'left', 1], ['side_stairs_left', 'normal', 'left', 1],
      ['normal', 'side_stairs_right', 'left', -1], ['side_stairs_right', 'side_stairs_right', 'right', 1], ['side_stairs_right', 'normal', 'right', 1],
      // De arriba abajo por ella, recto.
      ['side_stairs_left', 'side_stairs_left', 'down', 0], ['side_stairs_right', 'side_stairs_right', 'up', 0],
    ] as const;
    for (const [from, to, direction, dy] of steps) expect([from, to, direction, sideStairsStep(from, to, direction, false)]).toEqual([from, to, direction, { dy }]);
  });

  it('por el lado que no tiene cuesta se anda recto, o no se pasa si hay algo', () => {
    for (const [from, to, direction] of [['normal', 'side_stairs_left', 'left'], ['normal', 'side_stairs_right', 'right'], ['side_stairs_left', 'normal', 'right'], ['side_stairs_right', 'normal', 'left'], ['normal', 'side_stairs_left_top', 'left']] as const) {
      expect(sideStairsStep(from, to, direction, false)).toBeNull();
      expect(sideStairsStep(from, to, direction, true)).toBe('blocked');
    }
  });

  it('se habla con quien está una fila más arriba o más abajo', () => {
    expect([sideStairsLook('normal', 'side_stairs_left', 'right'), sideStairsLook('side_stairs_right', 'normal', 'right'), sideStairsLook('normal', 'normal', 'right')]).toEqual([-1, 1, 0]);
    expect([sideStairsLook('normal', 'side_stairs_right', 'left'), sideStairsLook('side_stairs_left', 'normal', 'left'), sideStairsLook('normal', 'normal', 'left')]).toEqual([-1, 1, 0]);
    expect(sideStairsLook('side_stairs_left', 'side_stairs_left', 'up')).toBe(0);
  });
});

const RULES: RouletteRules = {
  colors: ['red', 'blue', 'green'],
  pokes: ['A', 'B', 'C', 'D'].map((name) => ({ name, species: `SPECIES_${name}` })),
  wheel: Array.from({ length: 12 }, (_, i) => ({ color: i % 3, poke: i % 4 })),
  multipliers: [0, 3, 4, 6, 12], ballsPerRound: 6,
  tables: [{ minBet: 1, specialMinBet: 1, randDistanceHigh: 60, randDistanceLow: 30, baseTravel: 360, ballSpeed: 10, wheelSpeed: 1 }],
  helpers: ['SPECIES_X', 'SPECIES_Y'],
  texts: { minimumWager: '', notEnoughCoins: '', specialRate: '', controls: '', hit: '', jackpot: '', miss: '', won: '', noCoinsLeft: '', keepPlaying: '', boardCleared: '', coinCaseFull: '' },
};
/** Azar que da estos números, por orden, y luego ceros. */
const queue = (...values: number[]): RandomSource => {
  const left = [...values];
  return { nextInt: (max) => Math.min(max - 1, left.shift() ?? 0), range: (min) => min, chance: () => false, nextUint32: () => 0 };
};
/** Una mesa con esas casillas ya ocupadas. */
const table = (helpers: number, taken: readonly number[], random: RandomSource): RouletteGame => {
  const game = new RouletteGame(RULES, 0, false, 50, 9999, helpers, random);
  taken.forEach((s) => game.hitSlots.add(s));
  return game;
};

describe('la bola de la ruleta', () => {
  it('cuánto varía el recorrido, según la hora, las bolas y quién ayuda', () => {
    /** `mod` con esa tirada: el recorrido es 360 + (tirada % mod) − mod/2. */
    const travel = (helpers: number, hour: number, balls: number, rand: number): number => {
      const game = table(helpers, [], queue(rand));
      game.totalBalls = balls;
      return game.throwBall({ kind: 'color', color: 0 }, 0, hour).travel;
    };
    const by = (mod: number, rand: number): number => 360 + (rand % mod) - Math.floor(mod / 2);
    // Sin ayuda: por la mañana, casi clavada una de cada cuatro.
    expect([travel(0, 5, 0, 4), travel(0, 5, 0, 7)]).toEqual([by(1, 4), by(15, 7)]);
    expect([travel(0, 15, 0, 4), travel(0, 15, 20, 4)]).toEqual([by(30, 4), by(15, 4)]);
    expect([travel(0, 15, 0, 0x8001), travel(0, 15, 20, 0x8001), travel(0, 15, 0, 0x4d)]).toEqual([by(60, 0x8001), by(30, 0x8001), by(120, 0x4d)]);
    // Con uno.
    expect([travel(1, 5, 0, 6), travel(2, 5, 20, 7), travel(1, 5, 20, 6)]).toEqual([by(15, 6), by(15, 7), by(1, 6)]);
    expect([travel(2, 15, 0, 4), travel(2, 15, 0, 7)]).toEqual([by(15, 4), by(30, 7)]);
    // Con los dos.
    expect([travel(3, 10, 0, 6), travel(3, 10, 20, 6), travel(3, 15, 20, 7), travel(3, 15, 0, 7)]).toEqual([by(15, 6), by(1, 6), by(7.5 | 0, 7), by(15, 7)]);
  });

  it('en una casilla ocupada cae a la de al lado, a un lado o al otro', () => {
    const first = table(0, [], queue(7)).throwBall({ kind: 'color', color: 0 }, 0, 12).firstSlot;
    const beside = (right: 0 | 1) => table(0, [first], queue(7, right)).throwBall({ kind: 'color', color: 0 }, 0, 12);
    expect([beside(1).landing, beside(1).slot, beside(0).slot]).toEqual(['adjacent', (first + 1) % 12, (first + 11) % 12]);
  });

  it('atascada, la saca un Pokémon: a lo apostado si lo lleva el jugador, y si no a una libre cualquiera', () => {
    const landed = (helpers: number): number => table(helpers, [], queue(7)).throwBall({ kind: 'color', color: 0 }, 0, 12).firstSlot;
    const [first, plain] = [landed(3), landed(0)];
    const taken = [first, (first + 1) % 12];
    // Atascada a la derecha: prueba de dos en adelante desde ahí; se apuesta a la cuarta.
    const target = (first + 1 + 4) % 12;
    const bet = { kind: 'square', color: target % 3, poke: target % 4 } as const;
    const helped = table(3, taken, queue(7, 1, 0)).throwBall(bet, 0, 12);
    expect([helped.landing, helped.slot, helped.won]).toEqual(['helper', target, true]);
    expect([0, 1]).toContain(helped.helper);
    // Sin ayuda, la primera libre.
    const alone = table(0, [plain, (plain + 1) % 12], queue(7, 1, 0)).throwBall({ kind: 'square', color: (plain + 5) % 3, poke: (plain + 5) % 4 }, 0, 12);
    expect([alone.slot, alone.won]).toEqual([(plain + 1 + 2) % 12, false]);
    // Si no queda libre ninguna de las que alcanza, va a la primera que haya.
    const far = (first + 10) % 12;
    const full = Array.from({ length: 12 }, (_, i) => i).filter((i) => i !== far);
    expect(table(3, full, queue(7, 1)).throwBall({ kind: 'color', color: far % 3 }, 0, 12).slot).toBe(far);
  });
});
