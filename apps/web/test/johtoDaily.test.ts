import { describe, expect, it } from 'vitest';
import type { BattleState, PokemonData } from '@pokejs/core';
import { encounterTime } from '@pokejs/core';
import { JOHTO, badTexts, dataWith, hasJohto, startGame, type Answers, type Spot } from './harness';

const SAVE = 'johto/29-red';

/** La partida en ese sitio, con el cambio que se diga en el primero del equipo. */
const start = async (mapId: string, [x, y]: readonly [number, number], answers: Answers = {}, mon: Partial<PokemonData> = {}, seed = 5) => {
  const game = await startGame(SAVE, answers, seed, {}, JOHTO);
  await game.moveTo(SAVE, { mapId, position: { x, y }, facing: 'up' } as unknown as Spot);
  const player = () => game.app.session.requirePlayer();
  game.app.session.player = player().with({ party: player().data.party.map((p, i) => (i === 0 ? { ...p, ...mon } : p)) });
  game.said.length = 0;
  return { ...game, player, say: () => game.said.join(' '), run: (label: string) => game.app.scripts.run(label, null) };
};

describe.skipIf(!hasJohto)('lo de cada día en Johto', () => {
  it('la Casa del Entrenador: un combate al día, a nivel 50, del que el equipo sale como entró', async () => {
    const levels: number[] = [];
    const rivals: string[] = [];
    const game = await start('ViridianTrainerHouseB1F', [5, 5], {
      choose: async () => 0, battleAsk: async () => true,
      turn: (battle: BattleState) => {
        levels.push(...battle.sides.player.party.map((p) => p.level));
        rivals.push(...battle.sides.opponent.party.map((p) => String(p.speciesId)));
        return null;
      },
    });
    const before = JSON.stringify(game.player().data.party);
    await game.run('Script_0952_001');
    // Al dar otra orden se juega el combate.
    await game.walk('up');
    expect(Math.max(...levels)).toBeLessThanOrEqual(50);
    expect([...new Set(rivals)]).toEqual(['meganium', 'typhlosion', 'feraligatr']);
    expect(JSON.stringify(game.player().data.party)).toBe(before);
    expect(game.player().hasFlag('FLAG_DAILY_TRAINER_HOUSE_10')).toBe(true);
    expect(badTexts(game.said)).toEqual([]);
    expect(game.said.some((t) => t.includes('MATCH'))).toBe(true);
    // Otra vez el mismo día: ya no.
    game.said.length = 0;
    await game.run('Script_0952_001');
    expect(game.app.session.mode).not.toBe('battle');
  });

  it('la lotería de la Torre Radio: el número de hoy y el premio', async () => {
    const game = await start('GoldenrodRadioTower1F', [5, 5], { choose: async () => 0 });
    const id = game.player().data.party[0]!.originalTrainer?.id ?? game.player().data.trainerId;
    game.app.session.player = game.player().setVar('VAR_LOTTERY_NUMBER', id & 0xffff).clearFlag('FLAG_DAILY_AA5').clearFlag('FLAG_DAILY_AA6').setVar('VAR_UNK_4136', 0);
    const had = game.player().inventory.quantityOf('master_ball' as never);
    await game.run('Script_D23R0101_001');
    expect(game.player().inventory.quantityOf('master_ball' as never)).toBe(had + 1);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('el del Lago de la Furia mide los Magikarp', async () => {
    const game = await start('LakeOfRageFishingGuruHouse', [5, 5], { choose: async () => 0, choosePartyMon: async () => 0 }, { speciesId: 'magikarp' as never, nickname: null });
    game.app.session.player = game.player().setFlag('FLAG_ROCKET_HIDEOUT_CLEARED');
    await game.run('Script_T29R0201_000');
    expect(game.say()).toMatch(/\d+\.\d\s+inches/);
    expect(game.player().getVar('VAR_MAGIKARP_SIZE_RECORD')).toBeGreaterThan(0);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('el tutorial de captura se ve entero y no toca el equipo', async () => {
    const game = await start('Route29', [10, 10]);
    const before = JSON.stringify(game.player().data.party);
    // El guion de ayuda que lo lanza, por el nombre del tutorial.
    const { labels } = await dataWith({}, JOHTO).getScripts();
    const [label = ''] = Object.entries(labels).find(([, l]) => JSON.stringify(l).includes('"CatchingTutorialWithLyra"')) ?? [];
    // El combate que se enseña, con quien lo da.
    const demos: string[] = [];
    const show = game.app.scripts.demoBattle!;
    game.app.scripts.demoBattle = (demo) => (demos.push(demo.name ?? '', String((demo.foe as { species?: string }).species)), show(demo));
    await game.run(label);
    expect(demos).toEqual(['LYRA', 'rattata']);
    expect(JSON.stringify(game.player().data.party)).toBe(before);
  });

  it('las apariciones masivas cambian de sitio con el día y salen en la hierba', async () => {
    const game = await start('Route35', [5, 5]);
    const config = await dataWith({}, JOHTO).getGameConfig();
    const places = config.swarms!.places;
    expect(places).toHaveLength(20);
    const here = places.findIndex((p) => p.mapId === 'Route35');
    game.app.session.player = game.player().setFlag('FLAG_MASS_OUTBREAKS').setVar('VAR_MASS_OUTBREAK_PLACE', here);
    const table = game.app.session.currentMap!.encounterTable('land', encounterTime(config, 'day', game.player()));
    expect(table!.slots.slice(0, 2).map((s) => String(s.speciesId))).toEqual([places[here]!.species, places[here]!.species]);
  });

  it('las tarjetas de rascar: se paga un punto y los premios van a la mochila', async () => {
    const game = await start('BattleFrontier', [5, 5], {
      choose: async () => 0,
      // La primera gana, la segunda pierde y la tercera se deja.
      playScratchCards: async ([win, lose]) => {
        const kind = win!.cells.find((one) => one !== 4 && win!.cells.filter((o) => o === one).length === 3);
        win!.cells.forEach((one, i) => void (one === kind && win!.scratch(i)));
        [0, 1, 2, 3].map((one) => lose!.cells.indexOf(one)).filter((i) => i >= 0).forEach((i) => lose!.scratch(i));
        won = win!.prize;
      },
    });
    let won: { readonly item: string; readonly count: number } | null = null;
    game.app.session.player = game.player().with({ frontier: { ...game.player().data.frontier, battlePoints: 5 } as never });
    const amount = () => (won ? game.player().inventory.quantityOf(won.item as never) : 0);
    await game.run('Script_0263_000');
    expect(won).not.toBeNull();
    expect(amount()).toBeGreaterThanOrEqual(won!.count);
    expect(badTexts(game.said)).toEqual([]);
    expect(game.say()).toContain(String(won!.count));
  });
});
