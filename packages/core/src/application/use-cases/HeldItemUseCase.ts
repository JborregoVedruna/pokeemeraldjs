import { pyramidBagFull } from '../../domain/frontier/Pyramid';
import { isMailItem } from '../../domain/items/Mail';
import { ok, err, domainError, type Result } from '../../shared/Result';
import { ItemId } from '../../domain/items/Item';
import { tryFormChange } from '../../domain/pokemon/FormChanges';
import { PokemonInstance } from '../../domain/pokemon/PokemonInstance';
import type { SpeciesId } from '../../domain/pokemon/Species';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';

/**
 * Objetos equipados desde el equipo (OBJETO > DAR / QUITAR de party_menu.c): dar un objeto de la mochila a un
 * Pokémon (si ya llevaba uno, vuelve a la mochila) o quitárselo. Fuera de combate.
 */
export class HeldItemUseCase {
  constructor(
    private readonly session: GameSession,
    private readonly data: IDataRepositoryPort,
    private readonly events: IEventPublisherPort,
  ) {}

  /** Le equipa un objeto a uno del equipo. Devuelve el que llevaba antes. */
  async give(partyIndex: number, itemId: string): Promise<Result<{ readonly previous: string | null }>> {
    if (this.session.mode === 'battle') return err(domainError('party.in_battle', 'No se puede durante un combate'));
    const player = this.session.requirePlayer();
    const mon = player.party[partyIndex];
    if (!mon || mon.data.isEgg) return err(domainError('party.bad_index', 'Posición del equipo no válida'));
    const item = await this.data.getItem(ItemId(itemId)).catch(() => null);
    if (!item) return err(domainError('item.unknown', 'Objeto desconocido.'));
    // Cartas: se escriben y se dan con MailService; con una carta puesta, hay que quitarla antes.
    const mail = (await this.data.getGameConfig().catch(() => null))?.mail;
    if (isMailItem(mail, mon.data.heldItemId)) return err(domainError('mail.remove_first', 'gText_RemoveMailBeforeItem'));
    if (isMailItem(mail, itemId)) return err(domainError('mail.write_first', 'gText_CantWriteMail'));
    const removed = player.inventory.remove(item.pocket, item.id, 1);
    if (!removed.ok) return removed;
    let inventory = removed.value;
    const previous = mon.data.heldItemId ?? null;
    if (previous) {
      const old = await this.data.getItem(ItemId(previous)).catch(() => null);
      const added = old ? inventory.add(old.pocket, old.id, 1) : null;
      if (!added?.ok) return err(domainError('inventory.full', 'No cabe el objeto que llevaba'));
      inventory = added.value;
    }
    const party = player.party.map((p, i) => (i === partyIndex ? p.with({ heldItemId: item.id as string }) : p));
    return this.commit(player.withInventory(inventory), await this.holdForm(party, partyIndex), { previous });
  }

  /** Le quita el objeto y lo guarda en la mochila. */
  async take(partyIndex: number): Promise<Result<{ readonly item: string }>> {
    if (this.session.mode === 'battle') return err(domainError('party.in_battle', 'No se puede durante un combate'));
    const player = this.session.requirePlayer();
    const mon = player.party[partyIndex];
    const held = mon?.data.heldItemId;
    if (!mon || !held) return err(domainError('storage.no_item', 'No lleva ningún objeto'));
    if (isMailItem((await this.data.getGameConfig().catch(() => null))?.mail, held)) return err(domainError('mail.use_mail_menu', 'gText_DoWhatWithMail'));
    const item = await this.data.getItem(ItemId(held)).catch(() => null);
    if (item && pyramidBagFull(player, held)) return err(domainError('storage.bag_full', 'No hay sitio en la MOCHILA'));
    const added = item ? player.inventory.add(item.pocket, item.id, 1) : null;
    if (!added?.ok) return err(domainError('storage.bag_full', 'No hay sitio en la MOCHILA'));
    const party = player.party.map((p, i) => (i === partyIndex ? p.with({ heldItemId: null }) : p));
    return this.commit(player.withInventory(added.value), await this.holdForm(party, partyIndex), { item: held });
  }

  /** TryItemHoldFormChange: Arceus, Silvally, Giratina, Genesect, Ogerpon… */
  private async holdForm(party: readonly PokemonInstance[], index: number): Promise<readonly PokemonInstance[]> {
    const species = await this.data.getAllSpecies();
    return party.map((p, i) => (i === index ? PokemonInstance.create(tryFormChange(p.data, 'item_hold', (id) => species.get(id as SpeciesId))) : p));
  }

  /** Guarda al jugador con el equipo cambiado, avisa y devuelve ese valor. */
  private commit<T>(player: ReturnType<GameSession['requirePlayer']>, party: Parameters<ReturnType<GameSession['requirePlayer']>['withParty']>[0], value: T): Result<T> {
    const updated = player.withParty(party);
    if (!updated.ok) return updated;
    this.session.player = updated.value;
    this.events.publish({ type: 'party.changed', party: updated.value.data.party });
    this.events.publish({ type: 'inventory.changed', itemId: ItemId(''), quantity: 0, inventory: updated.value.inventory.toJSON() });
    return ok(value);
  }
}
