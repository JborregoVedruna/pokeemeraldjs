import { ItemId } from '../items/Item';
import type { PlayerState } from '../player/PlayerState';

/** Los sitios del motor para los que un juego puede tener ayuda. A los de sus mapas les pone nombre cada juego (`HelpMapRule`). */
export const HELP_PLACES = [
  'title', 'new_game', 'naming', 'pokedex', 'party', 'summary.info', 'summary.skills', 'summary.moves', 'bag', 'trainer_card.front', 'trainer_card.back', 'save', 'options',
  'battle.wild', 'battle.trainer', 'battle.double', 'battle.safari',
  'pc', 'pc.pokemon', 'pc.items', 'pc.mail', 'pc.misc', 'pc.bedroom', 'pc.bedroom_items', 'pc.bedroom_mail',
] as const;
export type HelpPlace = (typeof HELP_PLACES)[number];

/** Cuándo sale una pregunta: con alguna de estas flags, con este objeto en la mochila o con tantos Pokémon capturados. Sin nada, siempre. */
export interface HelpCondition {
  readonly flags?: readonly string[];
  readonly item?: string;
  /** Cuántos de la Pokédex regional, como poco. */
  readonly caught?: number;
}

/** Un tema de la ayuda. Sus textos: `help.<tema>`, `help.<tema>.about` y, por pregunta, `help.<tema>.<pregunta>` y `help.<tema>.<pregunta>.answer`. */
export interface HelpTopic {
  readonly id: string;
  readonly entries: Readonly<Record<string, HelpCondition>>;
  /** Desde que está puesta la flag, estas salen en todos los sitios que tengan el tema, detrás de las suyas. */
  readonly basics?: { readonly flag: string; readonly entries: readonly string[] };
}

/** Qué sitio es un mapa. Tiene que cumplirse todo lo que se diga. */
export interface HelpMapRule {
  readonly place: string;
  readonly surfing?: boolean;
  readonly indoors?: boolean;
  readonly maps?: readonly string[];
  readonly flag?: string;
}

/** La ayuda de un juego (help.json): sus temas, qué preguntas de cada uno salen en cada sitio y qué sitio es cada mapa (la primera regla que cuadre). */
export interface HelpData {
  readonly topics: readonly HelpTopic[];
  readonly places: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
  readonly maps: readonly HelpMapRule[];
}

/** La ayuda que se abre con L o R en cualquier momento (el HELP System de Rojo Fuego, help_system.c). */
export interface HelpConfig {
  /** Se pone al abrirla por primera vez, que es cuando sale el saludo. */
  readonly seenFlag: string;
  readonly sounds: { readonly open: string; readonly close: string; readonly error: string };
  /** Los sitios que ponen los guiones, por su número (VAR_0x8004 de `help.set`). */
  readonly scriptPlaces: readonly string[];
  /** Las pantallas que, abiertas desde un combate, no cambian la ayuda: sigue siendo la del combate. */
  readonly keptInBattle: readonly HelpPlace[];
  /** Quien sale en los textos como {STR_VAR_1}: uno u otro texto según la flag (`help.someone` y `help.someone.known`). */
  readonly someoneFlag?: string;
}

/** Lo que miran las condiciones. Sin partida no se cumple ninguna. */
export interface HelpState { readonly player: PlayerState | null; readonly caught: number }

/** ¿Se cumple? */
const holds = ({ flags, item, caught }: HelpCondition, state: HelpState): boolean => {
  if (!flags && !item && caught === undefined) return true;
  const { player } = state;
  if (!player) return false;
  return (flags?.some((f) => player.hasFlag(f)) ?? true) && (!item || player.inventory.quantityOf(ItemId(item)) > 0) && state.caught >= (caught ?? 0);
};

/** El sitio del mapa en el que se está (SetHelpContextForMap), o `null` si la ayuda no tiene nada para él. */
export const helpMapPlace = (data: HelpData, at: { readonly mapId: string; readonly indoors: boolean; readonly surfing: boolean }, player: PlayerState | null): string | null =>
  data.maps.find((r) => (!r.surfing || at.surfing) && (!r.indoors || at.indoors) && (!r.maps || r.maps.includes(at.mapId)) && (!r.flag || (player?.hasFlag(r.flag) ?? false)))?.place ?? null;

/** Los temas que hay en un sitio, en su orden. */
export const helpTopics = (data: HelpData, place: string | null): readonly HelpTopic[] => data.topics.filter((t) => place !== null && data.places[place]?.[t.id]);

/** Las preguntas de un tema que salen en un sitio (SetHelpSystemSubmenuItems). */
export const helpEntries = (data: HelpData, place: string, topic: HelpTopic, state: HelpState): readonly string[] => {
  const basics = topic.basics && state.player?.hasFlag(topic.basics.flag) ? topic.basics.entries : [];
  const own = (data.places[place]?.[topic.id] ?? []).filter((id) => !basics.includes(id) && holds(topic.entries[id] ?? {}, state));
  return [...own, ...basics];
};
