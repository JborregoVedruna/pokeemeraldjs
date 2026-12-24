import { ok, err, domainError, type Result } from '../../shared/Result';
import type { GameSession } from '../session/GameSession';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';

/** Cambia el orden del equipo (el primero es el que sale a combatir). Solo fuera de combate. */
export class ReorderPartyUseCase {
  constructor(
    private readonly session: GameSession,
    private readonly events: IEventPublisherPort,
  ) {}

  /** Cambia de sitio a dos del equipo. Falla en combate o si no existen. */
  execute(from: number, to: number): Result<void> {
    if (this.session.mode === 'battle') return err(domainError('party.in_battle', 'No puedes reordenar el equipo durante un combate'));
    const player = this.session.requirePlayer();
    const party = [...player.party];
    if (from < 0 || from >= party.length || to < 0 || to >= party.length) {
      return err(domainError('party.bad_index', 'Posición del equipo no válida'));
    }
    const [moved] = party.splice(from, 1);
    if (!moved) return err(domainError('party.bad_index', 'Posición del equipo no válida'));
    party.splice(to, 0, moved);
    const updated = player.withParty(party);
    if (!updated.ok) return updated;
    this.session.player = updated.value;
    this.events.publish({ type: 'party.changed', party: updated.value.data.party });
    return ok(undefined);
  }
}
