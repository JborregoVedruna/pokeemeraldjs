import { movePokeblock, removePokeblock, type Pokeblock } from '../../domain/pokeblock/Pokeblock';
import type { GameSession } from '../session/GameSession';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';

/**
 * Estuche de Pokécubos (pokeblock.c): lo que la pantalla del estuche cambia en la partida. Va directo a la sesión
 * (como las cartas) porque el estuche también se abre con un script o un combate en marcha.
 */
export class PokeblockService {
  constructor(
    private readonly session: GameSession,
    private readonly events: IEventPublisherPort,
  ) {}

  /** Los Pokécubos del estuche, en su orden. */
  list(): readonly Pokeblock[] {
    return this.session.player?.data.pokeblocks ?? [];
  }

  /** TossPokeblock: se tira y los demás suben. */
  toss(index: number): void {
    this.update((blocks) => removePokeblock(blocks, index));
  }

  /** SELECT: SwapPokeblockMenuItems. */
  move(from: number, to: number): void {
    this.update((blocks) => movePokeblock(blocks, from, to));
  }

  private update(change: (blocks: readonly Pokeblock[]) => Pokeblock[]): void {
    const player = this.session.requirePlayer();
    this.session.player = player.with({ pokeblocks: change(player.data.pokeblocks ?? []) });
    this.events.publish({ type: 'player.updated', player: this.session.requirePlayer().toJSON() });
  }
}
