import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CATALOG as SERVED_CATALOG, checkGame, layeredFile } from '../../pokeengine/files/layers.mjs';
import { CATALOG, distribute, filesIn, isGameOwned } from '../src/lib/distribute';

let root = '';
const at = (path: string): string => join(root, path);
const put = (path: string, text: string): void => {
  mkdirSync(dirname(at(path)), { recursive: true });
  writeFileSync(at(path), text);
};
const run = (reference: boolean, complete = true) =>
  distribute({ from: at('out'), engine: at('engine'), game: at('game'), reference, complete, own: (p) => p.startsWith('assets/pokejs/') });

beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'pokejs-')); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('reparto entre el motor y el juego', () => {
  it('lo común va al motor y lo propio al juego', () => {
    put('out/data/species.json', '[]');
    put('out/assets/battle/bg.png', 'x');
    put('out/data/maps/Town.json', '{}');
    expect(run(true)).toEqual({ written: 3, removed: 0, warnings: [] });
    expect(filesIn(at('engine')).sort()).toEqual(['assets/battle/bg.png', 'data/species.json']);
    expect(filesIn(at('game'))).toEqual(['data/maps/Town.json']);
    expect(run(true).written).toBe(0);
  });

  it('otro juego solo guarda lo que cambia, y nunca el catálogo', () => {
    put('engine/data/items.json', 'igual');
    put('engine/data/moves.json', 'real');
    put('engine/data/bag.json', 'antes');
    put('out/data/items.json', 'igual');
    put('out/data/moves.json', 'otro');
    put('out/data/bag.json', 'suya');
    const { warnings } = run(false);
    expect(warnings).toHaveLength(1);
    expect(filesIn(at('game'))).toEqual(['data/bag.json']);
    expect(readFileSync(at('engine/data/bag.json'), 'utf8')).toBe('antes');
  });

  it('extraído entero, borra lo que ya no sale, menos los dibujos propios; a medias, no borra nada', () => {
    put('out/data/items.json', '1');
    put('engine/data/old.json', '1');
    put('game/data/maps/Old.json', '1');
    put('game/assets/pokejs/intro.png', '1');
    expect(run(true, false).removed).toBe(0);
    expect(run(true).removed).toBe(2);
    expect(existsSync(at('game/assets/pokejs/intro.png'))).toBe(true);
  });

  it('los dibujos propios no se pisan aunque salga uno con el mismo nombre', () => {
    put('out/assets/pokejs/intro.png', 'del extractor');
    put('game/assets/pokejs/intro.png', 'propio');
    expect(run(true)).toEqual({ written: 0, removed: 0, warnings: [] });
    expect(readFileSync(at('game/assets/pokejs/intro.png'), 'utf8')).toBe('propio');
    expect(existsSync(at('engine/assets/pokejs/intro.png'))).toBe(false);
  });

  it('sabe qué es de cada juego', () => {
    expect(['data/maps/A.json', 'assets/tilesets/a.png', 'data/scripts.json', 'data/intro.json'].every(isGameOwned)).toBe(true);
    expect(['data/species.json', 'assets/pokemon/a.png', 'assets/characters/a.png', 'data/items.json'].some(isGameOwned)).toBe(false);
    expect(CATALOG).toEqual(SERVED_CATALOG);
  });
});

describe('ficheros por capas', () => {
  it('vale el del juego antes que el del motor, y no se sale de las carpetas', () => {
    put('engine/data/bag.json', '1');
    put('engine/data/ui.json', '1');
    put('game/data/bag.json', '2');
    put('secret.txt', '1');
    expect(layeredFile(at('game'), 'data/bag.json', at('engine'))).toBe(at('game/data/bag.json'));
    expect(layeredFile(at('game'), 'data/ui.json', at('engine'))).toBe(at('engine/data/ui.json'));
    expect(layeredFile(at('game'), 'data', at('engine'))).toBeNull();
    expect(layeredFile(at('game'), '../secret.txt', at('engine'))).toBeNull();
  });

  it('el catálogo es siempre el del motor: un juego no puede inventarse Pokémon', () => {
    put('engine/data/species.json', 'reales');
    put('game/data/species.json', 'inventados');
    expect(layeredFile(at('game'), 'data/species.json', at('engine'))).toBe(at('engine/data/species.json'));
    expect(() => checkGame(at('game'))).toThrow(/catálogo/);
    expect(() => checkGame(at('engine/assets'))).not.toThrow();
  });
});
