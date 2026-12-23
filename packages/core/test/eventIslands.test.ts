import { describe, expect, it } from 'vitest';
import { countStepPuzzle, giveEventTicket, hideAndSeekMove, ItemId, MapId, PlayerState, touchStepPuzzle, type Item, type StepLimitPuzzleConfig } from '../src';

const player = PlayerState.fromJSON({
  name: 'Ana', gender: 'male', trainerId: 1, location: { mapId: MapId('X'), position: { x: 0, y: 0 }, facing: 'up' },
  movementMode: 'walk', party: [], boxes: [], inventory: { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [] },
  money: 0, flags: [], vars: {}, pokedex: { seen: [], caught: [] }, badges: [], repelStepsLeft: 0, playTimeMs: 0,
});
const move = (over: Partial<Parameters<typeof hideAndSeekMove>[0]>) =>
  hideAndSeekMove({ steps: 1, mon: { x: 5, y: 5 }, from: { x: 5, y: 8 }, to: { x: 5, y: 7 }, rocks: [], canStep: () => true, ...over });

describe('el que se esconde en la hierba', () => {
  it('huye del jugador, descansa cada 9 pasos y se ve cada 8', () => {
    expect(move({})).toEqual({ visible: false, rustles: false, direction: 'up' });
    expect(move({ steps: 9 }).direction).toBeNull();
    expect(move({ steps: 8 })).toMatchObject({ visible: true, rustles: true, direction: 'up' });
  });

  it('en diagonal, un eje u otro según el contador', () => {
    const at = { from: { x: 8, y: 8 }, to: { x: 7, y: 8 } };
    expect(move({ ...at, steps: 2 }).direction).toBe('up');
    expect(move({ ...at, steps: 3 }).direction).toBe('left');
  });

  it('no pisa donde no hay hierba ni la casilla del jugador', () => {
    expect(move({ canStep: () => false }).direction).toBeNull();
    // Solo puede ir hacia abajo, que es donde llega el jugador.
    expect(move({ to: { x: 5, y: 6 }, canStep: (_x, y) => y === 6 }).direction).toBeNull();
  });

  it('con una roca detrás, se aparta de ella', () => {
    // El jugador, en la fila de la roca y al otro lado: si está en su misma fila, se aleja por ella.
    expect(move({ rocks: [[8, 5]], mon: { x: 6, y: 5 }, from: { x: 9, y: 5 }, to: { x: 9, y: 6 } }).direction).toBe('left');
  });
});

describe('la roca que cambia de sitio', () => {
  const puzzle: StepLimitPuzzleConfig = {
    mapId: 'X', localId: 1, completeFlag: 'DONE', levelVar: 'VAR_L', stepVar: 'VAR_S', positions: [[0, 0], [1, 1], [2, 2]], maxSteps: [2, 3],
    moveSound: '', failSound: '', moveFrames: 5, failFrames: 60,
  };

  it('avanza, falla con pasos de más y se resuelve en el último nivel', () => {
    const one = touchStepPuzzle(player, puzzle);
    expect(one).toMatchObject({ result: 'progressed', level: 1 });
    let slow = one.player;
    for (let i = 0; i < 3; i++) slow = countStepPuzzle(slow, puzzle);
    expect(touchStepPuzzle(slow, puzzle)).toMatchObject({ result: 'failed', level: 0 });
    const two = touchStepPuzzle(countStepPuzzle(one.player, puzzle), puzzle);
    const done = touchStepPuzzle(two.player, puzzle);
    expect(done.result).toBe('solved');
    expect(touchStepPuzzle(done.player, puzzle).result).toBe('complete');
  });

  it('el contador vuelve a 0 al pasar de 99', () => {
    expect(countStepPuzzle(player.setVar('VAR_S', 99), puzzle).getVar('VAR_S')).toBe(0);
  });
});

describe('los billetes de evento', () => {
  const ticket = { item: 'pase', flags: ['BARCO'], unlessFlags: ['VISTO'] };
  const item = { id: ItemId('pase'), pocket: 'key_items' } as unknown as Item;

  it('da el objeto con sus flags una sola vez', () => {
    const first = giveEventTicket(player, ticket, item);
    expect(first.result).toBe('given');
    expect(first.player.hasFlag('BARCO')).toBe(true);
    expect(first.player.inventory.quantityOf(item.id)).toBe(1);
    expect(giveEventTicket(first.player, ticket, item).result).toBe('already');
    expect(giveEventTicket(player.setFlag('VISTO'), ticket, item).result).toBe('already');
  });
});
