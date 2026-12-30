import { describe, expect, it } from 'vitest';
import { passwordGroups, wordText, type EasyChatRequest } from '@pokejs/core';
import { JOHTO, badTexts, data, hasJohto, startGame, type Spot } from './harness';

const SAVE = 'johto/29-red';
const PRIMO = 'Script_T22PC0101_004';

/** Una partida al lado de Primo, con cuántos lleva en el equipo. Escribe lo que haya en `phrase`; vacío, se sale. */
const start = async (party: number) => {
  const phrase: string[] = [];
  const asked: EasyChatRequest[] = [];
  const game = await startGame(SAVE, {
    showMessage: async () => true,
    composeEasyChat: async (request) => {
      asked.push(request);
      const words = request.groups.flatMap((group) => group.words);
      const pair = phrase.splice(0, request.words.length).map((text) => words.find((word) => word.text === text)!.word);
      return pair.length > 0 ? pair : null;
    },
  }, 5, {}, JOHTO);
  await game.moveTo(SAVE, { mapId: 'VioletPokecenter1F', position: { x: 5, y: 6 }, facing: 'up' } as unknown as Spot);
  const player = () => game.app.session.requirePlayer();
  game.app.session.player = player().with({ party: Array.from({ length: party }, (_, i) => ({ ...player().data.party[0]!, uid: `m${i}` as never })) });
  /** Le dice esas palabras y devuelve lo que contesta. */
  const tell = async (words: readonly string[]): Promise<string> => {
    phrase.splice(0, phrase.length, ...words);
    game.said.length = 0;
    await game.app.scripts.run(PRIMO, null);
    return game.said.join(' ');
  };
  return { ...game, asked, player, tell };
};

describe.skipIf(!hasJohto)('las contraseñas de Primo', () => {
  it('EVENTOS dice las de la partida; la de un fondo lo da una sola vez', async () => {
    const game = await start(3);
    // Sin partida guardada no hay contraseñas.
    expect(await game.app.queries.passwords('vacía')).toBeNull();
    await game.app.commands.dispatch({ type: 'game.save', slot: 'e2e' });
    const list = (await game.app.queries.passwords('e2e'))!;
    expect(list).toHaveLength(11);
    expect(new Set(list.map(({ words }) => words.join())).size).toBe(11);
    expect(await game.tell(list[3]!.words)).toContain('new wallpaper');
    expect(game.player().data.bonusWallpapers).toEqual([3]);
    // Se piden de dos en dos, y solo con los grupos de las contraseñas.
    expect(game.asked.map(({ words }) => words.length)).toEqual([2, 2]);
    const [config, chat] = await Promise.all([game.app.queries.gameConfig(), data.getEasyChat()]);
    expect(game.asked[0]!.groups).toEqual(passwordGroups(config.passwords!, chat));
    expect(game.asked[0]!.groups.every((group) => group.words.every(({ word }) => wordText(chat, word) !== ''))).toBe(true);
    // Otra vez la misma: no la da de nuevo.
    expect(await game.tell(list[3]!.words)).toContain('Truly?');
    expect(await game.tell(list[0]!.words)).toContain('new wallpaper');
    expect(game.player().data.bonusWallpapers).toEqual([3, 0]);
    // Ni con las palabras cambiadas de orden.
    expect(await game.tell([...list[1]!.words].reverse())).toContain('Truly?');
    expect(badTexts(game.said)).toEqual([]);
  });

  it('las de los huevos: con sitio, con el equipo lleno y otra vez; y si se sale sin escribir', async () => {
    const game = await start(5);
    await game.app.commands.dispatch({ type: 'game.save', slot: 'e2e' });
    const list = (await game.app.queries.passwords('e2e'))!;
    expect(await game.tell([])).toContain('You cannot possibly mean');
    expect(await game.tell(list[9]!.words)).toContain('received the');
    expect(game.player().data.party.at(-1)).toMatchObject({ speciesId: 'wooper' });
    expect(game.player().data.party).toHaveLength(6);
    // Lleno: no se lo puede dar, y otra vez será.
    expect(await game.tell(list[10]!.words)).toContain('party is full');
    expect(await game.tell(list[9]!.words)).toContain('Truly?');
    game.app.session.player = game.player().with({ party: game.player().data.party.slice(0, 2) });
    expect(await game.tell(list[10]!.words)).toContain('received the');
    expect(game.player().data.party.at(-1)).toMatchObject({ speciesId: 'slugma' });
    expect(badTexts(game.said)).toEqual([]);
  });
});
