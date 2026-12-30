import { AthleticEvent, ATHLETIC_FPS, between, distance, facingOf, limited, pad, plus, slowed, withLength, type AthleticActor, type AthleticFacing, type AthleticInput, type AthleticSetup, type AthleticThing, type AthleticView, length, type Point } from './AthleticEvent';

/** Lo que dura, en fotogramas, y el tope de puntos. */
const DURATION = 1800;
const MOST = 200;
/** Dónde sale cada Pokémon, por equipo. */
const START_X = [40, 96, 160, 216] as const;
const START_Y = [40, 88, 152] as const;
/** Hasta dónde llega el campo; fuera, se cae y tarda en volver. */
const FIELD = { left: 8, right: 248, top: 8, bottom: 180 } as const;
const AWAY = 90;
/** El vuelo de un disco: por encima del mar hasta llegar al campo, y dónde aterriza. */
const SEA = 288;
const LANDS = 480;
const REACH = 14;
/** Los segundos que quedan en los que cambia el ritmo de los discos. */
const PHASES = [55, 40, 20, 0] as const;
/** Lo que se frena quien ha sido empujado, y lo más que sale despedido. */
const DRAG = 0.8;
const PUSHED = 8;
/** Los rivales: cada cuánto piensan y cambian de sitio, desde dónde ven un disco y desde dónde saltan, lo probable que es por Pokémon y la ventaja con la que aflojan. */
const RIVAL = { think: 20, home: 90, sees: 56, jumps: 16, chance: [40, 30, 20], ahead: 20 } as const;

/** Un Pokémon en el campo. */
interface Catcher {
  position: Point;
  target: Point;
  velocity: Point;
  facing: AthleticFacing;
  jump: number;
  away: number;
  /** El disco al que va, si es de un rival. */
  chasing: number;
}

/** Un disco. `state`: volando, en el suelo o cogido, con lo que ha valido. */
interface Disc {
  progress: number;
  readonly path: number;
  readonly speed: number;
  points: number;
  shown: number;
}

/** Por dónde va un disco a esa altura del vuelo (GetDiscX). */
export const discX = (progress: number, path: number): number => Math.trunc((38 * progress * (path - 7)) / 1000) + 128 + Math.floor(64 * Math.sin((progress * 2 * Math.PI) / 180));

/** Lo que vale coger un disco ahí: cuanto más lejos del mar, más, y las esquinas de cada franja valen lo de la siguiente. */
export const discPoints = ({ x, y }: Point): number => {
  const [column, row] = [Math.floor(x / 8), Math.floor(y / 8)];
  const bands = [[9, 1], [15, 2], [20, 3]] as const;
  const at = bands.findIndex(([end]) => row < end);
  const band = bands[at];
  if (!band) return 5;
  // En las tres últimas filas de la franja, por fuera del centro.
  const edge = [[8, 23], [5, 26], [2, 29]][band[0] - 1 - row];
  const corner = edge !== undefined && (column < (edge[0] ?? 0) || column > (edge[1] ?? 31));
  return corner ? (bands[at + 1]?.[1] ?? 5) : band[1];
};

/** Caza de discos: salen del mar y hay que saltar debajo. Se mueve un Pokémon cada vez. */
export class DiscCatch extends AthleticEvent {
  private readonly teams: readonly (readonly Catcher[])[];
  private readonly points: number[];
  private discs: Disc[] = [];
  private delay = 0;
  private chosen = 0;
  private readonly touching = new Set<string>();

  constructor(setup: AthleticSetup) {
    super(setup, 4, DURATION);
    this.points = setup.teams.map(() => 0);
    this.teams = setup.teams.map((team, t) => team.map((_, m): Catcher => ({ position: this.home(t, m), target: this.home(t, m), velocity: { x: 0, y: 0 }, facing: 'up', jump: 0, away: 0, chasing: -1 })));
  }

  /** Los puntos de los discos que ha cogido cada equipo. */
  scores(): number[] {
    return [...this.points];
  }

  /** El sitio de salida de un Pokémon. */
  private home(team: number, member: number): Point {
    return { x: START_X[team] ?? 0, y: START_Y[member] ?? 0 };
  }

  /** Un fotograma: el elegido se mueve o salta, vuelan los discos y los rivales van a por ellos. */
  protected play(input: AthleticInput): void {
    // B y L o R cambian de Pokémon; la cruceta lo mueve y A salta.
    if (input.pressed.has('b') || input.pressed.has('r')) this.chosen = (this.chosen + 1) % 3;
    if (input.pressed.has('l')) this.chosen = (this.chosen + 2) % 3;
    const own = this.teams[0]?.[this.chosen];
    if (own && own.away === 0) {
      const way = pad(input.held);
      own.target = length(way) > 0 ? plus(own.position, { x: way.x * 24, y: way.y * 24 }) : own.position;
      if (input.pressed.has('a')) this.jump(0, this.chosen);
    }
    this.launch();
    this.teams.forEach((team, t) => team.forEach((mon, m) => {
      if (t > 0 && mon.away === 0) this.rival(t, m);
      this.move(t, m);
    }));
    this.crash();
    this.discs = this.discs.filter((disc) => this.fly(disc));
  }

  /** Salta, si sabe. */
  private jump(team: number, member: number): void {
    const mon = this.teams[team]?.[member];
    if (!mon || mon.jump > 0 || this.athlete(team, member).stats[2] === 0) return;
    mon.jump = this.value(team, member, 0, 'jump') * 2;
    this.count(team, member, 'jumps');
    this.sound('jump', team);
  }

  /** Sale otro disco: al principio de uno en uno y con pausa; luego dos a la vez, y al final más rápidos. */
  private launch(): void {
    if (this.delay > 0) {
      this.delay--;
      return;
    }
    const seconds = Math.ceil(this.clock / ATHLETIC_FPS);
    const phase = PHASES.findIndex((from) => seconds >= from);
    this.delay = phase % 2 === 0 ? 30 : 0;
    if (this.discs.length < (phase === 0 ? 1 : 2)) this.discs.push({ progress: 0, path: this.roll(15), speed: phase < 3 ? 4 : (this.roll(2) + 1) * 4, points: 0, shown: 0 });
  }

  /** Un fotograma de un disco; falso, cuando ya no está. */
  private fly(disc: Disc): boolean {
    if (disc.points > 0) return ++disc.shown < 20;
    if (disc.progress >= LANDS) return ++disc.shown < 48 / disc.speed;
    if (disc.progress >= SEA) {
      const at = { x: discX(disc.progress, disc.path), y: disc.progress - SEA };
      // Lo coge el primero que esté saltando debajo.
      for (const [t, team] of this.teams.entries()) for (const [m, mon] of team.entries()) {
        if (mon.jump === 0 || disc.points > 0 || distance(mon.position, at) > this.radius(t, m) + REACH) continue;
        disc.points = discPoints(mon.position);
        this.points[t] = Math.min(MOST, (this.points[t] ?? 0) + disc.points);
        this.count(t, m, 'points');
        this.sound(`catch${disc.points}`, t);
      }
      if (disc.points > 0) return true;
    }
    disc.progress += disc.speed;
    return true;
  }

  /** Un rival: vuelve a su zona, va hacia el disco que ve y salta cuando lo tiene encima. */
  private rival(team: number, member: number): void {
    const mon = this.teams[team]?.[member] as Catcher;
    const beat = this.frame + team * 7 + member * 5;
    if (beat % RIVAL.home === 0) mon.target = { x: (START_X[team] ?? 0) + this.roll(33) - 16, y: (START_Y[member] ?? 0) + this.roll(33) - 16 };
    /** Si tiene un disco a esa distancia o menos. */
    const near = (disc: Disc, reach: number): boolean => disc.points === 0 && disc.progress >= SEA && disc.progress < LANDS && distance(mon.position, { x: discX(disc.progress, disc.path), y: disc.progress - SEA }) <= reach + this.radius(team, member);
    const seen = this.discs.find((disc) => near(disc, RIVAL.sees));
    if (beat % RIVAL.think === 0 && seen) mon.target = { x: discX(mon.target.y + SEA, seen.path), y: mon.target.y };
    // Si su equipo va muy por delante de la media, no salta.
    const average = this.points.reduce((sum, now) => sum + now, 0) / this.points.length;
    const chance = (this.points[team] ?? 0) > average + RIVAL.ahead ? 0 : (RIVAL.chance[member] ?? 0);
    if (this.discs.some((disc) => near(disc, RIVAL.jumps)) && this.roll(100) < chance) this.jump(team, member);
  }

  /** Se mueve hacia donde va o sale despedido; fuera del campo se cae. */
  private move(team: number, member: number): void {
    const mon = this.teams[team]?.[member] as Catcher;
    if (mon.away > 0) {
      if (--mon.away === 0) Object.assign(mon, { position: this.home(team, member), target: this.home(team, member), velocity: { x: 0, y: 0 }, facing: 'down' });
      return;
    }
    if (mon.jump > 0) mon.jump--;
    if (length(mon.velocity) > 0) {
      mon.position = plus(mon.position, mon.velocity);
      mon.target = mon.position;
      mon.velocity = slowed(mon.velocity, DRAG);
    } else {
      const way = { x: mon.target.x - mon.position.x, y: mon.target.y - mon.position.y };
      mon.facing = facingOf(way, mon.facing);
      mon.position = plus(mon.position, limited(way, this.value(team, member, 3, 'speed') / 10));
    }
    const { x, y } = mon.position;
    if (mon.jump === 0 && (x < FIELD.left || x >= FIELD.right || y < FIELD.top || y >= FIELD.bottom)) {
      this.count(team, member, 'falls');
      mon.away = AWAY;
      this.sound('fall', team);
    }
    // Andando no se sale nadie: solo empujado.
    if (length(mon.velocity) === 0 && mon.away === 0) mon.position = { x: between(x, FIELD.left, FIELD.right - 1), y: between(y, FIELD.top, FIELD.bottom - 1) };
  }

  /** Los que se tocan se apartan: a cada uno lo empuja la fuerza del otro, y un poco más si es pequeño. */
  private crash(): void {
    const all = this.teams.flatMap((team, t) => team.map((mon, m) => ({ mon, t, m })));
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
      const pair = `${a.t}${a.m}${b.t}${b.m}`;
      if (a.mon.away > 0 || b.mon.away > 0 || distance(a.mon.position, b.mon.position) > this.radius(a.t, a.m) + this.radius(b.t, b.m)) {
        this.touching.delete(pair);
        return;
      }
      if (this.touching.has(pair)) return;
      this.touching.add(pair);
      const apart = { x: a.mon.position.x - b.mon.position.x, y: a.mon.position.y - b.mon.position.y };
      /** El empujón que recibe uno del otro. */
      const push = (who: typeof a, from: typeof a, sign: number): void => {
        const power = (this.value(from.t, from.m, 2, 'power') / 10) * (this.athlete(who.t, who.m).large ? 1 : 1.2);
        who.mon.velocity = withLength({ x: apart.x * sign, y: apart.y * sign }, Math.min(PUSHED, power));
      };
      push(a, b, 1);
      push(b, a, -1);
      this.count(a.t, a.m, a.t === b.t ? 'selfHits' : 'tackles');
      this.count(b.t, b.m, a.t === b.t ? 'selfHits' : 'tackles');
      this.sound('bump', a.t);
    }));
  }

  /** Lo que se ve ahora: el campo, los Pokémon, lo que hay suelto y las barras. */
  view(): AthleticView {
    const actors = this.teams.flatMap((team, t) => team.flatMap((mon, member): AthleticActor[] => {
      if (mon.away > 0) return [];
      const half = this.value(t, member, 0, 'jump');
      // El salto es una parábola, de veinticuatro puntos como mucho.
      const lift = mon.jump > 0 ? Math.min(24, (this.value(t, member, 1, 'jump') / 10) * (half * half - (mon.jump - half) ** 2)) : 0;
      return [{ team: t, member, ...mon.position, lift, facing: mon.facing, ...(t === 0 && member === this.chosen ? { chosen: true } : {}) }];
    }));
    const things = this.discs.map((disc): AthleticThing => {
      const at = { x: discX(disc.progress, disc.path), y: disc.progress - SEA };
      return disc.points > 0 ? { kind: 'points', ...at, frame: disc.points } : { kind: 'disc', ...at, frame: disc.progress >= LANDS ? 1 : 0 };
    });
    return { camera: { x: 0, y: 0 }, actors, things, gauges: [] };
  }
}
