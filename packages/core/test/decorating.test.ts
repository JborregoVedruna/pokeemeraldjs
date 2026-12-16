import { describe, expect, it } from 'vitest';
import { canAddDecoration, canPlaceDecoration, decorationIndexAt, decorationUses, type Decoration, type DecorationData, type PlacementMap, type TileBehavior } from '../src/domain';

const deco = (id: string, permission: NonNullable<Decoration['permission']>, width = 1, height = 1, category = 'desk'): Decoration => ({
  id, constant: id.toUpperCase(), num: 0, name: id, category, price: 0, description: '', permission, width, height, metatiles: Array.from({ length: width * height }, (_, i) => 100 + i),
});
const data: DecorationData = {
  decorations: [deco('small_desk', 'solid_floor'), deco('big_desk', 'solid_floor', 3, 2), deco('pika_doll', 'sprite', 1, 1, 'doll'), deco('poster', 'wall'), deco('plant', 'behind_floor', 1, 2)],
  capacity: { desk: 2, doll: 1 },
};
const find = (id: string): Decoration => data.decorations.find((d) => d.id === id)!;

/** Habitación de 6×5: pared arriba, suelo normal y una mesa (holds_small_decoration) en (4,3). */
const room = (objects: { x: number; y: number }[] = []): PlacementMap => ({
  behaviorAt: (x, y): TileBehavior | undefined => {
    if (x < 0 || y < 0 || x >= 6 || y >= 5) return undefined;
    if (y === 0) return 'secret_base_north_wall';
    if (x === 4 && y === 3) return 'holds_small_decoration';
    return 'normal';
  },
  layerOf: () => 0,
  objectAt: (x, y) => objects.some((o) => o.x === x && o.y === y),
});

describe('Decorar (decoration.c)', () => {
  it('marca en uso primero los de la base y luego los de la habitación', () => {
    const uses = decorationUses(['pika_doll', 'pika_doll', 'small_desk'], [{ id: 'pika_doll', x: 1, y: 1 }], [{ id: 'pika_doll', x: 2, y: 2 }]);
    expect(uses).toEqual(['base', 'room', null]);
  });

  it('encuentra el adorno bajo el cursor (los muñecos antes que los muebles)', () => {
    const placed = [{ id: 'big_desk', x: 1, y: 3 }, { id: 'pika_doll', x: 2, y: 2 }];
    expect(decorationIndexAt(placed, data, 3, 2)).toBe(0);
    expect(decorationIndexAt(placed, data, 2, 2)).toBe(1);
    expect(decorationIndexAt(placed, data, 4, 3)).toBe(-1);
  });

  it('los muebles van en suelo libre y no sobre objetos', () => {
    const start = { x: 0, y: 4 };
    expect(canPlaceDecoration(find('big_desk'), 1, 3, room(), start, 1)).toBe(true);
    expect(canPlaceDecoration(find('big_desk'), 1, 1, room(), start, 1)).toBe(false); // toca la pared
    expect(canPlaceDecoration(find('small_desk'), 2, 2, room([{ x: 2, y: 2 }]), start, 1)).toBe(false);
  });

  it('los pósteres solo en la pared y los muñecos solo sobre lo que los aguanta', () => {
    const start = { x: 0, y: 4 };
    expect(canPlaceDecoration(find('poster'), 2, 0, room(), start, 1)).toBe(true);
    expect(canPlaceDecoration(find('poster'), 2, 2, room(), start, 1)).toBe(false);
    expect(canPlaceDecoration(find('pika_doll'), 4, 3, room(), start, 1)).toBe(true);
    expect(canPlaceDecoration(find('pika_doll'), 4, 3, room(), start, 0)).toBe(false); // sin objetos libres
    expect(canPlaceDecoration(find('pika_doll'), 2, 3, room(), start, 1)).toBe(false);
  });

  it('las plantas altas pueden apoyar la fila de arriba en la pared', () => {
    expect(canPlaceDecoration(find('plant'), 3, 1, room(), { x: 0, y: 4 }, 1)).toBe(true);
  });

  it('lo comprado solo cabe si queda sitio en su categoría (DecorationAdd)', () => {
    expect(canAddDecoration(['small_desk'], data, 'big_desk')).toBe(true);
    expect(canAddDecoration(['small_desk', 'big_desk'], data, 'small_desk')).toBe(false);
    expect(canAddDecoration(['pika_doll'], data, 'pika_doll')).toBe(false);
  });
});
