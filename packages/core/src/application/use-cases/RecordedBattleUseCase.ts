import { isShown, type BattleRecord } from '../../domain/battle/BattleRecord';
import type { BattleState } from '../../domain/battle/BattleTypes';
import type { DomainEvent } from '../../domain/events/DomainEvent';
import { Inventory } from '../../domain/items/Inventory';
import { battleMusicFor } from '../../domain/services/battleMusic';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { BattleViewContext, IRendererPort } from '../ports/driven/IRendererPort';
import type { GameSession } from '../session/GameSession';

/** Un combate que se está grabando. */
type Tape = Omit<BattleRecord, 'events'> & { readonly events: DomainEvent[] };

/**
 * Graba los combates de las instalaciones y los vuelve a poner (recorded_battle.c). Siempre se está grabando el último; solo se guarda
 * en la partida si el jugador lo pide al acabar.
 */
export class RecordedBattleUseCase {
  /** El último combate de una instalación. */
  private tape: Tape | null = null;
  /** Se está viendo o jugando el que hay en la cinta. */
  private recording = false;

  constructor(
    private readonly session: GameSession,
    private readonly data: IDataRepositoryPort,
    /** La pantalla de verdad, sin pasar por `tap`: lo que se vuelve a ver no se graba. */
    private readonly renderer: IRendererPort,
    private readonly audio: IAudioPort,
  ) {}

  /** La misma pantalla, apuntando lo que enseña de un combate que se graba (RecordedBattle_Init con B_RECORD_MODE_RECORDING). */
  tap(renderer: IRendererPort): IRendererPort {
    const shown = {
      showBattle: (state: BattleState, context: BattleViewContext): Promise<void> => {
        // Solo los de las instalaciones (BATTLE_TYPE_FRONTIER); con cualquier otro se deja de grabar y la cinta se queda como estaba.
        const pending = this.session.pendingTrainerBattle;
        this.recording = !!pending?.facility || !!pending?.frontier;
        const { playerGender = 'male', environment, backdrop } = context;
        if (this.recording) this.tape = { state, playerGender, ...(environment ? { environment } : {}), ...(backdrop ? { backdrop } : {}), events: [] };
        return renderer.showBattle(state, context);
      },
      play: (event: DomainEvent): Promise<void> => {
        this.saw([event]);
        return renderer.play(event);
      },
      playSequence: (events: readonly DomainEvent[]): Promise<void> => {
        this.saw(events);
        return renderer.playSequence(events);
      },
    } as const;
    // Lo demás pasa tal cual.
    return new Proxy(renderer, {
      get: (target, name) => {
        if (name in shown) return shown[name as keyof typeof shown];
        const value = Reflect.get(target, name, target) as unknown;
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
  }

  /** Apunta lo que pasa en el combate que se graba. */
  private saw(events: readonly DomainEvent[]): void {
    if (this.recording && this.session.mode === 'battle') this.tape?.events.push(...events.filter(isShown));
  }

  /** MoveRecordedBattleToSaveData: el último pasa a la partida, en el sitio del que hubiera. Dice si había alguno. */
  save(): boolean {
    if (!this.tape || this.tape.events.length === 0) return false;
    this.session.player = this.session.requirePlayer().with({ battleRecord: { ...this.tape, events: [...this.tape.events] } });
    return true;
  }

  /** PlayRecordedBattle: el combate guardado, de principio a fin o hasta que se pulse B, sin cambiarle nada al jugador. */
  async play(): Promise<void> {
    const record = this.session.requirePlayer().data.battleRecord;
    if (!record) return;
    const own = this.session.requirePlayer();
    const { state, events, ...place } = record;
    this.session.battle = state;
    this.session.mode = 'battle';
    try {
      // PlayMapChosenOrBattleBGM: la música del rival.
      this.audio.playMusic(battleMusicFor(await this.data.getGameConfig(), own, state.sides.opponent.trainer?.battleMusic ?? ''));
      await this.renderer.setMode('battle');
      await this.renderer.showBattle(state, { inventory: Inventory.empty().toJSON(), ...place, stoppable: true });
      // RecordedBattle_CanStopPlayback: con B se deja a medias.
      const stopped = this.renderer.demoStopped?.();
      const playing = this.show(events);
      playing.catch(() => undefined);
      await Promise.race([playing, ...(stopped ? [stopped] : [])]);
    } finally {
      this.stopped = true;
      this.session.player = own;
      this.session.battle = null;
      this.session.mode = 'overworld';
      await this.renderer.setMode('overworld');
      await this.renderer.showMap(this.session.effectiveMap(), own);
    }
  }

  /** Quien mira lo ha dejado. */
  private stopped = false;

  /** Enseña lo grabado, uno a uno, para poder parar entre medias. */
  private async show(events: readonly DomainEvent[]): Promise<void> {
    this.stopped = false;
    for (const event of events) {
      if (this.stopped) return;
      await this.renderer.play(event);
    }
  }
}
