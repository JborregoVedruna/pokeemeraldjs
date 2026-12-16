/**
 * Bases secretas (secret_base.c): la del jugador (la única sin mezcla de registros) y los adornos que tiene puestos,
 * en ella y en su habitación.
 */

/** Un adorno puesto: su id (decorations.json) y la casilla de su esquina inferior izquierda. */
export interface PlacedDecoration {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

/** La base secreta del jugador (gSaveBlock1Ptr->secretBases[0]). */
export interface SecretBaseState {
  /** SECRET_BASE_*_N del hueco donde está: su grupo (baseId / 10) dice el mapa de la base. */
  readonly baseId: number;
  /** Sección del mapa de la región donde está (VAR_SECRET_BASE_MAP: GetSecretBaseNearbyMapName). */
  readonly mapSection: string | null;
  /** Adornos puestos (como mucho DECOR_MAX_SECRET_BASE). */
  readonly decorations: readonly PlacedDecoration[];
  readonly timesEntered: number;
}

/** El grupo de una base (SECRET_BASE_ID_TO_GROUP sin el × 4): el índice de su mapa en la tabla de grupos. */
export const secretBaseGroup = (baseId: number): number => Math.floor(baseId / 10);
