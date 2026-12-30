import { describe, expect, it } from 'vitest';
import {
  addAthletePoints, addFruit, addStats, addTallies, ageBlender, ATHLETIC_COUNTERS, awardPoints, beatsScore, chooseAwards, courseTrophy, dayStats, dayStep, EMPTY_ATHLETICS, EMPTY_BLENDER, EVENT_GOALS, EVENT_TROPHIES,
  eventPoints, eventRanks, eventTrophies, finalOrder, juiceEffect, juicePrice, juiceTotal, mainFlavor, medalistTrophies, medalists, mixFruit, mixLevel, NO_JUICE, openRooms, pickRivals, rankFlavors, recordCourse, SeededRandom,
  stepBlender, useServing, type AthleticTally, type CourseOutcome, type JuiceBlender, type JuiceFruit, type RandomSource,
} from '../src/index';

/** Una suerte que ya se sabe. */
const fixed = (...numbers: number[]): RandomSource => ({ nextInt: (max: number) => (numbers.shift() ?? 0) % max }) as unknown as RandomSource;

/** Los frutos: el rojo, el amarillo, el blanco (quita de todo sin que nada se derrame) y el negro. */
const FRUITS: readonly JuiceFruit[] = [
  { item: 'red', flavors: [4, -2, 0, 0, 0], spill: 'others' }, { item: 'yellow', flavors: [0, 4, -2, 0, 0], spill: 'others' }, { item: 'blue', flavors: [0, 0, 4, -2, 0], spill: 'others' },
  { item: 'white', flavors: [-2, -2, -2, -2, -2], spill: 'none' }, { item: 'black', flavors: [2, 2, 2, 2, 2], spill: 'any' },
];

describe('El zumo', () => {
  it('ordena los sabores y dice cuál manda', () => {
    expect(rankFlavors([3, 9, 0, 9, 1])).toEqual([1, 3, 0, 4, 2]);
    expect(mainFlavor(NO_JUICE)).toBe(0);
    expect(mainFlavor({ flavors: [0, 0, 5, 0, 0], mildness: 0 })).toBe(3);
    expect(juiceTotal({ flavors: [63, 63, 0, 0, 0], mildness: 0 })).toBe(100);
  });

  it('cada fruto sube un sabor y baja otro, sin bajar de cero ni pasar del tope', () => {
    const red = mixFruit(NO_JUICE, FRUITS[0] as JuiceFruit);
    expect(red.flavors).toEqual([4, 0, 0, 0, 0]);
    expect(mixFruit({ flavors: [62, 5, 0, 0, 0], mildness: 0 }, FRUITS[0] as JuiceFruit).flavors).toEqual([63, 3, 0, 0, 0]);
  });

  it('si se mete un tercer sabor por medio, pierde suavidad', () => {
    const two = { flavors: [20, 10, 0, 0, 0], mildness: 50 };
    expect(mixFruit(two, FRUITS[2] as JuiceFruit).mildness).toBe(40);
    expect(mixFruit(two, FRUITS[0] as JuiceFruit).mildness).toBe(50);
    expect(mixFruit({ ...two, mildness: 4 }, FRUITS[2] as JuiceFruit).mildness).toBe(0);
  });

  it('lo que pasa de cien se lo quita al más fuerte de los que pueden perder', () => {
    // El rojo no pierde lo que acaba de ganar: lo pierde el segundo.
    expect(mixFruit({ flavors: [50, 48, 0, 0, 2], mildness: 0 }, FRUITS[0] as JuiceFruit).flavors).toEqual([54, 46, 0, 0, 2].map((n, i) => (i === 1 ? 44 : n)));
    // El negro, de cualquiera; el blanco, de ninguno.
    expect(mixFruit({ flavors: [50, 40, 5, 0, 0], mildness: 0 }, FRUITS[4] as JuiceFruit).flavors).toEqual([47, 42, 7, 2, 2]);
    expect(mixFruit({ flavors: [60, 60, 0, 0, 0], mildness: 0 }, FRUITS[3] as JuiceFruit).flavors).toEqual([58, 58, 0, 0, 0]);
  });

  it('se mezcla andando cien pasos y salen tres raciones', () => {
    let blender = addFruit(addFruit(EMPTY_BLENDER, 0) as JuiceBlender, 1) as JuiceBlender;
    expect(mixLevel(EMPTY_BLENDER)).toBe(0);
    expect(mixLevel(blender)).toBe(1);
    for (let i = 0; i < 60; i++) blender = stepBlender(blender, FRUITS);
    expect(mixLevel(blender)).toBe(2);
    for (let i = 0; i < 30; i++) blender = stepBlender(blender, FRUITS);
    expect(mixLevel(blender)).toBe(3);
    for (let i = 0; i < 10; i++) blender = stepBlender(blender, FRUITS);
    // De paso, el cien también sube la suavidad.
    expect(blender).toEqual({ queue: [], juice: { flavors: [4, 4, 0, 0, 0], mildness: 1 }, servings: 3, mixSteps: 0, ageSteps: 0 });
    // Hecho, sigue madurando con los pasos y con los días.
    for (let i = 0; i < 100; i++) blender = stepBlender(blender, FRUITS);
    expect(blender.juice?.mildness).toBe(2);
    expect(ageBlender(blender, 3).juice?.mildness).toBe(32);
    expect(ageBlender(blender, 99).juice?.mildness).toBe(255);
    expect(ageBlender(EMPTY_BLENDER, 3)).toBe(EMPTY_BLENDER);
  });

  it('no caben más de cinco, un fruto que no existe no hace nada y vacía no madura', () => {
    let blender = EMPTY_BLENDER;
    for (let i = 0; i < 5; i++) blender = addFruit(blender, 99) as JuiceBlender;
    expect(addFruit(blender, 0)).toBeNull();
    for (let i = 0; i < 100; i++) blender = stepBlender(blender, FRUITS);
    expect(blender.juice?.flavors).toEqual([0, 0, 0, 0, 0]);
    expect(stepBlender(EMPTY_BLENDER, FRUITS)).toBe(EMPTY_BLENDER);
  });

  it('con zumo hecho se puede echar más, y al gastar la última ración se vacía', () => {
    const done: JuiceBlender = { queue: [], juice: { flavors: [9, 0, 0, 0, 0], mildness: 7 }, servings: 2, mixSteps: 0, ageSteps: 40 };
    expect(addFruit(done, 2)).toMatchObject({ queue: [2], ageSteps: 40 });
    expect(useServing(done)).toEqual({ ...done, servings: 1 });
    expect(useServing({ ...done, servings: 1, queue: [1] })).toEqual({ ...EMPTY_BLENDER, queue: [1] });
  });

  it('sube los dos sabores que mandan y baja el más flojo, menos cuanto más suave', () => {
    const flavors = [22, 10, 0, 0, 0];
    expect(juiceEffect({ flavors, mildness: 0 })).toEqual([43, 15, 0, 0, -32]);
    expect(juiceEffect({ flavors, mildness: 116 })).toEqual([43, 15, 0, 0, -19]);
    expect(juiceEffect({ flavors, mildness: 200 })).toEqual([43, 15, 0, 0, -6]);
    expect(juiceEffect({ flavors, mildness: 255 })).toEqual([43, 15, 0, 0, -3]);
    expect(juiceEffect(NO_JUICE)).toEqual([0, 0, 0, 0, 0]);
  });

  it('cuesta más cuanto más sabor tiene y más conocido es quien lo hizo', () => {
    expect(juicePrice(NO_JUICE, 0)).toBe(100);
    expect(juicePrice({ flavors: [40, 20, 0, 0, 0], mildness: 0 }, 540)).toBe(174);
    expect(juicePrice(NO_JUICE, 999999)).toBe(5000);
  });
});

describe('El rendimiento del día', () => {
  it('los puntos suben o bajan de escalón', () => {
    expect([-130, -120, -80, -40, -15, -14, 14, 15, 39, 40, 79, 80, 119, 120].map(dayStep)).toEqual([-4, -4, -3, -2, -1, 0, 0, 1, 1, 2, 2, 3, 3, 4]);
  });

  it('cambia con la naturaleza, el día y el zumo, dentro de lo que puede su especie', () => {
    const species = { base: [2, 2, 2, 2, 2], least: [1, 1, 1, 1, 1], most: [3, 3, 3, 3, 4], size: 0, large: false };
    // Audaz (lonely) sube la primera de las suyas y baja la segunda: fuerza y aguante.
    const natures = [[0, 0, 0, 0, 0], [35, -35, 0, 0, 0]];
    expect(dayStats(species, { personality: 0, nature: 'hardy' }, 1, natures)).toEqual([2, 2, 2, 2, 2]);
    expect(dayStats(species, { personality: 0, nature: 'lonely' }, 1, natures)).toEqual([3, 2, 2, 1, 2]);
    // El zumo va en su orden: fuerza, aguante, destreza, salto y velocidad.
    expect(dayStats(species, { personality: 0, nature: 'hardy', drink: [0, 0, 120, 0, -120] }, 1, natures)).toEqual([2, 1, 2, 2, 4]);
    // Una naturaleza sin tabla no cambia nada.
    expect(dayStats(species, { personality: 987654321, nature: 'quirky' }, 13, natures)).toHaveLength(5);
  });
});

describe('Los puntos de una prueba', () => {
  it('cada una tiene su cuenta, sin pasar de doscientos', () => {
    expect(eventPoints(0, [3000, 1200, 0, 6000])).toEqual([115, 200, 200, 57]);
    expect([1, 2, 8].map((event) => eventPoints(event, [35, 90])[0])).toEqual([105, 105, 105]);
    expect(eventPoints(3, [80, 300])).toEqual([80, 200]);
    expect(eventPoints(4, [0, 40])).toEqual([30, 121]);
    expect(eventPoints(5, [350, 0])).toEqual([100, 0]);
    expect(eventPoints(6, [12288, 0])).toEqual([120, 0]);
    expect(eventPoints(7, [70, 5])).toEqual([105, 7]);
  });

  it('la última reparte por puestos, y los empatados cobran lo del peor', () => {
    expect(eventPoints(9, [4, 2, 1, 0])).toEqual([120, 90, 75, 60]);
    expect(eventPoints(9, [2, 2, 1, 1])).toEqual([90, 90, 65, 65]);
    expect(eventPoints(9, [30, 0, 0, 0])[0]).toBe(200);
  });

  it('en la carrera gana el que menos tarda', () => {
    expect(beatsScore(0, 100, 200)).toBe(true);
    expect(beatsScore(1, 100, 200)).toBe(false);
    expect(eventRanks(0, [300, 100, 200, 100])).toEqual([3, 0, 2, 0]);
  });
});

/** Unos contadores a cero, con lo que se diga. */
const tally = (more: Partial<AthleticTally> = {}): AthleticTally => ({ ...(Object.fromEntries(ATHLETIC_COUNTERS.map((name) => [name, 0])) as unknown as AthleticTally), ...more });

describe('Los premios del final', () => {
  const plain = Array.from({ length: 4 }, () => [0, 1, 2].map(() => [2, 2, 2, 2, 2]));

  it('sin fallos, el que más puntos hace y el que más se esfuerza', () => {
    const tallies = plain.map((team) => team.map(() => tally({ failures: 1 })));
    tallies[0] = [tally({ points: 9, dashes: 4 }), tally({ falls: 1, dashes: 7 }), tally({ selfHits: 1 })];
    tallies[2] = [tally({ points: 9, failures: 2, dashes: 7 }), tally({ failures: 1 }), tally({ failures: 1 })];
    // La suerte empieza por las carreras.
    const awards = chooseAwards(tallies, plain, fixed(3));
    expect(awards).toEqual({ challenge: [30, 30, 30, 30], noMiss: [[0, 0]], leaders: [[0, 0], [2, 0]], effort: { kind: 'dashes', most: 7, winners: [[0, 1], [2, 0]] } });
    expect(awardPoints(awards, 0)).toBe(30 + 10 + 20 + 10);
    expect(awardPoints(awards, 1)).toBe(30);
    // Por los saltos no hay nadie: pasa a lo siguiente que haya.
    expect(chooseAwards(tallies, plain, fixed(0)).effort.kind).toBe('failures');
  });

  it('si nadie ha hecho nada, no hay premio al esfuerzo', () => {
    const awards = chooseAwards(plain.map((team) => team.map(() => tally())), plain, new SeededRandom(1));
    expect(awards.effort).toEqual({ kind: null, most: 0, winners: [] });
    expect(awards.noMiss).toHaveLength(12);
  });

  it('gana quien más suma, y los empates se sortean', () => {
    expect(finalOrder([10, 40, 30, 20], fixed(0))).toEqual({ order: [1, 2, 3, 0], tied: false });
    expect(finalOrder([40, 40, 30, 20], fixed(0))).toEqual({ order: [0, 1, 2, 3], tied: true });
    expect(finalOrder([40, 40, 30, 20], fixed(3)).order).toEqual([1, 0, 2, 3]);
  });

  it('suma lo de dos pruebas', () => {
    expect(addTallies(tally({ jumps: 2 }), tally({ jumps: 3, falls: 1 }))).toEqual(tally({ jumps: 5, falls: 1 }));
  });
});

/** Una copa de velocidad ganada. */
const won: CourseOutcome = {
  course: 0, team: ['pikachu', 'eevee', 'ditto'].map((species) => ({ species, gender: 'male' })), scores: [[2900, 3500, 3600, 3700], [36, 20, 10, 40], [9000, 100, 200, 300]], points: [[118, 98, 95, 93], [108, 60, 30, 120], [87, 0, 1, 2]],
  total: 340, place: 0, tallies: [tally({ jumps: 5 }), tally({ jumps: 2 }), tally()], bonuses: 2, instructions: 300,
};

describe('Lo que queda apuntado', () => {
  it('el campeón se lleva medallas, marca, estatuas y puntos', () => {
    const state = recordCourse(EMPTY_ATHLETICS, won);
    expect(state.points).toBe(340);
    expect(state.medals).toEqual({ pikachu: 1, eevee: 1, ditto: 1 });
    expect(state.courses[0]).toEqual({ points: 340, rounds: [118, 108, 87], team: ['pikachu', 'eevee', 'ditto'] });
    expect(state.statues).toBe(won.team);
    expect(state.eventWins).toEqual([1, 0, 0, 0, 0, 0, 1, 0, 0, 0]);
    expect(state.best.filter((n) => n > 0)).toEqual([118, 108, 87]);
    expect(state.stats).toMatchObject({ joined: 1, won: 1, last: 0, jumps: 7, bonuses: 2, instructions: 300, eventLast: 0 });
    // Una peor no quita la marca, y la medalla de otra copa se suma.
    const again = recordCourse(recordCourse(state, { ...won, total: 200 }), { ...won, course: 4, scores: [[1, 2, 3, 4], [1, 2, 3, 4], [9000, 100, 200, 300]] });
    expect(again.courses[0]?.points).toBe(340);
    expect(again.medals['pikachu']).toBe(0b10001);
  });

  it('guarda los cinco mejores de cada prueba, en orden', () => {
    let state = EMPTY_ATHLETICS;
    for (const score of [30, 50, 10, 40, 20, 60]) state = recordCourse(state, { ...won, scores: [[score, 0, 0, 0], [score, 0, 0, 0], [0, 0, 0, 0]] });
    expect(state.records[0]?.map((one) => one.score)).toEqual([10, 20, 30, 40, 50]);
    expect(state.records[1]?.map((one) => one.score)).toEqual([60, 50, 40, 30, 20]);
  });

  it('quedar el último también cuenta, y no da medalla', () => {
    const state = recordCourse(EMPTY_ATHLETICS, { ...won, place: 3, scores: [[9000, 1, 2, 3], [0, 1, 2, 3], [5, 1, 9, 3]] });
    expect(state.medals).toEqual({});
    expect(state.courses[0]).toBeNull();
    expect(state.stats).toMatchObject({ won: 0, last: 1, eventLast: 2 });
    expect(recordCourse(EMPTY_ATHLETICS, { ...won, place: 2 }).stats).toMatchObject({ won: 0, last: 0 });
  });

  it('las cuentas y los puntos no bajan de cero ni pasan del tope', () => {
    expect(addAthletePoints(EMPTY_ATHLETICS, -5).points).toBe(0);
    expect(addAthletePoints(EMPTY_ATHLETICS, 1e6).points).toBe(99999);
    expect(addStats(EMPTY_ATHLETICS, { fans: -5 }).stats.fans).toBe(0);
    expect(addStats(addStats(EMPTY_ATHLETICS, { fans: 10 }), { fans: 5 }).stats.fans).toBe(15);
  });

  it('abre las salas con todas las copas, un Pokémon con todas las medallas y todas las metas', () => {
    expect(openRooms(EMPTY_ATHLETICS)).toEqual({ trust: false, potential: false, friendship: false });
    let state = EMPTY_ATHLETICS;
    for (let course = 0; course < 5; course++) state = recordCourse(state, { ...won, course });
    expect(openRooms(state)).toMatchObject({ trust: true, potential: true });
    expect(medalists(state)).toEqual(['pikachu', 'eevee', 'ditto']);
    expect(medalistTrophies(state)).toBe(2);
    /** Unas marcas iguales a esas metas. */
    const marks = (goals: readonly number[]): typeof state => ({ ...state, records: goals.map((score) => [{ score, team: [] }]) });
    expect(openRooms(marks(EVENT_GOALS)).friendship).toBe(true);
    expect(eventTrophies(marks(EVENT_GOALS))).toBe(0);
    expect(eventTrophies(marks(EVENT_TROPHIES))).toBe(10);
    expect([419, 420, 449, 450].map(courseTrophy)).toEqual([0, 1, 1, 2]);
  });

  it('salen tres rivales distintos', () => {
    const list = ['a', 'b', 'c', 'd', 'e'].map((name) => ({ name, picture: '', line: '', team: [] }));
    for (let seed = 1; seed < 9; seed++) expect(new Set(pickRivals(list, new SeededRandom(seed)).map((one) => one.name)).size).toBe(3);
    expect(pickRivals(list.slice(0, 2), new SeededRandom(1))).toHaveLength(2);
  });
});
