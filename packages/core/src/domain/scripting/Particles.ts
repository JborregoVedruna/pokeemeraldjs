/** Unas partículas ya pintadas: una lámina con sus dibujos, lo que mide cada uno, dónde tiene el centro y cuántos son. */
export interface ParticleSheet {
  readonly image: string;
  readonly cell: readonly [number, number];
  readonly origin: readonly [number, number];
  readonly frames: number;
  /** Las que no paran: cada cuántos fotogramas vuelven a salir, hasta que se quitan. */
  readonly again?: number;
}
