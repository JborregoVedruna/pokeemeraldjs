import { AthleticEvent, between, bounceOffBox, distance, length, limited, pad, slowed, type AthleticActor, type AthleticInput, type AthleticSetup, type AthleticView, type Point } from './AthleticEvent';

/** Lo que dura, en fotogramas; lo que mide una vuelta, y las que cuentan como mucho. */
const DURATION = 2700;
export const RELAY_LAP = 1024;
const MOST_LAPS = 60;
/** Lo ancho de la pista, y a cuánto se separan los equipos al salir. */
const TRACK = { top: 32, bottom: 168, first: 67, gap: 27 } as const;
/** Los obstáculos: medio lado de cada clase. La tercera solo frena. */
const HALF = [0, 24, 16, 32] as const;
const SLOW = 3;
/** Con cuánta energía va cansado un Pokémon, y lo que gana o pierde en un fotograma. */
const TIRED = 40;
const BREATH = 0.5;
/** Lo que frena el suelo, lo más que sale despedido alguien y lo que se paran los dos que chocan. */
const DRAG = 0.4;
const PUSHED = 11;
const PAUSE = { hit: 6, runner: 18 } as const;
/** Lo que se tarda en cambiar de Pokémon. */
const CHANGE = 40;
/** El tirón de cada pulsación, el de dejarla pulsada y cada cuánto se repite. */
const FLICK = { press: 56, hold: 24, every: 9 } as const;
/** Cada cuánto piensa cada rival, y lo que mira por delante: cuatro calles de cuatro casillas. */
const THINK = 15;
const LOOK = { lanes: 4, columns: 4, cell: 40, scores: [2, 4, 6, 6] } as const;

/** Un equipo en la pista. */
interface Relay {
  member: number;
  position: Point;
  velocity: Point;
  laps: number;
  readonly energy: number[];
  /** Lo que le queda agotado al que corre, y si aún no se ha repuesto del todo. */
  spent: number;
  weak: boolean;
  pause: number;
  change: number;
  readonly touching: Set<number>;
  /** Lo que ha corrido cada uno. */
  readonly run: number[];
}

/** Carrera de relevos: uno corre y dos descansan; el que se agota se para. Cuenta lo que se ha corrido. */
export class RelayRace extends AthleticEvent {
  private readonly track: AthleticSetup['data']['tracks'][number];
  private readonly teams: readonly Relay[];

  constructor(setup: AthleticSetup) {
    super(setup, 6, DURATION);
    this.track = this.pick(setup.data.tracks) ?? [];
    this.teams = setup.teams.map((team, t) => ({ member: 0, position: { x: 0, y: TRACK.first + t * TRACK.gap }, velocity: { x: 0, y: 0 }, laps: 0, energy: team.map((_, m) => this.value(t, m, 1, 'stamina')), spent: 0, weak: false, pause: 0, change: 0, touching: new Set(), run: team.map(() => 0) }));
  }

  /** La distancia, en puntos: las vueltas y lo que va de la última. */
  scores(): number[] {
    return this.teams.map(({ laps, position }) => Math.max(0, laps * RELAY_LAP + Math.floor(position.x)));
  }

  /** Un fotograma: corre el Pokémon de cada equipo, o le pasa el turno a otro. */
  protected play(input: AthleticInput): void {
    this.teams.forEach((team, t) => {
      if (team.change > 0 || team.pause > 0) return;
      if (t === 0) this.steer(team, input);
      else if ((this.frame + t * 5) % THINK === 0 && team.spent === 0) this.think(team, t);
    });
    this.teams.forEach((team, t) => this.move(team, t));
    this.crash();
  }

  /** El jugador: la cruceta corre, a golpes o dejándola pulsada, y A o B cambian de Pokémon. */
  private steer(team: Relay, input: AthleticInput): void {
    if (input.pressed.has('a') || input.pressed.has('b')) return this.swap(team, 0);
    if (team.spent > 0) return;
    const [now, kept] = [pad(input.pressed), pad(input.held)];
    if (length(now) > 0) this.flick(team, 0, { x: now.x * FLICK.press, y: now.y * FLICK.press });
    else if (length(kept) > 0 && this.frame % FLICK.every === 0) this.flick(team, 0, { x: kept.x * FLICK.hold, y: kept.y * FLICK.hold });
  }

  /** Entra el siguiente. */
  private swap(team: Relay, t: number): void {
    this.count(t, team.member, 'switches');
    team.change = CHANGE;
    this.sound('switch', t);
  }

  /** Lo más que corre ahora: en el barro o cansado, menos. */
  private topSpeed(team: Relay, t: number): number {
    const row = this.inMud(team) ? 7 : (team.energy[team.member] ?? 0) <= TIRED ? 6 : 5;
    return this.value(t, team.member, row, 'speed');
  }

  /** Si pisa un terreno de los que frenan. */
  private inMud({ position }: Relay): boolean {
    return this.track.some(({ kind, x, y }) => kind === SLOW && Math.abs(this.gap(position.x, x)) < HALF[SLOW] && Math.abs(position.y - y - TRACK.top) < HALF[SLOW]);
  }

  /** Lo que hay de un punto a otro de la vuelta, por el lado más corto. */
  private gap(from: number, to: number): number {
    const ahead = (((to - from) % RELAY_LAP) + RELAY_LAP) % RELAY_LAP;
    return ahead > RELAY_LAP / 2 ? ahead - RELAY_LAP : ahead;
  }

  /** Un tirón hacia delante o hacia un lado; hacia atrás no se corre. */
  private flick(team: Relay, t: number, pull: Point): void {
    const force = ((this.value(t, team.member, 2, 'skill') / 10) * (this.value(t, team.member, 3, 'speed') / 10)) / 8;
    const add = { x: Math.max(0, pull.x) * force, y: pull.y * force };
    // De lado, cambiar de sentido es inmediato.
    const y = team.velocity.y * add.y >= 0 ? team.velocity.y + add.y : add.y;
    team.velocity = limited({ x: team.velocity.x + add.x, y }, this.topSpeed(team, t));
    if (length(team.velocity) >= this.value(t, team.member, 5, 'speed') - 3) this.count(t, team.member, 'dashes');
  }

  /** Un fotograma de un equipo. */
  private move(team: Relay, t: number): void {
    // El que sale y el que entra: a mitad ya es el otro.
    if (team.change > 0) {
      team.change--;
      if (team.change === CHANGE / 2) Object.assign(team, { member: (team.member + 1) % 3, spent: 0, weak: false });
    }
    if (team.pause > 0) {
      team.pause--;
      return;
    }
    if (this.inMud(team)) team.velocity = limited(team.velocity, this.value(t, team.member, 7, 'speed'));
    team.run[team.member] = (team.run[team.member] ?? 0) + team.velocity.x;
    team.position = { x: team.position.x + team.velocity.x, y: between(team.position.y + team.velocity.y, TRACK.top, TRACK.bottom) };
    // Los muros lo hacen rebotar; se miran como si la vuelta fuera recta.
    for (const { kind, x, y } of this.track) {
      if (kind === SLOW) continue;
      const wall = { x: team.position.x + this.gap(team.position.x, x), y: y + TRACK.top, half: HALF[kind] ?? HALF[2] };
      const hit = bounceOffBox(team.position, team.velocity, this.radius(t, team.member), wall, 1);
      if (!hit) continue;
      Object.assign(team, hit);
      this.sound('bump', t);
    }
    // Las vueltas, también hacia atrás.
    if (team.position.x >= RELAY_LAP) {
      team.position = { ...team.position, x: team.position.x - RELAY_LAP };
      team.laps = Math.min(MOST_LAPS, team.laps + 1);
      if (team.laps > 0) this.count(t, team.member, 'points');
      this.sound('lap', t);
    } else if (team.position.x < 0) {
      team.position = { ...team.position, x: team.position.x + RELAY_LAP };
      team.laps--;
    }
    team.velocity = slowed(team.velocity, DRAG);
    if (team.change === 0) this.breathe(team, t);
  }

  /** La energía: corriendo baja, y parado o esperando sube. Al llegar a cero se agota un rato. */
  private breathe(team: Relay, t: number): void {
    team.energy.forEach((now, m) => {
      const most = this.value(t, m, 1, 'stamina');
      if (m !== team.member) {
        team.energy[m] = Math.min(most, now + BREATH);
        return;
      }
      if (team.spent > 0) {
        if (--team.spent === 0) team.energy[m] = TIRED;
        return;
      }
      const moving = length(team.velocity) > 0;
      // El que ya se agotó no pasa de cansado hasta que descanse fuera.
      team.energy[m] = Math.min(team.weak ? TIRED : most, now + (moving ? -BREATH : BREATH));
      if ((team.energy[m] ?? 0) <= 0) this.exhaust(team, t);
    });
  }

  /** El que corre se queda sin fuerzas. */
  private exhaust(team: Relay, t: number): void {
    team.energy[team.member] = 0;
    team.spent = this.value(t, team.member, 4, 'stamina');
    team.weak = true;
    this.count(t, team.member, 'failures');
    this.sound('spent', t);
  }

  /** El que alcanza a otro se para y le pasa su velocidad, según su fuerza; los cansados que chocan se agotan. */
  private crash(): void {
    this.teams.forEach((a, i) => this.teams.forEach((b, j) => {
      if (i === j || a.change > 0 || b.change > 0 || a.pause > 0) return;
      const [from, to] = [a.position, { x: a.position.x + this.gap(a.position.x, b.position.x), y: b.position.y }];
      if (distance(from, to) >= this.radius(i, a.member) + this.radius(j, b.member)) {
        a.touching.delete(j);
        return;
      }
      // Solo choca el que va hacia el otro.
      const toward = (to.x - from.x) * a.velocity.x + (to.y - from.y) * a.velocity.y;
      if (a.touching.has(j) || toward <= 0) return;
      a.touching.add(j);
      const force = this.value(i, a.member, 0, 'power') / 10;
      b.velocity = limited({ x: a.velocity.x * force, y: a.velocity.y * force }, PUSHED);
      a.velocity = { x: 0, y: 0 };
      for (const [team, t] of [[a, i], [b, j]] as const) {
        this.count(t, team.member, 'tackles');
        if (team.spent === 0 && (team.energy[team.member] ?? 0) <= TIRED) this.exhaust(team, t);
      }
      a.pause = PAUSE.runner;
      b.pause = PAUSE.hit;
      this.sound('hit', i === 0 || j === 0 ? 0 : i);
    }));
  }

  /** Un rival elige calle: lejos de los demás y de los muros, y se cambia si va cansado y no ve nada bueno. */
  private think(team: Relay, t: number): void {
    const { position } = team;
    /** En qué calle está algo a esa altura. */
    const laneOf = (y: number): number => Math.floor((y - TRACK.top) / LOOK.cell);
    const ahead = LOOK.columns * LOOK.cell;
    const own = laneOf(position.y);
    const cells = Array.from({ length: LOOK.lanes * LOOK.columns }, (_, i) => {
      const [lane, column] = [Math.floor(i / LOOK.columns), i % LOOK.columns];
      let score: number = LOOK.scores[column] ?? 0;
      this.teams.forEach((other, o) => {
        const gap = this.gap(position.x, other.position.x);
        if (o === t || laneOf(other.position.y) !== lane) return;
        if (gap >= 0 && gap < ahead) score -= (lane === own ? 4 : 2) + (Math.floor(gap / LOOK.cell) === column ? 3 : 0);
        else if (lane === own && gap < 0 && gap >= -ahead / 2) score += 2;
      });
      for (const { kind, x, y } of this.track) {
        const [gap, top] = [this.gap(position.x, x) - (HALF[kind] ?? 0), TRACK.top + lane * LOOK.cell];
        const overlaps = Math.abs(y + TRACK.top - top - LOOK.cell / 2) < (HALF[kind] ?? 0) + LOOK.cell / 2;
        if (gap > 0 && gap <= ahead && overlaps) score -= kind === SLOW ? 1 : 6;
      }
      return { lane, column, score: score + (column >= 2 ? 3 : 0) };
    });
    const best = Math.max(...cells.map(({ score }) => score));
    // Cuanto más cansado, más exigente; menos si el que espera tampoco está para correr.
    const weary = (team.energy[team.member] ?? 0) <= 20;
    const rested = (team.energy[(team.member + 1) % 3] ?? 0) > TIRED;
    if (weary && (rested || best < 3)) return this.swap(team, t);
    const cell = this.pick(cells.filter(({ score }) => score === best));
    if (cell) this.flick(team, t, { x: cell.column * LOOK.cell + this.roll(LOOK.cell), y: TRACK.top + cell.lane * LOOK.cell + this.roll(LOOK.cell) - position.y });
  }

  /** Lo que se ve ahora: el campo, los Pokémon, lo que hay suelto y las barras. */
  view(): AthleticView {
    const own = this.teams[0];
    const from = own?.position.x ?? 0;
    const actors = this.teams.map((team, t): AthleticActor => {
      const energy = team.energy[team.member] ?? 0;
      const mark = team.spent > 0 ? 'spent' : energy <= TIRED ? 'tired' : length(team.velocity) >= this.value(t, team.member, 5, 'speed') - 1 ? 'top' : undefined;
      // Los que se cambian salen volando y vuelven.
      const lift = team.change > 0 ? (CHANGE / 2 - Math.abs(team.change - CHANGE / 2)) * 20 : 0;
      return { team: t, member: team.member, x: from + this.gap(from, team.position.x), y: team.position.y, lift, facing: 'right', ...(mark ? { mark } : {}), ...(t === 0 ? { chosen: true } : {}) };
    });
    const names = ['', 'bigWall', 'wall', 'mud'];
    const things = [{ kind: 'finish', x: from + this.gap(from, 0), y: 100 }, ...this.track.map(({ kind, x, y }) => ({ kind: names[kind] ?? 'wall', x: from + this.gap(from, x), y: y + TRACK.top }))];
    const gauges = (own?.energy ?? []).map((now, member) => ({ kind: 'stamina' as const, member, value: now / Math.max(1, this.value(0, member, 1, 'stamina')) }));
    return { camera: { x: from - 80, y: 0 }, actors, things, gauges };
  }
}
