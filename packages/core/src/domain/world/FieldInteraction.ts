import { feature } from '../config/Features';
import type { GameConfig } from '../config/GameConfig';
import { outfitWorn } from '../player/Outfit';
import type { PlayerState } from '../player/PlayerState';
import type { PokemonData } from '../pokemon/PokemonInstance';
import { isDiveable, isSurfable, isWaterBridge, isUnableToEmerge, wildEncounterMethod } from './TileBehavior';
import type { WorldMap } from './WorldMap';

/** ¿Existe ese movimiento de campo en este juego? (Los hay que dependen de una función opcional.) */
export const fieldMoveExists = (config: GameConfig, fieldMove: string): boolean => {
  const info = config.fieldMoves[fieldMove];
  return !!info && (!info.feature || feature(config, info.feature) === true);
};

/** ¿Puede usar el jugador este movimiento de campo (FIELD_MOVE_*)? Medalla y un Pokémon que lo conozca. */
export const canUseFieldMove = (player: PlayerState, config: GameConfig, fieldMove: string): boolean => {
  const info = config.fieldMoves[fieldMove];
  if (!info || !fieldMoveExists(config, fieldMove)) return false;
  // Con según qué traje puesto, no.
  if (outfitWorn(config.outfits, player)?.blocks?.includes(fieldMove)) return false;
  if (info.unlockFlag && !player.hasFlag(info.unlockFlag)) return false;
  return player.data.party.some((m) => m.moves.some((mv) => mv.moveId === info.move));
};

/**
 * Script del agua al pulsar A (GetInteractedWaterScript y TrySetDiveWarp de
 * field_control_avatar.c): subirse con Surf, trepar una cascada, bucear o emerger.
 * Devuelve null si no hay nada que hacer.
 */
export const waterScriptFor = (player: PlayerState, map: WorldMap, config: GameConfig, fixedDiveWarp = false): string | null => {
  const scripts = config.field.scripts;
  const mode = player.data.movementMode;
  const front = player.position.step(player.facing);
  const frontTile = map.contains(front) ? map.tileAt(front) : null;
  // Desde lo alto de un puente no se llega al agua (GetInteractedWaterScript pide la altura del suelo).
  const onBridge = config.field.surfUnderBridges === true && mode !== 'surf' && map.contains(player.position) && isWaterBridge(map.tileAt(player.position).behavior);
  if (frontTile && !onBridge && mode !== 'surf' && mode !== 'underwater' && isSurfable(frontTile.behavior) && frontTile.behavior !== 'waterfall' && frontTile.behavior !== 'whirlpool') {
    return scripts.surf && canUseFieldMove(player, config, 'FIELD_MOVE_SURF') ? scripts.surf : null;
  }
  if (frontTile?.behavior === 'waterfall' && mode === 'surf') {
    return canUseFieldMove(player, config, 'FIELD_MOVE_WATERFALL') && player.facing === 'up' ? scripts.waterfall ?? null : scripts.waterfallBlocked ?? null;
  }
  // El remolino y el árbol: preguntan aunque nadie sepa el movimiento (el script lo dice).
  if (frontTile?.behavior === 'whirlpool' && mode === 'surf') return scripts.whirlpool ?? null;
  if (frontTile?.behavior === 'shake_tree' && scripts.shakeTree) return scripts.shakeTree;
  // La pared de roca: pregunta aunque nadie sepa treparla (el script lo dice).
  if (frontTile?.behavior === 'rock_climb' && mode === 'walk' && fieldMoveExists(config, 'FIELD_MOVE_ROCK_CLIMB')) return scripts.rockClimb ?? null;
  const here = map.contains(player.position) ? map.tileAt(player.position) : null;
  if (!here || !canUseFieldMove(player, config, 'FIELD_MOVE_DIVE')) return null;
  // Sin conexión de buceo vale el destino fijo de setdivewarp (SetDiveWarp).
  if (mode === 'surf' && isDiveable(here.behavior) && (map.data.diveMap || fixedDiveWarp)) return scripts.dive ?? null;
  if (mode === 'underwater' && !isUnableToEmerge(here.behavior) && (map.data.emergeMap || fixedDiveWarp)) return scripts.emerge ?? null;
  return null;
};

/** Movimientos de campo (FIELD_MOVE_*) que conoce un Pokémon, en el orden del juego (menú del equipo). */
export const fieldMovesOf = (mon: Pick<PokemonData, 'moves'>, config: GameConfig): string[] =>
  Object.entries(config.fieldMoves).filter(([key, info]) => fieldMoveExists(config, key) && mon.moves.some((m) => m.moveId === info.move)).map(([key]) => key);

/** Método de encuentro en la casilla actual (Dulce Aroma): agua haciendo Surf, hierba o cueva en tierra. */
export const encounterMethodHere = (player: PlayerState, map: WorldMap): 'land' | 'water' | null => {
  if (!map.contains(player.position)) return null;
  const behavior = map.tileAt(player.position).behavior;
  const mode = player.data.movementMode;
  return wildEncounterMethod(behavior, mode === 'surf' ? 'surf' : mode === 'underwater' ? 'underwater' : 'land');
};
