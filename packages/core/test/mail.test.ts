import { describe, expect, it } from 'vitest';
import { EMPTY_GAME_CONFIG, GameSession, ItemId, MailService, type GameConfig, type IDataRepositoryPort } from '../src';
import { makePlayer, makePokemon } from './helpers';

// FASE 15, tanda 7: cartas y BUZÓN (party_menu.c, player_pc.c, mail.c).

const CONFIG: GameConfig = { ...EMPTY_GAME_CONFIG, mail: { items: ['orange_mail'], words: 9, pcSlots: 2, easyChatType: 4 } };
const ITEMS: Record<string, unknown> = {
  orange_mail: { id: 'orange_mail', name: 'ORANGE MAIL', pocket: 'items' },
  potion: { id: 'potion', name: 'POTION', pocket: 'items' },
};
const repo = {
  getGameConfig: async () => CONFIG,
  getItem: async (id: string) => {
    const item = ITEMS[id];
    if (!item) throw new Error('no');
    return item;
  },
} as unknown as IDataRepositoryPort;
const events = { publish: () => undefined, publishAll: () => undefined } as never;

const setup = () => {
  const session = new GameSession();
  const base = makePlayer({ x: 1, y: 1 }, 'down', [makePokemon('charmander', 10), makePokemon('squirtle', 10, undefined, { heldItemId: 'potion' })]);
  const bag = base.inventory.add('items', ItemId('orange_mail'), 3);
  if (!bag.ok) throw new Error(bag.error.message);
  session.player = base.withInventory(bag.value);
  return { session, mail: new MailService(session, repo, events) };
};

const WORDS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

describe('cartas', () => {
  it('se da escrita a un Pokémon sin objeto y guarda el mensaje; con objeto no puede', async () => {
    const { session, mail } = setup();
    expect((await mail.give(1, 'orange_mail', WORDS)).ok).toBe(false);
    expect((await mail.give(0, 'orange_mail', WORDS)).ok).toBe(true);
    const mon = session.requirePlayer().data.party[0]!;
    expect(mon.heldItemId).toBe('orange_mail');
    expect(mon.mail?.words).toEqual(WORDS);
    expect(mon.mail?.author).toBe(session.requirePlayer().data.name);
    expect(session.requirePlayer().inventory.quantityOf(ItemId('orange_mail'))).toBe(2);
  });

  it('al quitarla va al BUZÓN con su mensaje (si cabe) o a la MOCHILA sin él', async () => {
    const { session, mail } = setup();
    await mail.give(0, 'orange_mail', WORDS);
    expect((await mail.take(0, true)).ok).toBe(true);
    expect(mail.mailbox()).toHaveLength(1);
    expect(session.requirePlayer().data.party[0]!.heldItemId).toBeNull();
    await mail.give(0, 'orange_mail', WORDS);
    expect((await mail.take(0, false)).ok).toBe(true);
    expect(session.requirePlayer().inventory.quantityOf(ItemId('orange_mail'))).toBe(2);
    expect(mail.mailbox()).toHaveLength(1);
  });

  it('el BUZÓN se llena; desde él se pasa a la MOCHILA o se da a un Pokémon', async () => {
    const { session, mail } = setup();
    for (let i = 0; i < 2; i++) {
      await mail.give(0, 'orange_mail', WORDS);
      await mail.take(0, true);
    }
    await mail.give(0, 'orange_mail', WORDS);
    const full = await mail.take(0, true);
    expect(full.ok).toBe(false);
    if (!full.ok) expect(full.error.message).toBe('gText_PCMailboxFull');
    await mail.take(0, false);
    expect((await mail.mailboxToBag(0)).ok).toBe(true);
    expect((await mail.mailboxGive(0, 0)).ok).toBe(true);
    expect(session.requirePlayer().data.party[0]!.mail?.words).toEqual(WORDS);
    expect(mail.mailbox()).toHaveLength(0);
  });

  it('la que trae un Pokémon prestado viene ya escrita: sus renglones, en lugar de las palabras', async () => {
    const { mail } = setup();
    const written = { itemId: 'orange_mail', words: [], author: 'KIRK', authorId: 1, species: 'spearow' };
    expect(await mail.view(written)).not.toHaveProperty('lines');
    // Sin ese texto en los ficheros sale su clave, como en el resto del juego.
    expect(await mail.view({ ...written, letter: 'uno\\ndos' })).toMatchObject({ lines: ['uno', 'dos'], author: 'KIRK', species: 'spearow' });
  });
});
