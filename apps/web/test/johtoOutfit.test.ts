import { describe, expect, it } from 'vitest';
import { JOHTO, badTexts, hasJohto, startGame, type Game } from './harness';

const FLAG = 'FLAG_SYS_ROCKET_COSTUME';
/** Lanza un guion inventado y devuelve lo que deja en esa variable. */
const run = async (game: Game, ...commands: unknown[]): Promise<number> => {
  const { labels } = await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> }).load();
  labels['Prueba'] = { kind: 'script', commands: [...commands, { op: 'copyvar', args: ['VAR_PRUEBA', 'VAR_RESULT'] }, { op: 'end', args: [] }] };
  await game.app.scripts.run('Prueba', null);
  return game.app.session.requirePlayer().getVar('VAR_PRUEBA');
};

describe.runIf(hasJohto)('el traje del Team Rocket', () => {
  it('con él puesto no se va en bici, ni se pesca, ni se vuela, ni se escapa', async () => {
    let refreshed = 0;
    const game = await startGame('johto/16-radio-tower', { refreshPlayer: async () => { refreshed++; } } as never, 1, {}, JOHTO);
    const look = { op: 'specialvar', args: ['VAR_RESULT', 'GetPlayerLook'] };
    expect(await run(game, look)).toBe(0);
    // Se lo pone, y los guiones lo notan.
    expect(await run(game, { op: 'setflag', args: [FLAG] }, { op: 'special', args: ['RefreshPlayerLook'] }, look)).toBe(3);
    expect(refreshed).toBe(1);
    // Un Pokémon que sabe volar, con su medalla.
    const player = game.app.session.requirePlayer();
    const [first, ...rest] = player.data.party;
    game.app.session.player = player.with({ party: [{ ...first!, moves: [{ moveId: 'fly', pp: 15, ppUps: 0 }] } as never, ...rest] }).setFlag('FLAG_BADGE05_GET');
    expect((await game.app.scripts.useBike('mach')).ok).toBe(false);
    expect((await game.app.scripts.useRod('old')).ok).toBe(false);
    expect((await game.app.scripts.useEscapeRope('escape_rope' as never, 'x')).ok).toBe(false);
    const dressed = await game.app.scripts.useFieldMove(0, 'FIELD_MOVE_FLY');
    expect(dressed.ok ? null : dressed.error.code).toBe('field_move.cant_use');
    // Con su ropa, sí se sube a la bici.
    game.app.session.player = game.app.session.requirePlayer().clearFlag(FLAG);
    expect((await game.app.scripts.useBike('mach')).ok).toBe(true);
    expect(await run(game, look)).toBe(1);
    expect(badTexts(game.said)).toEqual([]);
  });
});
