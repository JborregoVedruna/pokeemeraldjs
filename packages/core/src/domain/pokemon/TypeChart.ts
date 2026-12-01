import type { PokemonType } from './PokemonType';

/** Multiplicadores posibles para un único tipo defensor. */
export type TypeMultiplier = 0 | 0.5 | 1 | 2;

/** Formato serializado (type_chart.json): solo se guardan las celdas distintas de 1. */
export interface TypeChartData {
  readonly [attacking: string]: { readonly [defending: string]: TypeMultiplier } | undefined;
}

/** Value object inmutable con la tabla de efectividades. */
export class TypeChart {
  constructor(private readonly data: TypeChartData) {}

  multiplier(attacking: PokemonType, defending: PokemonType): TypeMultiplier {
    return this.data[attacking]?.[defending] ?? 1;
  }

  /** Efectividad combinada contra uno o dos tipos (0, 0.25, 0.5, 1, 2, 4). */
  effectiveness(attacking: PokemonType, defending: readonly PokemonType[]): number {
    const unique = [...new Set(defending)];
    return unique.reduce<number>((acc, t) => acc * this.multiplier(attacking, t), 1);
  }

  toJSON(): TypeChartData {
    return this.data;
  }
}
