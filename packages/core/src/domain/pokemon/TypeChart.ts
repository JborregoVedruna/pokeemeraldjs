import type { PokemonType } from './PokemonType';

/** Multiplicadores posibles para un único tipo defensor. */
export type TypeMultiplier = 0 | 0.5 | 1 | 2;

/** Formato serializado (type_chart.json): solo se guardan las celdas distintas de 1. */
export interface TypeChartData {
  readonly [attacking: string]: { readonly [defending: string]: TypeMultiplier } | undefined;
}

/** Value object inmutable con la tabla de efectividades. */
export class TypeChart {
  constructor(protected data: TypeChartData) {}

  /** Lo que multiplica el daño un tipo contra otro (0, ½, 1 o 2). */
  multiplier(attacking: PokemonType, defending: PokemonType): TypeMultiplier {
    return this.data[attacking]?.[defending] ?? 1;
  }

  /** La tabla de los combates inversos (GetInverseTypeMultiplier): lo que resistía o era inmune recibe el doble, y al revés. */
  inverse(): TypeChart {
    const flip = (row: Readonly<Record<string, TypeMultiplier>>): Record<string, TypeMultiplier> =>
      Object.fromEntries(Object.entries(row).map(([type, m]) => [type, m === 2 ? 0.5 : m === 1 ? 1 : 2]));
    return new TypeChart(Object.fromEntries(Object.entries(this.data).map(([type, row]) => [type, flip(row ?? {})])));
  }

  /** Efectividad combinada contra uno o dos tipos (0, 0.25, 0.5, 1, 2, 4). */
  effectiveness(attacking: PokemonType, defending: readonly PokemonType[]): number {
    const unique = [...new Set(defending)];
    return unique.reduce<number>((acc, t) => acc * this.multiplier(attacking, t), 1);
  }

  /** La tabla, como sale de los datos. */
  toJSON(): TypeChartData {
    return this.data;
  }
}

/** Una tabla que se puede cambiar por la de otra generación sin que nadie tenga que volver a pedirla. */
export class LiveTypeChart extends TypeChart {
  /** Pasa a ser esa tabla. */
  use(data: TypeChartData): void {
    this.data = data;
  }
}
