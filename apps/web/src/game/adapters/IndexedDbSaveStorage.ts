import type { ISaveStoragePort, SaveData, SaveSlotSummary } from '@pokejs/core';

const DB_NAME = 'pokejs';
const STORE = 'saves';
const VERSION = 1;

interface StoredSave {
  readonly slot: string;
  readonly data: SaveData;
}

const request = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Error de IndexedDB'));
  });

const summarize = ({ slot, data }: StoredSave): SaveSlotSummary => ({
  slot,
  savedAt: data.savedAt,
  playerName: data.player.name,
  playTimeMs: data.player.playTimeMs,
  badges: data.player.badges.length,
  mapId: data.player.location.mapId,
  gender: data.player.gender,
  pokedex: data.player.flags.includes('FLAG_SYS_POKEDEX_GET') ? data.player.pokedex.caught.length : null,
});

/** ISaveStoragePort sobre IndexedDB: varias ranuras, sin el límite de ~5 MB de LocalStorage. */
export class IndexedDbSaveStorage implements ISaveStoragePort {
  private constructor(private readonly db: IDBDatabase) {}

  static async open(factory: IDBFactory = indexedDB): Promise<IndexedDbSaveStorage> {
    const req = factory.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'slot' });
    };
    return new IndexedDbSaveStorage(await request(req));
  }

  async save(slot: string, data: SaveData): Promise<void> {
    await request(this.store('readwrite').put({ slot, data } satisfies StoredSave));
  }

  async load(slot: string): Promise<SaveData | null> {
    const found = (await request(this.store('readonly').get(slot))) as StoredSave | undefined;
    return found?.data ?? null;
  }

  async list(): Promise<readonly SaveSlotSummary[]> {
    const all = (await request(this.store('readonly').getAll())) as StoredSave[];
    return all.map(summarize);
  }

  async delete(slot: string): Promise<void> {
    await request(this.store('readwrite').delete(slot));
  }

  private store(mode: IDBTransactionMode): IDBObjectStore {
    return this.db.transaction(STORE, mode).objectStore(STORE);
  }
}

/** IndexedDB si está disponible (y funciona); si no, LocalStorage. */
export const openSaveStorage = async (): Promise<ISaveStoragePort> => {
  try {
    if (typeof indexedDB !== 'undefined') return await IndexedDbSaveStorage.open();
  } catch (error: unknown) {
    console.warn('[pokejs] IndexedDB no disponible, se usa LocalStorage', error);
  }
  const { LocalStorageSaveStorage } = await import('./LocalStorageSaveStorage');
  return new LocalStorageSaveStorage();
};
