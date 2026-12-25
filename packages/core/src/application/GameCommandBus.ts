import { err, domainError, type Result } from '../shared/Result';
import type { GameCommand, GameCommandOf, GameCommandType } from './commands/GameCommand';
import type { CommandHandler, IGameCommandBus } from './ports/driving/IGameCommandBus';

/** Una cola: su última orden, a la que espera la siguiente. */
interface Queue {
  last: Promise<unknown>;
}

/**
 * Implementación del driving port: enruta cada comando a su caso de uso.
 * Los comandos se ejecutan de uno en uno y en orden de llegada (cola): un
 * "Guardar" pulsado mientras el jugador termina un paso espera su turno en
 * lugar de perderse. Las entradas de movimiento consultan `busy` para no acumularse.
 * Cada pantalla que se abre encima tiene su propia cola (`nest`).
 */
export class GameCommandBus implements IGameCommandBus {
  private readonly handlers = new Map<GameCommandType, CommandHandler<GameCommand>>();
  /** La del juego y, encima, la de cada pantalla abierta. */
  private readonly queues: Queue[] = [{ last: Promise.resolve() }];
  private pending = 0;

  /** ¿Hay alguna orden a medias? */
  get busy(): boolean {
    return this.pending > 0;
  }

  /** Dice quién atiende esa clase de orden. */
  register<T extends GameCommandType>(type: T, handler: CommandHandler<GameCommandOf<T>>): void {
    this.handlers.set(type, handler as CommandHandler<GameCommand>);
  }

  /** Manda una orden a quien la atiende, por la cola de arriba. Falla si no hay nadie para ella. */
  dispatch(command: GameCommand): Promise<Result<void>> {
    const handler = this.handlers.get(command.type);
    if (!handler) return Promise.resolve(err(domainError('command.unhandled', `Sin manejador para ${command.type}`)));
    this.pending++;
    const queue = this.queues[this.queues.length - 1] as Queue;
    const run = queue.last.then(async () => {
      try {
        return await handler(command);
      } catch (error: unknown) {
        return err(domainError('command.failed', error instanceof Error ? error.message : String(error)));
      } finally {
        this.pending--;
      }
    });
    queue.last = run;
    return run;
  }

  /** Abre una cola encima; al cerrarla, lo que quede a medias pasa a la de debajo. */
  nest(): () => void {
    const queue: Queue = { last: Promise.resolve() };
    this.queues.push(queue);
    return () => {
      const at = this.queues.indexOf(queue);
      const below = this.queues[at - 1];
      if (!below) return;
      this.queues.splice(at, 1);
      below.last = Promise.all([below.last, queue.last]);
    };
  }
}
