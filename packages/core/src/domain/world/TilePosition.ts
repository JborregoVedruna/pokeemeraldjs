import { DIRECTION_DELTA, type Direction } from './Direction';

/** Value object: coordenada de celda (en tiles de 16x16, como en el motor GBA). */
export class TilePosition {
  private constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  /** La casilla con esas coordenadas. Falla si no son enteras. */
  static of(x: number, y: number): TilePosition {
    if (!Number.isInteger(x) || !Number.isInteger(y)) {
      throw new RangeError(`TilePosition requiere enteros (recibido ${x},${y})`);
    }
    return new TilePosition(x, y);
  }

  /** La casilla a esa distancia en una dirección. */
  step(direction: Direction, distance = 1): TilePosition {
    const { dx, dy } = DIRECTION_DELTA[direction];
    return new TilePosition(this.x + dx * distance, this.y + dy * distance);
  }

  /** ¿Es la misma casilla? */
  equals(other: TilePosition): boolean {
    return this.x === other.x && this.y === other.y;
  }

  /** Los pasos que hay entre las dos, sin contar diagonales. */
  manhattan(other: TilePosition): number {
    return Math.abs(this.x - other.x) + Math.abs(this.y - other.y);
  }

  /** Las coordenadas, para guardarlas. */
  toJSON(): TilePositionData {
    return { x: this.x, y: this.y };
  }

  /** La casilla con las coordenadas guardadas. */
  static fromJSON(data: TilePositionData): TilePosition {
    return TilePosition.of(data.x, data.y);
  }

  /** Las coordenadas como texto, para los mensajes de error. */
  toString(): string {
    return `(${this.x},${this.y})`;
  }
}

export interface TilePositionData {
  readonly x: number;
  readonly y: number;
}
