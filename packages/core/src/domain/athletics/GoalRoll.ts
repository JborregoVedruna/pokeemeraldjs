import { AthleticEvent, ATHLETIC_MEMBERS, between, distance, facingOf, length, limited, pad, plus, withLength, type AthleticActor, type AthleticFacing, type AthleticInput, type AthleticSetup, type AthleticThing, type AthleticView, type Point } from './AthleticEvent';

/** Lo que dura, en fotogramas, y el tope de puntos. */
const DURATION = 1800;
const MOST = 99;
/** El campo, y dónde sale cada Pokémon. */
const FIELD = { left: 8, right: 247, top: 16, bottom: 183, middleX: 128, middleY: 96 } as const;
const START: readonly (readonly Point[])[] = [
  [{ x: 88, y: 80 }, { x: 48, y: 80 }, { x: 72, y: 56 }],
  [{ x: 168, y: 80 }, { x: 208, y: 80 }, { x: 184, y: 56 }],
  [{ x: 88, y: 128 }, { x: 48, y: 128 }, { x: 72, y: 152 }],
  [{ x: 168, y: 128 }, { x: 208, y: 128 }, { x: 184, y: 152 }],
];
/** Las porterías: una esquina por equipo, de un poste al otro. */
const GOALS: readonly (readonly [Point, Point])[] = [
  [{ x: 64, y: 16 }, { x: 0, y: 80 }],
  [{ x: 256, y: 80 }, { x: 192, y: 16 }],
  [{ x: 0, y: 128 }, { x: 64, y: 192 }],
  [{ x: 192, y: 192 }, { x: 256, y: 128 }],
];
const POSTS: readonly Point[] = [{ x: 64, y: 24 }, { x: 8, y: 80 }, { x: 192, y: 24 }, { x: 248, y: 80 }, { x: 8, y: 128 }, { x: 64, y: 184 }, { x: 192, y: 184 }, { x: 248, y: 128 }];
const POST = 8;
/** Las pelotas: su radio, y dónde salen (cinco columnas por tres filas). */
const BALL = { small: 8, big: 12 } as const;
const SPAWN = { x: 80, y: 88, columns: 5, rows: 3, stepX: 24, stepY: 16 } as const;
/** Lo que corre una pelota chutada y una empujada, en cada fotograma, según la habilidad. */
const KICKED: readonly (readonly number[])[] = [
  [7, 7, 6, 5, 5, 5, 5, 4, 4, 4, 4, 4, 4, 4, 4, 3, 3, 3, 2, 2, 1], [7, 7, 6, 6, 5, 5, 5, 5, 5, 5, 5, 4, 4, 4, 4, 4, 3, 3, 3, 2, 2, 1],
  [7, 7, 6, 6, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 4, 4, 4, 4, 3, 3, 2, 2, 1], [7, 7, 7, 7, 6, 6, 6, 6, 6, 6, 5, 5, 5, 5, 5, 4, 4, 4, 4, 4, 3, 3, 3, 2, 2, 1],
  [7, 7, 7, 7, 7, 7, 7, 6, 6, 6, 6, 6, 6, 6, 5, 5, 5, 5, 5, 4, 4, 4, 4, 4, 3, 3, 3, 2, 2, 1],
];
const ROLLED: readonly (readonly number[])[] = [[5, 5, 5, 4, 4, 4, 4, 3, 3, 3, 3, 2, 2, 1, 1], [4, 4, 4, 3, 3, 3, 2, 2, 1, 1]];
/** Hasta qué velocidad derriba una pelota chutada, según la fuerza. */
const HARD = [7, 7, 6, 5, 4] as const;
/** La segunda pelota sale a la mitad, y la primera puede volver grande: lo probable que es según lo que quede. */
const SECOND = 900;
const BIG = [[1200, 0], [600, 5], [300, 10], [0, 25]] as const;
/** Lo que tarda en volver a salir una pelota, y en empezar a rodar. */
const GONE = 18;
/** El retroceso: al chutar y al recibir. */
const RECOIL = { kick: 3, hit: 7, wait: 30 } as const;
const STUN = 90;
/** Con menos fuerzas que esto va despacio; y lo que recupera parado. */
const TIRED = { power: 30, speed: 2 } as const;
const REST = { every: 10, power: 2 } as const;
/** Cada cuánto actúa un Pokémon de cada rival, y los sitios en los que espera el portero de cada esquina. */
const THINK = 3;
const GUARD: readonly (readonly Point[])[] = [
  [{ x: 48, y: 64 }, { x: 72, y: 48 }, { x: 32, y: 88 }], [{ x: 208, y: 64 }, { x: 184, y: 48 }, { x: 224, y: 88 }],
  [{ x: 48, y: 144 }, { x: 72, y: 160 }, { x: 32, y: 120 }], [{ x: 208, y: 144 }, { x: 184, y: 160 }, { x: 224, y: 120 }],
];

/** Un jugador. */
interface Roller {
  position: Point;
  target: Point;
  way: Point;
  facing: AthleticFacing;
  dashing: boolean;
  power: number;
  stun: number;
  rest: number;
  /** El retroceso: hacia dónde, cuánto queda y lo que tarda en poder moverse. */
  recoil: Point;
  kick: number;
  wait: number;
  /** Lo que espera el rival. */
  think: number;
}

/** Una pelota. `gone`: lo que le falta para volver a salir. */
interface Ball {
  position: Point;
  way: Point;
  big: boolean;
  gone: number;
  /** Las velocidades que le quedan, si va chutada y lo que quita. */
  speeds: readonly number[];
  kicked: boolean;
  strength: number;
  hard: number;
  last: { readonly team: number; readonly member: number } | null;
  readonly touching: Set<string>;
}

/** Goles rodando: cuatro porterías y una o dos pelotas. Se corre contra la pelota para chutar, y cada gol quita uno al que lo encaja. */
export class GoalRoll extends AthleticEvent {
  private readonly teams: readonly (readonly Roller[])[];
  private readonly points: number[];
  private readonly balls: Ball[];
  private missed = 0;
  private chosen = 0;
  /** Quién hace de portero, de delantero y de comodín en cada equipo. */
  private readonly roles: readonly (readonly number[])[];

  constructor(setup: AthleticSetup) {
    super(setup, 9, DURATION);
    this.points = setup.teams.map(() => 0);
    this.teams = setup.teams.map((team, t) => team.map((_, m): Roller => {
      const at = START[t]?.[m] ?? { x: 128, y: 96 };
      return { position: at, target: at, way: { x: 0, y: 0 }, facing: 'down', dashing: false, power: this.row(t, m, 2, 3), stun: 0, rest: 0, recoil: { x: 0, y: 0 }, kick: 0, wait: 0, think: 0 };
    }));
    this.balls = [this.fresh()];
    // El más hábil y resistente se queda de portero; de los otros, el que mejor chuta va delante.
    this.roles = setup.teams.map((team, t) => {
      const order = team.map((_, m) => m).sort((a, b) => this.stat(t, b, 4) + this.row(t, b, 2, 3) - this.stat(t, a, 4) - this.row(t, a, 2, 3));
      const [guard = 0, ...rest] = order;
      return [guard, ...rest.sort((a, b) => this.stat(t, b, 4) + this.stat(t, b, 0) - this.stat(t, a, 4) - this.stat(t, a, 0))];
    });
  }

  /** Los goles de cada equipo. */
  scores(): number[] {
    return [...this.points];
  }

  /** El nivel de una característica. */
  private stat(team: number, member: number, stat: number): number {
    return this.athlete(team, member).stats[stat] ?? 0;
  }

  /** Lo que vale una fila de su tabla. */
  private row(team: number, member: number, row: number, stat: number): number {
    return this.setup.data.tables[this.index]?.[row]?.[this.stat(team, member, stat)] ?? 0;
  }

  /** El radio con el que choca. */
  private body(team: number, member: number): number {
    return this.setup.data.radii[this.index]?.[this.athlete(team, member).size] ?? 8;
  }

  /** Una pelota nueva en uno de los quince sitios, lejos de la otra. */
  private fresh(other?: Ball): Ball {
    const spots = Array.from({ length: SPAWN.columns * SPAWN.rows }, (_, i) => ({ x: SPAWN.x + (i % SPAWN.columns) * SPAWN.stepX, y: SPAWN.y + Math.floor(i / SPAWN.columns) * SPAWN.stepY })).filter((spot) => !other || distance(spot, other.position) > SPAWN.stepX);
    return { position: this.pick(spots) ?? { x: 128, y: 104 }, way: { x: 0, y: 0 }, big: false, gone: 0, speeds: [], kicked: false, strength: 0, hard: 0, last: null, touching: new Set() };
  }

  /** Un fotograma: se mueven los Pokémon y las pelotas, y se mira si es gol. */
  protected play(input: AthleticInput): void {
    this.steer(input);
    this.rivals();
    this.teams.forEach((team, t) => team.forEach((mon, m) => this.move(mon, t, m)));
    if (this.balls.length === 1 && this.clock <= SECOND) this.balls.push(this.fresh(this.balls[0]));
    this.balls.forEach((ball, i) => {
      this.roam(ball, i);
      if (ball.gone === 0) this.touch(ball);
      if (ball.gone === 0) this.goal(ball);
    });
    this.clash();
  }

  /** El jugador: B, L y R eligen Pokémon, la cruceta lo mueve y con A corre a chutar. */
  private steer(input: AthleticInput): void {
    if (input.pressed.has('b') || input.pressed.has('r')) this.chosen = (this.chosen + 1) % ATHLETIC_MEMBERS;
    if (input.pressed.has('l')) this.chosen = (this.chosen + 2) % ATHLETIC_MEMBERS;
    const mon = this.teams[0]?.[this.chosen];
    if (!mon || mon.stun > 0 || mon.kick > 0 || mon.dashing) return;
    const way = pad(input.held);
    mon.target = length(way) > 0 ? plus(mon.position, { x: way.x * 16, y: way.y * 16 }) : mon.position;
    if (!input.pressed.has('a') || mon.power < TIRED.power) return;
    // La carrera va hacia donde mira, o hacia donde se pulsa.
    const ahead = length(way) > 0 ? way : ({ up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } })[mon.facing];
    this.dash(mon, 0, this.chosen, plus(mon.position, withLength(ahead, 48)));
  }

  /** Echa a correr hacia un sitio. */
  private dash(mon: Roller, team: number, member: number, target: Point): void {
    mon.target = target;
    mon.dashing = true;
    this.count(team, member, 'dashes');
  }

  /** Un Pokémon anda, corre, retrocede o se queda aturdido. */
  private move(mon: Roller, team: number, member: number): void {
    mon.way = { x: 0, y: 0 };
    const before = mon.position;
    if (mon.wait > 0) mon.wait--;
    if (mon.kick > 0) {
      mon.position = this.keep(plus(mon.position, { x: mon.recoil.x * mon.kick, y: mon.recoil.y * mon.kick }), before, this.body(team, member));
      mon.target = mon.position;
      mon.kick--;
    }
    if (mon.stun > 0) {
      if (--mon.stun === 0) mon.power = this.row(team, member, 2, 3);
      return;
    }
    if (mon.kick > 0 || mon.wait > 0) return;
    const way = { x: mon.target.x - mon.position.x, y: mon.target.y - mon.position.y };
    // Parado recupera fuerzas.
    if (length(way) === 0) {
      mon.dashing = false;
      if (++mon.rest % REST.every === 0) mon.power = Math.min(this.row(team, member, 2, 3), mon.power + REST.power);
      return;
    }
    mon.way = withLength(way, 1);
    mon.facing = facingOf(way, mon.facing);
    const speed = mon.power < TIRED.power ? TIRED.speed : this.row(team, member, mon.dashing ? 4 : 3, 1) / 10;
    const next = plus(mon.position, limited(way, speed));
    mon.position = this.keep(next, before, this.body(team, member));
    // Contra la pared se para.
    if (mon.position !== next) Object.assign(mon, { target: mon.position, dashing: false });
  }

  /** Mete a alguien en el campo, sin dejarle entrar en las porterías. */
  private keep(next: Point, before: Point, radius: number): Point {
    const inside = { x: between(next.x, FIELD.left + radius, FIELD.right - radius), y: between(next.y, FIELD.top + radius, FIELD.bottom - radius) };
    if (GOALS.some((goal) => beyond(goal, inside) > -radius)) return before;
    return inside.x === next.x && inside.y === next.y ? next : inside;
  }

  /** Un fotograma de una pelota: vuelve a salir, o rueda y rebota en las paredes. */
  private roam(ball: Ball, index: number): void {
    if (ball.gone > 0) {
      if (--ball.gone > 0) return;
      const other = this.balls[1 - index];
      Object.assign(ball, this.fresh(other), { big: index === 0 && this.bigNow() });
      return;
    }
    const [speed = 0, ...rest] = ball.speeds;
    ball.speeds = rest;
    if (speed === 0) {
      ball.kicked = false;
      return;
    }
    // Deja de derribar cuando va más despacio de lo que da la fuerza de quien la chutó.
    if (speed < ball.hard) ball.kicked = false;
    const next = plus(ball.position, { x: ball.way.x * speed, y: ball.way.y * speed });
    const radius = BALL.small;
    const [x, y] = [between(next.x, FIELD.left + radius, FIELD.right - radius), between(next.y, FIELD.top + radius, FIELD.bottom - radius)];
    ball.way = { x: x === next.x ? ball.way.x : -ball.way.x, y: y === next.y ? ball.way.y : -ball.way.y };
    ball.position = { x, y };
  }

  /** Si la primera pelota vuelve grande: cada vez que no, sube un poco la suerte. */
  private bigNow(): boolean {
    const chance = Math.min(100, (BIG.find(([from]) => this.clock >= from)?.[1] ?? 0) + this.missed);
    const big = this.roll(100) < chance;
    this.missed = big ? 0 : Math.min(100, this.missed + 1);
    return big;
  }

  /** La pelota contra los Pokémon y los postes. */
  private touch(ball: Ball): void {
    const radius = ball.big ? BALL.big : BALL.small;
    this.teams.forEach((team, t) => team.forEach((mon, m) => {
      const key = `${t}${m}`;
      if (distance(mon.position, ball.position) > this.body(t, m) + radius) {
        ball.touching.delete(key);
        return;
      }
      if (mon.kick > 0 || mon.wait > 0) return;
      const apart = { x: ball.position.x - mon.position.x, y: ball.position.y - mon.position.y };
      const away = length(apart) > 0 ? withLength(apart, 1) : { x: 0, y: -1 };
      if (ball.kicked) {
        if (ball.last?.team !== t || ball.last.member !== m) this.hurt(ball, mon, t, m, away);
      } else if (!ball.touching.has(key) || length(mon.way) > 0) this.push(ball, mon, t, m, away);
      ball.touching.add(key);
    }));
    for (const post of POSTS) {
      const apart = { x: ball.position.x - post.x, y: ball.position.y - post.y };
      const dot = ball.way.x * apart.x + ball.way.y * apart.y;
      if (length(apart) > POST + radius || dot >= 0 || length(apart) === 0) continue;
      // Rebota en el poste como en un espejo.
      const side = withLength(apart, 1);
      const toward = ball.way.x * side.x + ball.way.y * side.y;
      ball.way = { x: ball.way.x - 2 * toward * side.x, y: ball.way.y - 2 * toward * side.y };
      this.sound('post');
    }
  }

  /** Una pelota chutada le da a alguien: pierde fuerzas y retrocede; sin fuerzas, se queda aturdido. */
  private hurt(ball: Ball, mon: Roller, team: number, member: number, away: Point): void {
    mon.power = Math.max(0, mon.power - ball.strength);
    Object.assign(mon, { recoil: { x: -away.x, y: -away.y }, kick: RECOIL.hit, wait: RECOIL.wait, dashing: false });
    if (mon.power === 0) {
      mon.stun = STUN;
      this.count(team, member, 'failures');
    }
    ball.last = { team, member };
    ball.way = away;
    this.sound('hurt', team);
  }

  /** Alguien toca la pelota: corriendo y de cara, la chuta; si no, solo la empuja. */
  private push(ball: Ball, mon: Roller, team: number, member: number, away: Point): void {
    const skill = this.stat(team, member, 4);
    const facing = mon.way.x * away.x + mon.way.y * away.y >= Math.cos((this.row(team, member, 0, 4) * Math.PI) / 180);
    // Parada contra alguien quieto, la pelota rebota sin más.
    if (mon.dashing && facing) {
      Object.assign(ball, { kicked: true, speeds: KICKED[skill] ?? [], strength: this.row(team, member, 5, 0), hard: HARD[this.stat(team, member, 0)] ?? 7 });
      Object.assign(mon, { recoil: { x: -away.x, y: -away.y }, kick: RECOIL.kick, dashing: false });
      this.count(team, member, 'tackles');
      this.sound('kick', team);
    } else if (length(mon.way) > 0) Object.assign(ball, { kicked: false, strength: 0, hard: 0, speeds: ROLLED[skill < 3 ? 0 : 1] ?? [] });
    else if (ball.speeds.length === 0) return;
    ball.way = away;
    ball.last = { team, member };
  }

  /** La pelota ha pasado la raya de una esquina: gol del último que la tocó, y uno menos para el de la portería. */
  private goal(ball: Ball): void {
    const at = GOALS.findIndex((goal) => beyond(goal, ball.position) > 0);
    if (at < 0) return;
    ball.gone = GONE;
    if (!ball.last) return;
    const { team, member } = ball.last;
    this.points[at] = Math.max(0, (this.points[at] ?? 0) - 1);
    if (team === at) {
      this.count(team, member, 'selfHits');
      this.count(team, member, 'failures');
    } else {
      this.points[team] = Math.min(MOST, (this.points[team] ?? 0) + (ball.big ? 2 : 1));
      this.count(team, member, 'points');
    }
    this.sound(team === 0 && at !== 0 ? 'goal' : at === 0 ? 'conceded' : 'other', 0);
  }

  /** Las dos pelotas, si se tocan, salen cada una para su lado. */
  private clash(): void {
    const [a, b] = this.balls;
    if (!a || !b || a.gone > 0 || b.gone > 0 || distance(a.position, b.position) > (a.big ? BALL.big : BALL.small) + BALL.small) return;
    const apart = { x: a.position.x - b.position.x, y: a.position.y - b.position.y };
    const way = length(apart) > 0 ? withLength(apart, 1) : { x: 1, y: 0 };
    // La más lenta se lleva la carrera de la otra.
    const [fast, slow] = (a.speeds[0] ?? 0) >= (b.speeds[0] ?? 0) ? [a, b] : [b, a];
    slow.speeds = (fast.speeds[0] ?? 0) > 3 ? fast.speeds : [3, 3, 3, 2, 2, 1];
    fast.speeds = [3, 3, 3, 2, 2, 1];
    a.way = way;
    b.way = { x: -way.x, y: -way.y };
    [a.last, b.last] = [b.last ?? a.last, a.last ?? b.last];
    a.kicked = b.kicked = false;
  }

  /** Cada tres fotogramas actúa uno de cada rival, por turno: el portero, el delantero y el comodín. */
  private rivals(): void {
    if (this.frame % THINK !== 0) return;
    const role = Math.floor(this.frame / THINK) % ATHLETIC_MEMBERS;
    for (let t = 1; t < this.teams.length; t++) {
      const member = this.roles[t]?.[role] ?? role;
      const mon = this.teams[t]?.[member];
      if (!mon) continue;
      if (mon.think > 0) mon.think--;
      else if (mon.stun === 0 && mon.kick === 0 && !mon.dashing && mon.power >= TIRED.power) mon.think = role === 0 ? this.guard(mon, t, member) : this.chase(mon, t, member, role === 1);
    }
  }

  /** La pelota en juego más cercana. */
  private nearest(mon: Roller): Ball | undefined {
    return this.balls.filter(({ gone, kicked }) => gone === 0 && !kicked).sort((a, b) => distance(a.position, mon.position) - distance(b.position, mon.position))[0];
  }

  /** El portero sale a por la pelota que entra en su cuarto, si no la echaría hacia dentro; si no, vuelve a su sitio. */
  private guard(mon: Roller, team: number, member: number): number {
    const ball = this.nearest(mon);
    const own = GUARD[team] ?? [];
    // Desde detrás de la pelota, el chut va hacia fuera.
    const behind = ball && distance(mon.position, own[0] ?? mon.position) < distance(ball.position, own[0] ?? mon.position) + 16;
    if (ball && quarter(ball.position) === team && behind) {
      if (this.roll(100) < 80) this.dash(mon, team, member, ball.position);
      else mon.target = ball.position;
      return 10;
    }
    if (own.some((spot) => Math.abs(spot.x - mon.position.x) <= 8 && Math.abs(spot.y - mon.position.y) <= 8)) return 0;
    const spot = this.pick(own) ?? mon.position;
    mon.target = { x: spot.x + 8 - this.roll(17), y: spot.y + 8 - this.roll(17) };
    return 6;
  }

  /** El que ataca: si la pelota queda entre él y otra portería, corre a chutar; si no, se acerca. El comodín se reparte por el campo. */
  private chase(mon: Roller, team: number, member: number, striker: boolean): number {
    const ball = this.nearest(mon);
    if (!ball) return 0;
    const here = quarter(ball.position);
    const goal = GOALS[here];
    const middle = goal ? { x: (goal[0].x + goal[1].x) / 2, y: (goal[0].y + goal[1].y) / 2 } : { x: 128, y: 96 };
    // En su propio cuarto se despeja hacia fuera; en el de otro, hacia su portería.
    const shot = team === here ? { x: ball.position.x * 2 - middle.x, y: ball.position.y * 2 - middle.y } : middle;
    const [to, from] = [withLength({ x: shot.x - ball.position.x, y: shot.y - ball.position.y }, 1), withLength({ x: ball.position.x - mon.position.x, y: ball.position.y - mon.position.y }, 1)];
    if (quarter(mon.position) === here && to.x * from.x + to.y * from.y > 0.7) {
      this.dash(mon, team, member, ball.position);
      return 0;
    }
    if (!striker) {
      mon.target = { x: FIELD.middleX + 64 - this.roll(128), y: FIELD.middleY + 32 - this.roll(64) };
      return 10;
    }
    const luck = this.roll(100);
    if (quarter(mon.position) !== here && luck < 60) return 0;
    // Se pone detrás de la pelota mirando a la portería.
    mon.target = { x: ball.position.x - to.x * 24, y: ball.position.y - to.y * 24 };
    if (luck >= 90) this.dash(mon, team, member, ball.position);
    return 3;
  }

  /** Lo que se ve ahora: el campo, los Pokémon, lo que hay suelto y las barras. */
  view(): AthleticView {
    const actors = this.teams.flatMap((team, t) => team.map((mon, member): AthleticActor => {
      const mark = mon.stun > 0 ? 'stunned' : mon.dashing ? 'boost' : mon.power < TIRED.power ? 'tired' : undefined;
      return { team: t, member, ...mon.position, lift: 0, facing: mon.facing, ...(mark ? { mark } : {}), ...(t === 0 && member === this.chosen ? { chosen: true } : {}) };
    }));
    const things = this.balls.flatMap((ball): AthleticThing[] => (ball.gone > 0 ? [] : [{ kind: ball.big ? 'bigBall' : 'ball', ...ball.position, frame: ball.big ? ball.speeds.length % 4 : 0 }]));
    const gauges = (this.teams[0] ?? []).map(({ power }, member) => ({ kind: 'stamina' as const, member, value: power / Math.max(1, this.row(0, member, 2, 3)) }));
    return { camera: { x: 0, y: 0 }, actors, things, gauges };
  }
}

/** Lo que ha pasado un punto de la raya de una portería hacia dentro; negativo, lo que le falta. */
const beyond = ([a, b]: readonly [Point, Point], { x, y }: Point): number => ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
/** En qué cuarto del campo está un punto: 0, arriba a la izquierda; 3, abajo a la derecha. */
const quarter = ({ x, y }: Point): number => (y < FIELD.middleY ? 0 : 2) + (x < FIELD.middleX ? 0 : 1);
