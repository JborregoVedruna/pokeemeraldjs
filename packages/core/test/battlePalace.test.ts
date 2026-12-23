import { describe, expect, it } from 'vitest';
import { EMPTY_FRONTIER, FacilityService, frontierEnemyLevel, GameSession, rosterFor, type GameConfig } from '../src';
import { palaceFallback, palaceGroupFor, palaceMoveGroup, palaceTarget, PALACE_ATTACK, PALACE_DEFENSE, PALACE_SUPPORT } from '../src/domain/services/impl/battle/PalaceStyle';
import { makePlayer, makePokemon } from './helpers';

// FASE 23, tanda 4: el Palacio Batalla (battle_palace.c y ChooseMoveAndTargetInBattlePalace) y la Carpa de Verdanturf.

type FrontierConfig = NonNullable<GameConfig['frontier']>;
const move = (target: string, category: string) => ({ target, category }) as never;

describe('Palacio Batalla: estilos por naturaleza', () => {
  it('los grupos: ataque (dañinos), defensa (al usuario) y apoyo (de estado y a aliados)', () => {
    expect(palaceMoveGroup(move('selected', 'physical'))).toBe(PALACE_ATTACK);
    expect(palaceMoveGroup(move('user', 'status'))).toBe(PALACE_DEFENSE);
    expect(palaceMoveGroup(move('selected', 'status'))).toBe(PALACE_SUPPORT);
    expect(palaceMoveGroup(move('opponents_field', 'status'))).toBe(PALACE_SUPPORT);
  });

  it('la naturaleza decide el grupo con sus porcentajes (y los de poca vida)', () => {
    // Solitaria: PALACE_STYLE(20, 25, 84, 8) -> [20, 45, 84, 92].
    const lonely = [20, 45, 84, 92];
    expect(palaceGroupFor(lonely, false, 10)).toBe(PALACE_ATTACK);
    expect(palaceGroupFor(lonely, false, 30)).toBe(PALACE_DEFENSE);
    expect(palaceGroupFor(lonely, false, 80)).toBe(PALACE_SUPPORT);
    expect(palaceGroupFor(lonely, true, 80)).toBe(PALACE_ATTACK);
  });

  it('sin movimientos del grupo, uno al azar con un 50 % de no poder usarlo; en dobles, al rival que diga', () => {
    const fights = [0, 1].map((slot) => ({ kind: 'fight' as const, actor: { side: 'player' as const, slot: 0 }, moveSlot: slot, target: { side: 'opponent' as const, slot: 0 } }));
    const rolls = [1, 70];
    const out = palaceFallback(fights, () => move('selected', 'physical'), () => rolls.shift() ?? 0);
    expect(out.action?.moveSlot).toBe(1);
    expect(out.loaf).toBe(true);
    const a = { ref: { side: 'opponent' as const, slot: 0 }, hp: 50 };
    const b = { ref: { side: 'opponent' as const, slot: 1 }, hp: 90 };
    expect(palaceTarget([a, b], 0, () => 0)).toBe(b.ref);
    expect(palaceTarget([a, b], 1, () => 0)).toBe(a.ref);
  });
});

const config: FrontierConfig = {
  battleOutcomeData: 5,
  facilities: ['tower', 'dome', 'palace', 'arena', 'factory', 'pike', 'pyramid'],
  facilityVar: 'VAR_FRONTIER_FACILITY',
  battleModeVar: 'VAR_FRONTIER_BATTLE_MODE',
  maxStreak: 9999,
  palace: {
    functions: { init: 0, getData: 1, setData: 2, getCommentId: 3, incrementStreak: 6, save: 7, setPrize: 8, givePrize: 9 },
    data: { prize: 0, winStreak: 1, winStreakActive: 2 },
    earlyPrizes: ['hp_up'], latePrizes: ['leftovers'], latePrizeAfter: 41,
  },
  tentFunctions: { verdanturf: { functions: { init: 0, getPrize: 1, setPrize: 2, setRandomPrize: 6, givePrize: 7 }, rewards: ['nest_ball'] } },
  tents: { lvlMode: 2, stages: 3, minLevel: 30, rosters: { palace: 'verdanturf' } },
};

describe('Palacio Batalla y Carpas: sus funciones', () => {
  const setup = () => {
    const session = new GameSession();
    session.player = makePlayer({ x: 1, y: 1 }, 'down', [makePokemon('squirtle', 20)]).setVar('VAR_FRONTIER_FACILITY', 2);
    let n = 0;
    return { session, facilities: new FacilityService(session, { nextInt: (m: number) => n++ % m } as never, { opponents: [], call: async () => ({}) } as never) };
  };

  it('la racha sube, el premio sale de la lista temprana o tardía y se da una vez', async () => {
    const { session, facilities } = setup();
    await facilities.palace(config, { VAR_0x8004: 6 }, () => 1);
    expect(session.requirePlayer().data.frontier?.streaks['palace:0:0']).toBe(1);
    await facilities.palace(config, { VAR_0x8004: 8 }, () => 1);
    expect((await facilities.palace(config, { VAR_0x8004: 1, VAR_0x8005: 0 }, () => 42)).temps?.['VAR_RESULT']).toBe(42);
    expect((await facilities.palace(config, { VAR_0x8004: 9 }, () => 1)).givePrize).toBe('hp_up');
    session.player = session.requirePlayer().with({ frontier: { ...EMPTY_FRONTIER, streaks: { 'palace:0:0': 42 } } });
    await facilities.palace(config, { VAR_0x8004: 8 }, () => 1);
    expect((await facilities.palace(config, { VAR_0x8004: 9 }, () => 1)).givePrize).toBe('leftovers');
  });

  it('las Carpas: su lista, su nivel (el más alto del equipo, al menos 30) y su premio', async () => {
    const { facilities } = setup();
    expect(rosterFor(config, 2, 2)).toBe('verdanturf');
    expect(rosterFor(config, 2, 0)).toBe('frontier');
    expect(frontierEnemyLevel(config, 2, [makePokemon('squirtle', 20)])).toBe(30);
    expect(frontierEnemyLevel(config, 2, [makePokemon('squirtle', 45)])).toBe(45);
    await facilities.tent(config, 'verdanturf', { VAR_0x8004: 6 }, () => 1);
    expect((await facilities.tent(config, 'verdanturf', { VAR_0x8004: 7 }, () => 1)).givePrize).toBe('nest_ball');
  });
});
