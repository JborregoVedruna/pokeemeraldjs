/**
 * Aritmética de punto fijo 4.12 (uq4_12_t) usada por el motor de combate:
 * los modificadores se guardan multiplicados por 4096 y se aplican
 * redondeando "medio hacia abajo", igual que en el juego original.
 */
export const UQ_ONE = 4096;

/** Convierte un multiplicador decimal a 4.12 con redondeo al más cercano. */
export const uq = (n: number): number => Math.floor(n * UQ_ONE + 0.5);

/** Aplica un modificador 4.12 a un entero (redondeo medio hacia abajo). */
export const applyModifier = (modifier: number, value: number): number =>
  Math.floor((modifier * value + UQ_ONE / 2 - 1) / UQ_ONE);

/** Multiplica dos modificadores 4.12 con redondeo al más cercano. */
export const multiplyUq = (a: number, b: number): number => Math.floor((a * b + UQ_ONE / 2) / UQ_ONE);
