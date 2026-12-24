import type { GameConfig } from '../config/GameConfig';

type DomeConfig = NonNullable<NonNullable<GameConfig['frontier']>['dome']>;

/** TRAINER_PLAYER y TRAINER_FRONTIER_BRAIN en el cuadro (los demás son ids de frontier.json). */
export const DOME_PLAYER = 'player';
export const DOME_BRAIN = 'brain';

/** Un participante del torneo (DOME_TRAINERS + DOME_MONS): sus tres Pokémon (fichas del Frente o especies). */
export interface DomeTrainer {
  readonly id: string;
  readonly mons: readonly string[];
  readonly eliminated: boolean;
  readonly eliminatedAt: number;
  readonly forfeited: boolean;
}

/** El torneo guardado (frontier.domeTrainers, domeWinningMoves y los datos del equipo del jugador para su ficha). */
export interface DomeTournament {
  readonly trainers: readonly DomeTrainer[];
  readonly winningMoves: readonly string[];
  readonly playerMons?: readonly { readonly species: string; readonly moves: readonly string[]; readonly evs: readonly number[]; readonly nature: string }[];
}

/** Lo que el Domo necesita saber de movimientos, especies y tipos. */
export interface DomeEnv {
  readonly roll: (n: number) => number;
  readonly moveType: (move: string) => string;
  readonly movePower: (move: string) => number;
  readonly moveIsStatus: (move: string) => boolean;
  readonly moveExplosion: (move: string) => boolean;
  readonly speciesTypes: (species: string) => readonly string[];
  readonly speciesAbility: (species: string, slot: number) => string;
  readonly baseStatTotal: (species: string) => number;
  /** El multiplicador de un tipo de ataque contra un tipo (0, 0.5, 1, 2). */
  readonly typeModifier: (attack: string, defense: string) => number;
}

export const EFFECTIVENESS_GOOD = 0;
export const EFFECTIVENESS_BAD = 1;
export const EFFECTIVENESS_AI_VS_AI = 2;

/**
 * GetTypeEffectivenessPoints: los puntos de un movimiento contra una especie (Levitación y tierra, Superguarda) en el
 * modo de elegir los buenos, los malos o el de los combates entre la consola.
 */
export const typeEffectivenessPoints = (env: DomeEnv, move: string, target: string, mode: number): number => {
  if (!move || env.moveIsStatus(move)) return 0;
  const [t1 = 'normal', t2Raw] = env.speciesTypes(target);
  const t2 = t2Raw ?? t1;
  const ability = env.speciesAbility(target, 0);
  const moveType = env.moveType(move);
  let power = 20;
  if ((ability === 'levitate' || ability === 'eelevate') && moveType === 'ground') {
    if (mode === EFFECTIVENESS_BAD) return 8; // BUGFIX del original
  } else {
    const e1 = Math.trunc(env.typeModifier(moveType, t1) * 2) * 5;
    const e2 = Math.trunc(env.typeModifier(moveType, t2) * 2) * 5;
    power = Math.trunc((e1 * power) / 10);
    if (t2 !== t1) power = Math.trunc((e2 * power) / 10);
    if (ability === 'wonder_guard' && e1 !== 20 && e2 !== 20) power = 0;
  }
  const table: Readonly<Record<number, number>> =
    mode === EFFECTIVENESS_GOOD ? { 20: 2, 40: 4, 80: 8 }
      : mode === EFFECTIVENESS_BAD ? { 0: 8, 5: 4, 10: 2, 20: 0, 40: -2, 80: -4 }
        : { 0: -16, 5: -8, 20: 4, 40: 12, 80: 20 };
  return table[power] ?? 0;
};

/** TournamentIdOfOpponent: el rival de esa ronda (0xFF, -1 aquí, si ya cayó). */
export const tournamentIdOfOpponent = (cfg: DomeConfig, trainers: readonly DomeTrainer[], round: number, id: string): number => {
  const i = trainers.findIndex((t) => t.id === id);
  const row = cfg.idToOpponentId[i] ?? [];
  const start = row[round] ?? 0;
  if (round !== 0) {
    const max = start + (round === 3 ? 8 : 4);
    for (let j = start; j < max; j++) {
      const t = cfg.treeOpponentIds[j] ?? -1;
      if (t !== i && trainers[t] && !trainers[t]!.eliminated) return t;
    }
    return -1;
  }
  return trainers[start] && !trainers[start]!.eliminated ? start : -1;
};

/** SelectOpponentMonsFromParty: los dos con más puntos (empates al azar); si los tres empatan, dos al azar o ninguno. */
export const selectMonsFromParty = (points: readonly number[], allowRandom: boolean, roll: (n: number) => number): number => {
  const pts = [...points];
  const pos = [0, 1, 2];
  let bits = 0;
  if (pts[0] === pts[1] && pts[0] === pts[2]) {
    if (allowRandom) {
      let n = 0;
      while (n !== 2) {
        const r = roll(65536) & 3;
        if (r !== 3 && !(bits & (1 << r))) { bits |= 1 << r; n++; }
      }
    }
    return bits;
  }
  for (let i = 0; i < 2; i++) {
    for (let j = i + 1; j < 3; j++) {
      if ((pts[i] ?? 0) < (pts[j] ?? 0) || ((pts[i] ?? 0) === (pts[j] ?? 0) && (roll(65536) & 1))) {
        [pts[i], pts[j]] = [pts[j] ?? 0, pts[i] ?? 0];
        [pos[i], pos[j]] = [pos[j] ?? 0, pos[i] ?? 0];
      }
    }
  }
  for (let i = 0; i < 2; i++) bits |= 1 << (pos[i] ?? 0);
  return bits;
};

/**
 * GetDomeTrainerSelectedMons: al azar, los dos que mejor pegan a los del jugador o los que menos daño reciben (si no hay
 * diferencia, del otro modo con azar). `moves[i]` son los cuatro movimientos de su Pokémon i.
 */
export const selectedMons = (env: DomeEnv, moves: readonly (readonly string[])[], playerSpecies: readonly string[]): number => {
  const points = (mode: number) => moves.map((ms) => ms.reduce((sum, m) => sum + playerSpecies.reduce((s, sp) => s + typeEffectivenessPoints(env, m, sp, mode), 0), 0));
  if (env.roll(65536) & 1) {
    const bits = selectMonsFromParty(points(EFFECTIVENESS_GOOD), false, env.roll);
    return bits || selectMonsFromParty(points(EFFECTIVENESS_BAD), true, env.roll);
  }
  const bits = selectMonsFromParty(points(EFFECTIVENESS_BAD), false, env.roll);
  return bits || selectMonsFromParty(points(EFFECTIVENESS_GOOD), true, env.roll);
};

/** CreateDomeOpponentMons: el orden en que salen los dos elegidos (al azar, de delante atrás o al revés). */
export const opponentOrder = (bits: number, roll: (n: number) => number): number[] => {
  const order = [0, 1, 2].filter((i) => bits & (1 << i));
  return roll(10) > 5 ? order : order.reverse();
};

/**
 * GetWinningMove: el movimiento con que ganó un combate entre la consola (el que más puntúa contra los tres del rival,
 * sin repetir uno con que ya ganó en una ronda anterior).
 */
export const winningMove = (
  env: DomeEnv, winnerMoves: readonly (readonly string[])[], loserSpecies: readonly string[], previous: readonly string[],
): string => {
  const moves = winnerMoves.flatMap((ms) => [0, 1, 2, 3].map((j) => ms[j] ?? ''));
  const scores = moves.map((move) => {
    if (!move) return 0;
    let power = env.movePower(move);
    if (env.moveIsStatus(move)) power = 40;
    else if (power === 1) power = 60;
    let score = 0;
    for (const target of loserSpecies) {
      const types = env.speciesTypes(target);
      const ability = env.speciesAbility(target, env.roll(2));
      const t = env.moveType(move);
      let mult = types.reduce((m, ty, i) => (i > 0 && ty === types[0] ? m : m * env.typeModifier(t, ty)), 1);
      if ((ability === 'levitate' || ability === 'eelevate') && t === 'ground') mult = 0;
      if (mult === 0) score += 0;
      else if (mult >= 2) score += power * 2;
      else if (mult <= 0.5) score += Math.trunc(power / 2);
      else score += power;
    }
    return score;
  });
  const pick = (s: readonly number[]): number => {
    let best = 0;
    for (let k = 0; k < s.length; k++) if ((s[k] ?? 0) > (s[best] ?? 0) || ((s[k] ?? 0) === (s[best] ?? 0) && (moves[k] ?? '') > (moves[best] ?? ''))) best = k;
    return best;
  };
  const bestId = pick(scores);
  let j = bestId;
  const s = [...scores];
  while (previous.includes(moves[j] ?? '')) {
    s[j] = 0;
    if (s.every((v) => v === 0)) break;
    j = pick(s);
  }
  if ((s[j] ?? 0) === 0) j = bestId;
  return moves[j] ?? '';
};

/** El rival de un participante en una ronda de la consola (GetOpposingNPCTournamentIdByRound). */
const npcOpponentByRound = (cfg: DomeConfig, trainers: readonly DomeTrainer[], id: number, round: number): number => {
  const card = (cfg.trainerRoundToLastMatchCard[Math.floor((cfg.pairedTrainerIds[id] ?? 0) / 2)]?.[round] ?? 16) - 16;
  const ids = matchTrainers(cfg, trainers, card);
  return ids[0] === id ? ids[1] ?? -1 : ids[0] ?? -1;
};

/** Los dos participantes de un combate del cuadro (los de BufferDomeWinString). */
export const matchTrainers = (cfg: DomeConfig, trainers: readonly DomeTrainer[], match: number): number[] => {
  const [start = 0, count = 0, round = 0] = cfg.competitorRangeByMatch[match] ?? [];
  const out: number[] = [];
  for (let i = start; i < start + count; i++) {
    const t = cfg.treeTrainerIds[i] ?? 0;
    if (!trainers[t]?.eliminated) out.push(t);
  }
  if (out.length === 2) return out;
  for (let i = start; i < start + count && out.length < 2; i++) {
    const t = cfg.treeTrainerIds[i] ?? 0;
    if (trainers[t]?.eliminated && (trainers[t]?.eliminatedAt ?? 0) >= round) out.push(t);
  }
  return out;
};

/** Lo que dice la ficha del combate de quién ganó (BufferDomeWinString): el texto y sus dos nombres/movimiento. */
export const matchResult = (cfg: DomeConfig, t: DomeTournament, match: number): { readonly text: number; readonly winner: number; readonly loser: number } => {
  const [start = 0, count = 0, round = 0] = cfg.competitorRangeByMatch[match] ?? [];
  const alive: number[] = [];
  for (let i = start; i < start + count; i++) {
    const id = cfg.treeTrainerIds[i] ?? 0;
    if (!t.trainers[id]?.eliminated) alive.push(id);
  }
  if (alive.length === 2) return { text: 0, winner: -1, loser: -1 };
  let winner = alive[0] ?? -1;
  let loser = -1;
  let text = 0;
  for (let i = start; i < start + count; i++) {
    const id = cfg.treeTrainerIds[i] ?? 0;
    const tr = t.trainers[id];
    if (!tr?.eliminated || tr.eliminatedAt < round) continue;
    if (tr.eliminatedAt === round) {
      loser = id;
      text = tr.forfeited ? 2 : 0;
      if (!t.winningMoves[id] && !tr.forfeited) text = 4;
    } else if (winner < 0) winner = id;
  }
  return { text: text + (match === 14 ? 2 : 1), winner, loser };
};

/**
 * DecideRoundWinners: los combates de la consola de esa ronda: el Ás siempre gana; si no, puntos por tipos (modo IA
 * contra IA) de sus doce movimientos contra los tres del otro, más un décimo de las estadísticas base, más azar (0–31)
 * y su número en el cuadro (con el BUGFIX que reinicia los puntos); empate, el de número más alto.
 */
export const decideRoundWinners = (
  cfg: DomeConfig, t: DomeTournament, round: number, env: DomeEnv,
  monsOf: (trainer: number) => { readonly species: readonly string[]; readonly moves: readonly (readonly string[])[] },
): DomeTournament => {
  const trainers = t.trainers.map((x) => ({ ...x }));
  const moves = [...t.winningMoves];
  const eliminate = (loser: number, winner: number) => {
    const l = trainers[loser];
    if (!l) return;
    trainers[loser] = { ...l, eliminated: true, eliminatedAt: round };
    const prev = Array.from({ length: Math.max(0, round - 1) }, (_, r) => moves[npcOpponentByRound(cfg, trainers, winner, r)] ?? '');
    moves[loser] = winningMove(env, monsOf(winner).moves, monsOf(loser).species, prev);
  };
  for (let i = 0; i < trainers.length; i++) {
    const a = trainers[i];
    if (!a || a.eliminated || a.id === DOME_PLAYER) continue;
    const j = tournamentIdOfOpponent(cfg, trainers, round, a.id);
    if (j < 0) continue;
    if (a.id === DOME_BRAIN) { eliminate(j, i); continue; }
    if (trainers[j]?.id === DOME_BRAIN) { eliminate(i, j); continue; }
    const score = (me: number, other: number): number => {
      const mine = monsOf(me);
      const theirs = monsOf(other);
      let p = 0;
      mine.moves.forEach((ms, k) => {
        for (const m of ms) for (const sp of theirs.species) p += typeEffectivenessPoints(env, m, sp, EFFECTIVENESS_AI_VS_AI);
        p += Math.trunc(env.baseStatTotal(mine.species[k] ?? '') / 10);
      });
      return p + (env.roll(65536) & 0x1f) + me;
    };
    const p1 = score(i, j);
    const p2 = score(j, i);
    if (p1 > p2 || (p1 === p2 && i > j)) eliminate(j, i);
    else eliminate(i, j);
  }
  return { ...t, trainers, winningMoves: moves };
};

/** Los textos de estilo (sBattleStyleThresholds): el primero cuyos umbrales se cumplen todos. */
export const battleStyle = (cfg: DomeConfig, points: readonly number[]): number => {
  for (let i = 0; i < cfg.styleThresholds.length; i++) {
    const th = cfg.styleThresholds[i] ?? {};
    const keys = Object.keys(th);
    if (keys.every((k) => (points[Number(k)] ?? 0) !== 0 && (points[Number(k)] ?? 0) >= (th[k] ?? 0))) return i;
  }
  return cfg.styleThresholds.length;
};

/**
 * El texto de estadísticas de la ficha (DisplayTrainerInfoOnCard): el reparto de EV con la naturaleza en porcentajes;
 * más de 29 es bueno, 0 es malo (con sus desempates por naturalezas que la bajan).
 * `evs[i]` son los seis EV (PS, Ataque, Defensa, Velocidad, At. Esp., Def. Esp.) y `natureMods[i][s]` 110, 90 o 100.
 */
export const statsText = (cfg: DomeConfig, evs: readonly (readonly number[])[], natureMods: readonly (readonly number[])[]): number => {
  const a = new Array<number>(18).fill(0);
  evs.forEach((ev, m) => {
    a[6] = (a[6] ?? 0) + (ev[0] ?? 0);
    for (let j = 0; j < 5; j++) {
      const mod = natureMods[m]?.[j + 1] ?? 100;
      a[j + 7] = (a[j + 7] ?? 0) + Math.trunc(((ev[j + 1] ?? 0) * mod) / 100);
      if (mod === 90) a[j + 13] = (a[j + 13] ?? 0) + 1;
    }
  });
  const total = a.slice(6, 12).reduce((s, v) => s + v, 0) || 1;
  for (let i = 0; i < 6; i++) a[i] = Math.trunc(((a[6 + i] ?? 0) * 100) / total);
  let good = 0;
  let bad = 0;
  for (let k = 0; k < 6; k++) {
    if ((a[k] ?? 0) > 29) {
      if (good === 2) {
        if ((a[6] ?? 0) < (a[k] ?? 0)) {
          if ((a[7] ?? 0) < (a[k] ?? 0)) {
            if ((a[6] ?? 0) < (a[7] ?? 0)) { a[6] = a[7] ?? 0; a[7] = k; } else a[7] = k;
          } else { a[6] = a[7] ?? 0; a[7] = k; }
        } else if ((a[7] ?? 0) < (a[k] ?? 0)) a[7] = k;
      } else { a[good + 6] = k; good++; }
    }
    if ((a[k] ?? 0) === 0) {
      if (bad === 2) {
        const neg = (x: number) => a[12 + x] ?? 0;
        if (neg(k) >= 2 || (neg(k) === 1 && neg(a[8] ?? 0) === 0 && neg(a[9] ?? 0) === 0)) { a[8] = a[9] ?? 0; a[9] = k; }
        else if (neg(k) === 1 && neg(a[8] ?? 0) === 0) { a[8] = a[9] ?? 0; a[9] = k; }
        else if (neg(k) === 1 && neg(a[9] ?? 0) === 0) a[9] = k;
      } else { a[bad + 8] = k; bad++; }
    }
  }
  const off = cfg.statTextOffsets;
  if (good === 2) return (off[a[6] ?? 0] ?? 0) + ((a[7] ?? 0) - ((a[6] ?? 0) + 1)) + cfg.texts.twoGood;
  if (good === 1) return (a[6] ?? 0) + cfg.texts.oneGood;
  if (bad === 2) return (off[a[8] ?? 0] ?? 0) + ((a[9] ?? 0) - ((a[8] ?? 0) + 1)) + cfg.texts.twoBad;
  if (bad === 1) return (a[8] ?? 0) + cfg.texts.oneBad;
  return cfg.texts.balanced;
};

/** Lo que miran los IsDome*Move de un movimiento (move.json). */
export interface DomeMoveInfo {
  readonly effect: string;
  readonly power: number;
  readonly accuracy: number;
  readonly pp: number;
  readonly status: boolean;
  readonly nonVolatile?: string;
  readonly secondary: readonly { readonly kind: string; readonly chance?: number | null; readonly self?: boolean; readonly params?: Readonly<Record<string, unknown>> }[];
  readonly traits: readonly string[];
  readonly target: string;
  /** Es una MT/MO. */
  readonly machine: boolean;
  /** Menos del 5 % de las especies lo aprenden por nivel (IsDomeRareMove). */
  readonly rare: boolean;
  /** Golpe que siempre acierta con lluvia o con granizo/nieve. */
  readonly weatherAccuracy?: boolean;
}

/** ¿Está en la lista? */
const has = (list: readonly string[], v: string): boolean => list.includes(v);
const COMBO = ['weather', 'terrain', 'synthesis', 'morning_sun', 'moonlight', 'shore_up', 'solar_beam', 'growth', 'aurora_veil', 'weather_ball', 'grassy_glide', 'terrain_boost', 'terrain_pulse', 'stockpile', 'spit_up', 'swallow', 'spikes', 'toxic_spikes', 'stealth_rock', 'sticky_web', 'yawn', 'dream_eater', 'nightmare', 'rest', 'sleep_talk', 'snore', 'focus_energy', 'lock_on', 'flail', 'baton_pass', 'ingrain', 'aqua_ring', 'leech_seed', 'roar'];
const HEAL = ['restore_hp', 'rest', 'soft_boiled', 'morning_sun', 'synthesis', 'moonlight', 'swallow', 'wish', 'heal_pulse', 'shore_up', 'roost', 'jungle_healing', 'life_dew', 'strength_sap', 'purify', 'floral_healing', 'heal_order', 'milk_drink', 'slack_off', 'ingrain', 'refresh', 'aqua_ring'];
const DEF = ['reflect_damage', 'light_screen', 'reflect', 'aurora_veil', 'conversion', 'protect', 'mat_block', 'endure', 'safeguard', 'magic_coat', 'ingrain', 'aqua_ring', 'substitute'];
const RISKY = ['spite', 'destiny_bond', 'perish_song'];
const STATUS = ['confuse', 'disable', 'leech_seed', 'taunt', 'torment', 'encore', 'attract', 'nightmare', 'curse'];
const LUCK = ['ohko', 'metronome', 'mirror_move', 'sketch', 'sleep_talk', 'present', 'assist', 'magic_coat', 'revenge', 'imprison', 'snatch'];

/** Los 16 puntos de estilo (MOVE_POINTS_*) de un movimiento, en el orden de battle_dome.h. */
export const movePoints = (m: DomeMoveInfo | undefined): number[] => {
  if (!m) return new Array<number>(16).fill(0);
  const statUp = m.secondary.some((e) => /plus/.test(e.kind) && (e.self || m.status));
  const statDown = m.secondary.some((e) => /minus/.test(e.kind) && !e.self);
  const defensive = has(DEF, m.effect) || (m.status && m.secondary.some((e) => (/plus/.test(e.kind) && ['defense', 'spDefense', 'evasion'].some((s) => e.params?.[s])) || (/minus/.test(e.kind) && e.params?.['accuracy'])));
  const sleep = m.nonVolatile === 'sleep';
  return [
    has(COMBO, m.effect) || m.weatherAccuracy || sleep ? 1 : 0,
    statUp ? 1 : 0,
    statDown ? 1 : 0,
    m.rare ? 1 : 0,
    has(HEAL, m.effect) ? 1 : 0,
    has(RISKY, m.effect) || has(m.traits, 'explosion') ? 1 : 0,
    has(STATUS, m.effect) || !!m.nonVolatile || m.secondary.some((e) => e.kind === 'wrap') ? 1 : 0,
    m.status ? 0 : 1,
    defensive ? 1 : 0,
    m.accuracy === 0 || m.accuracy === 100 ? 1 : 0,
    m.power >= 100 ? 1 : 0,
    // IsDomePopularMove devuelve TRUE para cualquier MT/MO antes de mirar nada más (como en el original).
    m.machine ? 1 : 0,
    (m.accuracy <= 50 && m.accuracy !== 0) || has(LUCK, m.effect) ? 1 : 0,
    m.power >= 90 ? 1 : 0,
    m.pp <= 5 ? 1 : 0,
    m.secondary.some((e) => !e.self && (e.chance ?? 0) > 0) ? 1 : 0,
  ];
};

/**
 * Los puntos de estilo de un participante. En expansion, DisplayTrainerInfoOnCard asigna (`=`) en vez de sumar los
 * puntos de cada movimiento: solo cuenta el último movimiento de su último Pokémon (se respeta tal cual).
 */
export const partyMovePoints = (moves: readonly (readonly string[])[], info: (move: string) => DomeMoveInfo | undefined): number[] => {
  const last = moves[moves.length - 1] ?? [];
  return movePoints(info(last[3] ?? last[last.length - 1] ?? ''));
};
