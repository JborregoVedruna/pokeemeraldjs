import type { PlayerState } from '../player/PlayerState';
import type { Species } from '../pokemon/Species';

/** Vistos y capturados de una Pokédex. */
export interface PokedexCount {
  readonly seen: number;
  readonly caught: number;
}

export interface PokedexSummary {
  readonly regional: PokedexCount;
  readonly national: PokedexCount;
  /** Capturados todos los de la regional que cuentan (sin singulares): HasAllHoennMons. */
  readonly regionalComplete: boolean;
  /** HasAllMons (pokedex.c): capturados todos los de la nacional menos los singulares. */
  readonly nationalComplete: boolean;
  /** Capturados de la regional que cuentan para la valoración del profesor. */
  readonly ratingCaught: number;
  /** Lo mismo en la nacional: capturados sin contar los singulares. */
  readonly nationalRatingCaught: number;
}

/**
 * Cuentas de la Pokédex del jugador (GetRegionalPokedexCount / GetNationalPokedexCount).
 * `species` es el catálogo exportado; una especie vista siempre está en él.
 */
export const pokedexSummary = (player: PlayerState, species: Iterable<Species>, ratingMax: number): PokedexSummary => {
  const byId = new Map([...species].map((s) => [s.id as string, s]));
  // Una forma alternativa cuenta como su especie base.
  const dexId = (id: string): string => (byId.get(id)?.baseSpecies as string | undefined) ?? id;
  const seen = new Set((player.data.pokedex.seen as readonly string[]).map(dexId));
  const caught = new Set((player.data.pokedex.caught as readonly string[]).map(dexId));
  const regional = (ids: Set<string>): number => [...ids].filter((id) => byId.get(id)?.regionalDex !== undefined).length;
  const ratingCaught = [...caught].filter((id) => {
    const s = byId.get(id);
    return s?.regionalDex !== undefined && !s.mythical;
  }).length;
  const national = [...byId.values()].filter((s) => !s.baseSpecies && s.nationalDex > 0 && !s.mythical);
  return {
    nationalComplete: national.length > 0 && national.every((s) => caught.has(s.id as string)),
    regional: { seen: regional(seen), caught: regional(caught) },
    national: { seen: seen.size, caught: caught.size },
    regionalComplete: ratingMax > 0 && ratingCaught >= ratingMax,
    ratingCaught,
    nationalRatingCaught: [...caught].filter((id) => !byId.get(id)?.mythical).length,
  };
};

/** Índice del texto de valoración del profesor (GetPokedexRatingText: 21 textos, de 10 en 10). */
export const pokedexRatingIndex = (caught: number, ratingMax: number, texts: number): number =>
  Math.max(0, Math.min(texts - 1, Math.floor((caught * (texts - 1)) / Math.max(1, ratingMax))));

/** Marca especies como vistas (al aparecer en combate) o capturadas (también vistas). */
export const markSeen = (player: PlayerState, ids: readonly string[]): PlayerState => {
  const seen = player.data.pokedex.seen as readonly string[];
  const fresh = ids.filter((id) => !seen.includes(id));
  if (fresh.length === 0) return player;
  return player.with({ pokedex: { ...player.data.pokedex, seen: [...player.data.pokedex.seen, ...(fresh as never[])] } });
};

/** Apunta la especie como capturada en la Pokédex (y como vista). */
export const markCaught = (player: PlayerState, id: string): PlayerState => {
  const withSeen = markSeen(player, [id]);
  const caught = withSeen.data.pokedex.caught as readonly string[];
  if (caught.includes(id)) return withSeen;
  return withSeen.with({ pokedex: { ...withSeen.data.pokedex, caught: [...withSeen.data.pokedex.caught, id as never] } });
};

/** Especies rivales que salen al combate en estos eventos (se marcan como vistas). */
/** `partner`: también los que saca el compañero (`battle.partnerMonsSeen`). */
export const opponentsSentOut = (events: readonly { readonly type: string }[], partner = false): string[] =>
  events.flatMap((e) => {
    const sent = e as { type: string; at?: { side: string; slot: number }; pokemon?: { speciesId: string } };
    return sent.type === 'battle.pokemon_sent_out' && (sent.at?.side === 'opponent' || (partner && sent.at?.slot === 1)) && sent.pokemon ? [sent.pokemon.speciesId] : [];
  });
