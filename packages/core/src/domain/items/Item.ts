import { describedWith, type Described } from '../config/Described';
import { feature, type FeatureConfig } from '../config/Features';
import type { Brand } from '../../shared/Brand';
import type { MajorStatusKind } from '../pokemon/StatusCondition';

export type ItemId = Brand<string, 'ItemId'>;
/** Marca un texto como identificador de objeto. */
export const ItemId = (value: string): ItemId => value as ItemId;

/** POCKET_* de pokeemerald-expansion. */
export type Pocket = 'items' | 'poke_balls' | 'tm_hm' | 'berries' | 'key_items';

export type ItemEffect =
  /**
   * Cura PS: una cantidad, todos ('full') o una fracción (`fraction`, con amount 0). Restaurar Todo cura además el
   * estado (`cure`); las hierbas y polvos medicinales bajan la amistad (`friendship`: baja, media, alta).
   */
  | { readonly kind: 'heal_hp'; readonly amount: number | 'full'; readonly fraction?: number; readonly cure?: readonly MajorStatusKind[] | 'all'; readonly friendship?: readonly [number, number, number] }
  | { readonly kind: 'cure_status'; readonly statuses: readonly MajorStatusKind[] | 'all'; readonly friendship?: readonly [number, number, number] }
  /** Revivir; Ceniza Sagrada (`all`) revive a todo el equipo. */
  | { readonly kind: 'revive'; readonly hpFraction: number; readonly all?: boolean; readonly friendship?: readonly [number, number, number] }
  /** Objetos X: +2 a una estadística en combate (B_X_ITEMS_BUFF Gen 7+). */
  | { readonly kind: 'stat_boost'; readonly stat: 'attack' | 'defense' | 'speed' | 'spAttack' | 'spDefense' | 'accuracy'; readonly stages: number }
  /** Directo (como Foco Energía) y Protección X (como Neblina). */
  | { readonly kind: 'dire_hit' }
  /** Setas Máximas: +1 a todas las estadísticas. */
  | { readonly kind: 'all_stats' }
  | { readonly kind: 'guard_spec' }
  /** Flautas Amarilla (confusión) y Roja (enamoramiento), en combate. */
  | { readonly kind: 'cure_volatile'; readonly what: 'confusion' | 'infatuation' }
  /** Muñeco Poké, Cola Skitty, Juguete Poké: huir de un salvaje. */
  | { readonly kind: 'battle_escape' }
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
  | { readonly kind: 'ev_boost'; readonly stat: 'hp' | 'attack' | 'defense' | 'speed' | 'spAttack' | 'spDefense'; readonly amount: number; readonly limit: number; /** Las plumas: baja, media, alta; los mochis, null (no la cambian). Sin él, la de las vitaminas. */ readonly friendship?: readonly [number, number, number] | null }
  /** Mochi Borrón (ItemUseOutOfBattle_ResetEVs): deja todos los EV a 0. */
  | { readonly kind: 'ev_reset' }
  /** Caramelos Exp. (sExpCandyExperienceTable): dan experiencia y suben los niveles que toquen. */
  | { readonly kind: 'exp_candy'; readonly amount: number }
  /** Mentas: cambian la naturaleza que cuenta para las estadísticas. */
  | { readonly kind: 'mint'; readonly nature: string }
  /** Cápsula Habilidad (la otra habilidad normal) y Parche Habilidad (la oculta, o de vuelta a la primera). */
  | { readonly kind: 'ability'; readonly with: 'capsule' | 'patch' }
  /** Caramelo Dinamax: +1 al nivel Dinamax. */
  | { readonly kind: 'dynamax_candy' }
  /** Miel (ItemUseOnFieldCB_Honey): como Dulce Aroma. */
  | { readonly kind: 'honey' }
  /** Cebos (ItemUseOutOfBattle_Lure): más encuentros durante unos pasos; comparten contador con los repelentes. */
  | { readonly kind: 'lure'; readonly steps: number }
  /** Poké Flauta: despierta al equipo. */
  | { readonly kind: 'poke_flute' }
  /** Mapa (ItemUseOutOfBattle_TownMap) y Enlace a la Caja: lanzan su script (`GameConfig.field.scripts`). */
  | { readonly kind: 'field_script'; readonly script: 'townMap' | 'boxLink' | 'collection' }
  /** Más PP / PP Máximos: sube los PP máximos de un movimiento. */
  | { readonly kind: 'pp_up'; readonly max: boolean }
  /** Cañas de pescar: hay que mirar al agua (ItemUseOutOfBattle_Rod). */
  | { readonly kind: 'fishing'; readonly rod: 'old' | 'good' | 'super' }
  /** Bicis: subir o bajar (ItemUseOutOfBattle_Bike). */
  | { readonly kind: 'bike'; readonly bike: 'mach' | 'acro' }
  /** Estuche de Pokécubos (ItemUseOutOfBattle_PokeblockCase): abre el estuche. */
  | { readonly kind: 'pokeblock_case' }
  /** Bayas que quitan EV y suben la amistad (ItemUseOutOfBattle_ReduceEV). */
  | { readonly kind: 'ev_reduce'; readonly stat: 'hp' | 'attack' | 'defense' | 'speed' | 'spAttack' | 'spDefense'; readonly amount: number; readonly friendship: readonly [number, number, number] }
  /** Zahorí: señala el objeto escondido más cercano (ItemUseOutOfBattle_Itemfinder). */
  | { readonly kind: 'itemfinder' }
  /** El Buscapelea (`vsSeeker.chargingFlag`). */
  | { readonly kind: 'vs_seeker' }
  /** Flauta Blanca (más encuentros) y Flauta Negra (menos), hasta cambiar de mapa. */
  | { readonly kind: 'encounter_flute'; readonly rate: 'up' | 'down' }
  /** Monedero y Bote de Polvo: dicen cuánto hay. */
  | { readonly kind: 'counter'; readonly of: 'coins' | 'berry_powder' }
  /** Cambia la forma de quien lo usa (ItemUseOutOfBattle_FormChange: el Meteorito con Deoxys). */
  | { readonly kind: 'form_change' }
  /** Cambia la forma según la opción elegida (Catálogo Rotom, Cubo Zygarde); el menú está en `GameConfig.formItems`. */
  | { readonly kind: 'form_menu' }
  /** Une dos Pokémon o los separa (ItemUseOutOfBattle_Fusion). */
  | { readonly kind: 'fusion' }
  /** Enciende y apaga la experiencia para todo el equipo (`expShare.keyItem`). */
  | { readonly kind: 'exp_share' }
  /** El Memorín (FieldUseFunc_FameChecker): lo que se sabe de los famosos. */
  | { readonly kind: 'dossier' }
  /** El Poké Tele (FieldUseFunc_TeachyTv): sus lecciones. */
  | { readonly kind: 'lessons' }
  /** El Tubo MT-MO y el Saco Bayas (FieldUseFunc_TmCase, FieldUseFunc_BerryPouch): lo que hay en ese bolsillo, en su propia pantalla. */
  | { readonly kind: 'case'; readonly pocket: 'tm_hm' | 'berries' }
  | { readonly kind: 'none' };

export type ItemUsageContext = 'field' | 'battle' | 'both' | 'none';

/** Un objeto con lo que cambian las funciones opcionales encendidas. */
export const itemWith = (base: Item, features: FeatureConfig | undefined): Item => {
  const from = features ? { features } : {};
  const item = describedWith(base, features);
  const machine = item.effect.kind === 'teach_move' && !item.reusable && feature(from, 'machines.reusable');
  const evolves = item.heldEvolution && feature(from, 'items.heldEvolution');
  const share = item.holdEffect === 'exp_share' && feature(from, 'expShare.keyItem');
  if (!machine && !evolves && !share) return item;
  return {
    ...item,
    ...(machine ? { reusable: true, important: true } : {}),
    ...(share ? { pocket: 'key_items' as const, price: 0, reusable: true, important: true, usage: 'field' as const, effect: { kind: 'exp_share' as const } } : {}),
    ...(evolves ? { effect: { kind: 'evolution' as const }, usage: 'field' as const } : {}),
  };
};

export interface Item extends Described {
  /** Hace evolucionar al que lo lleva; con `items.heldEvolution`, también desde la mochila. */
  readonly heldEvolution?: boolean;
  /** Importante (importance): no se puede dar, tirar ni vender, y solo se tiene uno. */
  readonly important?: boolean;
  readonly id: ItemId;
  readonly name: string;
  /** El nombre en plural (pluralName de items.h), si tiene uno propio. */
  readonly pluralName?: string;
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
  /** Objetos Recios (HOLD_EFFECT_POWER_ITEM): la estadística que pasan a la cría (secondaryId STAT_*). */
  readonly holdStat?: 'hp' | 'attack' | 'defense' | 'speed' | 'spAttack' | 'spDefense';
  /** holdEffectParam: porcentaje, fracción o cantidad del efecto (Baya Zidra 25, Restos…). */
  readonly holdParam?: number;
  /** Tipo del objeto (TYPE_*): el que potencia (Carbón) o el que resiste (Baya Caoca), las gemas y las tablas. */
  readonly holdType?: string;
  /** Sabor de las bayas que confunden a quien no le gusta (FLAVOR_*). */
  readonly holdFlavor?: string;
  /** Su número en la lista: el de la MT o MO y el de la baya. */
  readonly number?: number;
  /** Orden de su tipo al ordenar la mochila por tipo (sortType: ITEM_TYPE_*); sin él, va al final. */
  readonly sortType?: number;
  /** Potencia de Lanzamiento con este objeto (flingPower). */
  readonly flingPower?: number;
  /** Don Natural con esta baya: tipo y potencia (gBerries). */
  readonly naturalGift?: { readonly type: string; readonly power: number };
}
