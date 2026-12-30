import { domainError, err, ok, type Result } from '../../shared/Result';
import { EMPTY_GAME_CONFIG, type GameConfig } from '../../domain/config/GameConfig';
import { availableGroups, EC_EMPTY_WORD, wordText } from '../../domain/easychat/EasyChat';
import { ItemId } from '../../domain/items/Item';
import { isMailItem, type MailMessage } from '../../domain/items/Mail';
import { text } from '../../shared/Texts';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { EasyChatRequest, MailView } from '../ports/driven/IScriptPresenterPort';

/**
 * Cartas (party_menu.c, player_pc.c, mail.c): darlas escritas a un Pokémon, quitárselas (al BUZÓN del PC o a la
 * MOCHILA, perdiendo el mensaje) y el BUZÓN (a la MOCHILA o a un Pokémon). El mensaje va en el Pokémon que la lleva
 * (`PokemonData.mail`) o en el BUZÓN (`PlayerData.mailbox`).
 */
export class MailService {
  constructor(
    private readonly session: GameSession,
    private readonly data: IDataRepositoryPort,
    private readonly events: IEventPublisherPort,
  ) {}

  /** Los datos del juego. */
  private async config(): Promise<GameConfig> {
    return this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
  }

  /** ¿Ese objeto es una carta? */
  async isMail(itemId: string): Promise<boolean> {
    return isMailItem((await this.config()).mail, itemId);
  }

  /** Pantalla del sistema de frases para escribir una carta (EASY_CHAT_TYPE_MAIL), o null si el juego no tiene. */
  async composeRequest(): Promise<EasyChatRequest | null> {
    const config = await this.config();
    const mail = config.mail;
    const easyChat = await this.data.getEasyChat?.().catch(() => null);
    if (!mail || !easyChat) return null;
    const screen = easyChat.screens[String(mail.easyChatType)];
    return {
      title: screen?.title ?? '',
      columns: screen?.columns ?? 2,
      words: Array.from({ length: mail.words }, () => EC_EMPTY_WORD),
      groups: availableGroups(easyChat, config.easyChat, this.session.requirePlayer(), config.pokedex.nationalFlag),
    };
  }

  /** Lo que muestra la pantalla de leer la carta: el tipo, las palabras ya escritas, el autor y la especie. */
  async view(mail: MailMessage): Promise<MailView> {
    const easyChat = await this.data.getEasyChat?.().catch(() => null);
    return {
      itemId: mail.itemId,
      words: mail.words.map((w) => (easyChat ? wordText(easyChat, w) : '')),
      ...(mail.letter ? { lines: text(mail.letter).split('\n') } : {}),
      author: mail.author,
      species: mail.species,
      playerGender: this.session.requirePlayer().data.gender,
    };
  }

  /** El BUZÓN del PC. */
  mailbox(): readonly MailMessage[] {
    return this.session.requirePlayer().data.mailbox ?? [];
  }

  /** Dar una carta escrita a un Pokémon sin objeto (si lleva uno, "no puede llevar la carta"). */
  async give(partyIndex: number, itemId: string, words: readonly number[]): Promise<Result<void>> {
    const player = this.session.requirePlayer();
    const mon = player.party[partyIndex];
    if (!mon || mon.data.isEgg) return err(domainError('party.bad_index', 'Posición del equipo no válida'));
    if (mon.data.heldItemId) return err(domainError('mail.holding_item', 'gText_PkmnHoldingItemCantHoldMail'));
    if (!(await this.isMail(itemId))) return err(domainError('mail.not_mail', 'No es una carta'));
    const item = await this.data.getItem(ItemId(itemId)).catch(() => null);
    if (!item) return err(domainError('item.unknown', 'Objeto desconocido.'));
    const removed = player.inventory.remove(item.pocket, item.id, 1);
    if (!removed.ok) return removed;
    const message: MailMessage = { itemId, words: [...words], author: player.data.name, authorId: player.data.trainerId, species: String(mon.data.speciesId) };
    const party = player.party.map((p, i) => (i === partyIndex ? p.with({ heldItemId: itemId, mail: message }) : p));
    return this.commit(player.withInventory(removed.value), party);
  }

  /**
   * Quitar la carta a un Pokémon: al BUZÓN con su mensaje ("La carta se ha enviado al PC"), o a la MOCHILA sin él.
   * Con el BUZÓN lleno no se puede mandar al PC.
   */
  async take(partyIndex: number, toPc: boolean): Promise<Result<void>> {
    const config = await this.config();
    const player = this.session.requirePlayer();
    const mon = player.party[partyIndex];
    const held = mon?.data.heldItemId;
    if (!mon || !held || !isMailItem(config.mail, held)) return err(domainError('storage.no_item', 'No lleva ninguna carta'));
    const mailbox = player.data.mailbox ?? [];
    let next = player;
    if (toPc) {
      if (mailbox.length >= (config.mail?.pcSlots ?? 0)) return err(domainError('mail.mailbox_full', 'gText_PCMailboxFull'));
      const message = mon.data.mail ?? { itemId: held, words: [], author: player.data.name, authorId: player.data.trainerId, species: String(mon.data.speciesId) };
      next = next.with({ mailbox: [...mailbox, message] });
    } else {
      const item = await this.data.getItem(ItemId(held)).catch(() => null);
      const added = item ? next.inventory.add(item.pocket, item.id, 1) : null;
      if (!added?.ok) return err(domainError('storage.bag_full', 'No hay sitio en la MOCHILA'));
      next = next.withInventory(added.value);
    }
    const party = next.party.map((p, i) => (i === partyIndex ? p.with({ heldItemId: null, mail: null }) : p));
    return this.commit(next, party);
  }

  /** BUZÓN > A LA MOCHILA: la carta vuelve a la mochila sin su mensaje. */
  async mailboxToBag(index: number): Promise<Result<void>> {
    const player = this.session.requirePlayer();
    const mailbox = player.data.mailbox ?? [];
    const mail = mailbox[index];
    if (!mail) return err(domainError('mail.none', 'gText_NoMailHere'));
    const item = await this.data.getItem(ItemId(mail.itemId)).catch(() => null);
    const added = item ? player.inventory.add(item.pocket, item.id, 1) : null;
    if (!added?.ok) return err(domainError('storage.bag_full', 'player_pc.sText_NoRoomInBag'));
    return this.commit(player.withInventory(added.value).with({ mailbox: mailbox.filter((_, i) => i !== index) }), null);
  }

  /** BUZÓN > DAR: a un Pokémon sin objeto, con su mensaje. */
  async mailboxGive(index: number, partyIndex: number): Promise<Result<void>> {
    const player = this.session.requirePlayer();
    const mailbox = player.data.mailbox ?? [];
    const mail = mailbox[index];
    const mon = player.party[partyIndex];
    if (!mail) return err(domainError('mail.none', 'gText_NoMailHere'));
    if (!mon || mon.data.isEgg) return err(domainError('party.bad_index', 'Posición del equipo no válida'));
    if (mon.data.heldItemId) return err(domainError('mail.holding_item', 'gText_PkmnHoldingItemCantHoldMail'));
    const party = player.party.map((p, i) => (i === partyIndex ? p.with({ heldItemId: mail.itemId, mail }) : p));
    return this.commit(player.with({ mailbox: mailbox.filter((_, i) => i !== index) }), party);
  }

  /** Guarda al jugador con el equipo y las cartas cambiados, y avisa. */
  private commit(player: ReturnType<GameSession['requirePlayer']>, party: Parameters<ReturnType<GameSession['requirePlayer']>['withParty']>[0] | null): Result<void> {
    let next = player;
    if (party) {
      const updated = player.withParty(party);
      if (!updated.ok) return updated;
      next = updated.value;
    }
    this.session.player = next;
    this.events.publish({ type: 'party.changed', party: next.data.party });
    this.events.publish({ type: 'inventory.changed', itemId: ItemId(''), quantity: 0, inventory: next.inventory.toJSON() });
    return ok(undefined);
  }
}
