import type { GameConfig, RouletteRules, SlotMachineRules } from '@pokejs/core';
import type { ExtractContext } from './Extractor';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectDefines, evalExpr, stripComments } from './c/preprocessor';
import { decodeIndexed, encodeRgba, readChunks } from './png';
import { writeBinary } from './io';

type Source = ExtractContext['source'];

/** Cuerpo `{ ... }` del array `name` (hasta el `};` de cierre). */
const arrayBody = (c: string, name: string): string => new RegExp(`\\b${name}\\s*\\[[^\\]]*\\](?:\\s*\\[[^\\]]*\\])?\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(c)?.[1] ?? '';

/** Bloques `{ ... }` de primer nivel de un cuerpo de array. */
const innerBlocks = (body: string): string[] => {
  const out: string[] = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '{') {
      if (depth === 0) start = i + 1;
      depth++;
    } else if (body[i] === '}') {
      depth--;
      if (depth === 0 && start >= 0) out.push(body.slice(start, i));
    }
  }
  return out;
};

/** Los números de un texto. */
const numbers = (text: string): number[] => [...text.matchAll(/-?\d+/g)].map((m) => Number(m[0]));

/** Texto de `static const u8 label[] = _("...")` (los `\n` pasan a saltos de línea). */
const cString = (c: string, label: string): string =>
  (new RegExp(`${label}\\[\\]\\s*=\\s*_\\("((?:[^"\\\\]|\\\\.)*)"\\)`).exec(c)?.[1] ?? '').replace(/\\n|\\p|\\l/g, '\n');

/**
 * Casino: reglas de la tragaperras (slot_machine.c y GetSlotMachineId de field_specials.c)
 * y de la ruleta (roulette.c), leídas de sus tablas.
 */
export const gameCornerRules = (source: Source, warnings: string[]): GameConfig['gameCorner'] => {
  const slot = stripComments(source.read('src/slot_machine.c'));
  const rawSlot = source.read('src/slot_machine.c');
  const defines = collectDefines([slot, source.read('include/constants/slot_machine.h')], new Map(source.defines));
  const num = (expr: string): number => evalExpr(expr.trim(), defines);

  // Símbolos (enum SYMBOL_*) y rodillos.
  const symbolNames = (/enum\s*\{\s*(SYMBOL_[\s\S]*?)\}/.exec(slot)?.[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const symbols = symbolNames.map((s) => s.replace(/^SYMBOL_/, '').toLowerCase());
  const symbolIndex = (name: string): number => symbolNames.indexOf(name.trim());
  const reels = innerBlocks(arrayBody(slot, 'sReelSymbols')).map((b) => b.split(',').map((s) => s.trim()).filter(Boolean).map(symbolIndex));
  const initialPositions = innerBlocks(arrayBody(slot, 'sInitialReelPositions')).map((b) => numbers(b) as unknown as [number, number]);

  // Por suerte de máquina (SLOT_MACHINE_*): [id] = valor.
  const byMachine = (block: string): number[] => {
    const out: number[] = [];
    for (const m of block.matchAll(/\[(SLOT_MACHINE_\w+)\]\s*=\s*(\d+)/g)) out[num(m[1] ?? '')] = Number(m[2]);
    return out;
  };
  const specialDrawOdds: number[][] = [];
  for (const m of arrayBody(slot, 'sSpecialDrawOdds').matchAll(/\[(SLOT_MACHINE_\w+)\]\s*=\s*\{([^}]*)\}/g)) specialDrawOdds[num(m[1] ?? '')] = numbers(m[2] ?? '');

  // Sesgos: bit de cada BIAS_* -> símbolo (sBiasSymbols), orden de sorteo y probabilidades.
  const biasBits = new Map([...slot.matchAll(/#define\s+(BIAS_\w+)\s+\(1 << (\d+)\)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
  const biasSymbols = arrayBody(slot, 'sBiasSymbols').split(',').map((s) => s.trim()).filter(Boolean).map(symbolIndex);
  const order = (name: string): string[] => arrayBody(slot, name).split(',').map((s) => s.trim()).filter(Boolean);
  const specialOdds = innerBlocks(arrayBody(slot, 'sBiasProbabilities_Special')).map(byMachine);
  const regularOdds = innerBlocks(arrayBody(slot, 'sBiasProbabilities_Regular')).map(byMachine);
  const specialKind = (bias: string): 'straight_7' | 'reel_time' | 'mixed_7' => (bias === 'BIAS_REELTIME' ? 'reel_time' : bias === 'BIAS_MIXED_7' ? 'mixed_7' : 'straight_7');
  const specialBiases = order('sBiasesSpecial').map((b, i) => ({ kind: specialKind(b), odds: specialOdds[i] ?? [] }));
  const regularOrder = order('sBiasesRegular');
  const regularBiases = regularOrder.map((b, i) => ({ symbol: biasSymbols[biasBits.get(b) ?? 0] ?? 0, odds: regularOdds[i] ?? [] }));
  // TrySelectBias_Regular: en partida con suerte, `whichBias == n` suma o resta a su probabilidad.
  const luckyGameBiasBonus = [...slot.matchAll(/whichBias == (\d+) && sSlotMachine->luckyGame == TRUE\)\s*\{\s*value ([+-])= (\d+)/g)].map((m) => ({
    symbol: regularBiases[Number(m[1])]?.symbol ?? 0,
    delta: (m[2] === '-' ? -1 : 1) * Number(m[3]),
  }));

  // Combinaciones y premios.
  const matchName = (m: string): string => m.replace(/^MATCH_/, '').toLowerCase();
  const symbolMatch: string[] = [];
  for (const m of arrayBody(slot, 'sSymbolToMatch').matchAll(/\[(SYMBOL_\w+)\]\s*=\s*(MATCH_\w+)/g)) symbolMatch[symbolIndex(m[1] ?? '')] = matchName(m[2] ?? '');
  const payouts: Record<string, number> = {};
  for (const m of arrayBody(slot, 'sSlotPayouts').matchAll(/\[(MATCH_\w+)\]\s*=\s*(\d+)/g)) payouts[matchName(m[1] ?? '')] = Number(m[2]);

  // REEL TIME.
  const rows = (name: string): number[][] => innerBlocks(arrayBody(slot, name)).map(numbers);
  const speedRows = rows('sReelTimeSpeed_Probabilities');
  const lossThresholds = [...(/static u16 ReelTimeSpeed\(void\)\s*\{[\s\S]*?\n\}/.exec(slot)?.[0] ?? '').matchAll(/netCoinLoss >= (\d+)/g)].map((m) => Number(m[1])).sort((a, b) => a - b);

  // Máquinas del Casino (GetSlotMachineId).
  const fs = stripComments(source.read('src/field_specials.c'));
  const getId = /u16 GetSlotMachineId\(void\)\s*\{[\s\S]*?\n\}/.exec(fs)?.[0] ?? '';
  const listIn = (name: string): number[] => (new RegExp(`${name}\\[[^\\]]*\\]\\s*=\\s*\\{([\\s\\S]*?)\\}`).exec(getId)?.[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean).map(num);

  const slots: SlotMachineRules = {
    symbols,
    roles: {
      red7: symbolIndex('SYMBOL_7_RED'),
      blue7: symbolIndex('SYMBOL_7_BLUE'),
      cherry: symbolIndex('SYMBOL_CHERRY'),
      power: symbolIndex('SYMBOL_POWER'),
      replay: symbolIndex('SYMBOL_REPLAY'),
    },
    reels,
    initialPositions,
    specialDrawOdds,
    specialBiases,
    regularBiases,
    luckyGameBiasBonus,
    symbolMatch,
    payouts,
    reelTimeOdds: { normal: rows('sReelTimeProbabilities_NormalGame'), lucky: rows('sReelTimeProbabilities_LuckyGame') },
    reelTimeExplode: numbers(arrayBody(slot, 'sReelTimeExplodeProbability')),
    reelTimeSpeed: {
      lossThresholds,
      half: speedRows.map((r) => r[0] ?? 0),
      quarter: speedRows.map((r) => r[1] ?? 0),
      quarterBoostPerSpin: numbers(arrayBody(slot, 'sQuarterSpeed_ProbabilityBoost')),
    },
    machines: { luck: listIn('sSlotMachineIds'), serviceDayLuck: listIn('sSlotMachineServiceDayIds'), seeds: listIn('sSlotMachineRandomSeeds') },
    maxBet: num('MAX_BET'),
    maxExtraTurns: num('MAX_EXTRA_TURNS'),
    maxPowerBolts: Number(/pikaPowerBolts < (\d+)/.exec(slot)?.[1] ?? 16),
    speeds: { normal: num('REEL_NORMAL_SPEED'), half: num('REEL_HALF_SPEED'), quarter: num('REEL_QUARTER_SPEED') },
    texts: {
      quit: cString(rawSlot, 'sText_QuitTheGame'),
      maxCoins: cString(rawSlot, 'sText_YouveGot9999Coins'),
      noCoins: cString(rawSlot, 'sText_YouveRunOutOfCoins'),
      needCoins: cString(rawSlot, 'sText_YouDontHaveThreeCoins'),
      reelTimeHelp: cString(rawSlot, 'sText_ReelTimeHelp'),
    },
  };
  if (reels.length !== 3 || reels.some((r) => r.length === 0 || r.includes(-1))) warnings.push('Rodillos de la tragaperras incompletos');
  if (slots.machines.luck.length === 0) warnings.push('No se encontraron las máquinas de GetSlotMachineId');

  // Ruleta.
  const rawRoul = source.read('src/roulette.c');
  const roul = stripComments(rawRoul);
  const rdefs = collectDefines([roul], new Map(source.defines));
  const rnum = (expr: string): number => evalExpr(expr.trim(), rdefs);
  const cols = [...roul.matchAll(/#define\s+COL_(\w+)\s+(\d+)\s*$/gm)].map((m) => m[1] ?? '');
  const colorRows = [...roul.matchAll(/#define\s+ROW_(\w+)\s+\(/g)].map((m) => m[1] ?? '');
  const wheel = [...arrayBody(roul, 'sRouletteSlots').matchAll(/\.gridSquare\s*=\s*SQU_([A-Z]+)_(\w+)/g)].map((m) => ({
    color: colorRows.indexOf(m[1] ?? ''),
    poke: cols.indexOf(m[2] ?? ''),
  }));
  const minBets = numbers(arrayBody(roul, 'sTableMinBets'));
  const tables = innerBlocks(arrayBody(roul, 'sRouletteTables')).map((t, i) => {
    const field = (name: string): number => rnum(new RegExp(`\\.${name}\\s*=\\s*([^,\\n]+)`).exec(t)?.[1] ?? '0');
    return {
      minBet: minBets[i] ?? 1,
      specialMinBet: minBets[i + 2] ?? minBets[i] ?? 1,
      randDistanceHigh: field('randDistanceHigh'),
      randDistanceLow: field('randDistanceLow'),
      baseTravel: field('baseTravelDist'),
      ballSpeed: field('ballSpeed'),
      wheelSpeed: field('wheelSpeed'),
    };
  });
  const multipliers = (/u8 multipliers\[\d+\]\s*=\s*\{([^}]*)\}/.exec(roul)?.[1] ?? '').split(',').map((s) => rnum(s));
  const helpers = [...roul.matchAll(/HAS_(\w+)\s+\(1 << (\d+)\)/g)].sort((a, b) => Number(a[2]) - Number(b[2])).map((m) => `SPECIES_${m[1]}`);
  const roulette: RouletteRules = {
    colors: colorRows.map((c) => c.toLowerCase()),
    pokes: cols.map((c) => ({ name: c, species: `SPECIES_${c}` })),
    wheel,
    multipliers,
    ballsPerRound: rnum('BALLS_PER_ROUND'),
    tables,
    helpers: [helpers[0] ?? 'SPECIES_SHROOMISH', helpers[1] ?? 'SPECIES_TAILLOW'],
    texts: {
      minimumWager: cString(rawRoul, 'Roulette_Text_PlayMinimumWagerIsX'),
      notEnoughCoins: cString(rawRoul, 'Roulette_Text_NotEnoughCoins'),
      specialRate: cString(rawRoul, 'Roulette_Text_SpecialRateTable'),
      controls: cString(rawRoul, 'Roulette_Text_ControlsInstruction'),
      hit: cString(rawRoul, 'Roulette_Text_ItsAHit'),
      jackpot: cString(rawRoul, 'Roulette_Text_Jackpot'),
      miss: cString(rawRoul, 'Roulette_Text_NothingDoing'),
      won: cString(rawRoul, 'Roulette_Text_YouveWonXCoins'),
      noCoinsLeft: cString(rawRoul, 'Roulette_Text_NoCoinsLeft'),
      keepPlaying: cString(rawRoul, 'Roulette_Text_KeepPlaying'),
      boardCleared: cString(rawRoul, 'Roulette_Text_BoardWillBeCleared'),
      coinCaseFull: cString(rawRoul, 'Roulette_Text_CoinCaseIsFull'),
    },
  };
  if (wheel.length === 0 || wheel.some((w) => w.color < 0 || w.poke < 0)) warnings.push('Casillas de la ruleta incompletas');
  if (tables.length === 0) warnings.push('No se encontraron las mesas de la ruleta');

  const specialRate = /#define\s+ROULETTE_SPECIAL_RATE\s+\(1 << (\d+)\)/.exec(source.read('include/constants/roulette.h'))?.[1];
  return {
    slots,
    roulette,
    dailySlotsVar: 'VAR_DAILY_SLOTS',
    dailyRouletteVar: 'VAR_DAILY_ROULETTE',
    jackpotStat: 'slot_jackpots',
    specialRateBit: Number(specialRate ?? 7),
    sounds: {
      bet: 'se_shop',
      stop: 'se_contest_place',
      coin: 'se_pin',
      jackpot: 'mus_slots_jackpot',
      win: 'mus_slots_win',
      tooBad: 'mus_too_bad',
      reelTime: 'mus_roulette',
      explosion: 'se_m_explosion',
      ball: 'se_roulette_ball',
      bounce: 'se_ball_bounce_1',
      boo: 'se_boo',
      select: 'se_select',
    },
  };
};

/** PNG indexado del decomp -> RGBA con su propia paleta (o `paletteFrom`) y el índice 0 transparente. */
const toRgba = (file: Buffer, paletteFrom: Buffer = file): { width: number; height: number; rgba: Uint8Array } => {
  const { header, pixels } = decodeIndexed(file);
  const plte = readChunks(paletteFrom).find((c) => c.type === 'PLTE')?.data ?? Buffer.alloc(0);
  const rgba = new Uint8Array(header.width * header.height * 4);
  for (let i = 0; i < header.width * header.height; i++) {
    const v = pixels[i] ?? 0;
    rgba.set([plte[v * 3] ?? 0, plte[v * 3 + 1] ?? 0, plte[v * 3 + 2] ?? 0, v === 0 ? 0 : 255], i * 4);
  }
  return { width: header.width, height: header.height, rgba };
};

/**
 * Gráficos del Casino -> assets/gamecorner/: los símbolos de los rodillos en una tira
 * (32×32 cada uno, en el orden de SYMBOL_*, con la paleta de reel_symbols/1.png) y los
 * iconos de la ruleta (primer fotograma de cada Pokémon del tablero, Shroomish, Taillow y la bola).
 */
export const exportGameCornerAssets = (source: Source, assetsDir: string, gc: NonNullable<GameConfig['gameCorner']>, warnings: string[]): void => {
  const root = source.root;
  const symbolsDir = join(root, 'graphics/slot_machine/reel_symbols');
  const count = gc.slots.symbols.length;
  if (existsSync(symbolsDir)) {
    const pal = readFileSync(join(symbolsDir, '1.png'));
    const strip = new Uint8Array(32 * count * 32 * 4);
    for (let s = 0; s < count; s++) {
      const file = join(symbolsDir, `${s + 1}.png`);
      if (!existsSync(file)) {
        warnings.push(`Falta el símbolo ${s + 1} de la tragaperras`);
        continue;
      }
      const img = toRgba(readFileSync(file), pal);
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const from = (y * img.width + x) * 4;
        strip.set(img.rgba.subarray(from, from + 4), (y * 32 * count + s * 32 + x) * 4);
      }
    }
    writeBinary(join(assetsDir, 'gamecorner', 'symbols.png'), encodeRgba(32 * count, 32, strip));
  } else warnings.push('No están los símbolos de la tragaperras');
  // Ruleta: primer fotograma (16×16) de cada icono.
  const icons = [...gc.roulette.pokes.map((p) => p.name.toLowerCase()), 'shroomish', 'tailow', 'ball'];
  for (const name of icons) {
    const file = join(root, 'graphics/roulette', `${name}.png`);
    if (!existsSync(file)) {
      warnings.push(`Falta graphics/roulette/${name}.png`);
      continue;
    }
    const img = toRgba(readFileSync(file));
    const size = Math.min(img.width, img.height);
    const frame = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) frame.set(img.rgba.subarray(y * img.width * 4, y * img.width * 4 + size * 4), y * size * 4);
    writeBinary(join(assetsDir, 'gamecorner', `${name === 'tailow' ? 'taillow' : name}.png`), encodeRgba(size, size, frame));
  }
};
