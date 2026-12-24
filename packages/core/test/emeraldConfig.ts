import { readFileSync } from 'node:fs';
import { EMPTY_GAME_CONFIG, type GameConfig } from '../src';

/**
 * La tabla de `special` → acción que genera el pipeline para Esmeralda (game_config.json). Los tests de los
 * scripts usan los nombres del original, así que parten de la configuración vacía más esta tabla.
 */
export const EMERALD_SPECIAL_ACTIONS: GameConfig['specials']['actions'] = (
  JSON.parse(readFileSync(new URL('../../../packages/pokeemerald/public/data/game_config.json', import.meta.url), 'utf8')) as GameConfig
).specials.actions;

/** EMPTY_GAME_CONFIG con las acciones de los `special` de Esmeralda. */
export const TEST_BASE_CONFIG: GameConfig = {
  ...EMPTY_GAME_CONFIG,
  specials: { ...EMPTY_GAME_CONFIG.specials, actions: EMERALD_SPECIAL_ACTIONS },
};
