import { describe, expect, it } from 'vitest';
import gameConfig from '../../../packages/pokeemerald/public/data/game_config.json';
import frontierData from '../../../packages/pokeemerald/public/data/frontier.json';
import { BattleTowerService, EMPTY_FRONTIER, GameSession, type FrontierData, type GameConfig, type IDataRepositoryPort, type PokemonData } from '../src';
import { ApprenticeService, type ApprenticeHelpers } from '../src/application/frontier/ApprenticeService';
import { PikeService } from '../src/application/frontier/PikeService';
import { PyramidService } from '../src/application/frontier/PyramidService';
import { makePlayer, makePokemon } from './helpers';

/** Lo menos corriente del Frente Batalla: el Ás, las parejas, las cintas, la dama del Pique, las pistas de la Pirámide y el aprendiz a medias. */
const frontier = (gameConfig as unknown as GameConfig).frontier!;
const roster = (frontierData as unknown as FrontierData).rosters['frontier']!;
const repo = {
  getFrontier: async () => frontierData, getEasyChat: async () => null, getStrings: async () => ({}),
  getTrainer: async (id: string) => ({ id, name: id.replace('TRAINER_', '') }),
} as unknown as IDataRepositoryPort;
type State = typeof EMPTY_FRONTIER;
const place = (name: string): number => frontier.facilities!.indexOf(name);
const setup = (facility: string, state: Partial<State> = {}, { rolls = [], vars = {}, party = ['squirtle', 'bulbasaur', 'charmander'], flags = [] }: { rolls?: number[]; vars?: Record<string, number>; party?: string[]; flags?: string[] } = {}) => {
  const session = new GameSession();
  session.player = makePlayer({ x: 1, y: 1 }, 'down', party.map((id) => makePokemon(id, 50))).with({
    name: 'LEO', frontier: { ...EMPTY_FRONTIER, ...state }, flags, vars: { VAR_FRONTIER_FACILITY: place(facility), ...vars },
  } as never);
  let i = 0;
  const random = { nextInt: (m: number) => (i < rolls.length ? rolls[i++]! : i++) % Math.max(1, m) } as never;
  const tower = new BattleTowerService(session, repo, random);
  return { session, random, tower, state: () => session.requirePlayer().data.frontier!, party: () => session.requirePlayer().data.party };
};
const key = (facility: string, mode = 0, lvl = 0): string => `${facility}:${mode}:${lvl}`;

describe('Torre Batalla', () => {
  const f = frontier.towerFunctions!;
  const call = (s: ReturnType<typeof setup>, name: string, temps: Record<string, number> = {}) => s.tower.call(frontier, { VAR_0x8004: f[name]!, ...temps }, null as never);

  it('el nombre del Ás, si la instalación tiene uno', async () => {
    const s = setup('tower');
    expect(await s.tower.brainName(frontier, 0)).toBe('ANABEL');
    expect(await s.tower.brainName(frontier, 99)).toBeNull();
  });

  it('en múltiples, los dos rivales ya estaban elegidos, y el compañero lleva su dibujo', async () => {
    const [a, b, partner] = roster.trainers;
    const s = setup('tower', { battleNum: 1, trainerIds: ['x', 'y', a!.id, b!.id], extra: { towerPartner: { id: partner!.id, mons: [] } } } as never, { vars: { VAR_FRONTIER_BATTLE_MODE: frontier.modes!['multis']! } });
    await call(s, 'setOpponent');
    expect(s.tower.opponents).toEqual([a!.id, b!.id]);
    const p = s.session.requirePlayer();
    expect([p.getVar('VAR_OBJ_GFX_ID_0'), p.getVar('VAR_OBJ_GFX_ID_1')]).toEqual([a!.graphicsNum, b!.graphicsNum]);
    await call(s, 'setPartnerGfx');
    expect(s.session.requirePlayer().getVar('VAR_OBJ_GFX_ID_E')).toBe(partner!.graphicsNum);
  });

  it('un rival guardado sale en su racha', async () => {
    const s = setup('tower');
    const special = roster.trainers[3]!;
    s.tower.specialOpponents = { handles: () => false, pick: () => special.id, data: async () => null, intro: async () => '', trainer: async () => null } as never;
    await call(s, 'setOpponent');
    expect([s.tower.opponents, s.state().trainerIds[0], s.session.requirePlayer().getVar('VAR_OBJ_GFX_ID_0')]).toEqual([[special.id], special.id, special.graphicsNum]);
  });

  it('con más de 55 seguidas, la cinta a los elegidos que no la tengan', async () => {
    const s = setup('tower', { selectedPartyMons: [1, 3] } as never);
    await call(s, 'setData', { VAR_0x8005: frontier.towerData!['winStreak']!, VAR_0x8006: 55 });
    expect((await call(s, 'giveRibbons')).temps?.['VAR_RESULT']).toBe(0);
    await call(s, 'setData', { VAR_0x8005: frontier.towerData!['winStreak']!, VAR_0x8006: 56 });
    expect((await call(s, 'giveRibbons')).temps?.['VAR_RESULT']).toBe(1);
    expect(s.party().map((m) => m.ribbons ?? [])).toEqual([['winning_ribbon'], [], ['winning_ribbon']]);
    // Ya la tienen.
    expect((await call(s, 'giveRibbons')).temps?.['VAR_RESULT']).toBe(0);
  });

  it('lo que no hace nada no hace nada', async () => {
    const s = setup('tower');
    expect(await call(s, 'nop')).toEqual({});
    expect(await call(s, 'getData', { VAR_0x8005: 99 })).toEqual({});
    expect(await s.tower.call(frontier, { VAR_0x8004: 999 }, null as never)).toEqual({});
  });
});

describe('Pique Batalla', () => {
  const pk = frontier.pike!;
  const f = pk.functions;
  const start = (state: Partial<State> = {}, options: Parameters<typeof setup>[2] = {}) => {
    const s = setup('pike', state, options);
    return { ...s, pike: new PikeService(s.session, s.random, s.tower) };
  };
  const helpers = { isTyped: (sp: string, t: string) => ({ squirtle: 'ice', bulbasaur: 'electric', charmander: 'fire' } as Record<string, string>)[sp] === t, maxPp: (m: { pp: number }) => m.pp };
  const call = (s: ReturnType<typeof start>, name: string, temps: Record<string, number> = {}) => s.pike.call(frontier, { VAR_0x8004: f[name]!, ...temps }, helpers);
  const ap = frontier.brains![place('pike')]!.streakAppearances as readonly number[];
  const flags = frontier.symbolFlags![place('pike')]!;

  it('Lucy aparece por el oro con sus rachas, y ya con los dos símbolos cada tanto', () => {
    const type = (win: number, symbols: readonly string[]): number => start({ streaks: { [key('pike')]: win } } as never, { flags: [...symbols] }).pike.queenFightType(frontier, 0);
    expect([type(ap[0]! - ap[3]!, []), type(ap[1]! - ap[3]!, [flags[0]!]), type(3, [])]).toEqual([1, 2, 0]);
    expect([type(ap[0]! - ap[3]!, flags), type(ap[1]! - ap[3]!, flags), type(ap[1]! + ap[2]! - ap[3]!, flags), type(3, flags)]).toEqual([3, 4, 4, 0]);
  });

  it('la dama avisa de la Reina, su sala se prepara y antes se curan los que toquen', async () => {
    const s = start({ battleNum: 13, streaks: { [key('pike')]: ap[0]! - ap[3]! - 1 } } as never);
    expect((await call(s, 'setHintRoom')).temps?.['VAR_RESULT']).toBe(1);
    expect((await call(s, 'getRoomTypeHint')).temps?.['VAR_RESULT']).toBe(pk.roomTypeHints[pk.rooms['brain']!]);
    await call(s, 'setRoomType', { VAR_0x8007: 0 });
    s.session.player = s.session.requirePlayer().with({ frontier: { ...s.state(), extra: { ...s.state().extra, pikeRoomType: pk.rooms['brain'] } } });
    await call(s, 'setRoomObjects');
    expect((await call(s, 'getQueenFightType')).temps?.['VAR_RESULT']).toBe(0);
    s.session.player = s.session.requirePlayer().with({ party: s.party().map((m) => ({ ...m, currentHp: 1 })) });
    const healed = (await call(s, 'healMonsBeforeQueen', { VAR_0x8007: 1 })).temps?.['VAR_RESULT'] ?? 0;
    expect(s.party().filter((m) => m.currentHp === m.stats.hp)).toHaveLength(healed);
  });

  it('el que cuenta algo dice su frase según por dónde se va, y la pantalla parpadea', async () => {
    const s = start({ battleNum: 7, extra: { pikeNpcId: 0 } } as never);
    expect(Object.keys((await call(s, 'bufferNpcMsg')).strVars ?? {})).toEqual(['3']);
    expect(await call(s, 'statusScreenFlash')).toEqual({ flash: true });
    expect((await call(s, 'isIn')).temps?.['VAR_RESULT']).toBe(0);
    expect(s.pike.inWildRoom).toBe(false);
    expect(s.pike.brainReady(frontier)).toBe(0);
  });

  it('los salvajes de nivel abierto van según el más alto, con un mínimo', () => {
    const wild = (level: number, lvlMode: number) => {
      const s = start({ lvlMode } as never);
      s.session.player = s.session.requirePlayer().with({ party: [{ ...s.party()[0]!, level } as PokemonData] });
      return s.pike.wildMon(frontier, 'seviper', () => false)!.level;
    };
    expect([wild(40, 1), wild(61, 1), wild(100, 1) > 90, wild(100, 0) <= 50]).toEqual([60, 60, true, true]);
    expect(start().pike.wildMon(frontier, 'milotic', () => true)).toBeNull();
  });

  it('cada estado respeta el tipo que no puede sufrirlo', async () => {
    const seen = new Set<string>();
    for (let n = 0; n < 40; n++) {
      const s = start({ battleNum: 12 } as never, { rolls: [n, n * 7, n * 3, n * 5, n * 11] });
      s.session.player = s.session.requirePlayer().with({ party: s.party().map((m) => ({ ...m, abilityId: 'none' }) as PokemonData) });
      (s.pike as unknown as { inflictStatus(pk: unknown, isTyped: unknown): boolean }).inflictStatus(pk, helpers.isTyped);
      for (const m of s.party()) if (m.status.kind !== 'none') seen.add(`${String(m.speciesId)} ${m.status.kind}`);
    }
    expect(seen.size).toBeGreaterThan(2);
    expect([...seen].filter((x) => ['squirtle freeze', 'bulbasaur paralysis', 'charmander burn'].includes(x))).toEqual([]);
  });
});

describe('Pirámide Batalla', () => {
  const pc = frontier.pyramid!;
  const start = async (state: Partial<State> = {}, options: Parameters<typeof setup>[2] = {}) => {
    const s = setup('pyramid', state, options);
    // Que lea ya la lista de rivales.
    await s.tower.frontierData();
    const pyramid = new PyramidService(s.session, s.random, s.tower);
    return { ...s, pyramid, call: (name: string, temps: Record<string, number> = {}) => pyramid.call(frontier, { VAR_0x8004: pc.functions[name]!, ...temps }, () => 77) };
  };

  it('el premio se apunta, se da y se quita', async () => {
    const s = await start({ extra: {} } as never);
    expect(s.call('givePrize')).toEqual({ temps: { VAR_RESULT: 0 } });
    s.call('setPrize');
    const { givePrize } = s.call('givePrize') as { givePrize: string };
    expect(pc.earlyPrizes).toContain(givePrize);
    expect(s.call('getData', { VAR_0x8005: pc.data['prize']! }).temps?.['VAR_RESULT']).toBe(77);
    s.pyramid.clearPrize();
    expect(s.call('getData', { VAR_0x8005: pc.data['prize']! }).temps?.['VAR_RESULT']).toBe(0);
  });

  it('cada piso suma a la racha y al récord, y el menú START se abre desde el guion', async () => {
    const s = await start();
    s.call('updateStreak');
    s.call('updateStreak');
    expect(Object.values(s.state().records)).toContain(2);
    expect(s.call('startMenu')).toEqual({ startMenu: true });
    expect([s.call('restoreParty'), s.call('setTrainers'), s.pyramid.call(frontier, { VAR_0x8004: 999 }, () => 0)]).toEqual([{}, {}, {}]);
    expect(s.pyramid.location(frontier)).toBe(pc.locations.none);
  });

  it('la mochila se ordena y se tira de ella, dentro y fuera', async () => {
    const s = await start({ extra: { 'pyramidBag:0': [['hyper_potion', 3], ['ether', 1], ['revive', 2]] } } as never);
    s.pyramid.moveItem(0, 2);
    const names = (): string[] => s.pyramid.view().stacks.map((x) => `${x.itemId}×${x.quantity}`);
    expect(names()[0]).toBe('ether×1');
    s.pyramid.tossItem('hyper_potion', 1);
    s.pyramid.tossItem('ether', 1);
    expect(names().sort()).toEqual(['hyper_potion×2', 'revive×2']);
  });

  it('la pista del vencido: hacia dónde está la salida, o lo que queda', async () => {
    const hints = new Set<string>();
    for (let localId = 1; localId <= pc.hintTypes.length; localId++) for (const [x, y] of [[0, 0], [31, 0], [0, 31], [31, 31], [16, 16], [8, 24]] as const) for (const seed of [1, 7, 12]) {
      const s = await start({ battleNum: 1, trainerIds: roster.trainers.slice(0, 8).map((t) => t.id), extra: { pyramidRandoms: [seed, 5, 9, seed * 3], pyramidTrainerFlags: 1 } } as never, { vars: { VAR_LAST_TALKED: localId } });
      s.session.currentMap = { id: 'BattleFrontier_BattlePyramidFloor', data: { width: 32, metatileIds: Array.from({ length: 1024 }, (_, i) => (i === 32 * 12 + 18 ? pc.exitMetatile : 1)) } } as never;
      s.session.objects.set(localId, { event: { at: { x, y }, kind: 'trainer' }, visible: true } as never);
      s.pyramid.markTrainer(localId);
      const { hint } = s.call('showHintText') as { hint: string };
      hints.add(hint);
    }
    // Todas existen, y las hay de cada clase.
    const texts = new Set(pc.hintTexts.flat(2));
    expect([...hints].filter((h) => !texts.has(h))).toEqual([]);
    expect(hints.size).toBeGreaterThan(6);
  });
});

describe('el Aprendiz, a medias', () => {
  const cfg = frontier.apprentice!;
  const f = cfg.functions;
  const helpers: ApprenticeHelpers = {
    levelUp: () => ['tackle', 'growl', 'bite', 'slam', 'surf', 'hyper_beam'].map((move, i) => ({ level: 1 + i * 10, move })),
    canLearn: () => true, machines: ['toxic', 'protect', 'rest', 'swift'], validMove: () => true,
    speciesName: (s) => `*${s}`, moveName: (m) => m, itemName: (i) => i, speech: async (w) => `[${w.join()}]`, text: (k) => k,
  };
  const start = () => {
    const s = setup('tower');
    const service = new ApprenticeService(s.session, s.random);
    const call = (name: string, temps: Record<string, number> = {}) => service.call(frontier, { VAR_0x8004: f[name]!, ...temps }, helpers, (c) => (c ? 7 : 0));
    return { ...s, service, call, result: async (name: string, temps = {}) => (await call(name, temps)).temps?.['VAR_RESULT'] };
  };

  it('se cuentan las respuestas, se sabe la última pregunta y se elige quién va primero', async () => {
    const s = start();
    await s.call('setId');
    await s.call('setLvlmode', { VAR_0x8005: 1 });
    await s.call('shuffleSpecies');
    expect(await s.result('isFinalQuestion')).toBe(0);
    for (let i = 0; i < 3; i++) await s.call('answeredQuestion');
    await s.call('randomizeQuestions');
    expect(await s.result('getNumPartyMons')).toBe(3);
    await s.call('setLeadMon', { VAR_0x8005: 2 });
    expect(s.service.current.leadMonId).toBe(2);
    expect(await s.call('openBag')).toMatchObject({ openBag: true });
    expect([await s.call('trySetHeldItem'), await s.service.call(frontier, { VAR_0x8004: 999 }, helpers, () => 0)]).toEqual([{}, {}]);
    const { strVars } = await s.call('bufferString', { VAR_0x8005: 0, VAR_0x8006: cfg.buffs['leadMonSpecies']! });
    expect(strVars?.[0]).toMatch(/^\*\w+/);
    expect((await s.call('bufferString', { VAR_0x8005: 1, VAR_0x8006: 99 })).strVars).toEqual({ 1: '' });
    expect((await s.call('bufferString', { VAR_0x8005: 1, VAR_0x8006: cfg.buffs['winSpeech']! })).strVars?.[1]).toBe('[]');
    // Hasta la última, que es la de la frase.
    for (let i = 0; i < 12 && !(await s.result('isFinalQuestion')); i++) await s.call('answeredQuestion');
    expect(await s.result('isFinalQuestion')).toBe(1);
  });

  it('las preguntas de movimiento y de objeto traen lo suyo, y un objeto ya propuesto no vale', async () => {
    const s = start();
    await s.call('setLvlmode', { VAR_0x8005: 2 });
    await s.call('shuffleSpecies');
    for (let i = 0; i < 3; i++) await s.call('answeredQuestion');
    await s.call('randomizeQuestions');
    const asked: string[] = [];
    const items: boolean[] = [];
    for (let i = 0; i < 12 && !(await s.result('isFinalQuestion')); i++) {
      const q = (await s.result('getQuestion')) ?? 0;
      await s.call('initQuestionData', { VAR_0x8005: q });
      const text = async (what: string) => (await s.call('bufferString', { VAR_0x8005: 0, VAR_0x8006: cfg.buffs[what]! })).strVars?.[0] ?? '';
      if (q === cfg.questions['whichMove']) {
        asked.push('movimiento');
        expect((await text('move1')).length * (await text('move2')).length).toBeGreaterThan(0);
        await s.call('setMove', { VAR_0x8005: i % 2 });
      } else if (q === cfg.questions['whatItem']) {
        asked.push('objeto');
        expect(await text('species1')).toMatch(/^\*\w+/);
        items.push(s.service.trySetHeldItem(cfg, 'leftovers'));
      }
      await s.call('freeQuestionData');
      expect(await text('species2')).toBe('');
      await s.call('answeredQuestion');
    }
    expect(new Set(asked).size).toBeGreaterThan(1);
    if (items.length > 1) expect(items.slice(0, 2)).toEqual([true, false]);
  });

  it('al llegar otro, los guardados se corren, y con la lista llena se va el más viejo', async () => {
    const s = start();
    const saved = (n: number) => ({ playerId: s.session.requirePlayer().data.trainerId, playerName: `P${n}`, number: n, id: n % 4, party: [], numQuestions: 3, lvlMode: 1, speechWon: [] });
    const put = (list: unknown[]) => { s.session.player = s.session.requirePlayer().with({ frontier: { ...s.state(), extra: { ...s.state().extra, apprentices: list } } } as never); };
    put([saved(9), null, null, null]);
    await s.call('shiftSaved');
    expect(s.service.saved.map((x) => x?.playerName ?? null).slice(0, 2)).toContain('P9');
    put([saved(9), saved(4), saved(2), saved(6)]);
    await s.call('shiftSaved');
    expect(s.service.saved.filter((x) => x?.playerName === 'P9').length).toBeGreaterThan(0);
    await s.call('setGfxSaved');
    await s.call('setGfx');
    expect(s.session.requirePlayer().getVar('VAR_OBJ_GFX_ID_0')).toBe(7);
  });
});
