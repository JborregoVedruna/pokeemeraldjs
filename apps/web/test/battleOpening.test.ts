import type { BattleState, Trainer } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { startGame, type Game } from './harness';
import { orders, type Order } from './orders';

/** Los combates que un guion o un entrenador empiezan con algo puesto (setstartingstatus, settotemboost, Starting Status). */
const WILD: readonly Order[] = [['setwildbattle', 'SPECIES_ZIGZAGOON', 3], ['dowildbattle']];

/** La partida, con el estado con el que empieza cada combate. */
const start = async (): Promise<{ game: Game; begun: BattleState[] }> => {
  const begun: BattleState[] = [];
  return { game: await startGame('23-battle-frontier', { showBattle: async (state) => void begun.push(state) }), begun };
};

describe('un combate con cosas puestas', () => {
  it('lo que pide el guion vale para el siguiente salvaje y solo para ese', async () => {
    const { game, begun } = await start();
    await orders(game, ['setstartingstatus', 'STARTING_STATUS_TRICK_ROOM'], ['setstartingstatus', 'STARTING_STATUS_TAILWIND_OPPONENT'], ['totemboost_atk2', 'B_POSITION_OPPONENT_LEFT'], ...WILD);
    expect(begun[0]!.field?.['trickRoom']).toBe(9999);
    expect([begun[0]!.sides.opponent.conditions.tailwindTurns, begun[0]!.sides.opponent.active[0]!.stages.attack]).toEqual([9999, 2]);
    expect(game.app.session.nextOpening).toBeUndefined();
  });

  it('la IA propia del juego vale para el siguiente combate y solo para ese', async () => {
    const { game, begun } = await start();
    await orders(game, ['setdynamicaifunc', 'jefe'], ['setdynamicswitchaifunc', 'otra'], ['setdynamicswitchaifunc', 'NULL'], ['trainerbattle_no_intro', 'TRAINER_CALVIN_1', 'Pierde']);
    expect([begun[0]!.field?.['customAi:score'], begun[0]!.field?.['customAi:switchTo'], game.app.session.nextOpening]).toEqual(['jefe', undefined, undefined]);
  });

  it('si las trampas acaban con el salvaje, se gana sin elegir nada y se vuelve al mapa', async () => {
    const { game } = await start();
    await orders(game, ['setstartingstatus', 'STARTING_STATUS_STEALTH_ROCK_OPPONENT'], ['setstartingstatus', 'STARTING_STATUS_SPIKES_OPPONENT_L3'], ['setwildbattle', 'SPECIES_SHEDINJA', 3], ['dowildbattle']);
    expect([game.app.session.mode, game.app.session.battle]).toEqual(['overworld', null]);
  });

  it('un entrenador puede traer lo suyo, y se junta con lo del guion', async () => {
    const { game, begun } = await start();
    const data = (game.app.scripts as unknown as { repository: { getTrainer(id: string): Promise<Trainer> } }).repository;
    const real = data.getTrainer.bind(data);
    data.getTrainer = async (id) => ({ ...(await real(id)), startingStatuses: ['grassy_terrain'] });
    await orders(game, ['setstartingstatus', 'STARTING_STATUS_MAGIC_ROOM_TEMPORARY'], ['trainerbattle_no_intro', 'TRAINER_CALVIN_1', 'Prueba']);
    expect([begun[0]?.field?.['terrain'], begun[0]?.field?.['magicRoom']]).toEqual(['grassy', 5]);
  });
});
