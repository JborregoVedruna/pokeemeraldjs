/**
 * Las animaciones de los Pokémon al salir (pokemon_animation.c): cada especie tiene la suya de frente y un grupo de tres
 * de espaldas (la elige su naturaleza). Cada una es una sucesión de poses, una por fotograma: desplazamiento, escala
 * (parámetros afines del GBA: 256 es el tamaño real y menos, más grande), giro (65536 por vuelta) y mezcla de color.
 */

export interface MonPose {
  readonly x?: number;
  readonly y?: number;
  readonly sx?: number;
  readonly sy?: number;
  readonly turn?: number;
  /** Mezcla de `color`, de 16. */
  readonly blend?: number;
  readonly color?: number;
  readonly hidden?: boolean;
}

type Steps = Generator<MonPose, void>;

const sine = Array.from({ length: 256 }, (_, i) => Math.round(Math.sin((i * Math.PI) / 128) * 256));
/** Sin / Cos de trig.c: el índice da la vuelta en 256. */
const sin = (i: number, amp: number): number => (amp * sine[Math.trunc(i) & 0xff]!) >> 8;
/** El coseno del original. */
const cos = (i: number, amp: number): number => sin(i + 64, amp);
const int = Math.trunc;

// ---- familias

/** Se estira dos veces. */
function* stretchTwice(): Steps {
  for (let n = 0; n <= 40; n++) {
    const a = int((n * 512) / 40) % 256;
    yield { sx: sin(a, 32) + 256, sy: cos(a, 32) + 256 };
  }
}
/** Tiembla de lado, cada vez más y luego menos. */
function* vibrate(amp: number): Steps {
  for (let n = 0; n <= 40; n++) yield { x: sin(int((n * 128) / 40), amp) * (n & 1 ? -1 : 1) };
}
/** Se desliza de lado o de arriba abajo. */
function* slide(frames: number, vertical = false): Steps {
  for (let n = 0; n <= frames; n++) {
    const d = sin(int((n * 384) / frames) % 256, 6);
    yield vertical ? { y: -d } : { x: d };
  }
}
/** Da tres saltos. */
function* jumps(size: number): Steps {
  for (let c = 0; c <= 384; c += 12) yield { y: c < 256 ? -sin(c % 128, size * 2) : -sin(c - 256, size * 3) };
}
/** Salta en el sitio y luego hacia los lados. */
function* verticalThenSideJumps(): Steps {
  for (let c = 0; c <= 768; c += 12) {
    const k = int(c / 128);
    const r = c % 128;
    const x = k === 3 ? -int((r * 8) / 128) : k === 4 ? int(r / 8) - 8 : k === 5 ? 8 - int((r * 8) / 128) : 0;
    yield { x, y: k === 2 ? 0 : -sin(r, 8) };
  }
}
/** Crece temblando. */
function* growVibrate(): Steps {
  for (let n = 0; n <= 40; n++) {
    const s = sin(int((n * 256) / 40) % 256, n % 2 ? 8 : 32) + 256;
    yield { sx: s, sy: s };
  }
}
/** Tramos de [dx, dy, fotogramas] que se van sumando. */
function* path(legs: readonly (readonly [number, number, number])[], hold = 1): Steps {
  let x = 0;
  let y = 0;
  for (const [dx, dy, frames] of legs)
    for (let n = 0; n < frames; n++) {
      x += dx;
      y += dy;
      for (let k = 0; k < hold; k++) yield { x, y };
    }
}
const ZIGZAG = [[-1, -1, 6], [2, 0, 6], [-2, 2, 6], [2, 0, 6], [-2, -2, 6], [2, 0, 6], [-2, 2, 6], [2, 0, 6], [-1, -1, 6]] as const;
/** Se mueve en triángulo. */
function* triangleDown(size: number, times: number): Steps {
  for (let t = 0; t < times; t++) yield* path(([[1, 1], [-2, 0], [1, -1]] as const).map(([dx, dy]) => [dx * size, dy * size, 12 / size] as const));
}
/** Se sacude de lado o de arriba abajo. */
function* shake(speed: number, amp: number, vertical = false): Steps {
  for (let c = 0; c <= 2304; c += speed) yield vertical ? { y: sin(c, amp) } : { x: sin(c, amp) };
}
/** Se sacude hacia delante y hacia atrás. */
function* shakeBack(speed: number, amp: number): Steps {
  for (let c = 0; c <= 2304; c += speed) yield { y: sin(c + 192, amp) + amp };
}
/** Tiembla en círculo. */
function* circularVibrate(): Steps {
  for (let c = 0; c <= 512; c += 9) {
    const amp = sin(c >> 2, 8) * (c & 1 ? -1 : 1);
    yield { x: cos(c, amp), y: sin(c, amp) };
  }
}
/** Repite `runs` veces con diez fotogramas de pausa. */
function* repeat(runs: number, make: () => Steps, pause = 10): Steps {
  for (let r = 0; r < runs; r++) {
    if (r > 0) for (let n = 0; n < pause; n++) yield {};
    yield* make();
  }
}
/** Se balancea girando un poco a cada lado. */
function* twist(until: number): Steps {
  for (let c = 0; c <= until; c += 16) yield { turn: sin(c, 4096) };
}
/** Da vueltas sobre sí mismo. */
function* spin(frames: number, perTurn: number): Steps {
  for (let n = 0; n <= frames; n++) yield { turn: int(65536 / perTurn) * n };
}
/** Se mueve en círculo. */
function* circle(until: number, radius: number, speed: number): Steps {
  for (let c = 0; c <= until; c += speed) yield { x: -cos(c + 192, radius * 2), y: sin(c + 192, radius) + radius };
}
/** Se tiñe de un color y vuelve. */
function* glow(color: number, strength: number, speed: number): Steps {
  for (let c = 0; c <= 128; c += speed) yield { blend: sin(c, strength), color };
}
/** Se estira a lo ancho. */
function* horizontalStretch(): Steps {
  for (let n = 0, w = 0; n <= 40; n++) {
    const a = int((n * 128) / 40);
    let b = 0;
    if (n >= 10 && n <= 29) b = (w += 51) & 0xff;
    yield { sx: 256 - sin(a, 40) - sin(b, 16), sy: sin(a, 16) + 256 };
  }
}
/** Se estira a lo alto. */
function* verticalStretch(): Steps {
  for (let n = 0, w = 0; n <= 40; n++) {
    const a = int((n * 128) / 40);
    let b = 0;
    if (n >= 10 && n <= 29) b = (w += 51) & 0xff;
    const sy = 256 - sin(a, 40) - sin(b, 8);
    yield { sx: sin(a, 16) + 256, sy, y: -int((256 - sy) / 8) };
  }
}
/** sVerticalShakeData: el temblor que se apaga, dos veces (`low`: siempre por debajo de su sitio). */
function* shakeTwice(speed: number, amp: number, low = false): Steps {
  let c = 0;
  for (const [size, frames] of [[6, 30], [0, 15], [6, 30]] as const)
    for (let n = 0; n <= frames; n++) {
      const a = size ? int(((frames - n) * (low ? amp : size)) / frames) : 0;
      yield { y: low ? sin(c + 192, a) + a : sin(c, a) };
      if (n < frames) c = (c + speed) & 0xff;
    }
}
/** Se inclina y avanza. */
function* tipMoveForward(): Steps {
  for (let n = 0; n <= 35; n++)
    yield n < 10 ? { turn: int(n / 2) * 512 } : n <= 29 ? { turn: 4 * 512, x: -sin(int(((n - 10) * 128) / 20), 5) } : { turn: int((35 - n) / 2) * 1024 };
}
/** Se desliza (o sube) mientras se balancea. */
function* wobble(kind: 'pivot' | 'vertical' | 'rising' | 'horizontal', amp: number): Steps {
  for (let n = 0; n <= 100; n++) {
    const a = int((n * 256) / 100);
    const turn = sin(kind === 'pivot' ? a : int((n * 512) / 100) & 0xff, 3276);
    yield kind === 'horizontal' ? { x: sin(a, amp), turn } : { y: kind === 'rising' ? -sin(a >> 1, amp * 2) : sin(a, amp), turn };
  }
}
/** Se aplasta y bota. */
function* squishBounce(t: number): Steps {
  for (let n = 0, up = 0, c = 0; n <= t * 3; n++) {
    const sy = sin(c, 32) + 256;
    if (n > t && n < t * 2) up += int(128 / t);
    yield { sx: 256 - sin(c, 32), sy, y: -sin(up, 10) - (sy > 256 ? int((256 - sy) / 8) : 0) };
    c = (c + int(128 / t)) & 0xff;
  }
}
/** Encoge y crece. */
function* shrinkGrow(times: number, speed: number): Steps {
  for (let n = 0, c = 0; n <= int(128 / speed) * times; n++) {
    const sy = sin(c, 32) + 256;
    yield { sx: sin(c, 48) + 256, sy, y: sy > 256 ? -int((256 - sy) / 8) : 0 };
    c = (c + speed) & 0xff;
  }
}
/** Bota girando. */
function* bounceRotate(turn: number, slow: boolean): Steps {
  const k = slow ? 2 : 1;
  for (const [from, to, frames] of [[0, 8, 8], [8, -8, 12], [-8, 8, 12], [8, -8, 12], [-8, 8, 12], [8, -8, 12], [-8, 0, 12]] as const) {
    const total = frames * k;
    for (let n = 0; n <= total; n++) {
      const x = int(((to - from) * n) / total) + from;
      yield { x, y: -sin(int((n * 128) / total), 10), turn: -int((turn * x) / 8) };
    }
  }
}
/** Coge carrera y embiste. */
function* backAndLunge(): Steps {
  let x = 0;
  while (++x <= 7) yield { x };
  x = 8;
  yield { x };
  let v = 2;
  do {
    x -= v++;
    yield { x };
  } while (x > 0);
  let count = 0;
  for (let rest = x, w = v; ;) {
    rest -= w++;
    count++;
    if (rest <= -8) break;
  }
  let step = 1;
  let turn = 0;
  while (x >= -8) {
    x -= v++;
    turn = int((step * 6) / count);
    step = Math.min(count, step + 1);
    if (x < -8) {
      yield { x: -8, turn: turn * 256 };
      break;
    }
    yield { x, turn: turn * 256 };
  }
  x = -8;
  for (let n = 0, d = 2; n < 12; n++, d = -d) yield { x: (x += d), turn: turn * 256 };
  while (turn > 0) yield { x, turn: (turn = Math.max(0, turn - 2)) * 256 };
  while ((x += 2) <= 0) yield { x };
}
/** Da una voltereta hacia atrás. */
function* backFlip(): Steps {
  for (let n = 1; n <= 8; n++) yield { x: n, y: -n };
  for (let c = 0; c <= 64; c += 8) yield { x: cos(c, 16) - 8, y: sin(c, 16) - 8 };
  for (let n = 0; n < 10; n++) yield { x: -8, y: 8 };
  for (let c = 160; c > 32; c -= 4) yield { x: cos(c, 5) - 4, y: -sin(c, 5) + 4, turn: (c - 36) * 512 };
}
/** Parpadea. */
function* flicker(): Steps {
  for (let n = 0; n < 20; n++) for (let k = 0; k < 3; k++) yield { hidden: n % 2 === 0 };
}
/** Desaparece a ratos cada vez más largos. */
function* flickerIncreasing(): Steps {
  for (let n = 0; n <= 10; n++) {
    for (let k = 0; k < n; k++) yield { hidden: true };
    yield {};
  }
}
/** Da una voltereta grande hacia atrás. */
function* backFlipBig(): Steps {
  for (let n = 1; n <= 16; n++) yield { x: -n, y: n };
  for (let c = 156; c >= 32; c -= 4) yield { x: cos(c, 22), y: -sin(c, 22), turn: (c - 32) * 512 };
  for (let n = 14; n >= 0; n--) yield { x: n, y: -n };
}
/** Da una voltereta hacia delante. */
function* frontFlip(): Steps {
  for (let n = 1; n <= 16; n++) yield { x: n, y: -n };
  let x = 16;
  for (let c = 16; ; c += 16) {
    x = Math.max(-16, x - 2);
    yield { x, y: -x, turn: c << 8 };
    if (x === -16) break;
  }
  for (let n = 15; n >= 0; n--) yield { x: -n, y: n };
}
/** Rebota dando tumbos. */
function* tumbling(speed: number): Steps {
  let x = 0;
  let y = 0;
  let dx = -1;
  let dy = -1;
  let hits = 0;
  for (let c = 8; ; c += 8) {
    x += speed * 2 * dx;
    y += speed * dy;
    if (Math.abs(x) >= 16) {
      x = dx * 16;
      dx = -dx;
      hits++;
    } else if (Math.abs(y) >= 16) {
      y = dy * 16;
      dy = -dy;
      hits++;
    }
    if (hits > 5 && x <= 0) return;
    yield { x, y, turn: c << 8 };
  }
}
/** Se mueve haciendo un ocho. */
function* figure8(): Steps {
  for (let c = 4; c <= 255; c += 4) yield { x: -sin(c, 16), y: -sin(c * 2, 8), sx: c > 64 && c <= 192 ? -256 : 256 };
}
const YELLOW = 0xffff00;
/** Destella, con esas duraciones; quizá temblando. */
function* flashes(data: readonly number[], shaking = false): Steps {
  // Duraciones alternas: sin color, amarillo, sin color…
  let n = 0;
  let side = 1;
  for (const [i, frames] of data.entries())
    for (let k = 0; k <= frames; k++) {
      if (n > 0 && n % 3 === 0) side = -side;
      n++;
      yield { blend: i % 2 ? 16 : 0, color: YELLOW, ...(shaking ? { x: side } : {}) };
    }
}
/** Se mece girando. */
function* swing(frames: number, runs: number, convex = false): Steps {
  for (let r = 0; r < runs; r++)
    for (let n = 0; n <= frames; n++) {
      const a = int((n * 256) / frames);
      yield { x: -sin(a, 10), turn: convex ? -sin(a, 3276) : sin(a, 3276) };
    }
}
/** Se levanta girando y cae de golpe. */
function* rotateUpSlamDown(): Steps {
  // centerToCornerVecX de un sprite afín doble de 64×64: -64.
  const r = 89;
  const at = (c: number): MonPose => ({ x: r + cos(c, r), y: -sin(c, r), turn: (c - 128) << 8 });
  for (let c = 127; c >= 120; c--) yield at(c);
  for (let n = 0; n < 21; n++) yield at(120);
  for (let c = 122; c < 128; c += 2) yield at(c);
  yield* shake(60, 3, true);
}
/** Se aplasta mucho. */
function* deepSquish(): Steps {
  for (let c = 0; c <= 128; c += 4) yield { sx: 256 - sin(c, 32), sy: 256 + sin(c, 256), y: sin(c, 16) };
  for (let c = 4; c <= 128; c += 4) yield { sx: 256 + sin(c, 128), sy: 256 - sin(c, 32), y: -sin(c, 8) };
}
/** Salta de un lado a otro. */
function* horizontalJumps(): Steps {
  for (let c = 0; c <= 512; c += 12) {
    const r = c % 128;
    const x = [-int((r * 8) / 128), int(r / 16) - 8, int(r / 16), 8 - int((r * 8) / 128)][int(c / 128)] ?? 0;
    yield { x, y: -sin(r, 8) };
  }
}
/** Salta de lado estirándose. */
function* jumpsStretch(side: number): Steps {
  for (let c = 0; c <= 128; c += 12) yield { x: int((8 * side * (c % 128)) / 128), y: -sin(c % 128, 8) };
  let x = 8 * side;
  for (let n = 0, up = 0, c = 0; n <= 48; n++, c = (c + 8) & 0xff) {
    const sy = sin(c, 64) + 256;
    if (n >= 16 && n <= 31) {
      up += 8;
      x -= side;
    }
    yield { x, y: -sin(up, 20) - (sy > 256 ? int((256 - sy) / 8) : 0), sx: 256 - sin(c, 32), sy };
  }
  for (let c = 0; c <= 128; c += 12) yield { x: int((side * (c % 128) * 8) / 128) - 8 * side, y: -sin(c % 128, 8) };
}
/** Gira a un lado y al otro. */
function* rotateSides(speed: number, runs: number, up = false): Steps {
  for (let r = 0; r < runs; r++) for (let c = 0; c <= 254; c += speed) yield { x: -sin(c, 16), y: up ? -sin(c % 128, 16) : 0, turn: sin(c, 32) << 8 };
}
/** Se inclina y avanza a saltitos. */
function* tipHopForward(): Steps {
  for (let c = 4; c <= 32; c += 4) yield { turn: c << 8 };
  for (let c = 0; c <= 512; c += 12) yield { x: -int((c * 16) / 512), y: -sin(c % 128, 4), turn: 32 << 8 };
  for (let c = 30; c >= 0; c -= 2) yield { x: -sin(c * 2, 16), turn: c << 8 };
}
/** Se sacude sobre una esquina. */
function* pivotShake(): Steps {
  for (let c = 16; c <= 256; c += 16) yield { x: -sin(c % 128, 8), y: -sin(c % 128, 8), turn: sin(c % 128, 16) << 8 };
}
/** Se inclina y se sacude. */
function* tipAndShake(): Steps {
  const at = (c: number): MonPose => ({ x: sin(c, 8), y: -sin(c, 8), turn: -c << 8 });
  for (let c = 2; c <= 26; c += 2) yield at(c);
  for (let n = 0; n < 5; n++) yield at(26);
  for (let c = 28; c <= 34; c += 2) yield at(c);
  let c = 34;
  for (let d = 1, turns = 0; turns <= 9;) {
    c += d * 4;
    if (c <= 28 || c >= 36) {
      d = -d;
      turns++;
    }
    yield at(c);
  }
  for (c = 32; c > 0; c -= 2) yield at(c);
}
/** Tiembla de esquina a esquina. */
function* vibrateCorners(): Steps {
  for (let n = 0; n <= 40; n++) {
    const d = sin(int((n * 128) / 40), 16) * (n & 1 ? -1 : 1);
    yield n % 4 < 2 ? { x: d, y: -d } : { x: -d, y: -d };
  }
}
/** Crece a tirones. */
function* growInStages(): Steps {
  let stage = 0;
  let c = 0;
  const same = (s: number): MonPose => ({ sx: 256 - s, sy: 256 - s });
  while (stage < 3) {
    const v = sin(c, 64);
    let pause = 0;
    if (c > 63) {
      stage = 3;
      pause = 10;
    } else if (v > 48 && stage === 1) [stage, pause] = [2, 20];
    else if (v > 16 && stage === 0) [stage, pause] = [1, 20];
    yield same(v);
    c += 2;
    while (pause > 0) {
      pause--;
      yield same(stage === 3 ? v : sin(c - int((8 * pause) / 20), 64));
    }
  }
  for (c = 2; c <= 64; c += 2) yield same(cos(c, 64));
}
/** Va y viene como un muelle. */
function* spring(until: number, speed: number, amp: number, repeated: boolean, vertical = false): Steps {
  for (let c = 0; c <= until;) {
    const d = sin(c, amp);
    c += speed;
    const s = 256 + (repeated ? sin((c % 64) * 2, 128) : sin(c % 128, 96));
    yield vertical ? { y: d, sy: s } : { x: d, sx: s };
  }
}
/** Sube como un muelle. */
function* springRising(): Steps {
  for (let c = 8; c <= 64; c += 8) yield { sy: 256 + sin(c, 128) };
  let y = 0;
  for (let k = 0; k < 3; k++)
    for (let c = 4; c <= 96; c += 4) {
      if (c < 96) y = -(k * 4) - sin(c, 8);
      yield { y, sy: 256 + (c >= 96 ? 128 : c > 63 ? -cos((c - 64) * 2 + c, 128) : cos(c, 128)) };
    }
  for (let c = 8; c < 64; c += 8) yield { y: -cos(c, 12), sy: 256 + cos(c, 128) };
}
/** Se desliza mientras cambia de tamaño. */
function* scaleSlide(kind: 'shrink' | 'lunge' | 'circle'): Steps {
  for (let c = 0; c <= 512;) {
    const x = kind === 'shrink' ? sin(c, 8) : kind === 'lunge' ? -sin((c % 256) >> 1, 16) : -sin(c, 8);
    c += 8;
    const s = 256 + (kind === 'shrink' ? sin(c % 128, 96) : kind === 'lunge' ? -sin((c % 256) >> 1, 64) : sin((c % 256) >> 1, 96));
    yield { x, sx: s, sy: s };
  }
}
/** Va y vuelve a 16 píxeles, dando saltitos (hacia arriba) o temblando (hacia abajo). */
function* hops(speed: number, right: boolean, wrap = 128): Steps {
  for (let c = 0; c <= 2048; c += speed) {
    const r = c % 512;
    const k = int(c / 512) % 4;
    const out = [int(r / 32), 16 - int((r * 16) / 512), -int((r * 16) / 512), int(r / 32) - 16][right ? k : (k + 2) % 4] ?? 0;
    yield { x: out, y: right ? sin(c % wrap, 4) : -sin(c % wrap, 4) };
  }
}
/** Dibuja una flor de cuatro pétalos. */
function* fourPetal(): Steps {
  let k = 0;
  let c = 64;
  for (;;) {
    c += 8;
    if (c > (k === 4 ? 63 : 127)) {
      c = 0;
      k++;
    }
    if (k > 4) return;
    yield k === 1 ? { x: -cos(c, 8), y: sin(c, 8) - 8 }
      : k === 2 ? { x: sin(c + 128, 8) + 8, y: -cos(c, 8) }
        : k === 3 ? { x: cos(c, 8), y: sin(c + 128, 8) + 8 }
          : { x: sin(c, 8) - 8, y: cos(c, 8) };
  }
}
/** Estirarse con un temblor en medio: a lo alto, a lo ancho o las dos cosas. */
function* bothEnds(kind: 'v' | 'h' | 'both', runs: number, frames: number, amp: number): Steps {
  for (let r = 0; r < runs; r++)
    for (let n = 0, w = 0; n <= frames; n++) {
      const a = int((n * 128) / frames);
      const quarter = int(frames / 4);
      const b = n >= quarter && n < quarter * 3 ? (w += 51) & 0xff : 0;
      const wide = 256 - sin(a, amp) - sin(b, int(amp / 5) * 2);
      const tall = 256 - sin(a, amp) - sin(b, int(amp / 5));
      yield kind === 'v' ? { sx: 256 + sin(a, 16), sy: tall } : kind === 'h' ? { sx: wide } : { sx: wide, sy: tall };
    }
}
/** Crece y vuelve. */
function* grow(speed: number, runs: number): Steps {
  for (let r = 0; r < runs; r++)
    for (let c = speed; c <= 256; c += speed) {
      const s = 256 - sin(c >> 1, 64);
      yield { sx: s, sy: s };
    }
}
/** Se mueve en un arco hacia abajo. */
function* concaveArc(wide: number, tall: number, speed: number, runs: number): Steps {
  for (let c = 0, r = runs; ;) {
    if (c > 255) {
      if (r-- <= 1) return;
      c %= 256;
    }
    yield { x: -sin(c, wide), y: tall - Math.abs(sin(c + 192, tall)) };
    c += speed;
  }
}
/** Se mueve en un arco hacia arriba. */
function* convexArc(speed: number, runs: number): Steps {
  for (let r = 1; r <= runs; r++)
    for (let c = 0; c <= 256; c += speed) {
      const x = sin(c >> 1, 16);
      yield { x: r % 2 ? -x : x, y: c > 159 ? -sin(c, 8) : c > 95 ? sin(96, 6) - sin((c - 96) * 2, 4) : sin(c, 6) };
    }
}
/** Se agacha y se levanta. */
function* dip(frames: number, runs: number): Steps {
  for (let r = 0; r < runs; r++)
    for (let n = r ? 1 : 0; n <= frames; n++) {
      // SetPosForRotation: gira alrededor de un punto 32 píxeles a la izquierda.
      const a = sin(int((n * 128) / frames), 8);
      yield { x: cos(a, 32) - 32, y: sin(a, 32), turn: -a << 8 };
    }
}
/** Encoge temblando. */
function* shrinkVibrate(cycle: number, frames: number): Steps {
  for (let n = 0; n <= frames; n++) {
    const d = sin(int(((n % cycle) * 256) / cycle), n % 2 ? 8 : 32);
    yield { sx: d + 256, sy: d + 256, y: int(d / 8) };
  }
}
/** Da un tirón a un lado y tiembla. */
function* joltRight(size: number, back: number, count: number, amp: number): Steps {
  let x = 0;
  while (x > -size) yield { x: (x = Math.max(-size, x - back)) };
  let v = 2;
  while (x <= size) {
    x += v++;
    yield { x: Math.min(x, size) };
  }
  x = size;
  for (let n = 0, d = amp; n < count; n++, d = -d) yield { x: (x += d) };
  while (x > 0) yield { x: (x = Math.max(0, x - 2)) };
}
/** Se sacude mientras se tiñe de un color. */
function* shakeGlow(color: number, frames: number, runs: number): Steps {
  const from = (128 - frames * runs) / 2;
  let run = 0;
  let k = 0;
  let blend = 0;
  for (let n = 0; n <= 128; n++) {
    if (n % 2 === 0) blend = sin(n, 12);
    let x = 0;
    if (n >= from && run < runs) {
      if (k > frames) {
        run++;
        k = 0;
      } else x = (run % 2 ? -1 : 1) * sin(int((k++ * 384) / frames) % 256, 6);
    }
    yield { x, blend, color };
  }
}

const RGB = { black: 0, white: 0xffffff, red: 0xff0000, green: 0x00ff00, blue: 0x0000ff, purple: 0xff00ff, orange: 0xffb500 } as const;
const FLASH_NORMAL = [5, 1, 15, 4, 2, 2, 2, 2, 2, 2, 2, 2, 2];
const FLASH_FAST = [1, 2, 15, 1, 15, 1, 15, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
const FLASH_SLOW = [1, 1, 20, 1, 20, 1, 20, 1, 1];

/** sMonAnimFunctions, por su nombre (ANIM_*). */
const ANIMATIONS: Readonly<Record<string, () => Steps>> = {
  V_SQUISH_AND_BOUNCE: () => squishBounce(16), V_SQUISH_AND_BOUNCE_SLOW: () => squishBounce(32),
  CIRCULAR_STRETCH_TWICE: stretchTwice,
  H_VIBRATE: () => vibrate(6), H_VIBRATE_FAST: () => vibrate(9), H_VIBRATE_FASTEST: () => vibrate(12),
  H_SLIDE: () => slide(40), H_SLIDE_SLOW: () => slide(80), H_SLIDE_FAST: () => slide(20),
  V_SLIDE: () => slide(40, true), V_SLIDE_SLOW: () => slide(80, true),
  BOUNCE_ROTATE_TO_SIDES: () => bounceRotate(4096, false), BOUNCE_ROTATE_TO_SIDES_SLOW: () => bounceRotate(4096, true),
  BOUNCE_ROTATE_TO_SIDES_SMALL: () => bounceRotate(2048, false), BOUNCE_ROTATE_TO_SIDES_SMALL_SLOW: () => bounceRotate(2048, true),
  V_JUMPS_H_JUMPS: verticalThenSideJumps, V_JUMPS_BIG: () => jumps(4), V_JUMPS_SMALL: () => jumps(3),
  ROTATE_TO_SIDES: () => rotateSides(2, 1), ROTATE_TO_SIDES_FAST: () => rotateSides(4, 1), ROTATE_TO_SIDES_TWICE: () => rotateSides(4, 2),
  ROTATE_UP_TO_SIDES: () => rotateSides(8, 1, true),
  GROW_VIBRATE: growVibrate, ZIGZAG_FAST: () => path(ZIGZAG), ZIGZAG_SLOW: () => path(ZIGZAG, 2),
  SWING_CONCAVE: () => swing(100, 1), SWING_CONCAVE_FAST: () => swing(50, 2), SWING_CONCAVE_FAST_SHORT: () => swing(50, 1),
  SWING_CONVEX: () => swing(100, 1, true), SWING_CONVEX_FAST: () => swing(50, 2, true), SWING_CONVEX_FAST_SHORT: () => swing(50, 1, true),
  H_SHAKE: () => shake(60, 3), H_SHAKE_SLOW: () => shake(30, 3), H_SHAKE_FAST: () => shake(70, 6),
  V_SHAKE: () => shake(60, 3, true), V_SHAKE_SLOW: () => shake(30, 3, true),
  V_SHAKE_BACK: () => shakeBack(60, 3), V_SHAKE_BACK_SLOW: () => shakeBack(30, 3), V_SHAKE_BACK_FAST: () => shakeBack(70, 6),
  V_SHAKE_TWICE: () => shakeTwice(48, 6), V_SHAKE_TWICE_SLOW: () => shakeTwice(24, 6),
  V_SHAKE_LOW_TWICE: () => shakeTwice(40, 6, true), V_SHAKE_LOW_TWICE_SLOW: () => shakeTwice(24, 6, true), V_SHAKE_LOW_TWICE_FAST: () => shakeTwice(56, 9, true),
  V_SHAKE_H_SLIDE: () => hops(48, true), V_SHAKE_H_SLIDE_SLOW: () => hops(24, true), V_SHAKE_H_SLIDE_FAST: () => hops(64, true, 96),
  CIRCULAR_VIBRATE: circularVibrate, TWIST: () => twist(512), TWIST_TWICE: () => repeat(2, () => twist(1024)),
  SHRINK_GROW: () => shrinkGrow(3, 8), SHRINK_GROW_FAST: () => shrinkGrow(5, 8), SHRINK_GROW_SLOW: () => shrinkGrow(3, 4),
  CIRCLE_C_CLOCKWISE: () => circle(512, 6, 24), CIRCLE_C_CLOCKWISE_SLOW: () => circle(512, 3, 12), CIRCLE_C_CLOCKWISE_LONG: () => circle(1024, 6, 24),
  GLOW_BLACK: () => glow(RGB.black, 16, 1), GLOW_ORANGE: () => glow(RGB.orange, 12, 2), GLOW_RED: () => glow(RGB.red, 12, 2),
  GLOW_BLUE: () => glow(RGB.blue, 12, 2), GLOW_YELLOW: () => glow(YELLOW, 12, 2), GLOW_PURPLE: () => glow(RGB.purple, 12, 2),
  H_STRETCH: horizontalStretch, V_STRETCH: verticalStretch, TIP_MOVE_FORWARD: tipMoveForward,
  RISING_WOBBLE: () => wobble('rising', 5), H_PIVOT: () => wobble('pivot', 10), H_SLIDE_WOBBLE: () => wobble('horizontal', 8),
  V_SLIDE_WOBBLE: () => wobble('vertical', 10), V_SLIDE_WOBBLE_SMALL: () => wobble('vertical', 5),
  SPIN: () => spin(60, 30), SPIN_LONG: () => spin(60, 20),
  BACK_AND_LUNGE: backAndLunge, BACK_FLIP: backFlip, BACK_FLIP_BIG: backFlipBig, FRONT_FLIP: frontFlip,
  FLICKER: flicker, FLICKER_INCREASING: flickerIncreasing,
  TUMBLING_FRONT_FLIP: () => tumbling(2), TUMBLING_FRONT_FLIP_TWICE: () => repeat(2, () => tumbling(1)),
  FIGURE_8: figure8, FLASH_YELLOW: () => flashes(FLASH_NORMAL), ROTATE_UP_SLAM_DOWN: rotateUpSlamDown,
  DEEP_V_SQUISH_AND_BOUNCE: deepSquish, DEEP_V_SQUISH_AND_BOUNCE_TWICE: () => repeat(2, deepSquish),
  H_JUMPS: horizontalJumps, H_JUMPS_V_STRETCH: () => jumpsStretch(-1), H_JUMPS_V_STRETCH_TWICE: () => repeat(2, () => jumpsStretch(1)),
  TIP_HOP_FORWARD: tipHopForward, PIVOT_SHAKE: pivotShake, TIP_AND_SHAKE: tipAndShake, VIBRATE_TO_CORNERS: vibrateCorners,
  GROW_IN_STAGES: growInStages, GROW: () => grow(4, 1), GROW_TWICE: () => grow(8, 2),
  V_SPRING: () => spring(512, 8, 8, false, true), V_REPEATED_SPRING: () => spring(256, 4, 16, true, true), SPRING_RISING: springRising,
  H_SPRING: () => spring(512, 8, 8, false), H_SPRING_FAST: () => spring(512, 8, 16, false), H_SPRING_SLOW: () => spring(256, 4, 16, false),
  H_REPEATED_SPRING: () => spring(512, 8, 8, true), H_REPEATED_SPRING_FAST: () => spring(512, 8, 16, true), H_REPEATED_SPRING_SLOW: () => spring(256, 4, 16, true),
  H_SLIDE_SHRINK: () => scaleSlide('shrink'), LUNGE_GROW: () => scaleSlide('lunge'), CIRCLE_INTO_BG: () => scaleSlide('circle'),
  RAPID_H_HOPS: () => hops(24, false), FOUR_PETAL: fourPetal,
  V_STRETCH_BOTH_ENDS: () => bothEnds('v', 1, 30, 60), V_STRETCH_BOTH_ENDS_SLOW: () => bothEnds('v', 1, 40, 40), V_STRETCH_BOTH_ENDS_TWICE: () => bothEnds('v', 2, 20, 70),
  H_STRETCH_FAR: () => bothEnds('h', 1, 30, 60), H_STRETCH_FAR_SLOW: () => bothEnds('h', 1, 40, 40), H_STRETCH_FAR_TWICE: () => bothEnds('h', 2, 20, 70),
  GROW_STUTTER: () => bothEnds('both', 1, 30, 60), GROW_STUTTER_SLOW: () => bothEnds('both', 1, 40, 40), GROW_STUTTER_TWICE: () => bothEnds('both', 2, 20, 70),
  TRIANGLE_DOWN: () => triangleDown(2, 1), TRIANGLE_DOWN_SLOW: () => triangleDown(1, 1), TRIANGLE_DOWN_TWICE: () => triangleDown(2, 2),
  CONCAVE_ARC_LARGE: () => concaveArc(12, 12, 6, 1), CONCAVE_ARC_LARGE_SLOW: () => concaveArc(12, 12, 4, 1), CONCAVE_ARC_LARGE_TWICE: () => concaveArc(12, 12, 8, 2),
  CONCAVE_ARC_SMALL: () => concaveArc(4, 6, 6, 1), CONCAVE_ARC_SMALL_SLOW: () => concaveArc(4, 6, 4, 1), CONCAVE_ARC_SMALL_TWICE: () => concaveArc(4, 6, 8, 2),
  CONVEX_DOUBLE_ARC: () => convexArc(6, 2), CONVEX_DOUBLE_ARC_SLOW: () => convexArc(4, 2), CONVEX_DOUBLE_ARC_TWICE: () => convexArc(8, 3),
  H_DIP: () => dip(60, 1), H_DIP_FAST: () => dip(90, 1), H_DIP_TWICE: () => dip(30, 2),
  SHRINK_GROW_VIBRATE: () => shrinkVibrate(40, 40), SHRINK_GROW_VIBRATE_FAST: () => shrinkVibrate(40, 80), SHRINK_GROW_VIBRATE_SLOW: () => shrinkVibrate(80, 80),
  JOLT_RIGHT: () => joltRight(8, 1, 12, 2), JOLT_RIGHT_FAST: () => joltRight(12, 2, 16, 4), JOLT_RIGHT_SLOW: () => joltRight(6, 1, 6, 2),
  SHAKE_FLASH_YELLOW: () => flashes(FLASH_NORMAL, true), SHAKE_FLASH_YELLOW_FAST: () => flashes(FLASH_FAST, true), SHAKE_FLASH_YELLOW_SLOW: () => flashes(FLASH_SLOW, true),
  ...Object.fromEntries((['red', 'green', 'blue'] as const).flatMap((c) => [
    [`SHAKE_GLOW_${c.toUpperCase()}_FAST`, () => shakeGlow(RGB[c], 10, 2)],
    [`SHAKE_GLOW_${c.toUpperCase()}`, () => shakeGlow(RGB[c], 20, 1)],
    [`SHAKE_GLOW_${c.toUpperCase()}_SLOW`, () => shakeGlow(RGB[c], 80, 1)],
  ])),
  SHAKE_GLOW_BLACK_SLOW: () => shakeGlow(RGB.black, 80, 1), SHAKE_GLOW_WHITE_SLOW: () => shakeGlow(RGB.white, 80, 1), SHAKE_GLOW_PURPLE_SLOW: () => shakeGlow(RGB.purple, 80, 1),
};

/** Las poses de una animación (ANIM_*), o null si no existe. */
export const monPoses = (id: string): Generator<MonPose, void> | null => ANIMATIONS[id]?.() ?? null;
