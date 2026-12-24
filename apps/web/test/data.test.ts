import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { data } from './harness';

/** Constantes que el original usa sin que existan aquí a propósito. */
const KNOWN = new Set([
  'MOVE_RELEARNER_LEVEL_UP_MOVES', // No es un movimiento: qué recuerda el Recordador.
]);

describe('datos exportados', () => {
  it('los scripts solo nombran especies, movimientos, objetos, entrenadores y textos que existen', async () => {
    const [scripts, species, moves, items] = await Promise.all([data.getScripts(), data.getAllSpecies(), data.getAllMoves(), data.getAllItems()]);
    const has = (map: ReadonlyMap<unknown, unknown>) => (id: string): boolean => map.has(id);
    const checks: [string, (id: string) => boolean][] = [['SPECIES_', has(species)], ['MOVE_', has(moves)], ['ITEM_', has(items)]];
    const wrong = new Set<string>();
    const trainers = new Set<string>();
    const look = (value: unknown, label: string): void => {
      if (Array.isArray(value)) value.forEach((v) => look(v, label));
      else if (value && typeof value === 'object') Object.values(value).forEach((v) => look(v, label));
      if (typeof value !== 'string' || KNOWN.has(value)) return;
      if (/^TRAINER_[A-Z0-9_]+$/.test(value) && !/^TRAINER_(TYPE|HILL|CLASS|PIC)/.test(value)) trainers.add(value);
      if (/^\w+_Text_\w+$/.test(value) && !(value in scripts.labels)) wrong.add(`${label}: ${value}`);
      for (const [prefix, exists] of checks) if (new RegExp(`^${prefix}[A-Z0-9_]+$`).test(value) && value !== `${prefix}NONE` && !exists(value.slice(prefix.length).toLowerCase())) wrong.add(`${label}: ${value}`);
    };
    for (const [label, content] of Object.entries(scripts.labels)) look(content, label);
    for (const id of trainers) await data.getTrainer(id as never).catch(() => wrong.add(id));
    expect([...wrong]).toEqual([]);
  });

  it('los objetos del suelo y los escondidos de cada mapa existen', async () => {
    const items = await data.getAllItems();
    const wrong: string[] = [];
    for (const name of readdirSync(new URL('../../../packages/pokeemerald/public/data/maps/', import.meta.url)))
      for (const id of readFileSync(new URL(`../../../packages/pokeemerald/public/data/maps/${name}`, import.meta.url), 'utf8').matchAll(/"ITEM_([A-Z0-9_]+)"/g))
        if (id[1] !== 'NONE' && !items.has(String(id[1]).toLowerCase() as never)) wrong.push(`${name}: ${id[1]}`);
    expect(wrong).toEqual([]);
  });

  it('cada especie tiene su grito', async () => {
    const bank = JSON.parse(readFileSync(new URL('../../../packages/pokeengine/public/assets/audio/bank.json', import.meta.url), 'utf8')) as { cries: string[]; cryAliases: Record<string, string> };
    const cries = new Set(bank.cries);
    const silent = [...(await data.getAllSpecies()).keys()].map(String).filter((id) => !cries.has(bank.cryAliases[id] ?? id));
    expect(silent).toEqual([]);
  });

  it('cada mapa se abre, y sus Pokémon salvajes existen', async () => {
    const species = await data.getAllSpecies();
    const names = readdirSync(new URL('../../../packages/pokeemerald/public/data/maps/', import.meta.url)).map((f) => f.replace('.json', ''));
    const wrong: string[] = [];
    for (const name of names) {
      const map = (await data.getMap(name as never)).data;
      if (map.tiles.length !== map.width * map.height) wrong.push(`${name}: ${map.tiles.length} casillas`);
      for (const id of JSON.stringify(map.encounters ?? []).matchAll(/"speciesId":"(\w+)"/g)) if (!species.has(id[1] as never)) wrong.push(`${name}: ${id[1]}`);
    }
    expect(wrong).toEqual([]);
  });
});
