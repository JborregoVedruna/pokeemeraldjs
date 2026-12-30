import { text } from '../../shared/Texts';
import { domainError, err, ok, type Result } from '../../shared/Result';
import { MAX_STACK, type ItemStack } from '../items/Inventory';
import type { Item, ItemId } from '../items/Item';
import type { PlayerState } from '../player/PlayerState';
import { tryFormChange } from '../pokemon/FormChanges';
import type { Species } from '../pokemon/Species';
import { withoutDrink } from '../athletics/AthleticDay';
import { withoutCapsule } from '../seals/Seals';
import { MAX_PARTY_SIZE, PokemonInstance, type PokemonData } from '../pokemon/PokemonInstance';

/** TOTAL_BOXES_COUNT e IN_BOX_COUNT (include/pokemon_storage_system.h). */
export const TOTAL_BOXES = 14;
export const BOX_SIZE = 30;
/** PC_ITEMS_COUNT (include/constants/global.h). */
export const PC_ITEM_SLOTS = 50;

/** El nombre de una caja: el que le puso el jugador o el suyo. */
export const boxName = (player: PlayerState, box: number): string => player.data.boxNames?.[box] ?? text('pc.default_box_name', { number: box + 1 });
/** La última caja que se abrió. */
export const currentBox = (player: PlayerState): number => player.data.currentBox ?? 0;

/**
 * Los 30 huecos de una caja (IN_BOX_COUNT), con null en los vacíos: como en el original, un Pokémon se queda en el
 * hueco donde se deja y al sacarlo queda el hueco libre. Las partidas antiguas (cajas sin huecos) valen igual.
 */
export const boxSlots = (player: PlayerState, box: number): readonly (PokemonData | null)[] => {
  const stored = player.data.boxes[box] ?? [];
  return Array.from({ length: BOX_SIZE }, (_, i) => stored[i] ?? null);
};

/** Los Pokémon de una caja, sin los huecos (para contar o recorrer). */
export const boxContents = (player: PlayerState, box: number): readonly PokemonData[] =>
  (player.data.boxes[box] ?? []).filter((m): m is PokemonData => !!m);

/** El Pokémon de un hueco de una caja. */
export const monAtSlot = (player: PlayerState, box: number, slot: number): PokemonData | null => player.data.boxes[box]?.[slot] ?? null;

/** El primer hueco libre de una caja (-1 si está llena). */
export const firstEmptySlot = (player: PlayerState, box: number): number => boxSlots(player, box).findIndex((m) => !m);

/**
 * Al guardar en una caja: en pokeemerald-expansion (OW_PC_HEAL = GEN_LATEST, Gen 8+) ya no se curan, se quedan
 * con sus PS y su estado.
 */
const boxed = (mon: PokemonData): PokemonData => mon;

/** Cambia los huecos de una caja (se guardan sin los vacíos del final). */
export const replaceBox = (player: PlayerState, box: number, slots: readonly (PokemonData | null)[]): PlayerState => {
  const boxes = Array.from({ length: Math.max(player.data.boxes.length, box + 1) }, (_, i) => player.data.boxes[i] ?? []);
  const trimmed = [...slots.slice(0, BOX_SIZE)];
  while (trimmed.length > 0 && !trimmed[trimmed.length - 1]) trimmed.pop();
  // La cápsula con sellos se queda fuera: es de la bola de los que van en el equipo. Lo que hacía el zumo también se pierde.
  boxes[box] = trimmed.map((m) => (m ? withoutDrink(withoutCapsule(m)) : null));
  return player.with({ boxes });
};

/** Pone un Pokémon (o null, para vaciarlo) en un hueco de una caja. */
const setSlot = (player: PlayerState, box: number, slot: number, mon: PokemonData | null): PlayerState => {
  const slots = [...boxSlots(player, box)];
  slots[slot] = mon;
  return replaceBox(player, box, slots);
};

/**
 * Guarda un Pokémon recibido con el equipo lleno (captura o regalo): en el primer hueco libre de la caja actual o,
 * si está llena, de la siguiente con sitio (como SendMonToPC). Devuelve la caja y el hueco.
 */
export const storeMon = (player: PlayerState, mon: PokemonData): Result<{ readonly player: PlayerState; readonly box: number; readonly index: number }> => {
  const start = currentBox(player);
  for (let i = 0; i < TOTAL_BOXES; i++) {
    const box = (start + i) % TOTAL_BOXES;
    const slot = firstEmptySlot(player, box);
    if (slot >= 0) return ok({ player: setSlot(player, box, slot, boxed(mon)), box, index: slot });
  }
  return err(domainError('storage.full', 'No queda sitio en el PC'));
};

/** ¿Quedaría el equipo sin ningún Pokémon capaz de luchar al quitar este? */
const isLastAble = (player: PlayerState, partyIndex: number): boolean =>
  !player.party.some((p, i) => i !== partyIndex && !p.isFainted);

/** DEJAR: del equipo al primer hueco libre de la caja. */
export const deposit = (player: PlayerState, partyIndex: number, box: number): Result<PlayerState> => {
  const mon = player.data.party[partyIndex];
  if (!mon) return err(domainError('storage.no_pokemon', 'No hay Pokémon en ese hueco'));
  if (isLastAble(player, partyIndex)) return err(domainError('storage.last_pokemon', '¡Es tu último Pokémon!'));
  const slot = firstEmptySlot(player, box);
  if (slot < 0) return err(domainError('storage.box_full', 'La caja está llena'));
  const party = player.party.filter((_, i) => i !== partyIndex);
  const moved = player.withParty(party);
  if (!moved.ok) return moved;
  return ok(setSlot(moved.value, box, slot, boxed(mon)).with({ currentBox: box }));
};

/** SACAR: del hueco de la caja al final del equipo; el hueco queda libre. */
export const withdraw = (player: PlayerState, box: number, index: number): Result<PlayerState> => {
  const mon = monAtSlot(player, box, index);
  if (!mon) return err(domainError('storage.no_pokemon', 'No hay Pokémon en ese hueco'));
  if (player.data.party.length >= MAX_PARTY_SIZE) return err(domainError('storage.party_full', 'Tu equipo está completo'));
  const added = player.withParty([...player.party, PokemonInstance.create(mon)]);
  if (!added.ok) return added;
  return ok(setSlot(added.value, box, index, null).with({ currentBox: box }));
};

/** Pasa un Pokémon de una caja al primer hueco libre de otra. */
export const moveBetweenBoxes = (player: PlayerState, from: number, index: number, to: number): Result<PlayerState> => {
  const mon = monAtSlot(player, from, index);
  if (!mon) return err(domainError('storage.no_pokemon', 'No hay Pokémon en ese hueco'));
  if (from === to) return ok(player);
  const slot = firstEmptySlot(player, to);
  if (slot < 0) return err(domainError('storage.box_full', 'La caja está llena'));
  return ok(setSlot(setSlot(player, from, index, null), to, slot, mon));
};

/** Libera a un Pokémon de una caja. Falla si el hueco está vacío. */
export const release = (player: PlayerState, box: number, index: number): Result<PlayerState> => {
  if (!monAtSlot(player, box, index)) return err(domainError('storage.no_pokemon', 'No hay Pokémon en ese hueco'));
  return ok(setSlot(player, box, index, null));
};

/** Quita el objeto que lleva un Pokémon de una caja y lo mete en la mochila. */
export const takeHeldItem = (player: PlayerState, box: number, index: number, item: Item): Result<PlayerState> => {
  const mon = monAtSlot(player, box, index);
  if (!mon?.heldItemId) return err(domainError('storage.no_item', 'No lleva ningún objeto'));
  const added = player.inventory.add(item.pocket, item.id, 1);
  if (!added.ok) return err(domainError('storage.bag_full', 'No hay sitio en la MOCHILA'));
  return ok(setSlot(player.withInventory(added.value), box, index, { ...mon, heldItemId: null }));
};

// ---- Mover con la mano (MOVER POKéMON) ---------------------------------------

/** Un sitio del PC: un hueco del equipo o de una caja. */
export type StorageLoc = { readonly area: 'party'; readonly index: number } | { readonly area: 'box'; readonly box: number; readonly index: number };

/** Quien hay en ese sitio del equipo o de una caja, o `null`. */
export const monAt = (player: PlayerState, loc: StorageLoc): PokemonData | null =>
  (loc.area === 'party' ? player.data.party[loc.index] : monAtSlot(player, loc.box, loc.index)) ?? null;

/**
 * Coge el Pokémon de un sitio (queda en la mano): el equipo se compacta y en la caja queda el hueco libre. No se
 * puede coger el último Pokémon del equipo capaz de luchar (MSG_LAST_POKE).
 */
export const takeMon = (player: PlayerState, loc: StorageLoc): Result<{ readonly player: PlayerState; readonly mon: PokemonData }> => {
  const mon = monAt(player, loc);
  if (!mon) return err(domainError('storage.no_pokemon', 'No hay Pokémon en ese hueco'));
  if (loc.area === 'party') {
    if (isLastAble(player, loc.index)) return err(domainError('storage.last_pokemon', '¡Es tu último Pokémon!'));
    const moved = player.withParty(player.party.filter((_, i) => i !== loc.index));
    return moved.ok ? ok({ player: moved.value, mon }) : moved;
  }
  return ok({ player: setSlot(player, loc.box, loc.index, null), mon });
};

/**
 * Deja el Pokémon de la mano en un sitio: si hay otro, se cambian (el otro pasa a la mano). En el equipo, un hueco
 * vacío es el siguiente al último; en una caja, el Pokémon se queda en el hueco elegido.
 */
export const putMon = (player: PlayerState, mon: PokemonData, loc: StorageLoc): Result<{ readonly player: PlayerState; readonly swapped: PokemonData | null }> => {
  if (loc.area === 'party') {
    const party = [...player.party];
    const current = party[loc.index];
    if (current) {
      party[loc.index] = PokemonInstance.create(mon);
      const done = player.withParty(party);
      return done.ok ? ok({ player: done.value, swapped: current.toJSON() }) : done;
    }
    if (party.length >= MAX_PARTY_SIZE) return err(domainError('storage.party_full', 'Tu equipo está completo'));
    const done = player.withParty([...party, PokemonInstance.create(mon)]);
    return done.ok ? ok({ player: done.value, swapped: null }) : done;
  }
  if (loc.index < 0 || loc.index >= BOX_SIZE) return err(domainError('storage.no_pokemon', 'No hay ese hueco'));
  const current = monAtSlot(player, loc.box, loc.index);
  return ok({ player: setSlot(player, loc.box, loc.index, boxed(mon)), swapped: current });
};

// ---- Mover varios a la vez (mano amarilla) --------------------------------------

/** Un rectángulo de huecos de una caja. */
export interface BoxArea {
  readonly column: number;
  readonly row: number;
  readonly columns: number;
  readonly rows: number;
}
export const BOX_COLUMNS = 6;
export const BOX_ROWS = BOX_SIZE / BOX_COLUMNS;

/** El rectángulo entre dos huecos de una caja. */
export const areaBetween = (from: number, to: number): BoxArea => {
  const [c1, c2, r1, r2] = [from % BOX_COLUMNS, to % BOX_COLUMNS, Math.floor(from / BOX_COLUMNS), Math.floor(to / BOX_COLUMNS)];
  return { column: Math.min(c1, c2), row: Math.min(r1, r2), columns: Math.abs(c1 - c2) + 1, rows: Math.abs(r1 - r2) + 1 };
};
/** Sus huecos, de izquierda a derecha y de arriba abajo. */
export const areaSlots = (area: BoxArea): number[] =>
  Array.from({ length: area.columns * area.rows }, (_, i) => (area.row + Math.floor(i / area.columns)) * BOX_COLUMNS + area.column + (i % area.columns));
/** El mismo rectángulo un paso más allá; null si se sale de la caja (MultiMove_TryMoveGroup). */
export const moveArea = (area: BoxArea, direction: 'up' | 'down' | 'left' | 'right'): BoxArea | null => {
  const column = area.column + (direction === 'left' ? -1 : direction === 'right' ? 1 : 0);
  const row = area.row + (direction === 'up' ? -1 : direction === 'down' ? 1 : 0);
  return column < 0 || row < 0 || column + area.columns > BOX_COLUMNS || row + area.rows > BOX_ROWS ? null : { ...area, column, row };
};

/** Coge los de un rectángulo: sus huecos (con los vacíos) quedan libres. */
export const takeArea = (player: PlayerState, box: number, area: BoxArea): { readonly player: PlayerState; readonly mons: readonly (PokemonData | null)[] } => {
  const slots = [...boxSlots(player, box)];
  const mons = areaSlots(area).map((i) => slots[i] ?? null);
  for (const i of areaSlots(area)) slots[i] = null;
  return { player: replaceBox(player, box, slots), mons };
};
/** Los deja en otro rectángulo igual: ninguno puede caer sobre otro Pokémon (MultiMove_CanPlaceSelection). */
export const putArea = (player: PlayerState, box: number, area: BoxArea, mons: readonly (PokemonData | null)[]): Result<PlayerState> => {
  // En uno de otro tamaño se perderían los que no quepan.
  if (areaSlots(area).length !== mons.length) return err(domainError('storage.area_size', 'El rectángulo no es del mismo tamaño'));
  const slots = [...boxSlots(player, box)];
  for (const [k, i] of areaSlots(area).entries()) {
    const mon = mons[k];
    if (!mon) continue;
    if (slots[i]) return err(domainError('storage.occupied', 'Ahí ya hay un Pokémon'));
    slots[i] = boxed(mon);
  }
  return ok(replaceBox(player, box, slots));
};

/** Dónde está un Pokémon (equipo o cajas) por su uid. */
export const findMon = (player: PlayerState, uid: string): StorageLoc | null => {
  const index = player.data.party.findIndex((m) => m.uid === uid);
  if (index >= 0) return { area: 'party', index };
  for (let box = 0; box < TOTAL_BOXES; box++) {
    const i = (player.data.boxes[box] ?? []).findIndex((m) => m?.uid === uid);
    if (i >= 0) return { area: 'box', box, index: i };
  }
  return null;
};

/** Sustituye el Pokémon de un sitio ocupado por otro (aprender un movimiento, intercambios del juego). */
export const replaceMonAt = (player: PlayerState, loc: StorageLoc, mon: PokemonData): PlayerState => {
  if (loc.area === 'party') return player.with({ party: player.data.party.map((m, i) => (i === loc.index ? mon : m)) });
  return monAtSlot(player, loc.box, loc.index) ? setSlot(player, loc.box, loc.index, boxed(mon)) : player;
};

/** Quita un Pokémon de un hueco de una caja (sin más reglas: guardería con chooseboxmon). */
export const clearSlot = (player: PlayerState, box: number, slot: number): PlayerState => setSlot(player, box, slot, null);

/** Le cambia datos a quien hay en ese sitio. */
const updateAt = (player: PlayerState, loc: StorageLoc, change: Partial<PokemonData>): PlayerState => {
  if (loc.area === 'party') {
    const party = player.data.party.map((m, i) => (i === loc.index ? { ...m, ...change } : m));
    return player.with({ party });
  }
  const mon = monAtSlot(player, loc.box, loc.index);
  return mon ? setSlot(player, loc.box, loc.index, { ...mon, ...change }) : player;
};
/** Cambia el objeto de un Pokémon de cualquier sitio (null lo quita). */
export const setHeldItemAt = (player: PlayerState, loc: StorageLoc, itemId: ItemId | null): PlayerState => updateAt(player, loc, { heldItemId: itemId });
/** Las marcas de un Pokémon de cualquier sitio (MON_DATA_MARKINGS). */
export const setMarkingsAt = (player: PlayerState, loc: StorageLoc, markings: number): PlayerState => updateAt(player, loc, { markings });

/**
 * SetMonFormPSS: las formas que cambian al mover en el PC. Al dejar uno en el equipo, FORM_CHANGE_WITHDRAW; en una caja,
 * FORM_CHANGE_DEPOSIT; y al darle o quitarle un objeto, FORM_CHANGE_ITEM_HOLD.
 */
export const settleForms = (before: PlayerState, after: PlayerState, speciesOf: (id: string) => Species | undefined): PlayerState => {
  const old = new Map<string, { area: 'party' | 'box'; held: string | null }>();
  before.data.party.forEach((m) => old.set(m.uid, { area: 'party', held: m.heldItemId }));
  before.data.boxes.forEach((box) => box.forEach((m) => m && old.set(m.uid, { area: 'box', held: m.heldItemId })));
  const settle = (mon: PokemonData, area: 'party' | 'box'): PokemonData => {
    const was = old.get(mon.uid);
    if (!was || was.area !== area) return tryFormChange(mon, area === 'party' ? 'withdraw' : 'deposit', speciesOf);
    return was.held === mon.heldItemId ? mon : tryFormChange(mon, 'item_hold', speciesOf);
  };
  let changed = false;
  const apply = (mon: PokemonData, area: 'party' | 'box'): PokemonData => {
    const next = settle(mon, area);
    if (next !== mon) changed = true;
    return next;
  };
  const party = after.data.party.map((m) => apply(m, 'party'));
  const boxes = after.data.boxes === before.data.boxes ? after.data.boxes : after.data.boxes.map((box) => box.map((m) => (m ? apply(m, 'box') : m)));
  return changed ? after.with({ party, boxes }) : after;
};

// ---- PC de objetos ---------------------------------------------------------

/** Los objetos guardados en el PC. */
export const pcItems = (player: PlayerState): readonly ItemStack[] => player.data.pcItems ?? [];

/** Cuántos hay de un objeto en el PC. */
const pcQuantity = (player: PlayerState, id: ItemId): number => pcItems(player).find((s) => s.itemId === id)?.quantity ?? 0;

/** Deja en el PC esa cantidad de un objeto; con 0, lo quita. */
const withPcItem = (player: PlayerState, id: ItemId, quantity: number): PlayerState => {
  const stacks = pcItems(player);
  const exists = stacks.some((s) => s.itemId === id);
  const next = quantity <= 0
    ? stacks.filter((s) => s.itemId !== id)
    : exists ? stacks.map((s) => (s.itemId === id ? { itemId: id, quantity } : s)) : [...stacks, { itemId: id, quantity }];
  return player.with({ pcItems: next });
};

/** Dejar objetos de la mochila en el PC (los objetos clave no se guardan aquí). */
export const depositItem = (player: PlayerState, item: Item, quantity: number): Result<PlayerState> => {
  if (item.pocket === 'key_items') return err(domainError('storage.key_item', 'Los objetos clave no se pueden guardar'));
  const have = pcQuantity(player, item.id);
  if (have + quantity > MAX_STACK) return err(domainError('storage.pc_full', 'No caben más en el PC'));
  if (have === 0 && pcItems(player).length >= PC_ITEM_SLOTS) return err(domainError('storage.pc_full', 'No queda sitio en el PC'));
  const removed = player.inventory.remove(item.pocket, item.id, quantity);
  if (!removed.ok) return removed;
  return ok(withPcItem(player.withInventory(removed.value), item.id, have + quantity));
};

/** Saca objetos del PC a la mochila. Falla si no hay tantos o no caben. */
export const withdrawItem = (player: PlayerState, item: Item, quantity: number): Result<PlayerState> => {
  const have = pcQuantity(player, item.id);
  if (quantity <= 0 || quantity > have) return err(domainError('storage.not_enough', 'No hay tantos en el PC'));
  const added = player.inventory.add(item.pocket, item.id, quantity);
  if (!added.ok) return err(domainError('storage.bag_full', 'No hay sitio en la MOCHILA'));
  return ok(withPcItem(player.withInventory(added.value), item.id, have - quantity));
};

/** Deja en el PC objetos que no salen de la bolsa (AddPCItem). Falla si no caben. */
export const addPcItem = (player: PlayerState, id: ItemId, quantity: number): Result<PlayerState> => {
  const have = pcQuantity(player, id);
  // Ni más de lo que cabe en un hueco, ni un hueco más de los que hay.
  if (have + quantity > MAX_STACK || (have === 0 && pcItems(player).length >= PC_ITEM_SLOTS)) return err(domainError('storage.pc_full', 'No queda sitio en el PC'));
  return ok(withPcItem(player, id, have + quantity));
};

/** Tira objetos del PC. Falla si no hay tantos. */
export const tossPcItem = (player: PlayerState, item: Item, quantity: number): Result<PlayerState> => {
  const have = pcQuantity(player, item.id);
  if (quantity <= 0 || quantity > have) return err(domainError('storage.not_enough', 'No hay tantos en el PC'));
  return ok(withPcItem(player, item.id, have - quantity));
};
