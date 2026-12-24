import { feature, featureOn } from '../../domain/config/Features';
import type { GameConfig } from '../../domain/config/GameConfig';
import type { GameSession } from '../session/GameSession';
import type { IClockPort } from '../ports/driven/IClockPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';

/**
 * La hora del mundo. Es la del dispositivo salvo con `clock.playTime` (fake_rtc.c): entonces solo corre mientras se juega,
 * más deprisa que la de verdad, y se para con una flag. Se guarda con la partida (`worldClockMs`).
 */
export class PlayClock implements IClockPort {
  private config: GameConfig | null = null;

  constructor(private readonly device: IClockPort, private readonly session: GameSession, data: Pick<IDataRepositoryPort, 'getGameConfig'>) {
    void Promise.resolve(data.getGameConfig?.()).then((c) => (this.config = c ?? null)).catch(() => undefined);
  }

  /** La hora del juego: la del dispositivo o la acelerada, si la partida usa `clock.*`. */
  now(): number {
    const real = this.device.now();
    const { player } = this.session;
    if (!player || !feature(this.config, 'clock.playTime')) return real;
    const last = this.session.worldClock ?? { at: player.data.worldClockMs ?? real, real };
    const paused = featureOn(this.config, 'clock.pausedFlag', player);
    const at = last.at + (paused ? 0 : Math.max(0, real - last.real) * Number(feature(this.config, 'clock.ratio')));
    this.session.worldClock = { at, real };
    return at;
  }

  /** La hora del dispositivo como texto ISO, para fechar las partidas. */
  isoNow(): string {
    return this.device.isoNow();
  }
}
