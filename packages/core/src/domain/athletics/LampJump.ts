import { AthleticEvent, ATHLETIC_MEMBERS, between, distance, type AthleticActor, type AthleticButton, type AthleticInput, type AthleticSetup, type AthleticThing, type AthleticView, type Point } from './AthleticEvent';

/** Lo que dura, en fotogramas, y el tope de puntos. */
const DURATION = 1800;
const MOST = 999;
/** Dónde está cada lámpara. */
const LAMPS: readonly Point[] = ([
  [16, 8], [4, 11], [12, 11], [20, 11], [28, 11], [8, 14], [16, 14], [24, 14], [4, 17], [12, 17], [20, 17], [28, 17], [8, 20], [16, 20], [24, 20],
  [4, 23], [12, 23], [20, 23], [28, 23], [8, 25], [16, 25], [24, 25], [4, 28], [12, 28], [20, 28], [28, 28], [8, 31], [16, 31], [24, 31],
] as const).map(([x, y]) => ({ x: x * 8, y: y * 8 }));
const LAMP_RADIUS = 8;
/** Cada cuánto se vuelven a encender, y cuántas como mucho. */
const RELIGHT = { every: 240, most: 25 } as const;
/** El suelo elástico, y hasta dónde se puede ir de lado. */
const GROUND = 288;
const SIDES = { left: 32, right: 223 } as const;
/** Lo más hondo que se hunde la lona, lo que frena al hundirse y lo que empuja al volver, en puntos por fotograma. */
const CLOTH = { deepest: 96, brake: 12.8, spring: 5.33 } as const;
/** Lo que tira el suelo, lo más que sale nadie y lo que pierde en cada bote. */
const GRAVITY = 2;
const FASTEST = 34.4;
const KEEPS = 0.9;
/** Por debajo de esto, sin haber llegado a botar, no se despega. */
const LEAST = 22;
/** La fuerza al salir: lo que da la de cada pulsación y el tope de lado. */
const PULL = { up: 44.8, side: 10, slows: 2 } as const;
/** Dónde empieza cada Pokémon, y qué botones lo hacen saltar. */
const START_X = [64, 128, 192] as const;
const KEYS: readonly (readonly AthleticButton[])[] = [['left'], ['up', 'down', 'b'], ['right', 'a']];
/** Lo que se separan dos que chocan abajo. */
const APART = 16;

/** Un Pokémon del jugador en la lona. `height` negativa: hundido. */
interface Jumper {
  x: number;
  side: number;
  height: number;
  speed: number;
  /** Lo que llevaba al tocar la lona: con eso vuelve a salir. */
  launch: number;
  state: 'rest' | 'down' | 'up' | 'air';
  /** Si ya venía de un bote: entonces no hay mínimo para despegarse. */
  bounced: boolean;
  combo: number;
  score: number;
  stun: number;
}

/** Salto de lámparas: se bota en una lona y se apagan lámparas al vuelo; en un mismo salto cada una vale uno más. Los rivales no se ven: solo su resultado. */
export class LampJump extends AthleticEvent {
  private readonly jumpers: readonly Jumper[];
  private readonly lit: boolean[] = LAMPS.map(() => false);
  private shown: { readonly at: Point; readonly points: number; left: number }[] = [];
  /** Lo que sacará cada rival. */
  private readonly goals: readonly number[];
  private readonly colliding = new Set<number>();

  constructor(setup: AthleticSetup) {
    super(setup, 5, DURATION);
    this.jumpers = START_X.map((x) => ({ x, side: 0, height: 0, speed: 0, launch: 0, state: 'rest', bounced: false, combo: 0, score: 0, stun: 0 }));
    // Los rivales sacan lo que dicen su salto, su aguante y su habilidad, y algo de suerte.
    this.goals = setup.teams.map((team) => team.reduce((sum, { stats }) => sum + ((stats[2] ?? 0) > 0 ? 80 + (stats[2] ?? 0) * 6 + (stats[3] ?? 0) * 2 + (stats[4] ?? 0) * 2 + this.roll(21) : 0), 0));
  }

  /** Las lámparas que ha encendido cada equipo. */
  scores(): number[] {
    // Los rivales van sumando poco a poco hasta su resultado.
    return this.goals.map((goal, t) => (t === 0 ? Math.min(MOST, this.jumpers.reduce((sum, { score }) => sum + score, 0)) : Math.floor((goal * this.frame) / this.duration)));
  }

  /** Lo que vale una fila de su tabla. */
  private row(member: number, row: number, stat: 'jump' | 'stamina' | 'skill'): number {
    return this.setup.data.tables[this.index]?.[row]?.[this.athlete(0, member).stats[{ jump: 2, stamina: 3, skill: 4 }[stat]] ?? 0] ?? 0;
  }

  /** El radio de un Pokémon del jugador. */
  private body(member: number): number {
    return this.setup.data.radii[this.index]?.[this.athlete(0, member).size] ?? 8;
  }

  /** Un fotograma: se encienden las lámparas que toca y saltan los tres Pokémon. */
  protected play(input: AthleticInput): void {
    if ((this.frame - 1) % RELIGHT.every === 0) this.relight();
    this.jumpers.forEach((mon, m) => {
      if (mon.stun > 0) mon.stun--;
      // Cada Pokémon tiene su botón; con L o R a la vez, sale hacia ese lado.
      if (KEYS[m]?.some((key) => input.pressed.has(key))) this.launch(mon, m, (input.held.has('r') ? 1 : 0) - (input.held.has('l') ? 1 : 0));
      this.fly(mon, m);
      this.touchLamps(mon, m);
    });
    this.crash();
    this.shown = this.shown.filter((one) => --one.left > 0);
  }

  /** Se hunde para saltar: solo si está en la lona y no aturdido. */
  private launch(mon: Jumper, member: number, side: number): void {
    if (mon.state !== 'rest' || mon.stun > 0) return;
    // Sin L ni R va hacia el hueco que tenga más lámparas encendidas a su lado.
    const way = side !== 0 ? side : this.lean(mon);
    mon.side = (way * PULL.side * this.row(member, 2, 'skill')) / 12;
    mon.speed = -PULL.up;
    mon.launch = PULL.up;
    mon.state = 'down';
    if (this.row(member, 0, 'jump') > 0) this.count(0, member, 'jumps');
  }

  /** Hacia qué lado hay más lámparas: a poca fuerza, para no salirse. */
  private lean(mon: Jumper): number {
    const balance = LAMPS.reduce((sum, { x }, i) => sum + (this.lit[i] && Math.abs(x - mon.x) < 64 ? Math.sign(x - mon.x) : 0), 0);
    return Math.sign(balance) * 0.4;
  }

  /** Un fotograma de un salto: se hunde, la lona lo devuelve, vuela y vuelve a caer. */
  private fly(mon: Jumper, member: number): void {
    if (mon.state === 'rest') return;
    mon.height += mon.speed / (mon.state === 'air' ? 1 : 4);
    if (mon.state === 'down') {
      // La lona frena hasta pararlo.
      mon.height = Math.max(-CLOTH.deepest, mon.height);
      mon.speed = Math.min(0, mon.speed + CLOTH.brake);
      if (mon.speed === 0) mon.state = 'up';
    } else if (mon.state === 'up') {
      mon.speed = Math.min(mon.launch, mon.speed + CLOTH.spring);
      if (mon.height >= 0) this.leave(mon, member);
    } else {
      mon.x = between(mon.x + mon.side, SIDES.left, SIDES.right);
      mon.speed = Math.max(-mon.launch, mon.speed - GRAVITY);
      if (mon.height > 0) return;
      // Vuelve a la lona con lo que traía, y pierde impulso de lado.
      mon.height = 0;
      mon.side = Math.sign(mon.side) * Math.max(0, Math.abs(mon.side) - PULL.slows);
      mon.launch = Math.abs(mon.speed);
      mon.state = 'down';
      mon.bounced = true;
      mon.combo = 0;
    }
  }

  /** Sale de la lona: el primer bote depende de su salto; los siguientes van a menos. */
  private leave(mon: Jumper, member: number): void {
    mon.height = 0;
    const speed = Math.min(FASTEST, mon.bounced ? mon.speed : (mon.speed * this.row(member, 0, 'jump')) / 12) * KEEPS;
    // Demasiado flojo: se queda en la lona.
    if (speed < LEAST && (mon.bounced || speed <= 0)) return void Object.assign(mon, { state: 'rest', speed: 0, launch: 0, bounced: false, combo: 0 });
    mon.speed = speed;
    mon.launch = speed;
    mon.state = 'air';
    this.sound('jump');
  }

  /** Dónde está un Pokémon en el campo. */
  private place({ x, height }: Jumper): Point {
    return { x, y: GROUND - Math.max(0, height) };
  }

  /** Apaga las lámparas que toca. */
  private touchLamps(mon: Jumper, member: number): void {
    LAMPS.forEach((lamp, i) => {
      if (!this.lit[i] || distance(lamp, this.place(mon)) > this.body(member) + LAMP_RADIUS) return;
      this.lit[i] = false;
      mon.combo = Math.min(5, mon.combo + 1);
      mon.score += mon.combo;
      this.count(0, member, 'points');
      this.shown.push({ at: lamp, points: mon.combo, left: 20 });
      this.sound(`lamp${mon.combo}`);
    });
  }

  /** Dos que se tocan se aturden: en el aire se cambian la velocidad, y abajo se separan. */
  private crash(): void {
    for (let i = 0; i < ATHLETIC_MEMBERS; i++) for (let j = i + 1; j < ATHLETIC_MEMBERS; j++) {
      const [a, b] = [this.jumpers[i] as Jumper, this.jumpers[j] as Jumper];
      const pair = i * ATHLETIC_MEMBERS + j;
      if (distance(this.place(a), this.place(b)) > this.body(i) + this.body(j)) {
        this.colliding.delete(pair);
        continue;
      }
      if (this.colliding.has(pair)) continue;
      a.stun = this.row(i, 1, 'stamina');
      b.stun = this.row(j, 1, 'stamina');
      for (const member of [i, j]) this.count(0, member, 'selfHits');
      this.sound('hit');
      if (a.state === 'air' && b.state === 'air') {
        this.colliding.add(pair);
        [a.speed, b.speed] = [Math.max(0, b.speed), Math.max(0, a.speed)];
        [a.side, b.side] = [b.side, a.side];
        continue;
      }
      const way = a.x <= b.x ? 1 : -1;
      a.x = between(a.x - way * APART, SIDES.left, SIDES.right);
      b.x = between(b.x + way * APART, SIDES.left, SIDES.right);
    }
  }

  /** Vuelven a encenderse, al azar, hasta veinticinco de las apagadas. */
  private relight(): void {
    const off = this.lit.flatMap((lit, i) => (lit ? [] : [i]));
    for (let i = 0; i < RELIGHT.most && off.length > 0; i++) this.lit[off.splice(this.roll(off.length), 1)[0] as number] = true;
  }

  /** Lo que se ve ahora: el campo, los Pokémon, lo que hay suelto y las barras. */
  view(): AthleticView {
    // La cámara sube con el que va más alto.
    const highest = Math.max(...this.jumpers.map(({ height }) => height));
    const actors = this.jumpers.map((mon, member): AthleticActor => ({ team: 0, member, x: mon.x, y: GROUND - Math.min(0, mon.height) / 6, lift: Math.max(0, mon.height), facing: 'down', ...(mon.stun > 0 ? { mark: 'stunned' as const } : {}) }));
    const things: AthleticThing[] = LAMPS.map((lamp, i) => ({ kind: 'lamp', ...lamp, frame: this.lit[i] ? 1 : 0 }));
    for (const mon of this.jumpers) things.push({ kind: 'dent', x: mon.x, y: GROUND, frame: Math.round(Math.max(0, -mon.height) / 24) });
    for (const { at, points } of this.shown) things.push({ kind: 'points', ...at, frame: points });
    return { camera: { x: 0, y: between(GROUND - highest - 96, 0, 128) }, actors, things, gauges: [] };
  }
}
