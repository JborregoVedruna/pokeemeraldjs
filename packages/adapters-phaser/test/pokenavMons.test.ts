import { describe, expect, it } from 'vitest';
import { EMPTY_GRAPH, conditionGraphPoints, graphStep, sparkleCount, sparkleFrame } from '../src/menus/conditionLogic';
import { moveRibbon, ribbonAt, ribbonGrid, type RibbonIcon } from '../src/menus/pokenav/ribbonGrid';

const icons: RibbonIcon[] = Array.from({ length: 25 }, (_, i) => ({ id: `n${i}`, icon: 0, palette: 1, gift: false }));
icons.push(...['a', 'b'].map((id) => ({ id, icon: 9, palette: 2, gift: true })));

describe('cintas del POKéNAV', () => {
  it('se enseñan en el orden del juego, y las de regalo en su propia fila', () => {
    const grid = ribbonGrid(icons, ['b', 'n3', 'n1']);
    expect([ribbonAt(grid, 0)?.id, ribbonAt(grid, 1)?.id, ribbonAt(grid, 27)?.id, ribbonAt(grid, 2)]).toEqual(['n1', 'n3', 'b', undefined]);
  });

  it('se recorren por filas de nueve', () => {
    const grid = ribbonGrid(icons, [...icons.slice(0, 11).map((r) => r.id), 'a', 'b']);
    expect([moveRibbon(grid, 5, 'down'), moveRibbon(grid, 10, 'down'), moveRibbon(grid, 27, 'up'), moveRibbon(grid, 28, 'up')]).toEqual([10, 28, 9, 10]);
    expect([moveRibbon(grid, 0, 'up'), moveRibbon(grid, 0, 'left'), moveRibbon(grid, 8, 'right'), moveRibbon(grid, 10, 'right'), moveRibbon(grid, 28, 'right'), moveRibbon(grid, 27, 'down')]).toEqual([0, 0, 8, 10, 28, 27]);
  });
});

describe('gráfico de condición', () => {
  it('pasa de uno a otro en diez pasos', () => {
    const full = conditionGraphPoints({ cool: 255, beauty: 255, cute: 255, smart: 255, tough: 255, sheen: 0 });
    expect(graphStep(EMPTY_GRAPH, full, 0)).toEqual(EMPTY_GRAPH);
    expect(graphStep(EMPTY_GRAPH, full, 9)).toEqual(full);
    expect(full[0]).toEqual({ x: 155, y: 91 - 35 });
  });

  it('los brillos según el lustre', () => {
    expect([0, 28, 29, 254, 255].map(sparkleCount)).toEqual([0, 0, 1, 8, 9]);
    // Uno solo: sale en el fotograma 1, dura 35 y espera 60.
    expect([0, 1, 35, 36, 97].map((f) => sparkleFrame(0, 0, f))).toEqual([null, 0, 6, null, 0]);
    // Con los diez se empieza con todos a la vez.
    expect([sparkleFrame(9, 0, 0), sparkleFrame(9, 9, 34)]).toEqual([0, 6]);
  });
});
