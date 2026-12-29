/** Lo que se ve encima del mapa en algunas escenas: la campana de Ho-Oh y Lugia, las hojas, las olas, las trampas, la luz del faro… */
import type { Camera3D, MapEffect, MapStage } from '@pokejs/core';
import type { FilmFile } from './films';
import { readPalette } from './pictures';
import { Atlas, bakeScene, readAnimations } from './scene3d';
import type { HeartGoldSource } from './source';

/** La carpeta de los dibujos y el número de fichero (demo/legend.naix). */
const DIR = 'files/demo/legend';
/** La cámara del campo en DS: a esa distancia, inclinada 45 grados, y con un punto por unidad. */
const CAMERA: Camera3D = { from: [0, 471.6, 471.6], to: [0, 0, 0], halfAngle: (0x5c1 * 2 * Math.PI) / 0x10000, near: 150, span: 192 };

/** Un efecto: su modelo y sus animaciones, y lo que necesita el motor. */
interface EffectSource {
  readonly model: number;
  readonly animations: readonly number[];
  readonly effect: Omit<MapEffect, 'scene' | 'next'> & { readonly next?: string };
}

const [FEET, ONCE] = [[[0, 0]] as const, { slot: 'once' }] as const;
/** La campana flota muy arriba; en la pantalla de GBA, más baja, se dibuja un poco más cerca del suelo. */
const BELL = [[0, 34]] as const;
/** Lo que suena una vez, al empezar. */
const at = (id: string, ...frames: readonly number[]): NonNullable<MapEffect['sounds']> => (frames.length ? frames : [0]).map((frame) => ({ id, frame }));

/** Los efectos con modelo, por su nombre (legend_cutscene_camera.c y script_field_effects.c). */
const EFFECTS: Readonly<Record<string, EffectSource>> = {
  // La Campana Clara: sale de la bolsa, flota, y resuena con las de las esquinas.
  bell_rise: { model: 18, animations: [19, 20, 21], effect: { slot: 'bell', spots: BELL, next: 'bell_idle' } },
  bell_idle: { model: 18, animations: [22, 23, 24], effect: { slot: 'bell', spots: BELL, loop: true } },
  bell_shimmer: { model: 25, animations: [26, 27], effect: { slot: 'bell', spots: BELL, next: 'bell_idle' } },
  // Las campanas de alrededor, en la azotea de la torre y en la cueva.
  bells_tower: { model: 32, animations: [33], effect: { slot: 'corners', spots: [[-72, 48], [72, 48], [-72, -72], [72, -72]] } },
  bells_cave: { model: 32, animations: [33], effect: { slot: 'corners', spots: [[-128, -212], [128, -212]] } },
  waves: { model: 38, animations: [39, 40], effect: { slot: 'weather', spots: FEET, loop: true } },
  eye: { model: 28, animations: [29, 30, 31], effect: { ...ONCE, spots: [[0, -320]], sounds: at('seq_se_gs_rugia_menohikari', 2) } },
  // La onda al llegar cada uno, sobre él.
  arrival_tower: { model: 34, animations: [35, 36, 37], effect: { ...ONCE, spots: [[0, -56]] } },
  arrival_cave: { model: 34, animations: [35, 36, 37], effect: { ...ONCE, spots: [[0, -280]] } },
  // Las trampas de la guarida del Team Rocket: descarga, veneno y roca.
  trap_electric: { model: 10, animations: [11], effect: { ...ONCE, spots: FEET, sounds: at('seq_se_gs_denki_trap') } },
  trap_poison: { model: 3, animations: [4, 5], effect: { ...ONCE, spots: FEET, sounds: at('seq_se_gs_doku_trap') } },
  trap_rock: { model: 6, animations: [7, 8, 9], effect: { ...ONCE, spots: FEET, sounds: at('seq_se_gs_iwa_trap') } },
  // Las alas de colores: se abren, se quedan moviéndose mientras hablan y se cierran.
  wing_rainbow_open: { model: 55, animations: [56, 57, 58], effect: { ...ONCE, spots: FEET, sounds: at('seq_se_gs_stopperkaijo') } },
  wing_rainbow: { model: 55, animations: [59, 60, 61], effect: { ...ONCE, spots: FEET, loop: true } },
  wing_rainbow_close: { model: 55, animations: [62, 63, 64], effect: { ...ONCE, spots: FEET } },
  wing_silver_open: { model: 65, animations: [66, 67, 68], effect: { ...ONCE, spots: FEET, sounds: at('seq_se_gs_stopperkaijo') } },
  wing_silver: { model: 65, animations: [69, 70, 71], effect: { ...ONCE, spots: FEET, loop: true } },
  wing_silver_close: { model: 65, animations: [72, 73, 74], effect: { ...ONCE, spots: FEET } },
  // La luz del faro, sobre Ampharos.
  lighthouse: { model: 0, animations: [1, 2], effect: { ...ONCE, spots: FEET, onObject: true, sounds: [...at('seq_se_dp_fw411', 0, 30, 50, 60, 70, 80), { id: 'seq_se_dp_f207', frame: 50 }] } },
};

/** El número de cada pájaro en su mapa: van detrás de las cinco bailarinas. */
const BIRD = 6;

/** Las hojas que pasan por delante en la azotea: seis dibujos de dos capas, que caen cada una hacia un lado (Task_LeavesEffect). */
const LEAVES = { tiles: 53, palette: 54, layers: [[47, 48, 49, 50, 51, 52], [41, 42, 43, 44, 45, 46]], ticks: 6 } as const;
const SCREEN = 256;

const NAMES = [...Object.keys(EFFECTS), 'leaves'];
/** El número de un efecto, para los guiones. Con uno que no hay (`none`), el motor los quita todos. */
export const effectNumber = (name: string): number => (NAMES.includes(name) ? NAMES.indexOf(name) : 255);

/** Los encuadres de las dos escenas, por el orden en que los nombran los guiones: a los tres sitios, y las dos veces que la cámara se mueve. */
const SPOTS = {
  // sCameraOffset_HeartGold: las dos esquinas de abajo, el centro y el cielo.
  D17R0110: { move: [[-96, 24], [96, 24], [0, -12]], pan: [[-96, 24, 200], [0, -160, 20]] },
  // sCameraOffset_SoulSilver: los dos lados de la cascada, el centro y arriba.
  D40R0107: { move: [[-127, -208], [63, -208], [0, -82]], pan: [[-127, -208, 160], [0, -433, 200]] },
} as const;
/** Al llegar Lugia la cámara ya está arriba, y vuelve al jugador; y al llegar Ho-Oh se sube un poco, que en la pantalla de GBA no cabe. */
const ARRIVAL = [[0, -225, 0], [0, 0, 30], [0, -40, 0]] as const;

/** Los sitios donde pasan estas escenas. */
export type StageMap = keyof typeof SPOTS;
/** Si en ese mapa pasa alguna de estas escenas. */
export const isStageMap = (code: string): code is StageMap => code in SPOTS;

const ALL_SPOTS = [
  ...(['D17R0110', 'D40R0107'] as const).flatMap((map) => [...SPOTS[map].move.map(([x, y]) => ({ x, y, frames: 0 })), ...SPOTS[map].pan.map(([x, y, frames]) => ({ x, y, frames }))]),
  ...ARRIVAL.map(([x, y, frames]) => ({ x, y, frames })),
  // La cascada del gimnasio de Cianosa, vista desde la manivela (CianwoodGymmick).
  { x: 50, y: 58, frames: 24 },
];
/** El encuadre que baja a mirar la cascada de Cianosa. */
export const WATERFALL_SPOT = 13;
/** El número de un encuadre: el de ese mapa (`move`, tres; `pan`, dos) o los de la llegada (`arrival`). */
export const spotNumber = (map: StageMap, kind: 'move' | 'pan' | 'arrival', index: number): number => (kind === 'arrival' ? 10 : (map === 'D17R0110' ? 0 : 5) + (kind === 'pan' ? 3 : 0)) + index;

/** Lo que lanzan los guiones encima del mapa. */
export const readMapStage = (source: HeartGoldSource): MapStage | undefined => {
  if (!source.exists(`${DIR}/legend_00000018.NSBMD`)) return undefined;
  return {
    camera: CAMERA,
    effects: [
      ...Object.entries(EFFECTS).map(([name, { effect: { next, ...effect } }]): MapEffect => ({ scene: `map_${name}`, ...effect, ...(next ? { next: effectNumber(next) } : {}) })),
      { scene: 'map_leaves', slot: 'weather', spots: FEET, loop: true, overlay: { drawings: LEAVES.layers[0].length, ticks: LEAVES.ticks, layers: [{ x: 1, y: 1 }, { x: -1, y: 1 }] } },
    ],
    spots: ALL_SPOTS,
    // Task_BirdFinalApproach: desde qué altura baja cada uno y cómo suenan sus alas.
    descents: [
      { object: BIRD, height: 120, sound: 'seq_se_gs_houou_habataki', first: 1, every: 24 },
      { object: BIRD, height: 160, sound: 'seq_se_gs_rugia_habataki', first: 18, every: 24 },
    ],
  };
};

/** Pinta en `rgba` una pantalla de casillas (NSCR) de 256 × 256, con su esquina en `left`, `top`. El color 0 no se ve. */
const paintScreen = (rgba: Uint8Array, width: number, left: number, top: number, screen: Buffer, tiles: Buffer, palette: ReturnType<typeof readPalette>): void => {
  for (let y = 0; y < SCREEN; y++) for (let x = 0; x < SCREEN; x++) {
    // Qué casilla toca y, dentro de ella, qué punto (puede ir del revés).
    const entry = screen.readUInt16LE(0x24 + ((y >> 3) * 32 + (x >> 3)) * 2);
    const [px, py] = [entry & 0x400 ? 7 - (x & 7) : x & 7, entry & 0x800 ? 7 - (y & 7) : y & 7];
    const color = ((tiles[0x30 + (entry & 0x3ff) * 32 + py * 4 + (px >> 1)] ?? 0) >> ((px & 1) * 4)) & 15;
    if (color) rgba.set([...(palette[color] ?? [0, 0, 0]), 255], ((top + y) * width + left + x) * 4);
  }
};

/** Los ficheros de esos efectos: las escenas en 3D y la lámina de las hojas. */
export const mapStageFiles = (source: HeartGoldSource, encode: (width: number, height: number, rgba: Uint8Array) => Buffer): FilmFile[] => {
  if (!source.exists(`${DIR}/legend_00000018.NSBMD`)) return [];
  const names = new Map(source.list(DIR).map((name) => [Number(name.slice(7, 15)), name]));
  /** Uno de los ficheros de la carpeta, por su número. */
  const file = (id: number): Buffer => source.binary(`${DIR}/${names.get(id) ?? id}`);
  const scenes = Object.entries(EFFECTS).flatMap(([name, { model, animations }]) => {
    const atlas = new Atlas();
    const read = readAnimations(animations.map(file));
    const scene = bakeScene(file(model), atlas, read);
    return [{ path: `films/map_${name}.json`, data: { ...scene, textures: atlas.textures } }, { path: `films/map_${name}.png`, data: atlas.png() }];
  });
  // Las hojas: los seis dibujos uno al lado de otro, y las dos capas una debajo de otra.
  const [width, height] = [LEAVES.layers[0].length * SCREEN, LEAVES.layers.length * SCREEN];
  const rgba = new Uint8Array(width * height * 4);
  const [tiles, palette] = [file(LEAVES.tiles), readPalette(file(LEAVES.palette))];
  LEAVES.layers.forEach((layer, row) => layer.forEach((id, column) => paintScreen(rgba, width, column * SCREEN, row * SCREEN, file(id), tiles, palette)));
  return [...scenes, { path: 'films/map_leaves.json', data: {} }, { path: 'films/map_leaves.png', data: encode(width, height, rgba) }];
};
