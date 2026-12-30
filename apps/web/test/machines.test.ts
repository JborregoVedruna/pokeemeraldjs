import { readFileSync } from 'node:fs';
import { canLearnByMachine, taughtHere, type Species } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { JOHTO, KANTO, badTexts, dataWith, hasJohto, hasKanto, startGame, type Answers } from './harness';

/** El catálogo del motor trae todo lo que se le puede enseñar a cada uno, y cada juego se queda con lo de sus máquinas y tutores. */
const CATALOG = JSON.parse(readFileSync(new URL('../../../packages/pokeengine/public/data/species.json', import.meta.url), 'utf8')) as readonly Species[];
const GAMES = [['Esmeralda', '', true], ['Rojo Fuego', KANTO, hasKanto], ['HeartGold', JOHTO, hasJohto]] as const;

describe('lo que se puede enseñar', () => {
  it('el catálogo del motor no está recortado por ningún juego', () => {
    const all = new Set(CATALOG.flatMap((s) => (s.teachableMoves ?? []).map(String)));
    // Movimientos que se enseñan en otras generaciones y que ninguno de los tres juegos trae.
    for (const move of ['scald', 'wild_charge', 'dazzling_gleam', 'body_press', 'expanding_force']) expect(all.has(move)).toBe(true);
    expect(CATALOG.find((s) => String(s.id) === 'garchomp')!.teachableMoves!.length).toBeGreaterThan(90);
  });

  it.each(GAMES)('%s: cada máquina y cada tutor tiene a quien enseñar, y nadie aprende lo que el juego no enseña', async (_name, base, there) => {
    if (!there) return;
    const repository = dataWith({}, base);
    const [species, items, config] = [[...(await repository.getAllSpecies()).values()], [...(await repository.getAllItems()).values()], await repository.getGameConfig()];
    const machines = items.flatMap(({ effect }) => (effect.kind === 'teach_move' ? [effect.moveId] : []));
    const taught = new Set([...machines.map(String), ...(config.tutorMoves ?? [])]);
    expect([...taught].filter((move) => !species.some((s) => canLearnByMachine(s, move as never)))).toEqual([]);
    expect(species.flatMap((s) => (s.teachableMoves ?? []).map(String)).filter((move) => !taught.has(move))).toEqual([]);
  });

  it('una especie que no aprende nada así se queda como está', () => {
    const magikarp = { ...CATALOG[0]!, teachableMoves: undefined } as unknown as Species;
    expect(taughtHere(magikarp, new Set())).toBe(magikarp);
  });
});

describe.skipIf(!hasJohto)('HeartGold', () => {
  it('la MT de Respiro se le enseña a un Pokémon que vuela, y a uno que no, no', async () => {
    const g = await startGame('johto/06-goldenrod', {}, 7, {}, JOHTO);
    const player = g.app.session.requirePlayer();
    const [first] = player.data.party;
    const party = [{ ...first!, uid: 'a', speciesId: 'pidgeot', moves: first!.moves.slice(0, 1) }, { ...first!, uid: 'b', speciesId: 'geodude', moves: first!.moves.slice(0, 1) }];
    g.app.session.player = player.with({ party, inventory: { ...player.data.inventory, tm_hm: [{ itemId: 'tm_roost', quantity: 2 }] } } as never);
    const use = async (targetUid: string): Promise<boolean> => (await g.app.commands.dispatch({ type: 'item.use', itemId: 'tm_roost', targetUid } as never)).ok;
    expect([await use('a'), await use('b')]).toEqual([true, false]);
    expect(g.app.session.requirePlayer().data.party.map((m) => m.moves.some(({ moveId }) => String(moveId) === 'roost'))).toEqual([true, false]);
  });

  it.each([['arriba a la izquierda', 'Script_0002_000'], ['arriba a la derecha', 'Script_0002_001'], ['abajo a la derecha', 'Script_0002_002']])('el tutor del Frente (%s) enseña lo que se elige y cobra lo suyo', async (_n, label) => {
    const lists: { label: string; value?: string }[][] = [];
    const answers: Answers = { showMessage: async (_pages, opts) => (opts?.ask === 'yesno' ? true : null) as never, chooseFromList: async ({ rows }) => (lists.push([...rows]), 0), choosePartyMon: async () => 0 } as Answers;
    const g = await startGame('johto/06-goldenrod', answers, 7, {}, JOHTO);
    const player = g.app.session.requirePlayer();
    const mew = { ...player.data.party[0]!, speciesId: 'mew', moves: player.data.party[0]!.moves.slice(0, 1) };
    g.app.session.player = player.with({ party: [mew], frontier: { ...player.data.frontier, battlePoints: 100 } } as never);
    await g.app.scripts.run(label);
    const { party } = g.app.session.requirePlayer().data;
    const [row] = lists[0]!;
    const moves = await dataWith({}, JOHTO).getAllMoves();
    expect([party[0]!.moves.length, moves.get(party[0]!.moves[1]!.moveId)?.name]).toEqual([2, row!.label]);
    expect(g.app.session.requirePlayer().data.frontier!.battlePoints).toBe(100 - Number(row!.value));
    expect(badTexts(g.said)).toEqual([]);
    // Pregunta, enseña y se despide.
    expect(g.said.length).toBeGreaterThan(2);
  });
});
