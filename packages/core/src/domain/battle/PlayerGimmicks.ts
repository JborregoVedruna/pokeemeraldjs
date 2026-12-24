import type { GameConfig } from '../config/GameConfig';
import { ALWAYS, feature, featureOn } from '../config/Features';
import { ItemId } from '../items/Item';
import type { PlayerState } from '../player/PlayerState';
import type { GimmickKind } from './BattleTypes';
import { GIMMICK_KINDS } from './BattleTypes';

/**
 * Las mecánicas que el jugador puede usar en combate: lleva el objeto clave en la mochila (CheckBagHasItem) y, en Dinamax,
 * está puesta su flag o, en Teracristalización, el Teraorbe tiene carga o no la gasta (CanDynamax, CanTerastallize).
 */
export const playerGimmicks = (player: PlayerState, config: Pick<GameConfig, 'gimmicks' | 'features'>): readonly GimmickKind[] =>
  GIMMICK_KINDS.filter((kind) => {
    const need = config.gimmicks?.[kind];
    if (!need || player.inventory.quantityOf(ItemId(need.item)) === 0) return false;
    if (kind === 'dynamax') return featureOn(config, 'dynamax.flag', player);
    if (kind === 'tera') return feature(config, 'tera.alwaysCharged') || featureOn(config, 'tera.chargedFlag', player) || featureOn(config, 'tera.freeFlag', player);
    return true;
  });

/** La flag de la carga del Teraorbe, si se gasta (la quita ActivateTera y la pone HealPlayerParty). */
export const teraCharge = (player: PlayerState, config: Pick<GameConfig, 'gimmicks' | 'features'>): string | null => {
  const flag = feature(config, 'tera.chargedFlag');
  const orb = config.gimmicks?.tera?.item;
  return flag && flag !== ALWAYS && orb && !feature(config, 'tera.alwaysCharged') && player.inventory.quantityOf(ItemId(orb)) > 0 ? flag : null;
};
