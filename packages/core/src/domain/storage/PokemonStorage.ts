import { domainError, err, ok, type Result } from '../../shared/Result';
import { MAX_STACK, type ItemStack } from '../items/Inventory';
import type { Item, ItemId } from '../items/Item';
import type { PlayerState } from '../player/PlayerState';
import { MAX_PARTY_SIZE, PokemonInstance, type PokemonData } from '../pokemon/PokemonInstance';

/** TOTAL_BOXES_COUNT e IN_BOX_COUNT (include/pokemon_storage_system.h). */
export const TOTAL_BOXES = 14;
export const BOX_SIZE = 30;
/** PC_ITEMS_COUNT (include/constants/global.h). */
export const PC_ITEM_SLOTS = 50;

export const boxName = (player: PlayerState, box: number): string => player.data.boxNames?.[box] ?? `CAJA ${box + 1}`;
export const boxContents = (player: PlayerState, box: number): readonly PokemonData[] => player.data.boxes[box] ?? [];
export const currentBox = (player: PlayerState): number => player.data.currentBox ?? 0;

/** En la GBA los Pokémon de las cajas no guardan PS ni estado: al guardarlos se curan. */
const boxed = (mon: PokemonData): PokemonData => ({ ...mon, currentHp: mon.stats.hp, status: { kind: 'none' } });

const withBox = (player: PlayerState, box: number, contents: readonly PokemonData[]): PlayerState => {
  const boxes = Array.from({ length: Math.max(player.data.boxes.length, box + 1) }, (_, i) => player.data.boxes[i] ?? []);
  boxes[box] = contents;
  return player.with({ boxes });
};

/**
 * Guarda un Pokémon recibido con el equipo lleno (captura o regalo): en la caja
 * actual o, si está llena, en la siguiente con sitio (como SendMonToPC).
 */
export const storeMon = (player: PlayerState, mon: PokemonData): Result<{ readonly player: PlayerState; readonly box: number }> => {
  const start = currentBox(player);
  for (let i = 0; i < TOTAL_BOXES; i++) {
    const box = (start + i) % TOTAL_BOXES;
    const contents = boxContents(player, box);
    if (contents.length < BOX_SIZE) return ok({ player: withBox(player, box, [...contents, boxed(mon)]), box });
  }
  return err(domainError('storage.full', 'No queda sitio en el PC'));
};

/** ¿Quedaría el equipo sin ningún Pokémon capaz de luchar al quitar este? */
const isLastAble = (player: PlayerState, partyIndex: number): boolean =>
  !player.party.some((p, i) => i !== partyIndex && !p.isFainted);

export const deposit = (player: PlayerState, partyIndex: number, box: number): Result<PlayerState> => {
  const mon = player.data.party[partyIndex];
  if (!mon) return err(domainError('storage.no_pokemon', 'No hay Pokémon en ese hueco'));
  if (isLastAble(player, partyIndex)) return err(domainError('storage.last_pokemon', '¡Es tu último Pokémon!'));
  const contents = boxContents(player, box);
  if (contents.length >= BOX_SIZE) return err(domainError('storage.box_full', 'La caja está llena'));
  const party = player.party.filter((_, i) => i !== partyIndex);
  const moved = player.withParty(party);
  if (!moved.ok) return moved;
  return ok(withBox(moved.value, box, [...contents, boxed(mon)]).with({ currentBox: box }));
};

export const withdraw = (player: PlayerState, box: number, index: number): Result<PlayerState> => {
  const contents = boxContents(player, box);
  const mon = contents[index];
  if (!mon) return err(domainError('storage.no_pokemon', 'No hay Pokémon en ese hueco'));
  if (player.data.party.length >= MAX_PARTY_SIZE) return err(domainError('storage.party_full', 'Tu equipo está completo'));
  const added = player.withParty([...player.party, PokemonInstance.create(mon)]);
  if (!added.ok) return added;
  return ok(withBox(added.value, box, contents.filter((_, i) => i !== index)).with({ currentBox: box }));
};

export const moveBetweenBoxes = (player: PlayerState, from: number, index: number, to: number): Result<PlayerState> => {
  const source = boxContents(player, from);
  const mon = source[index];
  if (!mon) return err(domainError('storage.no_pokemon', 'No hay Pokémon en ese hueco'));
  if (from === to) return ok(player);
  const target = boxContents(player, to);
  if (target.length >= BOX_SIZE) return err(domainError('storage.box_full', 'La caja está llena'));
  return ok(withBox(withBox(player, from, source.filter((_, i) => i !== index)), to, [...target, mon]));
};

export const release = (player: PlayerState, box: number, index: number): Result<PlayerState> => {
  const contents = boxContents(player, box);
  if (!contents[index]) return err(domainError('storage.no_pokemon', 'No hay Pokémon en ese hueco'));
  return ok(withBox(player, box, contents.filter((_, i) => i !== index)));
};

/** Quita el objeto que lleva un Pokémon de una caja y lo mete en la mochila. */
export const takeHeldItem = (player: PlayerState, box: number, index: number, item: Item): Result<PlayerState> => {
  const contents = boxContents(player, box);
  const mon = contents[index];
  if (!mon?.heldItemId) return err(domainError('storage.no_item', 'No lleva ningún objeto'));
  const added = player.inventory.add(item.pocket, item.id, 1);
  if (!added.ok) return err(domainError('storage.bag_full', 'No hay sitio en la MOCHILA'));
  return ok(withBox(player.withInventory(added.value), box, contents.map((m, i) => (i === index ? { ...m, heldItemId: null } : m))));
};

// ---- PC de objetos ---------------------------------------------------------

export const pcItems = (player: PlayerState): readonly ItemStack[] => player.data.pcItems ?? [];

const pcQuantity = (player: PlayerState, id: ItemId): number => pcItems(player).find((s) => s.itemId === id)?.quantity ?? 0;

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

export const withdrawItem = (player: PlayerState, item: Item, quantity: number): Result<PlayerState> => {
  const have = pcQuantity(player, item.id);
  if (quantity <= 0 || quantity > have) return err(domainError('storage.not_enough', 'No hay tantos en el PC'));
  const added = player.inventory.add(item.pocket, item.id, quantity);
  if (!added.ok) return err(domainError('storage.bag_full', 'No hay sitio en la MOCHILA'));
  return ok(withPcItem(player.withInventory(added.value), item.id, have - quantity));
};

export const tossPcItem = (player: PlayerState, item: Item, quantity: number): Result<PlayerState> => {
  const have = pcQuantity(player, item.id);
  if (quantity <= 0 || quantity > have) return err(domainError('storage.not_enough', 'No hay tantos en el PC'));
  return ok(withPcItem(player, item.id, have - quantity));
};
