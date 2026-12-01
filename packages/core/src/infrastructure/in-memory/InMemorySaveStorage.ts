import type { ISaveStoragePort, SaveData, SaveSlotSummary } from '../../application/ports/driven/ISaveStoragePort';

export class InMemorySaveStorage implements ISaveStoragePort {
  private readonly slots = new Map<string, SaveData>();

  async save(slot: string, data: SaveData): Promise<void> {
    this.slots.set(slot, clone(data));
  }
  async load(slot: string): Promise<SaveData | null> {
    const data = this.slots.get(slot);
    return data ? clone(data) : null;
  }
  async list(): Promise<readonly SaveSlotSummary[]> {
    return [...this.slots.entries()].map(([slot, d]) => ({
      slot,
      savedAt: d.savedAt,
      playerName: d.player.name,
      playTimeMs: d.player.playTimeMs,
      badges: d.player.badges.length,
      mapId: d.player.location.mapId,
  gender: d.player.gender,
  pokedex: d.player.flags.includes('FLAG_SYS_POKEDEX_GET') ? d.player.pokedex.caught.length : null,
    }));
  }
  async delete(slot: string): Promise<void> {
    this.slots.delete(slot);
  }
}

const clone = (data: SaveData): SaveData => JSON.parse(JSON.stringify(data)) as SaveData;
