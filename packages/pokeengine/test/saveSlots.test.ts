import type { GameApplication, SaveData } from '@pokejs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IndexedDbSaveStorage, openSaveStorage } from '../src/boot/IndexedDbSaveStorage';
import { LocalStorageSaveStorage } from '../src/boot/LocalStorageSaveStorage';
import { adoptOldSave } from '../src/boot/singleSave';
import { getActiveEvents, setEventActive, useSettingsOf } from '../src/menus/settings';

// settings.ts solo le dice el marco elegido; con él vendría Phaser, que aquí no hay.
vi.mock('../src/gba/GbaWindow', () => ({ setFrameType: () => undefined }));

/** Un LocalStorage de mentira. */
const memory = (): Storage => {
  const items = new Map<string, string>();
  return {
    get length() { return items.size; },
    key: (i) => [...items.keys()][i] ?? null, getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => void items.set(k, v), removeItem: (k) => void items.delete(k), clear: () => items.clear(),
  };
};
const saveOf = (name: string): SaveData => ({
  savedAt: 1, player: { name, playTimeMs: 2, badges: ['a'], location: { mapId: 'M' }, gender: 'male', pokedex: { caught: ['x'] }, flags: [] },
}) as unknown as SaveData;

afterEach(() => {
  useSettingsOf();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('las ranuras de cada juego', () => {
  it('dos juegos de la misma web no se pisan las partidas; el que no dice nombre sigue con las de siempre', async () => {
    const storage = memory();
    const first = new LocalStorageSaveStorage('', storage);
    const second = new LocalStorageSaveStorage('otro', storage);
    await first.save('ranura-1', saveOf('Ana'));
    await second.save('ranura-1', saveOf('Leo'));
    expect(storage.getItem('pokejs.save.ranura-1')).toContain('Ana');
    expect([(await first.load('ranura-1'))?.player.name, (await second.load('ranura-1'))?.player.name]).toEqual(['Ana', 'Leo']);
    expect(await second.list()).toEqual([{ slot: 'ranura-1', savedAt: 1, playerName: 'Leo', playTimeMs: 2, badges: 1, mapId: 'M', gender: 'male', caught: 1, flags: [] }]);
    await second.delete('ranura-1');
    expect([await second.load('ranura-1'), (await first.list()).length]).toEqual([null, 1]);
  });

  it('cada juego abre su base de datos, y sin IndexedDB guarda en LocalStorage', async () => {
    const opened: string[] = [];
    const factory = { open: (name: string) => {
      opened.push(name);
      const req = { result: {} } as unknown as IDBOpenDBRequest;
      queueMicrotask(() => req.onsuccess?.({} as Event));
      return req;
    } } as unknown as IDBFactory;
    await IndexedDbSaveStorage.open('', factory);
    await IndexedDbSaveStorage.open('otro', factory);
    expect(opened).toEqual(['pokejs', 'pokejs.otro']);
    vi.stubGlobal('window', { localStorage: memory() });
    vi.stubGlobal('indexedDB', undefined);
    expect(await openSaveStorage('otro')).toBeInstanceOf(LocalStorageSaveStorage);
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('no'); } });
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await openSaveStorage()).toBeInstanceOf(LocalStorageSaveStorage);
    expect(warned).toHaveBeenCalledOnce();
  });

  it('los eventos encendidos se recuerdan por juego, y de fábrica no hay ninguno', () => {
    vi.stubGlobal('localStorage', memory());
    expect(getActiveEvents()).toEqual([]);
    setEventActive('isla', true);
    setEventActive('huevo', true);
    // Encender dos veces el mismo no lo repite.
    setEventActive('isla', true);
    expect(getActiveEvents()).toEqual(['huevo', 'isla']);
    useSettingsOf('otro');
    expect(getActiveEvents()).toEqual([]);
    useSettingsOf();
    setEventActive('huevo', false);
    expect(getActiveEvents()).toEqual(['isla']);
  });

  it('sin almacenamiento, o con algo que no es una lista, no hay eventos encendidos', () => {
    const broken = memory();
    vi.stubGlobal('localStorage', broken);
    broken.setItem('pokejs.events', '{"isla":true}');
    expect(getActiveEvents()).toEqual([]);
    broken.setItem('pokejs.events', '[1,"isla"]');
    expect(getActiveEvents()).toEqual(['isla']);
    broken.setItem('pokejs.events', 'esto no es json');
    expect(getActiveEvents()).toEqual([]);
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('lleno'); } });
    expect(() => setEventActive('isla', true)).not.toThrow();
  });
});

describe('una sola partida por juego', () => {
  /** Un almacén con esas partidas y lo que se ha importado en él. */
  const app = (saves: Readonly<Record<string, string>>) => {
    const dispatch = vi.fn(async () => ({ ok: true }));
    return {
      dispatch,
      game: {
        queries: { listSaves: async () => Object.entries(saves).map(([slot, savedAt]) => ({ slot, savedAt })), exportSave: async (slot: string) => ({ from: slot }) },
        commands: { dispatch },
      } as unknown as Pick<GameApplication, 'queries' | 'commands'>,
    };
  };

  it('la más reciente de las ranuras de antes pasa a ser la partida, y la de prueba no cuenta', async () => {
    const { game, dispatch } = app({ 'ranura-2': '2026-01-01', 'ranura-3': '2026-02-01', pruebas: '2026-03-01' });
    await adoptOldSave(game, ['pruebas']);
    expect(dispatch.mock.calls).toEqual([[{ type: 'game.import_save', slot: 'ranura-1', data: { from: 'ranura-3' } }]]);
  });

  it.each([['ya hay partida', { 'ranura-1': '2025-01-01', 'ranura-2': '2026-01-01' }], ['no hay ninguna', {}]])('si %s, no se toca nada', async (_, saves) => {
    const { game, dispatch } = app(saves);
    await adoptOldSave(game, ['pruebas']);
    expect(dispatch).not.toHaveBeenCalled();
  });
});
