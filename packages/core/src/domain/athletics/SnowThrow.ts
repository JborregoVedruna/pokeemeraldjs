import { AthleticEvent, ATHLETIC_MEMBERS, between, distance, length, pad, plus, withLength, type AthleticActor, type AthleticInput, type AthleticSetup, type AthleticThing, type AthleticView, type Point } from './AthleticEvent';

/** Lo que dura, en fotogramas, y el tope de puntos. */
const DURATION = 1800;
const MOST = 999;
/** El campo mide 64 por 64; cada equipo está en un lado, con el del jugador abajo. */
const FIELD = 64;
const PLACES: readonly (readonly Point[])[] = [
  [{ x: 25, y: 61 }, { x: 33, y: 61 }, { x: 41, y: 61 }],
  [{ x: 61, y: 41 }, { x: 61, y: 33 }, { x: 61, y: 25 }],
  [{ x: 41, y: 5 }, { x: 33, y: 5 }, { x: 25, y: 5 }],
  [{ x: 5, y: 25 }, { x: 5, y: 33 }, { x: 5, y: 41 }],
];
const FACING = ['up', 'left', 'down', 'right'] as const;
/** Lo que se agranda el campo para verlo: cuatro puntos de ancho y dos y medio de alto. */
const SCALE = { x: 4, y: 2.5, top: 24 } as const;
/** La energía de un Pokémon, con cuánta va cansado y lo que quita cualquier bola. */
const ENERGY = 120;
const TIRED = 100;
const HURT = 30;
/** Lo que pega de más cada tamaño de bola, y las pulsaciones que hacen falta para el mayor. */
const SIZES = [1, 20, 50, 100] as const;
const TAPS = 4;
/** A cuánto acierta una bola y a cuánto chocan dos en el aire. */
const HIT = 3;
const CLASH = 4;
/** Cuánta energía hay que haber perdido para quedarse aturdido. */
const STUNS = 40;
/** Lo que se tira según la energía que queda. */
const STRENGTH = [[60, 0.5], [70, 0.6], [80, 0.7], [90, 0.8], [ENERGY, 1]] as const;
/** Lo que se ve deshacerse una bola, cada cuánto actúa un rival y lo que se desvía de más. */
const SPLASH = 8;
const RIVAL = { every: 40, spread: 3 } as const;
/** Lo que se puede girar el tiro a cada lado, y lo que gira la cruceta por fotograma, en grados. */
const AIM = { most: 80, turns: 4 } as const;

/** Un Pokémon y su bola. */
interface Thrower {
  energy: number;
  stun: number;
  hits: number;
  ball: 'none' | 'held' | 'flying' | 'splash';
  taps: number;
  size: number;
  at: Point;
  velocity: Point;
  splash: number;
  /** Fotogramas desde que le han dado. */
  hurt: number;
}

/** Guerra de bolas de nieve: se amasan bolas y se tiran a los de los otros equipos; cada acierto es un punto. */
export class SnowThrow extends AthleticEvent {
  private readonly teams: readonly (readonly Thrower[])[];
  private chosen = 1;
  /** Hacia dónde apunta el jugador, en grados desde el frente. */
  private aim = 0;

  constructor(setup: AthleticSetup) {
    super(setup, 8, DURATION);
    this.teams = setup.teams.map((team, t) => team.map((_, m) => ({ energy: ENERGY, stun: 0, hits: 0, ball: 'none', taps: 0, size: 0, at: this.place(t, m), velocity: { x: 0, y: 0 }, splash: 0, hurt: 99 })));
  }

  /** Las bolas con las que ha acertado cada equipo. */
  scores(): number[] {
    return this.teams.map((team) => Math.min(MOST, team.reduce((sum, { hits }) => sum + hits, 0)));
  }

  /** Dónde está un Pokémon. */
  private place(team: number, member: number): Point {
    return PLACES[team]?.[member] ?? { x: 33, y: 33 };
  }

  /** Lo que vale una fila de su tabla. */
  private row(team: number, member: number, row: number, stat: number): number {
    return this.setup.data.tables[this.index]?.[row]?.[this.athlete(team, member).stats[stat] ?? 0] ?? 0;
  }

  /** Un fotograma: se apunta, se tira y vuelan las bolas de nieve. */
  protected play(input: AthleticInput): void {
    this.steer(input);
    this.rivals();
    this.teams.forEach((team) => team.forEach((mon) => {
      // Se repone un poco en cada fotograma.
      if (mon.stun > 0) mon.stun--;
      mon.energy = Math.min(ENERGY, mon.energy + 1);
      mon.hurt++;
      this.fly(mon);
    }));
    this.clash();
    this.teams.forEach((team, t) => team.forEach((mon, m) => this.land(mon, t, m)));
  }

  /** El jugador: B, L y R eligen Pokémon, izquierda y derecha apuntan, abajo amasa y A (o arriba) tira. */
  private steer(input: AthleticInput): void {
    if (input.pressed.has('b') || input.pressed.has('r')) this.chosen = (this.chosen + 1) % ATHLETIC_MEMBERS;
    if (input.pressed.has('l')) this.chosen = (this.chosen + 2) % ATHLETIC_MEMBERS;
    this.aim = between(this.aim + pad(input.held).x * AIM.turns, -AIM.most, AIM.most);
    const mon = this.teams[0]?.[this.chosen];
    if (!mon || mon.stun > 0 || (mon.ball !== 'none' && mon.ball !== 'held')) return;
    if (input.pressed.has('down')) this.knead(mon, 0, this.chosen);
    else if (input.pressed.has('a') || input.pressed.has('up')) {
      const angle = (this.aim * Math.PI) / 180;
      const share = STRENGTH.find(([under]) => mon.energy <= under)?.[1] ?? 1;
      const speed = between(share * 2 * (2 - this.row(0, this.chosen, 0, 4) / 10), 1, 3);
      this.throwAt(mon, 0, this.chosen, { x: Math.sin(angle), y: -Math.cos(angle) }, speed);
      this.sound('throw');
    }
  }

  /** Coge nieve o hace la bola más grande. */
  private knead(mon: Thrower, team: number, member: number): void {
    if (mon.ball === 'none') Object.assign(mon, { ball: 'held', taps: 0, at: this.place(team, member) });
    mon.taps = Math.min(TAPS, mon.taps + 1);
    mon.size = mon.taps - 1;
    this.sound('knead', team);
  }

  /** Tira la bola, con algo de desvío según su habilidad. */
  private throwAt(mon: Thrower, team: number, member: number, way: Point, speed: number, extra = 0): void {
    const spread = this.row(team, member, 2, 4) + extra;
    const turn = spread > 0 ? ((spread - this.roll(spread * 2)) * Math.PI) / 180 : 0;
    const aimed = { x: way.x * Math.cos(turn) - way.y * Math.sin(turn), y: way.x * Math.sin(turn) + way.y * Math.cos(turn) };
    Object.assign(mon, { ball: 'flying', at: this.place(team, member), velocity: withLength(aimed, speed) });
  }

  /** Cada tanto actúa uno de cada rival: amasa si está entero, o tira al que mejor le venga. */
  private rivals(): void {
    if ((this.frame - 1) % RIVAL.every !== 0) return;
    const member = Math.floor(this.frame / RIVAL.every) % ATHLETIC_MEMBERS;
    this.teams.forEach((team, t) => {
      const mon = team[member];
      if (t === 0 || !mon || mon.stun > 0 || (mon.ball !== 'none' && mon.ball !== 'held')) return;
      if (mon.energy + this.roll(51) <= ENERGY && mon.taps < TAPS) return this.knead(mon, t, member);
      // Mejor contra quien va ganando, está aturdido o anda sin energía.
      const targets = this.teams.flatMap((others, o) => (o === t ? [] : others.map((other, m) => ({ at: this.place(o, m), score: Math.floor(other.hits / 20) + this.roll(21) + (other.stun > 0 ? 1 : 0) + Math.floor((ENERGY - other.energy) / 20) }))));
      const best = Math.max(...targets.map(({ score }) => score));
      const target = this.pick(targets.filter(({ score }) => score === best));
      const own = this.place(t, member);
      if (target) this.throwAt(mon, t, member, { x: target.at.x - own.x, y: target.at.y - own.y }, 2, RIVAL.spread);
    });
  }

  /** Un fotograma de una bola: vuela hasta salirse, y deshecha dura un momento. */
  private fly(mon: Thrower): void {
    if (mon.ball === 'splash' && ++mon.splash >= SPLASH) mon.ball = 'none';
    if (mon.ball !== 'flying') return;
    mon.at = plus(mon.at, mon.velocity);
    if (mon.at.x < 1 || mon.at.x > FIELD || mon.at.y < 1 || mon.at.y > FIELD) Object.assign(mon, { ball: 'none', taps: 0, size: 0 });
  }

  /** Deshace una bola. */
  private burst(mon: Thrower): void {
    Object.assign(mon, { ball: 'splash', splash: 0, taps: 0, size: 0 });
  }

  /** Dos bolas que se cruzan se deshacen las dos. */
  private clash(): void {
    const balls = this.teams.flat().filter(({ ball }) => ball === 'flying' || ball === 'held');
    const gone = balls.filter((ball) => balls.some((other) => other !== ball && distance(ball.at, other.at) < CLASH));
    for (const ball of gone) this.burst(ball);
  }

  /** Mira si una bola le da a alguien de otro equipo. */
  private land(mon: Thrower, team: number, member: number): void {
    if (mon.ball !== 'flying') return;
    for (const [t, others] of this.teams.entries()) for (const [m, other] of others.entries()) {
      if (t === team || mon.ball !== 'flying' || distance(this.place(t, m), mon.at) >= HIT) continue;
      mon.hits++;
      this.count(team, member, 'points');
      // Lo que quita: su velocidad, su tamaño, la fuerza del que tira y lo que aguanta el otro.
      const damage = length(mon.velocity) * (SIZES[mon.size] ?? 1) * (this.row(team, member, 1, 0) / 10) * this.row(t, m, 3, 3);
      other.energy = Math.max(0, other.energy - damage - HURT);
      other.hurt = 0;
      const lost = Math.floor(ENERGY - other.energy);
      if (other.stun > 0 || lost > STUNS) {
        other.stun += lost;
        this.count(t, m, 'failures');
      }
      this.burst(mon);
      this.sound(team === 0 ? 'hit' : 'hurt', team === 0 || t === 0 ? 0 : team);
    }
  }

  /** Lo que se ve ahora: el campo, los Pokémon, lo que hay suelto y las barras. */
  view(): AthleticView {
    /** Un punto del campo en la pantalla. */
    const show = ({ x, y }: Point): Point => ({ x: x * SCALE.x - 4, y: y * SCALE.y + SCALE.top });
    const actors = this.teams.flatMap((team, t) => team.map((mon, member): AthleticActor => {
      const mark = mon.stun > 0 ? 'stunned' : mon.energy <= TIRED ? 'tired' : undefined;
      return { team: t, member, ...show(this.place(t, member)), lift: 0, facing: FACING[t] ?? 'down', ...(mark ? { mark } : {}), ...(t === 0 && member === this.chosen ? { chosen: true } : {}) };
    }));
    const things: AthleticThing[] = this.teams.flatMap((team) => team.flatMap((mon) => (mon.ball === 'none' ? [] : [{ kind: mon.ball === 'splash' ? 'splash' : 'snowball', ...show(mon.at), lift: mon.ball === 'splash' ? 0 : 6, frame: mon.size }])));
    // La mira del jugador, una línea de puntos delante del elegido.
    const from = this.place(0, this.chosen);
    const angle = (this.aim * Math.PI) / 180;
    for (let step = 1; step <= 4; step++) things.push({ kind: 'aim', ...show({ x: from.x + Math.sin(angle) * step * 6, y: from.y - Math.cos(angle) * step * 6 }) });
    const gauges = (this.teams[0] ?? []).map(({ energy }, member) => ({ kind: 'stamina' as const, member, value: energy / ENERGY }));
    return { camera: { x: 0, y: 0 }, actors, things, gauges };
  }
}
