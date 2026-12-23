import type { GameConfig } from '../config/GameConfig';
import type { ItemId } from '../items/Item';
import type { Inventory } from '../items/Inventory';
import type { GimmickKind } from './BattleTypes';
import { GIMMICK_KINDS } from './BattleTypes';

/** Lo que se mira del jugador: su mochila y sus flags. */
interface GimmickHolder {
  readonly data: { readonly inventory: ReturnType<Inventory['toJSON']> };
  hasFlag(flag: string): boolean;
}

/**
 * Las mecánicas que el jugador puede usar en combate: lleva el objeto clave en la mochila (CheckBagHasItem) y, si el
 * juego lo pide, tiene puesto su flag.
 */
export const playerGimmicks = (player: GimmickHolder, config: Pick<GameConfig, 'gimmicks'>): readonly GimmickKind[] =>
  GIMMICK_KINDS.filter((kind) => {
    const need = config.gimmicks?.[kind];
    if (!need) return false;
    const carried = Object.values(player.data.inventory).some((pocket) => pocket.some((s: { readonly itemId: ItemId; readonly quantity: number }) => String(s.itemId) === need.item && s.quantity > 0));
    if (!carried) return false;
    if (need.flag === undefined) return true;
    return (!!need.flag && player.hasFlag(need.flag)) || (!!need.noCostFlag && player.hasFlag(need.noCostFlag));
  });
