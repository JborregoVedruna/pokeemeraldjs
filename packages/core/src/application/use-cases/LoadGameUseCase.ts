import { ok, err, domainError, type Result } from '../../shared/Result';
import { PlayerState } from '../../domain/player/PlayerState';
import type { RecapPlayer } from '../recap/RecapPlayer';
import type { RecapService } from '../recap/RecapService';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { IClockPort } from '../ports/driven/IClockPort';
import { NO_MAP_SCRIPTS, type MapLifecycle } from '../scripting/MapLifecycle';
import { SAVE_FORMAT_VERSION, type ISaveStoragePort } from '../ports/driven/ISaveStoragePort';

/** Carga una partida guardada. */
export class LoadGameUseCase {
  constructor(
    private readonly session: GameSession,
    private readonly storage: ISaveStoragePort,
    private readonly data: IDataRepositoryPort,
    private readonly events: IEventPublisherPort,
    private readonly renderer: IRendererPort,
    private readonly clock: IClockPort,
    private readonly lifecycle: MapLifecycle = NO_MAP_SCRIPTS,
    private readonly recap: { readonly service: Pick<RecapService, 'reset'>; readonly player: Pick<RecapPlayer, 'play'> } | null = null,
  ) {}

  /** Carga la partida de esa ranura y pone al jugador en su mapa. Falla si está vacía o no vale. */
  async execute(slot: string): Promise<Result<PlayerState>> {
    const save = await this.storage.load(slot);
    if (!save) return err(domainError('load.empty_slot', `No hay partida en la ranura ${slot}`));
    if (save.version > SAVE_FORMAT_VERSION) {
      return err(domainError('load.unsupported_version', `Versión de guardado ${save.version} no soportada`));
    }
    const player = PlayerState.fromJSON(save.player);
    const map = await this.data.getMap(player.mapId);

    this.session.player = player;
    this.session.currentMap = map;
    this.session.battle = null;
    this.session.mode = 'overworld';
    this.session.openMenu = null;
    this.session.playClockStartedAt = this.clock.now();
    this.session.saveSlot = slot;

    await this.renderer.setMode('overworld');
    this.recap?.service.reset();
    // Antes de la partida, lo último que se hizo (TrySetUpQuestLogScenes_ElseContinueFromSave).
    this.session.mode = 'cutscene';
    this.session.recapping = true;
    const finish = (await this.recap?.player.play(player)) ?? null;
    this.session.recapping = finish !== null;
    if (!finish) this.session.mode = 'overworld';
    const effective = await this.lifecycle.prepareMap(map);
    await this.renderer.showMap(effective, this.session.requirePlayer());
    this.events.publishAll([
      { type: 'game.loaded', slot, player: player.toJSON() },
      { type: 'party.changed', party: player.data.party },
    ]);
    await finish?.(() => {
      this.session.recapping = false;
      this.lifecycle.playMapMusic();
    });
    this.session.mode = 'overworld';
    await this.lifecycle.afterEnter();
    return ok(this.session.requirePlayer());
  }
}
