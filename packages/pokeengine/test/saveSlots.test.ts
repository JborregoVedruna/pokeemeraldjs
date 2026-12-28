import type { SaveData } from '@pokejs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IndexedDbSaveStorage, openSaveStorage } from '../src/boot/IndexedDbSaveStorage';
import { LocalStorageSaveStorage } from '../src/boot/LocalStorageSaveStorage';
import { getLastSlot, setLastSlot, useSlotsOf } from '../src/menus/settings';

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
  useSlotsOf();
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

  it('la última ranura usada se recuerda por juego', () => {
    vi.stubGlobal('localStorage', memory());
    setLastSlot('ranura-1');
    useSlotsOf('otro');
    expect(getLastSlot()).toBeNull();
    setLastSlot('ranura-3');
    useSlotsOf();
    expect(getLastSlot()).toBe('ranura-1');
  });
});
