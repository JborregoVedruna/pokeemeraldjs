import { describe, expect, it } from 'vitest';
import {
  addCastlePoints, applyEvent, ARCADE_EVENT, ARCADE_PANELS, arcadeBoard, brainAt, brainTrainer, castleEarned, castleRevive, conditionPoints, eventColor, hallLevel, hallRival, hallTrainer, keptKey, mainType, majorStatus,
  pickFactoryRivals, pickRentals, pickSets, ppLeft, rankPrice, rentalLevel, rivalGenes, rivalMind, roundLength, roundPoints, roundTrainers, SeededRandom, type ArcadeBody, type ChallengeRival, type Dice, type PokemonData,
} from '../src';
import { CHALLENGE_DATA as DATA } from './challengeKit';
import { makePokemon } from './helpers';

const NO_STATUS = { kind: 'none' } as const;
/** Tiradas sembradas, siempre las mismas. */
const seeded = (seed = 1): Dice => {
  const random = new SeededRandom(seed);
  return (max) => random.nextInt(Math.max(1, max));
};
/** Tiradas escritas a mano; al acabarse, cero. */
const rolls = (...list: number[]): Dice => () => list.shift() ?? 0;
const rival = (patch: Partial<ChallengeRival> = {}): ChallengeRival => ({ set: 1, iv: 3, level: 50, item: null, ...patch });

describe('lo común de los retos', () => {
  it('las rondas, las claves y los jefes', () => {
    expect([roundLength('hall'), roundLength('tower')]).toEqual([10, 7]);
    expect([keptKey({ facility: 'factory', mode: 1, level: 1 }), keptKey({ facility: 'hall', mode: 0, level: 0 })]).toEqual(['factory:1:1', 'hall:0']);
    expect([brainAt('tower', 0, 21), brainAt('tower', 0, 49), brainAt('hall', 0, 50), brainAt('hall', 0, 170), brainAt('hall', 0, 21), brainAt('tower', 1, 21)]).toEqual([1, 2, 1, 2, 0, 0]);
    expect([brainTrainer('tower', 1), brainTrainer('castle', 2)]).toEqual([305, 314]);
  });

  it('los genes, lo listo que es el rival y los puntos de cada ronda', () => {
    expect([0, 100, 219, 220].map(rivalGenes)).toEqual([3, 6, 21, 31]);
    expect(rivalMind({ facility: 'tower', round: 0 }, false)).toBe(2);
    expect([0, 2, 4].map((round) => rivalMind({ facility: 'castle', round }, false))).toEqual([0, 1, 2]);
    expect([0, 3, 7].map((rank) => rivalMind({ facility: 'hall', round: 9 }, false, rank))).toEqual([0, 1, 2]);
    expect(rivalMind({ facility: 'hall', round: 0 }, true)).toBe(2);
    expect([roundPoints('tower', 1, false), roundPoints('tower', 99, false), roundPoints('hall', 18, false), roundPoints('arcade', 3, true)]).toEqual([3, 7, 12, 20]);
  });

  it('los rivales de una ronda no se repiten, y el jefe ocupa su sitio', () => {
    const list = roundTrainers(DATA, { facility: 'tower', mode: 0, streak: 0, round: 0 }, 1, seeded());
    expect(new Set(list).size).toBe(7);
    expect(list.slice(0, 6).every((n) => n < 50)).toBe(true);
    expect(list[6]).toBeGreaterThanOrEqual(50);
    expect(roundTrainers(DATA, { facility: 'tower', mode: 0, streak: 14, round: 2 }, 1, seeded())[6]).toBe(305);
    expect(roundTrainers(DATA, { facility: 'tower', mode: 2, streak: 14, round: 2 }, 2, seeded())).toHaveLength(14);
  });

  it('elegir equipos sin repetir especie ni objeto; si no hay manera, con uno de repuesto', () => {
    const team = pickSets([1, 2, 3, 4], DATA.sets, 3, 9, 50, seeded(), [{ species: 'pikachu', item: 'light_ball' }]);
    expect(team.map((r) => r.set).sort()).toEqual([1, 2, 3]);
    expect(team[0]).toMatchObject({ iv: 9, level: 50 });
    const same = [null, { ...DATA.sets[1]!, item: 'x' }, { ...DATA.sets[2]!, item: 'x' }];
    expect(pickSets([1, 2], same, 2, 0, 50, seeded(), [], ['potion', 'oran_berry']).map((r) => r.item)).toEqual(['x', 'oran_berry']);
    expect(pickSets([1, 2], same, 2, 0, 50, seeded()).map((r) => r.item)).toEqual(['x', null]);
    expect(pickSets([11], DATA.sets, 1, 0, 50, seeded())[0]!.item).toBeNull();
    // Sin bastantes, los que haya.
    expect(pickSets([], DATA.sets, 2, 0, 50, seeded())).toEqual([]);
  });
});

describe('la Fábrica', () => {
  it('seis de alquiler distintos; con cambios, alguno de la fila siguiente', () => {
    const plain = pickRentals(DATA, 0, 0, 0, seeded());
    expect([new Set(plain.map((r) => r.set)).size, plain.every((r) => r.set <= 10 && r.iv === 0 && r.level === 50)]).toEqual([6, true]);
    expect(pickRentals(DATA, 0, 0, 3, seeded()).filter((r) => r.iv === 4)).toHaveLength(1);
    expect(pickRentals(DATA, 0, 0, 99, seeded()).filter((r) => r.iv === 4)).toHaveLength(2);
    // Sin fila siguiente, de la misma.
    expect(pickRentals(DATA, 0, 1, 99, seeded()).every((r) => r.iv === 8 && r.level === 100)).toBe(true);
    expect([rentalLevel(0), rentalLevel(1)]).toEqual([50, 100]);
  });

  it('el rival no lleva nada de lo ofrecido, y pasada la tabla vale la última fila', () => {
    const offered = pickRentals(DATA, 0, 0, 0, seeded());
    const theirs = pickFactoryRivals(DATA, 119, 0, offered, seeded(2));
    expect(theirs.some((r) => offered.some((o) => DATA.sets[o.set]!.species === DATA.sets[r.set]!.species))).toBe(false);
    expect(theirs).toHaveLength(3);
    expect(pickFactoryRivals(DATA, 300, 1, [], seeded())[0]).toMatchObject({ iv: 12, level: 100 });
  });

  it('el tipo que más se repite, si hay uno solo', () => {
    expect(mainType([['fire'], ['fire', 'flying'], ['water']])).toBe('fire');
    expect(mainType([['fire'], ['water']])).toBeNull();
    expect(mainType([])).toBeNull();
  });
});

describe('la Mansión', () => {
  it('el nivel del rival sube con el rango y con las casillas subidas, sin pasar del propio', () => {
    expect(hallLevel(50, [0, 0], 0)).toBe(29);
    expect(hallLevel(50, [3, 2, 1], 0)).toBe(35);
    expect(hallLevel(50, [10, ...Array.from({ length: 17 }, () => 9)], 0)).toBe(50);
    // Por debajo del 25, la casilla cuenta entera.
    expect(hallLevel(16, [4], 0)).toBe(8);
    expect(hallLevel(1, [], 0)).toBe(1);
  });

  it('contra quién: la clase, del rango o de la casilla, y sin repetir', () => {
    const run = { mode: 0, streak: 0, trainers: [1, 5] };
    // La segunda del rango es la clase 1: el 1 y el 5 ya han salido.
    expect(hallTrainer(DATA, run, 0, 0, rolls(1, 0))).toBe(9);
    // Las cuatro últimas tiradas son las de la casilla.
    expect(hallTrainer(DATA, run, 2, 0, rolls(8, 0))).toBe(3);
    expect(hallTrainer(DATA, { ...run, streak: 49 }, 0, 0, rolls())).toBe(307);
    // Agotada una clase, otra; agotadas todas, el primero.
    expect(hallTrainer(DATA, { ...run, trainers: Array.from({ length: 10 }, (_, i) => i * 4) }, 0, 0, rolls(0, 0, 1, 0))).toBe(1);
    expect(hallTrainer(DATA, { ...run, trainers: Array.from({ length: 40 }, (_, i) => i) }, 0, 0, rolls())).toBe(0);
    expect(hallTrainer({ ...DATA, hall: { ...DATA.hall, rankClasses: [] } }, run, 9, 0, rolls(9))).toBe(0);
  });

  it('su Pokémon: del tipo de la casilla, ni el del jugador ni uno que ya haya salido', () => {
    const run = { mode: 0, streak: 0 };
    const pick = (cell: number, used: number[] = [], species = 'snorlax'): string => DATA.hallSets[hallRival(DATA, { ...run, used }, cell, 1, species, 30, 50, rolls()).set]!.species;
    expect([pick(1), pick(1, [2]), pick(1, [], 'charmander'), pick(1, [2, 13, 14]), pick(9)]).toEqual(['charmander', 'torchic', 'torchic', 'charmander', 'bulbasaur']);
    expect(hallRival(DATA, run, 1, 1, 'snorlax', 30, 50, rolls())).toEqual({ hall: true, set: 2, iv: 10, level: 30, item: 'choice_band' });
    // La jefa elige según lo fuerte que sea el del jugador, y va a su nivel.
    expect(hallRival(DATA, { ...run, streak: 49 }, 0, 0, 'pikachu', 30, 50, rolls())).toMatchObject({ set: 3, iv: 31, level: 50 });
    expect(hallRival(DATA, { ...run, streak: 49 }, 0, 0, 'slugma', 30, 50, rolls()).set).toBe(9);
    expect(hallRival(DATA, { ...run, streak: 169 }, 0, 0, 'pikachu', 30, 50, rolls()).set).toBe(12);
    // Si no hay ninguno que valga, el primero de la fila.
    expect(hallRival({ ...DATA, hall: { ...DATA.hall, types: [] } }, run, 1, 0, 'x', 30, 50, rolls())).toMatchObject({ set: 1 });
  });
});

describe('el Castillo', () => {
  const mon = makePokemon('snorlax', 50, ['tackle']);

  it('los puntos de un combate: los que quedan en pie, cómo están, los PP gastados y los rivales subidos', () => {
    const party = [mon, { ...mon, currentHp: Math.floor(mon.stats.hp / 2) }, { ...mon, currentHp: 1, status: { kind: 'burn' } as const }, { ...mon, currentHp: 0 }];
    // 3+3+1, 3+2+1 y 3+1; y ocho por no gastar PP.
    expect(castleEarned(party, ppLeft(party), 0)).toBe(7 + 6 + 4 + 8);
    expect([6, 11, 16].map((spent) => castleEarned([mon], ppLeft([mon]) + spent, 0))).toEqual([13, 11, 7]);
    expect(castleEarned([mon], ppLeft([mon]), 2)).toBe(7 + 8 + 14);
    expect(castleEarned([{ ...mon, currentHp: 0 }], 999, 0)).toBe(1);
  });

  it('los caídos vuelven con un PS y sin problemas, y los puntos tienen tope', () => {
    expect(castleRevive([{ ...mon, currentHp: 0, status: { kind: 'burn' } }])[0]).toMatchObject({ currentHp: 1, status: NO_STATUS });
    expect([addCastlePoints(5, -9), addCastlePoints(9990, 50), addCastlePoints(1, 2)]).toEqual([0, 9999, 3]);
    expect([rankPrice(0, 1), rankPrice(1, 2), rankPrice(2, 3), rankPrice(9, 1)]).toEqual([100, 150, null, null]);
  });
});

describe('el salón recreativo', () => {
  const mon = makePokemon('snorlax', 50, ['tackle']);

  it('de quién es cada efecto y lo que puntúa cómo quedó el equipo', () => {
    expect([0, 8, 9, 17, 18, 26, 27, 31].map(eventColor)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect(conditionPoints([mon, mon, mon], 0)).toBe(6 + 8 + 10);
    expect(conditionPoints([{ ...mon, currentHp: 0 }, { ...mon, status: { kind: 'burn' } }, mon], 4)).toBe(4 + 6 + 6);
    expect(conditionPoints(Array.from({ length: 4 }, () => ({ ...mon, currentHp: 0, status: { kind: 'burn' } as const })), 20)).toBe(0);
  });

  it('el tablero: dieciséis casillas del color que toque según cómo se venga', () => {
    const colors = (points: number, data = DATA): Set<number> => new Set(arcadeBoard(data, 0, 0, points, seeded()).map(eventColor));
    expect(arcadeBoard(DATA, 0, 0, 20, seeded())).toHaveLength(ARCADE_PANELS);
    expect([20, 12, 6, 3].map((points) => [...colors(points)])).toEqual([[0], [1], [2], [3]]);
    expect(colors(0).size).toBe(4);
    // Lo que no sale en esa ronda, o en ese combate, no está; sin nada que salga, casillas vacías.
    expect(new Set(arcadeBoard({ ...DATA, arcade: { ...DATA.arcade, rounds: Array.from({ length: 32 }, (_, i) => (i === ARCADE_EVENT.morePoints ? 127 : 0)) } }, 0, 0, 3, seeded()))).toEqual(new Set([ARCADE_EVENT.nothing]));
    expect([...colors(20, { ...DATA, arcade: { ...DATA.arcade, rounds: Array.from({ length: 32 }, (_, i) => (i > 8 ? 127 : 0)) } })]).toEqual([1]);
    expect(new Set(arcadeBoard({ ...DATA, arcade: { ...DATA.arcade, rounds: [], thresholds: [0], odds: [] } }, 0, 0, 0, seeded()))).toEqual(new Set([ARCADE_EVENT.nothing]));
  });

  const party: PokemonData[] = [mon, { ...mon, heldItemId: null }];
  const rivals = [rival(), rival({ set: 2 })];
  const plain: ArcadeBody = { types: ['normal'], ability: 'none' };
  const apply = (event: number, { round = 0, bodies = [plain, plain], dice = rolls() }: { round?: number; bodies?: readonly ArcadeBody[]; dice?: Dice } = {}) => applyEvent(DATA, event, round, party, rivals, bodies, (m, levels) => ({ ...m, level: m.level + levels }), dice);

  it('los efectos sobre el rival', () => {
    expect(apply(ARCADE_EVENT.hp).rivals.map((r) => r.hp)).toEqual([80, 80]);
    expect(apply(ARCADE_EVENT.poison, { bodies: [{ types: ['steel'], ability: '' }, plain] }).rivals.map((r) => r.status)).toEqual([undefined, 'poison']);
    // Dormir es a uno solo: el primero al que se le pueda.
    expect(apply(ARCADE_EVENT.sleep, { bodies: [{ types: [], ability: 'insomnia' }, plain] }).rivals.map((r) => r.status)).toEqual([undefined, 'sleep']);
    expect(apply(ARCADE_EVENT.freeze, { bodies: [{ types: ['ice'], ability: '' }] })).toMatchObject({ missed: true });
    expect(apply(ARCADE_EVENT.berry)).toMatchObject({ gift: 'oran_berry', rivals: [{ item: 'oran_berry' }, { item: 'oran_berry' }] });
    expect([apply(ARCADE_EVENT.item, { round: 3 }).gift, apply(ARCADE_EVENT.item, { round: 6 }).gift]).toEqual(['leftovers', 'focus_sash']);
    expect(apply(ARCADE_EVENT.level).rivals.map((r) => r.level)).toEqual([53, 53]);
    expect(applyEvent({ ...DATA, arcade: { ...DATA.arcade, berries: [] } }, ARCADE_EVENT.berry, 0, party, rivals, [], (m) => m, rolls()).gift).toBe('');
  });

  it('los mismos sobre el jugador', () => {
    expect(apply(9 + ARCADE_EVENT.hp).party[0]!.currentHp).toBe(mon.stats.hp - Math.floor(mon.stats.hp * 0.2));
    expect(apply(9 + ARCADE_EVENT.burn).party.map((m) => m.status.kind)).toEqual(['burn', 'burn']);
    expect(apply(9 + ARCADE_EVENT.sleep, { dice: rolls(1, 3) }).party.map((m) => m.status)).toEqual([NO_STATUS, { kind: 'sleep', turnsLeft: 5 }]);
    expect(apply(9 + ARCADE_EVENT.item)).toMatchObject({ gift: 'potion', party: [{ heldItemId: 'potion' }, { heldItemId: 'potion' }] });
    expect(apply(9 + ARCADE_EVENT.level).party.map((m) => m.level)).toEqual([53, 53]);
    expect(majorStatus('burn', rolls())).toEqual({ kind: 'burn' });
  });

  it('el tiempo cae sobre los dos, y los especiales no tocan a nadie', () => {
    expect([ARCADE_EVENT.sun, ARCADE_EVENT.trickRoom].map((event) => apply(event).weather)).toEqual(['sun', 'trick_room']);
    expect(apply(ARCADE_EVENT.nothing)).toEqual({ party, rivals });
  });
});
