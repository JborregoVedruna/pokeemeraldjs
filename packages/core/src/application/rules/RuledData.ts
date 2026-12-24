import { describedWith } from '../../domain/config/Described';
import type { FeatureConfig } from '../../domain/config/Features';
import { NO_GENERATIONS, changesFor, patchedAll, type GenerationData } from '../../domain/config/Generations';
import { GAME_RULES, featuresWithRules, type RuleChoice } from '../../domain/config/RuleChoice';
import type { Ability, AbilityId } from '../../domain/pokemon/Ability';
import { moveWith, type Move, type MoveId } from '../../domain/pokemon/Move';
import { LiveTypeChart, type TypeChartData } from '../../domain/pokemon/TypeChart';

/** Los datos del juego que cambian con las reglas, tal como los ha dejado el extractor. */
export interface RuledSource {
  readonly moves: ReadonlyMap<MoveId, Move>;
  readonly abilities: ReadonlyMap<AbilityId, Ability>;
  readonly typeChart: TypeChartData;
  /** Las funciones con las que se extrajeron esos datos (las de game_config.json). */
  readonly own: FeatureConfig;
  /** Las que se usan (las de arriba, más las que se cambian en desarrollo). */
  readonly features: FeatureConfig;
  readonly generations?: GenerationData;
}

/**
 * Los movimientos, las habilidades, la tabla de tipos y las funciones con las reglas de combate que haya elegido el jugador. Todos
 * los que los usan (el motor de combate, la IA, los menús) guardan estas mismas instancias: al elegir otras reglas se cambian por
 * dentro, así que valen para todos sin volver a cargar nada.
 */
export class RuledData {
  readonly moves = new Map<MoveId, Move>();
  readonly abilities = new Map<AbilityId, Ability>();
  readonly typeChart: LiveTypeChart;
  readonly features: FeatureConfig = {};

  constructor(private readonly source: RuledSource) {
    this.typeChart = new LiveTypeChart(source.typeChart);
    this.choose(GAME_RULES);
  }

  /** Pone las reglas elegidas. Solo se debe llamar fuera de un combate. */
  choose(choice: RuleChoice): void {
    const { own, generations = NO_GENERATIONS } = this.source;
    const features = featuresWithRules(this.source.features, choice);
    for (const id of Object.keys(this.features)) delete (this.features as Record<string, unknown>)[id];
    Object.assign(this.features, features);
    for (const [id, move] of patchedAll(this.source.moves, changesFor(generations.moves, features, own))) this.moves.set(id, moveWith(move, features));
    for (const [id, ability] of patchedAll(this.source.abilities, changesFor(generations.abilities, features, own))) this.abilities.set(id, describedWith(ability, features));
    this.typeChart.use(changesFor(generations.typeChart, features, own)[0] ?? this.source.typeChart);
  }
}
