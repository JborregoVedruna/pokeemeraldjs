import type { PlayerState } from '../player/PlayerState';
import type { RandomSource } from '../services/RandomSource';

/** Algo que se compra con lo ahorrado. */
export interface SavingsGift {
  readonly item: string;
  readonly quantity: number;
  /** Lo que sale de los ahorros. */
  readonly cost: number;
}

/** Quien guarda parte de lo que se gana combatiendo y, de vez en cuando, compra algo con ello. */
export interface SavingsConfig {
  /** La bandera de que está guardando. */
  readonly active: string;
  /** La variable con lo ahorrado, y hasta cuánto. */
  readonly balance: string;
  readonly max: number;
  /** Se guarda una parte de cada tantas (4, la cuarta parte). */
  readonly share: number;
  /** Lo que se compra una sola vez, por orden, al llegar a cada cantidad. */
  readonly once: readonly (SavingsGift & { readonly at: number })[];
  /** Lo que se compra, uno al azar, cada vez que se pasa de un múltiplo de `every`. */
  readonly repeated?: { readonly every: number; readonly gifts: readonly SavingsGift[] };
  /** La variable que recuerda, bit a bit, lo que ya se ha comprado de `once`. */
  readonly bought: string;
  /** Las variables de lo comprado y sin recoger: cada una, el número del regalo más uno (0, vacía). */
  readonly waiting: readonly string[];
  /** La bandera que se pone al comprar algo, para que se avise. */
  readonly notice?: string;
}

/** Los regalos con su número: primero los de una vez y detrás los que se repiten. */
const allGifts = (config: SavingsConfig): readonly SavingsGift[] => [...config.once, ...(config.repeated?.gifts ?? [])];

/** ¿No cabe otro regalo sin recoger? */
const full = (player: PlayerState, config: SavingsConfig): boolean => config.waiting.every((v) => player.getVar(v) !== 0);

/** ¿Se guardará parte del premio del próximo combate? Con el bote lleno, no. */
export const isSaving = (player: PlayerState, config: SavingsConfig | undefined): config is SavingsConfig =>
  config !== undefined && player.hasFlag(config.active) && player.getVar(config.balance) < config.max;

/** Compra el regalo con ese número: lo deja en el primer hueco y paga lo que cuesta. */
const buy = (player: PlayerState, config: SavingsConfig, number: number): PlayerState => {
  const gift = allGifts(config)[number];
  const slot = config.waiting.find((v) => player.getVar(v) === 0);
  if (!gift || !slot) return player;
  return player.setVar(slot, number + 1).setVar(config.balance, Math.max(0, player.getVar(config.balance) - gift.cost));
};

/**
 * Gasta los ahorros (MomGift_TryEnqueueGiftOnBalanceChange).
 * @param before Lo que había antes de meter lo último.
 */
const goShopping = (player: PlayerState, config: SavingsConfig, before: number, random: RandomSource): PlayerState => {
  // Con todos los huecos llenos no se compra nada.
  if (full(player, config)) return player;
  const saved = player.getVar(config.balance);
  let next = player;
  // Primero lo que se compra una sola vez, por orden y mientras llegue el dinero.
  for (const [i, gift] of config.once.entries()) {
    const bit = 1 << i;
    if (next.getVar(config.bought) & bit) continue;
    if (next.getVar(config.balance) < gift.at || full(next, config)) break;
    next = buy(next.setVar(config.bought, next.getVar(config.bought) | bit), config, i);
  }
  // Si no tocaba nada de eso, al pasar de un múltiplo se compra uno al azar de los demás.
  const { repeated } = config;
  if (next === player && repeated && repeated.gifts.length > 0 && Math.floor(saved / repeated.every) > Math.floor(before / repeated.every)) {
    next = buy(next, config, config.once.length + random.nextInt(repeated.gifts.length));
  }
  // Y se avisa de que hay algo que recoger.
  return next === player || !config.notice ? next : next.setFlag(config.notice);
};

/**
 * Al acabar un combate, guarda parte de lo ganado (FieldSystem_DepositBattleMoneyToMomsSavings).
 * @param earned Lo que se ha ganado; si se ha perdido, negativo, y entonces no se guarda nada.
 */
export const saveWinnings = (player: PlayerState, config: SavingsConfig | undefined, earned: number, random: RandomSource): PlayerState => {
  if (!config || !player.hasFlag(config.active)) return player;
  const before = player.getVar(config.balance);
  // La parte que toca, sin pasarse del máximo.
  const share = Math.min(Math.max(0, Math.floor(earned / config.share)), config.max - before);
  const paid = share > 0 ? player.with({ money: player.data.money - share }).setVar(config.balance, before + share) : player;
  return goShopping(paid, config, before, random);
};

/** Lo máximo que se puede meter (o sacar) de una vez: lo que hay donde sale y lo que cabe donde entra. */
export const savingsLimit = (player: PlayerState, config: SavingsConfig, withdraw: boolean): number => {
  const [from, to] = withdraw ? [player.getVar(config.balance), player.data.money] : [player.data.money, player.getVar(config.balance)];
  return Math.max(0, Math.min(from, config.max - to));
};

/** Mete dinero en los ahorros, o lo saca. */
export const moveSavings = (player: PlayerState, config: SavingsConfig, amount: number, withdraw: boolean): PlayerState => {
  const moved = Math.min(Math.max(0, amount), savingsLimit(player, config, withdraw)) * (withdraw ? -1 : 1);
  return player.with({ money: player.data.money - moved }).setVar(config.balance, player.getVar(config.balance) + moved);
};

/** El primer regalo sin recoger, si hay alguno. */
export const waitingGift = (player: PlayerState, config: SavingsConfig): SavingsGift | null => allGifts(config)[player.getVar(config.waiting[0] ?? '') - 1] ?? null;

/** Se recoge el primero, y los demás avanzan un hueco. */
export const collectGift = (player: PlayerState, config: SavingsConfig): PlayerState =>
  config.waiting.reduce((next, slot, i) => next.setVar(slot, player.getVar(config.waiting[i + 1] ?? '')), player);
