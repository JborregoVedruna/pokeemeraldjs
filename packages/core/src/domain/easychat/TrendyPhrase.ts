import type { RandomSource } from '../services/RandomSource';
import type { EasyChatWord } from './EasyChat';

/**
 * Frase de moda (en Esmeralda, la de Dewford: dewford_trend.c): dos palabras del sistema de frases y lo "de
 * moda" que están. Se guardan 5, de la más a la menos de moda; la primera es la actual. Los grupos de
 * palabras, las flags y qué `special` hace cada acción llegan en `GameConfig.easyChat.trendyPhrase`.
 */
export interface TrendyPhrase {
  readonly words: readonly [EasyChatWord, EasyChatWord];
  readonly trendiness: number;
  readonly maxTrendiness: number;
  readonly gainingTrendiness: boolean;
  readonly rand: number;
}

export const SAVED_TRENDS_COUNT = 5;

/** Lo que los scripts pueden pedir de la frase de moda (cada juego asocia sus `special` a estas acciones). */
export type TrendyPhraseAction = 'buffer_phrase' | 'is_boring' | 'phrase_variant' | 'random_word';

/** SeedTrendRng: máximo entre 30 y 127 (con más probabilidad bajo) y valor actual por debajo. */
const seed = (random: RandomSource): Pick<TrendyPhrase, 'trendiness' | 'maxTrendiness' | 'rand'> => {
  let r = random.nextInt(98);
  if (r > 50) {
    r = random.nextInt(98);
    if (r > 80) r = random.nextInt(98);
  }
  return { maxTrendiness: r + 30, trendiness: random.nextInt(r + 1) + 30, rand: random.nextInt(65536) };
};

/** CompareTrends (modo normal): ¿está `a` más de moda que `b`? En empate decide el azar. */
const trendier = (a: TrendyPhrase, b: TrendyPhrase, random: RandomSource): boolean => {
  if (a.trendiness !== b.trendiness) return a.trendiness > b.trendiness;
  if (a.maxTrendiness !== b.maxTrendiness) return a.maxTrendiness > b.maxTrendiness;
  return random.nextInt(2) === 1;
};

/** Ordena las frases de moda de más a menos popular (SortTrends); los empates se deciden al azar. */
const sortTrends = (trends: readonly TrendyPhrase[], random: RandomSource): TrendyPhrase[] => {
  const out = [...trends];
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      if (trendier(out[j] as TrendyPhrase, out[i] as TrendyPhrase, random)) [out[i], out[j]] = [out[j] as TrendyPhrase, out[i] as TrendyPhrase];
    }
  }
  return out;
};

/** InitDewfordTrend: cinco frases al azar (primera palabra de un grupo y segunda de otro). */
export const initTrendyPhrases = (
  random: RandomSource,
  pick: { readonly first: readonly EasyChatWord[]; readonly second: readonly (readonly EasyChatWord[])[] },
): TrendyPhrase[] => {
  const any = (words: readonly EasyChatWord[]): EasyChatWord => words[random.nextInt(Math.max(1, words.length))] ?? 0;
  const trends = Array.from({ length: SAVED_TRENDS_COUNT }, (): TrendyPhrase => {
    const first = any(pick.first);
    const second = any(pick.second[random.nextInt(Math.max(1, pick.second.length))] ?? []);
    return { words: [first, second], gainingTrendiness: random.nextInt(2) === 1, ...seed(random) };
  });
  return sortTrends(trends, random);
};

/** UpdateDewfordTrendPerDay: cada día suben o bajan; al llegar al máximo se vuelven aburridas. */
export const updateTrendyPhrasesPerDay = (trends: readonly TrendyPhrase[], days: number, random: RandomSource): TrendyPhrase[] => {
  if (days <= 0) return [...trends];
  const clockRand = days * 5;
  const updated = trends.map((trend): TrendyPhrase => {
    let t = { ...trend };
    let rand = clockRand;
    if (!t.gainingTrendiness) {
      if (t.trendiness >= rand) {
        t.trendiness -= rand;
        if (t.trendiness === 0) t.gainingTrendiness = true;
        return t;
      }
      rand -= t.trendiness;
      t = { ...t, trendiness: 0, gainingTrendiness: true };
    }
    const trendiness = t.trendiness + rand;
    if (trendiness > t.maxTrendiness) {
      const rest = trendiness % t.maxTrendiness;
      const gaining = (Math.floor(trendiness / t.maxTrendiness) ^ 1) === 1;
      return { ...t, gainingTrendiness: gaining, trendiness: gaining ? rest : t.maxTrendiness - rest };
    }
    return { ...t, trendiness, gainingTrendiness: trendiness !== t.maxTrendiness };
  });
  return sortTrends(updated, random);
};

/**
 * TrySetTrendyPhrase: guarda la frase propuesta y devuelve si pasa a ser la de moda.
 * La primera vez (sin flag) se acepta sin más.
 */
export const trySetTrendyPhrase = (
  trends: readonly TrendyPhrase[],
  phrase: readonly [EasyChatWord, EasyChatWord],
  firstChange: boolean,
  random: RandomSource,
): { trends: TrendyPhrase[]; accepted: boolean } => {
  const same = (t: TrendyPhrase) => t.words[0] === phrase[0] && t.words[1] === phrase[1];
  if (trends.some(same)) return { trends: [...trends], accepted: false };
  if (firstChange) {
    const [head, ...rest] = trends;
    return { trends: head ? [{ ...head, words: phrase }, ...rest] : [], accepted: true };
  }
  const fresh: TrendyPhrase = { words: phrase, gainingTrendiness: true, ...seed(random) };
  const out = [...trends];
  for (let i = 0; i < out.length; i++) {
    if (trendier(fresh, out[i] as TrendyPhrase, random)) {
      out.splice(i, 0, fresh);
      out.length = SAVED_TRENDS_COUNT;
      return { trends: out, accepted: i === 0 };
    }
  }
  out[SAVED_TRENDS_COUNT - 1] = fresh;
  return { trends: out, accepted: false };
};

/** IsTrendyPhraseBoring: la actual ya no gana y la siguiente sí y la alcanza. */
export const isTrendyPhraseBoring = (trends: readonly TrendyPhrase[]): boolean => {
  const [a, b] = trends;
  if (!a || !b) return false;
  return a.trendiness - b.trendiness <= 1 && !a.gainingTrendiness && b.gainingTrendiness;
};

/**
 * Número de 0 a 7 que sale de la frase actual (suma de sus dos palabras); en Esmeralda elige el título del
 * cuadro del Salón de Dewford (GetDewfordHallPaintingNameIndex).
 */
export const trendyPhraseVariant = (trends: readonly TrendyPhrase[]): number => {
  const a = trends[0];
  return a ? (a.words[0] + a.words[1]) & 7 : 0;
};
