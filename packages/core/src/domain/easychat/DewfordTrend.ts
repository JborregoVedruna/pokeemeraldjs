import type { RandomSource } from '../services/RandomSource';
import type { EasyChatWord } from './EasyChat';

/**
 * Frase de moda de Dewford (dewford_trend.c): dos palabras del sistema de frases y
 * lo "de moda" que están. Se guardan 5, de la más a la menos de moda; la primera es
 * la actual.
 */
export interface DewfordTrend {
  readonly words: readonly [EasyChatWord, EasyChatWord];
  readonly trendiness: number;
  readonly maxTrendiness: number;
  readonly gainingTrendiness: boolean;
  readonly rand: number;
}

export const SAVED_TRENDS_COUNT = 5;

/** SeedTrendRng: máximo entre 30 y 127 (con más probabilidad bajo) y valor actual por debajo. */
const seed = (random: RandomSource): Pick<DewfordTrend, 'trendiness' | 'maxTrendiness' | 'rand'> => {
  let r = random.nextInt(98);
  if (r > 50) {
    r = random.nextInt(98);
    if (r > 80) r = random.nextInt(98);
  }
  return { maxTrendiness: r + 30, trendiness: random.nextInt(r + 1) + 30, rand: random.nextInt(65536) };
};

/** CompareTrends (modo normal): ¿está `a` más de moda que `b`? En empate decide el azar. */
const trendier = (a: DewfordTrend, b: DewfordTrend, random: RandomSource): boolean => {
  if (a.trendiness !== b.trendiness) return a.trendiness > b.trendiness;
  if (a.maxTrendiness !== b.maxTrendiness) return a.maxTrendiness > b.maxTrendiness;
  return random.nextInt(2) === 1;
};

const sortTrends = (trends: readonly DewfordTrend[], random: RandomSource): DewfordTrend[] => {
  const out = [...trends];
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      if (trendier(out[j] as DewfordTrend, out[i] as DewfordTrend, random)) [out[i], out[j]] = [out[j] as DewfordTrend, out[i] as DewfordTrend];
    }
  }
  return out;
};

/** InitDewfordTrend: cinco frases al azar (estado + estilo de vida o afición). */
export const initDewfordTrends = (
  random: RandomSource,
  pick: { readonly first: readonly EasyChatWord[]; readonly second: readonly (readonly EasyChatWord[])[] },
): DewfordTrend[] => {
  const any = (words: readonly EasyChatWord[]): EasyChatWord => words[random.nextInt(Math.max(1, words.length))] ?? 0;
  const trends = Array.from({ length: SAVED_TRENDS_COUNT }, (): DewfordTrend => {
    const first = any(pick.first);
    const second = any(pick.second[random.nextInt(Math.max(1, pick.second.length))] ?? []);
    return { words: [first, second], gainingTrendiness: random.nextInt(2) === 1, ...seed(random) };
  });
  return sortTrends(trends, random);
};

/** UpdateDewfordTrendPerDay: cada día suben o bajan; al llegar al máximo se vuelven aburridas. */
export const updateDewfordTrendsPerDay = (trends: readonly DewfordTrend[], days: number, random: RandomSource): DewfordTrend[] => {
  if (days <= 0) return [...trends];
  const clockRand = days * 5;
  const updated = trends.map((trend): DewfordTrend => {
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
  trends: readonly DewfordTrend[],
  phrase: readonly [EasyChatWord, EasyChatWord],
  firstChange: boolean,
  random: RandomSource,
): { trends: DewfordTrend[]; accepted: boolean } => {
  const same = (t: DewfordTrend) => t.words[0] === phrase[0] && t.words[1] === phrase[1];
  if (trends.some(same)) return { trends: [...trends], accepted: false };
  if (firstChange) {
    const [head, ...rest] = trends;
    return { trends: head ? [{ ...head, words: phrase }, ...rest] : [], accepted: true };
  }
  const fresh: DewfordTrend = { words: phrase, gainingTrendiness: true, ...seed(random) };
  const out = [...trends];
  for (let i = 0; i < out.length; i++) {
    if (trendier(fresh, out[i] as DewfordTrend, random)) {
      out.splice(i, 0, fresh);
      out.length = SAVED_TRENDS_COUNT;
      return { trends: out, accepted: i === 0 };
    }
  }
  out[SAVED_TRENDS_COUNT - 1] = fresh;
  return { trends: out, accepted: false };
};

/** IsTrendyPhraseBoring: la actual ya no gana y la siguiente sí y la alcanza. */
export const isTrendyPhraseBoring = (trends: readonly DewfordTrend[]): boolean => {
  const [a, b] = trends;
  if (!a || !b) return false;
  return a.trendiness - b.trendiness <= 1 && !a.gainingTrendiness && b.gainingTrendiness;
};

/** GetDewfordHallPaintingNameIndex: título del cuadro del Salón según la frase actual. */
export const dewfordPaintingIndex = (trends: readonly DewfordTrend[]): number => {
  const a = trends[0];
  return a ? (a.words[0] + a.words[1]) & 7 : 0;
};
