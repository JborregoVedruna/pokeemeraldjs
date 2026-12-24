import type { GameConfig, VisibleWildConfig, WildBehavior, WildReaction } from '@pokejs/core';
import type { ExtractContext } from '../lib/Extractor';
import { speciesIdOf } from './followers';

const REACTIONS: Readonly<Record<string, WildReaction>> = { WANDER_AROUND: 'wander', CHASE_PLAYER: 'chase', FLEE_PLAYER: 'flee', WATCH_PLAYER: 'watch', APPROACH_PLAYER: 'approach', DESPAWN: 'despawn' };
const CALMS: Readonly<Record<string, WildBehavior['calms']>> = { NEVER_RETURN: 'never', PLAYER_OUTSIDE_ACTIVE_RANGE: 'far', PLAYER_CANT_BE_SEEN: 'unseen' };

/** Los salvajes que se ven en el mapa: wild_encounter_ow.c, su cabecera y wild_encounter_ow_behavior.h. */
export const visibleWildConfig = (source: ExtractContext['source']): VisibleWildConfig => {
  const code = source.read('src/wild_encounter_ow.c');
  const header = source.read('include/wild_encounter_ow.h');
  const define = (text: string, name: string): number => Number(new RegExp(`#define ${name}\\s+(\\d+)`).exec(text)?.[1] ?? 0);
  const last = define(source.read('include/constants/event_objects.h'), 'LOCALID_OW_ENCOUNTER_END');
  const behaviors: Record<string, WildBehavior> = {};
  for (const m of source.read('src/data/pokemon/wild_encounter_ow_behavior.h').matchAll(/\[OWE_(\w+)\]\s*=\s*\{(\s*\.movementType[\s\S]*?)\}/g)) {
    const get = (name: string): string => new RegExp(`\\.${name} = (\\w+)`).exec(m[2] ?? '')?.[1] ?? '';
    const speed = (name: string): WildBehavior['idleSpeed'] => (get(name).replace('OWE_SPEED_', '').toLowerCase() || 'normal') as WildBehavior['idleSpeed'];
    behaviors[(m[1] ?? '').toLowerCase()] = {
      reaction: REACTIONS[get('movementType').replace(/^MOVEMENT_TYPE_|_OWE$/g, '')] ?? 'wander',
      viewDistance: Number(get('viewDistance')), viewWidth: Number(get('viewWidth')), activeDistance: Number(get('activeDistance')),
      idleSpeed: speed('idleSpeed'), activeSpeed: speed('activeSpeed'), calms: CALMS[get('returnToIdle')] ?? 'far',
    };
  }
  // .overworldEncounterBehavior de gSpeciesInfo (sin él, el primero de la tabla): en expansion aún no lo usa ninguna especie.
  const species: Record<string, string> = {};
  const id = speciesIdOf(source);
  for (let gen = 1; gen <= 9; gen++) {
    for (const part of source.read(`src/data/pokemon/species_info/gen_${gen}_families.h`).split(/\n {4}\[(?=SPECIES_)/).slice(1)) {
      const behavior = /\.overworldEncounterBehavior = OWE_(\w+)/.exec(part)?.[1];
      if (behavior) species[id(/^(SPECIES_\w+)/.exec(part)?.[1] ?? '')] = behavior.toLowerCase();
    }
  }
  const movement = source.read('src/event_object_movement.c');
  return {
    localIds: Array.from({ length: define(header, 'OWE_SPAWNS_MAX') }, (_, i) => last - i),
    script: 'InteractWithOverworldWildEncounter',
    behaviors,
    defaultBehavior: Object.keys(behaviors)[0] ?? '',
    species,
    delays: (/sMovementDelaysOWE\[\]\s*=\s*\{([^}]*)\}/.exec(movement)?.[1] ?? '64').split(',').map((n) => Number(n.trim())),
    spawn: {
      minimum: define(code, 'OWE_SPAWN_TIME_MINIMUM'), perActive: define(code, 'OWE_SPAWN_TIME_PER_ACTIVE'), replacement: define(code, 'OWE_SPAWN_TIME_REPLACEMENT'),
      nearLand: define(code, 'OWE_SPAWN_DISTANCE_LAND'), nearWater: define(code, 'OWE_SPAWN_DISTANCE_WATER'),
      width: define(code, 'OWE_SPAWN_WIDTH_TOTAL'), height: define(code, 'OWE_SPAWN_HEIGHT_TOTAL'),
    },
    fleeTries: define(header, 'OWE_FLEE_COLLISION_TIME'),
    despawnFrames: define(header, 'OWE_DESPAWN_FRAMES'),
    sounds: { notice: 'se_pin', jump: 'se_ledge', shiny: 'se_shiny', flee: 'se_flee' },
  };
};

/** El Feebas de la Ruta 119 (CheckFeebasAtCoords de wild_encounter.c). */
export const rareFishing = (source: ExtractContext['source']): NonNullable<GameConfig['rareFishing']> => {
  const code = source.read('src/wild_encounter.c');
  const define = (name: string): number => Number(new RegExp(`#define ${name}\\s+(\\d+)`).exec(code)?.[1] ?? 0);
  const feebas = /gWildFeebas = \{(\d+), (\d+), (SPECIES_\w+)\}/.exec(code);
  return {
    map: 'Route119', species: speciesIdOf(source)(feebas?.[3] ?? ''), minLevel: Number(feebas?.[1]), maxLevel: Number(feebas?.[2]),
    spots: define('NUM_FEEBAS_SPOTS'), total: [1, 2, 3].reduce((n, i) => n + define(`NUM_FISHING_SPOTS_${i}`), 0),
    odds: Number(/Random\(\) % 100 > (\d+)/.exec(code)?.[1] ?? 49) + 1, unreachable: Number(/feebasSpots\[i\] >= (\d+)\)/.exec(code)?.[1] ?? 4) - 1,
  };
};
