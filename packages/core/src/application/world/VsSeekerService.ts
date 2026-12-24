import { feature } from '../../domain/config/Features';
import type { GameConfig } from '../../domain/config/GameConfig';
import { ItemId } from '../../domain/items/Item';
import type { PlayerState } from '../../domain/player/PlayerState';
import type { Emote, MovementStep } from '../../domain/scripting/Movement';
import { trainerFlag } from '../../domain/trainer/Trainer';
import { canSeekRematch, seekRematch, stopSeeking } from '../../domain/trainer/Rematch';
import type { Direction } from '../../domain/world/Direction';
import { isOutdoorMapType } from '../../domain/world/RegionMap';
import { domainError, err, ok, type Result } from '../../shared/Result';
import { textPages } from '../../shared/Texts';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IScriptPresenterPort } from '../ports/driven/IScriptPresenterPort';
import type { GameSession, MapObjectState } from '../session/GameSession';

/** VSSEEKER_RECHARGE_STEPS: los pasos de la batería y los que dura la búsqueda. */
const RECHARGE_STEPS = 100;
/** Lo que se ve en pantalla alrededor del jugador (IsTrainerVisibleOnScreen). */
const RANGE = { x: 7, y: 5 } as const;
const FACINGS: readonly Direction[] = ['up', 'down', 'left', 'right'];

/** Los pasos de la batería y, mientras busca, los que lleva (trainerRematchStepCounter). */
export interface VsSeekerState {
  readonly battery: number;
  /** null: no está buscando. */
  readonly searching: number | null;
}
const EMPTY: VsSeekerState = { battery: 0, searching: null };

/**
 * El Buscapelea (vs_seeker.c): se carga andando y, al usarlo, los entrenadores a la vista que quieren otro combate dan vueltas
 * y esperan a que se les hable. Solo con `vsSeeker.chargingFlag`; con él en la mochila, las llamadas no traen revanchas.
 */
export class VsSeekerService {
  constructor(
    private readonly session: GameSession,
    private readonly presenter: IScriptPresenterPort,
    private readonly audio: IAudioPort,
    private readonly random: IRandomPort,
    private readonly config: () => Promise<GameConfig>,
  ) {}

  /** ¿Tiene el Buscapelea? */
  private static owned(player: PlayerState): boolean {
    return player.inventory.quantityOf(ItemId('vs_seeker')) > 0;
  }

  /** IsVsSeekerEnabled: el juego lo tiene encendido y el jugador lo lleva. */
  async enabled(): Promise<boolean> {
    return feature(await this.config(), 'vsSeeker.chargingFlag') !== null && VsSeekerService.owned(this.session.requirePlayer());
  }

  /** Guarda la carga del Buscapelea; mientras busca, la flag del juego está puesta. */
  private save(state: VsSeekerState, flag: string | null): void {
    const player = this.session.requirePlayer().with({ vsSeeker: state });
    this.session.player = !flag || flag === '*' ? player : state.searching === null ? player.clearFlag(flag) : player.setFlag(flag);
  }

  /** UpdateVsSeekerStepCounter: un paso más de batería y de búsqueda. */
  async step(): Promise<void> {
    const config = await this.config();
    const flag = feature(config, 'vsSeeker.chargingFlag');
    if (flag === null || !config.rematch) return;
    const player = this.session.requirePlayer();
    const state = player.data.vsSeeker ?? EMPTY;
    const battery = VsSeekerService.owned(player) ? Math.min(RECHARGE_STEPS, state.battery + 1) : state.battery;
    const searching = state.searching === null ? null : state.searching + 1;
    if (searching !== null && searching >= RECHARGE_STEPS) return this.finish({ battery, searching: null }, flag);
    if (battery !== state.battery || searching !== state.searching) this.save({ battery, searching }, flag);
  }

  /** Se acaba la búsqueda (ClearAllTrainerRematchStates): ya nadie quiere revancha y dejan de dar vueltas. */
  private finish(state: VsSeekerState, flag: string): void {
    this.save(state, flag);
    this.session.player = stopSeeking(this.session.requirePlayer());
    for (const o of this.session.objects.values()) if (o.seeking) this.settle(o, FACINGS[this.random.nextInt(4)] ?? 'down');
  }

  /** Deja de dar vueltas y se queda mirando hacia `facing`. */
  private settle(object: MapObjectState, facing: Direction): void {
    object.seeking = false;
    object.homeFacing = facing;
  }

  /** MapResetTrainerRematches: al cambiar de mapa se pierde la búsqueda. */
  async onMapLoaded(): Promise<void> {
    const flag = feature(await this.config(), 'vsSeeker.chargingFlag');
    const state = this.session.player?.data.vsSeeker;
    if (flag !== null && state && state.searching !== null) this.finish({ ...state, searching: null }, flag);
  }

  /** ClearRematchMovementByTrainerId: tras el combate, el entrenador se queda quieto. */
  afterBattle(localId: number | null): void {
    const object = localId === null ? undefined : this.session.objects.get(localId);
    if (object?.seeking) this.settle(object, object.facing);
  }

  /** FieldUseFunc_VsSeeker y las tareas que siguen. */
  async use(): Promise<Result<void>> {
    const config = await this.config();
    const flag = feature(config, 'vsSeeker.chargingFlag');
    const { rematch } = config;
    const map = this.session.effectiveMap();
    const outside = (isOutdoorMapType(map.data.mapType) && !rematch?.seeker?.blockedMaps.includes(String(map.id))) || (rematch?.seekerMaps ?? []).includes(String(map.id));
    if (flag === null || !rematch || !outside) return err(domainError('item.cant_use', 'Aquí no se puede usar.'));
    const say = async (key: string, vars: Record<string, string | number> = {}): Promise<Result<void>> => {
      await this.presenter.showMessage(textPages(`VSSeeker_Text_${key}`, vars), { ask: 'none' });
      await this.presenter.closeMessage();
      return ok(undefined);
    };
    let player = this.session.requirePlayer();
    const state = player.data.vsSeeker ?? EMPTY;
    if (state.battery < RECHARGE_STEPS) return say('BatteryNotChargedNeedXSteps', { STR_VAR_1: RECHARGE_STEPS - state.battery });
    const beaten = (trainer: string): boolean => player.hasFlag(trainerFlag(trainer));
    const { x, y } = player.position;
    const near = [...this.session.objects.values()].flatMap((object) => {
      const trainer = object.event.kind === 'trainer' ? object.event.trainerId : undefined;
      if (!trainer || !object.visible || Math.abs(object.x - x) > RANGE.x || Math.abs(object.y - y) > RANGE.y) return [];
      return [{ object, trainer, fought: beaten(trainer), again: canSeekRematch(player, rematch, trainer) }];
    });
    if (!near.some((t) => !t.fought || t.again)) return say('NoTrainersWithinRange');

    // Task_VsSeekerFrameCountdown y _PlaySoundAndGetResponseCode: dos pitidos con el jugador en la pose.
    await this.presenter.playPlayerPose?.();
    const frames = (n: number): Promise<void> => this.presenter.delay((n * 1000) / 60);
    await frames(16);
    for (let i = 0; i < 2; i++) {
      this.audio.playSound('se_contest_mons_turn');
      await frames(11);
    }
    this.save({ battery: 0, searching: null }, flag);
    // En Rojo Fuego no siempre quieren (GetVsSeekerResponseInArea); los que luchan juntos contestan lo mismo.
    const willing = new Map<string, boolean>();
    const answers = near.map(({ object, trainer, fought, again: rematchable }) => {
      if (fought && rematchable && !willing.has(trainer)) willing.set(trainer, !rematch.seeker || this.random.nextInt(100) >= 100 - rematch.seeker.willing);
      const again = rematchable && willing.get(trainer) !== false;
      const emote: Emote = !fought ? 'exclamation' : again ? 'double_exclamation' : 'x';
      const steps: MovementStep[] = [...(fought && again ? [{ kind: 'walk_in_place', direction: 'down', speed: 'faster' } as const] : []), { kind: 'emote', emote }];
      if (fought && again) player = seekRematch(this.session.requirePlayer(), rematch, trainer, config.rematch?.progressFlags ?? []);
      if (fought && again) this.session.player = player;
      return { object, eager: fought && again, done: this.presenter.moveObject(object.event.localId, steps) };
    });
    await Promise.all([...answers.map((a) => a.done), frames(48)]);
    if (answers.some((a) => a.eager)) {
      this.audio.playSound('se_pin');
      this.save({ battery: 0, searching: 0 }, flag);
      for (const { object, eager } of answers) if (eager) object.seeking = true;
      return ok(undefined);
    }
    return near.some((t) => !t.fought) ? ok(undefined) : say('TrainersNotReady');
  }
}
