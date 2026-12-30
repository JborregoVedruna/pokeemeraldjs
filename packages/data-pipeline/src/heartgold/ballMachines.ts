/** Las máquinas donde se ponen las Poké Balls: la de los Centros Pokémon (field/map_prop_anims.c) y la del Salón de la Fama (field/field_move_effects.c). */
import type { BallMachine, BallMachineMonitor } from '@pokejs/core';
import type { Frame } from './frame';
import { HALL_EFFECT, HEAL_EFFECT } from './ids';
import { LAND_SIZE, UNITS, groundUnder, onWall } from './land';
import type { MachineSheet } from './machines';
import type { Place } from './matrix';
import { HEALING, drawProp, propAnimations, propSheet } from './props';
import { texturesOf } from './textures';
import type { HeartGoldWorld } from './world';

/** Cuánto sube en pantalla cada unidad de altura (como en scenery.ts). */
const RISE = 0.75;
/** Los adornos de dentro de los edificios. */
const PROPS = 'a/1/4/8';
/** Cada dibujo de la pantalla de la máquina dura cuatro fotogramas, y el primero empieza en el 1. */
const SCREEN = { hold: 4, from: 1, count: 18 } as const;
/** Dónde va cada bola sobre la máquina (`gHealingMachineBallOffsets` y `gHallOfFameBallOffsets`, que son iguales): a los lados, hacia arriba y hacia delante. */
const BALLS = [-4.5, 0, 4.5].flatMap((z) => [-4.5, 4.5].map((x) => ({ x, y: 12, z })));

/** Una máquina: en qué adorno se ponen las bolas, en cuál está su pantalla (si tiene) y cada cuántos fotogramas se pone una. */
interface MachineKind {
  readonly tray: number;
  readonly screen?: number;
  readonly pace: number;
}

/** Las dos máquinas, por el nombre de su efecto: la bandeja y la pantalla de la pared del Centro Pokémon (0x24 y 0x25), y el pedestal del Salón (`BUILD_MODEL_YO_H02`). */
const MACHINES: Readonly<Record<string, MachineKind>> = {
  [HEAL_EFFECT]: { tray: HEALING.tray, screen: HEALING.screen, pace: 13 },
  [HALL_EFFECT]: { tray: 0x26, pace: 16 },
};

/** En qué punto de cada mapa está ese adorno, ya subido lo que levanta del suelo. */
const placesOf = (world: HeartGoldWorld, prop: number, frameOf: (place: Place) => Frame): Record<string, readonly [number, number]> => {
  const out: Record<string, readonly [number, number]> = {};
  for (const place of world.places.values()) {
    const matrix = world.matrix(place.matrix);
    // Al aire libre no hay ninguna: allí esos números son de otros adornos.
    const area = Number(world.byNumber.get(place.header)?.fields['areaDataBank'] ?? 0);
    if (matrix.headers || world.source.narc('a/0/4/2')[area]?.[6] !== 0) continue;
    matrix.lands.forEach((number, i) => {
      const land = world.land(number);
      const found = land.buildings.find((b) => b.id === prop);
      if (!found) return;
      const [x, y] = found.at;
      // La pantalla, donde se ve en su pared (como en scenery.ts).
      const wall = prop === HEALING.screen ? onWall(land.plates, ...found.at) : null;
      const z = wall?.z ?? found.at[2];
      const frame = frameOf(place);
      // Cada trozo se mide desde su centro.
      const [left, top] = [i % matrix.width, Math.floor(i / matrix.width)].map((n) => (n * LAND_SIZE + LAND_SIZE / 2) * UNITS) as [number, number];
      const height = y - (wall?.ground ?? groundUnder(land.plates, x, y, z) ?? y);
      out[place.name] = [Math.round(left + x - frame.x * UNITS), Math.round(top + z - height * RISE - frame.z * UNITS)];
    });
  }
  return out;
};

/** La pantalla que se enciende al curar, con su sitio en cada mapa. Su lámina se añade a `sheets`. */
const screenOf = (world: HeartGoldWorld, prop: number, frameOf: (place: Place) => Frame, sheets: MachineSheet[]): BallMachineMonitor[] => {
  const file = world.source.narc(PROPS)[prop];
  const set = file ? texturesOf(file) : null;
  if (!file || !set) return [];
  // Un dibujo cada cuatro fotogramas de su animación.
  const animations = propAnimations(world.source, prop);
  const drawings = Array.from({ length: SCREEN.count }, (_, i) => drawProp(file, set, RISE, { animations, frame: SCREEN.from + i * SCREEN.hold }));
  if (!drawings.some((d) => d)) return [];
  const { sheet, ...box } = propSheet(drawings);
  const image = 'machines/healing_screen.png';
  sheets.push({ path: image, ...sheet });
  return [{ image, frameWidth: box.width, frameHeight: box.height, places: placesOf(world, prop, frameOf), x: box.x + box.width / 2, y: box.y + box.height / 2, mode: 'sequence', frames: drawings.map((_, i) => i), hold: SCREEN.hold }];
};

/** Las máquinas de `GameConfig.field.ballMachines` y la lámina de la pantalla que se enciende. */
export const ballMachines = (world: HeartGoldWorld, frameOf: (place: Place) => Frame): { readonly machines: Readonly<Record<string, BallMachine>>; readonly sheets: readonly MachineSheet[] } => {
  const sheets: MachineSheet[] = [];
  const machines = Object.entries(MACHINES).flatMap(([effect, { tray, screen, pace }]): [string, BallMachine][] => {
    const places = placesOf(world, tray, frameOf);
    if (Object.keys(places).length === 0) return [];
    return [[effect, {
      firstBall: [0, 0], offsets: BALLS.map(({ x, y, z }) => [Math.round(x), Math.round(z - y * RISE)] as const), pace, places,
      monitors: screen === undefined ? [] : screenOf(world, screen, frameOf, sheets),
      // Solo se cura, y suena la sintonía, donde hay pantalla.
      fanfare: screen !== undefined, countEggs: false, ballSound: 'seq_se_dp_bowa',
    }]];
  });
  return { machines: Object.fromEntries(machines), sheets };
};
