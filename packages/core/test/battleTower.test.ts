import { describe, expect, it } from 'vitest';
import {
  BattleTowerService, brainSymbol, EMPTY_FRONTIER, fixedIvFor, resultsLines, tvShowPages, frontierEnemyLevel, GameSession, pickFrontierMons, randomScaledTrainer,
  type FrontierData, type FrontierMonData, type GameConfig, type IDataRepositoryPort,
} from '../src';
import { makePlayer, makePokemon } from './helpers';

// FASE 23, tanda 3: la Torre Batalla (battle_tower.c): el rival de cada combate, su equipo y las funciones del reto.

type FrontierConfig = NonNullable<GameConfig['frontier']>;

const config: FrontierConfig = {
  battleOutcomeData: 5,
  facilities: ['tower'],
  modes: { singles: 0, doubles: 1, multis: 2, linkMultis: 3 },
  challengeStatus: { saving: 1, paused: 2, won: 3, lost: 4 },
  battleModeVar: 'VAR_FRONTIER_BATTLE_MODE',
  maxStreak: 9999,
  stagesPerChallenge: 7,
  maxLevel50: 50,
  minLevelOpen: 60,
  highTierIndex: 3,
  trainerRanges: [[0, 99], [80, 119], [100, 139], [120, 159], [140, 179], [160, 199], [180, 219], [200, 299]],
  trainerRangesHard: [[100, 119], [120, 139], [140, 159], [160, 179], [180, 199], [200, 219], [220, 239], [200, 299]],
  fixedIvs: [{ upTo: 99, iv: 3 }, { upTo: 119, iv: 6 }, { upTo: 9999, iv: 31 }],
  towerFunctions: { init: 0, getData: 1, setData: 2, setOpponent: 3, setBattleWon: 4, giveRibbons: 5, save: 6, getOpponentIntro: 7, loadLinkOpponents: 12 },
  towerData: { winStreak: 1, winStreakActive: 2, lvlMode: 3 },
};

const mon = (index: number, speciesId: string, heldItemId?: string): FrontierMonData => ({
  index, speciesId, moves: ['tackle'], evs: { hp: 252 }, nature: 'adamant', ball: 'poke', ...(heldItemId ? { heldItemId } : {}),
});

describe('Torre Batalla: rivales y equipos', () => {
  it('el rival sale del rango de su desafío; el último combate, del difícil; desde el 8.º, del último', () => {
    const low = () => 0;
    expect(randomScaledTrainer(config, 0, 0, low)).toBe(0);
    expect(randomScaledTrainer(config, 0, 6, low)).toBe(100);
    expect(randomScaledTrainer(config, 2, 3, (n) => n - 1)).toBe(139);
    expect(randomScaledTrainer(config, 12, 6, low)).toBe(200);
  });

  it('los IV fijos van por el número del entrenador y el nivel, 50 o el más alto del equipo (al menos 60)', () => {
    expect(fixedIvFor(config, 50)).toBe(3);
    expect(fixedIvFor(config, 119)).toBe(6);
    expect(fixedIvFor(config, 250)).toBe(31);
    const party = [makePokemon('squirtle', 72), makePokemon('bulbasaur', 40)];
    expect(frontierEnemyLevel(config, 0, party)).toBe(50);
    expect(frontierEnemyLevel(config, 1, party)).toBe(72);
    expect(frontierEnemyLevel(config, 1, [makePokemon('bulbasaur', 40)])).toBe(60);
  });

  it('el equipo no repite especie ni objeto, y los de nivel alto no salen en el modo 50', () => {
    const mons = { A: mon(0, 'zubat', 'leftovers'), B: mon(1, 'zubat'), C: mon(2, 'onix', 'leftovers'), D: mon(3, 'geodude'), E: mon(9, 'mewtwo') };
    const order = ['A', 'B', 'C', 'E', 'D'];
    // En orden: zubat (Restos); zubat repetido; onix con Restos repetidos; mewtwo es de nivel alto; geodude.
    let i = 0;
    const picked = pickFrontierMons(config, order, mons, 3, 50, (n) => i++ % n);
    expect(picked.map((m) => m.speciesId)).toEqual(['zubat', 'geodude']);
    expect(new Set(picked.map((m) => m.speciesId)).size).toBe(picked.length);
    expect(picked.some((m) => m.speciesId === 'mewtwo')).toBe(false);
    expect(picked.filter((m) => m.heldItemId === 'leftovers').length).toBeLessThanOrEqual(1);
    // En el modo abierto (nivel 100) sí puede salir el de nivel alto.
    const open = pickFrontierMons(config, ['E'], mons, 1, 100, () => 0);
    expect(open.map((m) => m.speciesId)).toEqual(['mewtwo']);
  });
});

const trainer = (id: string, index: number) => ({
  id, index, trainerClass: 'YOUNGSTER', name: id.toUpperCase(), gender: 'male' as const, sprite: '', graphicsId: 'youngster', graphicsNum: 40 + index,
  battleMusic: 'mus_vs_trainer', speech: { before: [], win: [], lose: [] }, monSet: ['A', 'B', 'C'],
});
const DATA: FrontierData = {
  rosters: {
    frontier: {
      trainers: Array.from({ length: 300 }, (_, i) => trainer(`t${i}`, i)),
      mons: { A: mon(0, 'zubat'), B: mon(1, 'onix'), C: mon(2, 'geodude') },
    },
  },
};
const repo = { getFrontier: async () => DATA } as unknown as IDataRepositoryPort;

const setup = () => {
  const session = new GameSession();
  session.player = makePlayer({ x: 1, y: 1 }, 'down', [makePokemon('squirtle', 100)]);
  let n = 0;
  const tower = new BattleTowerService(session, repo, { nextInt: (m: number) => n++ % m } as never);
  return { session, tower };
};
const call = (tower: BattleTowerService, fn: number, arg = 0, value = 0) => tower.call(config, { VAR_0x8004: fn, VAR_0x8005: arg, VAR_0x8006: value });

describe('Torre Batalla: CallBattleTowerFunc', () => {
  it('INIT empieza guardando y, sin racha activa, la deja a 0; con ella activa, la conserva', async () => {
    const { session, tower } = setup();
    session.player = session.requirePlayer().with({ frontier: { ...EMPTY_FRONTIER, streaks: { 'tower:0:0': 5 } } });
    expect((await call(tower, 0)).dynamicWarpHere).toBe(true);
    expect(session.requirePlayer().data.frontier?.challengeStatus).toBe(1);
    expect(session.requirePlayer().data.frontier?.streaks['tower:0:0']).toBe(0);
    await call(tower, 2, 1, 5);
    await call(tower, 2, 2, 1);
    await call(tower, 0);
    expect((await call(tower, 1, 1)).temps?.['VAR_RESULT']).toBe(5);
    expect((await call(tower, 1, 2)).temps?.['VAR_RESULT']).toBe(1);
  });

  it('el rival no se repite en el reto, pone su gráfico y su equipo lleva sus IV y el nivel', async () => {
    const { session, tower } = setup();
    // Modo abierto: al nivel del más alto del equipo.
    session.player = session.requirePlayer().with({ frontier: { ...EMPTY_FRONTIER, lvlMode: 1 } });
    await call(tower, 0);
    await call(tower, 3);
    const first = tower.opponents[0];
    expect(first).toBeDefined();
    expect(session.requirePlayer().getVar('VAR_OBJ_GFX_ID_0')).toBe(40 + Number(first?.slice(1)));
    expect((await call(tower, 4)).temps?.['VAR_RESULT']).toBe(1);
    await call(tower, 3);
    expect(tower.opponents[0]).not.toBe(first);
    const built = await tower.trainer(config, tower.opponents[0] ?? '', 3);
    expect(built?.party).toHaveLength(3);
    expect(built?.party[0]?.level).toBe(100);
    expect(built?.party[0]?.ivs?.hp).toBe(3);
    expect(built?.baseReward).toBe(0);
  });

  it('SAVE deja el estado del reto, en pausa, y pide guardar; sin cable, los rivales por cable están listos', async () => {
    const { session, tower } = setup();
    const out = await call(tower, 6, 2);
    expect(out.save).toBe(true);
    expect(session.requirePlayer().data.frontier?.challengeStatus).toBe(2);
    expect(session.requirePlayer().data.frontier?.challengePaused).toBe(true);
    expect((await call(tower, 12)).temps?.['VAR_RESULT']).toBe(6);
  });
});

describe('Torre Batalla: múltiples, Ás, resultados y el programa de la tele', () => {
  const multiConfig: FrontierConfig = {
    ...config,
    towerFunctions: { ...config.towerFunctions, loadPartners: 10, partnerMsg: 11, setPartnerGfx: 14 },
    partnerMsgIds: { intro: 0, mon1: 1, mon2Ask: 2, accept: 3, reject: 4 },
    partnerTexts: { FACILITY_CLASS_A: ['A0', 'A1', 'A2', 'A3', 'A4'] },
    brains: [{ trainerId: 'TRAINER_ANABEL', gfx: 'anabel', gfxNum: 70, female: true, battledBit: [1, 2], streakAppearances: [35, 70, 35, 1], lost: ['lost0', 'lost1'], won: [] }],
  };
  const classed: FrontierData = {
    ...DATA,
    rosters: { frontier: { ...DATA.rosters['frontier']!, trainers: DATA.rosters['frontier']!.trainers.map((t, i) => ({ ...t, facilityClass: i % 10 === 0 ? 'FACILITY_CLASS_A' : `FACILITY_CLASS_${i % 10}` })) } },
    brainMons: [[
      [{ speciesId: 'alakazam', fixedIv: 24, nature: 'modest', evs: {}, moves: ['psychic'] }],
      [{ speciesId: 'raikou', fixedIv: 31, nature: 'modest', evs: {}, moves: ['thunderbolt'] }],
    ]],
  };
  const multiSetup = () => {
    const session = new GameSession();
    session.player = makePlayer({ x: 1, y: 1 }, 'down', [makePokemon('squirtle', 100)]).setVar('VAR_FRONTIER_BATTLE_MODE', 2);
    let n = 0;
    const repoB = { getFrontier: async () => classed, getTrainer: async () => ({ id: 'TRAINER_ANABEL', name: 'ANABEL', trainerClass: 'SALON MAIDEN', party: [] }), getStrings: async () => ({ lost0: 'Okay, I understand…' }) } as unknown as IDataRepositoryPort;
    return { session, tower: new BattleTowerService(session, repoB, { nextInt: (m: number) => n++ % m } as never) };
  };

  it('seis candidatos de clases distintas con dos Pokémon; al aceptar uno, catorce rivales sin él', async () => {
    const { session, tower } = multiSetup();
    await tower.call(multiConfig, { VAR_0x8004: 10 });
    const candidates = session.requirePlayer().data.frontier?.extra?.['towerCandidates'] as { id: string; mons: string[] }[];
    expect(candidates).toHaveLength(6);
    const classes = candidates.map((c) => classed.rosters['frontier']!.trainers.find((t) => t.id === c.id)?.facilityClass);
    expect(new Set(classes).size).toBe(6);
    expect(session.requirePlayer().getVar('VAR_OBJ_GFX_ID_0')).toBeGreaterThan(0);
    const a = candidates.findIndex((c) => classed.rosters['frontier']!.trainers.find((t) => t.id === c.id)?.facilityClass === 'FACILITY_CLASS_A');
    if (a >= 0) {
      expect((await tower.partnerMessage(multiConfig, 0, a + 2))?.label).toBe('A0');
      await tower.partnerMessage(multiConfig, 3, a + 2);
      const ids = session.requirePlayer().data.frontier?.trainerIds ?? [];
      expect(ids).toHaveLength(14);
      expect(ids).not.toContain(candidates[a]?.id);
      expect((await tower.partnerTrainer(multiConfig))?.party).toHaveLength(candidates[a]?.mons.length ?? 0);
    }
  });

  it('el Ás saca el equipo de su símbolo con sus IV fijos y su frase al perder', async () => {
    const { tower } = multiSetup();
    const silver = await tower.brainTrainer(multiConfig, 0, 0, 34);
    expect(silver?.party.map((m) => m.speciesId)).toEqual(['alakazam']);
    expect(silver?.party[0]?.ivs?.hp).toBe(24);
    expect(silver?.defeatText).toBe('Okay, I understand…');
    expect((await tower.brainTrainer(multiConfig, 0, 1, 69))?.party[0]?.speciesId).toBe('raikou');
    // Con los dos símbolos, en la racha de plata vuelve el equipo de plata.
    expect(brainSymbol(multiConfig, 0, 34, 2)).toBe(0);
    expect(brainSymbol(multiConfig, 0, 69, 2)).toBe(1);
  });

  it('la ventana de resultados de la Torre: título, niveles, racha (actual o anterior) y récord', () => {
    const state = { ...EMPTY_FRONTIER, streaks: { 'tower:0:0': 12 }, records: { 'tower:0:0': 20 }, extra: { 'active:tower:0:0': true } };
    const lines = resultsLines(config, state, 0, 0);
    expect(lines[0]?.key).toBe('gText_SingleBattleRoomResults');
    expect(lines.find((l) => l.key === 'gText_Current')?.y).toBe(49);
    expect(lines.filter((l) => l.key === 'gText_WinStreak').map((l) => l.vars?.['STR_VAR_1'])).toEqual(['  12', '  20', '   0', '   0']);
    expect(lines.some((l) => l.key === 'gText_Prev' && l.y === 97)).toBe(true);
  });

  it('el programa de la Torre: con siete o más combates, el récord y si ganó el último', () => {
    const show = { kind: 'bravo_trainer_battle_tower_profile', active: true, data: { playerName: 'LEO', opponentName: 'ANABEL', species: 'swampert', defeatedSpecies: 'alakazam', numFights: 35, won: 1, levelText: 'OPEN LEVEL', response: 0, words: '5' } };
    const group = Array.from({ length: 15 }, (_, i) => `T${i}`);
    const pages = tvShowPages(show, makePlayer({ x: 0, y: 0 }, 'down', []), { groups: { sTVBravoTrainerBattleTowerTextGroup: group }, speciesName: (s) => s.toUpperCase(), word: () => 'COOL' });
    expect(pages.map((p) => p.label)).toEqual(['T0', 'T1', 'T3', 'T5', 'T11', 'T12', 'T14']);
    expect(pages[1]?.strVars).toEqual(['OPEN LEVEL', '35', '']);
  });
});
