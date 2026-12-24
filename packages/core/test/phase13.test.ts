import { TEST_BASE_CONFIG } from './emeraldConfig';
import { describe, expect, it } from 'vitest';
import {
  RouletteGame,
  ScriptEngine,
  SeededRandom,
  SlotMachineGame,
  defaultWallpaper,
  friendsWallpaperId,
  lineMatch,
  slotMachineLuck,
  waldaPhraseInput,
  waldaWallpaper,
  wallpaperName,
  type GameConfig,
  type PlayerState,
  type RandomSource,
  type RouletteRules,
  type ScriptData,
  type ScriptEffect,
  type ScriptRun,
  type SlotMachineRules,
  type WallpaperRules,
} from '../src';
import { makePlayer } from './helpers';
import { waldaPhraseFor } from './waldaInverse';

// ---------------------------------------------------------------- datos de prueba (propios)

/** Símbolos: 0 y 1 los sietes, 2 cereza, 3 rayo, 4 repetición, 5 y 6 normales. */
const SYMBOLS = ['seven_a', 'seven_b', 'cherry', 'bolt', 'again', 'leaf', 'fish'];
const REEL = [0, 2, 5, 4, 3, 6, 1, 6, 2, 3, 4, 5, 0, 3, 6, 4, 5, 1, 3, 6, 4];
const SLOTS: SlotMachineRules = {
  symbols: SYMBOLS,
  roles: { red7: 0, blue7: 1, cherry: 2, power: 3, replay: 4 },
  reels: [REEL, [...REEL].reverse(), REEL.map((s, i) => REEL[(i + 7) % REEL.length] ?? s)],
  initialPositions: [[0, 6], [0, 10], [0, 2]],
  specialDrawOdds: [[1, 1, 12], [3, 3, 16]],
  specialBiases: [
    { kind: 'straight_7', odds: [25, 50] },
    { kind: 'reel_time', odds: [25, 35] },
    { kind: 'mixed_7', odds: [25, 30] },
  ],
  regularBiases: [
    { symbol: 3, odds: [20, 25] },
    { symbol: 5, odds: [12, 22] },
    { symbol: 2, odds: [25, 15] },
    { symbol: 4, odds: [40, 40] },
  ],
  luckyGameBiasBonus: [{ symbol: 3, delta: 10 }, { symbol: 4, delta: -10 }],
  symbolMatch: ['red_7', 'blue_7', 'cherry', 'power', 'replay', 'leaf', 'fish'],
  payouts: { cherry: 2, topbot_cherry: 4, replay: 0, leaf: 6, fish: 12, power: 3, mixed_7: 90, red_7: 300, blue_7: 300 },
  reelTimeOdds: {
    normal: Array.from({ length: 6 }, (_, spins) => Array.from({ length: 17 }, () => (spins === 0 ? 0 : 255))),
    lucky: Array.from({ length: 6 }, () => Array.from({ length: 17 }, () => 0)),
  },
  reelTimeExplode: [128, 175, 200, 225, 256],
  reelTimeSpeed: { lossThresholds: [150, 200, 250, 300], half: [10, 10, 10, 10, 10], quarter: [5, 10, 15, 25, 35], quarterBoostPerSpin: [0, 5, 10, 15, 20] },
  machines: { luck: [0, 1, 0, 1], serviceDayLuck: [1, 1, 1, 1], seeds: [3, 1, 2, 0] },
  maxBet: 3,
  maxExtraTurns: 4,
  maxPowerBolts: 16,
  speeds: { normal: 8, half: 4, quarter: 2 },
  texts: { quit: 'Q', maxCoins: 'M', noCoins: 'N', needCoins: 'T', reelTimeHelp: 'H' },
};

/** Azar que devuelve siempre lo mismo (o una lista y luego ese valor). */
const fixedRandom = (value: number, first: readonly number[] = []): RandomSource => {
  const queue = [...first];
  const next = (max: number) => Math.min(max - 1, queue.length > 0 ? (queue.shift() ?? value) : value);
  return { nextInt: next, range: (min) => min, chance: () => false, nextUint32: () => 0 };
};

const ROULETTE: RouletteRules = {
  colors: ['red', 'blue', 'green'],
  pokes: [{ name: 'A', species: 'SPECIES_A' }, { name: 'B', species: 'SPECIES_B' }, { name: 'C', species: 'SPECIES_C' }, { name: 'D', species: 'SPECIES_D' }],
  wheel: Array.from({ length: 12 }, (_, i) => ({ color: i % 3, poke: i % 4 })),
  multipliers: [0, 3, 4, 6, 12],
  ballsPerRound: 6,
  tables: [
    { minBet: 1, specialMinBet: 1, randDistanceHigh: 60, randDistanceLow: 30, baseTravel: 360, ballSpeed: 10, wheelSpeed: 1 },
    { minBet: 3, specialMinBet: 6, randDistanceHigh: 30, randDistanceLow: 15, baseTravel: 270, ballSpeed: 10, wheelSpeed: 1 },
  ],
  helpers: ['SPECIES_HELPER_A', 'SPECIES_HELPER_B'],
  texts: { minimumWager: '', notEnoughCoins: '', specialRate: '', controls: '', hit: '', jackpot: '', miss: '', won: '', noCoinsLeft: '', keepPlaying: '', boardCleared: '', coinCaseFull: '' },
};

const WALLPAPERS: WallpaperRules = {
  sets: [{ name: 'SET 1', wallpapers: ['W0', 'W1'] }, { name: 'SET 2', wallpapers: ['W2', 'W3', 'W4'] }],
  friendsName: 'PALS',
  walda: { letters: 'BCDFGHJKLMNPQRSTVWZbcdfghjkmnpqs', length: 15, defaultPhrase: 'HELLO!' },
};

// ---------------------------------------------------------------- tragaperras

describe('Fase 13: tragaperras', () => {
  it('líneas: tres iguales, 7 mezclado (dos de un color y el otro) y cereza en el primer rodillo', () => {
    expect(lineMatch(SLOTS, 5, 5, 5)).toBe('leaf');
    expect(lineMatch(SLOTS, 0, 0, 1)).toBe('mixed_7');
    expect(lineMatch(SLOTS, 1, 1, 0)).toBe('mixed_7');
    expect(lineMatch(SLOTS, 0, 1, 0)).toBeNull();
    expect(lineMatch(SLOTS, 2, 6, 5)).toBe('cherry');
    expect(lineMatch(SLOTS, 6, 2, 2)).toBeNull();
  });

  it('suerte de la máquina: semilla + tendencia de Dewford; el día de servicio usa otra tabla', () => {
    expect(slotMachineLuck(SLOTS, 0, null, false)).toBe(SLOTS.machines.luck[3]);
    expect(slotMachineLuck(SLOTS, 0, { trendiness: 1, rand: 0 }, false)).toBe(SLOTS.machines.luck[0]);
    expect(slotMachineLuck(SLOTS, 2, null, true)).toBe(1);
  });

  it('apuestas: ficha a ficha hasta 3, el máximo de golpe y levantarse devuelve lo apostado', () => {
    const game = new SlotMachineGame(SLOTS, 0, 2, 9999, fixedRandom(0));
    expect(game.addCoin()).toBe(true);
    expect(game.betMax()).toBe(false);
    expect(game.bet).toBe(1);
    game.quit();
    expect(game.coins).toBe(2);
    expect(game.bet).toBe(0);
    let threw = false;
    try {
      game.startSpin();
    } catch {
      threw = true;
    }
    expect(threw).toBe(true);
  });

  it('sin sesgo la máquina no deja premio en ninguna línea apostada', () => {
    // 255: nunca sale ningún sesgo (todas las probabilidades son menores).
    for (let start = 0; start < 21; start++) {
      const game = new SlotMachineGame(SLOTS, 0, 100, 9999, fixedRandom(255, [0]));
      game.betMax();
      game.startSpin();
      for (let r = 0; r < 3; r++) game.stopReel(r, (start + r * 5) % 21);
      const result = game.settle();
      expect(result.matches).toEqual([]);
      expect(game.coins).toBe(97);
    }
  });

  it('con sesgo hacia un símbolo la máquina gira hasta 4 casillas para que salga en la línea', () => {
    // 0 en todo: hay sorteo especial y sale el primero (siete rectos), que persiste hasta que salen.
    const game = new SlotMachineGame(SLOTS, 1, 100, 9999, fixedRandom(0));
    game.betMax();
    game.startSpin();
    expect(game.sevens).toBe('straight');
    let lined = false;
    for (let r = 0; r < 3; r++) {
      const stop = game.stopReel(r, 9);
      expect(stop.extraTurns <= (r === 2 ? 21 : 4)).toBe(true);
    }
    const result = game.settle();
    lined = result.bonus !== null;
    if (lined) {
      expect(result.payout >= 90).toBe(true);
      expect(game.sevens).toBeNull();
    } else expect(game.sevens).toBe('straight');
  });

  it('premios: se suman las fichas (con tope), la repetición conserva la apuesta y el rayo suma', () => {
    const game = new SlotMachineGame(SLOTS, 0, 10, 12, fixedRandom(255, [0]));
    game.betMax();
    game.startSpin();
    // Se fuerza la posición final (en REEL TIME no hay vueltas extra): tres rayos en el centro.
    game.reelTimeLeft = 1;
    const boltAt = REEL.indexOf(3);
    const reel2 = SLOTS.reels[1]!.indexOf(3);
    const reel3 = SLOTS.reels[2]!.indexOf(3);
    game.stopReel(0, boltAt - 2);
    game.stopReel(1, reel2 - 2);
    game.stopReel(2, reel3 - 2);
    const result = game.settle();
    expect(result.matches).toContain('power');
    expect(game.powerBolts).toBe(1);
    expect(game.coins).toBe(Math.min(12, 7 + result.payout));
    expect(game.reelTimeLeft).toBe(0);
  });

  it('REEL TIME: da tiradas, gasta los rayos y en ellas el rodillo para donde se pulsa', () => {
    // Fuerza el sorteo especial (0) y que elija el segundo (REEL TIME): 0, 255, 0.
    const game = new SlotMachineGame(SLOTS, 0, 100, 9999, fixedRandom(255, [0, 0, 255, 0, 255, 255, 255, 255, 255, 0]));
    game.powerBolts = 5;
    game.betMax();
    const start = game.startSpin();
    expect(start.reelTime).not.toBeNull();
    expect((start.reelTime?.spins ?? 0) > 0).toBe(true);
    expect(game.powerBolts).toBe(0);
    const stop = game.stopReel(0, 3);
    expect(stop).toEqual({ extraTurns: 0, position: 3 });
  });
});

// ---------------------------------------------------------------- ruleta

describe('Fase 13: ruleta', () => {
  it('multiplicadores: columna 4/6/12, fila 3/4/6/12 y casilla 12; agotadas = 0', () => {
    const game = new RouletteGame(ROULETTE, 0, false, 50, 9999, 0, new SeededRandom(1));
    expect(game.multiplier({ kind: 'poke', poke: 0 })).toBe(4);
    expect(game.multiplier({ kind: 'color', color: 0 })).toBe(3);
    expect(game.multiplier({ kind: 'square', color: 0, poke: 0 })).toBe(12);
  });

  it('la mesa cobra la apuesta mínima (la especial en día de servicio) y paga apuesta × multiplicador', () => {
    expect(new RouletteGame(ROULETTE, 1, true, 50, 9999, 0, new SeededRandom(1)).minBet).toBe(6);
    const game = new RouletteGame(ROULETTE, 1, false, 50, 9999, 0, new SeededRandom(7));
    const sel = { kind: 'color', color: 0 } as const;
    const result = game.throwBall(sel, 0, 12);
    expect(game.hitSlots.has(result.slot)).toBe(true);
    expect(result.won).toBe(game.inSelection(result.slot, sel));
    expect(game.coins).toBe(47 + (result.won ? 9 : 0));
  });

  it('seis bolas por ronda sin repetir casilla; luego se limpia el tablero', () => {
    const game = new RouletteGame(ROULETTE, 0, false, 100, 9999, 3, new SeededRandom(3));
    const seen = new Set<number>();
    for (let i = 0; i < 6; i++) {
      const poke = [0, 1, 2, 3].find((p) => !game.isSpent({ kind: 'poke', poke: p })) ?? 0;
      const r = game.throwBall({ kind: 'poke', poke }, i * 37, 9);
      expect(seen.has(r.slot)).toBe(false);
      seen.add(r.slot);
    }
    expect(game.roundOver).toBe(true);
    game.clearBoard();
    expect(game.hitSlots.size).toBe(0);
    expect(game.multiplier({ kind: 'poke', poke: 0 })).toBe(4);
  });
});

// ---------------------------------------------------------------- fondos y Walda

describe('Fase 13: fondos de las cajas y la frase de Walda', () => {
  it('fondos: por defecto el de su número, nombres y el de Walda al final', () => {
    expect(defaultWallpaper(WALLPAPERS, 6)).toBe(1);
    expect(wallpaperName(WALLPAPERS, 3)).toBe('W3');
    expect(friendsWallpaperId(WALLPAPERS)).toBe(5);
    expect(wallpaperName(WALLPAPERS, 5)).toBe('PALS');
  });

  it('solo hace reír a Walda una frase de 15 letras válidas que cuadre con el ID del jugador', () => {
    const phrase = waldaPhraseFor(WALLPAPERS.walda.letters, 15, 54321, 0x7fff, 0x1f, 5, 1);
    expect(waldaWallpaper(WALLPAPERS.walda, phrase, 54321)).toEqual({ colors: [0x7fff, 0x1f], iconId: 5, patternId: 1 });
    expect(waldaWallpaper(WALLPAPERS.walda, phrase, 54322)).toBeNull();
    expect(waldaWallpaper(WALLPAPERS.walda, 'PEEKABOO!', 54321)).toBeNull();
    expect(waldaWallpaper(WALLPAPERS.walda, 'AAAAAAAAAAAAAAA', 54321)).toBeNull();
    expect(waldaPhraseInput('X', '')).toBe(2);
    expect(waldaPhraseInput('X', 'X')).toBe(1);
    expect(waldaPhraseInput('X', 'Y')).toBe(0);
  });
});

// ---------------------------------------------------------------- scripts del casino y demás specials

const SCRIPTS: ScriptData = {
  labels: {
    T_Slot: { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_0x8004', 1] }, { op: 'specialvar', args: ['VAR_RESULT', 'GetSlotMachineId'] }, { op: 'playslotmachine', args: ['VAR_RESULT'] }, { op: 'end', args: [] }] },
    T_Roulette: { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_0x8004', 129] }, { op: 'special', args: ['PlayRoulette'] }, { op: 'end', args: [] }] },
    T_News: { kind: 'script', commands: [{ op: 'getpokenewsactive', args: [2] }, { op: 'end', args: [] }] },
    T_Tm: { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_0x8004', 'ITEM_TM_TEST'] }, { op: 'special', args: ['BufferTMHMMoveName'] }, { op: 'end', args: [] }] },
    T_Coins: {
      kind: 'script',
      commands: [
        { op: 'addcoins', args: [500] },
        { op: 'removecoins', args: [120] },
        { op: 'checkcoins', args: ['VAR_TEMP_1'] },
        { op: 'end', args: [] },
      ],
    },
    T_Flags: { kind: 'script', commands: [{ op: 'special', args: ['SetTestFlag'] }, { op: 'specialvar', args: ['VAR_RESULT', 'CheckTestFlag'] }, { op: 'end', args: [] }] },
    T_Clear: { kind: 'script', commands: [{ op: 'special', args: ['ClearTestFlag'] }, { op: 'specialvar', args: ['VAR_RESULT', 'CheckTestFlag'] }, { op: 'end', args: [] }] },
    T_Scroll: { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_0x8004', 3] }, { op: 'special', args: ['ShowScrollableMultichoice'] }, { op: 'end', args: [] }] },
    T_Powder: {
      kind: 'script',
      commands: [
        { op: 'setvar', args: ['VAR_0x8004', 80] },
        { op: 'specialvar', args: ['VAR_RESULT', 'HasEnoughBerryPowder'] },
        { op: 'special', args: ['TakeBerryPowder'] },
        { op: 'end', args: [] },
      ],
    },
    T_Walda: {
      kind: 'script',
      commands: [
        { op: 'specialvar', args: ['VAR_RESULT', 'TryBufferWaldaPhrase'] },
        { op: 'copyvar', args: ['VAR_TEMP_2', 'VAR_RESULT'] },
        { op: 'specialvar', args: ['VAR_RESULT', 'TryGetWallpaperWithWaldaPhrase'] },
        { op: 'end', args: [] },
      ],
    },
  },
  mapScripts: {},
  constants: { ITEM_TM_TEST: 700 },
};

const CONFIG: GameConfig = {
  ...TEST_BASE_CONFIG,
  maxCoins: 9999,
  wallpapers: WALLPAPERS,
  gameCorner: {
    slots: SLOTS,
    roulette: ROULETTE,
    dailySlotsVar: 'VAR_DAILY_SLOTS',
    dailyRouletteVar: 'VAR_DAILY_ROULETTE',
    jackpotStat: 'slot_jackpots',
    specialRateBit: 7,
    sounds: { bet: '', stop: '', coin: '', jackpot: '', win: '', tooBad: '', reelTime: '', explosion: '', ball: '', bounce: '', boo: '', select: '' },
  },
  specials: {
    ...TEST_BASE_CONFIG.specials,
    flagSpecials: {
      SetTestFlag: { flag: 'FLAG_TEST', action: 'set' },
      ClearTestFlag: { flag: 'FLAG_TEST', action: 'clear' },
      CheckTestFlag: { flag: 'FLAG_TEST', action: 'check' },
    },
    scrollableMultichoices: { '3': ['ONE', 'TWO', 'EXIT'] },
  },
};

const engine = new ScriptEngine(SCRIPTS, CONFIG);

/** Ejecuta un script hasta el primer efecto (o el final). */
const runScript = (label: string, player: PlayerState): { effect: ScriptEffect | null; player: PlayerState; run: ScriptRun } => {
  const step = engine.next(engine.start(label), {
    player,
    speciesName: (s) => s,
    tmMoveName: (id) => (id === 'tm_test' ? 'Test Beam' : null),
  });
  return { effect: step.effect, player: step.player, run: step.run };
};

describe('Fase 13: scripts del casino y specials sin fase', () => {
  const base = makePlayer({ x: 1, y: 1 }, 'down');

  it('tragaperras: GetSlotMachineId da la suerte de la máquina y playslotmachine abre la partida', () => {
    const { effect } = runScript('T_Slot', base);
    expect(effect).toEqual({ kind: 'slot_machine', machine: slotMachineLuck(SLOTS, 1, null, false) });
  });

  it('ruleta: mesa por el bit 0 y tarifa especial por el bit 7; sin noticias de la TV', () => {
    expect(runScript('T_Roulette', base).effect).toEqual({ kind: 'roulette', table: 1, specialRate: true });
    const news = runScript('T_News', base);
    expect(news.run.temps['VAR_RESULT']).toBe(0);
  });

  it('BufferTMHMMoveName: el movimiento de la MT en STR_VAR_2', () => {
    const { run } = runScript('T_Tm', base);
    expect(run.strVars[1]).toBe('Test Beam');
    expect(run.temps['VAR_RESULT']).toBe(1);
  });

  it('fichas: añadir, quitar y consultar', () => {
    const { player, run } = runScript('T_Coins', base);
    expect(player.data.coins).toBe(380);
    expect(run.temps['VAR_TEMP_1']).toBe(380);
  });

  it('specials de flag (Casa Trampa, llaves del Barco Abandonado): poner, quitar y mirar', () => {
    const set = runScript('T_Flags', base);
    expect(set.player.hasFlag('FLAG_TEST')).toBe(true);
    expect(set.run.temps['VAR_RESULT']).toBe(1);
    const cleared = runScript('T_Clear', set.player);
    expect(cleared.player.hasFlag('FLAG_TEST')).toBe(false);
    expect(cleared.run.temps['VAR_RESULT']).toBe(0);
  });

  it('ShowScrollableMultichoice: la lista de VAR_0x8004 como menú', () => {
    expect(runScript('T_Scroll', base).effect).toEqual({ kind: 'multichoice', options: ['ONE', 'TWO', 'EXIT'], cancellable: true, initial: 'keep', scrollMenu: 3 });
  });

  it('polvo de bayas: ¿hay bastante? y se gasta', () => {
    const { player, run } = runScript('T_Powder', base.with({ berryPowder: 100 }));
    expect(run.temps['VAR_RESULT']).toBe(1);
    expect(player.data.berryPowder).toBe(20);
  });

  it('Walda: sin frase no hay nada que repetir; con una buena frase se desbloquea su fondo', () => {
    const phrase = waldaPhraseFor(WALLPAPERS.walda.letters, 15, base.data.trainerId);
    const none = runScript('T_Walda', base);
    expect(none.run.temps['VAR_TEMP_2']).toBe(0);
    expect(none.player.data.walda?.unlocked).toBe(false);
    const good = runScript('T_Walda', base.with({ walda: { phrase, colors: [0, 0], iconId: 0, patternId: 0, unlocked: false } }));
    expect(good.run.temps['VAR_TEMP_2']).toBe(1);
    expect(good.run.strVars[0]).toBe(phrase);
    expect(good.run.temps['VAR_RESULT']).toBe(1);
    expect(good.player.data.walda?.unlocked).toBe(true);
  });
});
