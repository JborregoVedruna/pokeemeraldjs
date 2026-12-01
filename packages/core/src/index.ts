/**
 * @pokejs/core — hexágono del motor.
 * Regla de dependencia: domain ← application ← infrastructure (pura).
 * Nada aquí importa Phaser, el DOM ni Astro.
 */
export * from './shared';
export * from './domain';
export * from './application';
export * from './infrastructure/in-memory';
