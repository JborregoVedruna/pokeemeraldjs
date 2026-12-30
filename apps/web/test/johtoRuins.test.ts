import { describe, expect, it } from 'vitest';
import type { PokemonData } from '@pokejs/core';
import { JOHTO, badTexts, hasJohto, startGame, type Spot } from './harness';

const SAVE = 'johto/29-red';

/** La partida en una sala de las ruinas, con esos objetos y el primero del equipo con ese cambio. `solve`: si se resuelve el puzle que se abra. */
const start = async (mapId: string, [x, y]: readonly [number, number], { items = [] as string[], mon = {} as Partial<PokemonData>, solve = false } = {}) => {
  // Los puzles que se abren y los carteles que se leen.
  const [puzzles, plaques]: [number[], string[]] = [[], []];
  const game = await startGame(SAVE, {
    playTilePuzzle: async (_, { index }) => (puzzles.push(index), solve), showPlaque: async (picture) => void plaques.push(picture),
  }, 5, {}, JOHTO);
  await game.moveTo(SAVE, { mapId, position: { x, y }, facing: 'up' } as unknown as Spot);
  const player = () => game.app.session.requirePlayer();
  let now = player().with({ party: player().data.party.map((p, i) => (i === 0 ? { ...p, ...mon } : p)) });
  for (const item of items) {
    const added = now.inventory.add('items', item as never, 1);
    if (added.ok) now = now.withInventory(added.value);
  }
  game.app.session.player = now;
  game.said.length = 0;
  return { ...game, player, puzzles, plaques, say: () => game.said.join(' '), run: (label: string) => game.app.scripts.run(label, null) };
};
/** Usa un objeto o un movimiento de campo. */
type Game = Awaited<ReturnType<typeof start>>;
const use = (game: Game, itemId: string) => game.app.commands.dispatch({ type: 'item.use', itemId: itemId as never, targetUid: null });

describe.skipIf(!hasJohto)('las Ruinas Alfa', () => {
  it('sin resolver el puzle no pasa nada; al resolverlo se cae a la sala de los Unown', async () => {
    const left = await start('RuinsOfAlphNortheastEntranceFirstRoom', [6, 7]);
    await left.run('Script_D24R0202_000');
    expect([left.puzzles, left.player().hasFlag('FLAG_SYS_ALPH_PUZZLE_KABUTO'), left.player().mapId]).toEqual([[0], false, 'RuinsOfAlphNortheastEntranceFirstRoom']);
    const done = await start('RuinsOfAlphNortheastEntranceFirstRoom', [6, 7], { solve: true });
    await done.run('Script_D24R0202_000');
    expect([done.player().hasFlag('FLAG_SYS_ALPH_PUZZLE_KABUTO'), done.player().mapId, done.player().getVar('VAR_UNK_40DD')]).toEqual([true, 'RuinsOfAlphUndergroundHall', 1]);
    expect(badTexts(done.said)).toEqual([]);
  });

  it('la Cuerda Huida abre la sala oculta sin gastarse ni sacar de las ruinas', async () => {
    const game = await start('RuinsOfAlphNortheastEntranceFirstRoom', [6, 3], { items: ['escape_rope'] });
    await game.run('Script_D24R0202_001');
    expect(game.plaques).toEqual(['tile_puzzle/word_0.png']);
    const held = game.player().inventory.quantityOf('escape_rope' as never);
    expect((await use(game, 'escape_rope')).ok).toBe(true);
    expect([game.player().hasFlag('FLAG_OPENED_ALPH_ESCAPE_ROPE_SECRET_ROOM'), game.player().mapId, game.player().inventory.quantityOf('escape_rope' as never)]).toEqual([true, 'RuinsOfAlphNortheastEntranceFirstRoom', held]);
    // La segunda vez ya está abierta.
    await use(game, 'escape_rope');
    expect(game.say()).not.toBe('');
    expect(badTexts(game.said)).toEqual([]);
  });

  it('Destello y la Piedra Agua, cada uno en la suya', async () => {
    const lit = await start('RuinsOfAlphSoutheastEntranceFirstRoom', [6, 3], { mon: { moves: [{ moveId: 'flash', pp: 5, ppUps: 0 }] as never } });
    expect((await lit.app.commands.dispatch({ type: 'party.field_move', partyIndex: 0, fieldMove: 'FIELD_MOVE_FLASH' } as never)).ok).toBe(true);
    expect(lit.player().hasFlag('FLAG_OPENED_ALPH_FLASH_SECRET_ROOM')).toBe(true);
    const wet = await start('RuinsOfAlphSouthwestEntranceFirstRoom', [6, 3], { items: ['water_stone'] });
    // Fuera de su sitio, no.
    await wet.moveTo(SAVE, { mapId: 'RuinsOfAlphSouthwestEntranceFirstRoom', position: { x: 6, y: 4 }, facing: 'up' } as unknown as Spot);
    expect(await wet.app.queries.hasItemTarget({ id: 'water_stone', pocket: 'items' } as never)).toBe(false);
  });

  it('con Ho-Oh en el equipo se abre la cuarta', async () => {
    const without = await start('RuinsOfAlphNorthwestEntranceFirstRoom', [6, 3]);
    await without.run('Script_D24R0208_001');
    expect([without.plaques, without.player().hasFlag('FLAG_OPENED_ALPH_HO_OH_SECRET_ROOM')]).toEqual([['tile_puzzle/word_3.png'], false]);
    const game = await start('RuinsOfAlphNorthwestEntranceFirstRoom', [6, 3], { mon: { speciesId: 'ho_oh' as never } });
    await game.run('Script_D24R0208_001');
    expect(game.player().hasFlag('FLAG_OPENED_ALPH_HO_OH_SECRET_ROOM')).toBe(true);
  });
});
