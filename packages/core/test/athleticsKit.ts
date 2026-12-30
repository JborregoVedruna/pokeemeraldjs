/** Lo que comparten las pruebas de las competiciones: unas tablas como las del juego, unos equipos y quien pulse los botones. */
import { SeededRandom, type Athlete, type AthleticButton, type AthleticEvent, type AthleticInput, type AthleticSetup, type AthleticsTables, type Point } from '../src/index';

/** Los campos de banderines: cinco banderines, un arbusto y dónde puede salir el siguiente. */
const spots: Point[] = Array.from({ length: 10 }, (_, i) => ({ x: 160 + (i % 5) * 45, y: 130 + Math.floor(i / 5) * 90 }));

/** Las tablas: cada fila, lo que vale cada nivel. */
export const TABLES: AthleticsTables = {
  tables: [
    [[4, 8, 8, 8, 9], [20, 10, 10, 20, 42], [10, 20, 20, 20, 40], [28, 32, 36, 40, 46]],
    [[6, 8, 10, 14, 20], [11, 12, 13, 13, 14], [10, 11, 12, 12, 13], [15, 15, 15, 10, 5], [9, 9, 10, 10, 11]],
    [[5, 10, 13, 16, 22], [30, 40, 50, 60, 70], [20, 24, 28, 30, 35]],
    [[20, 40, 60, 80, 100], [40, 60, 80, 100, 120], [0, 1, 1, 2, 2]],
    [[5, 6, 7, 9, 15], [4, 4, 3, 3, 1], [40, 45, 50, 55, 60], [24, 36, 48, 54, 72]],
    [[0, 9, 10, 11, 13], [50, 30, 20, 15, 10], [4, 6, 8, 9, 12]],
    [[6, 8, 10, 14, 20], [150, 160, 180, 210, 250], [8, 9, 10, 11, 12], [7, 9, 10, 13, 15], [60, 50, 40, 30, 20], [7, 8, 9, 10, 11], [5, 5, 5, 4, 4], [3, 3, 3, 3, 3]],
    [[15, 17, 20, 23, 26], [60, 80, 100, 120, 200], [70, 80, 90, 100, 120], [20, 25, 30, 35, 40], [100, 35, 40, 50, 70], [150, 100, 150, 250, 300]],
    [[16, 14, 12, 11, 10], [10, 11, 12, 14, 16], [6, 4, 3, 2, 0], [3, 2, 2, 2, 1]],
    [[180, 180, 180, 180, 180], [5, 5, 10, 15, 30], [45, 60, 80, 100, 120], [28, 30, 32, 34, 36], [32, 34, 36, 38, 40], [20, 25, 30, 40, 50]],
  ],
  radii: [[1, 2, 4], [8, 10, 14], [8, 14, 18], ...Array.from({ length: 6 }, () => [8, 10, 14]), [8, 14, 18]],
  hurdles: [Array.from({ length: 3 }, (_, lane) => Array.from({ length: 24 }, (_n, i) => 400 + i * 150 + lane * 16))],
  fields: [{ items: spots, blocks: [{ x: 256, y: 200 }, { x: 190, y: 270 }], spots }],
  tracks: [[{ kind: 1, x: 400, y: 60 }, { kind: 2, x: 700, y: 120 }, { kind: 3, x: 900, y: 80 }]],
};

/** Un Pokémon con el mismo nivel en todo. */
export const athlete = (level: number, size = 0): Athlete => ({ stats: [level, level, level, level, level], size, large: size > 1 });
/** Con qué empieza una prueba: el equipo del jugador y tres rivales, con ese nivel cada uno. */
export const setup = (seed: number, mine = 2, theirs = 2): AthleticSetup => ({
  teams: [0, 1, 2, 3].map((team) => [0, 1, 2].map((member) => athlete(team === 0 ? mine : theirs, member))), data: TABLES, random: new SeededRandom(seed),
});

/** No tocar nada. */
export const IDLE: AthleticInput = { pressed: new Set(), held: new Set() };
/** Unos botones pulsados ahora, y otros que ya lo estaban. */
export const press = (...buttons: AthleticButton[]): AthleticInput => ({ pressed: new Set(buttons), held: new Set(buttons) });
/** Unos botones que se dejan pulsados. */
export const hold = (...buttons: AthleticButton[]): AthleticInput => ({ pressed: new Set(), held: new Set(buttons) });

/** Unos cuantos fotogramas con los mismos botones. */
export const run = (event: AthleticEvent, frames: number, input: AthleticInput = IDLE): void => {
  for (let i = 0; i < frames && !event.over; i++) event.step(input);
};

const BUTTONS: readonly AthleticButton[] = ['up', 'down', 'left', 'right', 'a', 'b', 'l', 'r'];
/** Alguien que pulsa a lo loco, siempre igual con la misma semilla. */
export const masher = (seed: number): (() => AthleticInput) => {
  const random = new SeededRandom(seed);
  let held = new Set<AthleticButton>();
  return () => {
    const pressed = new Set<AthleticButton>();
    // De vez en cuando suelta algo o pulsa algo.
    for (const button of BUTTONS) {
      if (held.has(button)) {
        if (random.nextInt(10) === 0) held = new Set([...held].filter((one) => one !== button));
      } else if (random.nextInt(14) === 0) {
        pressed.add(button);
        held = new Set([...held, button]);
      }
    }
    return { pressed, held };
  };
};
