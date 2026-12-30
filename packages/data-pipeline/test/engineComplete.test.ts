import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENGINE_PUBLIC, SOURCE_ROOT } from '../src/config';
import { objectEventGfxIds } from '../src/lib/objectEvents';

/** El motor trae todo lo común de expansion, lo use o no un juego: canciones, personajes, objetos del mapa y fotos. */
const asset = (path: string): string => join(ENGINE_PUBLIC, 'assets', path);
const json = <T>(path: string): T => JSON.parse(readFileSync(asset(path), 'utf8')) as T;
const read = (path: string): string => readFileSync(join(SOURCE_ROOT, path), 'utf8');

describe.skipIf(!existsSync(join(SOURCE_ROOT, 'sound')))('lo común de expansion, entero en el motor', () => {
  it('cada canción y cada efecto que tiene partitura', () => {
    const songs = [...read('sound/song_table.inc').matchAll(/^\s*song\s+(\w+),/gm)].map((m) => m[1]!).filter((id) => existsSync(join(SOURCE_ROOT, `sound/songs/midi/${id}.mid`)));
    const bank = new Set(json<{ songs: string[] }>('audio/bank.json').songs);
    expect(songs.length).toBeGreaterThan(500);
    expect(songs.filter((id) => !bank.has(id) || !existsSync(asset(`audio/songs/${id}.json`)))).toEqual([]);
  });

  it('cada personaje y cada objeto del mapa', () => {
    const people = json<{ sprites: Record<string, { sheet: string }> }>('characters/index.json').sprites;
    const props = json<Record<string, { sprite: string }>>('field_props/index.json');
    const ids = objectEventGfxIds(read('include/constants/event_objects.h')).map((id) => id.replace(/^OBJ_EVENT_GFX_/, '').toLowerCase());
    const missing = ids.filter((id) => { const path = people[id]?.sheet ?? props[id]?.sprite; return !path || !existsSync(asset(path.replace(/^assets\//, ''))); });
    // Van por otro sitio: los árboles de bayas, los Pokémon (su sprite de seguidor), las luces de la noche y un hueco sin dibujo.
    expect(missing).toEqual(['berry_tree', 'berry_tree_early_stages', 'berry_tree_late_stages', 'ow_mon', 'light_sprite', 'unused_250']);
    for (const look of ['ball', 'center_sign', 'mart_sign']) expect(existsSync(asset(`field_effects/light_${look}.png`))).toBe(true);
  });

  it('cada foto de entrenador (de dos solo hay la espalda, que va con el combate)', () => {
    const pics = [...read('include/constants/trainers.h').matchAll(/^\s*(?:#define\s+)?TRAINER_PIC_(?!COUNT|NONE)(\w+)/gm)].map((m) => m[1]!.toLowerCase());
    expect(pics.filter((id) => !existsSync(asset(`trainers/${id}.png`)) && !existsSync(asset(`battle/trainer_back_${id}.png`)))).toEqual([]);
  });
});
