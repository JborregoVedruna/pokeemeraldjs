import { ok, err, domainError, type Result } from '../../shared/Result';
import { PlayerState } from '../../domain/player/PlayerState';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import { SAVE_FORMAT_VERSION, type ISaveStoragePort, type SaveData, type SaveSlotSummary } from '../ports/driven/ISaveStoragePort';

/** Consultar y borrar partidas guardadas (para la pantalla de inicio y el panel de partida). */
export class ManageSavesUseCase {
  constructor(
    private readonly storage: ISaveStoragePort,
    private readonly events: IEventPublisherPort,
  ) {}

  /** Las partidas guardadas, la más reciente primero. */
  async list(): Promise<readonly SaveSlotSummary[]> {
    const saves = await this.storage.list();
    return [...saves].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  /** La partida de una ranura tal cual está guardada (para exportarla a un fichero). */
  async export(slot: string): Promise<SaveData | null> {
    return this.storage.load(slot);
  }

  /**
   * Guarda en una ranura una partida exportada antes (un JSON). Se comprueba que sea una
   * partida de este juego y de una versión que se sabe leer.
   */
  async import(slot: string, data: unknown): Promise<Result<void>> {
    const save = data as Partial<SaveData> | null;
    if (!save || typeof save !== 'object' || typeof save.version !== 'number' || !save.player || typeof save.player !== 'object') {
      return err(domainError('import.invalid', 'El fichero no es una partida guardada'));
    }
    if (save.version > SAVE_FORMAT_VERSION) return err(domainError('import.unsupported_version', `Versión de guardado ${save.version} no soportada`));
    try {
      PlayerState.fromJSON(save.player);
    } catch {
      return err(domainError('import.invalid', 'La partida del fichero está dañada'));
    }
    await this.storage.save(slot, { version: save.version, savedAt: typeof save.savedAt === 'string' ? save.savedAt : new Date().toISOString(), player: save.player });
    this.events.publish({ type: 'save.imported', slot });
    return ok(undefined);
  }

  /** Borra la partida de esa ranura. */
  async delete(slot: string): Promise<Result<void>> {
    await this.storage.delete(slot);
    this.events.publish({ type: 'save.deleted', slot });
    return ok(undefined);
  }
}
