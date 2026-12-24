import type { PokemonType } from '../../../pokemon/PokemonType';
import { TypeChart, type TypeMultiplier } from '../../../pokemon/TypeChart';

/** La tabla de tipos de los combates: el motor le dice al empezar cada transición si el combate es inverso. */
export class BattleTypeChart extends TypeChart {
  inverted = false;
  private flipped: TypeChart | null = null;

  /** `chart`: la tabla del juego, que puede cambiar con las reglas que elija el jugador. */
  constructor(private readonly chart: TypeChart) {
    super(chart.toJSON());
  }

  /** La efectividad con las reglas de este combate; del revés si es un combate inverso. */
  override multiplier(attacking: PokemonType, defending: PokemonType): TypeMultiplier {
    if (this.data !== this.chart.toJSON()) {
      this.data = this.chart.toJSON();
      this.flipped = null;
    }
    return this.inverted ? (this.flipped ??= this.chart.inverse()).multiplier(attacking, defending) : super.multiplier(attacking, defending);
  }
}
