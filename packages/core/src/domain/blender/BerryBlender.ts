import type { Pokeblock } from '../pokeblock/Pokeblock';

/**
 * La licuadora de bayas (berry_blender.c) sin gráficos: quién juega, las bayas de los rivales, el giro de la flecha,
 * los aciertos (los del jugador y los de los rivales del ordenador), la barra de progreso, las RPM, el Pokécubo que
 * sale y la clasificación. Un paso = un fotograma del original (CB2_PlayBlender).
 */

export interface BlenderBerry {
  readonly item: string;
  readonly name: string;
  /** BERRY_ID_* (1 = Cheri). */
  readonly id: number;
  /** Picante, seco, dulce, amargo, ácido y suavidad. */
  readonly flavors: readonly [number, number, number, number, number, number];
}

export type BlenderScore = 'best' | 'good' | 'miss';

export const MAX_PROGRESS_BAR = 1000;
export const MAX_ARROW_POS = 0x10000;
export const MIN_ARROW_SPEED = 0x80;
export const ARROW_FALL_ROTATION = 0x5800;
/** BERRY_ID_ASPEAR: las 5 bayas que usan los rivales. */
export const NUM_NPC_BERRIES = 5;
const BERRY_ID_SPELON = 31;

/** sOpponentBerrySets: según la baya del jugador (las 5 primeras o, el resto, por su número % 5). */
const OPPONENT_BERRY_SETS: readonly (readonly number[])[] = [
  [5, 4, 3], [1, 5, 4], [2, 1, 5], [3, 2, 1], [4, 3, 2],
  [1, 3, 4], [2, 4, 5], [3, 5, 1], [4, 1, 2], [5, 2, 3],
];
/** sBerryMasterBerries: Spelon, Pamtre, Watmel, Durin y Belue. */
const BERRY_MASTER_BERRIES = [31, 32, 33, 34, 35];
/** sNumPlayersToSpeedDivisor ("0 jugadores" es por cable). */
const SPEED_DIVISOR = [1, 1, 2, 3, 4];
/** sPlayerIdMap: en qué flecha (0 arriba izquierda, 1 arriba derecha, 2 abajo izquierda, 3 abajo derecha) va cada jugador. */
const PLAYER_ID_MAP: readonly (readonly (number | null)[])[] = [
  [null, 0, 1, null],
  [null, 0, 1, 2],
  [0, 1, 2, 3],
];
/** sArrowStartPos y sArrowStartPosIds. */
const ARROW_START_POS = [0, (MAX_ARROW_POS / 4) * 3, MAX_ARROW_POS / 4, (MAX_ARROW_POS / 4) * 2];
const ARROW_START_POS_IDS = [1, 1, 0];
/** sArrowHitRangeStart. */
const ARROW_HIT_RANGE_START = [32, 224, 96, 160];
/** sBlackPokeblockFlavorFlags (bit 0 picante … bit 4 ácido). */
const BLACK_FLAVOR_FLAGS = [
  (1 << 4) | (1 << 3) | (1 << 2), (1 << 4) | (1 << 2) | (1 << 1), (1 << 4) | (1 << 1) | (1 << 0), (1 << 4) | (1 << 3) | (1 << 1),
  (1 << 4) | (1 << 3) | (1 << 0), (1 << 3) | (1 << 2) | (1 << 1), (1 << 3) | (1 << 2) | (1 << 0), (1 << 3) | (1 << 1) | (1 << 0),
  (1 << 2) | (1 << 1) | (1 << 0), (1 << 4) | (1 << 2) | (1 << 0),
];

export interface RandomLike {
  /** Random() del original: 0..65535. */
  nextInt(maxExclusive: number): number;
}
/** Un número al azar de 16 bits (Random). */
const random16 = (r: RandomLike): number => r.nextInt(65536);

/**
 * SetOpponentsBerryData: las bayas (BERRY_ID_*) de los rivales. Con el Maestro de la licuadora (un rival y su
 * bandera sin esconder) son las suyas: Spelon… Belue (o las 5 anteriores si el jugador usa una de ellas).
 */
export const opponentBerryIds = (playerBerryId: number, numPlayers: number, berryMaster: boolean): number[] => {
  let set = playerBerryId;
  if (set > NUM_NPC_BERRIES) set = (set % NUM_NPC_BERRIES) + NUM_NPC_BERRIES;
  set -= 1;
  const out: number[] = [];
  for (let i = 0; i < numPlayers - 1; i++) {
    let berry = OPPONENT_BERRY_SETS[set]?.[i] ?? 1;
    if (berryMaster) {
      set %= BERRY_MASTER_BERRIES.length;
      berry = BERRY_MASTER_BERRIES[set] ?? BERRY_ID_SPELON;
      const diff = (playerBerryId - BERRY_ID_SPELON) & 0xffff;
      if (diff < BERRY_MASTER_BERRIES.length) berry -= BERRY_MASTER_BERRIES.length;
    }
    out.push(berry);
  }
  return out;
};

/** ArrowSpeedToRPM: RPM × 100. */
export const arrowSpeedToRpm = (speed: number): number => Math.floor((60 * 60 * 100 * speed) / MAX_ARROW_POS);

/** Lo que pasa en un fotograma (para la pantalla: símbolos, sonidos, sacudidas). */
export interface BlenderFrameEvent {
  readonly player: number;
  readonly arrow: number;
  readonly score: BlenderScore;
}

/** El juego en marcha (CB2_PlayBlender), del primer fotograma al de la barra llena. */
export class BerryBlenderGame {
  arrowPos: number;
  speed = MIN_ARROW_SPEED;
  progress = 0;
  /** maxProgressBarValue: lo que se ve en la barra (sube de 2 en 2 hasta `progress`). */
  shownProgress = 0;
  maxRpm = 0;
  frames = 0;
  slowdownTimer = 0;
  /** Sacudida de la pantalla tras un MUY BIEN a mucha velocidad (bg_X, bg_Y). */
  bgX = 0;
  bgY = 0;
  finished = false;
  readonly scores: [number, number, number][];
  /** arrowIdToPlayerId / playerIdToArrowId. */
  readonly arrowToPlayer: (number | null)[];
  readonly playerToArrow: (number | null)[];
  private readonly opponentDidInput: boolean[] = [false, false, false, false];
  /** gRecvCmds pendientes (se procesan el fotograma siguiente) y los fallos con retraso (Task_OpponentMiss). */
  private pending: (BlenderScore | null)[] = [null, null, null, null];
  private readonly missTasks: { player: number; delay: number; timer: number }[] = [];

  constructor(
    readonly numPlayers: number,
    /** Un rival y es el Maestro (Task_HandleBerryMaster: siempre MUY BIEN). */
    private readonly berryMaster: boolean,
    private readonly random: RandomLike,
  ) {
    this.scores = Array.from({ length: 4 }, () => [0, 0, 0] as [number, number, number]);
    this.arrowToPlayer = [...(PLAYER_ID_MAP[numPlayers - 2] ?? PLAYER_ID_MAP[0]!)];
    this.playerToArrow = [null, null, null, null];
    this.arrowToPlayer.forEach((p, arrow) => {
      if (p !== null) this.playerToArrow[p] = arrow;
    });
    this.arrowPos = ARROW_START_POS[ARROW_START_POS_IDS[numPlayers - 2] ?? 0] ?? 0;
  }

  /** Posición de la flecha al empezar (antes de caer girando: ARROW_FALL_ROTATION menos). */
  static startArrowPos(numPlayers: number): number {
    return ARROW_START_POS[ARROW_START_POS_IDS[numPlayers - 2] ?? 0] ?? 0;
  }

  /** GetArrowProximity: 2 MUY BIEN, 1 BIEN, 0 fallo. */
  proximity(arrowPos: number, player: number): number {
    const pos = Math.floor(arrowPos / 256) + 24;
    const start = ARROW_HIT_RANGE_START[this.playerToArrow[player] ?? 0] ?? 0;
    if (pos >= start && pos < start + 48) return pos >= start + 20 && pos < start + 28 ? 2 : 1;
    return 0;
  }

  /** Un fotograma: `pressedA` si el jugador pulsó A. Devuelve los aciertos y fallos que se cuentan en él. */
  step(pressedA: boolean): BlenderFrameEvent[] {
    // UpdateBlenderCenter, el tiempo (máximo 99:59) y HandlePlayerInput.
    this.arrowPos = (this.arrowPos + this.speed) & 0xffff;
    if (this.frames < 99 * 60 * 60 + 59 * 60) this.frames++;
    let playerCmd: BlenderScore | null = null;
    if (!this.finished && pressedA) {
      const p = this.proximity(this.arrowPos, 0);
      playerCmd = p === 2 ? 'best' : p === 1 ? 'good' : 'miss';
    }
    if (++this.slowdownTimer > 5) {
      if (this.speed > MIN_ARROW_SPEED) this.speed--;
      this.slowdownTimer = 0;
    }
    // UpdateOpponentScores: lo del jugador y lo que dejaron los rivales el fotograma anterior.
    if (playerCmd) this.pending[0] = playerCmd;
    const events: BlenderFrameEvent[] = [];
    for (let i = 0; i < this.numPlayers; i++) {
      const cmd = this.pending[i];
      if (!cmd) continue;
      const arrow = this.playerToArrow[i] ?? 0;
      if (cmd === 'best') {
        this.hit('best');
        this.progress = Math.min(MAX_PROGRESS_BAR, this.progress + Math.floor(this.speed / 55));
        this.scores[i]![0]++;
      } else if (cmd === 'good') {
        this.hit('good');
        this.progress += Math.floor(this.speed / 70);
        this.scores[i]![1]++;
      } else {
        this.hit('miss');
        if (this.scores[i]![2] < 999) this.scores[i]![2]++;
      }
      events.push({ player: i, arrow, score: cmd });
    }
    this.pending = [null, null, null, null];
    // TryUpdateProgressBar, UpdateRPM y RestoreBgCoords.
    if (this.shownProgress < this.progress) this.shownProgress += 2;
    this.maxRpm = Math.max(this.maxRpm, arrowSpeedToRpm(this.speed));
    this.bgX += this.bgX < 0 ? 1 : this.bgX > 0 ? -1 : 0;
    this.bgY += this.bgY < 0 ? 1 : this.bgY > 0 ? -1 : 0;
    if (!this.finished && this.shownProgress >= MAX_PROGRESS_BAR) {
      this.progress = MAX_PROGRESS_BAR;
      this.finished = true;
    }
    // RunTasks: los rivales (sus órdenes cuentan el fotograma siguiente).
    if (!this.finished) this.runOpponents();
    return events;
  }

  /** CB2_EndBlenderGame (estado 2): la flecha frena de 32 en 32. true cuando se para. */
  slowDown(): boolean {
    this.arrowPos = (this.arrowPos + this.speed) & 0xffff;
    this.speed = Math.max(0, this.speed - 32);
    this.bgX += this.bgX < 0 ? 1 : this.bgX > 0 ? -1 : 0;
    this.bgY += this.bgY < 0 ? 1 : this.bgY > 0 ? -1 : 0;
    return this.speed === 0;
  }

  /** UpdateSpeedFromHit. */
  private hit(score: BlenderScore): void {
    const div = SPEED_DIVISOR[this.numPlayers] ?? 1;
    if (score === 'best') {
      if (this.speed < 1500) this.speed += Math.floor(384 / div);
      else {
        this.speed += Math.floor(128 / div);
        const shake = Math.floor(this.speed / 100) - 10;
        if (this.bgX === 0 && shake > 0) this.bgX = (random16(this.random) % shake) - Math.floor(shake / 2);
        if (this.bgY === 0 && shake > 0) this.bgY = (random16(this.random) % shake) - Math.floor(shake / 2);
      }
    } else if (score === 'good') {
      if (this.speed < 1500) this.speed += Math.floor(256 / div);
    } else {
      this.speed = Math.max(MIN_ARROW_SPEED, this.speed - Math.floor(256 / div));
    }
  }

  /** Task_HandleOpponent1/2/3, Task_HandleBerryMaster y Task_OpponentMiss. */
  private runOpponents(): void {
    for (let i = 1; i < this.numPlayers; i++) {
      if (i === 1) this.opponent1();
      else this.opponentLater(i);
    }
    for (let k = this.missTasks.length - 1; k >= 0; k--) {
      const t = this.missTasks[k]!;
      if (++t.timer > t.delay) {
        this.pending[t.player] = 'miss';
        this.missTasks.splice(k, 1);
      }
    }
  }

  /** El primer rival: decide si pulsa al pasar la flecha por su sitio y con cuánto acierto (Blender_AiPlayer1Input). */
  private opponent1(): void {
    if (this.proximity(this.arrowPos, 1) !== 2) {
      this.opponentDidInput[1] = false;
      return;
    }
    if (this.opponentDidInput[1]) return;
    this.opponentDidInput[1] = true;
    if (this.berryMaster) {
      this.pending[1] = 'best';
      return;
    }
    const rand = Math.floor(random16(this.random) / 655) & 0xff;
    if (this.speed < 500) {
      // BUG del original: lo sobrescribe y el primer rival nunca saca MUY BIEN a poca velocidad.
      this.pending[1] = 'good';
    } else if (this.speed < 1500) {
      if (rand > 80) this.pending[1] = 'best';
      else if (((rand - 21) & 0xff) < 60) this.pending[1] = 'good';
      else if (rand < 10) this.missTasks.push({ player: 1, delay: 5, timer: 0 });
    } else if (rand <= 90) {
      if (((rand - 71) & 0xff) < 20) this.pending[1] = 'good';
      else if (rand < 30) this.missTasks.push({ player: 1, delay: 5, timer: 0 });
    } else this.pending[1] = 'best';
  }

  /** Rivales 2 y 3: miran la flecha 0x1800 por delante y aciertan con otras probabilidades. */
  private opponentLater(player: number): void {
    const pos = ((this.arrowPos + 0x1800) & 0xffff) >> 8;
    const start = ARROW_HIT_RANGE_START[this.playerToArrow[player] ?? 0] ?? 0;
    if (!(pos > start + 20 && pos < start + 40)) {
      this.opponentDidInput[player] = false;
      return;
    }
    if (this.opponentDidInput[player]) return;
    this.opponentDidInput[player] = true;
    const rand = Math.floor(random16(this.random) / 655) & 0xff;
    if (player === 2) {
      if (this.speed < 500) this.pending[2] = rand > 66 ? 'best' : 'good';
      else {
        if (rand > 65) this.pending[2] = 'best';
        if (rand > 40 && rand <= 65) this.pending[2] = 'good';
        if (rand < 10) this.missTasks.push({ player: 2, delay: 5, timer: 0 });
      }
    } else {
      if (this.speed < 500) this.pending[3] = rand > 88 ? 'best' : 'good';
      else {
        if (rand > 60) this.pending[3] = 'best';
        else if (rand > 55 && rand <= 60) this.pending[3] = 'good';
        if (rand < 5) this.missTasks.push({ player: 3, delay: 5, timer: 0 });
      }
    }
  }
}

/** CalculatePokeblockColor (PBLOCK_CLR_*). */
const pokeblockColor = (berries: readonly BlenderBerry[], flavors: readonly number[], negatives: number): number => {
  const zero = flavors.slice(0, 5).filter((f) => f === 0).length;
  if (zero === 5 || negatives > 3) return 12;
  for (let i = 0; i < berries.length; i++) for (let j = 0; j < berries.length; j++) if (i !== j && berries[i]!.item === berries[j]!.item) return 12;
  const present = flavors.slice(0, 5).map((f, i) => [f, i] as const).filter(([f]) => f > 0);
  if (present.length > 3) return 13;
  if (present.length === 3) return 11;
  if (flavors.slice(0, 5).some((f) => f > 50)) return 14;
  if (present.length === 1) return [1, 2, 3, 4, 5][present[0]![1]] ?? 0;
  if (present.length === 2) {
    const [a, b] = present;
    const strong = a![0] >= b![0] ? a![1] : b![1];
    return [6, 7, 8, 9, 10][strong] ?? 0;
  }
  return 0;
};

/** CalculatePokeblock: el Pokécubo que sale de las bayas y de la velocidad máxima (RPM × 100). */
export const calculatePokeblock = (berries: readonly BlenderBerry[], maxRpm: number, random: RandomLike): Pokeblock => {
  const n = berries.length;
  const f = [0, 0, 0, 0, 0, 0];
  for (const b of berries) for (let j = 0; j < 6; j++) f[j]! += b.flavors[j] ?? 0;
  // Cada sabor menos el siguiente (el ácido menos el picante de antes).
  const spicy = f[0]!;
  f[0]! -= f[1]!;
  f[1]! -= f[2]!;
  f[2]! -= f[3]!;
  f[3]! -= f[4]!;
  f[4]! -= spicy;
  let negatives = 0;
  for (let i = 0; i < 5; i++) {
    if (f[i]! < 0) {
      f[i] = 0;
      negatives++;
    }
  }
  for (let i = 0; i < 5; i++) if (f[i]! > 0) f[i] = f[i]! < negatives ? 0 : f[i]! - negatives;
  const factor = Math.floor(maxRpm / 333) + 100;
  for (let i = 0; i < 5; i++) {
    let v = Math.trunc((f[i]! * factor) / 10);
    const rem = v % 10;
    v = Math.trunc(v / 10);
    if (rem > 4) v++;
    f[i] = v;
  }
  const color = pokeblockColor(berries, f, negatives);
  f[5] = Math.max(0, Math.trunc(f[5]! / n) - n);
  if (color === 12) {
    const flags = BLACK_FLAVOR_FLAGS[random16(random) % BLACK_FLAVOR_FLAGS.length] ?? 0;
    for (let i = 0; i < 5; i++) f[i] = (flags >> i) & 1 ? 2 : 0;
  }
  const c = (v: number): number => Math.min(255, v);
  return { color, spicy: c(f[0]!), dry: c(f[1]!), sweet: c(f[2]!), bitter: c(f[3]!), sour: c(f[4]!), feel: c(f[5]!) };
};

/** SortScores: puesto de cada jugador (MUY BIEN × 1 000 000 + BIEN × 1 000 + 1 000 − fallos). */
export const blenderRanking = (scores: readonly (readonly number[])[], numPlayers: number): number[] => {
  const places = Array.from({ length: numPlayers }, (_, i) => i);
  const points = places.map((i) => 1000000 * (scores[i]?.[0] ?? 0) + 1000 * (scores[i]?.[1] ?? 0) + 1000 - (scores[i]?.[2] ?? 0));
  // SortBasedOnPoints: el intercambio del original (no es una ordenación estable).
  for (let i = 0; i < numPlayers; i++) {
    for (let j = 0; j < numPlayers; j++) {
      if ((points[places[i]!] ?? 0) > (points[places[j]!] ?? 0)) [places[i], places[j]] = [places[j]!, places[i]!];
    }
  }
  return places;
};
