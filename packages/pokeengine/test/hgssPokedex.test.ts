import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dexMoves, evolutionLines, otherForms, preEvolutions, registerTexts, type Item, type Move, type Species } from '@pokejs/core';
import { areasOf, wildNow } from '../src/menus/pokedex/dexLogic';
import { catchText, eggGroupsText, evolutionText, genderText, hatchText, statBars } from '../src/menus/pokedex/hgssLogic';
import { dexSkin, pic } from '../src/menus/pokedex/dexLogic';
import { layeredFile } from '../files/layers.mjs';

const EMERALD = fileURLToPath(new URL('../../pokeemerald/public', import.meta.url));

const json = <T>(name: string): T => JSON.parse(readFileSync(layeredFile(EMERALD, `data/${name}`)!, 'utf8')) as T;
const byId = <T extends { readonly id: string }>(list: readonly T[]): Map<string, T> => new Map(list.map((x) => [x.id as string, x]));
const species = byId(json<Species[]>('species.json'));
const catalog = { species, moves: byId(json<Move[]>('moves.json')), items: byId(json<Item[]>('items.json')) };
const mon = (id: string): Species => species.get(id)!;
const names = { catalog, place: (id: string): string => id };
const how = (id: string): string[] => evolutionLines(mon(id), species).map((l) => `${'>'.repeat(l.depth)}${l.into.id}: ${evolutionText(l, names)}`);

describe('Pokédex al estilo HGSS', () => {
  beforeAll(() => registerTexts('en', json('strings-en.json')));

  it('solo cambia de imágenes si el juego la enciende', () => {
    expect(dexSkin({})).toBeNull();
    expect(pic(null, 'list_back_regional')).toBe('list_back_regional');
    const dark = dexSkin({ features: { 'pokedex.hgss': true, 'pokedex.hgssDark': true, 'pokedex.hgssLowercase': true } });
    expect(pic(dark, 'list_back_regional')).toBe('hgss/dark/deca_list_back_regional');
    expect(pic(dark, 'info_regional')).toBe('hgss/dark/info_regional');
  });

  it('las evoluciones salen con las suyas detrás y dicen cómo se consiguen', () => {
    expect(how('treecko')).toEqual(['grovyle: {LV}{UP_ARROW}16.', '>sceptile: {LV}{UP_ARROW}36.']);
    expect(how('wurmple')[0]).toMatch(/^silcoon: \{LV\}\{UP_ARROW\}7, random %50\.$/);
    expect(how('nincada')[1]).toBe('shedinja: Splits from Ninjask, 1 Poké Ball in bag.');
    expect(how('feebas').join()).toContain('{UP_ARROW_2}beauty');
    expect(how('sceptile')).toEqual([]);
    // Con más de las que caben, las del primer objeto, sin decir cuál.
    expect(how('milcery')).toHaveLength(9);
    expect(how('milcery')[0]).toBe('alcremie: Spin CW <5s, holds Sweet, Day.');
  });

  it('todas las evoluciones de todas las especies dicen lo que piden, sin claves sueltas', () => {
    const kinds = new Set<string>();
    for (const s of species.values()) {
      for (const line of evolutionLines(s, species)) {
        const text = evolutionText(line, names);
        expect(text, `${s.id} → ${line.into.id}`).toMatch(/^.*\S.*\.$/);
        expect(text, `${s.id} → ${line.into.id}`).not.toMatch(/undefined|pokedex_plus_hgss|gTypesInfo_|\[object/);
        kinds.add(line.evolution.method.kind);
        line.evolution.conditions?.forEach((c) => kinds.add(c.kind));
      }
    }
    for (const kind of ['level', 'item', 'trade', 'gender', 'min_friendship', 'attack_vs_defense', 'in_map', 'knows_move', 'critical_hits', 'used_move', 'recoil_damage', 'nature', 'region', 'overworld_steps']) expect([...kinds]).toContain(kind);
  });

  it('de dónde sale: la cadena, sus dos orígenes o la especie de la que es Mega', () => {
    expect(preEvolutions(mon('sceptile'), species).map((p) => p.from.id)).toEqual(['treecko', 'grovyle']);
    expect(preEvolutions(mon('gholdengo'), species)).toHaveLength(2);
    expect(preEvolutions(mon('venusaur_mega'), species)).toMatchObject([{ from: { id: 'venusaur' }, megaItem: 'ITEM_VENUSAURITE' }]);
    expect(evolutionLines(mon('venusaur_mega'), species)).toEqual([]);
  });

  it('las formas son las demás de su especie', () => {
    expect(otherForms(mon('unown'), species)).toHaveLength(27);
    expect(otherForms(mon('unown_b'), species)[0]?.id).toBe('unown');
    expect(otherForms(mon('treecko'), species)).toEqual([]);
  });

  it('los movimientos: huevo, nivel, máquinas y tutores, con sus dos ajustes', () => {
    const numbers = new Map([...catalog.items.values()].flatMap((i) => (i.effect.kind === 'teach_move' ? [[String(i.effect.moveId), i.number ?? 0] as const] : [])));
    const options = { eggMovesForEvolutions: false, machinesByNumber: false, machineOf: (id: string) => numbers.get(id) };
    const count = (id: string, o = options): number => dexMoves(mon(id), species, o).filter((m) => m.from === 'egg').length;
    expect(count('treecko')).toBeGreaterThan(0);
    expect(count('sceptile')).toBe(0);
    expect(count('sceptile', { ...options, eggMovesForEvolutions: true })).toBe(count('treecko'));
    const machines = (o: typeof options): number[] => dexMoves(mon('sceptile'), species, o).filter((m) => m.from === 'machine').map((m) => numbers.get(m.moveId)!);
    expect(machines(options)).not.toEqual([...machines(options)].sort((a, b) => a - b));
    expect(machines({ ...options, machinesByNumber: true })).toEqual([...machines(options)].sort((a, b) => a - b));
    // Una Mega aprende lo de su especie.
    expect(dexMoves(mon('venusaur_mega'), species, options)).toEqual(dexMoves(mon('venusaur'), species, options));
  });

  it('las barras y los textos de las estadísticas', () => {
    expect(statBars({ hp: 1, attack: 60, defense: 100, spAttack: 130, spDefense: 255, speed: 90 })).toEqual([
      { width: 3, color: 'worst' }, { width: 20, color: 'average' }, { width: 32, color: 'veryGood' }, { width: 35, color: 'veryGood' }, { width: 39, color: 'best' }, { width: 30, color: 'good' },
    ]);
    expect([genderText(31), genderText(255), catchText(3), catchText(255)]).toEqual(['♀ 1/7 ♂', '---', 'LEGENDARY', 'EASY']);
    expect(hatchText(20, ['monster']).text).toBe('{EMOJI_DIZZYEGG}');
    expect(eggGroupsText(['monster', 'dragon'])).toBe('MONSTER/DRAGON');
  });

  it('de un mapa con varias tablas vale la de su variable; con otro número, la primera', () => {
    const wild = [
      { map: 'A', section: 'SEC_A', kind: 'spots', species: ['zubat'] },
      { map: 'A', section: 'SEC_A', kind: 'spots', set: { variable: 'VAR_A', value: 1 }, species: ['mareep'] },
      { map: 'B', section: 'SEC_B', kind: 'spots', species: ['ralts'] },
    ] as const;
    const shown = (n: number): string[] => wildNow(wild, () => n).flatMap((w) => w.species);
    expect([shown(0), shown(1), shown(9)]).toEqual([['zubat', 'ralts'], ['mareep', 'ralts'], ['zubat', 'ralts']]);
  });

  it('las zonas cambian con la hora solo si el juego la mira', () => {
    const wild = [
      { map: 'A', section: 'SEC_A', kind: 'routes', species: ['ralts'] },
      { map: 'A', section: 'SEC_A', kind: 'routes', time: 'night', species: ['duskull'] },
      { map: 'B', section: 'SEC_B', kind: 'spots', species: ['duskull'] },
      { map: 'C', section: 'SEC_C', kind: 'routes', time: 'always', species: ['duskull'] },
    ] as const;
    expect(areasOf(wild, 'duskull', null)).toEqual({ routes: ['SEC_C'], spots: ['SEC_B'] });
    expect(areasOf(wild, 'duskull', { now: 'night', fallback: 'morning' }).routes).toEqual(['SEC_A', 'SEC_C']);
    expect(areasOf(wild, 'ralts', { now: 'day', fallback: 'morning' }).routes).toEqual(['SEC_A']);
    expect(areasOf(wild, 'ralts', { now: 'day', fallback: null }).routes).toEqual([]);
  });
});
