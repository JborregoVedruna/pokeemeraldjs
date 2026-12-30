import { describe, expect, it } from 'vitest';
import type { BreedingCatalog, DaycareSlot, PokemonData, RandomSource } from '../src';
import { depositInDaycare, determineEggSpecies, compatibility, EMPTY_DAYCARE, inheritIvs, daycareStep } from '../src/domain/breeding/Daycare';
import { ITEMS, mon, MOVES, SPECIES } from './battlePlay';

/** Crianza con el catálogo de verdad: formas regionales, parejas, Ditto, Hierba Copia y Objetos Recios. */
const CATALOG = { species: SPECIES, moves: MOVES, items: ITEMS } as unknown as BreedingCatalog;
const roll = (value: number): RandomSource => ({ nextInt: (n) => Math.min(n - 1, value), range: (min) => min, chance: () => false, nextUint32: () => 0 });
/** El sexo sale de la personalidad: 0 es hembra y 255, macho, si la especie tiene los dos. */
const one = (id: string, sex: 'f' | 'm', more: Partial<PokemonData> = {}): PokemonData => ({ ...mon(id, ['tackle']), personality: sex === 'f' ? 0 : 255, ...more });
const pair = (...mons: PokemonData[]): DaycareSlot[] => mons.map((m) => ({ mon: m, steps: 0 }));
const egg = (a: PokemonData, b: PokemonData, at = 0) => determineEggSpecies(pair(a, b), CATALOG, roll(at));

describe('qué sale del huevo', () => {
  it('una forma regional fuera de su región, la de siempre; con Piedra Eterna, la suya', () => {
    expect(egg(one('rattata_alola', 'f'), one('rattata', 'm')).species).toBe('rattata');
    expect(egg(one('rattata_alola', 'f', { heldItemId: 'everstone' as never }), one('rattata', 'm')).species).toBe('rattata_alola');
    expect(egg(one('rattata', 'f'), one('rattata_alola', 'm', { heldItemId: 'everstone' as never })).species).toBe('rattata_alola');
  });

  it('las parejas de especies distintas, una u otra al azar; Manaphy da Phione y Rotom vuelve a su forma', () => {
    expect([egg(one('nidoran_f', 'f'), one('nidoran_m', 'm'), 0).species, egg(one('nidoran_f', 'f'), one('nidoran_m', 'm'), 99).species]).toEqual(['nidoran_m', 'nidoran_f']);
    expect(egg(one('manaphy', 'f'), one('ditto', 'f')).species).toBe('phione');
    expect(egg(one('rotom_heat', 'f'), one('ditto', 'f')).species).toBe('rotom');
  });

  it('con Ditto, el otro hace de madre; si es macho, los papeles se cambian', () => {
    expect(egg(one('ditto', 'f'), one('zigzagoon', 'f'))).toMatchObject({ species: 'zigzagoon', mother: 1, father: 0 });
    expect(egg(one('zigzagoon', 'm'), one('ditto', 'f'))).toMatchObject({ species: 'zigzagoon', mother: 1, father: 0 });
  });
});

describe('en la guardería', () => {
  it('la Hierba Copia enseña los movimientos huevo del otro que quepan', () => {
    const eggMoves = SPECIES.get('zigzagoon')!.eggMoves!.map(String);
    const giver = { ...mon('zigzagoon', [...eggMoves.slice(0, 2), 'tackle']), personality: 255 };
    const stay = (receiver: PokemonData) => depositInDaycare(depositInDaycare(EMPTY_DAYCARE, receiver, CATALOG), giver, CATALOG).slots[0]!.mon.moves.map((m) => String(m.moveId));
    expect(stay(one('zigzagoon', 'f', { heldItemId: 'mirror_herb' as never }))).toEqual(['tackle', ...eggMoves.slice(0, 2)]);
    expect(stay(one('zigzagoon', 'f'))).toEqual(['tackle']);
    // Con un solo hueco, uno.
    const three = { ...mon('zigzagoon', ['tackle', 'growl', 'headbutt']), personality: 0, heldItemId: 'mirror_herb' as never };
    expect(stay(three)).toEqual(['tackle', 'growl', 'headbutt', eggMoves[0]]);
  });

  it('con Ditto se crían, mejor si son de distinto entrenador', () => {
    const with_ = (id: number) => compatibility(pair(one('ditto', 'f', { originalTrainer: { name: 'A', id: 1 } as never }), one('zigzagoon', 'f', { originalTrainer: { name: 'B', id } as never })), CATALOG);
    expect([with_(1), with_(2)]).toEqual([20, 50]);
  });

  it('el Amuleto Oval sube las probabilidades', () => {
    const eggAt = (chance: number, charm: boolean, foreign: boolean): boolean => {
      const slots = [one('zigzagoon', 'f', { originalTrainer: { name: 'A', id: 1 } as never }), one('zigzagoon', 'm', { originalTrainer: { name: 'B', id: foreign ? 2 : 1 } as never })].map((m) => ({ mon: m, steps: 254 }));
      return daycareStep({ slots, stepCounter: 0 }, false, charm, CATALOG, roll(chance)).eggTriggered;
    };
    // Del mismo entrenador, de 50 a 80; de otro, de 70 a 88.
    expect([eggAt(60, false, false), eggAt(60, true, false), eggAt(80, true, false)]).toEqual([false, true, false]);
    expect([eggAt(75, false, true), eggAt(75, true, true), eggAt(88, true, true)]).toEqual([false, true, false]);
  });

  it('un Objeto Recio asegura su característica; con dos, la de uno de ellos', () => {
    const ivs = (n: number) => ({ hp: n, attack: n, defense: n, spAttack: n, spDefense: n, speed: n });
    const heir = (mine: string | null, theirs: string | null, parents: number) =>
      inheritIvs(pair(one('zigzagoon', 'f', { heldItemId: mine as never, ivs: ivs(10) }), one('zigzagoon', 'm', { heldItemId: theirs as never, ivs: ivs(20) })), ivs(0), CATALOG, { ...roll(0), range: (_min, max) => (max === 31 ? parents : 0) });
    // Brazal Recio (Ataque) de la madre y Banda Recia (Velocidad) del padre.
    expect(heir('power_bracer', null, 0).attack).toBe(10);
    expect(heir('power_bracer', 'power_anklet', 1).speed).toBe(20);
    expect(heir('power_bracer', 'power_anklet', 0).attack).toBe(10);
    // Siempre tres en total.
    expect(Object.values(heir('power_bracer', null, 0)).filter((n) => n > 0)).toHaveLength(3);
  });
});
