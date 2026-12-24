import type { ISaveStoragePort, SaveData, SaveSlotSummary } from '@pokejs/core';

const PREFIX = 'pokejs.save.';

/** ISaveStoragePort sobre LocalStorage. (Se podrá cambiar por IndexedDB sin tocar el núcleo.) */
export class LocalStorageSaveStorage implements ISaveStoragePort {
  constructor(private readonly storage: Storage = window.localStorage) {}

  /** Guarda la partida en esa ranura. */
  async save(slot: string, data: SaveData): Promise<void> {
    this.storage.setItem(PREFIX + slot, JSON.stringify(data));
  }

  /** La partida de esa ranura, o `null`. */
  async load(slot: string): Promise<SaveData | null> {
    const raw = this.storage.getItem(PREFIX + slot);
    return raw ? (JSON.parse(raw) as SaveData) : null;
  }

  /** El resumen de cada ranura ocupada. */
  async list(): Promise<readonly SaveSlotSummary[]> {
    const out: SaveSlotSummary[] = [];
    for (let i = 0; i < this.storage.length; i++) {
      const key = this.storage.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      const data = await this.load(key.slice(PREFIX.length));
      if (!data) continue;
      out.push({
        slot: key.slice(PREFIX.length),
        savedAt: data.savedAt,
        playerName: data.player.name,
        playTimeMs: data.player.playTimeMs,
        badges: data.player.badges.length,
        mapId: data.player.location.mapId,
  gender: data.player.gender,
  caught: data.player.pokedex.caught.length, flags: data.player.flags,
      });
    }
    return out;
  }

  /** Vacía esa ranura. */
  async delete(slot: string): Promise<void> {
    this.storage.removeItem(PREFIX + slot);
  }
}
