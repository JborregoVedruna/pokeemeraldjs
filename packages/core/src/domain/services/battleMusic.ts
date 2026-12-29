import type { GameConfig } from '../config/GameConfig';
import type { PlayerState } from '../player/PlayerState';

/** El tema que suena de verdad en un combate: el suyo o, si el juego tiene otro para esa región, ese. */
export const battleMusicFor = (config: GameConfig, player: PlayerState, theme: string): string => {
  const regional = config.audio.regionalBattle;
  // Hace falta estar allí y tener ya la flag (haber llegado a su primera ciudad).
  if (!regional || !player.hasFlag(regional.flag) || !regional.maps.includes(String(player.mapId))) return theme;
  return regional.themes[theme] ?? theme;
};
