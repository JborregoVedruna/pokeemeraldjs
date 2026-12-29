import { describe, expect, it } from 'vitest';
import {
  checkPhoneTriggers, EMPTY_GAME_CONFIG, freeBoxSpace, movePhoneContact, phoneBook, phoneConditionMet, phoneDaysPassed, PhoneService, randomCaller, registerTexts, sortPhoneBook,
  type GameSession, type IDataRepositoryPort, type PhoneConfig, type PhoneContact, type PlayerState,
} from '../src';
import { makePlayer, makePokemon } from './helpers';

/** Un contacto de prueba. */
const contactOf = (id: string, extra: Partial<PhoneContact> = {}): PhoneContact => ({ id, name: `phone.name.${id}`, job: `phone.job.${id}`, flag: `HAS_${id}`, map: `Map_${id}`, section: `SEC_${id}`, script: `Script_${id}`, group: 0, sort: [0, 0, 0], ...extra });
const PHONE: PhoneConfig = {
  flag: 'PHONE',
  contacts: [
    contactOf('a', { sort: [3, 1, 2] }), contactOf('b', { sort: [1, 2, 3], busyHours: [12], trainer: 'T' }), contactOf('c', { sort: [2, 3, 1], group: 1, busyFlag: 'BUSY', trainer: 'T', fishes: true }),
    contactOf('d', { group: 1, busyVar: { variable: 'V', from: 2, to: 4 }, places: 'zone' }),
  ],
  vars: { incoming: 'IN', nearby: 'NEAR', place: 'PLACE', contact: 'VAR_0x8004', order: 'ORDER_', bikeSteps: 'BIKE' },
  slots: { here: 3, there: 5, mon: 10, wild: 11, box: 10, free: 11 }, noOutgoing: ['Cave'], noIncoming: ['Cave'], places: { zone: { maps: { Town: 7 }, elsewhere: 9 } },
  incoming: { minutes: 10, chance: 51, weights: [500, 300] },
  triggers: [
    { contact: 'a', script: 'Egg', when: { flags: ['EGG'] }, now: true, told: 'TOLD' }, { contact: 'zz', script: 'Nobody', when: { flags: ['ODD'] }, now: true, sets: 'ODD_DONE' }, { contact: 'b', script: 'Later', when: { flags: ['LATER'] } },
  ],
  daily: { flags: ['ACTIVE'], zero: ['GIFT'], countdowns: [{ variable: 'WAIT', days: 6 }] }, outOfArea: 'phone.out',
};
const ALL = ['PHONE', 'HAS_a', 'HAS_b', 'HAS_c', 'HAS_d'];
const player = (flags: string[] = ALL, patch: object = {}): PlayerState => makePlayer({ x: 1, y: 1 }, 'down', [makePokemon('snorlax', 5)], { flags }).with(patch);
/** Un azar que da estos números, en orden, y luego 0. */
const dice = (...rolls: number[]) => ({ next: () => 0, nextInt: (max: number) => Math.min(max - 1, rolls.shift() ?? 0) }) as never;
const ids = (p: PlayerState): string => phoneBook(p, PHONE).map((c) => c.id).join('');

describe('la agenda', () => {
  it('salen los apuntados, y se ordena por clase, nombre o sitio', () => {
    expect(ids(player(['HAS_c', 'HAS_a']))).toBe('ac');
    const three = player(['HAS_a', 'HAS_b', 'HAS_c']);
    expect([0, 1, 2].map((by) => ids(sortPhoneBook(three, PHONE, by as 0)))).toEqual(['bca', 'abc', 'cab']);
    // Los que se apuntan después van al final.
    expect(ids(sortPhoneBook(three, PHONE, 0).setFlag('HAS_d'))).toBe('bcad');
  });

  it('se puede mover un contacto; uno que no está, no', () => {
    expect(ids(movePhoneContact(player(), PHONE, 0, 2))).toBe('bcad');
    expect(ids(movePhoneContact(player(), PHONE, 9, 0))).toBe('abcd');
  });
});

describe('lo que hace que llamen', () => {
  it('cada condición', () => {
    const p = player(['F']).with({ pokedex: { seen: [], caught: ['togepi'] as never[] } }).setVar('BIKE', 1024);
    const met = (when: Parameters<typeof phoneConditionMet>[2], caught = 50): boolean => phoneConditionMet(p, PHONE, when, caught);
    expect([met({ flags: ['F'] }), met({ flags: ['G'] }), met({ unless: ['F'] }), met({ caught: [50, 100] }), met({ caught: [50, 100] }, 100), met({ caught: [51, 100] })]).toEqual([true, false, false, true, false, false]);
    expect([met({ owned: 'togepi' }), met({ owned: 'mew' }), met({ bikeSteps: 1024 }), met({ bikeSteps: 1025 }), met({ boxesFull: true })]).toEqual([true, false, true, false, false]);
    const full = p.with({ boxes: Array.from({ length: 14 }, () => Array.from({ length: 30 }, () => makePokemon('snorlax', 5))) });
    expect([freeBoxSpace(p), freeBoxSpace(full), phoneConditionMet(full, PHONE, { boxesFull: true }, 0)]).toEqual([420, 0, true]);
  });

  it('se cuenta una vez, y otra cuando vuelve a pasar', () => {
    const first = checkPhoneTriggers(player().setFlag('EGG'), PHONE, 0, false);
    expect([first.call?.script, first.player.hasFlag('TOLD')]).toEqual(['Egg', true]);
    expect(checkPhoneTriggers(first.player, PHONE, 0, false).call).toBeNull();
    const gone = checkPhoneTriggers(first.player.clearFlag('EGG'), PHONE, 0, false);
    expect(gone.player.hasFlag('TOLD')).toBe(false);
    expect(checkPhoneTriggers(gone.player.setFlag('EGG'), PHONE, 0, false).call?.script).toBe('Egg');
  });

  it('sin su número no llama, pero queda apuntado; y lo que no corre prisa espera a que toque', () => {
    const odd = checkPhoneTriggers(player().setFlag('ODD'), PHONE, 0, true);
    expect([odd.call, odd.player.hasFlag('ODD_DONE')]).toEqual([null, true]);
    const later = player().setFlag('LATER');
    expect([checkPhoneTriggers(later, PHONE, 0, false).call, checkPhoneTriggers(later, PHONE, 0, true).call?.script]).toEqual([null, 'Later']);
  });

  it('quien llama porque sí: ni el que está en el mapa, ni a deshora, ni ocupado, ni uno reciente', () => {
    const who = (p: PlayerState, map: string, hour: number, recent: string[], ...rolls: number[]) => randomCaller(p, PHONE, map, hour, recent, dice(...rolls))?.id ?? null;
    expect([who(player(), 'Town', 10, [], 0, 1), who(player(), 'Town', 12, [], 0, 1), who(player(), 'Map_a', 12, [], 0)]).toEqual(['b', 'a', null]);
    expect([who(player(), 'Town', 10, ['a'], 0, 0), who(player(), 'Town', 10, ['a', 'b'], 0, 0)]).toEqual(['b', 'a']);
    // El segundo grupo, con uno ocupado por su bandera y el otro por su variable.
    expect([who(player().setFlag('BUSY'), 'Town', 10, [], 500), who(player().setFlag('BUSY').setVar('V', 3), 'Town', 10, [], 500)]).toEqual(['d', null]);
  });

  it('cada día se olvida lo quedado, y la cuenta vuelve a empezar al acabarse', () => {
    const p = player(['ACTIVE']).setVar('GIFT', 5).setVar('WAIT', 3);
    const next = phoneDaysPassed(p, PHONE, 2, dice());
    expect([next.hasFlag('ACTIVE'), next.getVar('GIFT'), next.getVar('WAIT')]).toEqual([false, 0, 1]);
    expect(phoneDaysPassed(p, PHONE, 4, dice(5)).getVar('WAIT')).toBe(6);
    const { daily: _, ...without } = PHONE;
    expect(phoneDaysPassed(p, without, 1, dice())).toBe(p);
  });
});

describe('el teléfono en marcha', () => {
  registerTexts('en', { 'phone.name.a': 'ANA', 'phone.job.a': 'LASS', 'phone.out': 'Out of area.' });
  const NOON = new Date(2026, 11, 29, 12).getTime();
  /** Un teléfono con su sesión y los guiones que lanza. */
  const phoneOf = (at: PlayerState, { config = PHONE as PhoneConfig | null, map = 'Town', rolls = [] as number[] } = {}) => {
    const ran: [string, Readonly<Record<string, number>>][] = [];
    const clock = { now: NOON };
    const session = { player: at.with({ location: { ...at.data.location, mapId: map as never } }), requirePlayer: () => session.player, currentMap: { id: map, data: { regionName: 'TOWN' } } } as unknown as GameSession & { player: PlayerState };
    const names = new Map([['pidgey', { name: 'Pidgey' }], ['magikarp', { name: 'Magikarp' }]]);
    const repository = {
      getRegionMap: async () => ({ sections: { SEC_a: { name: 'ROUTE A' }, SEC_b: { name: 'ROUTE B' } } }), getAllSpecies: async () => names, getTrainer: async () => ({ party: [{ speciesId: 'pidgey' }] }),
      getMap: async () => ({ encounterTable: (method: string) => (method === 'fishing_good' ? { slots: [{ speciesId: 'magikarp' }] } : undefined) }),
    } as unknown as IDataRepositoryPort;
    const service = new PhoneService(session, repository, dice(...rolls), { config: async () => ({ ...EMPTY_GAME_CONFIG, ...(config ? { phone: config } : {}) }), now: () => clock.now, run: async (script, temps) => void ran.push([script, temps]) });
    return { service, session, ran, clock };
  };

  it('sin teléfono no hace nada', async () => {
    for (const p of [phoneOf(player([])), phoneOf(player(), { config: null })]) {
      expect([await p.service.available(), await p.service.list(), await p.service.call('a'), await p.service.step()]).toEqual([false, [], null, false]);
      await p.service.sort(0);
      await p.service.move(0, 1);
      expect(p.ran).toEqual([]);
    }
    const none = phoneOf(player(), { config: null });
    expect([await none.service.prepare(0), await none.service.boxSpace()]).toEqual([{ temps: {}, strVars: {} }, { free: 420, strVars: {} }]);
  });

  it('enseña la agenda, la ordena y llama', async () => {
    const p = phoneOf(player());
    expect((await p.service.list())[0]).toEqual({ id: 'a', name: 'ANA', job: 'LASS', place: 'ROUTE A' });
    await p.service.sort(0);
    await p.service.move(0, 3);
    expect((await p.service.list()).map((c) => c.id).join('')).toHaveLength(4);
    expect((await p.service.list()).at(-1)?.id).not.toBe('a');
    expect(await p.service.call('a')).toBeNull();
    expect(p.ran).toEqual([['Script_a', { IN: 0 }]]);
  });

  it('sin cobertura no se puede llamar ni llaman', async () => {
    const p = phoneOf(player().setFlag('EGG'), { map: 'Cave' });
    expect([await p.service.call('a'), await p.service.step(), p.ran]).toEqual(['Out of area.', false, []]);
  });

  it('suena por lo que ha pasado', async () => {
    const p = phoneOf(player().setFlag('EGG'));
    expect([await p.service.step(), p.ran]).toEqual([true, [['Egg', { IN: 1 }]]]);
  });

  it('cada diez minutos puede llamar alguien, y no repite hasta que han llamado todos', async () => {
    // Salen: la mitad que no; luego el primero, el otro y otra vez el primero (el segundo no llama a las 12).
    const p = phoneOf(player(), { rolls: [60, 0, 0, 0, 0, 0, 0] });
    const wait = async (minutes: number): Promise<boolean> => ((p.clock.now += minutes * 60_000), p.service.step());
    expect([await p.service.step(), await wait(9), await wait(1), await wait(10), await wait(5), await wait(5)]).toEqual([false, false, false, true, false, true]);
    expect(p.ran.map(([script]) => script)).toEqual(['Script_a', 'Script_a']);
  });

  it('si nadie puede, no suena', async () => {
    const p = phoneOf(player(['PHONE']));
    await p.service.step();
    p.clock.now += 600_000;
    expect(await p.service.step()).toBe(false);
  });

  it('cuenta los pasos en bici', async () => {
    const p = phoneOf(player(ALL, { movementMode: 'mach_bike' }));
    await p.service.step();
    await p.service.step();
    expect(p.session.player.getVar('BIKE')).toBe(2);
  });

  it('prepara la llamada: los sitios, un Pokémon suyo y un salvaje de su mapa', async () => {
    const p = phoneOf(player());
    // Pesca: de la caña buena.
    expect(await p.service.prepare(2)).toEqual({ temps: { NEAR: 0, PLACE: 0 }, strVars: { 2: 'TOWN', 4: '', 9: 'PIDGEY', 10: 'MAGIKARP' } });
    // Donde no hay salvajes, uno de los suyos.
    expect((await p.service.prepare(1)).strVars[10]).toBe('PIDGEY');
    expect(await p.service.prepare(3)).toEqual({ temps: { NEAR: 0, PLACE: 7 }, strVars: { 2: 'TOWN', 4: '' } });
    expect((await phoneOf(player(), { map: 'Map_d' }).service.prepare(3)).temps).toEqual({ NEAR: 1, PLACE: 9 });
  });

  it('dice la caja abierta y cuánto queda', async () => {
    expect(await phoneOf(player()).service.boxSpace()).toEqual({ free: 420, strVars: { 9: expect.any(String), 10: '420' } });
  });
});
