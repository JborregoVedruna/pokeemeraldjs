import { DIRECTION_DELTA, type Direction } from './Direction';

/** Value object: coordenada de celda (en tiles de 16x16, como en el motor GBA). */
export class TilePosition {
  private constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  static of(x: number, y: number): TilePosition {
    if (!Number.isInteger(x) || !Number.isInteger(y)) {
      throw new RangeError(`TilePosition requiere enteros (recibido ${x},${y})`);
    }
    return new TilePosition(x, y);
  }

  step(direction: Direction, distance = 1): TilePosition {
    const { dx, dy } = DIRECTION_DELTA[direction];
    return new TilePosition(this.x + dx * distance, this.y + dy * distance);
  }

  equals(other: TilePosition): boolean {
    return this.x === other.x && this.y === other.y;
  }

  manhattan(other: TilePosition): number {
    return Math.abs(this.x - other.x) + Math.abs(this.y - other.y);
  }

  toJSON(): TilePositionData {
    return { x: this.x, y: this.y };
  }

  static fromJSON(data: TilePositionData): TilePosition {
    return TilePosition.of(data.x, data.y);
  }

  toString(): string {
    return `(${this.x},${this.y})`;
  }
}

export interface TilePositionData {
  readonly x: number;
  readonly y: number;
}
