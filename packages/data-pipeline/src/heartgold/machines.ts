/** Los mecanismos de los gimnasios (field/gymmick/*.c): plataformas, arañas, verjas y cascada, y los muros y flechas que se encienden. */
import type { MachineClip, MachinePlace, MachineRide, MapMachine, TileFlashes } from '@pokejs/core';
import type { Frame } from './frame';
import { MACHINE_VARS } from './ids';
import { LAND_SIZE, UNITS, groundUnder } from './land';
import type { Place } from './matrix';
import { PLATFORMS, platformStates, type PlatformState } from './platforms';
import { drawProp, propAnimations, propSheet, type PropDrawing, type PropPose } from './props';
import { readAnimations } from './scene3d';
import { texturesOf } from './textures';
import type { HeartGoldWorld } from './world';

/** Cuánto sube en pantalla cada unidad de altura (como en scenery.ts). */
const RISE = 0.75;
/** Dónde están los adornos de dentro, los muros invisibles de Fucsia y las flechas de Verde. */
const [PROPS, WALLS, ARROWS] = ['a/1/4/8', 'a/2/4/6', 'a/2/5/5'] as const;

/** Una lámina para escribir. */
export interface MachineSheet {
  readonly path: string;
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

/** Lo que lleva un mapa: sus máquinas, sus destellos y las láminas de unas y otros. */
export interface MapMachines {
  readonly machines: readonly MapMachine[];
  readonly flashes?: TileFlashes;
  readonly sheets: readonly MachineSheet[];
}

/** Un punto del mapa, en casillas. */
type Cell = readonly [x: number, y: number];

/** Unos fotogramas repartidos por una animación: `count` dibujos, uno cada `step`. */
const spread = (count: number, step: number, from = 0): number[] => Array.from({ length: count }, (_, i) => from + i * step);
/** Los números de `from` a `to`, los dos incluidos. */
const range = (from: number, to: number): number[] => spread(to - from + 1, 1, from);

/** Junta las piezas de un mapa: pinta los adornos y guarda sus láminas. */
class Workshop {
  readonly sheets: MachineSheet[] = [];

  constructor(readonly world: HeartGoldWorld, readonly place: Place, readonly frame: Frame) {}

  /** De las casillas de la matriz a las del mapa. */
  cell(x: number, z: number): Cell {
    return [x - this.frame.x, z - this.frame.z];
  }

  /** De los puntos de la matriz a los del mapa. */
  point(x: number, z: number): readonly [number, number] {
    return [x - this.frame.x * UNITS, z - this.frame.z * UNITS];
  }

  /** Dónde se ve cada adorno de esa clase que hay en el mapa, ya subido lo que levanta del suelo. */
  spots(id: number): (readonly [number, number])[] {
    const matrix = this.world.matrix(this.place.matrix);
    return matrix.lands.flatMap((number, i) => {
      const land = this.world.land(number);
      const [ox, oz] = [(i % matrix.width) * LAND_SIZE * UNITS + (LAND_SIZE * UNITS) / 2, Math.floor(i / matrix.width) * LAND_SIZE * UNITS + (LAND_SIZE * UNITS) / 2];
      return land.buildings.filter((b) => b.id === id).map(({ at: [x, y, z] }) => {
        const height = y - (groundUnder(land.plates, x, y, z) ?? y);
        return this.point(ox + x, oz + z - height * RISE);
      });
    });
  }

  /** Pinta un modelo en varias posturas y guarda la lámina. */
  sheet(name: string, file: Buffer, poses: readonly PropPose[]): Omit<ReturnType<typeof propSheet>, 'sheet'> & { readonly image: string } {
    const set = texturesOf(file);
    if (!set) throw new Error(`${name}: el adorno no lleva texturas`);
    return this.pack(name, poses.map((pose) => drawProp(file, set, RISE, pose)));
  }

  /** Guarda en una lámina unos dibujos ya pintados. */
  pack(name: string, drawings: readonly (PropDrawing | null)[]): Omit<ReturnType<typeof propSheet>, 'sheet'> & { readonly image: string } {
    const { sheet, ...box } = propSheet(drawings);
    const image = `machines/${name}.png`;
    this.sheets.push({ path: image, ...sheet });
    return { ...box, image };
  }

  /** El fichero de un adorno. */
  prop(id: number): Buffer {
    const file = this.world.source.narc(PROPS)[id];
    if (!file) throw new Error(`no está el adorno ${id}`);
    return file;
  }

  /** Sus animaciones. */
  animations(id: number): Buffer[] {
    return propAnimations(this.world.source, id);
  }
}

/** Un dibujo quieto. */
const still = (drawing: number): MachineClip => ({ drawings: [drawing], ticks: 1 });

/** Pegaso (violet.c): el ascensor. Abajo no se llega al piso de arriba, y arriba no se vuelve al de abajo. */
const violet = (shop: Workshop): MapMachine[] => {
  // De la columna que lo sostiene solo se ve la plataforma: es lo que mide en el suelo, tres casillas.
  const whole = drawProp(shop.prop(111), texturesOf(shop.prop(111)) ?? fail('111'), RISE);
  const top = whole && { ...whole, height: 48, rgba: whole.rgba.subarray(0, whole.width * 48 * 4) };
  const { x, y, width, height, image } = shop.pack('violet_lift', [top]);
  const [left, high] = shop.point(0xf8 + x, 0x148 + y);
  const [cx, cy] = shop.cell(15, 20);
  /** Una fila de casillas a los lados del centro. */
  const row = (dy: number, from: number, to: number): Cell[] => range(from, to).map((dx) => [cx + dx, cy + dy]);
  // 464 unidades a 16 por fotograma: 29 fotogramas, y el golpe al parar.
  const ride: Omit<MachineRide, 'to'> = { at: [cx, cy], shake: { times: 15, during: true }, sound: 'seq_se_dp_elebeta', thud: 'seq_se_dp_ki_gasyan' };
  const place = { x: left, y: high, clip: still(0) };
  return [{
    variable: MACHINE_VARS.lift, image, width, height,
    places: [
      { ...place, closes: row(-2, -6, 6), rides: [{ ...ride, to: 1 }] },
      { ...place, closes: [...row(-1, -7, -2), ...row(-1, 2, 7), ...[0, 1].flatMap((dy) => [...row(dy, -2, -2), ...row(dy, 2, 2)]), ...row(2, -1, 1)], rides: [{ ...ride, to: 0 }] },
    ],
  }];
};

/** Las doce paradas de las arañas de Azalea (sSpinarakInitialPositions) y sus caminos, por las paradas que unen. */
const STOPS: readonly Cell[] = [[3, 31], [9, 31], [15, 31], [3, 24], [9, 24], [15, 24], [3, 16], [9, 16], [15, 16], [3, 9], [9, 9], [15, 9]];
const ROUTES = {
  '0-4': [[3, 31], [3, 29], [9, 29], [9, 27], [15, 28], [15, 25], [9, 25], [9, 24]],
  '1-5': [[9, 31], [9, 29], [3, 29], [3, 27], [9, 26], [9, 25], [15, 25], [15, 24]],
  '2-3': [[15, 31], [15, 28], [9, 27], [9, 26], [3, 27], [3, 24]],
  '6-9': [[3, 16], [3, 12], [9, 13], [9, 10], [3, 10], [3, 9]],
  '6-10': [[3, 16], [3, 12], [9, 13], [9, 9]],
  '7-9': [[9, 16], [9, 14], [15, 14], [15, 11], [9, 12], [9, 10], [3, 10], [3, 9]],
  '7-11': [[9, 16], [9, 14], [15, 14], [15, 9]],
  '7-10': [[9, 16], [9, 14], [15, 14], [15, 11], [9, 12], [9, 9]],
} as const satisfies Readonly<Record<string, readonly Cell[]>>;
/** Con qué interruptores (0 a 3) va cada camino; los de abajo, con cualquiera. */
const OPEN: Readonly<Record<keyof typeof ROUTES, readonly number[]>> = { '0-4': [0, 1, 2, 3], '1-5': [0, 1, 2, 3], '2-3': [0, 1, 2, 3], '6-9': [1], '6-10': [3], '7-9': [0], '7-11': [1, 3], '7-10': [2] };

/** Los viajes de una araña que está en la parada `stop`. */
const spinarakRides = (shop: Workshop, stop: number, legs: MachineClip): MachineRide[] => (Object.keys(ROUTES) as (keyof typeof ROUTES)[]).flatMap((key) => {
  const [a, b] = key.split('-').map(Number) as [number, number];
  if (a !== stop && b !== stop) return [];
  // Del revés, el mismo camino al contrario. Subiendo se monta una casilla por debajo de la parada, y bajando, en ella.
  const back = b === stop;
  const nodes: readonly Cell[] = back ? [...ROUTES[key]].reverse() : ROUTES[key];
  const [x0, z0] = nodes[0] as Cell;
  const path = nodes.slice(1).map(([x, z]) => [(x - x0) * UNITS, (z - z0) * UNITS] as const);
  const step = back ? 'down' as const : 'up' as const;
  return OPEN[key].map((value): MachineRide => ({
    at: shop.cell(x0, back ? z0 : z0 + 1), when: { variable: MACHINE_VARS.webs, value }, to: back ? a : b, board: step, leave: step, path, speed: 2,
    clip: legs, sound: 'seq_se_gs_itomaru_robo', shake: { times: 4 },
  }));
});

/** Azalea (azalea.c): las cuatro arañas, y las cuerdas y palancas de los dos interruptores. */
const azalea = (shop: Workshop): MapMachine[] => {
  const [walk] = [shop.animations(118)];
  const spider = shop.sheet('azalea_spider', shop.prop(118), spread(10, 3).map((frame) => ({ animations: walk, frame })));
  const legs: MachineClip = { drawings: range(0, 9), ticks: 3 };
  const places = STOPS.map(([x, z], stop): MachinePlace => {
    const [left, top] = shop.point(x * UNITS + 8 + spider.x, z * UNITS + spider.y);
    return { x: left, y: top, clip: still(0), rides: spinarakRides(shop, stop, legs) };
  });
  const { image, width, height } = spider;
  const spiders = MACHINE_VARS.spiders.map((variable): MapMachine => ({ variable, image, width, height, places }));
  // Cada interruptor: su cuerda y sus palancas, con una animación para cada postura.
  const switched = ([[116, 1], [117, 1], [115, 2], [122, 2]] as const).flatMap(([id, bit]) => {
    const swings = shop.animations(id);
    const poses = swings.flatMap((animation) => spread(readAnimations([animation]).frames ?? 1, 1).map((frame) => ({ animations: [animation], frame })));
    const each = poses.length / swings.length;
    const box = shop.sheet(`azalea_${id}`, shop.prop(id), poses);
    return shop.spots(id).map(([x, y]): MapMachine => ({
      variable: MACHINE_VARS.webs, image: box.image, width: box.width, height: box.height,
      places: range(0, 3).map((value) => ({ x: Math.round(x + box.x), y: Math.round(y + box.y), clip: { drawings: range(0, each - 1).map((n) => n + (value & bit ? each : 0)), ticks: 8 } })),
    }));
  });
  // Las cuerdas, por debajo de las arañas; pero las arañas van las primeras para los guiones.
  return [...switched, ...spiders];
};

/** Endrino (blackthorn.c): las tres plataformas sobre la lava, con todos los sitios a los que pueden llegar. */
const blackthorn = (shop: Workshop): MapMachine[] => {
  const matrix = shop.world.matrix(shop.place.matrix);
  const LAVA = 44;
  /** ¿Se puede mover la plataforma por esa casilla? Solo por la lava. */
  const free = (x: number, z: number): boolean => {
    const tile = shop.world.tile(matrix, x, z);
    return tile !== null && !tile.blocked && tile.behavior === LAVA;
  };
  // Cada cuarto de vuelta, en cuatro dibujos: 16 en total, cuatro fotogramas cada uno.
  const boxes = new Map([...new Set(PLATFORMS.map((p) => p.model))].map((model) => [model, shop.sheet(`blackthorn_${model}`, shop.prop(model), range(0, 15).map((n) => ({ turn: n / 4 })))]));
  return PLATFORMS.map((platform, i): MapMachine => {
    const box = boxes.get(platform.model) ?? fail(String(platform.model));
    const states = platformStates(platform, free);
    /** Lo que se ve al ir de una postura a otra, y volver si se choca. */
    const turning = (state: PlatformState, quarters: number): MachineClip => {
      const go = range(0, Math.max(1, Math.round(quarters * 4))).map((n) => (state.turn * 4 + n) % 16);
      return { drawings: quarters < 1 ? [...go, ...[...go].reverse()] : go, ticks: 4 };
    };
    return {
      variable: MACHINE_VARS.platforms[i] ?? '', image: box.image, width: box.width, height: box.height,
      places: states.map((state): MachinePlace => {
        const [x, y] = shop.point(state.x * UNITS + 8 + box.x, state.z * UNITS + 8 + box.y);
        return {
          x, y, clip: still(state.turn * 4), opens: state.floor.map(([cx, cz]) => shop.cell(cx, cz)),
          rides: state.moves.map((move): MachineRide => ({
            at: shop.cell(...move.button), to: move.to, sound: 'seq_se_gs_gondora_idou',
            // Se va y se llega, o se choca y se vuelve a donde estaba.
            ...(move.path.length ? { path: move.path.map(([dx, dz]) => [dx * UNITS, dz * UNITS] as const), speed: 8 } : {}),
            ...(move.quarters > 0 ? { clip: turning(state, move.quarters) } : {}),
            ...(move.bumps ? { thud: 'seq_se_gs_gondora_kabehit', shake: { times: 4 } } : {}),
          })),
        };
      }),
    };
  });
};

/** Cianosa (cianwood.c): la cascada de Aníbal y la manivela que la corta. */
const cianwood = (shop: Workshop): MapMachine[] => {
  const [water, shut, wheel] = [173, 174, 175].map((id) => shop.animations(id)) as [Buffer[], Buffer[], Buffer[]];
  // Cayendo da vueltas; al cortarla pasan los dibujos de cómo se recoge, y se queda en el último.
  const falls = shop.sheet('cianwood_falls', shop.prop(173), [...spread(8, 15).map((frame) => ({ animations: water, frame })), ...[...spread(15, 8), 119].map((frame) => ({ animations: shut, frame }))]);
  const winch = shop.sheet('cianwood_winch', shop.prop(175), spread(12, 10).map((frame) => ({ animations: wheel, frame })));
  /** Un sitio en el que está ese adorno. */
  const spot = (id: number, box: { readonly x: number; readonly y: number }): { x: number; y: number } => {
    const [x, y] = shop.spots(id)[0] ?? fail(String(id));
    return { x: Math.round(x + box.x), y: Math.round(y + box.y) };
  };
  const [at, turn] = [spot(173, falls), spot(175, winch)];
  return [
    { variable: MACHINE_VARS.winch, image: winch.image, width: winch.width, height: winch.height, places: [{ ...turn, clip: still(0) }, { ...turn, clip: still(11), arrive: { clip: { drawings: range(0, 11), ticks: 5 } } }] },
    { variable: MACHINE_VARS.falls, image: falls.image, width: falls.width, height: falls.height, places: [{ ...at, clip: { drawings: range(0, 7), ticks: 8 } }, { ...at, clip: still(23), arrive: { clip: { drawings: range(8, 23), ticks: 8 } } }] },
  ];
};

/** Carmín (vermilion.c): las dos verjas eléctricas; abiertas, no se ven. */
const vermilion = (shop: Workshop): MapMachine[] => ([[199, MACHINE_VARS.gates[0]], [200, MACHINE_VARS.gates[1]]] as const).map(([id, variable]) => {
  const animations = shop.animations(id);
  const box = shop.sheet(`vermilion_${id}`, shop.prop(id), spread(12, 10).map((frame) => ({ animations, frame })));
  const [x, y] = shop.spots(id)[0] ?? fail(String(id));
  const place = { x: Math.round(x + box.x), y: Math.round(y + box.y) };
  const buzz: MachineClip = { drawings: range(0, 11), ticks: 5 };
  return { variable, image: box.image, width: box.width, height: box.height, foot: -box.y, places: [{ ...place, clip: buzz, arrive: { sound: 'seq_se_dp_ug_020' } }, { ...place, arrive: { sound: 'seq_se_dp_ug_020' } }] };
});

/** Fucsia (fuchsia.c): los muros que solo se ven un momento al chocar con ellos. */
const fuchsia = (shop: Workshop): TileFlashes => {
  const files = shop.world.source.narc(WALLS);
  const MODELS = 12;
  // Cuántos fotogramas dura cada uno (15), de tres en tres.
  const [count, ticks] = [5, 3];
  const box = shop.pack('fuchsia_walls', range(0, MODELS - 1).flatMap((model) => {
    const file = files[model] ?? fail(`muro ${model}`);
    const animations = range(0, 3).flatMap((kind) => files[MODELS + kind * MODELS + model] ?? []);
    const set = texturesOf(file) ?? fail(`muro ${model}`);
    return spread(count, ticks).map((frame) => drawProp(file, set, RISE, { animations, frame }));
  }));
  // sWallData: casilla, modelo y cuántas casillas va corrido.
  const table = /sWallData\[[^\]]*\] = \{([\s\S]*?)\n\};/.exec(shop.world.source.text('src/field/gymmick/fuchsia.c'))?.[1] ?? '';
  const walls = [...table.matchAll(/\.x = (\d+),\s*\.z = (\d+),\s*\.modelId = (\d+),\s*\.xOffset = (-?\d+),\s*\.zOffset = (-?\d+)/g)].map((m) => m.slice(1).map(Number) as [number, number, number, number, number]);
  return {
    image: box.image, width: box.width, height: box.height, bumpSound: 'seq_se_gs_toumeinakabehit',
    clips: range(0, MODELS - 1).map((model) => ({ drawings: range(0, count - 1).map((n) => model * count + n), ticks })),
    cells: walls.map(([x, z, clip, dx, dz]) => {
      const [cx, cy] = shop.cell(x, z);
      const [left, top] = shop.point((x + dx) * UNITS + 8 + box.x, (z + dz) * UNITS + 8 + box.y);
      return { x: cx, y: cy, on: 'bump' as const, clip, left, top };
    }),
  };
};

/** Verde (viridian.c): las flechas que brillan al pisarlas. */
const viridian = (shop: Workshop): TileFlashes => {
  const files = shop.world.source.narc(ARROWS);
  // Los dibujos van por oeste, sur, este y norte; las casillas que deslizan son la 64 (este), 65 (oeste), 66 (norte) y 67 (sur).
  const CLIPS: Readonly<Record<number, number>> = { 64: 2, 65: 0, 66: 3, 67: 1 };
  const [count, ticks] = [8, 2];
  const box = shop.pack('viridian_arrows', range(0, 3).flatMap((kind) => {
    const [file, animation] = [files[kind + 4] ?? fail(`flecha ${kind}`), files[kind] ?? fail(`flecha ${kind}`)];
    const set = texturesOf(file) ?? fail(`flecha ${kind}`);
    return spread(count, ticks).map((frame) => drawProp(file, set, RISE, { animations: [animation], frame }));
  }));
  const matrix = shop.world.matrix(shop.place.matrix);
  const { frame } = shop;
  return {
    image: box.image, width: box.width, height: box.height, clips: range(0, 3).map((kind) => ({ drawings: range(0, count - 1).map((n) => kind * count + n), ticks })),
    cells: Array.from({ length: frame.width * frame.height }, (_, i) => [i % frame.width, Math.floor(i / frame.width)] as const).flatMap(([x, y]) => {
      const tile = shop.world.tile(matrix, frame.x + x, frame.z + y);
      const clip = CLIPS[tile?.behavior ?? 0];
      return clip === undefined || tile?.blocked ? [] : [{ x, y, on: 'step' as const, clip, left: x * UNITS + 8 + box.x, top: y * UNITS + 8 + box.y }];
    }),
  };
};

/** Falta algo que el decompilado siempre trae. */
function fail(what: string): never {
  throw new Error(`mecanismos: falta ${what}`);
}

/** Lo que hace las máquinas de cada mapa. */
const MACHINES: Readonly<Record<string, (shop: Workshop) => MapMachine[]>> = { VioletGym: violet, AzaleaGym: azalea, BlackthornGym: blackthorn, CianwoodGym: cianwood, VermilionGym: vermilion };
/** Y sus destellos. */
const FLASHES: Readonly<Record<string, (shop: Workshop) => TileFlashes>> = { FuchsiaGym: fuchsia, ViridianGym: viridian };

/** Los mecanismos de un mapa, o `null` si no tiene. */
export const machinesOf = (world: HeartGoldWorld, place: Place, frame: Frame): MapMachines | null => {
  const [make, flash] = [MACHINES[place.name], FLASHES[place.name]];
  if (!make && !flash) return null;
  const shop = new Workshop(world, place, frame);
  const machines = make?.(shop) ?? [];
  const flashes = flash?.(shop);
  return { machines, ...(flashes ? { flashes } : {}), sheets: shop.sheets };
};
