import type { RandomSource } from '../services/RandomSource';

/** Los equipos de una copa, y los Pokémon de cada uno. El equipo 0 es siempre el del jugador. */
export const ATHLETIC_TEAMS = 4;
export const ATHLETIC_MEMBERS = 3;
/** Fotogramas por segundo de las pruebas: van a la mitad que la pantalla. */
export const ATHLETIC_FPS = 30;
/** El orden de las cinco características de un Pokémon en las pruebas; cada una va de 0 a 4. */
export const ATHLETIC_STAT = { power: 0, speed: 1, jump: 2, stamina: 3, skill: 4 } as const;

/** Lo que se cuenta de cada Pokémon: sirve para las primas del final y para las estadísticas. */
export const ATHLETIC_COUNTERS = ['failures', 'jumps', 'points', 'tackles', 'falls', 'dashes', 'switches', 'selfHits'] as const;
export type AthleticCounter = (typeof ATHLETIC_COUNTERS)[number];

/** Un punto o una velocidad. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Hacia dónde mira alguien. */
export type AthleticFacing = 'up' | 'down' | 'left' | 'right';

/** Un Pokémon que compite. */
export interface Athlete {
  /** Sus cinco características, en el orden de `ATHLETIC_STAT`. */
  readonly stats: readonly number[];
  /** Lo grande que es para chocar: 0, 1 o 2. */
  readonly size: number;
  /** Si su dibujo es de los grandes. */
  readonly large: boolean;
}

/** Los botones que mandan en una prueba. */
export type AthleticButton = 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | 'l' | 'r';
/** Lo que hace el jugador en un fotograma: lo que acaba de pulsar y lo que tiene pulsado. */
export interface AthleticInput {
  readonly pressed: ReadonlySet<AthleticButton>;
  readonly held: ReadonlySet<AthleticButton>;
}

/** Los datos de las pruebas que vienen del juego. */
export interface AthleticsTables {
  /** Una tabla por prueba, en el orden de las pruebas: cada fila, lo que vale cada nivel de una característica. */
  readonly tables: readonly (readonly (readonly number[])[])[];
  /** El radio de choque de cada tamaño, por prueba. */
  readonly radii: readonly (readonly number[])[];
  /** Los recorridos de vallas: por calle, a qué distancia está cada una. */
  readonly hurdles: readonly (readonly (readonly number[])[])[];
  /** Los campos de banderines. */
  readonly fields: readonly { readonly items: readonly Point[]; readonly blocks: readonly Point[]; readonly spots: readonly Point[] }[];
  /** Las pistas de la carrera de relevos: 1, muro grande; 2, muro; 3, terreno que frena. */
  readonly tracks: readonly (readonly { readonly kind: number; readonly x: number; readonly y: number }[])[];
}

/** Con qué empieza una prueba. */
export interface AthleticSetup {
  readonly teams: readonly (readonly Athlete[])[];
  readonly data: AthleticsTables;
  readonly random: RandomSource;
}

/** Un Pokémon en pantalla. `mark` es la señal que lleva encima. */
export interface AthleticActor {
  readonly team: number;
  readonly member: number;
  readonly x: number;
  readonly y: number;
  /** Lo que está levantado del suelo. */
  readonly lift: number;
  readonly facing: AthleticFacing;
  readonly mark?: AthleticMark;
  /** Es al que mueve el jugador. */
  readonly chosen?: boolean;
  /** Se ve aplastado, más pequeño o más grande. */
  readonly scale?: number;
}
export type AthleticMark = 'tired' | 'spent' | 'stunned' | 'boost' | 'top' | 'charge' | 'full';

/** Otra cosa que se ve en el campo. */
export interface AthleticThing {
  readonly kind: string;
  readonly x: number;
  readonly y: number;
  readonly lift?: number;
  readonly frame?: number;
}

/** Lo que hay que pintar en un fotograma. */
export interface AthleticView {
  /** El punto del campo que queda arriba a la izquierda de la pantalla de 256 × 192. */
  readonly camera: Point;
  /** Las calles que corren cada una a su paso: lo que han avanzado. */
  readonly lanes?: readonly number[];
  readonly actors: readonly AthleticActor[];
  readonly things: readonly AthleticThing[];
  /** Lo que queda (o lo que va) de cada barra: 0 a 1. */
  readonly gauges: readonly { readonly kind: 'stamina' | 'power'; readonly member: number; readonly value: number }[];
}

/** Un equipo vacío de contadores. */
const noCounts = (): Record<AthleticCounter, number> => ({ failures: 0, jumps: 0, points: 0, tackles: 0, falls: 0, dashes: 0, switches: 0, selfHits: 0 });

/** Una prueba en marcha. Cada `step` es un fotograma de los treinta por segundo. */
export abstract class AthleticEvent {
  /** Los contadores de cada Pokémon, por equipo. */
  readonly counts: readonly (readonly Record<AthleticCounter, number>[])[];
  /** Lo que ha sonado desde la última vez que se miró. */
  readonly sounds: string[] = [];
  /** Los fotogramas que lleva. */
  protected frame = 0;
  /** Los botones que ha pulsado el jugador. */
  presses = 0;

  constructor(protected readonly setup: AthleticSetup, protected readonly index: number, protected readonly duration: number) {
    this.counts = setup.teams.map((team) => team.map(noCounts));
  }

  /** Lo que queda para acabar, en fotogramas; en una carrera, lo que va. */
  get clock(): number {
    return Math.max(0, this.duration - this.frame);
  }

  /** Si la prueba ha terminado. */
  get over(): boolean {
    return this.frame >= this.duration;
  }

  /** Un fotograma de la prueba. */
  step(input: AthleticInput): void {
    if (this.over) return;
    this.frame++;
    this.presses += input.pressed.size;
    this.play(input);
  }

  /** El resultado de cada equipo, tal como lo mide la prueba. */
  abstract scores(): number[];
  /** Lo que se ve ahora. */
  abstract view(): AthleticView;
  /** Lo que pasa en un fotograma. */
  protected abstract play(input: AthleticInput): void;

  /** Apunta algo que ha hecho un Pokémon. */
  protected count(team: number, member: number, counter: AthleticCounter, amount = 1): void {
    const row = this.counts[team]?.[member];
    if (row) row[counter] += amount;
  }

  /** Hace sonar algo; solo lo del jugador, si se dice de qué equipo es. */
  protected sound(name: string, team = 0): void {
    if (team === 0) this.sounds.push(name);
  }

  /** El Pokémon de un equipo. */
  protected athlete(team: number, member: number): Athlete {
    return this.setup.teams[team]?.[member] ?? { stats: [0, 0, 0, 0, 0], size: 0, large: false };
  }

  /** Lo que vale una fila de la tabla de la prueba para una característica de un Pokémon. */
  protected value(team: number, member: number, row: number, stat: keyof typeof ATHLETIC_STAT): number {
    return this.setup.data.tables[this.index]?.[row]?.[this.athlete(team, member).stats[ATHLETIC_STAT[stat]] ?? 0] ?? 0;
  }

  /** El radio con el que choca un Pokémon. */
  protected radius(team: number, member: number): number {
    return this.setup.data.radii[this.index]?.[this.athlete(team, member).size] ?? 8;
  }

  /** Un número de 0 a `sides` − 1. */
  protected roll(sides: number): number {
    return this.setup.random.nextInt(sides);
  }

  /** Uno cualquiera de una lista. */
  protected pick<T>(list: readonly T[]): T | undefined {
    return list.length > 0 ? list[this.roll(list.length)] : undefined;
  }
}

/** La longitud de un vector. */
export const length = ({ x, y }: Point): number => Math.hypot(x, y);
/** La distancia entre dos puntos. */
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
/** El mismo vector con otra longitud; el nulo se queda como está. */
export const withLength = (vector: Point, size: number): Point => {
  const now = length(vector);
  return now === 0 ? { x: 0, y: 0 } : { x: (vector.x / now) * size, y: (vector.y / now) * size };
};
/** Un vector que no pasa de esa longitud. */
export const limited = (vector: Point, most: number): Point => (length(vector) > most ? withLength(vector, most) : vector);
/** Un vector al que el suelo le quita `drag` de longitud. */
export const slowed = (vector: Point, drag: number): Point => withLength(vector, Math.max(0, length(vector) - drag));
/** La suma de dos vectores. */
export const plus = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
/** Un número metido entre dos límites. */
export const between = (value: number, least: number, most: number): number => Math.max(least, Math.min(most, value));

/** Hacia dónde mira quien va en esa dirección; si está quieto, `before`. */
export const facingOf = ({ x, y }: Point, before: AthleticFacing): AthleticFacing => {
  if (x === 0 && y === 0) return before;
  if (Math.abs(x) >= Math.abs(y)) return x < 0 ? 'left' : 'right';
  return y < 0 ? 'up' : 'down';
};

/** La dirección de la cruceta, de longitud uno; el nulo si no se pulsa. */
export const pad = (buttons: ReadonlySet<AthleticButton>): Point =>
  withLength({ x: (buttons.has('right') ? 1 : 0) - (buttons.has('left') ? 1 : 0), y: (buttons.has('down') ? 1 : 0) - (buttons.has('up') ? 1 : 0) }, 1);

/** Un rectángulo con el que se choca, por su centro y la mitad de su lado. */
export interface Box extends Point {
  readonly half: number;
}

/** Alguien redondo que se mueve contra un rectángulo: lo saca y le da la vuelta a lo que llevaba hacia dentro, por `bounce`. Nada si no se tocan. */
export const bounceOffBox = (position: Point, velocity: Point, radius: number, box: Box, bounce: number): { position: Point; velocity: Point } | null => {
  // El punto del rectángulo más cercano a él.
  const near = { x: between(position.x, box.x - box.half, box.x + box.half), y: between(position.y, box.y - box.half, box.y + box.half) };
  const away = { x: position.x - near.x, y: position.y - near.y };
  if (length(away) >= radius) return null;
  // Si está dentro del todo, sale por el lado que le quede más cerca.
  const inside = away.x === 0 && away.y === 0;
  const off = { x: position.x - box.x, y: position.y - box.y };
  const side = inside ? (Math.abs(off.x) >= Math.abs(off.y) ? { x: off.x < 0 ? -1 : 1, y: 0 } : { x: 0, y: off.y < 0 ? -1 : 1 }) : withLength(away, 1);
  const edge = inside ? { x: side.x === 0 ? position.x : box.x + side.x * box.half, y: side.y === 0 ? position.y : box.y + side.y * box.half } : near;
  // Solo rebota lo que iba contra él.
  /** Lo que queda de la velocidad en un eje. */
  const turned = (speed: number, normal: number): number => (speed * normal < 0 ? -speed * bounce : speed);
  return { position: { x: edge.x + side.x * radius, y: edge.y + side.y * radius }, velocity: { x: turned(velocity.x, side.x), y: turned(velocity.y, side.y) } };
};
