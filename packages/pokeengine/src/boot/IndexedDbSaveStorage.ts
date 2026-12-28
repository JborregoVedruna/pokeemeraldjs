import type { ISaveStoragePort, SaveData, SaveSlotSummary } from '@pokejs/core';

const DB_NAME = 'pokejs';
const STORE = 'saves';
const VERSION = 1;

interface StoredSave {
  readonly slot: string;
  readonly data: SaveData;
}

/** Una petición a IndexedDB como promesa. */
const request = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Error de IndexedDB'));
  });

/** El resumen de una partida para la lista de ranuras. */
const summarize = ({ slot, data }: StoredSave): SaveSlotSummary => ({
  slot,
  savedAt: data.savedAt,
  playerName: data.player.name,
  playTimeMs: data.player.playTimeMs,
  badges: data.player.badges.length,
  mapId: data.player.location.mapId,
  gender: data.player.gender,
  caught: data.player.pokedex.caught.length, flags: data.player.flags,
});

/** ISaveStoragePort sobre IndexedDB: varias ranuras, sin el límite de ~5 MB de LocalStorage. */
export class IndexedDbSaveStorage implements ISaveStoragePort {
  private constructor(private readonly db: IDBDatabase) {}

  /**
   * Abre la base de datos y la crea si no existe.
   * @param game El juego del que son las partidas (`GameDefinition.saves`): cada uno tiene la suya. Vacío, la de siempre.
   * @param factory La del navegador, salvo en las pruebas.
   */
  static async open(game = '', factory: IDBFactory = indexedDB): Promise<IndexedDbSaveStorage> {
    const req = factory.open(game ? `${DB_NAME}.${game}` : DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'slot' });
    };
    return new IndexedDbSaveStorage(await request(req));
  }

  /** Guarda la partida en esa ranura. */
  async save(slot: string, data: SaveData): Promise<void> {
    await request(this.store('readwrite').put({ slot, data } satisfies StoredSave));
  }

  /** La partida de esa ranura, o `null`. */
  async load(slot: string): Promise<SaveData | null> {
    const found = (await request(this.store('readonly').get(slot))) as StoredSave | undefined;
    return found?.data ?? null;
  }

  /** El resumen de cada ranura ocupada. */
  async list(): Promise<readonly SaveSlotSummary[]> {
    const all = (await request(this.store('readonly').getAll())) as StoredSave[];
    return all.map(summarize);
  }

  /** Vacía esa ranura. */
  async delete(slot: string): Promise<void> {
    await request(this.store('readwrite').delete(slot));
  }

  /** El almacén de partidas, para leer o para escribir. */
  private store(mode: IDBTransactionMode): IDBObjectStore {
    return this.db.transaction(STORE, mode).objectStore(STORE);
  }
}

/** Las partidas de un juego (`GameDefinition.saves`): en IndexedDB si está disponible y funciona; si no, en LocalStorage. */
export const openSaveStorage = async (game = ''): Promise<ISaveStoragePort> => {
  try {
    if (typeof indexedDB !== 'undefined') return await IndexedDbSaveStorage.open(game);
  } catch (error: unknown) {
    console.warn('[pokejs] IndexedDB no disponible, se usa LocalStorage', error);
  }
  const { LocalStorageSaveStorage } = await import('./LocalStorageSaveStorage');
  return new LocalStorageSaveStorage(game);
};
