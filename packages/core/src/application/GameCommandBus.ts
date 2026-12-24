import { err, domainError, type Result } from '../shared/Result';
import type { GameCommand, GameCommandOf, GameCommandType } from './commands/GameCommand';
import type { CommandHandler, IGameCommandBus } from './ports/driving/IGameCommandBus';

/**
 * Implementación del driving port: enruta cada comando a su caso de uso.
 * Los comandos se ejecutan de uno en uno y en orden de llegada (cola): un
 * "Guardar" pulsado mientras el jugador termina un paso espera su turno en
 * lugar de perderse. Las entradas de movimiento consultan `busy` para no acumularse.
 */
export class GameCommandBus implements IGameCommandBus {
  private readonly handlers = new Map<GameCommandType, CommandHandler<GameCommand>>();
  private queue: Promise<unknown> = Promise.resolve();
  private pending = 0;

  /** ¿Hay alguna orden a medias? */
  get busy(): boolean {
    return this.pending > 0;
  }

  /** Dice quién atiende esa clase de orden. */
  register<T extends GameCommandType>(type: T, handler: CommandHandler<GameCommandOf<T>>): void {
    this.handlers.set(type, handler as CommandHandler<GameCommand>);
  }

  /** Manda una orden a quien la atiende. Falla si no hay nadie para ella. */
  dispatch(command: GameCommand): Promise<Result<void>> {
    const handler = this.handlers.get(command.type);
    if (!handler) return Promise.resolve(err(domainError('command.unhandled', `Sin manejador para ${command.type}`)));
    this.pending++;
    const run = this.queue.then(async () => {
      try {
        return await handler(command);
      } catch (error: unknown) {
        return err(domainError('command.failed', error instanceof Error ? error.message : String(error)));
      } finally {
        this.pending--;
      }
    });
    this.queue = run;
    return run;
  }
}
