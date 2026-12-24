import type { PokemonType } from '../../../pokemon/PokemonType';
import { TypeChart, type TypeMultiplier } from '../../../pokemon/TypeChart';

/** La tabla de tipos de los combates: el motor le dice al empezar cada transición si el combate es inverso. */
export class BattleTypeChart extends TypeChart {
  inverted = false;
  private readonly flipped: TypeChart;

  constructor(chart: TypeChart) {
    super(chart.toJSON());
    this.flipped = chart.inverse();
  }

  override multiplier(attacking: PokemonType, defending: PokemonType): TypeMultiplier {
    return this.inverted ? this.flipped.multiplier(attacking, defending) : super.multiplier(attacking, defending);
  }
}
