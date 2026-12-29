import type { Direction } from './Direction';
import { Collision } from './TileBehavior';
import type { MapTile } from './WorldMap';

/** Unos dibujos de la lámina de una máquina, por su número, y cuántos fotogramas dura cada uno. */
export interface MachineClip {
  readonly drawings: readonly number[];
  readonly ticks: number;
}

/** Un viaje: lo que pasa al pisar cierta casilla con la máquina en ese sitio. */
export interface MachineRide {
  /** La casilla que se pisa. */
  readonly at: readonly [x: number, y: number];
  /** Solo si esa variable vale eso (un interruptor, por ejemplo). */
  readonly when?: { readonly variable: string; readonly value: number };
  /** En qué sitio se queda. */
  readonly to: number;
  /** El paso que se da para subirse, antes de salir, y el que se da para bajarse al llegar. */
  readonly board?: Direction;
  readonly leave?: Direction;
  /** Por dónde va, en puntos desde donde estaba, y cuántos puntos avanza por fotograma. */
  readonly path?: readonly (readonly [x: number, y: number])[];
  readonly speed?: number;
  /** Los dibujos que pasan mientras tanto: una vez y, si se mueve, dando vueltas hasta que llega. */
  readonly clip?: MachineClip;
  /** Lo que tiembla la cámara: cuántas sacudidas, mientras va (`during`) o al llegar. */
  readonly shake?: { readonly times: number; readonly during?: boolean };
  /** Lo que suena al salir, y al llegar. */
  readonly sound?: string;
  readonly thud?: string;
}

/** Uno de los sitios en los que puede estar una máquina. */
export interface MachinePlace {
  /** La esquina de arriba a la izquierda de su dibujo, en puntos del mapa. */
  readonly x: number;
  readonly y: number;
  /** Lo que se ve; si tiene varios dibujos, dan vueltas. Sin ello, no se ve nada. */
  readonly clip?: MachineClip;
  /** Las casillas que se pueden pisar porque está ahí, y las que cierra. */
  readonly opens?: readonly (readonly [x: number, y: number])[];
  readonly closes?: readonly (readonly [x: number, y: number])[];
  readonly rides?: readonly MachineRide[];
  /** Lo que se ve y suena al ponerse en este sitio, si lo cambia un guion. */
  readonly arrive?: { readonly clip?: MachineClip; readonly sound?: string };
}

/** Algo grande del mapa que cambia de sitio o de forma: una plataforma, una verja, una cascada que se corta… */
export interface MapMachine {
  /** La variable que dice en qué sitio está (su número en `places`). */
  readonly variable: string;
  /** Su lámina (en `assets/`) y lo que mide cada dibujo. */
  readonly image: string;
  readonly width: number;
  readonly height: number;
  /** Si tapa a quien está detrás: hasta qué altura del dibujo llega el suelo. Sin ello, se anda por encima. */
  readonly foot?: number;
  readonly places: readonly MachinePlace[];
}

/** Un destello en una casilla: al chocar con ella (un muro que no se veía) o al pisarla. */
export interface TileFlash {
  readonly x: number;
  readonly y: number;
  readonly on: 'bump' | 'step';
  /** Cuál de los clips, y dónde cae la esquina de su dibujo, en puntos del mapa. */
  readonly clip: number;
  readonly left: number;
  readonly top: number;
}

/** Los destellos de un mapa, con su lámina. */
export interface TileFlashes {
  readonly image: string;
  readonly width: number;
  readonly height: number;
  readonly clips: readonly MachineClip[];
  readonly cells: readonly TileFlash[];
  /** Lo que suena al chocar, en vez del golpe de siempre. */
  readonly bumpSound?: string;
}

/** Lo que vale cada variable del juego. */
type Vars = (variable: string) => number;

/** En qué sitio está ahora una máquina. */
export const machinePlace = (machine: MapMachine, value: Vars): MachinePlace | undefined => machine.places[value(machine.variable)];

/** Las casillas de un mapa con lo que abren y cierran sus máquinas. */
export const tilesWithMachines = (tiles: readonly MapTile[], width: number, machines: readonly MapMachine[], value: Vars): MapTile[] => {
  const out = [...tiles];
  /** Deja o quita el paso en unas casillas. */
  const put = (cells: MachinePlace['opens'], collision: Collision): void => {
    for (const [x, y] of cells ?? []) {
      const tile = out[y * width + x];
      // Una casilla que se abre necesita estar a la altura del suelo: las cerradas no tienen ninguna.
      if (tile) out[y * width + x] = { ...tile, collision, elevation: collision === Collision.Passable && tile.elevation === 0 ? 3 : tile.elevation };
    }
  };
  // Primero lo que cierran todas y después lo que abren: encima de una plataforma se puede estar aunque otra cierre ese sitio.
  const places = machines.map((machine) => machinePlace(machine, value));
  for (const place of places) put(place?.closes, Collision.Blocked);
  for (const place of places) put(place?.opens, Collision.Passable);
  return out;
};

/** El viaje que empieza al pisar esa casilla, y de qué máquina es (su número). */
export const rideAt = (machines: readonly MapMachine[], at: { readonly x: number; readonly y: number }, value: Vars): { readonly machine: number; readonly ride: MachineRide } | null => {
  for (const [machine, one] of machines.entries()) {
    const ride = machinePlace(one, value)?.rides?.find((r) => r.at[0] === at.x && r.at[1] === at.y && (!r.when || value(r.when.variable) === r.when.value));
    if (ride) return { machine, ride };
  }
  return null;
};

/** Todos los puntos por los que pasa un viaje, uno por fotograma. */
export const ridePath = ({ path = [], speed = 1 }: MachineRide): readonly (readonly [x: number, y: number])[] => {
  const out: [number, number][] = [];
  let [x, y] = [0, 0];
  for (const [toX, toY] of path) {
    // Cada tramo, en línea recta y siempre a la misma velocidad.
    const steps = Math.max(1, Math.ceil(Math.hypot(toX - x, toY - y) / speed));
    for (let i = 1; i <= steps; i++) out.push([x + ((toX - x) * i) / steps, y + ((toY - y) * i) / steps]);
    [x, y] = [toX, toY];
  }
  return out;
};
