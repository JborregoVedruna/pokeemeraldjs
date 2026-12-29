import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MapObjectEvent, Photo, PhotoAlbumController, PlayerState, WorldMap, WorldMapData } from '@pokejs/core';
import { GAMES, JOHTO, badTexts, hasJohto, startGame } from './harness';

/** Una partida en Pueblo Azalea en la que se apunta qué mapa se enseña y qué fotos se miran. `looks`: lo que se pulsa al mirar cada una. */
const camera = async (looks: number[] = [], picks: ((album: PhotoAlbumController, at: number) => number | null)[] = []) => {
  const maps: { readonly map: WorldMap; readonly player: PlayerState }[] = [];
  const photos: { readonly shutter?: string; readonly caption?: string; readonly many?: boolean }[] = [];
  const game = await startGame('johto/04-azalea', {
    showMap: async (map: WorldMap, player: PlayerState) => void maps.push({ map, player }),
    showPhoto: async (view: (typeof photos)[number]) => {
      photos.push(view);
      return looks.shift() ?? 0;
    },
    openPhotoAlbum: async (album: PhotoAlbumController, at: number) => picks.shift()?.(album, at) ?? null,
  } as never, 1, {}, JOHTO);
  return { game, maps, photos, player: () => game.app.session.requirePlayer(), service: game.app.scripts.photos };
};
/** Quienes posan en un mapa. */
const posing = (map: WorldMap): readonly MapObjectEvent[] => map.data.events.filter((e): e is MapObjectEvent => 'localId' in e && e.localId >= 230 && e.localId < 240);

describe.runIf(hasJohto)('el fotógrafo y el álbum', () => {
  it('hace la foto en su sitio con el equipo, la guarda y se vuelve a donde se estaba', async () => {
    const { game, maps, photos, player, service } = await camera();
    const [before, party] = [player().position.toJSON(), player().data.party];
    await service.take(0);
    const [there, back] = maps.slice(-2);
    expect([String(there?.map.id), there?.player.facing, there?.map.data.showMapName]).toEqual(['NewBark', 'down', false]);
    expect(posing(there!.map).map((e) => e.graphicsId.slice(0, 4))).toEqual(party.map(() => 'mon:'));
    expect(photos).toEqual([{ shutter: 'seq_se_gs_shutter' }]);
    // El jugador de verdad no se ha movido.
    expect([String(back?.map.id), player().position.toJSON()]).toEqual([String(player().mapId), before]);
    expect(player().data.photos).toMatchObject([{ map: 'NewBark', icon: 5, mode: 'walk', place: 'NEW BARK TOWN' }]);
    // Con un líder sale él y solo el primero del equipo.
    await service.take(2);
    expect(posing(maps.at(-2)!.map).map((e) => e.graphicsId)).toEqual(['gsleader1', player().data.photos?.[1]?.mons[0]]);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('el guion pregunta si caben más, y con el álbum lleno no se hace', async () => {
    const { game, player, service } = await camera();
    await service.take(0);
    const [photo] = player().data.photos as [Photo];
    game.app.session.player = player().with({ photos: Array<Photo>(36).fill(photo) });
    expect(await service.full()).toBe(true);
    await service.take(1);
    expect(player().data.photos).toHaveLength(36);
    // Un sitio que no existe tampoco hace nada.
    game.app.session.player = player().with({ photos: [] });
    await service.take(999);
    expect(player().data.photos).toEqual([]);
  });

  it('en silencio se guarda sin enseñar nada', async () => {
    const { maps, player, service } = await camera();
    const shown = maps.length;
    await service.take(5, true);
    expect([player().data.photos?.length, maps.length]).toEqual([1, shown]);
  });

  it('desde el PC se mira el álbum: se pasa de una foto a otra, se cambian y se borran', async () => {
    const seen: string[] = [];
    const { maps, photos, player, service } = await camera([0, 0, 1, 1, 0], [
      (album) => (seen.push(...album.photos().map((p) => p.caption)), 0),
      // Tras pasar dos, se ha dado la vuelta y se vuelve a la primera.
      (album, at) => (expect(at).toBe(0), album.swap(0, 1), album.remove(1), 5),
    ]);
    // Uno del equipo lleva mote; con un huevo no se sale en la foto.
    await service.take(0);
    await service.take(7);
    await service.open();
    expect(seen).toHaveLength(2);
    expect(seen[0]).toMatch(/^Taken: NEW BARK TOWN, \d\d\/\d\d\/\d{4}\nPhoto of: .+ and friends$/);
    expect(seen[1]).toMatch(/^Taken: NATIONAL PARK, .+\nPhoto of: (?!.*friends)/);
    expect(photos.filter((p) => p.caption).map((p) => p.many)).toEqual([true, true, true]);
    expect(player().data.photos?.map((p) => p.map)).toEqual(['NationalPark']);
    // Al cerrarlo se vuelve a poner el mapa de antes.
    expect(String(maps.at(-1)?.map.id)).toBe(String(player().mapId));
  });

  it('el álbum sale en el menú del PC cuando hay fotos, y al borrarlas deja de salir', async () => {
    const menus: string[][] = [];
    let opened = 0;
    const game = await startGame('johto/04-azalea', {
      choose: async (_text: string, options: readonly string[]) => (menus.push([...options]), options.indexOf('PHOTO ALBUM')),
      openPhotoAlbum: async (album: PhotoAlbumController) => (opened++, album.remove(0), null),
    } as never, 1, {}, JOHTO);
    /** Abre el PC del jugador. */
    const pc = (): Promise<void> => game.app.scripts.run('EventScript_AccessPlayersPC', null);
    await game.app.scripts.photos.take(0, true);
    await pc();
    // El primer menú es el del jugador; el segundo, el mismo sin el álbum.
    const own = menus.filter((m) => m.includes('MAILBOX'));
    expect(opened).toBe(1);
    expect(own.map((m) => m.includes('PHOTO ALBUM'))).toEqual([true, false]);
    expect(game.app.session.requirePlayer().data.photos).toEqual([]);
  });

  it('todos los sitios del original están en su mapa', async () => {
    const { game } = await camera();
    const { spots } = (await game.app.queries.gameConfig()).photos!;
    // Solo falta uno, de un mapa que el original no usa.
    expect(spots.filter((s) => !s.map)).toHaveLength(1);
    for (const spot of spots.filter((s) => s.map)) {
      const map = JSON.parse(readFileSync(join(GAMES.heartgold, `data/maps/${spot.map}.json`), 'utf8')) as WorldMapData;
      expect([spot.map, spot.x < map.width, spot.y < map.height, spot.x > 0, spot.y > 0]).toEqual([spot.map, true, true, true, true]);
    }
  });
});
