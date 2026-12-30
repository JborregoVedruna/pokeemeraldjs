import { describe, expect, it } from 'vitest';
import type { ChallengeBattle, ChallengeState, PokemonData, Trainer } from '@pokejs/core';
import { JOHTO, badTexts, hasJohto, startGame, type Answers, type Spot } from './harness';

const SAVE = 'johto/29-red';
const HELD = ['leftovers', 'quick_claw', 'lum_berry', 'sitrus_berry'];

/** Un rival que no sabe hacer nada: aquí se prueba el reto, no los combates. */
const harmless = (trainer: Trainer): Trainer => ({ ...trainer, party: trainer.party.map((mon) => ({ ...mon, level: 2, moves: ['splash'] as never, heldItemId: null as never })) });
/** Cuatro distintos con objetos distintos, y dos iguales. */
const four = ([first]: readonly PokemonData[]): PokemonData[] => ['snorlax', 'pikachu', 'typhlosion', 'gengar'].map((speciesId, i) => ({ ...first!, uid: `u${i}`, speciesId, heldItemId: HELD[i] }) as unknown as PokemonData);
const twins = ([first, ...rest]: readonly PokemonData[]): PokemonData[] => [first!, { ...first!, uid: 'otro' as never }, ...rest];

interface Options {
  /** La opción de cada menú que salga, por un trozo de su texto. */
  readonly menus?: readonly string[];
  readonly answers?: Answers;
  readonly team?: (party: readonly PokemonData[]) => PokemonData[];
  readonly points?: number;
  /** La racha con la que se llega, por modalidad. */
  readonly streaks?: Readonly<Record<string, number>>;
  /** Un equipo propio que no puede ganar. */
  readonly weak?: boolean;
}

/** Una partida en un vestíbulo. */
const lobby = async (mapId: string, { menus = [], answers = {}, team, points = 0, streaks = {}, weak = false }: Options = {}) => {
  const left = [...menus];
  const asked: string[] = [];
  const game = await startGame(SAVE, {
    showMessage: async () => true,
    choose: async (_prompt: unknown, options: readonly string[]) => {
      asked.push(options.join('|'));
      const at = options.findIndex((o) => left[0] !== undefined && o.includes(left[0]));
      if (at >= 0) left.shift();
      return at;
    },
    softReset: async () => undefined,
    ...answers,
  } as never, 3, {}, JOHTO);
  await game.moveTo(SAVE, { mapId, position: { x: 8, y: 9 }, facing: 'up' } as unknown as Spot);
  const player = () => game.app.session.requirePlayer();
  const { data } = player();
  const kept = Object.fromEntries(Object.entries(streaks).map(([key, streak]) => [key, { alive: true, streak, record: streak, species: String(data.party[0]!.speciesId), cells: Array.from({ length: 18 }, () => 2) }]));
  game.app.session.player = player().with({
    party: (team?.(data.party) ?? data.party).map((mon) => (weak ? { ...mon, level: 30, stats: { ...mon.stats, hp: 1, speed: 1 }, currentHp: 1 } : mon)),
    frontier: { ...(data.frontier ?? {}), battlePoints: points, extra: { challenges: { run: null, kept } } } as never,
  });
  const challenges = (): ChallengeState => player().data.frontier?.extra?.['challenges'] as ChallengeState;
  // Los rivales de verdad, pero sin fuerza; y se apunta quiénes son.
  const { service } = (game.app.scripts as unknown as { challenges: { service: { fight(data: unknown): Promise<{ battle: ChallengeBattle }> } } }).challenges;
  const fight = service.fight.bind(service);
  const battles: ChallengeBattle[] = [];
  service.fight = async (all) => {
    const { battle } = await fight(all);
    battles.push(battle);
    return { battle: weak ? battle : { ...battle, trainer: harmless(battle.trainer), second: battle.second && harmless(battle.second) } };
  };
  /** Sigue por los combates hasta que se vuelve al campo. */
  const follow = async (): Promise<void> => {
    // Con el combate por delante, cualquier orden lo juega y sigue.
    for (let i = 0; i < 14 && (game.app.session.mode === 'battle' || String(player().data.location.mapId).startsWith('ChallengeRoom')); i++) await game.send({ type: 'player.interact' } as never);
  };
  const play = async (label: string): Promise<void> => {
    await game.app.scripts.run(label, null);
    await follow();
  };
  /** Lo que tiene que valer siempre: ni textos rotos ni órdenes desconocidas. */
  const clean = (): void => {
    expect(badTexts(game.said)).toEqual([]);
    expect(game.said.filter((line) => /\bVar \w/.test(line))).toEqual([]);
    expect(game.events.filter((e) => e.type === 'script.unsupported')).toEqual([]);
  };
  return { game, player, challenges, play, follow, battles, asked, clean, said: () => game.said.join('\n'), bp: () => player().data.frontier?.battlePoints ?? 0 };
};

const many = (...options: readonly string[]): string[] => Array.from({ length: 10 }, () => options).flat();

describe.runIf(hasJohto)('el Frente Batalla de Johto', () => {
  it.each<[string, string, string, Options, { key: string; streak: number; points: number; double?: boolean; party: number }]>([
    ['la Torre', 'BattleTower', 'Script_D31R0201_000', { menus: ['CHALLENGE', 'SINGLE', ...many('KEEP')] }, { key: 'tower:0', streak: 7, points: 3, party: 3 }],
    ['la Torre, en dobles', 'BattleTower', 'Script_D31R0201_000', { menus: ['CHALLENGE', 'DOUBLE', ...many('KEEP')], team: four }, { key: 'tower:1', streak: 7, points: 3, double: true, party: 4 }],
    ['la Fábrica', 'BattleFrontierBattleFactory', 'Script_D32R0301_000', { menus: ['SINGLE', '50', ...many('CONTINUE')] }, { key: 'factory:0:0', streak: 7, points: 3, party: 3 }],
    ['la Fábrica, en dobles y a nivel libre', 'BattleFrontierBattleFactory', 'Script_D32R0301_000', { menus: ['DOUBLE', 'OPEN', ...many('CONTINUE')] }, { key: 'factory:1:1', streak: 7, points: 3, double: true, party: 3 }],
    ['la Mansión', 'BattleFrontierBattleHall', 'Script_D32R0401_000', { menus: ['SINGLE', ...many('CONTINUE')] }, { key: 'hall:0', streak: 10, points: 1, party: 1 }],
    ['la Mansión, por parejas', 'BattleFrontierBattleHall', 'Script_D32R0401_000', { menus: ['DOUBLE', ...many('CONTINUE')], team: twins }, { key: 'hall:1', streak: 10, points: 1, double: true, party: 2 }],
    ['el Castillo', 'BattleFrontierBattleCastle', 'Script_D32R0501_000', { menus: ['SINGLE', ...many('BATTLE', 'CONTINUE')] }, { key: 'castle:0', streak: 7, points: 3, party: 3 }],
    ['el Castillo, en dobles', 'BattleFrontierBattleCastle', 'Script_D32R0501_000', { menus: ['DOUBLE', ...many('BATTLE', 'CONTINUE')] }, { key: 'castle:1', streak: 7, points: 3, double: true, party: 3 }],
    ['el salón recreativo', 'BattleFrontierBattleArcade', 'Script_D32R0601_000', { menus: ['SINGLE', ...many('CONTINUE')] }, { key: 'arcade:0', streak: 7, points: 2, party: 3 }],
    ['el salón recreativo, en dobles', 'BattleFrontierBattleArcade', 'Script_D32R0601_000', { menus: ['DOUBLE', ...many('CONTINUE')] }, { key: 'arcade:1', streak: 7, points: 2, double: true, party: 3 }],
  ])('%s: una ronda entera, del mostrador a los puntos', async (_name, map, label, options, want) => {
    const t = await lobby(map, options);
    const before = t.player().data.party;
    await t.play(label);
    expect(t.game.at()).toMatch(new RegExp(`^${map} `));
    expect(t.battles).toHaveLength(want.streak);
    expect(t.battles.every((b) => b.double === (want.double ?? false))).toBe(true);
    expect(t.challenges().kept[want.key]).toMatchObject({ alive: true, streak: want.streak, record: want.streak });
    expect(t.bp()).toBe(want.points);
    // Y se vuelve con el equipo de siempre, tal como estaba.
    expect(t.player().data.party.map((m) => [m.uid, m.level, m.heldItemId, m.currentHp])).toEqual(before.map((m) => [m.uid, m.level, m.heldItemId, m.currentHp]));
    expect(t.player().data.frontier?.savedParty ?? null).toBeNull();
    t.clean();
  }, 120_000);

  it('la Torre con un aliado: se elige hablando con él y se lucha a su lado', async () => {
    const t = await lobby('BattleTower', { menus: ['CHALLENGE', ...many('KEEP')], team: four });
    await t.play('Script_D31R0201_001');
    expect(t.game.at()).toMatch(/^BattleTowerPartnerRoom /);
    await t.play('Script_D31R0207_001');
    expect(t.said()).toMatch(/Cheryl: I have \w+ that\s+is very good with/);
    // Por la puerta se va a la sala, y al acabar se despierta en el vestíbulo.
    await t.play('Script_D31R0207_000');
    await t.game.send({ type: 'player.interact' } as never);
    await t.follow();
    expect(t.battles).toHaveLength(7);
    expect(t.battles[0]).toMatchObject({ double: true, partner: { name: expect.stringMatching(/^CHERYL$/i) as string } });
    expect(t.battles.every((b) => b.second !== null)).toBe(true);
    expect(t.challenges().kept['tower:2']).toMatchObject({ streak: 7 });
    t.clean();
  }, 120_000);

  it.each([
    ['BattleTower', 'Script_D31R0201_000', ['CHALLENGE', 'SINGLE', 'REST'], 'KEEP', 'tower:0', 7],
    ['BattleFrontierBattleCastle', 'Script_D32R0501_000', ['SINGLE', 'BATTLE', 'REST'], 'CONTINUE', 'castle:0', 7],
    ['BattleFrontierBattleArcade', 'Script_D32R0601_000', ['SINGLE', 'REST'], 'CONTINUE', 'arcade:0', 7],
    ['BattleFrontierBattleFactory', 'Script_D32R0301_000', ['SINGLE', '50', 'REST'], 'CONTINUE', 'factory:0:0', 7],
    ['BattleFrontierBattleHall', 'Script_D32R0401_000', ['SINGLE', 'REST'], 'CONTINUE', 'hall:0', 10],
  ])('descansar en %s y seguir al volver a cargar la partida', async (map, label, menus, go, key, streak) => {
    let resets = 0;
    const t = await lobby(map, { menus: [...menus, ...many(...(key.startsWith('castle') ? [go, 'BATTLE'] : [go]))], answers: { softReset: async () => void resets++ } as never });
    const own = t.player().data.party.length;
    await t.game.app.scripts.run(label, null);
    for (let i = 0; i < 6 && resets === 0; i++) await t.game.send({ type: 'player.interact' } as never);
    expect(resets).toBe(1);
    expect(t.battles).toHaveLength(1);
    // Lo guardado: en el vestíbulo, con el equipo de siempre y el reto esperando.
    await t.game.send({ type: 'game.load', slot: 'e2e' } as never);
    expect(t.game.at().startsWith(map) || t.game.at().startsWith('ChallengeRoom')).toBe(true);
    await t.game.send({ type: 'player.interact' } as never);
    await t.follow();
    expect(t.battles).toHaveLength(streak);
    expect(t.challenges().kept[key]).toMatchObject({ alive: true, streak });
    expect(t.player().data.party).toHaveLength(own);
    t.clean();
  }, 120_000);

  it.each([
    ['BattleTower', 'Script_D31R0201_000', ['CHALLENGE', 'SINGLE'], 'tower:0', 14],
    ['BattleFrontierBattleHall', 'Script_D32R0401_000', ['SINGLE'], 'hall:0', 10],
    ['BattleFrontierBattleCastle', 'Script_D32R0501_000', ['SINGLE', 'BATTLE'], 'castle:0', 7],
  ])('al perder en %s se acaba la racha, sin perder dinero ni salir del sitio', async (map, label, menus, key, streak) => {
    const t = await lobby(map, { menus, weak: true, streaks: { [key]: streak } });
    const { money } = t.player().data;
    await t.play(label);
    expect(t.battles).toHaveLength(1);
    expect(t.challenges().kept[key]).toMatchObject({ alive: false, record: streak });
    expect([t.game.at().split(' ')[0], t.player().data.money, t.bp()]).toEqual([map, money, 0]);
    t.clean();
  }, 120_000);

  it.each([
    ['BattleTower', 'Script_D31R0201_000', ['CHALLENGE', 'SINGLE', ...many('KEEP')], 'tower:0', 14, 'PALMER'],
    ['BattleFrontierBattleFactory', 'Script_D32R0301_000', ['SINGLE', '50', ...many('CONTINUE')], 'factory:0:0', 14, 'THORTON'],
    ['BattleFrontierBattleHall', 'Script_D32R0401_000', ['SINGLE', ...many('CONTINUE')], 'hall:0', 40, 'ARGENTA'],
    ['BattleFrontierBattleCastle', 'Script_D32R0501_000', ['SINGLE', ...many('BATTLE', 'CONTINUE')], 'castle:0', 14, 'DARACH'],
    ['BattleFrontierBattleArcade', 'Script_D32R0601_000', ['SINGLE', ...many('CONTINUE')], 'arcade:0', 14, 'DAHLIA'],
  ])('en %s, el último de la tercera ronda es contra el jefe', async (map, label, menus, key, streak, name) => {
    const t = await lobby(map, { menus, streaks: { [key]: streak } });
    await t.play(label);
    expect(t.battles.at(-1)!.trainer.name).toBe(name);
    expect(t.battles.at(-1)!.trainer.battleMusic).toBe('seq_gs_ba_brain');
    expect(t.battles.at(-2)!.trainer.name).not.toBe(name);
    expect(t.bp()).toBe(20);
    t.clean();
  }, 120_000);

  it.each([['trick_room', 'none', 5], ['rain', 'rain', 0]])('el combate empieza con lo que haya salido: %s, y el rival ya tocado', async (weather, sky, room) => {
    const t = await lobby('BattleFrontierBattleArcade', { menus: ['SINGLE', 'CONTINUE'] });
    const { service } = (t.game.app.scripts as unknown as { challenges: { service: { fight(data: unknown): Promise<{ battle: ChallengeBattle }> } } }).challenges;
    const fight = service.fight.bind(service);
    service.fight = async (all) => {
      const { battle } = await fight(all);
      return { battle: { ...battle, weather, trainer: { ...battle.trainer, party: battle.trainer.party.map((mon) => ({ ...mon, status: 'poison' as never, hpPercent: 50 })) } } };
    };
    await t.game.app.scripts.run('Script_D32R0601_000', null);
    const battle = t.game.app.session.battle!;
    expect(battle.weather.weather).toBe(sky);
    expect(battle.field?.trickRoom ?? 0).toBe(room);
    for (const mon of battle.sides.opponent.party) expect([mon.status, mon.currentHp]).toEqual(['poison', Math.floor(mon.stats.hp / 2)]);
  }, 60_000);

  it('retirarse a mitad pierde la racha y devuelve el equipo', async () => {
    const t = await lobby('BattleFrontierBattleArcade', { menus: ['SINGLE', 'RETIRE'] });
    await t.play('Script_D32R0601_000');
    expect(t.battles).toHaveLength(1);
    expect([t.challenges().kept['arcade:0']!.alive, t.bp()]).toEqual([false, 0]);
    t.clean();
  }, 120_000);

  it('las máquinas de récords enseñan la racha de ahora y la mejor; en la Fábrica, por nivel', async () => {
    const t = await lobby('BattleFrontierBattleCastle', { menus: ['DOUBLE', 'SINGLE', 'CANCEL'], streaks: { 'castle:1': 14 } });
    await t.play('Script_0264_004');
    expect(t.said()).toMatch(/BATTLE CASTLE[^]*Double Record[^]*CURRENT[^]*Win streak: 14[^]*RECORD[^]*Win streak: 14[^]*Single Record[^]*PREV[^]*Win streak: 0/);
    t.clean();
    const factory = await lobby('BattleFrontierBattleFactory', { menus: ['SINGLE', 'CANCEL'], streaks: { 'factory:0:1': 7 } });
    await factory.play('Script_0264_002');
    expect(factory.said()).toMatch(/BATTLE FACTORY[^]*Level 50[^]*Win streak: 0[^]*Open Level[^]*CURRENT[^]*Win streak: 7[^]*RECORD[^]*Win streak: 7/);
    factory.clean();
  }, 60_000);

  it('sin equipo que valga no se entra', async () => {
    const t = await lobby('BattleTower', { menus: ['CHALLENGE', 'DOUBLE'] });
    await t.play('Script_D31R0201_000');
    expect(t.said()).toContain('You don’t have 4 eligible');
    expect([t.battles.length, t.game.at()]).toEqual([0, 'BattleTower 8,9']);
    t.clean();
  }, 60_000);

  it('los puestos de puntos: objetos y MT, con el nombre de su movimiento', async () => {
    const t = await lobby('BattleFrontier', { menus: ['TRAINING', 'PROTEIN'], points: 45 });
    await t.play('Script_D32_022');
    expect(t.bp()).toBe(44);
    expect(t.said()).toContain('You put away the Protein');
    t.clean();
    const shop = await lobby('BattleFrontier', { menus: ['PHYSICAL', 'AERIAL ACE', 'STONE EDGE'], points: 45 });
    await shop.play('Script_D32_024');
    expect(shop.said()).toContain('TM40 Aerial Ace will');
    // Le quedan cinco: Roca Afilada cuesta 80.
    expect(shop.bp()).toBe(5);
    shop.clean();
  }, 60_000);

  it('el juez dice cómo son los genes de uno, y no juzga huevos', async () => {
    const t = await lobby('BattleTower');
    await t.play('Script_D31R0201_023');
    expect(t.said()).toMatch(/potential/i);
    expect(t.said()).not.toContain('Judge an Egg');
    const egg = await lobby('BattleTower', { answers: { choosePartyMon: async () => (egg.said().includes('Judge an Egg') ? null : 0) } as never, team: ([first]) => [{ ...first!, isEgg: true }] });
    await egg.play('Script_D31R0201_023');
    expect(egg.said()).toContain('Judge an Egg');
    t.clean();
  }, 60_000);
});
