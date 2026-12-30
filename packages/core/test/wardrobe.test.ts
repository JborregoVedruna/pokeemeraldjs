import { describe, expect, it, vi } from 'vitest';
import { WardrobeService } from '../src/application/fashion/WardrobeService';
import { MON_SPOT, backdropsLeft, giftsFull, hasRoomFor, registerTexts, withAccessory, withBackdrop, type PlayerState, type WardrobeData } from '../src';
import { MapId, playerAt } from './playerAt';

const data: WardrobeData = { limits: [9, 9, 1], backdrops: 3, giftBackdrops: 2, gifts: [1, 2], fanfare: 'tachán' };

/** El servicio, con lo que se dice y lo que suena. */
const start = (wardrobe: WardrobeData | null = data, screens: Record<string, unknown> = {}, word: number | null = 7) => {
  const session = { player: playerAt(MapId('Town'), { party: [{ speciesId: 'uno', nickname: null, shiny: false }, { speciesId: 'uno', nickname: 'Ana', shiny: true }] }), requirePlayer(): PlayerState { return this.player; } };
  const said: string[][] = [];
  const playFanfare = vi.fn(async () => undefined);
  const presenter = { showMessage: async (pages: string[]) => { said.push(pages); return true; }, closeMessage: async () => undefined, ...screens };
  const service = new WardrobeService(session as never, { ...(wardrobe ? { getWardrobe: async () => wardrobe } : {}), getSpecies: async () => ({ name: 'Uno', sprites: { front: 'f.png', frontShiny: 's.png' } }) } as never, presenter as never, { playFanfare } as never, { nextInt: (n: number) => n - 1 } as never, { ask: async () => word, text: async (word) => `palabra ${word}` });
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

  it('viste a uno, guarda su foto y le pone título', async () => {
    const seen: unknown[] = [];
    const openDressUp = vi.fn(async (box: { start: object }) => ({ ...box.start, backdrop: 1 }));
    const { service } = start(data, { openDressUp, showFashionPhoto: async (...all: unknown[]) => { seen.push(all); } });
    service.state = { accessories: { 1: 3, 2: 0 }, backdrops: [2] };
    expect(await service.run('has_photo', [0])).toEqual({ value: 0 });
    // Sin foto, ni título ni nada que ver.
    expect(await service.run('title', [0])).toEqual({ value: 0 });
    expect(await service.run('show_photo', [0])).toEqual({ value: 1 });
    expect(await service.run('dress', [1, 1])).toEqual({ value: 1 });
    expect(openDressUp).toHaveBeenCalledWith({ picture: 's.png', tutorial: true, accessories: [{ id: 1, count: 3 }], backdrops: [2], start: { mon: { speciesId: 'uno', name: 'Ana', shiny: true }, at: MON_SPOT, backdrop: 2, items: [] } });
    expect(await service.run('has_photo', [0])).toEqual({ value: 1 });
    expect(await service.run('show_photo', [0])).toEqual({ value: 0 });
    expect(await service.run('title', [2])).toEqual({ value: 1, strVars: { 2: 'palabra 7' } });
    await service.run('show_photo', [0]);
    expect(seen).toMatchObject([[{ backdrop: 1 }, { picture: 's.png', title: '' }], [{ word: 7 }, { title: 'palabra 7' }]]);
    // La siguiente sustituye a la que había.
    expect(await service.run('dress', [0, 0])).toEqual({ value: 1 });
    expect(service.state.photos?.[0]).toMatchObject({ mon: { name: 'Uno' } });
    expect(service.state.photos?.[0]?.word).toBeUndefined();
  });

  it('si no se guarda, no hay pantalla o corre en silencio, no cambia nada', async () => {
    const openDressUp = vi.fn(async () => null);
    const { service } = start(data, { openDressUp }, null);
    expect(await service.run('dress', [0, 0])).toEqual({ value: 0 });
    expect(await service.run('dress', [5, 0])).toEqual({ value: 0 });
    expect(await service.run('dress', [0, 0], true)).toEqual({ value: 0 });
    expect(await service.run('title', [0])).toEqual({ value: 0 });
    expect(openDressUp).toHaveBeenCalledOnce();
    expect(await start().service.run('dress', [0, 0])).toEqual({ value: 0 });
    expect(service.state.photos).toBeUndefined();
  });
});
