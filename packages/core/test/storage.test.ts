import { describe, expect, it } from 'vitest';
import {
  GameSession,
  InMemoryEventPublisher,
  PlayerPcFlow,
  PokemonStorageFlow,
  Storage,
  type IAudioPort,
  type IDataRepositoryPort,
  type IScriptPresenterPort,
  type Item,
} from '../src';
import { POKE_BALL, POTION, SPECIES, makePlayer, makePokemon } from './helpers';

const party = (n: number) => Array.from({ length: n }, (_, i) => makePokemon('zigzagoon', 5 + i));

describe('Storage (PC de almacenamiento)', () => {
  it('dejar cura al Pokémon; no se puede dejar el último que puede luchar', () => {
    const hurt = { ...makePokemon('zigzagoon', 5), currentHp: 1, status: { kind: 'poison' } as const };
    const fainted = { ...makePokemon('poochyena', 5), currentHp: 0 };
    const player = makePlayer({ x: 0, y: 0 }, 'down', [hurt, fainted]);
    expect(Storage.deposit(player, 0, 0).ok).toBe(false);
    const ok = Storage.deposit(player, 1, 2);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    const boxed = Storage.boxContents(ok.value, 2)[0];
    expect(boxed?.currentHp).toBe(boxed?.stats.hp);
    expect(ok.value.data.party).toHaveLength(1);
    expect(Storage.currentBox(ok.value)).toBe(2);
  });

  it('sacar: con el equipo lleno no deja; mover entre cajas y liberar', () => {
    const stored = Storage.storeMon(makePlayer({ x: 0, y: 0 }, 'down', party(6)), makePokemon('poochyena', 3));
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    const player = stored.value.player;
    expect(Storage.withdraw(player, 0, 0).ok).toBe(false);
    const moved = Storage.moveBetweenBoxes(player, 0, 0, 5);
    expect(moved.ok && Storage.boxContents(moved.value, 5).length).toBe(1);
    const released = Storage.release(player, 0, 0);
    expect(released.ok && Storage.boxContents(released.value, 0).length).toBe(0);
  });

  it('una caja llena hace que las capturas vayan a la siguiente', () => {
    const full = Array.from({ length: Storage.BOX_SIZE }, () => makePokemon('zigzagoon', 2));
    const player = makePlayer({ x: 0, y: 0 }, 'down', [], { boxes: [full] });
    const stored = Storage.storeMon(player, makePokemon('poochyena', 3));
    expect(stored.ok && stored.value.box).toBe(1);
  });

  it('PC de objetos: dejar, sacar y tirar', () => {
    const player = makePlayer({ x: 0, y: 0 }, 'down', [], {
      inventory: { items: [{ itemId: POTION.id, quantity: 3 }], poke_balls: [], tm_hm: [], berries: [], key_items: [] },
    });
    const left = Storage.depositItem(player, POTION, 2);
    expect(left.ok).toBe(true);
    if (!left.ok) return;
    expect(left.value.inventory.quantityOf(POTION.id)).toBe(1);
    expect(Storage.pcItems(left.value)).toEqual([{ itemId: POTION.id, quantity: 2 }]);
    const back = Storage.withdrawItem(left.value, POTION, 1);
    expect(back.ok && back.value.inventory.quantityOf(POTION.id)).toBe(2);
    const tossed = Storage.tossPcItem(left.value, POTION, 2);
    expect(tossed.ok && Storage.pcItems(tossed.value).length).toBe(0);
  });
});

describe('PcFlows (menús del PC)', () => {
  const ITEMS = new Map<string, Item>([POKE_BALL, POTION].map((i) => [i.id as string, i]));
  const setup = (answers: { choose: number[]; list: number[]; quantity: number[]; yes: boolean[] }) => {
    const session = new GameSession();
    session.player = makePlayer({ x: 0, y: 0 }, 'down', party(2), {
      inventory: { items: [{ itemId: POTION.id, quantity: 3 }], poke_balls: [], tm_hm: [], berries: [], key_items: [] },
    });
    const presenter = {
      showMessage: async (_p: readonly string[], { ask }: { ask: 'none' | 'yesno' }) => (ask === 'yesno' ? (answers.yes.shift() ?? false) : true),
      choose: async () => answers.choose.shift() ?? -1,
      chooseFromList: async () => answers.list.shift() ?? -1,
      chooseQuantity: async () => answers.quantity.shift() ?? 0,
    } as unknown as IScriptPresenterPort;
    const repository = {
      getItem: async (id: string) => ITEMS.get(id) ?? Promise.reject(new Error(id)),
      getSpecies: async (id: string) => SPECIES.get(id) ?? Promise.reject(new Error(id)),
      getMove: async (id: string) => Promise.reject(new Error(id)),
    } as unknown as IDataRepositoryPort;
    const deps = { session, repository, presenter, audio: {} as IAudioPort, events: new InMemoryEventPublisher() };
    return { session, deps };
  };

  it('DEJAR POKéMON en una caja y SACARLO después', async () => {
    // DEJAR → 2º del equipo → DEJAR → CAJA 1 → salir; SACAR → CAJA 1 → 1º → SACAR → salir → salir; ¡HASTA LUEGO!
    const { session, deps } = setup({ choose: [1, 0, 0, 0, 4], list: [1, 0, -1, 0, 0, -1, -1], quantity: [], yes: [] });
    await new PokemonStorageFlow(deps).run();
    const player = session.requirePlayer();
    expect(player.data.party).toHaveLength(2);
    expect(Storage.boxContents(player, 0)).toHaveLength(0);
  });

  it('PC del jugador: dejar Pociones en el PC', async () => {
    // ALMACÉN OBJETOS → DEJAR OBJETO → Poción ×2 → salir de la lista → CANCELAR → APAGAR
    const { session, deps } = setup({ choose: [0, 1, 3, 2], list: [0, -1], quantity: [2], yes: [] });
    await new PlayerPcFlow(deps).run(false);
    const player = session.requirePlayer();
    expect(player.inventory.quantityOf(POTION.id)).toBe(1);
    expect(Storage.pcItems(player)).toEqual([{ itemId: POTION.id, quantity: 2 }]);
  });
});
