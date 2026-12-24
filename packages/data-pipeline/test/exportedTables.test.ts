import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { layeredFile } from '../../pokeengine/files/layers.mjs';

const EMERALD = fileURLToPath(new URL('../../pokeemerald/public', import.meta.url));

/**
 * Tablas exportadas que el motor compara o usa por clave (FASE 23, tanda 3): las de map_script_2 de los mapas
 * (ON_FRAME / ON_WARP_INTO) con su valor resuelto y la variable de verdad (no el alias de vars.h), y las listas de
 * Pokémon de los entrenadores del Frente y de las Carpas (con las macros de parámetros expandidas).
 */
const read = <T>(name: string): T => JSON.parse(readFileSync(layeredFile(EMERALD, `data/${name}`)!, 'utf8')) as T;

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
      // Los aprendices no tienen lista: su equipo es el del aprendiz guardado.
      if (name === 'apprentices') continue;
      for (const t of roster.trainers) {
        if (t.monSet.length === 0) bad.push(`${name}/${t.id}: sin Pokémon`);
        for (const key of t.monSet) if (!roster.mons[key]) bad.push(`${name}/${t.id}: ${key}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('ningún movimiento se exporta como script (los que siguen en la etiqueta de abajo, sin step_end)', () => {
    const scripts = read<{ labels: Record<string, { kind: string; commands?: { op: string }[] }> }>('scripts.json');
    const movementOp = /^(walk|face_|jump|delay|slide|set_invisible|set_visible|emote|lock_facing|unlock_facing|walk_in_place)/;
    const bad = Object.entries(scripts.labels)
      .filter(([, l]) => l.kind === 'script' && (l.commands?.length ?? 0) > 0 && (l.commands ?? []).every((c) => movementOp.test(c.op) || c.op === 'goto'))
      .filter(([, l]) => (l.commands ?? []).some((c) => movementOp.test(c.op)))
      .map(([k]) => k);
    expect(bad).toEqual([]);
    expect((scripts.labels['BattleFrontier_BattlePalaceBattleRoom_Movement_PlayerEnterRoom'] as { steps?: string[] }).steps)
      .toEqual(['set_visible', 'walk_up', 'walk_up', 'walk_up', 'walk_up', 'face_right']);
  });

  it('las macros con .if/.elseif eligen su rama: copyvar solo desde variables (frontier_set con constantes)', () => {
    const scripts = read<{ labels: Record<string, { kind: string; commands?: { op: string; args: unknown[] }[] }> }>('scripts.json');
    const bad: string[] = [];
    // Solo los del Frente y las Carpas (sus macros): algún script del original usa copyvar con una constante a propósito.
    for (const [k, l] of Object.entries(scripts.labels)) {
      if (l.kind !== 'script' || !/^(BattleFrontier_|\w+_BattleTent|Apprentice_)/.test(k)) continue;
      for (const c of l.commands ?? []) {
        if (c.op !== 'copyvar') continue;
        const from = c.args[1];
        if (typeof from === 'number' || (typeof from === 'string' && !/^VAR_/.test(from))) bad.push(`${k}: copyvar ${String(c.args[0])}, ${String(from)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

