import { AthleticEvent, ATHLETIC_MEMBERS, between, distance, facingOf, length, limited, pad, plus, slowed, withLength, type AthleticActor, type AthleticFacing, type AthleticInput, type AthleticSetup, type AthleticThing, type AthleticView, type Point } from './AthleticEvent';

/** Lo que dura, en fotogramas, y el tope de puntos. */
const DURATION = 1800;
const MOST = 200;
/** El tatami: un trapecio, más ancho por abajo. */
const RING = { top: 64, bottom: 160, narrow: 48, wide: 32 } as const;
/** Dónde sale cada equipo, y cerca de dónde se puede cambiar de Pokémon. */
const START: readonly Point[] = [{ x: 72, y: 96 }, { x: 184, y: 96 }, { x: 64, y: 136 }, { x: 192, y: 136 }];
const CORNERS: readonly Point[] = [{ x: 48, y: 48 }, { x: 208, y: 48 }, { x: 32, y: 144 }, { x: 224, y: 144 }];
const CORNER_REACH = 64;
/** Lo que dura cada parte de una embestida y de un salto. */
const DASH = { ready: 4, go: 6, end: 16, start: 4, gains: 0.7 } as const;
const JUMP = { ready: 5, rise: 10, top: 10, land: 10, falls: 8 } as const;
/** Lo alto que está en cada fotograma de la subida, según su salto. */
const HEIGHTS: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [8, 14, 18, 20, 21, 22, 22, 23, 23, 24], [10, 18, 24, 28, 29, 30, 30, 31, 31, 32],
  [10, 19, 27, 33, 37, 38, 38, 39, 39, 40], [10, 19, 27, 34, 40, 44, 45, 46, 47, 48],
];
/** Los puntos: embestir, aplastar y que alguien se caiga (o caerse solo). */
const POINTS = { dash: 1, press: 2, out: 10 } as const;
/** Lo que se tarda en volver tras caerse, y el rato en que no se le puede tocar. */
const AWAY = 60;
const SAFE = 60;
/** Lo que empuja un simple roce, lo más que sale nadie y lo que frena cada empujón. */
const BUMP = 3;
const PUSHED = 12;
const DRAG = { dash: 1, other: 0.7 } as const;
/** Lo que se paran los dos en un golpe. */
const HIT = 4;
/** Con menos energía que esto va a medio paso; lo que descansa quien se queda a cero y con cuánto vuelve; y lo que recuperan los de fuera. */
const TIRED = 30;
const REST = { frames: 60, back: 20, bench: 0.2 } as const;
/** Lo que tarda en cambiarse. */
const CHANGE = 40;
/** Los rivales: cada cuánto deciden y lo probable de cada cosa. */
const RIVAL = { every: 3, dash: [0, 10, 50, 80], jump: [0, 5, 10, 30], switches: [[10, 100], [20, 70], [30, 50], [40, 30], [50, 10]] } as const;

type State = 'stand' | 'safe' | 'ready' | 'dash' | 'end' | 'crouch' | 'rise' | 'top' | 'fall' | 'land' | 'stagger' | 'away' | 'change';

/** El Pokémon de un equipo que está en el tatami. */
interface Wrestler {
  member: number;
  readonly stamina: number[];
  position: Point;
  target: Point;
  velocity: Point;
  way: Point;
  facing: AthleticFacing;
  state: State;
  /** Lo que le queda al estado de ahora. */
  left: number;
  height: number;
  hit: number;
  spent: number;
  /** Quién lo empujó el último, y con qué: si se cae, el punto es suyo. */
  attacker: number;
  pushed: 'dash' | 'other' | null;
  score: number;
  /** Lo que lleva esperando el rival, y a quién persigue. */
  wait: number;
  chased: number;
  leaving: boolean;
}

/** Caída del anillo: uno de cada equipo a la vez; se embiste o se aplasta a los demás para echarlos fuera. */
export class RingDrop extends AthleticEvent {
  private readonly teams: readonly Wrestler[];
  private readonly touching = new Set<number>();

  constructor(setup: AthleticSetup) {
    super(setup, 7, DURATION);
    this.teams = setup.teams.map((team, t) => ({ member: 0, stamina: team.map((_, m) => this.row(t, m, 2, 3)), position: START[t] ?? START[0] as Point, target: START[t] ?? START[0] as Point, velocity: { x: 0, y: 0 }, way: { x: 0, y: 1 }, facing: 'down', state: 'stand', left: 0, height: 0, hit: 0, spent: 0, attacker: -1, pushed: null, score: 0, wait: 0, chased: -1, leaving: false }));
  }

  /** Los puntos de cada equipo por echar a otros del ring. */
  scores(): number[] {
    return this.teams.map(({ score }) => score);
  }

  /** Lo que vale una fila de su tabla para una característica. */
  private row(team: number, member: number, row: number, stat: number): number {
    return this.setup.data.tables[this.index]?.[row]?.[this.athlete(team, member).stats[stat] ?? 0] ?? 0;
  }

  /** El radio con el que choca: embistiendo, ocho más. */
  private body(team: number): number {
    const mon = this.teams[team];
    return (this.setup.data.radii[this.index]?.[this.athlete(team, mon?.member ?? 0).size] ?? 8) + (mon?.state === 'dash' ? 8 : 0);
  }

  /** Un fotograma: se mueven, cargan y chocan los del ring. */
  protected play(input: AthleticInput): void {
    const own = this.teams[0];
    if (own) this.steer(own, input);
    this.teams.forEach((mon, t) => {
      if (t > 0) this.rival(mon, t);
      this.update(mon, t);
    });
    this.crash();
    this.teams.forEach((mon, t) => this.breathe(mon, t));
  }

  /** Si puede actuar: de pie, sin que lo estén empujando y con fuerzas. */
  private ready(mon: Wrestler): boolean {
    return (mon.state === 'stand' || mon.state === 'safe') && !mon.pushed && mon.spent === 0 && mon.hit === 0;
  }

  /** El jugador: la cruceta anda, A embiste hacia donde mira, B salta y L o R cambian de Pokémon cerca de su esquina. */
  private steer(mon: Wrestler, input: AthleticInput): void {
    const way = pad(input.held);
    mon.target = length(way) > 0 ? plus(mon.position, { x: way.x * 12, y: way.y * 12 }) : mon.position;
    if (!this.ready(mon)) return;
    if (input.pressed.has('a')) this.dash(mon, 0, length(way) > 0 ? way : ({ up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } })[mon.facing]);
    else if (input.pressed.has('b')) this.jump(mon, 0);
    else if (input.pressed.has('l') || input.pressed.has('r')) this.swap(mon, 0);
  }

  /** Coge carrerilla para embestir. */
  private dash(mon: Wrestler, team: number, way: Point): void {
    mon.way = withLength(way, 1);
    mon.facing = facingOf(mon.way, mon.facing);
    this.enter(mon, 'ready', DASH.ready);
    this.count(team, mon.member, 'dashes');
  }

  /** Se agacha para saltar. */
  private jump(mon: Wrestler, team: number): void {
    this.enter(mon, 'crouch', JUMP.ready);
    if ((this.athlete(team, mon.member).stats[2] ?? 0) > 0) this.count(team, mon.member, 'jumps');
    this.sound('jump', team);
  }

  /** Se cambia por el siguiente, si está cerca de su esquina. */
  private swap(mon: Wrestler, team: number): boolean {
    if (distance(mon.position, CORNERS[team] ?? mon.position) > CORNER_REACH) return false;
    this.enter(mon, 'change', CHANGE);
    mon.leaving = false;
    this.count(team, mon.member, 'switches');
    this.sound('switch', team);
    return true;
  }

  /** Pasa a otro estado. */
  private enter(mon: Wrestler, state: State, left = 0): void {
    mon.state = state;
    mon.left = left;
  }

  /** Entra el siguiente en su sitio de salida. */
  private next(mon: Wrestler, team: number): void {
    mon.member = (mon.member + 1) % ATHLETIC_MEMBERS;
    const start = START[team] ?? mon.position;
    Object.assign(mon, { position: start, target: start, velocity: { x: 0, y: 0 }, facing: 'down', height: 0, spent: 0, attacker: -1, pushed: null });
    this.enter(mon, 'safe', SAFE);
  }

  /** Un fotograma de un luchador. */
  private update(mon: Wrestler, team: number): void {
    if (mon.hit > 0 && --mon.hit > 0) return;
    if (['stand', 'safe', 'rise', 'stagger'].includes(mon.state) || mon.pushed) this.walk(mon, team);
    const ended = mon.left > 0 && --mon.left === 0;
    switch (mon.state) {
      case 'ready':
        if (!ended) break;
        mon.velocity = withLength(mon.way, DASH.start);
        this.enter(mon, 'dash', DASH.go);
        break;
      case 'dash':
        // Va ganando velocidad hasta el final.
        mon.velocity = plus(mon.velocity, withLength(mon.way, DASH.gains));
        mon.position = plus(mon.position, mon.velocity);
        if (!ended) break;
        mon.velocity = { x: 0, y: 0 };
        this.enter(mon, 'end', DASH.end);
        break;
      case 'crouch':
        if (ended) this.enter(mon, 'rise', JUMP.rise);
        break;
      case 'rise':
        mon.height = HEIGHTS[this.athlete(team, mon.member).stats[2] ?? 0]?.[JUMP.rise - 1 - mon.left] ?? 0;
        if (ended) this.enter(mon, 'top', JUMP.top);
        break;
      case 'top':
        if (ended) this.enter(mon, 'fall');
        break;
      case 'fall':
        if (mon.height > 0) mon.height = Math.max(0, mon.height - JUMP.falls);
        else {
          this.enter(mon, 'land', JUMP.land);
          this.sound('land', team);
        }
        break;
      case 'away':
        if (ended) {
          mon.stamina[mon.member] = this.row(team, mon.member, 2, 3);
          this.next(mon, team);
        }
        break;
      case 'change':
        if (ended) this.next(mon, team);
        break;
      default:
        if (ended) this.enter(mon, 'stand');
    }
    if (!['away', 'change', 'dash', 'rise', 'top', 'fall'].includes(mon.state) && !onRing(mon.position)) this.fallOut(mon, team);
  }

  /** Resbala si lo han empujado; si no, anda hacia donde va. */
  private walk(mon: Wrestler, team: number): void {
    if (mon.pushed) {
      if (mon.state !== 'stagger') mon.velocity = slowed(mon.velocity, DRAG[mon.pushed]);
      mon.position = plus(mon.position, mon.velocity);
      mon.target = mon.position;
      if (length(mon.velocity) > 0) return;
      // Al pararse se olvida quién lo empujó.
      mon.pushed = null;
      mon.attacker = -1;
      for (let other = 0; other < this.teams.length; other++) this.touching.delete(pairOf(team, other));
      return;
    }
    if (mon.spent > 0 || mon.state === 'stagger') return;
    const way = { x: mon.target.x - mon.position.x, y: mon.target.y - mon.position.y };
    mon.facing = facingOf(way, mon.facing);
    const speed = (this.row(team, mon.member, 3, 1) / 10) * ((mon.stamina[mon.member] ?? 0) < TIRED ? 0.5 : 1);
    const next = plus(mon.position, limited(way, speed));
    // Andando nadie se sale solo.
    if (onRing(next)) mon.position = next;
  }

  /** Se cae: diez puntos para quien lo empujó, o diez menos si ha sido él solo. */
  private fallOut(mon: Wrestler, team: number): void {
    const by = this.teams[mon.attacker];
    if (by) {
      by.score = Math.min(MOST, by.score + POINTS.out);
      this.count(mon.attacker, by.member, 'points');
      this.sound('out', mon.attacker);
    } else {
      mon.score = Math.max(0, mon.score - POINTS.out);
      this.count(team, mon.member, 'selfHits');
    }
    this.count(team, mon.member, 'falls');
    this.count(team, mon.member, 'failures');
    Object.assign(mon, { velocity: { x: 0, y: 0 }, pushed: null, attacker: -1, height: 0 });
    this.enter(mon, 'away', AWAY);
    this.sound('fall', team);
  }

  /** Los que se tocan a la misma altura se empujan, una vez por contacto. */
  private crash(): void {
    this.teams.forEach((a, i) => this.teams.forEach((b, j) => {
      if (j <= i || a.hit > 0 || !solid(a) || !solid(b)) return;
      if (Math.abs(a.height - b.height) > 5 || distance(a.position, b.position) > this.body(i) + this.body(j)) return;
      const pair = pairOf(i, j);
      if (this.touching.has(pair) && a.pushed) return;
      this.touching.add(pair);
      const apart = { x: a.position.x - b.position.x, y: a.position.y - b.position.y };
      const way = length(apart) > 0 ? withLength(apart, 1) : { x: 1, y: 0 };
      // Cada uno empuja al otro con lo que estaba haciendo antes del golpe.
      const [first, second] = [a.state, b.state];
      this.shove(a, b, j, way, second);
      this.shove(b, a, i, { x: -way.x, y: -way.y }, first);
    }));
  }

  /** `from` empuja a `mon`: embistiendo o cayéndole encima, fuerte y con puntos; si no, un roce. */
  private shove(mon: Wrestler, from: Wrestler, team: number, way: Point, state: State): void {
    const attack = state === 'dash' ? 'dash' : state === 'fall' ? 'press' : null;
    // Quien está cayendo desde un salto no se mueve por un roce.
    if (mon.state === 'fall' && !attack) return;
    const power = attack === 'dash' ? (this.row(team, from.member, 0, 0) / 10) * 3 : attack === 'press' ? this.row(team, from.member, 5, 2) / 10 : BUMP;
    mon.velocity = limited(plus(mon.state === 'dash' ? { x: 0, y: 0 } : mon.velocity, { x: way.x * power, y: way.y * power }), PUSHED);
    mon.pushed = attack === 'dash' ? 'dash' : 'other';
    if (!attack) {
      if (mon.attacker < 0) mon.attacker = team;
      if (mon.state === 'dash') this.enter(mon, 'end', 1);
      else if (mon.state === 'ready' || mon.state === 'crouch') this.enter(mon, 'stand');
      return;
    }
    // El golpe gasta energía, da puntos y para a los dos un momento.
    const damage = attack === 'dash' ? (this.row(team, from.member, 1, 0) / 10) * 2 : this.row(team, from.member, 5, 2) / 10;
    mon.stamina[mon.member] = Math.max(0, (mon.stamina[mon.member] ?? 0) - damage);
    from.score = Math.min(MOST, from.score + POINTS[attack]);
    this.count(team, from.member, 'points');
    this.count(team, from.member, 'tackles');
    // Si a quien empuja lo empujaba otro, el punto será de ese otro.
    mon.attacker = from.attacker >= 0 && this.teams[from.attacker] !== mon ? from.attacker : team;
    mon.hit = from.hit = HIT;
    const own = this.teams.indexOf(mon);
    const worn = 1 - (mon.stamina[mon.member] ?? 0) / Math.max(1, this.row(own, mon.member, 2, 3));
    this.enter(mon, 'stagger', Math.max(1, Math.floor(10 * worn - 3)));
    mon.height = 0;
    this.sound(attack === 'dash' ? 'hit' : 'press', team === 0 || own === 0 ? 0 : team);
  }

  /** La energía: quien se queda a cero descansa, y los de fuera la recuperan. */
  private breathe(mon: Wrestler, team: number): void {
    mon.stamina.forEach((now, m) => {
      if (m !== mon.member) mon.stamina[m] = Math.min(this.row(team, m, 2, 3), now + REST.bench);
    });
    if (mon.state === 'away' || mon.state === 'change') return;
    if (mon.spent > 0) {
      if (--mon.spent === 0) mon.stamina[mon.member] = REST.back;
    } else if ((mon.stamina[mon.member] ?? 0) <= 0) {
      mon.spent = REST.frames;
      this.count(team, mon.member, 'failures');
    }
  }

  /** Un rival: persigue, embiste, salta, o va a cambiarse si está cansado. */
  private rival(mon: Wrestler, team: number): void {
    const prey = this.teams[mon.chased];
    if (mon.leaving) mon.target = CORNERS[team] ?? mon.target;
    else if (prey && solid(prey) && !mon.pushed) mon.target = prey.position;
    else mon.chased = -1;
    if (!this.ready(mon)) return;
    if (mon.leaving && this.swap(mon, team)) return;
    if (--mon.wait > 0) return;
    mon.wait = RIVAL.every;
    const others = this.teams.map((other, t) => ({ other, t, gap: distance(other.position, mon.position) })).filter(({ other, t }) => t !== team && solid(other));
    const close = others.filter(({ gap }) => gap <= 32);
    // Cuanto más cerca y más de frente tiene a alguien, más fácil es que embista.
    const kinds = others.map(({ other, gap }) => {
      const ahead = facingOf({ x: other.position.x - mon.position.x, y: other.position.y - mon.position.y }, mon.facing) === mon.facing;
      return { other, kind: gap <= 32 ? (ahead ? 3 : 1) : gap <= 48 && ahead ? 2 : 0 };
    }).sort((a, b) => b.kind - a.kind);
    const best = kinds[0];
    if (best && this.roll(100) < (RIVAL.dash[best.kind] ?? 0)) {
      mon.wait = 16;
      return this.dash(mon, team, { x: best.other.position.x - mon.position.x, y: best.other.position.y - mon.position.y });
    }
    if (this.roll(100) < (RIVAL.jump[close.length] ?? 0)) {
      mon.wait = 20;
      return this.jump(mon, team);
    }
    // Cansado, se va a su esquina.
    const share = ((mon.stamina[mon.member] ?? 0) * 100) / Math.max(1, this.row(team, mon.member, 2, 3));
    if (this.roll(100) < (RIVAL.switches.find(([under]) => share < under)?.[1] ?? 0)) mon.leaving = true;
    const luck = this.roll(100);
    // Persigue al más cansado, o al segundo; o espera; o se va a otro sitio.
    if (luck < 60) {
      const tired = [...others].sort((a, b) => (a.other.stamina[a.other.member] ?? 0) - (b.other.stamina[b.other.member] ?? 0));
      mon.chased = (tired[this.roll(100) < 60 ? 0 : 1] ?? tired[0])?.t ?? -1;
    } else {
      mon.wait = 10;
      if (luck >= 80) Object.assign(mon, { chased: -1, target: { x: 56 + this.roll(145), y: 72 + this.roll(80) } });
    }
  }

  /** Lo que se ve ahora: el campo, los Pokémon, lo que hay suelto y las barras. */
  view(): AthleticView {
    const actors = this.teams.flatMap((mon, team): AthleticActor[] => {
      if (mon.state === 'away') return [];
      const stamina = mon.stamina[mon.member] ?? 0;
      const mark = mon.spent > 0 ? 'spent' : mon.state === 'stagger' ? 'stunned' : mon.state === 'dash' ? 'boost' : stamina < TIRED ? 'tired' : undefined;
      // Al cambiarse se va volando y vuelve otro.
      const lift = mon.state === 'change' ? (CHANGE - mon.left) * 6 : mon.height;
      return [{ team, member: mon.member, ...mon.position, lift, facing: mon.facing, ...(mark ? { mark } : {}), ...(team === 0 ? { chosen: true } : {}) }];
    });
    const things: AthleticThing[] = this.teams.flatMap((mon) => (mon.hit > 0 && mon.state === 'stagger' ? [{ kind: 'hit', ...mon.position }] : []));
    const own = this.teams[0];
    const gauges = (own?.stamina ?? []).map((now, member) => ({ kind: 'stamina' as const, member, value: now / Math.max(1, this.row(0, member, 2, 3)) }));
    return { camera: { x: 0, y: 0 }, actors, things, gauges };
  }
}

/** Si un punto está dentro del tatami. */
const onRing = ({ x, y }: Point): boolean => {
  if (y !== between(y, RING.top, RING.bottom)) return false;
  const edge = RING.narrow - ((y - RING.top) / (RING.bottom - RING.top)) * (RING.narrow - RING.wide);
  return x >= edge && x <= 256 - edge;
};
/** Si se puede chocar con él. */
const solid = ({ state }: Wrestler): boolean => !['top', 'change', 'safe', 'away'].includes(state);
/** La clave de una pareja de equipos. */
const pairOf = (a: number, b: number): number => Math.min(a, b) * 8 + Math.max(a, b);
