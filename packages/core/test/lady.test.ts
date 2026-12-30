import { describe, expect, it } from 'vitest';
import gameConfig from '../../../packages/pokeemerald/public/data/game_config.json';
import easyChat from '../../../packages/pokeengine/public/data/easy_chat.json';
import { GameSession, type GameConfig, type IDataRepositoryPort } from '../src';
import { LadyService } from '../src/application/lady/LadyService';
import { makePlayer, makePokemon } from './helpers';

/** La señora de Ciudad Calagua (lilycove_lady.c): la de los favores, la de las preguntas y la de los concursos. */
const config = gameConfig as unknown as GameConfig;
const cfg = config.lady!;
const [QUIZ, FAVOR, CONTEST] = [0, 1, 2];
type Player = Parameters<ReturnType<typeof makePlayer>['with']>[0];

/** Una partida con la señora que toque: el tipo sale del ID del jugador. */
const setup = (kind: number, { answers = {}, data = {}, broken = false }: { answers?: Record<string, unknown>; data?: Player; broken?: boolean } = {}) => {
  const session = new GameSession();
  session.player = makePlayer({ x: 1, y: 1 }, 'down', [makePokemon('squirtle', 20)]).with({ name: 'LEO', trainerId: kind * 2, ...data } as never);
  const fail = async (): Promise<never> => { throw new Error('sin datos'); };
  const repo = {
    getGameConfig: async () => config,
    getEasyChat: broken ? fail : async () => easyChat,
    getItem: broken ? fail : async (id: string) => ({ id, name: `<${id}>`, pocket: 'items' }),
  } as unknown as IDataRepositoryPort;
  let n = 0;
  const random = { nextInt: (m: number) => n++ % Math.max(1, m) } as never;
  const lady = new LadyService(session, repo, answers as never, random, (id) => id.length, (id) => id.length + 100);
  const run = (action: string, selected: string | null = null, resultVar: string | null = null) => lady.run(`lady.${action}`, {}, selected, resultVar);
  return { session, run, state: () => session.requirePlayer().data.lady!, value: async (action: string) => (await run(action)).temps['VAR_RESULT'] };
};

describe('la señora de los favores', () => {
  it('se queda con lo que se le da, dice si le gusta y al tercero da su premio', async () => {
    const s = setup(FAVOR, { answers: { chooseBagItem: async () => 'potion' }, data: { inventory: { items: [{ itemId: 'potion', quantity: 2 }] } } as never });
    expect([await s.value('id'), await s.value('gfx'), await s.value('favor_state')]).toEqual([FAVOR, 0, 0]);
    expect(s.session.requirePlayer().getVar('VAR_OBJ_GFX_ID_0')).toBe(cfg.gfx[FAVOR]);
    expect(Object.keys((await s.run('favor_request')).strVars)).toEqual(['0']);
    expect(await s.value('favor_other_player')).toBe(0);
    // Sale uno de la mochila.
    expect(await s.run('favor_open_bag')).toMatchObject({ temps: { VAR_RESULT: 1 }, selectedItem: 'ITEM_POTION' });
    expect(s.session.requirePlayer().data.inventory.items).toEqual([{ itemId: 'potion', quantity: 1 }]);
    const favor = s.state().favor!;
    const items = cfg.favors[favor.favorId]!.items;
    const plain = items.find((i) => i !== favor.bestItem)!;
    // Uno que no quiere, uno normal y el mejor, que vale por todos.
    expect((await s.run('favor_does_like', 'ITEM_NADA')).temps['VAR_RESULT']).toBe(0);
    expect([await s.value('favor_did_like'), await s.value('favor_threshold')]).toEqual([0, 0]);
    expect((await s.run('favor_does_like', `ITEM_${plain.toUpperCase()}`)).temps['VAR_RESULT']).toBe(1);
    expect([await s.value('favor_did_like'), await s.value('favor_threshold')]).toEqual([1, cfg.threshold <= 1 ? 1 : 0]);
    expect([(await s.run('favor_item_name')).strVars[1], (await s.run('favor_player_name')).strVars[2]]).toEqual([`<${plain}>`, 'LEO']);
    expect((await s.run('favor_other_player')).strVars[2]).toBe('LEO');
    await s.run('favor_does_like', `ITEM_${favor.bestItem.toUpperCase()}`);
    expect([await s.value('favor_threshold'), await s.value('favor_state')]).toEqual([1, 1]);
    const prize = await s.run('favor_prize', null, 'VAR_0x8004');
    expect(prize.strVars[1]).toBe(`<${cfg.favors[favor.favorId]!.prize}>`);
    expect(prize.temps['VAR_0x8004']).toBeGreaterThan(0);
    expect(await s.value('favor_state')).toBe(2);
    await s.run('favor_complete');
    expect(await s.value('favor_threshold')).toBe(0);
  });

  it('sin elegir nada no pasa nada, y sin datos el nombre es el del objeto', async () => {
    const s = setup(FAVOR, { answers: { chooseBagItem: async () => null } });
    expect((await s.run('favor_open_bag')).temps['VAR_RESULT']).toBe(0);
    expect(await s.run('nada')).toEqual({ temps: {}, strVars: {} });
    const broken = setup(FAVOR, { answers: { chooseBagItem: async () => 'potion' }, broken: true });
    expect((await broken.run('favor_does_like', 'ITEM_POTION')).strVars[1]).toBe('POTION');
    expect((await broken.run('favor_open_bag')).temps['VAR_RESULT']).toBe(1);
  });
});

describe('la señora de las preguntas', () => {
  it('pregunta algo que el jugador pueda escribir, y se acierta o se falla', async () => {
    let reply: number[] | null = null;
    const s = setup(QUIZ, { answers: { composeEasyChat: async () => reply } });
    expect(await s.value('quiz_state')).toBe(0);
    // 2: la pregunta es suya.
    expect((await s.run('quiz_author')).temps['VAR_RESULT']).toBe(2);
    expect(await s.value('quiz_author_is_lady')).toBe(1);
    expect((await s.run('quiz_show_question')).temps['VAR_RESULT']).toBe(0);
    reply = [s.state().quiz!.correctAnswer];
    expect((await s.run('quiz_get_answer')).temps['VAR_RESULT']).toBe(1);
    const right = await s.run('quiz_is_correct');
    expect([right.temps['VAR_RESULT'], right.strVars[0]]).toEqual([1, right.strVars[1]]);
    expect((await s.run('quiz_correct_answer')).strVars[2]).toBe(right.strVars[0]);
    await s.run('quiz_clear_answer');
    expect(await s.value('quiz_is_correct')).toBe(0);
    // El premio, y a otra pregunta.
    const { prize } = s.state().quiz!;
    expect([(await s.run('quiz_prize_name')).strVars[0], (await s.run('quiz_prize_item')).temps['VAR_0x8005']]).toEqual([`<${prize}>`, prize!.length]);
    await s.run('quiz_complete');
    expect(await s.value('quiz_state')).toBe(1);
    await s.run('quiz_give_prize');
    expect(await s.value('quiz_state')).toBe(2);
    const before = s.state().quiz!.questionId;
    await s.run('quiz_pick_new');
    expect(s.state().quiz!.prevQuestionId).toBe(before);
  });

  it('si no sabe aún la respuesta, salta a la primera que sí', async () => {
    const s = setup(QUIZ);
    await s.run('id');
    const locked = 0x7ffe;
    s.session.player = s.session.requirePlayer().with({ lady: { ...s.state(), quiz: { ...s.state().quiz!, correctAnswer: locked } } });
    const first = s.state().quiz!.questionId;
    await s.run('quiz_author');
    expect(s.state().quiz!.correctAnswer).not.toBe(locked);
    expect(s.state().quiz!.questionId).not.toBe(first);
  });

  it('el jugador deja su pregunta con premio, y otro la encuentra', async () => {
    let reply: number[] | null = null;
    const words = Array.from({ length: 10 }, (_, i) => 100 + i);
    const s = setup(QUIZ, { answers: { composeEasyChat: async () => reply, chooseBagItem: async () => 'potion' }, data: { inventory: { items: [{ itemId: 'potion', quantity: 1 }] } } as never });
    await s.run('quiz_author');
    const known = s.state().quiz!.correctAnswer;
    await s.run('quiz_clear_question');
    expect((await s.run('quiz_set_custom')).temps['VAR_RESULT']).toBe(0);
    reply = words;
    expect((await s.run('quiz_set_custom')).temps['VAR_RESULT']).toBe(1);
    expect(s.state().quiz!.correctAnswer).toBe(words[s.state().quiz!.question.length]);
    expect((await s.run('quiz_open_bag')).selectedItem).toBe('ITEM_POTION');
    await s.run('quiz_take_prize', 'ITEM_POTION');
    expect(s.session.requirePlayer().data.inventory.items ?? []).toEqual([]);
    await s.run('quiz_record', 'ITEM_POTION');
    await s.run('quiz_set_waiting');
    expect(await s.value('quiz_waiting')).toBe(1);
    expect((await s.run('quiz_author_is_lady')).strVars[0]).toBe('LEO');
    // 0: la hizo quien la mira; 1: otra persona.
    s.session.player = s.session.requirePlayer().with({ lady: { ...s.state(), quiz: { ...s.state().quiz!, correctAnswer: known } } });
    expect((await s.run('quiz_author')).temps['VAR_RESULT']).toBe(0);
    s.session.player = s.session.requirePlayer().with({ name: 'ANA' });
    expect(await s.run('quiz_author')).toMatchObject({ temps: { VAR_RESULT: 1 }, strVars: { 0: 'LEO' } });
    // Sin las palabras no hay pregunta.
    const wordless = setup(QUIZ, { broken: true });
    expect((await wordless.run('quiz_show_question')).temps['VAR_RESULT']).toBe(0);
    expect((await wordless.run('quiz_set_custom')).temps['VAR_RESULT']).toBe(0);
    expect((await wordless.run('quiz_correct_answer')).strVars[2]).toBe('');
    expect((await setup(QUIZ, { answers: { chooseBagItem: async () => null } }).run('quiz_open_bag')).temps['VAR_RESULT']).toBe(0);
  });
});

describe('la señora de los concursos', () => {
  const block = { color: 1, spicy: 20, dry: 0, sweet: 0, bitter: 0, sour: 0, feel: 10 };
  it('prueba los Pokécubos: los de su sabor cuentan, y sale en la tele', async () => {
    let pick = -1;
    const s = setup(CONTEST, { answers: { choosePokeblock: async () => pick }, data: { pokeblocks: [block, { ...block, spicy: 0, dry: 9 }, block, block] } as never });
    expect([await s.value('id'), await s.value('gfx'), await s.value('contest_given')]).toEqual([CONTEST, 1, 0]);
    const { category } = s.state().contest!;
    expect(s.session.requirePlayer().getVar('VAR_OBJ_GFX_ID_1')).toBe(cfg.contest![category]!.monGfx);
    expect(await s.value('contest_category')).toBe(category);
    expect(Object.values((await s.run('contest_buffer_names')).strVars)).toHaveLength(2);
    expect((await s.run('contest_mon_species')).temps['VAR_0x8005']).toBe((cfg.contest![category]!.species ?? '').length + 100);
    // Que le guste lo picante.
    s.session.player = s.session.requirePlayer().with({ lady: { ...s.state(), contest: { ...s.state().contest!, category: 0 } } });
    expect((await s.run('contest_open_case')).temps['VAR_RESULT']).toBe(0xffff);
    pick = 1;
    expect((await s.run('contest_open_case')).temps).toEqual({ VAR_0x8004: 0, VAR_RESULT: 1 });
    await s.run('contest_show_on_air');
    pick = 0;
    expect((await s.run('contest_open_case')).temps).toEqual({ VAR_0x8004: 1, VAR_RESULT: 0 });
    expect(s.state().contest!).toMatchObject({ numGoodPokeblocksGiven: 1, numOtherPokeblocksGiven: 1, maxSheen: 20, playerName: 'LEO' });
    expect(s.session.requirePlayer().data.pokeblocks).toHaveLength(2);
    await s.run('contest_set_given');
    expect(await s.value('contest_given')).toBe(1);
    const shows = () => (s.session.requirePlayer().data.tv?.shows ?? []).map((x) => x.data['pokeblockState']);
    expect(shows()).toEqual(['bad']);
    for (let i = 0; i < cfg.threshold; i++) {
      s.session.player = s.session.requirePlayer().with({ pokeblocks: [block] as never });
      await s.run('contest_open_case');
    }
    expect(await s.value('contest_show_go_on_air')).toBe(1);
  });
});

describe('un juego sin señora', () => {
  it('no hace nada', async () => {
    const session = new GameSession();
    session.player = makePlayer({ x: 1, y: 1 }, 'down', []);
    const lady = new LadyService(session, { getGameConfig: async () => { throw new Error('sin datos'); } } as never, {} as never, { nextInt: () => 0 } as never, () => 0);
    expect(await lady.run('lady.id', {}, null, null)).toEqual({ temps: {}, strVars: {} });
  });
});
