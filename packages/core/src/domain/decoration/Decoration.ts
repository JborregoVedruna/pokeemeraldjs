/** Adorno de las bases secretas (gDecorations de src/data/decoration/header.h). */
export interface Decoration {
  /** mudkip_doll */
  readonly id: string;
  /** DECOR_MUDKIP_DOLL y su número (para guardarlo en variables). */
  readonly constant: string;
  readonly num: number;
  readonly name: string;
  /** desk, chair, plant, ornament, mat, poster, doll, cushion (DECORCAT_*). */
  readonly category: string;
  readonly price: number;
  readonly description: string;
  /**
   * Dónde se puede poner (DECORPERM_*): solid_floor (mueble que no se pisa), pass_floor (alfombra), behind_floor
   * (detrás, como las plantas altas), wall (en la pared) o sprite (muñecos y cojines, que son objetos del mapa).
   */
  readonly permission?: DecorationPermission;
  /** Tamaño en casillas (DECORSHAPE_*). */
  readonly width?: number;
  readonly height?: number;
  /** Metatiles de cada casilla, por filas (DecorGfx_*), para los que no son sprite. */
  readonly metatiles?: readonly number[];
  /** Gráfico de objeto de los muñecos y cojines (OBJ_EVENT_GFX_*) y su número (lo que se guarda en VAR_OBJ_GFX_ID_*). */
  readonly graphicsId?: string;
  readonly graphicsNum?: number;
  /** Elevación de cada casilla (GetDecorationElevation: la tarima y el tobogán). */
  readonly elevations?: readonly number[];
  /** Icono propio del menú (graphics/decorations); sin él se dibuja a partir de sus metatiles o de su sprite. */
  readonly icon?: string;
}

export type DecorationPermission = 'solid_floor' | 'pass_floor' | 'behind_floor' | 'wall' | 'sprite';

/** Adornos del juego y cuántos caben de cada categoría (sDecorationInventory). */
export interface DecorationData {
  readonly decorations: readonly Decoration[];
  readonly capacity: Readonly<Record<string, number>>;
  /** Nombre de cada categoría (DESK, DOLL…). */
  readonly categoryNames?: Readonly<Record<string, string>>;
}

/** Adornos que tiene el jugador, por categoría (DecorationAdd / DecorationCheckSpace). */
export const decorationCount = (owned: readonly string[], data: DecorationData, category: string): number =>
  owned.filter((id) => data.decorations.find((d) => d.id === id)?.category === category).length;

/** ¿Queda sitio en el PC para ese adorno, en su categoría? (DecorationCheckSpace). */
export const hasDecorationSpace = (owned: readonly string[], data: DecorationData, id: string): boolean => {
  const decor = data.decorations.find((d) => d.id === id);
  if (!decor) return false;
  return decorationCount(owned, data, decor.category) < (data.capacity[decor.category] ?? 0);
};
