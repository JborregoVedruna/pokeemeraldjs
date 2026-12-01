import { ok, type Result } from '../../shared/Result';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { ISaveStoragePort, SaveSlotSummary } from '../ports/driven/ISaveStoragePort';

/** Consultar y borrar partidas guardadas (para la pantalla de inicio y el panel de partida). */
export class ManageSavesUseCase {
  constructor(
    private readonly storage: ISaveStoragePort,
    private readonly events: IEventPublisherPort,
  ) {}

  async list(): Promise<readonly SaveSlotSummary[]> {
    const saves = await this.storage.list();
    return [...saves].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  async delete(slot: string): Promise<Result<void>> {
    await this.storage.delete(slot);
    this.events.publish({ type: 'save.deleted', slot });
    return ok(undefined);
  }
}
