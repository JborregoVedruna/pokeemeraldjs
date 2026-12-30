import { AthleticEvent, type AthleticActor, type AthleticInput, type AthleticSetup, type AthleticThing, type AthleticView, ATHLETIC_MEMBERS } from './AthleticEvent';

/** Lo que dura, en fotogramas. */
const DURATION = 900;
/** Lo que aguanta un bloque, cuántos hay en una pila y el tope de puntos. */
const HEALTH = 100;
const STACK = 10;
const MOST = 200;
/** Lo que tarda en caer una pila nueva y en cambiarse de Pokémon. */
const NEW_STACK = 42;
const CHANGE = 26;
/** Lo que pega de más en el punto débil, y con la fuerza al máximo. */
const EXTRA = { spot: 160, full: 150 } as const;
/** La barra de fuerza: lo que sube, su tope, cada cuánto baja uno, lo que quita cambiarse y lo que dura llena. */
const GAUGE = { hit: 30, full: 100, every: 2, change: 10, lasts: 90 } as const;
/** Con cuánta energía se vuelve de estar agotado, y con cuánta se queda quien gasta la barra. */
const BACK = 8;
const AFTER_FULL = 10;
/** Lo que se recupera: el que pega, ocho cada sesenta fotogramas; los que esperan, cinco cada treinta. */
const REST = { active: [60, 8], waiting: [30, 5] } as const;
/** Lo que cansa volver a pegar antes de diez fotogramas del golpe anterior, por los que han pasado. */
const COST = [0, 4, 4, 4, 3, 3, 3, 2, 2, 2] as const;
/** Lo mínimo entre dos golpes. */
const GAP = 2;
/** Los cuatro sitios del punto débil: el que toca golpear con la cruceta. */
const SPOTS = [{ x: -12, y: -12, key: 'up' }, { x: 14, y: -10, key: 'right' }, { x: -16, y: 0, key: 'left' }, { x: 4, y: 4, key: 'down' }] as const;
/** Cómo juegan los rivales: lo probable que es que den en el punto débil, que repitan y que se cambien. */
const RIVAL = {
  spot: [4, 8, 16],
  again: { stamina: [[100, 100], [40, 100], [20, 100], [8, 80], [0, 60]], gauge: [[100, 100], [90, 60], [80, 20], [70, 10]] },
  change: { stamina: [[5, 85], [10, 75], [15, 10], [20, 10], [30, 0]], gauge: [[90, -50], [80, -20], [70, -10]] },
} as const;

/** Un equipo delante de su pila. */
interface Smasher {
  member: number;
  readonly stamina: number[];
  /** Lo que le queda al bloque de arriba y cuántos quedan en la pila. */
  health: number;
  blocks: number;
  score: number;
  gauge: number;
  /** Fotogramas que le quedan a la barra llena. */
  full: number;
  spent: boolean;
  /** Fotogramas ocupado: cambiándose o con la pila cayendo. */
  busy: number;
  change: number;
  since: number;
  wait: number;
  spot: number;
  /** El fotograma desde el que se cuenta el descanso. */
  rest: number;
}

/** Rompebloques: se golpean pilas de diez bloques; en el punto débil se pega más y se carga la barra. El que se cansa se cambia por otro. */
export class BlockSmash extends AthleticEvent {
  private readonly teams: readonly Smasher[];

  constructor(setup: AthleticSetup) {
    super(setup, 3, DURATION);
    this.teams = setup.teams.map((team, t) => ({ member: 0, stamina: team.map((_, m) => this.most(t, m)), health: HEALTH, blocks: STACK, score: 0, gauge: 0, full: 0, spent: false, busy: 0, change: 0, since: 99, wait: 4 + this.roll(3), spot: this.roll(SPOTS.length), rest: 0 }));
  }

  /** Los bloques que ha roto cada equipo. */
  scores(): number[] {
    return this.teams.map(({ score }) => score);
  }

  /** La energía entera de un Pokémon. */
  private most(team: number, member: number): number {
    return this.value(team, member, 1, 'stamina');
  }

  /** Un fotograma: cada equipo cambia de Pokémon, prepara el golpe o rompe. */
  protected play(input: AthleticInput): void {
    this.teams.forEach((team, t) => {
      team.since++;
      team.rest++;
      if (team.busy > 0) {
        team.busy--;
        // A mitad del cambio sale el siguiente.
        if (team.change > 0 && --team.change === CHANGE / 2) team.member = (team.member + 1) % ATHLETIC_MEMBERS;
      } else if (t === 0) this.steer(team, input);
      else if (--team.wait <= 0) this.rival(team, t);
      if (team.change === 0) this.fade(team);
      this.recover(team, t);
    });
  }

  /** El jugador: la cruceta golpea, y con la dirección del punto débil da en él; A golpea sin apuntar; B cambia de Pokémon. */
  private steer(team: Smasher, input: AthleticInput): void {
    if (input.pressed.has('b')) return this.swap(team, 0);
    if (team.spent || team.since < GAP) return;
    const arrows = SPOTS.filter(({ key }) => input.pressed.has(key));
    if (arrows.length > 0) this.hit(team, 0, arrows.length === 1 && arrows[0] === SPOTS[team.spot]);
    else if (input.pressed.has('a')) this.hit(team, 0, false);
  }

  /** Un rival, cada cuatro a seis fotogramas: se cambia si está cansado y, si no, golpea. */
  private rival(team: Smasher, t: number): void {
    team.wait = 4 + this.roll(3);
    if (team.spent) return;
    const stamina = team.stamina[team.member] ?? 0;
    /** Lo que suma la primera fila cuyo límite cumple. */
    const chance = (rows: readonly (readonly [number, number])[], fits: (limit: number) => boolean): number => rows.find(([limit]) => fits(limit))?.[1] ?? 0;
    const change = chance(RIVAL.change.stamina, (limit) => stamina < limit) + chance(RIVAL.change.gauge, (limit) => team.gauge >= limit);
    if (this.roll(100) < change) return this.swap(team, t);
    const spot = this.roll(100) < (RIVAL.spot[this.value(t, team.member, 2, 'skill')] ?? 0);
    // Repetir antes de tiempo cansa: lo hace si le sobra energía o tiene la barra alta.
    const again = chance(RIVAL.again.stamina, (limit) => stamina >= limit) + chance(RIVAL.again.gauge, (limit) => team.gauge >= limit);
    if (team.since >= COST.length || this.roll(100) < again) this.hit(team, t, spot);
  }

  /** Se cambia por el siguiente: la barra baja, y si estaba llena se acaba. */
  private swap(team: Smasher, t: number): void {
    this.count(t, team.member, 'switches');
    team.gauge = Math.max(0, team.gauge - GAUGE.change);
    if (team.full > 0) this.empty(team);
    team.spent = false;
    team.busy = team.change = CHANGE;
    this.sound('switch', t);
  }

  /** Un golpe: la fuerza se reparte de arriba abajo, y rompe lo que alcance. */
  private hit(team: Smasher, t: number, spot: boolean): void {
    const { member } = team;
    // Pegar otra vez tan pronto cansa; con la barra llena, no.
    if (team.full === 0 && team.since < COST.length) {
      team.stamina[member] = Math.max(0, (team.stamina[member] ?? 0) - (COST[team.since] ?? 0));
      if (team.stamina[member] === 0) {
        this.count(t, member, 'failures');
        team.spent = true;
        team.rest = 0;
        this.sound('spent', t);
        return;
      }
    }
    let power = this.value(t, member, 0, 'power') + (team.full > 0 ? EXTRA.full : spot ? EXTRA.spot : 0);
    let broken = 0;
    while (power > 0 && team.blocks > 0) {
      team.health -= power;
      if (team.health > 0) break;
      power = -team.health;
      team.health = HEALTH;
      team.blocks--;
      broken++;
    }
    team.score = Math.min(MOST, team.score + broken);
    if (broken > 0) this.count(t, member, 'points', broken);
    this.count(t, member, 'tackles');
    // El punto débil carga la barra; llena, dura tres segundos.
    if (spot && team.full === 0 && (team.gauge = Math.min(GAUGE.full, team.gauge + GAUGE.hit)) === GAUGE.full) {
      team.full = GAUGE.lasts;
      this.sound('full', t);
    }
    if (broken > 0 || spot) team.spot = (team.spot + 1 + this.roll(SPOTS.length - 1)) % SPOTS.length;
    if (team.blocks === 0) {
      team.blocks = STACK;
      team.busy = NEW_STACK;
    }
    team.since = 0;
    this.sound(broken > 0 ? 'break' : 'hit', t);
  }

  /** La barra baja sola; llena, dura lo suyo y luego se vacía. */
  private fade(team: Smasher): void {
    if (team.full > 0) {
      if (--team.full === 0) this.empty(team);
    } else if (team.gauge > 0 && this.frame % GAUGE.every === 0) team.gauge--;
  }

  /** La barra llena se acaba, y quien la usaba se queda sin fuelle. */
  private empty(team: Smasher): void {
    team.full = 0;
    team.gauge = 0;
    team.stamina[team.member] = AFTER_FULL;
  }

  /** Todos recuperan energía, más deprisa los que esperan. */
  private recover(team: Smasher, t: number): void {
    team.stamina.forEach((now, m) => {
      const [every, amount] = m === team.member ? REST.active : REST.waiting;
      // El que se acaba de agotar espera la vuelta entera.
      if (team.rest > 0 && team.rest % every === 0) team.stamina[m] = Math.min(Math.max(now, this.most(t, m)), now + amount);
    });
    if (team.spent && (team.stamina[team.member] ?? 0) >= BACK) team.spent = false;
  }

  /** Lo que lleva encima el Pokémon que pega. */
  private mark(team: Smasher, t: number): AthleticActor['mark'] | null {
    if (team.spent) return 'spent';
    if (team.full > 0) return 'full';
    if ((team.stamina[team.member] ?? 0) <= this.most(t, team.member) * 0.4) return 'tired';
    return team.gauge >= GAUGE.full / 2 ? 'charge' : null;
  }

  /** Lo que se ve ahora: el campo, los Pokémon, lo que hay suelto y las barras. */
  view(): AthleticView {
    const actors = this.teams.map((team, t): AthleticActor => {
      const mark = this.mark(team, t);
      const lift = team.change > 0 ? (CHANGE / 2 - Math.abs(team.change - CHANGE / 2)) * 8 : team.since < 4 ? 4 - team.since : 0;
      // El del jugador, junto a su pila; los otros tres, arriba.
      const spot = t === 0 ? { x: 128, y: 168 } : { x: 8 + t * 64, y: 56 };
      return { team: t, member: team.member, ...spot, lift, facing: t === 0 ? 'right' : 'down', ...(mark ? { mark } : {}), ...(t === 0 ? { chosen: true } : {}) };
    });
    const own = this.teams[0];
    const things: AthleticThing[] = [];
    if (own) {
      // La pila cae bloque a bloque; el de arriba lleva las grietas y el punto débil.
      const seen = own.busy > 0 && own.change === 0 ? Math.floor((NEW_STACK - own.busy) / 4) : own.blocks;
      for (let i = 0; i < Math.min(seen, own.blocks); i++) things.push({ kind: 'brick', x: 176, y: 168 - i * 8, frame: i < own.blocks - 1 || own.health > 60 ? 0 : own.health > 20 ? 1 : 2 });
      const spot = SPOTS[own.spot];
      if (spot && own.busy === 0) things.push({ kind: 'spot', x: 176 + spot.x, y: 156 - (own.blocks - 1) * 8 + spot.y, frame: own.spot });
    }
    const gauges = [
      ...(own?.stamina ?? []).map((now, member) => ({ kind: 'stamina' as const, member, value: now / Math.max(1, this.most(0, member)) })),
      { kind: 'power' as const, member: own?.member ?? 0, value: (own?.full ?? 0) > 0 ? (own?.full ?? 0) / GAUGE.lasts : (own?.gauge ?? 0) / GAUGE.full },
    ];
    return { camera: { x: 0, y: 0 }, actors, things, gauges };
  }
}
