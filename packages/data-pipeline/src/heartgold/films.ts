import { orbit, type Film, type FilmFade } from '@pokejs/core';
import { unpackLz } from './lz';
import { Atlas, bakeScene, joinScenes, readAnimations, readJointAnimation, readSwaps } from './scene3d';
import type { HeartGoldSource } from './source';

/** Un número de coma fija del código. */
const fixed = (value: number): number => value / 4096;
/** Un ángulo de los suyos: 65536 es una vuelta. */
const angle = (value: number): number => ((value << 16) >> 16) * ((2 * Math.PI) / 0x10000);

/** El tren magneto (magnet_train_cutscene.c): el fichero de sus modelos, el de cada plano y las cámaras. */
const TRAIN = { code: 'src/magnet_train_cutscene.c', archive: 'a/2/3/3' } as const;
/** De los ocho juegos de modelos, cuál es el de cada viaje, hora y protagonista (MagnetTrainCutscene_LoadModels). */
const TRAIN_MODELS: readonly Readonly<Record<string, string>>[] = [
  { day_male: 'E', day_female: 'H', night_male: 'F', night_female: 'A' },
  { day_male: 'C', day_female: 'D', night_male: 'B', night_female: 'G' },
];
/** Lo que suena en cada plano, y hasta dónde se ve el último (MagnetTrainCutscene_IsStepAnimDone). */
const TRAIN_SOUNDS = [['seq_se_gs_linear', 'seq_se_gs_linear_lr3', 'seq_se_gs_linear_lr2'], ['seq_se_gs_linear_lr', 'seq_se_gs_linear3', 'seq_se_gs_linear2']] as const;
const TRAIN_FANFARE = 'seq_gs_e_linear';
const TRAIN_END = 205;
/** Lo que mide de alto la pantalla de DS al ancho de la de GBA: se ve lo mismo a los lados y un poco menos arriba y abajo. */
const SPAN = 180;

/** El nombre de la escena de un plano: en el último no sale nadie, y vale para los dos. */
const trainScene = (ride: number, shot: number): string => `train${ride}_${shot}_{time}${shot === 2 ? '' : '_{gender}'}`;

/** Los números de una tabla del código, en orden. */
const tableNumbers = (code: string, name: string): number[] => {
  const body = new RegExp(`${name}(?:\\[\\w*\\])+ = \\{([\\s\\S]*?)\\n\\};`).exec(code)?.[1] ?? '';
  return [...body.matchAll(/-?0x[\da-f]+/gi)].map(([n]) => (n.startsWith('-') ? -Number(n.slice(1)) : Number(n)));
};

/** Los dos viajes en el tren magneto, de Trigal a Azafrán y de vuelta. Sin el código, ninguno. */
const trainFilms = (source: HeartGoldSource): Film[] => {
  const code = source.exists(TRAIN.code) ? source.text(TRAIN.code) : '';
  const [offsets, params, planes] = ['sCameraOffsets', 'sCameraParams', 'sClipPlanes'].map((name) => tableNumbers(code, name)) as [number[], number[], number[]];
  if (offsets.length === 0) return [];
  return TRAIN_SOUNDS.map((sounds, ride) => ({
    shots: sounds.map((sound, shot) => {
      const n = ride * 3 + shot;
      const to = offsets.slice(n * 3, n * 3 + 3).map(fixed) as [number, number, number];
      // De cada cámara: la distancia, los tres ángulos (y un hueco), la perspectiva entre dos ceros.
      const [distance, pitch, yaw, , , , half] = params.slice(n * 8, n * 8 + 8) as [number, number, number, number, number, number, number];
      return {
        scene: trainScene(ride, shot), sound, ...(shot === 2 ? { frames: TRAIN_END, fanfare: TRAIN_FANFARE } : {}),
        camera: { from: orbit(to, fixed(distance), angle(pitch), angle(yaw)), to, halfAngle: angle(half), near: planes[n * 2] ?? 1, span: SPAN },
      };
    }),
  }));
};

/** Un fichero de `assets/`: una imagen o unos datos. */
export interface FilmFile {
  readonly path: string;
  readonly data: Buffer | object;
}

/** Las escenas del tren: de cada una, los datos y su lámina de dibujos. */
const trainFiles = (source: HeartGoldSource): FilmFile[] => {
  if (!source.exists(TRAIN.code)) return [];
  const code = source.text(TRAIN.code);
  const files = source.narc(TRAIN.archive);
  const out = new Map<string, Buffer | object>();
  TRAIN_MODELS.forEach((sets, ride) => Object.entries(sets).forEach(([when, set]) => {
    const ids = tableNumbers(code, `sModelIds_${set}`);
    const [time, gender] = when.split('_') as [string, string];
    for (let shot = 0; shot < 3; shot++) {
      const path = `films/${trainScene(ride, shot).replace('{time}', time).replace('{gender}', gender)}`;
      // De cada plano: el modelo, cómo se mueve y cómo le cambian los dibujos.
      const [model, joints, swaps] = ids.slice(shot * 3, shot * 3 + 3).map((id) => files[id]);
      if (!model || !joints || !swaps || out.has(`${path}.json`)) continue;
      const atlas = new Atlas();
      const scene = bakeScene(model, atlas, { joints: readJointAnimation(joints), swaps: readSwaps(swaps), ...(shot === 2 ? { frames: TRAIN_END } : {}) });
      out.set(`${path}.json`, { ...scene, textures: atlas.textures });
      out.set(`${path}.png`, atlas.png());
    }
  }));
  return [...out].map(([path, data]) => ({ path, data }));
};

/** Los colores de los fundidos de los legendarios (LegendaryCinematic_Fade*), en seis fotogramas o en diez. */
const fade = (color: number, frames = 6): FilmFade => ({ color, frames });
const [BLACK, WHITE] = [0x000000, 0xffffff];
/** A qué hora se ve cada juego de modelos de Ho-Oh. */
const LIGHTS = ['day', 'evening', 'night'] as const;

/** El número de la primera película de los legendarios: van detrás de los dos viajes en tren. */
export const LEGEND_FILM = 2;

/** Una película de un legendario: su código, el fichero de sus modelos, los nombres de sus tablas de cámara y sus planos. */
interface LegendFilm {
  readonly code: string;
  readonly archive: string;
  /** De cada plano: la tabla de su cámara, la de sus modelos, si hay uno por hora y lo demás, que va escrito en el código. */
  readonly shots: readonly { readonly scene: string; readonly camera: string; readonly models: string; readonly lights?: boolean; readonly rest: Omit<Film['shots'][number], 'scene' | 'camera'> }[];
}

/** Ho-Oh llega a la Torre Campana (ho_oh_cinematic.c) y Lugia sale de la cascada (lugia_cinematic.c), en el orden de `Cinematic`. */
const LEGENDS: readonly LegendFilm[] = [
  {
    code: 'src/application/ho_oh_cinematic.c', archive: 'a/2/4/3',
    shots: [
      { scene: 'ho_oh0', camera: 'sHoOhCinematicCamera', models: 'sHoOhCinematicModels', lights: true, rest: {
        frames: 129, enter: fade(WHITE), leave: fade(BLACK),
        cues: [{ frame: 0, sound: 'seq_se_gs_suzunoonpa_apri' }, { frame: 40, sound: 'seq_se_gs_hakkoutai_syutugen' }, { frame: 78, music: 'seq_gs_e_houou', sound: 'seq_se_gs_hakkoutai_hirogari2' }, { frame: 98, sound: 'seq_se_gs_hakkoutai_hirogari' }],
      } },
      { scene: 'ho_oh1', camera: 'sHoOhCinematicSecondSceneCamera', models: 'sHoOhCinematicSecondSceneModels', lights: true, rest: {
        frames: 190, enter: fade(BLACK), leave: fade(WHITE, 10), cues: [0, 64, 128].map((frame) => ({ frame, sound: 'seq_se_gs_hououhabataki_apri' })),
      } },
    ],
  },
  {
    code: 'src/application/lugia_cinematic.c', archive: 'a/2/4/4',
    shots: [{ scene: 'lugia', camera: 'sLugiaCinematicCamera', models: 'sLugiaCinematicModels', rest: {
      frames: 232, enter: fade(BLACK), leave: fade(BLACK), trail: { from: 145, weight: 11 / 16 },
      cues: [{ frame: 0, sound: 'seq_se_gs_taki_rugiademo' }, { frame: 115, sound: 'seq_se_gs_rugia_takishutugen' }, { frame: 145, cry: 'lugia' }, { frame: 237, quiet: 'seq_se_gs_taki_rugiademo' }],
    } }],
  },
];

/** Una cámara del código: la distancia, los ángulos, la perspectiva, adónde mira y lo más cerca que pinta. */
const legendCamera = (code: string, name: string): Film['shots'][number]['camera'] => {
  const body = new RegExp(String.raw`${name} = \{([\s\S]*?)\n\};`).exec(code)?.[1] ?? '';
  /** El valor de un campo, esté en decimal (dentro de FX32_CONST) o en hexadecimal. */
  const field = (key: string): number => {
    const [, minus, value] = new RegExp(String.raw`\.${key} = (-?)(?:FX32_CONST\()?([\w.]+)`).exec(body) ?? [];
    return Number(value ?? 0) * (minus ? -1 : 1);
  };
  const to = ['x', 'y', 'z'].map((axis) => field(String.raw`target\.${axis}`)) as [number, number, number];
  return { from: orbit(to, field(String.raw`param\.distance`), angle(field(String.raw`param\.angle\.x`)), angle(field(String.raw`param\.angle\.y`))), to, halfAngle: angle(field(String.raw`param\.perspective`)), near: field('nearClip'), span: SPAN };
};

/** Las películas de los legendarios. Sin el código, ninguna. */
const legendFilms = (source: HeartGoldSource): Film[] => LEGENDS.filter(({ code }) => source.exists(code)).map(({ code, shots }) => ({
  shots: shots.map(({ scene, camera, lights, rest }) => ({ scene: lights ? `${scene}_{light}` : scene, camera: legendCamera(source.text(code), camera), ...rest })),
}));

/** Los ficheros de sus escenas. */
const legendFiles = (source: HeartGoldSource): FilmFile[] => LEGENDS.filter(({ code }) => source.exists(code)).flatMap(({ code, archive, shots }) => {
  const files = source.narc(archive).map(unpackLz);
  return shots.flatMap(({ scene, models, lights }) => {
    // La tabla de modelos: el número de cada uno y los de sus animaciones (las que no lleva dicen MODEL_ANIM_NONE).
    const table = new RegExp(String.raw`${models}\[\] = \{([\s\S]*?)\n\};`).exec(source.text(code))?.[1] ?? '';
    const sets = [...table.matchAll(/\.model = (\d+),\s*\.anims = \{([^}]*)\}/g)].map((m) => [Number(m[1]), ...(m[2] ?? '').match(/\b\d+\b/g)?.map(Number) ?? []]);
    // Uno por hora, o todos a la vez en la misma escena.
    return (lights ? sets.map((set) => [set]) : [sets]).flatMap((group, i) => {
      const atlas = new Atlas();
      const baked = group.flatMap(([model, ...animations]) => {
        const file = files[model ?? -1];
        return file ? [bakeScene(file, atlas, readAnimations(animations.flatMap((id) => files[id] ?? [])))] : [];
      });
      const path = `films/${scene}${lights ? `_${LIGHTS[i]}` : ''}`;
      return baked.length === 0 ? [] : [{ path: `${path}.json`, data: { ...joinScenes(baked), textures: atlas.textures } }, { path: `${path}.png`, data: atlas.png() }];
    });
  });
});

/** Las películas del juego: los dos viajes en el tren magneto, y la llegada de Ho-Oh y la de Lugia. */
export const readFilms = (source: HeartGoldSource): Film[] => [...trainFilms(source), ...legendFilms(source)];

/** Los ficheros de sus escenas: de cada una, los datos y su lámina de dibujos. */
export const filmFiles = (source: HeartGoldSource): FilmFile[] => [...trainFiles(source), ...legendFiles(source)];
