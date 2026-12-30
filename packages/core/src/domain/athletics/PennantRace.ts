import { AthleticEvent, bounceOffBox, distance, facingOf, limited, pad, plus, slowed, type AthleticActor, type AthleticFacing, type AthleticInput, type AthleticSetup, type AthleticThing, type AthleticView, between, length, type Point } from './AthleticEvent';

/** Lo que dura, en fotogramas. */
const DURATION = 1800;
/** El campo, y la portería de abajo, que es más estrecha. */
const FIELD = { left: 144, right: 368, top: 104, bottom: 392, goalLeft: 208, goalRight: 304, goalBottom: 416 } as const;
/** Desde qué altura se dejan los banderines. */
const HOME_Y = 408;
/** Cuántos hay a la vez en el campo, y cuántos lleva encima un Pokémon. */
const ON_FIELD = 5;
const CARRIED = 9;
/** Lo que mide un banderín y lo que frena el suelo. */
const PENNANT_RADIUS = 8;
const DRAG = 0.6;
/** Lo que rebota en un arbusto, y su medio lado. */
const BUSH = { half: 16, bounce: 0.3 } as const;
/** Lo que puede correr alguien empujado. */
const PUSHED = 11;
/** Lo que se paran tras chocar: los dos, y el que ha derribado al otro. */
const PAUSE = { crash: 6, winner: 18 } as const;
/** Lo que se tarda en apuntar cada punto y en cambiar de Pokémon al dejar los banderines. */
const DEPOSIT = { steps: 10, every: 5, change: 64 } as const;
/** El tirón de cada pulsación de la cruceta, el de dejarla pulsada y cada cuánto se repite. */
const FLICK = { press: 48, hold: 24, every: 9 } as const;
/** Cada cuánto piensa cada rival, y lo lejos que mira: seis casillas de ancho por ocho de alto. */
const THINK = 12;
const LOOK = { columns: 6, rows: 8, cell: 32 } as const;

/** Un equipo: solo corre uno de sus Pokémon a la vez. */
interface Runner {
  member: number;
  position: Point;
  velocity: Point;
  facing: AthleticFacing;
  carried: number;
  score: number;
  /** Fotogramas parado tras un choque, y derribado. */
  pause: number;
  down: number;
  /** Lo que le queda de dejar los banderines y cambiarse por el siguiente. */
  deposit: number;
  pending: number;
  readonly touching: Set<number>;
}

/** Caza de banderines: cada Pokémon recoge banderines y los lleva a casa; entonces sale el siguiente. A quien se le pilla por detrás se le quitan. */
export class PennantRace extends AthleticEvent {
  private readonly field: AthleticSetup['data']['fields'][number];
  private readonly runners: readonly Runner[];
  private readonly pennants: Point[] = [];
  private next = 0;

  constructor(setup: AthleticSetup) {
    super(setup, 1, DURATION);
    this.field = this.pick(setup.data.fields) ?? { items: [], blocks: [], spots: [] };
    this.runners = setup.teams.map((_, i) => ({ member: 0, position: { x: FIELD.goalLeft + i * 32, y: FIELD.goalBottom }, velocity: { x: 0, y: 0 }, facing: 'up', carried: 0, score: 0, pause: 0, down: 0, deposit: 0, pending: 0, touching: new Set() }));
    this.refill();
  }

  /** Los puntos: los apuntados más los banderines que se llevan encima. */
  scores(): number[] {
    return this.runners.map((runner) => runner.score + runner.pending + runner.carried);
  }

  /** Vuelve a haber cinco banderines: salen por turno en los sitios del campo. */
  private refill(): void {
    while (this.pennants.length < ON_FIELD && this.field.spots.length > 0) this.pennants.push(this.field.spots[this.next++ % this.field.spots.length] as Point);
  }

  /** Un fotograma: corren los cuatro, chocan y cogen banderines. */
  protected play(input: AthleticInput): void {
    this.runners.forEach((runner, t) => {
      if (runner.deposit > 0 || runner.pause > 0 || runner.down > 0) return;
      // Primero, el tirón de cada uno: el jugador con la cruceta y los rivales pensando.
      if (t === 0) {
        const [now, kept] = [pad(input.pressed), pad(input.held)];
        if (length(now) > 0) this.flick(runner, t, { x: now.x * FLICK.press, y: now.y * FLICK.press });
        else if (length(kept) > 0 && this.frame % FLICK.every === 0) this.flick(runner, t, { x: kept.x * FLICK.hold, y: kept.y * FLICK.hold });
      } else if ((this.frame + t * 4) % THINK === 0) this.think(runner, t);
    });
    // Después se mueven, chocan y recogen.
    this.runners.forEach((runner, t) => this.move(runner, t));
    this.crash();
    this.refill();
  }

  /** Un tirón: cuanto más hábil y más rápido, más corre, hasta su tope. */
  private flick(runner: Runner, team: number, pull: Point): void {
    const force = ((this.value(team, runner.member, 1, 'skill') / 10) * (this.value(team, runner.member, 2, 'speed') / 10)) / 8;
    runner.velocity = limited(plus(runner.velocity, { x: pull.x * force, y: pull.y * force }), this.value(team, runner.member, 4, 'speed'));
    runner.facing = facingOf(runner.velocity, runner.facing);
  }

  /** Un fotograma de alguien: deja lo que lleva, o avanza y recoge. */
  private move(runner: Runner, team: number): void {
    if (runner.deposit > 0) return this.unload(runner, team);
    if (runner.pause > 0) {
      runner.pause--;
      return;
    }
    if (runner.down > 0) runner.down--;
    // En casa y con banderines, los deja.
    if (runner.carried > 0 && runner.down === 0 && runner.position.y > HOME_Y) {
      this.count(team, runner.member, 'points', runner.carried);
      runner.pending = runner.carried;
      runner.carried = 0;
      runner.velocity = { x: 0, y: 0 };
      runner.facing = 'down';
      runner.deposit = DEPOSIT.steps * DEPOSIT.every + DEPOSIT.change;
      return;
    }
    // La portería es más estrecha que el campo: se entra por ella o se queda en la raya.
    let { x, y } = plus(runner.position, runner.velocity);
    const inGoal = x >= FIELD.goalLeft && x <= FIELD.goalRight;
    y = between(y, FIELD.top, inGoal ? FIELD.goalBottom : FIELD.bottom);
    x = y > FIELD.bottom ? between(x, FIELD.goalLeft, FIELD.goalRight) : between(x, FIELD.left, FIELD.right);
    runner.position = { x, y };
    for (const block of this.field.blocks) {
      const hit = bounceOffBox(runner.position, runner.velocity, this.radius(team, runner.member), { ...block, half: BUSH.half }, BUSH.bounce);
      if (hit) Object.assign(runner, hit);
    }
    runner.velocity = slowed(runner.velocity, DRAG);
    this.collect(runner, team);
  }

  /** Recoge el banderín que toca, si le cabe. */
  private collect(runner: Runner, team: number): void {
    const at = this.pennants.findIndex((spot) => distance(spot, runner.position) < this.radius(team, runner.member) + PENNANT_RADIUS);
    if (at < 0) return;
    if (runner.carried >= CARRIED) {
      if (this.frame % 30 === 0) this.sound('full', team);
      return;
    }
    this.pennants.splice(at, 1);
    runner.carried++;
    this.sound('pick', team);
  }

  /** Los puntos suben de uno en uno; luego sale el siguiente Pokémon. */
  private unload(runner: Runner, team: number): void {
    runner.deposit--;
    if (runner.pending > 0 && runner.deposit % DEPOSIT.every === 0) {
      runner.pending--;
      runner.score++;
      this.sound('point', team);
    }
    if (runner.deposit === DEPOSIT.change) this.count(team, runner.member, 'switches');
    // A mitad del cambio ya es el otro.
    if (runner.deposit === DEPOSIT.change / 2) runner.member = (runner.member + 1) % 3;
    if (runner.deposit === 0) runner.facing = 'up';
  }

  /** Los que se tocan chocan una vez por contacto. */
  private crash(): void {
    this.runners.forEach((a, i) => this.runners.forEach((b, j) => {
      if (j <= i || a.deposit > 0 || b.deposit > 0) return;
      if (distance(a.position, b.position) >= this.radius(i, a.member) + this.radius(j, b.member)) {
        a.touching.delete(j);
        return;
      }
      if (a.touching.has(j)) return;
      a.touching.add(j);
      this.count(i, a.member, 'tackles');
      this.count(j, b.member, 'tackles');
      const faster = length(a.velocity) > length(b.velocity);
      if (!(faster ? this.knock(a, i, b, j) : this.knock(b, j, a, i))) a.pause = b.pause = PAUSE.crash;
      a.velocity = limited(a.velocity, PUSHED);
      b.velocity = limited(b.velocity, PUSHED);
    }));
  }

  /** El más rápido derriba al que iba delante mirando para el mismo lado, y le quita dos banderines. */
  private knock(fast: Runner, team: number, slow: Runner, other: number): boolean {
    if (fast.facing !== slow.facing || fast.down > 0 || length(fast.velocity) === length(slow.velocity)) return false;
    const taken = Math.min(2, slow.carried);
    slow.carried -= taken;
    fast.carried = Math.min(CARRIED, fast.carried + taken);
    slow.down = this.value(other, slow.member, 3, 'stamina') + Math.floor(length(fast.velocity));
    this.count(other, slow.member, 'failures');
    // El empujón sale del que pega, según su fuerza, y él se queda parado.
    const force = this.value(team, fast.member, 0, 'power') / 10;
    slow.velocity = { x: fast.velocity.x * force, y: fast.velocity.y * force };
    fast.velocity = { x: 0, y: 0 };
    fast.pause = PAUSE.winner;
    slow.pause = PAUSE.crash;
    this.sound('hit', team === 0 || other === 0 ? 0 : team);
    return true;
  }

  /** Un rival puntúa las casillas de alrededor y tira hacia una de las mejores: banderines, sí; gente y arbustos, no; y con carga, a casa. */
  private think(runner: Runner, team: number): void {
    const { x: ownX, y: ownY } = runner.position;
    const cells = Array.from({ length: LOOK.columns * LOOK.rows }, (_, i) => {
      const [column, row] = [i % LOOK.columns, Math.floor(i / LOOK.columns)];
      const target = { x: ownX - 96 + column * LOOK.cell + this.roll(LOOK.cell), y: ownY - 128 + row * LOOK.cell + this.roll(LOOK.cell) };
      /** Si algo cae en esa casilla. */
      const near = (spot: Point): boolean => Math.abs(spot.x - target.x) < LOOK.cell / 2 && Math.abs(spot.y - target.y) < LOOK.cell / 2;
      let score = i >= 19 && i <= 22 ? 4 : 0;
      score += 7 * this.pennants.filter(near).length + 2 * this.field.items.filter(near).length - 2 * this.field.blocks.filter(near).length;
      score -= 3 * this.runners.filter((other, t) => t !== team && near(other.position)).length;
      if (target.x < FIELD.left || target.x > FIELD.right || target.y < FIELD.top || target.y > FIELD.goalBottom) score -= 100;
      // Hacia el centro del campo, y hacia la portería con lo que lleva.
      if (row === (ownY > 256 ? 5 : 0)) score += 3;
      if (row === 5) score += runner.carried + (runner.carried > 0 && column < 3 === ownX > 256 ? 2 : 0);
      return { target, score };
    });
    const best = Math.max(...cells.map(({ score }) => score));
    const cell = this.pick(cells.filter(({ score }) => score === best));
    if (cell) this.flick(runner, team, { x: cell.target.x - ownX, y: cell.target.y - ownY });
  }

  /** Lo que se ve ahora: el campo, los Pokémon, lo que hay suelto y las barras. */
  view(): AthleticView {
    const own = this.runners[0]?.position ?? { x: 256, y: 256 };
    const actors = this.runners.map((runner, team): AthleticActor => ({
      team,
      member: runner.member,
      ...runner.position,
      // Al cambiarse sale volando hacia abajo y vuelve el otro.
      lift: runner.deposit > 0 && runner.deposit < DEPOSIT.change ? (DEPOSIT.change / 2 - Math.abs(runner.deposit - DEPOSIT.change / 2)) * -8 : 0,
      facing: runner.facing,
      ...(runner.down > 0 ? { mark: 'stunned' as const } : {}),
      ...(team === 0 ? { chosen: true } : {}),
    }));
    const things: AthleticThing[] = [
      ...this.field.blocks.map((spot) => ({ kind: 'block', ...spot })),
      ...this.field.items.map((spot) => ({ kind: 'item', ...spot })),
      ...this.pennants.map((spot) => ({ kind: 'pennant', ...spot })),
      ...this.runners.filter(({ carried }) => carried > 0).map(({ position, carried }) => ({ kind: 'carried', ...position, frame: carried })),
    ];
    return { camera: { x: own.x - 128, y: own.y - 96 }, actors, things, gauges: [] };
  }
}
