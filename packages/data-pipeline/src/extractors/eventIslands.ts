import type { GameConfig } from '@pokejs/core';
import type { ExtractContext } from '../lib/Extractor';

type Field = GameConfig['field'];
/** El objeto del mapa con ese LOCALID_* (map.json numera por orden). */
const localIdIn = (source: ExtractContext['source'], folder: string, name: string): number =>
  (JSON.parse(source.read(`data/maps/${folder}/map.json`)) as { object_events: { local_id?: string }[] }).object_events.findIndex((o) => o.local_id === name) + 1;
/** Las parejas de coordenadas de una tabla. */
const pairs = (text: string): (readonly [number, number])[] => [...text.matchAll(/\{\s*(\d+)(?:\s*\+\s*MAP_OFFSET)?\s*,\s*(\d+)(?:\s*\+\s*MAP_OFFSET)?\s*\}/g)].map((m) => [Number(m[1]), Number(m[2])] as const);

/**
 * Las islas de evento: la roca de Isla Origen (field_specials.c), el Mew de Isla Lejana (faraway_island.c; solo en Esmeralda) y la roca que
 * estalla (field_effect.c).
 */
export const eventIslandsField = (source: ExtractContext['source']): Pick<Field, 'stepPuzzles' | 'hideAndSeek' | 'shatters'> => {
  const kanto = source.version === 'firered';
  const island = kanto ? 'BirthIsland_Exterior_Frlg' : 'BirthIsland_Exterior';
  const specials = source.read('src/field_specials.c');
  const faraway = source.read('src/faraway_island.c');
  const effects = source.read('src/field_effect.c');
  const frames = /if \(rockLevel == 0\)\s*gFieldEffectArguments\[5\] = (\d+);\s*else\s*gFieldEffectArguments\[5\] = (\d+);/.exec(specials);
  const se = (re: RegExp, text: string): string => (re.exec(text)?.[1] ?? '').toLowerCase();
  return {
    stepPuzzles: [{
      mapId: island,
      localId: localIdIn(source, island, 'LOCALID_BIRTH_ISLAND_EXTERIOR_ROCK'),
      completeFlag: 'FLAG_DEOXYS_ROCK_COMPLETE',
      levelVar: 'VAR_DEOXYS_ROCK_LEVEL',
      stepVar: 'VAR_DEOXYS_ROCK_STEP_COUNT',
      positions: pairs(/sDeoxysRockCoords\[[^\]]*\]\[2\]\s*=\s*\{([\s\S]*?)\n\};/.exec(specials)?.[1] ?? ''),
      maxSteps: (/sStoneMaxStepCounts\[[^\]]*\]\s*=\s*\{([^}]*)\}/.exec(specials)?.[1] ?? '').split(',').map((n) => Number(n.trim())),
      failSound: se(/PlaySE\((\w+)\); \/\/ Failure sound/, specials),
      moveSound: se(/PlaySE\((\w+)\); \/\/ Success sound/, specials),
      failFrames: Number(frames?.[1] ?? 60),
      moveFrames: Number(frames?.[2] ?? 5),
    }],
    hideAndSeek: kanto ? [] : [{
      mapId: 'FarawayIsland_Interior',
      localId: localIdIn(source, 'FarawayIsland_Interior', 'LOCALID_FARAWAY_ISLAND_MEW'),
      stepVar: 'VAR_FARAWAY_ISLAND_STEP_COUNTER',
      rocks: pairs(/sFarawayIslandRockCoords\[4\]\[2\]\s*=\s*\{([\s\S]*?)\n\};/.exec(faraway)?.[1] ?? ''),
      doneFlags: ['FLAG_CAUGHT_MEW', 'FLAG_HIDE_MEW'],
      grassCutScript: 'FarawayIsland_Interior_EventScript_HideMewWhenGrassCut',
    }],
    shatters: {
      FLDEFF_DESTROY_DEOXYS_ROCK: {
        rumbleSound: se(/DestroyDeoxysRockEffect_CameraShake\(s16 \*data, u8 taskId\)\s*\{[\s\S]*?PlaySE\((\w+)\)/, effects),
        burstSound: se(/DestroyDeoxysRockEffect_RockFragments\(s16 \*data, u8 taskId\)\s*\{[\s\S]*?PlaySE\((\w+)\)/, effects),
        rumbleFrames: Number(/\+\+tTimer > (\d+)/.exec(effects)?.[1] ?? 120),
        fragments: 'deoxys_rock_fragments',
      },
    },
  };
};

/**
 * Los billetes de las islas (data/scripts/gift_*.inc y cable_club.inc): el objeto, sus flags y cuándo ya no se da. En Kanto solo están los de
 * Roca Ombligo e Isla Origen.
 */
export const eventTickets = (source: ExtractContext['source']): NonNullable<GameConfig['eventTickets']> => {
  const kanto = source.version === 'firered';
  const gifts = ['mystic_ticket', 'aurora_ticket', ...(kanto ? [] : ['old_sea_map'])].map((name) => {
    const body = source.read(`data/scripts/gift_${name}.inc`).split(/\n\w*NoBagSpace/)[0] ?? '';
    const set = [...body.matchAll(/^\s*setflag (FLAG_\w+)/gm)].map((m) => m[1] ?? '');
    return { item: name, flags: set, unlessFlags: [...body.matchAll(/vgoto_if_set (FLAG_\w+)/g)].map((m) => m[1] ?? '') };
  });
  if (kanto) return gifts;
  const eon = 'FLAG_ENABLE_SHIP_SOUTHERN_ISLAND';
  return [{ item: 'eon_ticket', flags: [eon], unlessFlags: [eon] }, ...gifts];
};
