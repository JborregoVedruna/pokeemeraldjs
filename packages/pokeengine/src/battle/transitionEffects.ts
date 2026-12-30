/**
 * Las transiciones de entrada al combate (battle_transition.c y battle_transition_frontier.c), dibujadas píxel a píxel
 * sobre una foto de la pantalla (240×160). Cada una es un generador: una vuelta, un fotograma.
 */

export const TW = 240;
export const TH = 160;

/** Una capa del original: el índice de color de cada píxel (0, transparente). */
export interface IndexedLayer {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
}
export type TransitionPalette = readonly number[];

/** Foto de un entrenador (mugshot): sus píxeles en RGBA y cómo se coloca. */
export interface MugshotPic {
  readonly width: number;
  readonly pixels: Uint32Array;
  readonly x: number;
  readonly y: number;
  /** Escala del original (512: el doble). */
  readonly scale: number;
}

/** Un dibujo suelto, con sus píxeles en RGBA. */
export interface PlainPicture { readonly width: number; readonly height: number; readonly pixels: Uint32Array }

/** Lo que se ve en la presentación propia de un rival. */
export interface ShowcaseInput {
  /** La franja: sus dibujos, uno debajo de otro, que se turnan. */
  readonly band: PlainPicture;
  readonly picture: PlainPicture;
  /** El «VS»: el corriente y, a su lado, el del golpe final. */
  readonly versus: PlainPicture;
  /** Enseña su nombre, de 0 (no se ve) a 1. */
  readonly name: (shown: number) => void;
}

export interface TransitionInput {
  readonly source: Uint32Array;
  /** Las capas por su nombre (battle_transitions/*.png). */
  readonly layer: (name: string) => IndexedLayer;
  readonly palette: (name: string) => readonly TransitionPalette[];
  readonly random: (n: number) => number;
  readonly sound: (id: string) => void;
  readonly mugshots?: { readonly opponents: readonly MugshotPic[]; readonly players: readonly MugshotPic[]; readonly palette: TransitionPalette };
  readonly showcase?: ShowcaseInput;
}
export type TransitionFrames = Generator<void, void>;

const sine = Array.from({ length: 256 }, (_, i) => Math.round(Math.sin((i * Math.PI) / 128) * 256));
/** El seno del original: ángulo de 0 a 255, con esa amplitud. */
const sin = (i: number, amp: number): number => (amp * sine[i & 0xff]!) >> 8;

const BLACK = 0xff000000;
const WHITE = 0xffffffff;
/** 0xRRGGBB a ABGR (el orden de ImageData). */
const abgr = (c: number): number => (0xff000000 | ((c & 0xff) << 16) | (c & 0xff00) | ((c >> 16) & 0xff)) >>> 0;
/** `a` con `k`/16 de `b`. */
const mix = (a: number, b: number, k: number): number => {
  if (k <= 0) return a;
  if (k >= 16) return b;
  const ch = (s: number): number => {
    const p = (a >>> s) & 0xff;
    return (p + ((((b >>> s) & 0xff) - p) * k) / 16) & 0xff;
  };
  return (BLACK | (ch(16) << 16) | (ch(8) << 8) | ch(0)) >>> 0;
};

/** BeginNormalPaletteFade(delay, 0, 16): lo fundido que está tras `n` fotogramas. */
const fadeLevel = (n: number, delay: number): number => Math.min(16, Math.floor(n / (2 * (Math.max(0, delay) + 1))) * (2 + Math.max(0, -delay)));

/**
 * El lienzo de una transición: la pantalla de partida, la que se va dibujando y las operaciones de la consola (ventanas,
 * mezclas, desplazamientos por línea).
 */
export class TransitionCanvas {
  readonly out = new Uint32Array(TW * TH);
  constructor(readonly input: TransitionInput) {
    this.out.set(input.source);
  }

  /** La foto, con cada línea movida (el fondo da la vuelta). */
  scene(dx?: (y: number) => number, dy?: (y: number) => number): void {
    const { source } = this.input;
    for (let y = 0; y < TH; y++) {
      const sy = dy ? (((y + dy(y)) % TH) + TH) % TH : y;
      const shift = dx ? ((dx(y) % TW) + TW) % TW : 0;
      for (let x = 0; x < TW; x++) this.out[y * TW + x] = source[sy * TW + ((x + shift) % TW)]!;
    }
  }

  /** Llena la pantalla de un color. */
  fill(color: number): void {
    this.out.fill(color);
  }

  /** Tiñe toda la pantalla de un color, de 0 a 16. */
  shade(color: number, level: number): void {
    if (level <= 0) return;
    for (let i = 0; i < this.out.length; i++) this.out[i] = mix(this.out[i]!, color, level);
  }

  /** En negro lo que queda en cada línea entre `from` y `to` (`inside`) o fuera. */
  mask(span: (y: number) => readonly [number, number], inside: boolean): void {
    for (let y = 0; y < TH; y++) {
      const [from, to] = span(y);
      for (let x = 0; x < TW; x++) if ((x >= from && x < to) === inside) this.out[y * TW + x] = BLACK;
    }
  }

  /** Tapa lo de dentro o lo de fuera de un círculo en el centro. */
  circle(radius: number, inside: boolean): void {
    this.mask((y) => {
      const dy = y - TH / 2;
      const half = Math.abs(dy) > radius ? -1 : Math.floor(Math.sqrt(radius * radius - dy * dy));
      return half < 0 ? [0, 0] : [TW / 2 - half, TW / 2 + half];
    }, inside);
  }

  /** Una capa con su paleta: `eva` de 16 suyos y `evb` de lo de debajo. */
  draw(layer: IndexedLayer, palette: TransitionPalette, options: { dx?: (y: number) => number; dy?: (y: number) => number; eva?: number; evb?: number; rows?: readonly [number, number]; clip?: (y: number) => readonly [number, number] } = {}): void {
    const colors = palette.map(abgr);
    const eva = options.eva ?? 16;
    const evb = options.evb ?? 0;
    const [top, bottom] = options.rows ?? [0, TH];
    for (let y = top; y < bottom; y++) {
      const [from, to] = options.clip?.(y) ?? [0, TW];
      const sy = (((y + (options.dy?.(y) ?? 0)) % layer.height) + layer.height) % layer.height;
      const shift = options.dx?.(y) ?? 0;
      for (let x = Math.max(0, from); x < Math.min(TW, to); x++) {
        const px = layer.pixels[sy * layer.width + ((((x + shift) % layer.width) + layer.width) % layer.width)]!;
        if (!px) continue;
        const i = y * TW + x;
        this.out[i] = eva >= 16 && evb <= 0 ? colors[px]! : add(colors[px]!, eva, this.out[i]!, evb);
      }
    }
  }

  /** Un trozo de una capa en un sitio. */
  stamp(layer: IndexedLayer, palette: TransitionPalette, x0: number, y0: number, from = 0, rows = layer.height, wrap = 0): void {
    const colors = palette.map(abgr);
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < layer.width; x++) {
        const px = layer.pixels[(from + y) * layer.width + x]!;
        if (!px) continue;
        const X = wrap ? (((x0 + x) % wrap) + wrap) % wrap : x0 + x;
        const Y = wrap ? (((y0 + y) % wrap) + wrap) % wrap : y0 + y;
        if (X >= 0 && Y >= 0 && X < TW && Y < TH) this.out[Y * TW + X] = colors[px]!;
      }
  }

  /** Girada alrededor de su centro (65536 por vuelta). */
  rotated(layer: IndexedLayer, palette: TransitionPalette, cx: number, cy: number, turn: number): void {
    const colors = palette.map(abgr);
    const a = (turn * Math.PI) / 32768;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const half = layer.width / 2;
    for (let y = -half; y < half; y++)
      for (let x = -half; x < half; x++) {
        const sx = Math.floor(c * x - s * y + half);
        const sy = Math.floor(s * x + c * y + half);
        if (sx < 0 || sy < 0 || sx >= layer.width || sy >= layer.height) continue;
        const px = layer.pixels[sy * layer.width + sx]!;
        const [X, Y] = [cx + x, cy + y];
        if (px && X >= 0 && Y >= 0 && X < TW && Y < TH) this.out[Y * TW + X] = colors[px]!;
      }
  }

  /** Un trozo de un dibujo con su centro en (cx, cy), ampliado `scale` veces y con `dark`/16 de negro. */
  picture({ width, pixels }: PlainPicture, [left, top, w, h]: readonly [number, number, number, number], cx: number, cy: number, scale = 1, dark = 0): void {
    const [across, down] = [Math.round(w * scale), Math.round(h * scale)];
    for (let y = 0; y < down; y++)
      for (let x = 0; x < across; x++) {
        const px = pixels[(top + Math.floor(y / scale)) * width + left + Math.floor(x / scale)]!;
        const [X, Y] = [Math.round(cx - across / 2) + x, Math.round(cy - down / 2) + y];
        if (px >>> 24 && X >= 0 && Y >= 0 && X < TW && Y < TH) this.out[Y * TW + X] = mix(px, BLACK, dark);
      }
  }

  /** La mitad de arriba de la foto (64×32) ampliada; con `flip`, en espejo. */
  mugshot(pic: MugshotPic, cx: number, cy: number, flip: boolean): void {
    const k = pic.scale / 256;
    for (let y = -32; y < 32; y++)
      for (let x = -64; x < 64; x++) {
        const sx = Math.floor((flip ? -x - 1 : x) / k + 32);
        const sy = Math.floor(y / k + 16);
        if (sx < 0 || sx >= 64 || sy < 0 || sy >= 32) continue;
        const px = pic.pixels[sy * pic.width + sx]!;
        const [X, Y] = [cx + x, cy + y];
        if (px >>> 24 && X >= 0 && Y >= 0 && X < TW && Y < TH) this.out[Y * TW + X] = px;
      }
  }
}

/** Mezcla del GBA: a·eva + b·evb (de 16), sin pasarse. */
const add = (a: number, eva: number, b: number, evb: number): number => {
  const ch = (s: number): number => Math.min(255, (((a >>> s) & 0xff) * eva + ((b >>> s) & 0xff) * evb) >> 4);
  return (BLACK | (ch(16) << 16) | (ch(8) << 8) | ch(0)) >>> 0;
};

type Effect = (c: TransitionCanvas) => TransitionFrames;

/** Task_Intro: tres parpadeos a gris. */
export function* transitionIntro(c: TransitionCanvas): TransitionFrames {
  const gray = 0xff585858;
  for (let k = 0; k < 3; k++)
    for (const level of [2, 4, 6, 8, 10, 12, 14, 16, 14, 12, 10, 8, 6, 4, 2, 0]) {
      c.scene();
      c.shade(gray, level);
      yield;
    }
}

/** Desenfoca la pantalla hasta el negro (B_TRANSITION_BLUR). */
function* blur(c: TransitionCanvas): TransitionFrames {
  let faded = -1;
  for (let k = 1; k <= 15; k++)
    for (let n = 0; n < 5; n++) {
      const size = (k & 15) + 1;
      c.scene((y) => 0 * y, (y) => -(y % size));
      for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) c.out[y * TW + x] = c.out[y * TW + (x - (x % size))]!;
      if (k >= 10) faded++;
      c.shade(BLACK, fadeLevel(Math.max(0, faded), -1));
      yield;
    }
}

/** Un ondulado mientras se funde a negro. */
function* waves(c: TransitionCanvas, vertical: boolean, offset: (n: number, y: number) => number, fadeFrom: number, delay: number): TransitionFrames {
  for (let n = 0; ; n++) {
    const at = (y: number): number => offset(n, y);
    if (vertical) c.scene(undefined, at);
    else c.scene(at);
    const level = n < fadeFrom ? 0 : fadeLevel(n - fadeFrom, delay);
    c.shade(BLACK, level);
    yield;
    if (level >= 16) return;
  }
}
/** Ondas de lado que crecen (B_TRANSITION_SWIRL). */
const swirl: Effect = (c) => waves(c, false, (n, y) => sin(4 * (n + 1) + 2 * y, 8 * (n + 1)), 0, 4);
/** Líneas que suben y bajan (B_TRANSITION_SHUFFLE). */
const shuffle: Effect = (c) => waves(c, true, (n, y) => sin(((n + y) * 4224) >> 8, (n * 384) >> 8), 0, 4);
/** Ondas de agua (B_TRANSITION_RIPPLE). */
const ripple: Effect = (c) => waves(c, true, (n, y) => sin((n * 0x400 + y * 0x180) >> 8, Math.min(0x2000, n * 0x180) >> 8), 81, -2);

/** El círculo que se cierra (PatternWeave_CircularMask). */
function* closing(c: TransitionCanvas, picture: () => void): TransitionFrames {
  for (let r = 160, v = 256; r > 0;) {
    if (v < 1024) v += 128;
    r = Math.max(0, r - (v >> 8));
    picture();
    c.circle(r, false);
    yield;
  }
}

/** InitPatternWeaveTransition: el dibujo aparece ondulando, se queda `hold` fotogramas y se cierra en círculo. */
const weave = (layer: string, palette: string, hold: number): Effect => function* (c) {
  const image = c.input.layer(layer);
  const colors = c.input.palette(palette)[0]!;
  let eva = 0;
  let evb = 16;
  for (let n = 1; ; n++) {
    if (n % 2 === 1) {
      if (eva < 16) eva++;
      else if (evb > 0) evb--;
    }
    const amp = Math.max(0, 0x4000 - 256 * n) >> 8;
    c.scene();
    c.draw(image, colors, { dx: (y) => sin(8 * n + 132 * y, amp), eva, evb });
    yield;
    if (amp === 0 && evb === 0) break;
  }
  const still = (): void => {
    c.scene();
    c.draw(image, colors);
  };
  for (let n = 0; n < hold; n++) yield;
  yield* closing(c, still);
};

/** Poké Balls que cruzan dejando un rastro negro (B_TRANSITION_POKEBALLS_TRAIL). */
function* pokeballsTrail(c: TransitionCanvas): TransitionFrames {
  const ball = c.input.layer('pokeball');
  const colors = c.input.palette('pokeball')[0]!;
  const trail = abgr(colors[c.input.layer('pokeball_trail').pixels[8 * 8] ?? 0] ?? 0);
  const start = c.input.random(2);
  const balls = [0, 32, 64, 18, 48].map((delay, i) => ({ right: (start + i) % 2 === 1, delay, x: (start + i) % 2 === 1 ? 256 : -16, y: i * 32 + 16, turn: 0 }));
  const covered = new Uint8Array(30 * 5);
  while (balls.some((b) => b.x >= -16 && b.x <= 256)) {
    c.scene();
    for (const [row, b] of balls.entries()) {
      if (b.x < -16 || b.x > 256) continue;
      b.turn += b.right ? 1024 : -1024;
      if (b.delay > 0) {
        b.delay--;
        continue;
      }
      if (b.x >= 0 && b.x < TW) covered[row * 30 + (b.x >> 3)] = 1;
      b.x += b.right ? -8 : 8;
      if (b.x < -15 || b.x > 255) b.x = 999;
    }
    for (let i = 0; i < covered.length; i++)
      if (covered[i]) for (let y = 0; y < 32; y++) c.out.fill(trail, (Math.floor(i / 30) * 32 + y) * TW + (i % 30) * 8, (Math.floor(i / 30) * 32 + y) * TW + (i % 30) * 8 + 8);
    for (const b of balls) if (b.delay === 0 && b.x < 900) c.rotated(ball, colors, b.x, b.y, b.turn);
    yield;
  }
}

/** Línea de InitBlackWipe / UpdateBlackWipe: los puntos de (x0, y0) a (x1, y1). */
class Wipe {
  x: number;
  y: number;
  private readonly mx: number;
  private readonly my: number;
  private readonly dx: number;
  private readonly dy: number;
  private rest = 0;
  constructor(x0: number, y0: number, private readonly x1: number, private readonly y1: number) {
    [this.x, this.y] = [x0, y0];
    this.mx = x1 < x0 ? -1 : 1;
    this.my = y1 < y0 ? -1 : 1;
    [this.dx, this.dy] = [Math.abs(x1 - x0), Math.abs(y1 - y0)];
  }
  /** Un paso; true al llegar. */
  step(): boolean {
    if (this.dx > this.dy) {
      this.x += this.mx;
      this.rest += this.dy;
      if (this.rest > this.dx) {
        this.y += this.my;
        this.rest -= this.dx;
      }
    } else {
      this.y += this.my;
      this.rest += this.dx;
      if (this.rest > this.dy) {
        this.x += this.mx;
        this.rest -= this.dy;
      }
    }
    const doneX = (this.x - this.x1) * this.mx >= 0;
    const doneY = (this.y - this.y1) * this.my >= 0;
    if (doneX) this.x = this.x1;
    if (doneY) this.y = this.y1;
    return doneX && doneY;
  }
}

/** La aguja que barre la pantalla desde las doce, en el sentido del reloj. */
function* clockwise(c: TransitionCanvas): TransitionFrames {
  const [cx, cy] = [TW / 2, TH / 2];
  const ends: [number, number][] = [];
  for (let x = cx; x < TW; x += 16) ends.push([x, 0]);
  for (let y = 0; y < TH; y += 8) ends.push([TW, y]);
  for (let x = TW; x > 0; x -= 16) ends.push([x, TH]);
  for (let y = TH; y > 0; y -= 8) ends.push([0, y]);
  for (let x = 0; x <= cx; x += 16) ends.push([x, 0]);
  const angleOf = (x: number, y: number): number => (Math.atan2(x - cx, cy - y) + 2 * Math.PI) % (2 * Math.PI);
  const angles = new Float32Array(TW * TH);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) angles[y * TW + x] = angleOf(x + 0.5, y + 0.5);
  for (const [i, [x, y]] of ends.entries()) {
    const reached = i > 0 && x <= cx && y === 0 ? (x === cx ? 7 : angleOf(x, y)) : angleOf(x, y);
    c.scene();
    for (let p = 0; p < angles.length; p++) if (angles[p]! < reached) c.out[p] = BLACK;
    yield;
  }
}

/** Un borde ondulado que barre la pantalla (B_TRANSITION_WAVE). */
function* wave(c: TransitionCanvas): TransitionFrames {
  for (let n = 1; ; n++) {
    let done = true;
    const edge = (y: number): number => {
      const x = Math.max(0, Math.min(TW, 8 * n + sin(16 * (n - 1) + 4 * y, 40)));
      if (x < TW) done = false;
      return x;
    };
    c.scene();
    c.mask((y) => [0, edge(y)], true);
    yield;
    if (done) return;
  }
}

/** Corta la pantalla en líneas que se van a los lados (B_TRANSITION_SLICE). */
function* slice(c: TransitionCanvas): TransitionFrames {
  let x = 0;
  let speed = 256;
  let accel = 1;
  while (x < TW) {
    x = Math.min(TW, x + (speed >> 8));
    if (speed <= 0xfff) speed += accel;
    if (accel < 128) accel <<= 1;
    c.scene((y) => (y % 2 ? x : -x));
    c.mask((y) => (y % 2 ? [0, TW - x] : [x, TW]), false);
    yield;
  }
}

/** Barras que se cierran hacia el blanco (B_TRANSITION_WHITE_BARS_FADE). */
function* whiteBars(c: TransitionCanvas): TransitionFrames {
  const bars = [0, 20, 15, 40, 10, 25, 35, 5].map((delay) => ({ delay, x: TW, fade: 0 }));
  for (let n = 0; ; n++) {
    c.scene();
    for (const [i, b] of bars.entries()) {
      if (n >= b.delay) {
        for (let y = i * 20; y < i * 20 + 20; y++) for (let x = b.x; x < TW; x++) c.out[y * TW + x] = mix(c.out[y * TW + x]!, WHITE, b.fade >> 8);
        b.x = Math.max(0, b.x - 16);
        b.fade = Math.min(4096, b.fade + 128);
      }
    }
    yield;
    if (n > 40 + 33 + 8) break;
  }
  for (let k = 1; k <= 16; k++) {
    c.fill(WHITE);
    c.shade(BLACK, k);
    yield;
  }
}

/** Cuadros que encogen (B_TRANSITION_GRID_SQUARES). */
function* gridSquares(c: TransitionCanvas): TransitionFrames {
  const box = c.input.layer('shrinking_box');
  const colors = c.input.palette('pokeball')[0]!;
  for (let k = 0; k <= 14; k++)
    for (let n = 0; n < (k === 14 ? 16 : 3); n++) {
      c.scene();
      for (let y = 0; y < TH; y += 8) for (let x = 0; x < TW; x += 8) c.stamp(box, colors, x, y, Math.min(k, box.height / 8 - 1) * 8, 8);
      yield;
    }
}

/** Cortes en diagonal (B_TRANSITION_ANGLED_WIPES). */
function* angledWipes(c: TransitionCanvas): TransitionFrames {
  const from = new Int16Array(TH);
  const to = new Int16Array(TH).fill(TW);
  const moves = [[56, 0, 0, 160, 0], [104, 160, 240, 88, 1], [240, 72, 56, 0, 1], [0, 32, 144, 160, 0], [144, 160, 184, 0, 1], [56, 0, 168, 160, 0], [168, 160, 48, 0, 1]] as const;
  const pauses = [8, 4, 2, 1, 1, 1, 0];
  const paint = (): void => {
    c.scene();
    c.mask((y) => [from[y]!, to[y]!], false);
  };
  for (const [k, [x0, y0, x1, y1, right]] of moves.entries()) {
    const line = new Wipe(x0, y0, x1, y1);
    for (let finished = false; !finished;) {
      for (let i = 0; i < 16; i++) {
        const y = Math.min(TH - 1, line.y);
        if (right) to[y] = Math.max(from[y]!, Math.min(to[y]!, line.x));
        else from[y] = Math.min(to[y]!, Math.max(from[y]!, line.x));
        if (finished) break;
        finished = line.step();
      }
      paint();
      yield;
    }
    for (let n = 1; n < pauses[k]!; n++) yield;
  }
}

/** Los retratos del jugador y del rival, frente a frente (B_TRANSITION_MUGSHOT). */
function* mugshot(c: TransitionCanvas): TransitionFrames {
  const m = c.input.mugshots;
  if (!m) return yield* blur(c);
  const banner = c.input.layer('mugshot_banner');
  let scroll = 0;
  let top = 1;
  let bottom = TW - 1;
  const draw = (clip?: (y: number) => readonly [number, number]): void => {
    c.scene();
    c.draw(banner, m.palette, { dx: (y) => (y < TH / 2 ? -scroll : scroll), ...(clip ? { clip } : {}) });
  };
  for (let phase = 0; top < TW || bottom > 0; phase += 16) {
    draw((y) => (y < TH / 2 ? [0, Math.max(1, Math.min(TW, top + sin(phase + 16 * y, 16)))] : [Math.max(0, Math.min(TW - 1, bottom - sin(phase + 16 * y, 16))), TW]));
    yield;
    top = Math.min(TW, top + 8);
    bottom = Math.max(0, bottom - 8);
    scroll += 8;
  }
  c.input.sound('se_mugshot');
  // Los segundos (el otro rival y el compañero) esperan 128 px fuera de la pantalla, y pasan por detrás de los primeros.
  const opponents = m.opponents.map((pic, i) => ({ pic, x: pic.x - (i ? 128 : 32), y: pic.y + 42, speed: 12, slow: false, stop: i ? 60 : 103 }));
  const players = m.players.map((pic, i) => ({ pic, x: TW + (i ? 128 : 32), y: 106, speed: -12, slow: false, stop: TW - (i ? 60 : 107) }));
  const people = (): void => {
    draw();
    for (const p of [...opponents].reverse()) c.mugshot(p.pic, p.x, p.y, false);
    for (const p of [...players].reverse()) c.mugshot(p.pic, p.x, p.y, true);
  };
  for (const [group, sign] of [[opponents, 1], [players, -1]] as const) {
    while (group.length > 0 && group.some((p) => p.speed !== 0)) {
      for (const p of group) {
        if (p.slow) p.speed -= p.speed === 0 ? 0 : sign;
        p.x += p.speed;
        if (!p.slow && (p.x - p.stop) * sign > 0) p.slow = true;
      }
      scroll += 8;
      people();
      yield;
    }
  }
  // Se va a blanco desde el centro y después a negro.
  const white = new Uint8Array(TH);
  for (let n = 1, spread = 0; ; n++) {
    scroll += 8;
    spread = Math.min(TH / 2, spread + 2);
    let active = false;
    if (n % 2 === 1)
      for (let i = 0; i <= spread; i++) for (const y of new Set([TH / 2 - i, Math.min(TH - 1, TH / 2 + i)])) if (y >= 0 && white[y]! < 16) {
        white[y]!++;
        active = true;
      }
    people();
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) c.out[y * TW + x] = mix(c.out[y * TW + x]!, WHITE, white[y]!);
    yield;
    if (n % 2 === 1 && spread === TH / 2 && !active) break;
  }
  for (let k = 1; k <= 16; k++) {
    c.fill(WHITE);
    c.shade(BLACK, k);
    yield;
  }
}

/** WeatherTrio_BgFadeBlack. */
function* sceneToBlack(c: TransitionCanvas): TransitionFrames {
  for (let n = 0; fadeLevel(n, 1) < 16; n++) {
    c.scene();
    c.shade(BLACK, fadeLevel(n, 1));
    yield;
  }
}

/** Kyogre y Groudon: su dibujo parpadea sobre negro, se aclara y se apaga. */
const weatherDuo = (id: string): Effect => function* (c) {
  yield* sceneToBlack(c);
  const image = c.input.layer(id);
  const [flash, bright] = [c.input.palette(`${id}_flash`), c.input.palette(`${id}_bright`)];
  const show = (colors: TransitionPalette | undefined): void => {
    c.fill(BLACK);
    if (colors) c.draw(image, colors);
  };
  for (let n = 0; n <= 58; n++) {
    show(flash[Math.floor((n % 30) / 3)]);
    yield;
  }
  for (let n = 0; n <= 68; n++) {
    show(bright[Math.floor(n / 5)] ?? bright[bright.length - 1]);
    yield;
  }
  for (let n = 0; n < 30; n++) yield;
  for (let n = 0; fadeLevel(n, 1) < 16; n++) {
    show(bright[bright.length - 1]);
    c.shade(BLACK, fadeLevel(n, 1));
    yield;
  }
};

/** La del combate contra Rayquaza (B_TRANSITION_RAYQUAZA). */
function* rayquaza(c: TransitionCanvas): TransitionFrames {
  yield* sceneToBlack(c);
  const image = c.input.layer('rayquaza');
  const colors = c.input.palette('rayquaza');
  const show = (k: number): void => {
    c.fill(BLACK);
    c.draw(image, colors[k] ?? colors[0]!);
  };
  for (let n = 0; n <= 40; n++) {
    show(5 + (n >> 2));
    yield;
  }
  for (let n = 0; n <= 20; n++) yield;
  for (let n = 0; fadeLevel(n, 2) < 16; n++) {
    show(15);
    c.shade(BLACK, fadeLevel(n, 2));
    yield;
  }
  const dim = (): void => {
    c.scene();
    c.shade(BLACK, 8);
  };
  for (let n = 0; n < 40; n++) {
    dim();
    c.draw(image, colors[Math.floor(n / 3)] ?? colors[0]!, { dy: () => 256 });
    yield;
  }
  for (let r = 48, k = 0; r >= 9; k++) {
    r += k % 2 ? 4 : -6;
    dim();
    c.circle(r, true);
    yield;
  }
  for (let r = 8, v = 256; r < 160;) {
    if (v < 1024) v += 128;
    r = Math.min(160, r + (v >> 8));
    dim();
    c.circle(r, true);
    yield;
  }
}

/** El logotipo del Frente ondulando (B_TRANSITION_FRONTIER_LOGO_WAVE). */
function* logoWave(c: TransitionCanvas): TransitionFrames {
  const image = c.input.layer('frontier_logo');
  const colors = c.input.palette('frontier_logo')[0]!;
  let amp = 32 << 8;
  let angle = 0x7fff;
  let step = 2560;
  let eva = 0;
  let evb = 16;
  for (let n = 0; ; n++) {
    const [a, size] = [angle, amp >> 8];
    angle -= step;
    step -= 17;
    if (n >= 70) amp = Math.max(0, amp - 384);
    if (n % 3 === 0) {
      if (eva < 16) eva++;
      else if (evb > 0) evb--;
    }
    const level = n < 101 ? 0 : fadeLevel(n - 101, 0);
    c.scene();
    c.draw(image, colors, { dy: (y) => sin((a + 384 * y) >> 8, size), eva, evb });
    c.shade(BLACK, level);
    yield;
    if (level >= 16) return;
  }
}

// ---- los cuadros del Frente (7×5 de 32×32, con un margen de 8)
const SQUARES = 35;
/** Dónde va cada cuadro. */
const squareAt = (i: number): [number, number] => [(i % 7) * 32 + 8, Math.floor(i / 7) * 32];
const SPIRAL = [28, 29, 30, 31, 32, 33, 34, 27, 20, 13, 6, 5, 4, 3, 2, 1, 0, 7, 14, 21, 22, 23, 24, 25, 26, 19, 12, 11, 10, 9, 8, 15, 16, 17, 18];
const SCATTER = [0, 16, 41, 22, 44, 2, 43, 21, 46, 27, 9, 48, 38, 5, 57, 59, 12, 63, 35, 28, 10, 53, 7, 49, 39, 23, 55, 1, 62, 17, 61, 30, 6, 34, 15, 51, 32, 58, 13, 45, 37, 52, 11, 24, 60, 19, 56, 33, 29, 50, 40, 54, 14, 3, 47, 20, 18, 25, 4, 36, 26, 42, 31, 8];
/** Tapa los bordes que los cuadros no llenan. */
const margins = (c: TransitionCanvas): void => c.mask(() => [8, TW - 8], false);
/** BlendPalette hacia negro. */
const darken = (colors: TransitionPalette, k: number): number[] => colors.map((v) => [16, 8, 0].reduce((o, s) => o | (((((v >> s) & 0xff) * (16 - k)) >> 4) << s), 0));

/** Cuadros que tapan la pantalla uno a uno (B_TRANSITION_FRONTIER_SQUARES). */
function* squares(c: TransitionCanvas): TransitionFrames {
  const sheet = c.input.layer('frontier_squares');
  const colors = c.input.palette('frontier_squares')[0]!;
  for (let n = 1; n <= SQUARES; n++) {
    c.scene();
    for (let i = 0; i < n; i++) c.stamp(sheet, colors, ...squareAt(i), 0, 32);
    margins(c);
    yield;
  }
  const dark = colors.map((v, i) => (i >= 10 && i < 15 ? 0 : v));
  for (let state = -1; state < 4; state++)
    for (let n = 0; n <= 10; n++) {
      if (state < 1) c.scene();
      else c.fill(BLACK);
      for (let i = 0; i < SQUARES; i++) c.stamp(sheet, state < 0 ? colors : dark, ...squareAt(i), Math.max(0, state) * 32, 32);
      margins(c);
      yield;
    }
}

/** Cuadros en espiral (B_TRANSITION_FRONTIER_SQUARES_SPIRAL). */
function* squaresSpiral(c: TransitionCanvas): TransitionFrames {
  const sheet = c.input.layer('frontier_squares');
  const colors = c.input.palette('frontier_squares')[0]!;
  const dim = darken(colors, 3);
  for (let n = SQUARES - 1; n >= 0; n--) {
    c.scene();
    for (let i = SQUARES - 1; i >= n; i--) c.stamp(sheet, colors, ...squareAt(SPIRAL[i]!), 0, 32);
    margins(c);
    yield;
  }
  for (let n = 0; n < SQUARES; n++)
    for (let k = 0; k < 2; k++) {
      c.fill(BLACK);
      for (let i = n; i < SQUARES; i++) c.stamp(sheet, i === n ? dim : colors, ...squareAt(SPIRAL[i]!), 0, 32);
      yield;
    }
}

/** Cuadros que pasan rodando (B_TRANSITION_FRONTIER_SQUARES_SCROLL). */
function* squaresScroll(c: TransitionCanvas): TransitionFrames {
  const sheet = c.input.layer('frontier_squares');
  const colors = c.input.palette('frontier_squares')[0]!;
  const [dx, dy] = ([[1, 1], [-1, -1], [1, -1], [-1, 1]] as const)[c.input.random(4)]!;
  const place = (i: number, n: number): void => {
    const pos = SCATTER[i]!;
    c.stamp(sheet, colors, (pos >> 3) * 32 + 8 - dy * (n >> 1), (pos & 7) * 32 - dx * (n >> 1), 0, 32, 256);
  };
  for (let n = 0; n < 64; n++) {
    c.scene();
    for (let i = 0; i <= n; i++) place(i, n);
    yield;
  }
  for (let n = 0; n < 64; n++) {
    c.fill(BLACK);
    for (let i = n + 1; i < 64; i++) place(i, 64 + n);
    yield;
  }
}

// ---- los tres círculos del logo del Frente
interface Circle {
  x: number;
  y: number;
  readonly from: number;
  step(k: number): boolean;
}
const TARGETS = [[120, 45], [89, 97], [151, 97]] as const;
/** Un círculo que entra en línea recta. */
const sliding = (i: number, x: number, y: number, vx: number, vy: number, from = 0, slowY = 0): Circle => {
  const [tx, ty] = TARGETS[i]!;
  return {
    x, y, from,
    step(k) {
      if (this.x === tx && this.y === ty) return true;
      if (this.x !== tx) this.x += vx;
      if (this.y !== ty && k % (slowY + 1) === slowY) this.y += vy;
      return false;
    },
  };
};
/** Un círculo que entra en espiral. */
const spiraling = (x0: number, y0: number, start: number, turn: number, radius: number, end: number, delta: number, from = 0): Circle => {
  let angle = start;
  let r = radius;
  let stopped = false;
  return {
    x: -99, y: -99, from,
    step() {
      if (stopped) return true;
      this.x = x0 + Math.floor(Math.sin((angle * Math.PI) / 180) * r);
      this.y = y0 + Math.floor(Math.cos((angle * Math.PI) / 180) * r);
      angle = (angle + turn) % 360;
      if (r === end) return (stopped = true);
      r += delta;
      return false;
    },
  };
};
/** Una transición con los círculos del logotipo del Frente. */
const circles = (make: () => readonly Circle[]): Effect => function* (c) {
  const sheet = c.input.layer('frontier_logo_circles');
  const center = c.input.layer('frontier_logo_center');
  const colors = c.input.palette('frontier_logo_circles')[0]!;
  const list = make();
  const paint = (shown: number): void => {
    c.scene();
    for (const [i, s] of [...list.entries()].reverse()) if (shown >= s.from) c.stamp(sheet, colors, s.x - 32, s.y - 32, i * 64, 64);
  };
  for (let n = 0, done = false; !done && n < 400; n++) {
    done = true;
    for (const s of list) if (n < s.from || !s.step(n - s.from)) done = false;
    paint(n);
    yield;
  }
  for (let n = 1; n <= 48; n++) {
    paint(999);
    c.draw(center, colors, { dy: () => -5, eva: Math.min(16, n), evb: Math.max(0, 16 - n) });
    yield;
  }
  for (let n = 0; fadeLevel(n, -1) < 16; n++) {
    paint(999);
    c.draw(center, colors, { dy: () => -5 });
    c.shade(BLACK, fadeLevel(n, -1));
    yield;
  }
};
/** La franja de la presentación: lo alto que es, cuántos dibujos se turnan y cuánto se abre por fotograma hacia cada lado. */
const BAND = { height: 68, frames: 8, opens: 8 } as const;
/** Dónde va el «VS», dónde se para el retrato y lo que avanza por fotograma. */
const SHOWCASE = { versus: [66, 82], stop: 192, slides: 15 } as const;
/** Los golpes del «VS»: cuántos, cada cuántos fotogramas sale uno y lo que tarda en encogerse del doble a su tamaño. */
const BURST = { count: 4, every: 3, shrinks: 6 } as const;
/** Fotogramas quietos: antes del «VS», antes de descubrir al rival y con todo a la vista. */
const HOLDS = { versus: 10, reveal: 10, end: 26 } as const;
/** Lo que se tarda en ir a blanco y en volver, y lo oscuro que está el retrato hasta que se descubre (y después, el mapa). */
const [FLASH, SHADOW] = [3, 14] as const;

/** La presentación propia de un rival (frontier_brain_intro.c): se abre una franja, cae el «VS», entra su retrato a oscuras y, de un fogonazo, se le ve con su nombre. */
function* showcase(c: TransitionCanvas): TransitionFrames {
  const own = c.input.showcase;
  if (!own) return yield* blur(c);
  const { band, picture, versus, name } = own;
  const cell = versus.width / 2;
  let [time, open, x, map, shade] = [0, 0, TW + picture.width / 2, 0, SHADOW as number];
  /** Cuándo cayó cada golpe del «VS». */
  const hits: number[] = [];
  /** Un fotograma, con `white`/16 de blanco por encima. */
  const paint = (white = 0): void => {
    c.scene();
    c.shade(BLACK, map);
    // La franja, desde el centro hasta donde esté abierta; cambia de color en cada fotograma.
    const from = (time % BAND.frames) * BAND.height;
    for (let y = TH / 2 - open; y < TH / 2 + open; y++) for (let at = 0; at < TW; at++) c.out[y * TW + at] = band.pixels[(from + y - (TH - BAND.height) / 2) * band.width + at]!;
    hits.forEach((born, i) => {
      // Los tres primeros caen encogiéndose; el último, con su golpe, a su tamaño.
      const last = i === BURST.count - 1;
      const scale = last ? 1 : Math.max(1, 2 - (time - born) / BURST.shrinks);
      c.picture(versus, [last ? 0 : cell, 0, cell, versus.height], ...SHOWCASE.versus, scale);
    });
    c.picture(picture, [0, 0, picture.width, picture.height], x, TH / 2, 1, shade);
    c.shade(WHITE, white);
    time++;
  };
  /** Unos fotogramas quietos. */
  const hold = function* (frames: number): TransitionFrames { for (let n = 0; n < frames; n++) { paint(); yield; } };
  /** De la pantalla al blanco, o del blanco a la pantalla. */
  const flash = function* (frames: number, back: boolean): TransitionFrames {
    for (let n = 1; n <= frames; n++) { paint(Math.round(((back ? frames - n : n) * 16) / frames)); yield; }
  };

  name(0);
  yield* flash(FLASH, false);
  yield* flash(FLASH, true);
  for (; open < BAND.height / 2; open = Math.min(BAND.height / 2, open + BAND.opens)) yield* hold(1);
  yield* hold(HOLDS.versus);
  for (let n = 0; n < BURST.count * BURST.every + BURST.shrinks; n++) {
    if (n % BURST.every === 0 && hits.length < BURST.count) hits.push(time);
    yield* hold(1);
  }
  for (; x > SHOWCASE.stop; x = Math.max(SHOWCASE.stop, x - SHOWCASE.slides)) yield* hold(1);
  yield* hold(HOLDS.reveal);
  // El fogonazo: detrás, el mapa queda casi negro, y él se ve entero.
  yield* flash(FLASH, false);
  [map, shade] = [SHADOW, 0];
  name(1);
  yield* flash(FLASH, true);
  yield* hold(HOLDS.end);
  // Se va a blanco despacio, con el nombre, y de ahí a negro.
  for (let k = 1; k <= 16; k++) { name(1 - k / 16); paint(k); yield; }
  for (let k = 2; k <= 16; k += 2) { c.fill(WHITE); c.shade(BLACK, k); yield; }
}

/** Los círculos en espiral hacia el centro, con ese retraso entre uno y otro. */
const symmetric = (gap: number) => (): Circle[] => [spiraling(120, 80, 284, 8, 131, 35, -3), spiraling(120, 80, 44, 8, 131, 35, -3, gap), spiraling(121, 80, 164, 8, 131, 35, -3, gap * 2)];
/** Los círculos en espiral, cada uno a su sitio, con ese retraso. */
const asymmetric = (gap: number) => (): Circle[] => [spiraling(120, 45, 12, 4, 128, 0, -4), spiraling(89, 97, 252, 4, 128, 0, -4, gap), spiraling(151, 97, 132, 4, 128, 0, -4, gap * 2)];

/** sTasks_Main, por el nombre de cada B_TRANSITION_*. */
export const TRANSITIONS: Readonly<Record<string, Effect>> = {
  blur, swirl, shuffle, ripple, wave, slice, rayquaza, mugshot, showcase,
  big_pokeball: weave('big_pokeball', 'pokeball', 0),
  pokeballs_trail: pokeballsTrail,
  clockwise_wipe: clockwise,
  white_bars_fade: whiteBars,
  grid_squares: gridSquares,
  angled_wipes: angledWipes,
  regice: weave('regice', 'regice', 0),
  registeel: weave('registeel', 'registeel', 0),
  regirock: weave('regirock', 'regirock', 0),
  kyogre: weatherDuo('kyogre'),
  groudon: weatherDuo('groudon'),
  frontier_logo_wiggle: weave('frontier_logo', 'frontier_logo', 0),
  frontier_logo_wave: logoWave,
  frontier_squares: squares,
  frontier_squares_scroll: squaresScroll,
  frontier_squares_spiral: squaresSpiral,
  frontier_circles_meet: circles(() => [sliding(0, 120, -51, 0, 2), sliding(1, -7, 193, 2, -2), sliding(2, 247, 193, -2, -2)]),
  frontier_circles_cross: circles(() => [sliding(0, 120, 197, 0, -4), sliding(1, 241, 59, -4, 2, 0, 1), sliding(2, -1, 59, 4, 2, 0, 1)]),
  frontier_circles_meet_in_seq: circles(() => [sliding(0, 120, -51, 0, 4), sliding(1, -7, 193, 4, -4, 16), sliding(2, 247, 193, -4, -4, 32)]),
  frontier_circles_cross_in_seq: circles(() => [sliding(0, 120, 197, 0, -8), sliding(1, 241, 78, -8, 1, 16), sliding(2, -1, 78, 8, 1, 32)]),
  frontier_circles_symmetric_spiral: circles(symmetric(0)),
  frontier_circles_symmetric_spiral_in_seq: circles(symmetric(16)),
  frontier_circles_asymmetric_spiral: circles(asymmetric(0)),
  frontier_circles_asymmetric_spiral_in_seq: circles(asymmetric(16)),
};

/** El emblema de un equipo malvado: `team_<nombre>` teje la capa que se llama así. */
const EMBLEM = /^team_\w+$/;

/** La transición con ese nombre; una que no exista, el desenfoque. */
export const transitionOf = (id: string): Effect => TRANSITIONS[id] ?? (EMBLEM.test(id) ? weave(id, 'evil_team', 60) : blur);

/** Las capas y paletas que usa cada una (battle_transitions). */
export const layersOf = (id: string): readonly string[] =>
  id === 'big_pokeball' ? ['big_pokeball'] : id === 'pokeballs_trail' ? ['pokeball', 'pokeball_trail'] : id === 'grid_squares' ? ['shrinking_box']
    : EMBLEM.test(id) ? [id] : id === 'mugshot' ? ['mugshot_banner']
      : ['regice', 'registeel', 'regirock', 'kyogre', 'groudon', 'rayquaza'].includes(id) ? [id]
        : id.startsWith('frontier_logo') ? ['frontier_logo'] : id.startsWith('frontier_squares') ? ['frontier_squares']
          : id.startsWith('frontier_circles') ? ['frontier_logo_circles', 'frontier_logo_center'] : [];
