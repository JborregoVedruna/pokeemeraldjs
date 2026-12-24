/**
 * Hoja de sprites de un objeto inanimado del mapa (árbol cortable, roca, canto rodado…):
 * fotogramas de izquierda a derecha; el primero es el objeto quieto y el resto, su
 * animación al quitarlo (Corte, Golpe Roca). Lo genera el data-pipeline.
 */
export interface FieldPropSprite {
  readonly sprite: string;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly frames: number;
  /** Tamaño de su sombra (shadowSize), si lleva. */
  readonly shadow?: 's' | 'm' | 'l';
  /** Huellas que deja (TRACKS_*); sin él, pisadas. */
  readonly tracks?: 'none' | 'bike' | 'slither' | 'spot' | 'bug';
}
