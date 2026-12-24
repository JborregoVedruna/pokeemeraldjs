/**
 * La parte de cálculo de la escena de evolución (evolution_graphics.c y el fondo de evolution_scene.c): cada función avanza
 * un fotograma. Sin Phaser, para poder probarla.
 */

const sin = (index: number, amplitude: number): number => Math.floor(Math.round(Math.sin(((index & 0xff) * Math.PI) / 128) * 256) * amplitude / 256);
/** El coseno del original. */
const cos = (index: number, amplitude: number): number => sin(index + 64, amplitude);

/** Un destello en un fotograma. `size` va de 0,27 a 1 (sEvoSparkleMatrices). */
export interface SparklePose {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly hidden?: boolean;
}

/** El tamaño de una matriz de las que crecen, en partes de uno. */
const size = (matrix: number): number => 256 / (0x3c0 - 0x40 * (Math.min(31, Math.max(20, matrix)) - 20));

/** SpriteCB_Sparkle_SpiralUpward: suben en espiral desde los pies. */
export function* spiralUpward(angle: number): Generator<SparklePose> {
  let amplitude = 48;
  for (let t = 0, y = 88; y > 8; t++) {
    y = 88 - Math.floor((t * t) / 80);
    const pose = { x: 120 + cos(angle, amplitude), y: y + Math.trunc(sin(angle, amplitude) / 4) };
    angle += 4;
    if (t & 1) amplitude--;
    yield { ...pose, size: size(Math.trunc(amplitude / 4) + 20) };
  }
}

/** SpriteCB_Sparkle_ArcDown: caen desde arriba abriéndose. */
export function* arcDown(angle: number): Generator<SparklePose> {
  let amplitude = 8;
  for (let t = 0, y = 8; y < 88; t++) {
    y = 8 + Math.floor((t * t) / 5);
    yield { x: 120 + cos(angle, amplitude), y: y + Math.trunc(sin(angle, amplitude) / 4), size: size(25) };
    amplitude = 8 + sin(t * 4, 40);
  }
}

/** SpriteCB_Sparkle_CircleInward: un círculo que se cierra sobre el Pokémon. */
export function* circleInward(angle: number, speed: number): Generator<SparklePose> {
  for (let amplitude = 120; amplitude > 8; amplitude -= speed, angle += 4) yield { x: 120 + cos(angle, amplitude), y: 56 + sin(angle, amplitude), size: 1 };
}

/** SpriteCB_Sparkle_Spray: saltan desde el Pokémon y caen encogiéndose. */
export function* spray(random: () => number): Generator<SparklePose> {
  const speed = 3 - Math.floor(random() * 7);
  const amplitude = 48 + Math.floor(random() * 64);
  let y = 56;
  for (let t = 0; t < 128; t++) {
    if (!(t & 3)) y++;
    const index = t + 1;
    yield { x: 120 + Math.trunc((speed * t) / 3), y: y - sin(t, amplitude), size: size(31 - Math.floor((index * 12) / 128)), hidden: index > 112 && (index & 1) === 1 };
  }
}

/** Qué destellos salen en cada fotograma de cada fase, y cuántos fotogramas dura. */
export const SPARKLE_PHASES = {
  spiral: { frames: 161, at: (t: number): Generator<SparklePose>[] => (t < 64 && !(t & 7) ? [0, 1, 2, 3].map((i) => spiralUpward((t & 120) * 2 + i * 64)) : []) },
  arc: { frames: 97, at: (t: number): Generator<SparklePose>[] => (t < 6 ? Array.from({ length: 9 }, (_, i) => arcDown(i * 16)) : []) },
  circle: { frames: 49, at: (t: number): Generator<SparklePose>[] => (t === 0 || t === 32 ? Array.from({ length: 16 }, (_, i) => circleInward(i * 16, t === 0 ? 4 : 8)) : []) },
  spray: { frames: 129, at: (t: number, random: () => number = Math.random): Generator<SparklePose>[] => Array.from({ length: t === 0 ? 8 : t < 50 && t !== 32 ? 1 : 0 }, () => spray(random)) },
} as const;
export type SparklePhase = keyof typeof SPARKLE_PHASES;

/** CycleEvolutionMonSprite: una silueta crece mientras la otra encoge, cada vez más deprisa (tamaños de 16 a 256). */
export function* cycleSizes(): Generator<{ readonly before: number; readonly after: number }> {
  const [max, min] = [256, 16];
  let before = max;
  let after = min;
  let showing = false;
  const grow = (v: number, by: number): number => (v < max - by ? v + by : max);
  const shrink = (v: number, by: number): number => (v > min + by ? v - by : min);
  for (let speed = 10; speed <= 128; speed += 2) {
    showing = !showing;
    for (let ended = false; !ended; ) {
      before = showing ? shrink(before, speed) : grow(before, speed);
      after = showing ? grow(after, speed) : shrink(after, speed);
      ended = showing ? after === max && before === min : before === max && after === min;
      yield { before, after };
    }
    // Un fotograma más: Task_CycleEvolutionMonSprite_TryEnd.
    yield { before, after };
  }
}

/** Task_UpdateBgPalette: la paleta del fondo en cada fotograma (null hasta que carga la primera). `stages`: principio, fin, veces y espera. */
export function* backgroundPalettes(stages: readonly (readonly number[])[]): Generator<number | null> {
  let shown: number | null = null;
  for (let i = 0; i < 20; i++) yield shown;
  let timer = 0;
  for (const [start = 0, end = 0, cycles = 1, delay = 0] of stages) {
    for (let n = 0; n < cycles; n++) {
      for (let at = start; ; ) {
        if (timer++ > delay) {
          if (at === end) {
            yield shown;
            break;
          }
          shown = at++;
          timer = 0;
        }
        yield shown;
      }
    }
  }
}

/** Task_AnimateBg: lo que se desplazan la capa de dentro y la de fuera. */
export const backgroundOffsets = (frame: number): readonly [readonly [number, number], readonly [number, number]] => {
  const angle = ((frame + 1) * 5) & 0xff;
  const at = (a: number): readonly [number, number] => [cos(a, 4) + 8, sin(a, 4) + 16];
  return [at(angle), at(angle + 0x80)];
};

/** BeginNormalPaletteFade: el nivel de la mezcla (0-16) en el fotograma `t`; cambia de 2 en 2 cada `delay` + 2 fotogramas. */
export const fadeLevel = (t: number, delay = 0): number => Math.min(16, Math.floor(t / (delay + 2)) * 2);
/** Los fotogramas que dura un fundido con esa espera. */
export const fadeFrames = (delay = 0): number => (delay + 2) * 9;
