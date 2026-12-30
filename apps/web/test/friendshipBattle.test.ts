import { describe, expect, it } from 'vitest';
import { ExecuteBattleTurnUseCase, type PokemonData } from '@pokejs/core';
import { startGame, type Game } from './harness';
import { orders } from './orders';

/** La amistad en los combates de verdad: líderes, derrotas y niveles. */
const party = (game: Game): readonly PokemonData[] => game.app.session.requirePlayer().data.party;
/** Una partida con dos Pokémon a 100 de amistad y esos cambios en el primero. */
const start = async (more: Partial<PokemonData> = {}): Promise<Game> => {
  const game = await startGame('05-gym-roxanne');
  const player = game.app.session.requirePlayer();
  game.app.session.player = player.with({ party: party(game).slice(0, 2).map((mon, i) => ({ ...mon, friendship: 100, met: null, caughtBall: 'poke_ball', heldItemId: null, ...(i === 0 ? more : {}) }) as PokemonData) });
  return game;
};

describe('la amistad y los combates', () => {
  it('contra un líder sube a todo el equipo nada más empezar, y más con el Cascabel Alivio o en Lujo Ball', async () => {
    const game = await start({ heldItemId: 'soothe_bell', caughtBall: 'luxury_ball' } as Partial<PokemonData>);
    await orders(game, ['trainerbattle_no_intro', 'TRAINER_ROXANNE_1', 'Texto']);
    expect(party(game).map((m) => m.friendship)).toEqual([104, 102]);
  });

  it('contra uno cualquiera no cambia', async () => {
    const game = await start();
    await orders(game, ['trainerbattle_no_intro', 'TRAINER_CALVIN_1', 'Texto']);
    expect(party(game).map((m) => m.friendship)).toEqual([100, 100]);
  });

  it('caer ante uno 30 niveles por encima duele más que ante uno parecido, y en las instalaciones nada', async () => {
    for (const [level, facility, left] of [[71, false, 95], [70, false, 99], [71, true, 100]] as const) {
      const game = await start();
      const [first, second] = party(game) as [PokemonData, PokemonData];
      const fallen = { ...first, level: 41 };
      game.app.session.player = game.app.session.requirePlayer().with({ party: [fallen, second] });
      await orders(game, ['trainerbattle_no_intro', 'TRAINER_CALVIN_1', 'Texto']);
      const state = game.app.session.battle!;
      // Acaba el combate con el primero en el suelo y el rival de ese nivel todavía en el campo.
      const ended = {
        ...state, phase: 'finished', outcome: { kind: 'win' }, field: { ...state.field, ...(facility ? { facility: 1 } : {}) },
        sides: {
          player: { ...state.sides.player, party: state.sides.player.party.map((m) => (m.uid === fallen.uid ? { ...m, currentHp: 0 } : m)) },
          opponent: { ...state.sides.opponent, party: state.sides.opponent.party.map((m) => ({ ...m, level })) },
        },
      };
      const quiet = new Proxy({}, { get: () => () => undefined }) as never;
      const data = (game.app.scripts as unknown as { repository: never }).repository;
      const turn = new ExecuteBattleTurnUseCase(game.app.session, quiet, data, quiet, quiet, quiet) as unknown as { finish(s: unknown): Promise<void> };
      await turn.finish(ended);
      expect(party(game)[0]!.friendship, `${level} ${facility}`).toBe(left);
    }
  });
});
