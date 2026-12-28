import { ok, err, domainError, type Result } from '../../shared/Result';
import type { RecapService } from '../recap/RecapService';
import type { GameSession } from '../session/GameSession';
import type { IClockPort } from '../ports/driven/IClockPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import { SAVE_FORMAT_VERSION, type ISaveStoragePort } from '../ports/driven/ISaveStoragePort';

/** Guarda la partida. */
export class SaveGameUseCase {
  constructor(
    private readonly session: GameSession,
    private readonly storage: ISaveStoragePort,
    private readonly clock: IClockPort,
    private readonly events: IEventPublisherPort,
    private readonly recap: Pick<RecapService, 'scenes'> | null = null,
  ) {}

  /** Guarda en esa ranura. Falla en combate. */
  async execute(slot: string): Promise<Result<void>> {
    if (this.session.mode === 'battle') {
      return err(domainError('save.in_battle', 'No se puede guardar durante un combate'));
    }
    const now = this.clock.now();
    const elapsed = this.session.playClockStartedAt === null ? 0 : Math.max(0, now - this.session.playClockStartedAt);
    const scenes = this.recap?.scenes() ?? [];
    const player = this.session.requirePlayer().with({ ...(scenes.length > 0 ? { recap: scenes } : {}), playTimeMs: this.session.requirePlayer().data.playTimeMs + elapsed, ...(this.session.worldClock ? { worldClockMs: this.session.worldClock.at } : {}) });
    this.session.player = player;
    this.session.playClockStartedAt = now;
    const savedAt = this.clock.isoNow();
    await this.storage.save(slot, { version: SAVE_FORMAT_VERSION, savedAt, player: player.toJSON() });
    this.session.saveSlot = slot;
    this.events.publish({ type: 'game.saved', slot, savedAt });
    return ok(undefined);
  }
}
