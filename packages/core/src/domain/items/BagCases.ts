import type { PlayerState } from '../player/PlayerState';
import { ItemId, type Pocket } from './Item';

/** Una imagen según a quién se lleve: él o ella. */
export interface ByGender { readonly male: string; readonly female: string }

/** Una ventana de la pantalla del estuche, en píxeles. */
export interface CaseWindow { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** Los discos del Tubo MT-MO: uno asoma según la MT elegida (SetDiscSpritePosition, SpriteCB_SwapDisc). */
export interface CaseDisc {
  /** Una columna por tipo (`types`) y dos filas: MT y MO. */
  readonly image: string;
  readonly types: readonly string[];
  /** Dónde está el primero y cuánto se separan, entre todos, hasta el último. */
  readonly x: number;
  readonly y: number;
  readonly spreadX: number;
  readonly spreadY: number;
  /** Cuánto baja al guardarse y cuánto se mueve en cada fotograma. */
  readonly drop: number;
  readonly step: number;
}

/** Cómo es la pantalla de un estuche. */
export interface CaseLook {
  /** Las claves de sus textos: el título y lo que se dice en la última fila. */
  readonly title: string;
  readonly putAway: string;
  /** El fondo, y con la descripción oscurecida mientras hay un objeto elegido. */
  readonly back: ByGender;
  readonly shaded: ByGender;
  /** Lo que tapa a los discos. */
  readonly front?: ByGender;
  readonly titleWindow: CaseWindow;
  /** La lista: cuántas filas se ven y, dentro de su ventana, dónde van el cursor, los nombres y las cantidades. */
  readonly list: CaseWindow & { readonly rows: number; readonly cursor: number; readonly name: number; readonly quantity: number };
  /** Las flechas de «hay más»: su centro y a qué altura. */
  readonly arrows: { readonly x: number; readonly up: number; readonly down: number };
  readonly description: CaseWindow;
  /** La ventana que dice qué se ha elegido, al lado de USAR, DAR… */
  readonly message: CaseWindow;
  /** Lo que suena al mover el cursor; sin decirlo, el de siempre. */
  readonly sound?: string;
  /** Los datos del movimiento (tipo, potencia, precisión y PP): la esquina de sus rótulos. */
  readonly moveInfo?: { readonly x: number; readonly y: number };
  /** El icono del objeto elegido, por su centro. */
  readonly icon?: { readonly x: number; readonly y: number };
  readonly disc?: CaseDisc;
  /** El dibujo que llevan las MO; sin él, el de la mochila. */
  readonly hm?: string;
  /** Un dibujo que se balancea al mover el cursor, por su centro (el Saco Bayas). */
  readonly pouch?: { readonly image: string; readonly x: number; readonly y: number };
  /** ¿Se pueden tirar sus cosas? */
  readonly toss: boolean;
}

/** Un estuche: el objeto clave con el que se abre un bolsillo que no sale en la mochila (el Tubo MT-MO y el Saco Bayas de Rojo Fuego). */
export interface BagCase {
  readonly item: string;
  readonly pocket: Pocket;
  /** La flag que dice que se tiene (FLAG_SYS_GOT_BERRY_POUCH). */
  readonly flag?: string;
  /** Su pantalla; sin ella se ve su bolsillo en la mochila. */
  readonly look?: CaseLook;
}

/** AddBagItem: con lo primero que se guarda en un bolsillo que tiene estuche se tiene también el estuche. */
export const withBagCases = (player: PlayerState, cases: readonly BagCase[]): PlayerState => {
  let next = player;
  for (const { item, pocket, flag } of cases) {
    if (next.inventory.pocket(pocket).length > 0 && next.inventory.quantityOf(ItemId(item)) === 0) {
      const added = next.inventory.add('key_items', ItemId(item));
      if (added.ok) next = next.withInventory(added.value);
    }
    if (flag && !next.hasFlag(flag) && next.inventory.quantityOf(ItemId(item)) > 0) next = next.setFlag(flag);
  }
  return next;
};
