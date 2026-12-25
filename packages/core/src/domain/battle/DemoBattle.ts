import type { InventoryData } from '../items/Inventory';
import { ItemId } from '../items/Item';
import type { PlayerState } from '../player/PlayerState';

/** Un botón de la consola. */
export type DemoButton = 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | 'l' | 'r' | 'start' | 'select';

/** Un trozo de la pantalla, en píxeles. */
export interface DemoArea { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/**
 * Lo que hace quien enseña una pantalla: pulsar un botón, decir algo (una clave de texto) y esperar a que se lea, u oscurecerla —tanto como
 * `shade`, de 0 a 1— salvo en la parte que se queda a la luz.
 */
export type DemoStep = DemoButton | { readonly say: string } | { readonly shade: number; readonly light?: DemoArea };

/** Alguien que maneja una pantalla él solo: un paso cada `every` fotogramas. `stoppable`: quien mira lo puede dejar con B. */
export interface DemoScript { readonly every: number; readonly steps: readonly DemoStep[]; readonly stoppable?: boolean }

/** Quien miraba una demostración la ha dejado a medias (con B). */
export class DemoStopped extends Error {
  constructor() {
    super('Se ha dejado la demostración');
  }
}

/** Uno de los que luchan en un combate que se mira. */
export interface DemoMon {
  readonly species: string;
  readonly level: number;
  readonly moves?: readonly string[];
  readonly gender?: 'male' | 'female';
  readonly nature?: string;
  /** Todos sus valores individuales; sin decirlo, al azar. */
  readonly ivs?: number;
}

/** La mochila de quien enseña. */
export type DemoBag = Partial<Readonly<Record<keyof InventoryData, readonly { readonly item: string; readonly quantity: number }[]>>>;

/** El jugador, con la mochila de quien enseña y nada registrado. */
export const withDemoBag = (player: PlayerState, bag: DemoBag): PlayerState => {
  const pocket = (name: keyof InventoryData): InventoryData['items'] => (bag[name] ?? []).map(({ item, quantity }) => ({ itemId: ItemId(item), quantity }));
  return player.with({ registeredItem: null, inventory: { items: pocket('items'), poke_balls: pocket('poke_balls'), tm_hm: pocket('tm_hm'), berries: pocket('berries'), key_items: pocket('key_items') } });
};

/** Qué hace en un turno, con lo que pulsa en la mochila y en el equipo. */
export type DemoAction =
  | { readonly kind: 'fight'; readonly move: number }
  | { readonly kind: 'item'; readonly item: string; readonly on: number; readonly bag: DemoScript; readonly party: DemoScript }
  | { readonly kind: 'switch'; readonly to: number; readonly party: DemoScript }
  /** Lanzar una bola, que siempre captura: con esto se acaba. */
  | { readonly kind: 'throw'; readonly ball: string; readonly bag: DemoScript };

/**
 * Cuándo habla quien enseña: antes de elegir la acción, el movimiento, el objeto o el Pokémon; antes de que ataque el rival, de que siga
 * dormido o de recibir experiencia; y al acabar.
 */
export type DemoMoment = 'action' | 'move' | 'bag' | 'party' | 'foe_move' | 'asleep' | 'experience' | 'end';

/** Algo que comenta (una clave de texto); sin texto, ese momento pasa sin decir nada. `light`: con su recuadro de PS a la luz. */
export interface DemoComment { readonly when: DemoMoment; readonly text?: string; readonly light?: boolean }

/** Fotogramas que tarda en elegir LUCHAR, en ir a la mochila o al equipo (el cursor se mueve a mitad de camino) y en elegir el movimiento. */
export interface DemoWaits { readonly fight: number; readonly open: number; readonly move: number }

/** Un combate que solo se mira: quién lucha, con qué, contra quién y qué va haciendo. */
export interface DemoBattleConfig {
  readonly name: string;
  readonly gender: 'male' | 'female';
  /** Su dibujo de espaldas (TRAINER_PIC_*). */
  readonly back: string;
  /** Los suyos; sin ninguno, solo lanza la bola (el anciano de Kanto). */
  readonly party: readonly DemoMon[];
  readonly foe: DemoMon;
  readonly bag: DemoBag;
  /** Lo que hace en cada turno; agotados, repite el último hasta que se acabe el combate. */
  readonly turns: readonly DemoAction[];
  /** El hueco del movimiento del rival en cada turno (al acabar la lista, desde el principio); sin decirlo, el que él quiera. */
  readonly foeMoves?: readonly number[];
  /** Lo que comenta, en orden: cada cosa, la primera vez que llega su momento. */
  readonly comments?: readonly DemoComment[];
  /** Nada falla y al rival no le sale nada que dependa de la suerte (BATTLE_TYPE_POKEDUDE). */
  readonly exact?: boolean;
  /** Quien mira lo puede dejar con B; los textos siguen solos. */
  readonly stoppable?: boolean;
  /** Lo que tarda en elegir. */
  readonly waits: DemoWaits;
  /** Lo que sale al elegir ("¿Qué hará WALLY?") y al usar un objeto (con {B_LAST_ITEM}). */
  readonly prompt?: string;
  readonly used?: string;
  /** Antes de lanzar la bola retira al suyo y vuelve él a escena (el tutorial de Blasco). */
  readonly returns?: boolean;
  /** Lo que dice antes de lanzarla y al capturar (con {B_DEF_NAME}). */
  readonly beforeThrow?: string;
  readonly caught?: string;
  /** El sitio donde se lucha, si no es el del mapa. */
  readonly place?: string;
  readonly transition: string;
}
