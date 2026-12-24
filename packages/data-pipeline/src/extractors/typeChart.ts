import { join } from 'node:path';
import type { TypeChartData, TypeMultiplier } from '@pokejs/core';
import { collectDefines } from '../lib/c/preprocessor';
import { braceList, designatedEntries, macroArgs } from '../lib/c/structs';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';
import { constToId } from '../lib/names';
import { SOURCE_PATHS } from '../config';

/** La tabla de tipos (solo celdas != 1) tal como queda con la configuración de `source`; `warnings`, los avisos. */
export const readTypeChart = (source: ExtractContext['source'], warnings: string[] = []): TypeChartData => {
    const raw = source.read(SOURCE_PATHS.typesInfo);
    const local = collectDefines([raw]);
    const start = raw.indexOf('gTypeEffectivenessTable');
    const end = raw.indexOf('};', start);
    const table = raw.slice(start, end);

    // Orden de columnas = orden del enum de tipos.
    const typeEnum = source.enumValues(source.read('include/constants/pokemon.h'), 'TYPE_NONE');
    const columns = [...typeEnum.entries()].filter(([k]) => /^TYPE_[A-Z]+$/.test(k) && k !== 'TYPE_NONE' || k === 'TYPE_NONE')
      .sort((a, b) => a[1] - b[1])
      .map(([k]) => k)
      .filter((k) => k !== 'NUMBER_OF_MON_TYPES');

    const value = (cell: string): number => {
      let expr = cell.trim();
      for (let guard = 0; guard < 8; guard++) {
        const x = macroArgs(expr, 'X') ?? macroArgs(expr, 'UQ_4_12');
        if (x?.[0]) return Number(x[0]);
        const def = local.get(expr);
        if (def === undefined) break;
        expr = source.resolve(def);
      }
      throw new Error(`Celda de tipos no reconocida: ${cell}`);
    };

    const chart: Record<string, Record<string, TypeMultiplier>> = {};
    for (const { key, body } of designatedEntries(table, 'TYPE_[A-Z_]+')) {
      if (key === 'TYPE_NONE') continue;
      const cells = braceList(`{${body}}`);
      if (cells.length !== columns.length) warnings.push(`${key}: ${cells.length} columnas, se esperaban ${columns.length}`);
      const row: Record<string, TypeMultiplier> = {};
      cells.forEach((cell, i) => {
        const defender = columns[i];
        if (!defender || defender === 'TYPE_NONE') return;
        const v = value(cell);
        if (v !== 1) row[constToId(defender, 'TYPE_')] = v as TypeMultiplier;
      });
      chart[constToId(key, 'TYPE_')] = row;
    }
    return chart;
};

/** gTypeEffectivenessTable (src/data/types_info.h) -> type_chart.json. */
export const typeChartExtractor: Extractor = {
  name: 'typeChart',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const warnings: string[] = [];
    const chart = readTypeChart(ctx.source, warnings);
    const out = join(ctx.dataDir, 'type_chart.json');
    writeJson(out, chart);
    return { name: 'typeChart', outputs: [out], count: Object.keys(chart).length, warnings };
  },
};
