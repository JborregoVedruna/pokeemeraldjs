import { orbit, type Film } from '@pokejs/core';
import { Atlas, bakeScene, readJointAnimation, readSwaps } from './scene3d';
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

/** Las películas del juego: los dos viajes en el tren magneto, de Trigal a Azafrán y de vuelta. Sin el código, ninguna. */
export const readFilms = (source: HeartGoldSource): Film[] => {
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

/** Los ficheros de sus escenas: de cada una, los datos y su lámina de dibujos. */
export const filmFiles = (source: HeartGoldSource): { readonly path: string; readonly data: Buffer | object }[] => {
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
