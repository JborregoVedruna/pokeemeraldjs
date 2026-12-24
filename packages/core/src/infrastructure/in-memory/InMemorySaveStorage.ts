import type { ISaveStoragePort, SaveData, SaveSlotSummary } from '../../application/ports/driven/ISaveStoragePort';

/** Partidas guardadas en memoria, para las pruebas. */
export class InMemorySaveStorage implements ISaveStoragePort {
  private readonly slots = new Map<string, SaveData>();

  /** Guarda una copia de la partida en esa ranura. */
  async save(slot: string, data: SaveData): Promise<void> {
    this.slots.set(slot, clone(data));
  }
  /** Una copia de la partida de esa ranura, o `null`. */
  async load(slot: string): Promise<SaveData | null> {
    const data = this.slots.get(slot);
    return data ? clone(data) : null;
  }
  /** El resumen de cada ranura ocupada. */
  async list(): Promise<readonly SaveSlotSummary[]> {
    return [...this.slots.entries()].map(([slot, d]) => ({
      slot,
      savedAt: d.savedAt,
      playerName: d.player.name,
      playTimeMs: d.player.playTimeMs,
      badges: d.player.badges.length,
      mapId: d.player.location.mapId,
  gender: d.player.gender,
  caught: d.player.pokedex.caught.length, flags: d.player.flags,
    }));
  }
  /** Vacía esa ranura. */
  async delete(slot: string): Promise<void> {
    this.slots.delete(slot);
  }
}

/** Una copia de la partida que no comparte nada con ella. */
const clone = (data: SaveData): SaveData => JSON.parse(JSON.stringify(data)) as SaveData;
