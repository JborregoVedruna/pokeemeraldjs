import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Tablas exportadas que el motor compara o usa por clave (FASE 23, tanda 3): las de map_script_2 de los mapas
 * (ON_FRAME / ON_WARP_INTO) con su valor resuelto y la variable de verdad (no el alias de vars.h), y las listas de
 * Pokémon de los entrenadores del Frente y de las Carpas (con las macros de parámetros expandidas).
 */
const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../../../apps/web/public/data/${name}`, import.meta.url), 'utf8')) as T;

interface Entry { readonly variable: string; readonly value: number | null; readonly valueVar?: string; readonly script: string }

describe('tablas exportadas', () => {
  it('las tablas map_script_2 tienen valor numérico (o una variable) y ninguna variable es un alias', () => {
    const scripts = read<{ mapScripts: Record<string, { onFrame: Entry[]; onWarpInto: Entry[] }> }>('scripts.json');
    const bad: string[] = [];
    // vars.h: #define VAR_TEMP_CHALLENGE_STATUS VAR_TEMP_0 y compañía.
    const aliases = /^VAR_TEMP_(CHALLENGE_STATUS|MIXED_RECORDS|RECORD_MIX_GIFT_ITEM|PLAYING_PYRAMID_MUSIC|FRONTIER_TUTOR_\w+|TRANSFERRED_SPECIES)$/;
    for (const [map, ms] of Object.entries(scripts.mapScripts)) {
      for (const e of [...ms.onFrame, ...ms.onWarpInto]) {
        if (!e.valueVar && (typeof e.value !== 'number' || Number.isNaN(e.value))) bad.push(`${map}: ${e.variable} -> ${e.script}`);
        if (aliases.test(e.variable)) bad.push(`${map}: alias ${e.variable}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('todos los Pokémon de las listas del Frente y de las Carpas existen', () => {
    const frontier = read<{ rosters: Record<string, { trainers: { id: string; monSet: string[] }[]; mons: Record<string, unknown> }> }>('frontier.json');
    const bad: string[] = [];
    for (const [name, roster] of Object.entries(frontier.rosters)) {
      for (const t of roster.trainers) {
        if (t.monSet.length === 0) bad.push(`${name}/${t.id}: sin Pokémon`);
        for (const key of t.monSet) if (!roster.mons[key]) bad.push(`${name}/${t.id}: ${key}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
