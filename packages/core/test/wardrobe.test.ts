import { describe, expect, it, vi } from 'vitest';
import { WardrobeService } from '../src/application/fashion/WardrobeService';
import { backdropsLeft, giftsFull, hasRoomFor, registerTexts, withAccessory, withBackdrop, type PlayerState, type WardrobeData } from '../src';
import { MapId, playerAt } from './playerAt';

const data: WardrobeData = { limits: [9, 9, 1], backdrops: 3, giftBackdrops: 2, gifts: [1, 2], fanfare: 'tachán' };

/** El servicio, con lo que se dice y lo que suena. */
const start = (wardrobe: WardrobeData | null = data) => {
  const session = { player: playerAt(MapId('Town')), requirePlayer(): PlayerState { return this.player; } };
  const said: string[][] = [];
  const playFanfare = vi.fn(async () => undefined);
  const presenter = { showMessage: async (pages: string[]) => { said.push(pages); return true; }, closeMessage: async () => undefined };
  const service = new WardrobeService(session as never, { ...(wardrobe ? { getWardrobe: async () => wardrobe } : {}) } as never, presenter as never, { playFanfare } as never, { nextInt: (n: number) => n - 1 } as never);
  return { service, said, playFanfare };
};

describe('los accesorios y los fondos', () => {
  it('caben los que caben', () => {
    const some = withAccessory(data, { accessories: { 0: 8 }, backdrops: [] }, 0, 5);
    expect(some.accessories[0]).toBe(9);
    expect([hasRoomFor(data, some, 0, 1), hasRoomFor(data, some, 1, 9), hasRoomFor(data, some, 1, 10), hasRoomFor(data, some, 7, 1)]).toEqual([false, true, false, false]);
  });

  it('los fondos no se repiten y los de regalo se acaban', () => {
    const one = withBackdrop(withBackdrop({ accessories: {}, backdrops: [] }, 1), 1);
    expect(one.backdrops).toEqual([1]);
    expect(backdropsLeft(data, one)).toEqual([0]);
    expect(giftsFull(data, { accessories: { 1: 9 }, backdrops: [] })).toBe(false);
    expect(giftsFull(data, { accessories: { 1: 9, 2: 1 }, backdrops: [] })).toBe(true);
  });

  it('las órdenes de los guiones', async () => {
    registerTexts('en', { 'wardrobe.accessory.2': 'Corona', 'wardrobe.backdrop.1': 'Cielo' });
    const { service } = start();
    expect(await service.run('room', [2, 1])).toEqual({ value: 1 });
    expect(await service.run('give', [2, 1])).toEqual({});
    expect(await service.run('room', [2, 1])).toEqual({ value: 0 });
    expect(await service.run('gifts_full', [])).toEqual({ value: 0 });
    expect(await service.run('random_gift', [])).toEqual({ value: 2 });
    expect(await service.run('random_backdrop', [])).toEqual({ value: 1 });
    await service.run('give_backdrop', [1]);
    await service.run('give_backdrop', [0]);
    expect(await service.run('backdrops_full', [])).toEqual({ value: 1 });
    expect(await service.run('random_backdrop', [])).toEqual({ value: 0 });
    expect(await service.run('name', [2, 1])).toEqual({ strVars: { 1: 'Corona' } });
    expect(await service.run('backdrop_name', [1, 0])).toEqual({ strVars: { 0: 'Cielo' } });
    expect(await service.run('otra', [])).toBeNull();
    expect(service.state).toEqual({ accessories: { 2: 1 }, backdrops: [1, 0] });
  });

  it('al recibir uno lo guarda y lo dice; si no cabe, también lo dice', async () => {
    registerTexts('en', { 'wardrobe.accessory.2': 'Corona', 'wardrobe.article.2': 'una Corona', 'wardrobe.received': '{STR_VAR_1}: {STR_VAR_2}', 'wardrobe.no_room': '{STR_VAR_1}, llena: {STR_VAR_2}' });
    const { service, said, playFanfare } = start();
    await service.receive(2);
    await service.receive(2);
    expect(said).toEqual([['ANA: Corona'], ['ANA, llena: una Corona']]);
    expect(playFanfare).toHaveBeenCalledOnce();
  });

  it('un juego sin accesorios no hace nada', async () => {
    const { service, said } = start(null);
    await service.receive(0);
    expect([await service.run('give', [0, 1]), said]).toEqual([null, []]);
  });
});
