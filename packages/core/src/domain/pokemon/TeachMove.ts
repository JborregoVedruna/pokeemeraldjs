import { domainError, err, ok, type Result } from '../../shared/Result';
import { MAX_MOVES } from './PokemonInstance';
import { maxPp, type Move, type MoveId } from './Move';
import type { PokemonInstance } from './PokemonInstance';
import type { Species } from './Species';

/** ¿Puede aprender la especie este movimiento con una MT/MO? */
export const canLearnByMachine = (species: Species, moveId: MoveId): boolean => species.teachableMoves?.includes(moveId) ?? false;

/**
 * La especie con lo que se le puede enseñar en este juego (`moves`: los de sus máquinas y tutores), como hace expansion al
 * compilar cada juego (make_teachables.py). El catálogo trae la lista entera.
 */
export const taughtHere = (species: Species, moves: ReadonlySet<string>): Species =>
  species.teachableMoves ? { ...species, teachableMoves: species.teachableMoves.filter((m) => moves.has(String(m))) } : species;

/**
 * Enseña un movimiento (MT/MO). Con 4 movimientos hay que indicar cuál se
 * olvida; los de `unforgettable` (las MO del juego) no se pueden olvidar.
 */
export const teachMove = (
  mon: PokemonInstance,
  move: Move,
  forgetIndex: number | null,
  unforgettable: readonly string[],
): Result<PokemonInstance> => {
  const moves = mon.data.moves;
  if (moves.some((m) => m.moveId === move.id)) return err(domainError('teach.already_known', 'Ya conoce ese movimiento'));
  const slot = { moveId: move.id, pp: maxPp(move, 0), ppUps: 0 };
  if (moves.length < MAX_MOVES) return ok(mon.with({ moves: [...moves, slot] }));
  if (forgetIndex === null || forgetIndex < 0 || forgetIndex >= moves.length) {
    return err(domainError('teach.must_forget', 'Tiene que olvidar un movimiento'));
  }
  const forgotten = moves[forgetIndex];
  if (forgotten && unforgettable.includes(String(forgotten.moveId))) {
    return err(domainError('teach.unforgettable', 'Los movimientos de MO no se pueden olvidar'));
  }
  return ok(mon.with({ moves: moves.map((m, i) => (i === forgetIndex ? slot : m)) }));
};

/** Primer Pokémon del equipo que conoce el movimiento (aunque esté debilitado, como checkfieldmove); -1 si ninguno. */
export const partySlotKnowing = (party: readonly PokemonInstance[], moveId: MoveId): number =>
  party.findIndex((p) => p.data.moves.some((m) => m.moveId === moveId));
