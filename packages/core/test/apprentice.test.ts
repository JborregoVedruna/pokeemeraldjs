import { describe, expect, it } from 'vitest';
import gameConfig from '../../../packages/pokeemerald/public/data/game_config.json';
import { EMPTY_FRONTIER, GameSession, type GameConfig } from '../src';
import { ApprenticeService, type ApprenticeHelpers } from '../src/application/frontier/ApprenticeService';
import { makePlayer, makePokemon } from './helpers';

// FASE 23, tanda 10: el Aprendiz (apprentice.c).

const frontier = (gameConfig as unknown as GameConfig).frontier!;
const cfg = frontier.apprentice!;
const f = cfg.functions;

const helpers: ApprenticeHelpers = {
  levelUp: () => [{ level: 1, move: 'tackle' }, { level: 10, move: 'growl' }, { level: 20, move: 'bite' }, { level: 30, move: 'slam' }, { level: 40, move: 'surf' }, { level: 70, move: 'hyper_beam' }],
  canLearn: (_s, m) => m === 'toxic' || m === 'protect',
  machines: ['toxic', 'protect', 'rest'],
  validMove: () => true,
  speciesName: (s) => s.toUpperCase(),
  moveName: (m) => m.toUpperCase(),
  itemName: (i) => i.toUpperCase(),
  speech: async () => '',
  text: (k) => k,
};

const setup = () => {
  const session = new GameSession();
  session.player = makePlayer({ x: 1, y: 1 }, 'down', [makePokemon('squirtle', 50)]).with({ frontier: EMPTY_FRONTIER, name: 'LEO' });
  let n = 0;
  const service = new ApprenticeService(session, { nextInt: (m: number) => n++ % Math.max(1, m) } as never);
  const call = (fn: number, temps: Record<string, number> = {}) => service.call(frontier, { VAR_0x8004: fn, ...temps }, helpers, () => 7);
  return { session, service, call };
};

describe('Aprendiz', () => {
  it('pide primero el modo de nivel y luego elige sus tres Pokémon de dos en dos', async () => {
    const { service, call } = setup();
    expect((await call(f['gaveLvlmode']!)).temps?.['VAR_RESULT']).toBe(0);
    expect((await call(f['printMsg']!, { VAR_0x8005: 0, VAR_0x8006: cfg.messages['pleaseTeach']! })).message?.label).toBe(cfg.texts.firstMeeting[service.current.id]?.[0]);
    await call(f['setLvlmode']!, { VAR_0x8005: 1 });
    await call(f['shuffleSpecies']!);
    expect((await call(f['gaveLvlmode']!)).temps?.['VAR_RESULT']).toBe(1);
    expect((await call(f['getQuestion']!)).temps?.['VAR_RESULT']).toBe(cfg.questions['whichMon']);
    for (let i = 0; i < 3; i++) {
      await call(f['initQuestionData']!, { VAR_0x8005: cfg.questions['whichMon']! });
      const menu = (await call(f['menu']!, { VAR_0x8005: cfg.asks['2species']! })).menu;
      expect(menu?.options).toHaveLength(2);
      await call(f['setPartyMon']!, { VAR_0x8005: i % 2, VAR_0x8006: i });
      await call(f['answeredQuestion']!);
      if (i === 2) await call(f['randomizeQuestions']!);
    }
    expect(service.current.questionsAnswered).toBe(3);
    expect(service.current.questions).toHaveLength(cfg.questionPossibilities.length - 1);
    expect(service.current.party).toBe(0b010);
  });

  it('al acabar se guarda con su equipo y sale en la Torre en la racha de sus preguntas', async () => {
    const { service, call } = setup();
    await call(f['setLvlmode']!, { VAR_0x8005: 1 });
    await call(f['shuffleSpecies']!);
    for (let i = 0; i < 3; i++) await call(f['answeredQuestion']!);
    await call(f['randomizeQuestions']!);
    // Responde a todas hasta la de la frase.
    for (let guard = 0; guard < 12; guard++) {
      const q = (await call(f['getQuestion']!)).temps?.['VAR_RESULT'];
      if (q === cfg.questions['winSpeech']) break;
      if (q === cfg.questions['whatItem']) service.trySetHeldItem(cfg, guard % 2 ? 'leftovers' : 'leftovers');
      if (q === cfg.questions['whichMove']) await call(f['setMove']!, { VAR_0x8005: 1 });
      await call(f['answeredQuestion']!);
    }
    await call(f['shiftSaved']!);
    service.setWinSpeech([1, 2, 3, 4, 5, 6]);
    await call(f['save']!);
    const saved = service.saved[0];
    expect(saved?.playerName).toBe('LEO');
    expect(saved?.party).toHaveLength(3);
    expect(saved?.speechWon).toEqual([1, 2, 3, 4, 5, 6]);
    // El objeto no se repite: solo uno lleva Restos.
    expect(saved?.party.filter((m) => m.item === 'leftovers').length).toBeLessThanOrEqual(1);
    const streak = cfg.challengeThreshold[saved?.numQuestions ?? 0] ?? 0;
    expect(service.towerCandidates(cfg, streak, 0)).toEqual([0]);
    expect(service.towerCandidates(cfg, streak, 1)).toEqual([]);
    // Al resetearse llega otro aprendiz distinto del guardado.
    await call(f['reset']!);
    expect(service.current.id).not.toBe(saved?.id);
  });
});
