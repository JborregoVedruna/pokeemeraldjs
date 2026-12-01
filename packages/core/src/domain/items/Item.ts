import type { Brand } from '../../shared/Brand';
import type { MajorStatusKind } from '../pokemon/StatusCondition';

export type ItemId = Brand<string, 'ItemId'>;
export const ItemId = (value: string): ItemId => value as ItemId;

/** POCKET_* de pokeemerald-expansion. */
export type Pocket = 'items' | 'poke_balls' | 'tm_hm' | 'berries' | 'key_items';

export type ItemEffect =
  | { readonly kind: 'heal_hp'; readonly amount: number | 'full' }
  | { readonly kind: 'cure_status'; readonly statuses: readonly MajorStatusKind[] | 'all' }
  | { readonly kind: 'revive'; readonly hpFraction: number }
  | { readonly kind: 'restore_pp'; readonly amount: number | 'full'; readonly allMoves: boolean }
  | { readonly kind: 'poke_ball'; readonly catchMultiplier: number }
  | { readonly kind: 'escape' }
  | { readonly kind: 'repel'; readonly steps: number }
  | { readonly kind: 'teach_move'; readonly moveId: string }
  /** Piedras evolutivas: hacen evolucionar a quien la usa (EVO_ITEM). */
  | { readonly kind: 'evolution' }
  /** Caramelo Raro: sube un nivel. */
  | { readonly kind: 'level_up' }
  /** Vitaminas: +`amount` EV de una estadística hasta `limit`. */
  | { readonly kind: 'ev_boost'; readonly stat: 'hp' | 'attack' | 'defense' | 'speed' | 'spAttack' | 'spDefense'; readonly amount: number; readonly limit: number }
  /** Más PP / PP Máximos: sube los PP máximos de un movimiento. */
  | { readonly kind: 'pp_up'; readonly max: boolean }
  /** Cañas de pescar: hay que mirar al agua (ItemUseOutOfBattle_Rod). */
  | { readonly kind: 'fishing'; readonly rod: 'old' | 'good' | 'super' }
  /** Bicis: subir o bajar (ItemUseOutOfBattle_Bike). */
  | { readonly kind: 'bike'; readonly bike: 'mach' | 'acro' }
  | { readonly kind: 'none' };

export type ItemUsageContext = 'field' | 'battle' | 'both' | 'none';

export interface Item {
  readonly id: ItemId;
  readonly name: string;
  readonly pocket: Pocket;
  readonly price: number;
  readonly usage: ItemUsageContext;
  readonly effect: ItemEffect;
  readonly description: string;
  readonly icon: string;
  /** No se gasta al usarlo (MO, objetos clave…). */
  readonly reusable?: boolean;
  /** Efecto al llevarlo equipado (HOLD_EFFECT_* sin prefijo, p. ej. "prevent_evolve"). */
  readonly holdEffect?: string;
}
