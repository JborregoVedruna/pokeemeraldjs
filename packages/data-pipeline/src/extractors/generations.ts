import { breathe } from '../lib/breathe';
import { join } from 'node:path';
import { BATTLE_RULES, CHAMPIONS, type BattleRule, type DataPatch, type GenerationChange, type GenerationData } from '@pokejs/core';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';
import { ruleDefine } from './features';
import { exportedSpeciesOf, readMoves } from './moves';
import { readAbilities } from './abilities';
import { readTypeChart } from './typeChart';
import { SOURCE_PATHS } from '../config';

type Source = ExtractContext['source'];
type Entry = { readonly id: string };

/** Las reglas que cambian los datos enteros; de las demás que salen en esos ficheros solo cuenta la descripción (el resto lo hace el motor). */
const DATA_RULES: ReadonlySet<BattleRule> = new Set(['updatedMoveData', 'updatedMoveTypes', 'updatedMoveFlags', 'sketchBans', 'healBlocking', 'updatedAbilityData']);

/** `GEN_3`, `GEN_CHAMPIONS`: el valor del `#define` de cada generación. */
const generationName = (generation: number): string => (generation === CHAMPIONS ? 'GEN_CHAMPIONS' : `GEN_${generation}`);

/** Las reglas que se miran en un fichero del original. */
export const rulesIn = (source: Source, file: string): readonly BattleRule[] => {
  const text = source.read(file);
  return BATTLE_RULES.filter((rule) => new RegExp(`\\b${ruleDefine(rule)}\\b`).test(text));
};

/** Los campos en los que `next` no es como `base` (`null`, los que ya no tiene). `only`: solo esos. */
export const differences = <T extends object>(base: T, next: T, only?: readonly string[]): DataPatch<T> | null => {
  const keys = [...new Set([...Object.keys(base), ...Object.keys(next)])].filter((k) => !only || only.includes(k));
  const read = (from: T, key: string): unknown => (from as Record<string, unknown>)[key];
  const changed = keys.filter((k) => JSON.stringify(read(base, k)) !== JSON.stringify(read(next, k)));
  return changed.length === 0 ? null : (Object.fromEntries(changed.map((k) => [k, read(next, k) ?? null])) as DataPatch<T>);
};

/** Une las generaciones seguidas en las que una regla cambia lo mismo. `read`: lo que cambia en una generación (o `null`). */
export const changesByGeneration = <T>(rule: BattleRule, read: (generation: number) => T | null): GenerationChange<T>[] => {
  const out: { rule: BattleRule; from: number; to: number; changes: T }[] = [];
  for (let generation = 1; generation <= CHAMPIONS; generation++) {
    const changes = read(generation);
    if (changes === null) continue;
    const last = out[out.length - 1];
    if (last && last.to === generation - 1 && JSON.stringify(last.changes) === JSON.stringify(changes)) last.to = generation;
    else out.push({ rule, from: generation, to: generation, changes });
  }
  return out;
};

/** Lo que cambia cada regla en una lista de movimientos o habilidades. */
const listChanges = async <T extends Entry>(source: Source, file: string, base: readonly T[], read: (source: Source) => readonly T[]): Promise<GenerationChange<Record<string, DataPatch<T>>>[]> => {
  const out: GenerationChange<Record<string, DataPatch<T>>>[] = [];
  for (const rule of rulesIn(source, file)) {
    await breathe();
    out.push(...changesByGeneration(rule, (generation) => {
      const next = new Map(read(source.with({ [ruleDefine(rule)]: generationName(generation) })).map((e) => [e.id, e]));
      const changes = base.flatMap((e) => {
        const other = next.get(e.id);
        const patch = other ? differences(e, other, DATA_RULES.has(rule) ? undefined : ['description']) : null;
        return patch ? [[e.id, patch] as const] : [];
      });
      return changes.length > 0 ? Object.fromEntries(changes) : null;
    }));
  }
  return out;
};

/**
 * Los datos de las reglas de otras generaciones -> battle_generations.json: lee otra vez los movimientos, las habilidades y la tabla
 * de tipos con cada `#define` puesto en cada generación y guarda en qué se diferencian de los del juego.
 */
export const generationsExtractor: Extractor = {
  name: 'generations',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source, state } = ctx;
    const species = exportedSpeciesOf(ctx);
    const chart = JSON.stringify(readTypeChart(source));
    const data: GenerationData = {
      moves: await listChanges(source, SOURCE_PATHS.movesInfo, readMoves(source, species), (s) => readMoves(s, species)),
      abilities: await listChanges(source, 'src/data/abilities.h', readAbilities(source, state.requiredAbilities), (s) => readAbilities(s, state.requiredAbilities)),
      typeChart: changesByGeneration('updatedTypeMatchups', (generation) => {
        const next = readTypeChart(source.with({ [ruleDefine('updatedTypeMatchups')]: generationName(generation) }));
        return JSON.stringify(next) === chart ? null : next;
      }),
    };
    const out = join(ctx.dataDir, 'battle_generations.json');
    writeJson(out, data);
    return { name: 'generations', outputs: [out], count: data.moves.length + data.abilities.length + data.typeChart.length, warnings: [] };
  },
};
