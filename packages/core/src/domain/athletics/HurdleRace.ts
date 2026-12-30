import { AthleticEvent, type AthleticActor, type AthleticButton, type AthleticInput, type AthleticSetup, type AthleticThing, type AthleticView, ATHLETIC_FPS } from './AthleticEvent';

/** La distancia de la meta. */
export const HURDLE_FINISH = 0x1000;
/** Lo que sube quien salta en cada fotograma, por su nivel de salto: hacia arriba y hacia abajo. El que no salta se encoge. */
const RISE = [[0, 0, 0, 0], [-2, -3, 6, 12, 16, 17, 18, 18, 18], [-2, -3, 6, 11, 15, 17, 18, 19, 20], [-2, -3, 6, 11, 15, 17, 18, 19, 20], [-2, -3, 6, 10, 14, 17, 18, 19, 20]] as const;
const FALL = [[0, 0, 0, 0], [18, 18, 17, 16, 13, 10, 6, 0, 0], [20, 20, 19, 18, 17, 15, 11, 6, 0], [20, 20, 19, 18, 17, 15, 11, 6, 0], [20, 20, 19, 18, 17, 15, 11, 6, 0]] as const;
/** Los niveles de impulso, que se ganan saltando a tiempo sin tropezar, y lo que corre de más quien lo lleva. */
const BOOST_LEVELS = 4;
const BOOST_SPEED = 1;
/** Un tropiezo: lo que dura y a cuánto se queda. */
const TRIP = { frames: 30, speed: 0.5 } as const;
/** A cuántos puntos de la valla cuenta un salto como a tiempo, y el grueso de la valla. */
const TIMED = 24;
const THICK = 16;
/** Lo bien que salta cada rival, a suertes: hasta cuánto acierta de lleno y hasta cuánto tropieza, de cien. */
const RIVAL_SKILL = [[10, 50], [20, 50], [30, 60], [20, 70], [30, 70], [40, 80]] as const;
/** El botón de cada calle, en la cruceta y en los botones sueltos. */
const LANE_KEYS: readonly (readonly AthleticButton[])[] = [['left', 'l'], ['up', 'down', 'b'], ['right', 'r', 'a']];
/** Dónde está cada calle, y a qué altura de la pantalla corren los Pokémon. */
const LANE_X = [48, 128, 208] as const;
const RUNNER_Y = 136;

/** Un Pokémon en su calle. */
interface Runner {
  distance: number;
  speed: number;
  boost: number;
  /** El fotograma del salto en el que va; -1, corriendo. */
  jump: number;
  /** Lo que le queda de tropiezo. */
  trip: number;
  /** En qué fotograma llegó; 0, si aún corre. */
  time: number;
  /** Las vallas ya pasadas o tiradas. */
  next: number;
  readonly fallen: Set<number>;
  readonly skill: readonly [number, number];
}

/** Carrera de vallas: los tres Pokémon corren a la vez, cada uno por su calle, y cada uno salta con su botón. Cuenta la suma de los tres tiempos. */
export class HurdleRace extends AthleticEvent {
  /** Las vallas de cada calle, las mismas para todos los equipos. */
  private readonly hurdles: readonly (readonly number[])[];
  private readonly runners: readonly (readonly Runner[])[];

  constructor(setup: AthleticSetup) {
    super(setup, 0, Number.POSITIVE_INFINITY);
    this.hurdles = this.pick(setup.data.hurdles) ?? [[], [], []];
    this.runners = setup.teams.map((team) => team.map(() => ({ distance: 0, speed: 1, boost: 0, jump: -1, trip: 0, time: 0, next: 0, fallen: new Set(), skill: this.pick(RIVAL_SKILL) ?? RIVAL_SKILL[0] })));
  }

  /** El reloj de una carrera cuenta hacia delante. */
  override get clock(): number {
    return this.frame;
  }

  /** Acaba en cuanto llegan los tres del jugador: a los demás se les echa la cuenta. */
  override get over(): boolean {
    return (this.runners[0] ?? []).every((runner) => runner.time > 0);
  }

  /** La suma de los tres tiempos, redondeada a décimas de segundo. */
  scores(): number[] {
    return this.runners.map((team, t) => {
      const frames = team.reduce((sum, runner, m) => sum + (runner.time || this.frame + Math.ceil((HURDLE_FINISH - runner.distance) / Math.max(1, this.topSpeed(t, m)))), 0);
      return Math.floor(frames / ATHLETIC_FPS) * ATHLETIC_FPS + Math.floor((10 * (frames % ATHLETIC_FPS)) / ATHLETIC_FPS) * 3;
    });
  }

  /** Lo más que corre sin impulso. */
  private topSpeed(team: number, member: number): number {
    return this.value(team, member, 3, 'speed') / 10;
  }

  /** Un fotograma: corren todos, y saltan o tropiezan con las vallas. */
  protected play(input: AthleticInput): void {
    this.runners.forEach((team, t) => team.forEach((runner, m) => {
      if (runner.time > 0) return;
      // Coge velocidad poco a poco, salvo que tropiece o vaya con impulso.
      if (runner.trip === 0 && runner.boost === 0) runner.speed = Math.min(this.topSpeed(t, m), runner.speed + this.value(t, m, 2, 'skill') / 100);
      if (t === 0) this.steer(runner, m, LANE_KEYS[m]?.some((key) => input.pressed.has(key)) ?? false);
      else this.rival(runner, t, m);
      runner.distance += runner.speed;
      if (runner.trip > 0) runner.trip--;
      // Al cruzar la meta se apunta el tiempo.
      if (runner.distance >= HURDLE_FINISH) {
        runner.time = this.frame;
        this.sound('goal', t);
      }
    }));
  }

  /** Lo que dura cada parte del salto: subir, quedarse arriba y bajar. */
  private jumpFrames(member: number): readonly [number, number] {
    return [this.value(0, member, 0, 'jump'), this.value(0, member, 1, 'jump')];
  }

  /** Un Pokémon del jugador: salta si se pulsa, y tropieza con la valla si no está en el aire. */
  private steer(runner: Runner, member: number, pressed: boolean): void {
    const [rise, hang] = this.jumpFrames(member);
    if (runner.jump >= 0 && ++runner.jump >= rise * 2 + hang) runner.jump = -1;
    const lane = this.hurdles[member] ?? [];
    const ahead = lane.findIndex((at, i) => i >= runner.next && at + THICK > runner.distance);
    const gap = ahead < 0 ? Number.POSITIVE_INFINITY : (lane[ahead] ?? 0) - runner.distance;
    // Un salto justo antes de la valla da impulso; quien no sabe saltar solo se encoge.
    if (pressed && runner.jump < 0 && runner.trip === 0) {
      runner.jump = 0;
      if (this.athlete(0, member).stats[2] === 0) this.sound('dig');
      else {
        this.count(0, member, 'jumps');
        this.sound('jump');
        if (gap >= 0 && gap < TIMED) this.boost(runner, 0, member);
      }
    }
    // La valla que toca a quien va por el suelo cae, y él con ella.
    if (runner.jump < 0 && runner.trip === 0 && gap <= this.radius(0, member) && gap > -THICK) {
      runner.fallen.add(ahead);
      runner.next = ahead + 1;
      this.trip(runner, 0, member);
      this.sound('trip');
    }
  }

  /** Un Pokémon de un rival: en cada valla acierta de lleno, tropieza o la pasa sin más. */
  private rival(runner: Runner, team: number, member: number): void {
    const at = this.hurdles[member]?.[runner.next];
    if (runner.trip > 0 || at === undefined || runner.distance < at) return;
    runner.next++;
    const luck = this.roll(100);
    if (luck < runner.skill[0]) this.boost(runner, team, member);
    if (luck < runner.skill[0] || luck >= runner.skill[1]) this.count(team, member, 'jumps');
    else this.trip(runner, team, member);
  }

  /** Un nivel más de impulso. */
  private boost(runner: Runner, team: number, member: number): void {
    if (runner.boost < BOOST_LEVELS) runner.boost++;
    runner.speed = this.topSpeed(team, member) + BOOST_SPEED;
    this.count(team, member, 'dashes');
    this.sound(runner.boost === BOOST_LEVELS ? 'top' : 'boost', team);
  }

  /** Un tropiezo: se queda sin impulso. */
  private trip(runner: Runner, team: number, member: number): void {
    runner.trip = TRIP.frames;
    runner.speed = TRIP.speed;
    runner.boost = 0;
    this.count(team, member, 'failures');
  }

  /** Lo que está levantado un Pokémon del jugador. */
  private lift(runner: Runner, member: number): number {
    if (runner.jump < 0) return 0;
    const [rise, hang] = this.jumpFrames(member);
    const level = this.athlete(0, member).stats[2] ?? 0;
    const [up, down] = [RISE[level] ?? RISE[0], FALL[level] ?? FALL[0]];
    if (runner.jump < rise) return up[runner.jump] ?? 0;
    return runner.jump < rise + hang ? (up[rise - 1] ?? 0) : (down[runner.jump - rise - hang] ?? 0);
  }

  /** Lo que se ve ahora: el campo, los Pokémon, lo que hay suelto y las barras. */
  view(): AthleticView {
    const mine = this.runners[0] ?? [];
    const turn = ['down', 'left', 'up', 'right'] as const;
    // El que tropieza da vueltas sobre sí mismo.
    const actors = mine.map((runner, member): AthleticActor => {
      const mark = runner.boost === BOOST_LEVELS ? 'top' : runner.boost > 0 ? 'boost' : undefined;
      return { team: 0, member, x: LANE_X[member] ?? 0, y: RUNNER_Y, lift: this.lift(runner, member), facing: runner.trip > 0 ? (turn[Math.floor(runner.trip / 4) % 4] ?? 'up') : 'up', ...(mark ? { mark } : {}) };
    });
    // Las vallas que caben en pantalla, y la meta.
    const things = mine.flatMap((runner, member): AthleticThing[] => {
      const x = LANE_X[member] ?? 0;
      /** A qué altura se ve algo que está a esa distancia. */
      const place = (at: number): number => RUNNER_Y - (at - runner.distance);
      const seen = (this.hurdles[member] ?? []).map((at, i) => ({ kind: 'hurdle', x, y: place(at), frame: runner.fallen.has(i) ? 1 : 0 }));
      return [...seen, { kind: 'finish', x, y: place(HURDLE_FINISH) }].filter(({ y }) => y > -16 && y < 208);
    });
    return { camera: { x: 0, y: 0 }, lanes: mine.map((runner) => runner.distance), actors, things, gauges: [] };
  }
}
