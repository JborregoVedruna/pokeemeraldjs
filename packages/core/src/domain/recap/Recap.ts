import type { DomainEvent } from '../events/DomainEvent';
import type { PlayerState } from '../player/PlayerState';
import type { MovementStep } from '../scripting/Movement';
import type { Direction } from '../world/Direction';
import type { TilePositionData } from '../world/TilePosition';
import type { MetatileChange } from '../world/WorldMap';

/** Un sitio del que se cuenta que se ha salido (sInsideOutsidePairs). */
export interface RecapPlace {
  readonly inside: string;
  readonly outside: string;
  /** Claves de texto: cómo se llama y qué se cuenta al salir. */
  readonly name: string;
  readonly text: string;
  /** Lo que se cuenta en vez de eso con una flag puesta (la medalla de un gimnasio). */
  readonly when?: { readonly flag: string; readonly text: string };
  /** Solo se cuenta si se ha jugado a las tragaperras. */
  readonly afterSlots?: true;
}

/** Lo que cada juego decide del resumen de la aventura (quest_log.c). Sin esto, el juego no lo tiene. */
export interface RecapConfig {
  /** Cuántas escenas se guardan y cuántas cosas caben en cada una. */
  readonly scenes: number;
  readonly steps: number;
  readonly places: readonly RecapPlace[];
  /** Los sitios a los que se cuenta que se llega por primera vez: la flag que pone cada mapa. */
  readonly arrivals: readonly string[];
  /** Los objetos de la historia; con `map`, solo si se consiguen ahí. */
  readonly storyItems: readonly { readonly item: string; readonly map?: string }[];
  /** Mapas en los que no se apunta nada. */
  readonly quietMaps: readonly string[];
  /** Especies de encuentros únicos, que no se cuentan. */
  readonly quietSpecies: readonly string[];
  /** Con esta flag (pasarse el juego), también empiezan escena el equipo, los salvajes y cualquier entrenador. */
  readonly clearFlag: string;
  /** Con esta, también los objetos y las cajas. */
  readonly itemsFlag: string;
  /** Clases de entrenador, por su papel. */
  readonly classes: {
    readonly leader: string;
    readonly elite: string;
    readonly champion: string;
    /** Los que empiezan escena sin haberse pasado el juego. */
    readonly story: readonly string[];
  };
  /** Lo que se cuenta de cada movimiento fuera de combate: claves de texto. */
  readonly fieldMoves: Readonly<Record<string, string>>;
  /** El mapa de casa: Teletransporte va «a casa» y no a un Centro. */
  readonly home: string;
}

/** Algo que se escribe al contarlo, y no al apuntarlo, para que salga en el idioma de entonces. */
export type RecapWord = string | number | { readonly of: 'species' | 'item' | 'move' | 'trainer' | 'map' | 'text'; readonly id: string };
/** Una frase: su clave y sus huecos. */
export interface RecapLine {
  readonly key: string;
  readonly vars: Readonly<Record<string, RecapWord>>;
}

/** Los salvajes de un tirón (QuestLogEvent_WildBattle): cuántos y el último de cada. */
export interface RecapWilds {
  readonly map: string;
  readonly defeated: string | null;
  readonly defeats: number;
  readonly caught: string | null;
  readonly catches: number;
}

/** Quién está en el mapa y dónde. */
export interface RecapActor extends TilePositionData {
  readonly id: number;
  readonly facing: Direction;
}

/** Cómo está el mapa en un momento. */
export interface RecapStage {
  readonly map: string;
  readonly at: TilePositionData;
  readonly facing: Direction;
  readonly mode: PlayerState['data']['movementMode'];
  readonly actors: readonly RecapActor[];
  readonly tiles?: readonly MetatileChange[];
  readonly weather?: string;
  readonly flash?: number;
}

/** Algo que pasa en una escena, y cuántos fotogramas después de lo anterior. */
export type RecapStep = { readonly after: number } & (
  | { readonly kind: 'player'; readonly event: DomainEvent }
  | { readonly kind: 'object'; readonly target: 'player' | number; readonly steps: readonly MovementStep[] }
  | { readonly kind: 'map'; readonly stage: RecapStage }
  | { readonly kind: 'line'; readonly line: RecapLine }
  | { readonly kind: 'wilds'; readonly wilds: RecapWilds }
);

/** Una escena: cómo empieza y lo que pasa. */
export interface RecapScene {
  readonly stage: RecapStage;
  readonly steps: readonly RecapStep[];
}

const PREFIX = 'gText_QuestLog_';

/** Lo que se cuenta de unos salvajes (LoadEvent_DefeatedWildMon): según cuántos, y si hubo de los dos. */
export const wildsLine = (w: RecapWilds, player: string): RecapLine => {
  const part = (did: string, count: number): string => (count === 0 ? '' : `${did}WildMon${count > 1 ? 's' : ''}`);
  const parts = [part('Defeated', w.defeats), part('Caught', w.catches)].filter((p) => p !== '');
  return {
    key: `${PREFIX}${parts.join('And')}`,
    vars: {
      DYNAMIC_0: { of: 'map', id: w.map }, DYNAMIC_1: { of: 'species', id: w.defeated ?? '' }, DYNAMIC_2: w.defeats,
      DYNAMIC_3: { of: 'species', id: w.caught ?? '' }, DYNAMIC_4: w.catches, DYNAMIC_5: player,
    },
  };
};

/** Tope de los contadores de salvajes. */
const MAX_WILDS = 255;

/** Suma otro salvaje a los que llevaba. */
export const addWild = (w: RecapWilds, species: string, caught: boolean): RecapWilds =>
  caught
    ? { ...w, caught: species, catches: Math.min(MAX_WILDS, w.catches + 1) }
    : { ...w, defeated: species, defeats: Math.min(MAX_WILDS, w.defeats + 1) };

/** Lo que se tarda en leer un texto, en fotogramas (GetQuestLogTextDisplayDuration). */
export const readingFrames = (text: string): number => {
  const letters = text.replace(/\n/g, '').length;
  return letters < 20 ? 95 : letters < 36 ? 127 : letters < 46 ? 191 : 255;
};

/** Cómo se ganó, por los PS que quedaban: 0 de sobra, 1 por debajo de dos tercios, 2 por debajo de uno. */
export const effortOf = (hp: number, maxHp: number): 0 | 1 | 2 => {
  const third = Math.floor(maxHp / 3);
  return hp < third ? 2 : hp < third * 2 ? 1 : 0;
};

/** El sitio del que se sale al pasar de un mapa a otro. */
export const placeLeft = (places: readonly RecapPlace[], inside: string, outside: string): RecapPlace | null => places.find((p) => p.inside === inside && p.outside === outside) ?? null;

/** Lo que se cuenta al salir de un sitio (LoadEvent_DepartedLocation). */
export const placeLine = (place: RecapPlace, player: PlayerState): RecapLine => ({
  key: place.when && player.hasFlag(place.when.flag) ? place.when.text : place.text,
  vars: { PLAYER: player.data.name, STR_VAR_1: { of: 'map', id: place.inside }, STR_VAR_2: { of: 'text', id: place.name } },
});
