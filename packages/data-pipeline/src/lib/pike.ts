import type { SourceContext } from './SourceContext';

/**
 * battle_pike.c: lo que necesita el motor para el Pike Batalla (funciones, datos, tipos de sala y sus pistas, los
 * Pokémon a curar antes de la Reina, los salvajes de la sala de Pokémon, los NPC con sus frases de Easy Chat, la cortina
 * y los encuentros de la sala de salvajes).
 */
export const readPike = (source: SourceContext, camel: (s: string) => string, wordId: (word: string) => number, gfxIds: readonly string[]) => {
  const pc = source.read('src/battle_pike.c');
  const h = source.read('include/constants/battle_pike.h');
  const block = (name: string): string => new RegExp(String.raw`${name}\[[^\]]*\](?:\[[^\]]*\])*\s*=\s*\{([\s\S]*?)\n\};`).exec(pc)?.[1] ?? '';
  const named = (prefix: string) => Object.fromEntries([...h.matchAll(new RegExp(String.raw`#define\s+${prefix}(\w+)\s+(\d+)`, 'g'))].map((m) => [camel(m[1] ?? ''), Number(m[2])]));
  const roomNames = [...h.matchAll(/#define\s+PIKE_ROOM_(\w+)\s+(\d+)/g)].filter((m) => !/^(LEFT|CENTER|RIGHT)$/.test(m[1] ?? '')).map((m) => [m[1] ?? '', Number(m[2])] as const);
  const hintNames = Object.fromEntries([...h.matchAll(/#define\s+PIKE_HINT_(\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
  const wild = (prefix: string) => [1, 2, 3, 4].map((n) => [...(new RegExp(String.raw`static const struct PikeWildMon ${prefix}${n}\[\]\s*=\s*\{([\s\S]*?)\n\};`).exec(pc)?.[1] ?? '').matchAll(/\.species\s*=\s*SPECIES_(\w+),\s*\.levelDelta\s*=\s*(\d+),\s*\.moves\s*=\s*\{([^}]*)\}/g)]
    .map((x) => ({ species: (x[1] ?? '').toLowerCase(), levelDelta: Number(x[2]), moves: [...(x[3] ?? '').matchAll(/MOVE_(\w+)/g)].map((y) => (y[1] ?? '').toLowerCase()) })));
  const speeches = [...block('sNPCSpeeches').matchAll(/\{([^{}]*)\}/g)].map((m) => [...(m[1] ?? '').matchAll(/(EC_\w+(?:\([^)]*\))?)/g)].map((w) => wordId(w[1] ?? '')));
  const encounters = (() => {
    const wildJson = JSON.parse(source.read('src/data/wild_encounters.json')) as { wild_encounter_groups: { label: string; encounters: { land_mons?: { encounter_rate: number; mons: { species: string }[] } }[] }[] };
    const g = wildJson.wild_encounter_groups.find((x) => x.label === 'gBattlePikeWildMonHeaders');
    return (g?.encounters ?? []).map((e) => ({ rate: e.land_mons?.encounter_rate ?? 0, species: (e.land_mons?.mons ?? []).map((m) => m.species.replace(/^SPECIES_/, '').toLowerCase()) }));
  })();
  const curtain = Number(new RegExp(String.raw`#define\s+METATILE_BattlePike_CurtainFrames_Start\s+(0x[0-9A-Fa-f]+|\d+)`).exec(source.read('include/constants/metatile_labels.h'))?.[1] ?? 0);
  return {
    functions: named('BATTLE_PIKE_FUNC_'),
    data: named('PIKE_DATA_'),
    rooms: Object.fromEntries(roomNames.map(([n, v]) => [camel(n), v])),
    roomCount: Number(/#define\s+NUM_PIKE_ROOMS\s+(\d+)/.exec(source.read('include/constants/battle_frontier.h') + h)?.[1] ?? 14),
    roomTypeHints: [...block('sRoomTypeHints').matchAll(/PIKE_HINT_(\w+)/g)].map((m) => hintNames[m[1] ?? ''] ?? 0),
    healBeforeQueen: [...block('sNumMonsToHealBeforePikeQueen').matchAll(/\{([^{}]*)\}/g)].map((m) => (m[1] ?? '').split(',').map((v) => Number(v.trim()))),
    wildMons: { lvl50: wild('sLvl50_Mons'), open: wild('sLvlOpen_Mons') },
    npcs: [...block('sNPCTable').matchAll(/\.graphicsId\s*=\s*OBJ_EVENT_GFX_(\w+),\s*\.speechId1\s*=\s*(\d+),\s*\.speechId2\s*=\s*(\d+),\s*\.speechId3\s*=\s*(\d+)/g)]
      .map((m) => ({ gfx: (m[1] ?? '').toLowerCase(), speech: [Number(m[2]), Number(m[3]), Number(m[4])] })),
    npcSpeeches: speeches,
    encounters,
    curtainMetatile: curtain,
    statusMons: named('PIKE_STATUSMON_'),
    statuses: named('PIKE_STATUS_'),
    /** El número de gráfico (OBJ_EVENT_GFX_*) de los objetos que pone SetupRoomObjectEvents. */
    objectGfx: Object.fromEntries(['link_receptionist', 'dusclops', 'kirlia', 'gentleman', ...[...block('sNPCTable').matchAll(/OBJ_EVENT_GFX_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase())]
      .map((n) => [n, Math.max(0, gfxIds.indexOf(`OBJ_EVENT_GFX_${n.toUpperCase()}`))])),
  };
};
