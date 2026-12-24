import { describe, expect, it } from 'vitest';
import gameConfig from '../../../packages/pokeemerald/public/data/game_config.json';
import {
  DOME_PLAYER, EFFECTIVENESS_AI_VS_AI, EFFECTIVENESS_BAD, EFFECTIVENESS_GOOD, battleStyle, decideRoundWinners, matchResult,
  movePoints, selectMonsFromParty, statsText, tournamentIdOfOpponent, typeEffectivenessPoints, type DomeEnv, type DomeTournament,
} from '../src/domain/frontier/Dome';

// FASE 23, tanda 7: el Domo Batalla (battle_dome.c).

const dc = (gameConfig as unknown as { frontier: { dome: NonNullable<NonNullable<import('../src/domain/config/GameConfig').GameConfig['frontier']>['dome']> } }).frontier.dome;

const chart: Record<string, Record<string, number>> = { water: { fire: 2, grass: 0.5 }, ground: { flying: 0, fire: 2 }, normal: {} };
const env: DomeEnv = {
  roll: () => 0,
  moveType: (m) => ({ surf: 'water', earthquake: 'ground', tackle: 'normal', growl: 'normal' } as Record<string, string>)[m] ?? 'normal',
  movePower: (m) => (m === 'growl' ? 0 : 90),
  moveIsStatus: (m) => m === 'growl',
  moveExplosion: () => false,
  speciesTypes: (s) => ({ charmander: ['fire'], pidgey: ['normal', 'flying'], oddish: ['grass', 'poison'] } as Record<string, string[]>)[s] ?? ['normal'],
  speciesAbility: () => '',
  baseStatTotal: () => 300,
  typeModifier: (a, d) => chart[a]?.[d] ?? 1,
};

const trainers = (n = 16) => Array.from({ length: n }, (_, i) => ({ id: i === 0 ? DOME_PLAYER : `T${i}`, mons: [], eliminated: false, eliminatedAt: 0, forfeited: false }));

describe('Domo Batalla: puntos y cruces', () => {
  it('GetTypeEffectivenessPoints en los tres modos (x2, x0 y estado)', () => {
    expect(typeEffectivenessPoints(env, 'surf', 'charmander', EFFECTIVENESS_GOOD)).toBe(4);
    expect(typeEffectivenessPoints(env, 'earthquake', 'pidgey', EFFECTIVENESS_BAD)).toBe(8);
    expect(typeEffectivenessPoints(env, 'earthquake', 'pidgey', EFFECTIVENESS_AI_VS_AI)).toBe(-16);
    expect(typeEffectivenessPoints(env, 'growl', 'charmander', EFFECTIVENESS_GOOD)).toBe(0);
  });

  it('el rival de la primera ronda sale de sIdToOpponentId y, eliminado, no hay', () => {
    const t = trainers();
    const first = dc.idToOpponentId[0]?.[0] ?? -1;
    expect(tournamentIdOfOpponent(dc, t, 0, DOME_PLAYER)).toBe(first);
    t[first] = { ...t[first]!, eliminated: true };
    expect(tournamentIdOfOpponent(dc, t, 0, DOME_PLAYER)).toBe(-1);
  });

  it('elige los dos con más puntos; con los tres iguales, ninguno sin azar', () => {
    expect(selectMonsFromParty([1, 5, 3], false, () => 0)).toBe(0b110);
    expect(selectMonsFromParty([2, 2, 2], false, () => 0)).toBe(0);
  });
});

describe('Domo Batalla: rondas y fichas', () => {
  it('cada ronda de la consola deja la mitad (el jugador no lucha aquí)', () => {
    let t: DomeTournament = { trainers: trainers(), winningMoves: [] };
    t = { ...t, trainers: t.trainers.map((x, i) => (i === (dc.idToOpponentId[0]?.[0] ?? -1) ? { ...x, eliminated: true } : x)) };
    t = decideRoundWinners(dc, t, 0, env, () => ({ species: ['charmander', 'pidgey', 'oddish'], moves: [['surf', 'tackle', 'growl', 'earthquake'], ['tackle'], ['surf']] }));
    expect(t.trainers.filter((x) => !x.eliminated).length).toBe(8);
    expect(t.winningMoves.filter(Boolean).length).toBe(7);
  });

  it('el combate sin jugar no tiene ganador; jugado, "ganó usando" (o campeón en la final)', () => {
    const t: DomeTournament = { trainers: trainers(), winningMoves: [] };
    expect(matchResult(dc, t, 0).text).toBe(0);
    const [a = 0, b = 1] = [dc.treeTrainerIds[0] ?? 0, dc.treeTrainerIds[1] ?? 1];
    const played: DomeTournament = { trainers: t.trainers.map((x, i) => (i === b ? { ...x, eliminated: true, eliminatedAt: 0 } : x)), winningMoves: Object.assign([], { [b]: 'surf' }) };
    const r = matchResult(dc, played, 0);
    expect([r.text, r.winner, r.loser]).toEqual([1, a, b]);
  });

  it('estilo equilibrado sin puntos y estadísticas equilibradas con EV repartidos', () => {
    expect(battleStyle(dc, new Array(16).fill(0))).toBe(dc.styleThresholds.findIndex((x) => Object.keys(x).length === 0));
    expect(movePoints(undefined).every((v) => v === 0)).toBe(true);
    const evs = [[85, 85, 85, 85, 85, 85], [85, 85, 85, 85, 85, 85], [85, 85, 85, 85, 85, 85]];
    const mods = evs.map(() => [100, 100, 100, 100, 100, 100]);
    expect(statsText(dc, evs, mods)).toBe(dc.texts.balanced);
    expect(statsText(dc, [[252, 252, 0, 0, 0, 6], [252, 252, 0, 0, 0, 6], [252, 252, 0, 0, 0, 6]], mods)).toBe(dc.statTextOffsets[0]! + 0 + dc.texts.twoGood);
  });
});
