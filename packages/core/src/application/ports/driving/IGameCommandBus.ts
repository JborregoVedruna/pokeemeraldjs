import type { Result } from '../../../shared/Result';
import type { GameCommand, GameCommandOf, GameCommandType } from '../../commands/GameCommand';

export type CommandHandler<C extends GameCommand> = (command: C) => Promise<Result<void>>;

/**
 * Driving port: punto de entrada único al núcleo.
 * Los adaptadores (Phaser, Astro) solo hablan con el juego a través de él.
 */
export interface IGameCommandBus {
  dispatch(command: GameCommand): Promise<Result<void>>;
  register<T extends GameCommandType>(type: T, handler: CommandHandler<GameCommandOf<T>>): void;
  /** true mientras se procesa un comando (evita solapar pasos de movimiento). */
  readonly busy: boolean;
}
