/** Lo que las competiciones de Pokémon piden a la pantalla (`IScriptPresenterPort.athletics`). */
import type { AthleticEvent } from '../../../domain/athletics/AthleticEvent';
import type { PokemonData } from '../../../domain/pokemon/PokemonInstance';

/** Un Pokémon de un equipo, con lo que hace falta para dibujarlo en el campo. */
export interface AthleticMonView {
  readonly species: string;
  readonly name: string;
  readonly female: boolean;
  readonly shiny: boolean;
}

/** Un equipo: quién lo lleva, su dibujo del mapa (`null`, el del jugador) y sus tres Pokémon. */
export interface AthleticTeamView {
  readonly name: string;
  readonly picture: string | null;
  readonly mons: readonly AthleticMonView[];
}

/** Lo que se dice en el estadio: el texto, y si toca, los puntos que ya se ven y a quién se mira. */
export interface AthleticStageLine {
  readonly text: string;
  readonly totals?: readonly number[];
  readonly team?: number;
  /** El equipo que ha ganado: lo celebra. */
  readonly winner?: number;
}

/** Un renglón de un registro: qué es, cuánto, con qué equipo y sus medallas o su trofeo. */
export interface AthleticRow {
  readonly label: string;
  readonly value?: string;
  readonly team?: readonly string[];
  /** Un bit por copa ganada. */
  readonly medals?: number;
  /** 1, el trofeo de plata; 2, el de oro. */
  readonly trophy?: number;
}

/** Cada pantalla, por su clase. */
export type AthleticsScreen =
  /** Elegir a los tres que compiten: devuelve sus puestos en la lista, o `null` si se deja. `focus`: la característica de la copa, en el orden de `ATHLETIC_STAT`. */
  | { readonly kind: 'pick'; readonly title: string; readonly focus: number; readonly medal: number; readonly mons: readonly { readonly mon: PokemonData; readonly stats: readonly number[]; readonly medals: number }[] }
  /** La presentación y la ceremonia, en el estadio. */
  | { readonly kind: 'stage'; readonly teams: readonly AthleticTeamView[]; readonly lines: readonly AthleticStageLine[] }
  /** El cartel de una prueba: cómo se llama, dónde es, qué hay que hacer y el récord. */
  | { readonly kind: 'card'; readonly event: number; readonly round: number; readonly name: string; readonly place: string; readonly rules: string; readonly about: string; readonly needs: string; readonly best: string | null }
  /** La prueba: la pantalla la hace avanzar y la pinta hasta que acaba. */
  | { readonly kind: 'event'; readonly index: number; readonly event: AthleticEvent; readonly teams: readonly AthleticTeamView[]; readonly sounds: Readonly<Record<string, string>>; /** Cómo se cuentan los resultados. */ readonly units: 'time' | 'laps' | 'count' }
  /** Los resultados de una prueba, y lo que se dice de ellos. */
  | { readonly kind: 'results'; readonly name: string; readonly teams: readonly AthleticTeamView[]; readonly rows: readonly { readonly place: number; readonly score: string; readonly points: number; readonly total: number }[]; readonly lines: readonly string[] }
  /** Una lista de récords, medallas o trofeos. */
  | { readonly kind: 'table'; readonly title: string; readonly rows: readonly AthleticRow[] };
