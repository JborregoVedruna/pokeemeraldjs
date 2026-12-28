import type { ISaveStoragePort, SaveData, SaveSlotSummary } from '@pokejs/core';

/** ISaveStoragePort sobre LocalStorage. (Se podrá cambiar por IndexedDB sin tocar el núcleo.) */
export class LocalStorageSaveStorage implements ISaveStoragePort {
  private readonly prefix: string;

  /** `game`: el juego del que son las partidas (`GameDefinition.saves`); vacío, las de siempre. */
  constructor(game = '', private readonly storage: Storage = window.localStorage) {
    this.prefix = game ? `pokejs.${game}.save.` : 'pokejs.save.';
  }

  /** Guarda la partida en esa ranura. */
  async save(slot: string, data: SaveData): Promise<void> {
    this.storage.setItem(this.prefix + slot, JSON.stringify(data));
  }

  /** La partida de esa ranura, o `null`. */
  async load(slot: string): Promise<SaveData | null> {
    const raw = this.storage.getItem(this.prefix + slot);
    return raw ? (JSON.parse(raw) as SaveData) : null;
  }

  /** El resumen de cada ranura ocupada. */
  async list(): Promise<readonly SaveSlotSummary[]> {
    const out: SaveSlotSummary[] = [];
    for (let i = 0; i < this.storage.length; i++) {
      const key = this.storage.key(i);
      if (!key?.startsWith(this.prefix)) continue;
      const data = await this.load(key.slice(this.prefix.length));
      if (!data) continue;
      out.push({
        slot: key.slice(this.prefix.length),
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
    this.storage.removeItem(this.prefix + slot);
  }
}
