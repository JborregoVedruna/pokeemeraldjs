import { AthleticEvent, ATHLETIC_MEMBERS, between, distance, facingOf, length, limited, pad, plus, withLength, type AthleticActor, type AthleticFacing, type AthleticInput, type AthleticSetup, type AthleticThing, type AthleticView, type Point } from './AthleticEvent';

/** Las rondas, y lo más que puede durar la prueba (se acaba antes: al puntuar la última). */
const ROUNDS = 6;
const LONGEST = 9000;
/** Los pasos del reloj de una ronda, y cada cuántos fotogramas avanza en cada una: las últimas van más deprisa. */
const CLOCK = 43;
const PACE = [8, 6, 6, 4, 4, 4] as const;
/** Lo que se espera antes de repartir los puntos, entre uno y otro, y antes de la ronda siguiente. */
const PAUSE = { before: 20, each: 7, after: 90, change: 60 } as const;
/** El cuadrilátero: fuera de él se cae. */
const RING = { left: 16, right: 240, top: 16, bottom: 176 } as const;
/** Dónde sale cada Pokémon. */
const START: readonly (readonly Point[])[] = [
  [{ x: 40, y: 40 }, { x: 40, y: 72 }, { x: 88, y: 40 }],
  [{ x: 216, y: 40 }, { x: 168, y: 40 }, { x: 216, y: 72 }],
  [{ x: 40, y: 168 }, { x: 88, y: 168 }, { x: 40, y: 146 }],
  [{ x: 216, y: 168 }, { x: 216, y: 146 }, { x: 168, y: 168 }],
];
/** Los círculos: el radio y lo que vale cada clase. */
const KINDS = [[0, 0], [56, 1], [32, 2], [24, 3], [16, 5]] as const;
/** Los círculos de cada disposición: clase, x, y. */
const LAYOUTS: readonly (readonly (readonly [number, number, number])[])[] = [
  [[1, 128, 96]],
  [[3, 64, 64], [2, 144, 104]],
  [[3, 200, 64], [2, 96, 112]],
  [[3, 128, 56], [2, 128, 128]],
  [[2, 192, 64], [3, 136, 56]],
  [[2, 88, 80], [3, 200, 128]],
  [[2, 64, 64], [2, 192, 64], [4, 56, 136]],
  [[2, 72, 96], [3, 144, 96], [4, 200, 96]],
  [[2, 192, 64], [3, 64, 96], [4, 184, 144]],
  [[3, 144, 56], [2, 96, 136], [4, 184, 104]],
  [[4, 208, 48], [2, 128, 96], [4, 48, 144]],
  [[4, 128, 56], [3, 128, 96], [4, 128, 136]],
  [[4, 200, 48], [3, 72, 96], [4, 184, 144]],
  [[4, 104, 48], [3, 168, 112], [4, 48, 144]],
  [[4, 48, 48], [4, 208, 48], [3, 128, 128]],
];
/** De qué disposiciones sale cada ronda: la primera y cuántas hay. */
const ROUND_LAYOUTS = [[0, 1], [1, 5], [1, 5], [6, 4], [10, 5], [10, 5]] as const;
/** El arranque de quien se acaba de mover: lo que suma y lo que dura. */
const BOOST = { speed: 2, frames: 3 } as const;
/** Lo que tarda en reponerse un agotado, lo que recupera quien no empuja y lo que anda agotado. */
const REST = 60;
const RECOVER = 2;
const CRAWL = 0.5;
/** Cada cuánto cambia de idea un Pokémon de cada rival, lo probable que es que se quede como está y la casilla en la que mira el campo. */
const RIVAL = { every: 20, stays: 30, cell: 32, good: 3 } as const;

/** Un Pokémon en el cuadrilátero. */
interface Pusher {
  position: Point;
  target: Point;
  facing: AthleticFacing;
  stamina: number;
  /** Lo que le queda agotado. */
  spent: number;
  boost: number;
  out: boolean;
  /** El empujón que da en este fotograma. */
  push: Point | null;
}

/** Empujones en el círculo: al acabar cada ronda puntúa quien está dentro de un círculo. Se mueve un Pokémon cada vez y se empuja a los demás. */
export class CirclePush extends AthleticEvent {
  private readonly teams: readonly (readonly Pusher[])[];
  private readonly points: number[];
  private round = 0;
  private time = 0;
  private layout = 0;
  /** Los que han puntuado y aún no se han apuntado, y lo que falta para el siguiente paso. */
  private waiting: { readonly team: number; readonly member: number; readonly points: number }[] = [];
  private pause = 0;
  private scoring = false;
  private shown: { readonly at: Point; readonly points: number } | null = null;
  private chosen = 0;

  constructor(setup: AthleticSetup) {
    super(setup, 2, LONGEST);
    this.points = setup.teams.map(() => 0);
    this.teams = setup.teams.map((team, t) => team.map((_, m): Pusher => ({ position: this.home(t, m), target: this.home(t, m), facing: 'up', stamina: this.most(t, m), spent: 0, boost: 0, out: false, push: null })));
  }

  /** Acaba tras la última ronda, o si se agota el tiempo. */
  override get over(): boolean {
    return this.round >= ROUNDS || super.over;
  }

  /** Los fotogramas que le quedan a la ronda. */
  override get clock(): number {
    return this.scoring ? 0 : (CLOCK - this.time) * (PACE[this.round] ?? 4);
  }

  /** Los puntos que cada equipo ha juntado en las rondas. */
  scores(): number[] {
    return [...this.points];
  }

  /** El sitio de salida de un Pokémon. */
  private home(team: number, member: number): Point {
    return START[team]?.[member] ?? { x: 128, y: 96 };
  }

  /** Lo que aguanta empujando un Pokémon. */
  private most(team: number, member: number): number {
    return this.setup.data.tables[this.index]?.[1]?.[this.athlete(team, member).stats[3] ?? 0] ?? 0;
  }

  /** Lo que vale una fila de su tabla, en puntos por fotograma. */
  private pace(team: number, member: number, row: 0 | 2): number {
    return (this.setup.data.tables[this.index]?.[row]?.[this.athlete(team, member).stats[row === 0 ? 0 : 1] ?? 0] ?? 0) / 10;
  }

  /** El radio con el que choca. */
  private body(team: number, member: number): number {
    return this.setup.data.radii[this.index]?.[this.athlete(team, member).size] ?? 8;
  }

  /** Los círculos de ahora. */
  private zones(): { readonly at: Point; readonly radius: number; readonly points: number }[] {
    return (LAYOUTS[this.layout] ?? []).map(([kind, x, y]) => ({ at: { x, y }, radius: KINDS[kind]?.[0] ?? 0, points: KINDS[kind]?.[1] ?? 0 }));
  }

  /** Un fotograma: se mueven los doce y se empujan, o se reparten los puntos de la ronda. */
  protected play(input: AthleticInput): void {
    // Entre ronda y ronda se reparten los puntos y nadie se mueve.
    if (this.scoring) return this.award();
    this.steer(input);
    this.rivals();
    this.teams.forEach((team, t) => team.forEach((mon, m) => this.move(mon, t, m)));
    this.shove();
    this.teams.forEach((team, t) => team.forEach((mon, m) => this.fall(mon, t, m)));
    if (this.frame % (PACE[this.round] ?? 4) === 0 && ++this.time >= CLOCK) this.finishRound();
  }

  /** El jugador: B, L y R eligen Pokémon y la cruceta lo mueve; al soltarla se para. */
  private steer(input: AthleticInput): void {
    if (input.pressed.has('b') || input.pressed.has('r')) this.chosen = (this.chosen + 1) % ATHLETIC_MEMBERS;
    if (input.pressed.has('l')) this.chosen = (this.chosen + 2) % ATHLETIC_MEMBERS;
    const own = this.teams[0]?.[this.chosen];
    if (!own || own.out) return;
    const way = pad(input.held);
    if (length(pad(input.pressed)) > 0) own.boost = BOOST.frames;
    own.target = length(way) > 0 ? plus(own.position, { x: way.x * 16, y: way.y * 16 }) : own.position;
  }

  /** Cada tanto, un Pokémon de cada rival elige adónde ir. */
  private rivals(): void {
    if (this.frame % RIVAL.every !== 0) return;
    const member = ATHLETIC_MEMBERS - 1 - (Math.floor(this.frame / RIVAL.every) % ATHLETIC_MEMBERS);
    this.teams.forEach((team, t) => {
      const mon = team[member];
      if (t === 0 || !mon || mon.out || this.roll(100) < RIVAL.stays) return;
      mon.target = this.choose(mon, t, member);
      mon.boost = BOOST.frames;
    });
  }

  /** Mira las casillas de alrededor y, si ninguna es buena, las de más lejos: quiere círculos y pocos rivales. */
  private choose(mon: Pusher, team: number, member: number): Point {
    const zones = this.zones();
    const others = this.teams.flatMap((mons, t) => (t === team ? [] : mons.filter(({ out }) => !out)));
    /** Un punto cualquiera de cada casilla a esa distancia, con lo que vale. */
    const look = (reach: number): { readonly spot: Point; readonly score: number }[] => Array.from({ length: (reach * 2 + 1) ** 2 }, (_, i) => {
      const [column, row] = [(i % (reach * 2 + 1)) - reach, Math.floor(i / (reach * 2 + 1)) - reach];
      const spot = { x: mon.position.x + column * RIVAL.cell + this.roll(RIVAL.cell) - 16, y: mon.position.y + row * RIVAL.cell + this.roll(RIVAL.cell) - 16 };
      if (!inside(spot, 8)) return { spot, score: -100 };
      const zone = zones.find(({ at, radius }) => distance(at, spot) < radius);
      // En el círculo, cuanto más valga mejor; con rivales cerca, peor, y más si está cansado.
      const crowd = others.filter(({ position }) => distance(position, spot) < RIVAL.cell / 2).length;
      return { spot, score: (zone ? 4 + zone.points : 0) - crowd * (mon.stamina === 0 ? 3 : 1) };
    });
    /** Una de las mejores. */
    const best = (cells: ReturnType<typeof look>): { readonly spot: Point; readonly score: number } | undefined => {
      const top = Math.max(...cells.map(({ score }) => score));
      return this.pick(cells.filter(({ score }) => score === top));
    };
    // Quien ya está en un buen sitio se queda.
    const own = zones.some(({ at, radius }) => distance(at, mon.position) < radius - this.body(team, member) / 2);
    if (own) return mon.position;
    const near = best(look(1));
    return (near && near.score >= RIVAL.good ? near : best(look(3)))?.spot ?? mon.position;
  }

  /** Un Pokémon anda hacia donde va, o empuja a quien tiene delante. */
  private move(mon: Pusher, team: number, member: number): void {
    mon.push = null;
    if (mon.out) return;
    if (mon.boost > 0) mon.boost--;
    if (mon.spent > 0 && --mon.spent === 0) mon.stamina = this.most(team, member);
    const way = { x: mon.target.x - mon.position.x, y: mon.target.y - mon.position.y };
    mon.facing = facingOf(way, mon.facing);
    const blocked = length(way) > 0 && this.touching(mon, team, member).some(({ mon: other }) => (other.position.x - mon.position.x) * way.x + (other.position.y - mon.position.y) * way.y > 0);
    if (!blocked) {
      // Andando o quieto recupera fuerzas.
      if (mon.spent === 0) mon.stamina = Math.min(this.most(team, member), mon.stamina + RECOVER);
      mon.position = plus(mon.position, limited(way, mon.spent > 0 ? CRAWL : this.pace(team, member, 2)));
      return;
    }
    if (mon.spent > 0) return;
    // Empujar cansa; el que se queda sin fuerzas se agota.
    mon.push = withLength(way, this.pace(team, member, 0) + (mon.boost > 0 ? BOOST.speed : 0));
    if (mon.stamina > 0) mon.stamina--;
    else mon.spent = REST;
  }

  /** Los que está tocando un Pokémon. */
  private touching(mon: Pusher, team: number, member: number): { readonly mon: Pusher; readonly team: number; readonly member: number }[] {
    return this.teams.flatMap((others, t) => others.map((other, m) => ({ mon: other, team: t, member: m }))).filter((other) => other.mon !== mon && !other.mon.out && distance(other.mon.position, mon.position) <= this.body(team, member) + this.body(other.team, other.member));
  }

  /** Cada empujón pasa de uno a otro por los que se tocan, y todos se mueven a la vez. */
  private shove(): void {
    const moves = new Map<Pusher, Point>();
    /** Empuja a uno y a los que tiene delante. */
    const pass = (mon: Pusher, team: number, member: number, push: Point, seen: ReadonlySet<Pusher>): void => {
      moves.set(mon, plus(moves.get(mon) ?? { x: 0, y: 0 }, push));
      for (const next of this.touching(mon, team, member)) {
        const to = { x: next.mon.position.x - mon.position.x, y: next.mon.position.y - mon.position.y };
        const dot = to.x * push.x + to.y * push.y;
        if (seen.has(next.mon) || dot <= 0) continue;
        // De frente pasa entero; de lado, solo la parte que va hacia él.
        const straight = dot / (length(to) * length(push)) >= Math.SQRT1_2;
        pass(next.mon, next.team, next.member, straight ? push : withLength(to, dot / length(to)), new Set([...seen, next.mon]));
      }
    };
    this.teams.forEach((team, t) => team.forEach((mon, m) => {
      if (!mon.push) return;
      const others = this.touching(mon, t, m).filter((other) => other.team !== t);
      if (others.length > 0 && mon.boost === BOOST.frames - 1) this.count(t, m, 'tackles');
      pass(mon, t, m, mon.push, new Set([mon]));
    }));
    for (const [mon, by] of moves) {
      mon.position = plus(mon.position, by);
      // A quien empujan se le olvida adónde iba.
      if (!mon.push) mon.target = mon.position;
    }
    if (this.teams[0]?.some(({ push }) => push) && this.frame % 8 === 0) this.sound('bump');
  }

  /** Fuera del cuadrilátero se cae hasta la ronda siguiente. */
  private fall(mon: Pusher, team: number, member: number): void {
    if (mon.out || inside(mon.position, 0)) return;
    mon.out = true;
    mon.spent = 0;
    this.count(team, member, 'falls');
    this.count(team, member, 'failures');
    if (mon.push) this.count(team, member, 'selfHits');
    this.sound('fall', team);
  }

  /** Se acaba el tiempo: se mira quién está en cada círculo. */
  private finishRound(): void {
    this.scoring = true;
    this.pause = PAUSE.before;
    this.waiting = this.zones().flatMap(({ at, radius, points }) => this.teams.flatMap((team, t) => team.flatMap((mon, m) => (!mon.out && distance(mon.position, at) < radius ? [{ team: t, member: m, points }] : []))));
    for (const [t, team] of this.teams.entries()) for (const [m, mon] of team.entries()) Object.assign(mon, { target: mon.position, stamina: this.most(t, m), spent: 0, boost: 0, push: null });
    this.sound('whistle');
  }

  /** Apunta uno a uno los puntos y prepara la ronda siguiente. */
  private award(): void {
    if (--this.pause > 0) {
      // A mitad de la espera cambian los círculos.
      if (this.waiting.length === 0 && this.pause === PAUSE.change) this.nextRound();
      return;
    }
    const next = this.waiting.shift();
    if (next) {
      this.points[next.team] = (this.points[next.team] ?? 0) + next.points;
      this.count(next.team, next.member, 'points');
      this.shown = { at: this.teams[next.team]?.[next.member]?.position ?? { x: 0, y: 0 }, points: next.points };
      this.sound('point', next.team);
      this.pause = PAUSE.each;
      if (this.waiting.length === 0) this.pause = PAUSE.after;
    } else if (this.time >= CLOCK) this.pause = PAUSE.after;
    else {
      this.scoring = false;
      this.shown = null;
    }
  }

  /** Otra ronda: vuelven los que se cayeron y salen otros círculos. */
  private nextRound(): void {
    this.round++;
    this.time = 0;
    this.shown = null;
    const [first, count] = ROUND_LAYOUTS[this.round] ?? [this.layout, 1];
    // No se repite la disposición de la ronda anterior.
    this.layout = this.pick(Array.from({ length: count }, (_, i) => first + i).filter((layout) => layout !== this.layout)) ?? first;
    this.teams.forEach((team, t) => team.forEach((mon, m) => {
      if (mon.out) Object.assign(mon, { out: false, position: this.home(t, m), target: this.home(t, m), facing: 'down' });
    }));
  }

  /** Lo que se ve ahora: el campo, los Pokémon, lo que hay suelto y las barras. */
  view(): AthleticView {
    const actors = this.teams.flatMap((team, t) => team.flatMap((mon, member): AthleticActor[] => {
      if (mon.out) return [];
      const mark = mon.spent > 0 ? 'spent' : mon.push ? 'charge' : undefined;
      return [{ team: t, member, ...mon.position, lift: 0, facing: mon.facing, ...(mark ? { mark } : {}), ...(t === 0 && member === this.chosen ? { chosen: true } : {}) }];
    }));
    const things: AthleticThing[] = this.zones().map(({ at, points }) => ({ kind: 'zone', ...at, frame: points }));
    if (this.shown) things.push({ kind: 'points', ...this.shown.at, frame: this.shown.points });
    const own = this.teams[0] ?? [];
    return { camera: { x: 0, y: 0 }, actors, things, gauges: own.map(({ stamina }, member) => ({ kind: 'stamina' as const, member, value: stamina / Math.max(1, this.most(0, member)) })) };
  }
}

/** Si un punto está dentro del cuadrilátero, a `margin` de la raya. */
const inside = ({ x, y }: Point, margin: number): boolean => x === between(x, RING.left + margin, RING.right - margin) && y === between(y, RING.top + margin, RING.bottom - margin);
