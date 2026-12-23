import { describe, expect, it } from 'vitest';
import { positionInSection, sectionAt, sectionKind } from '../src/menus/pokenav/mapLogic';

const layout = [
  ['A', 'A', 'MAPSEC_NONE', 'B'],
  ['A', 'MAPSEC_NONE', 'B', 'B'],
  ['MAPSEC_NONE', 'MAPSEC_NONE', 'C', 'B'],
];

describe('mapa del POKéNAV', () => {
  it('la rejilla empieza en la casilla (1, 2)', () => {
    expect([sectionAt(layout, 1, 2), sectionAt(layout, 4, 2), sectionAt(layout, 3, 2), sectionAt(layout, 0, 0)]).toEqual(['A', 'B', null, null]);
  });

  it('la casilla dentro de la zona se cuenta de izquierda a derecha y de arriba abajo', () => {
    expect([positionInSection(layout, 1, 2), positionInSection(layout, 2, 2), positionInSection(layout, 1, 3)]).toEqual([0, 1, 2]);
    expect([positionInSection(layout, 4, 2), positionInSection(layout, 3, 3), positionInSection(layout, 4, 3), positionInSection(layout, 4, 4)]).toEqual([0, 1, 2, 3]);
    expect(positionInSection(layout, 3, 2)).toBe(0);
  });

  it('una ciudad enseña su plano si se ha visitado y el Frente no sale hasta conocerlo', () => {
    const data = { cityFlags: { A: 'FA' }, hidden: { B: 'FB' } };
    const kind = (id: string | null, ...flags: string[]) => sectionKind(data, id, (f) => flags.includes(f));
    expect([kind('A'), kind('A', 'FA'), kind('B'), kind('B', 'FB'), kind('C'), kind(null)]).toEqual(['unvisited_city', 'city', 'none', 'route', 'route', 'none']);
  });
});
