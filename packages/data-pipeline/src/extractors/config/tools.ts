import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FeatureId, GameConfig } from '@pokejs/core';
import { breedingSpecialMoves } from '../../lib/breeding';
import type { ExtractContext } from '../../lib/Extractor';
import { constToId } from '../../lib/names';
import { miningConfig } from '../mining';

/**
 * Lo que se lee del decompilado para montar la configuración de cualquiera de los juegos: metatiles por su nombre, mapas, iniciales,
 * movimientos de campo, destinos de Vuelo, crianza…
 * @param ctx Los decompilados de los que se lee y lo que han dejado los extractores de antes.
 * @param warnings Aquí se apuntan los avisos.
 */
export const configTools = (ctx: ExtractContext, warnings: string[]) => {
  const { source, original } = ctx;
  // Los tamaños de la Pokédex los calcula `species`; extrayendo solo este fichero se conservan los que tenía.
  const before = join(ctx.dataDir, 'game_config.json');
  const old = !ctx.state.pokedex && existsSync(before) ? JSON.parse(readFileSync(before, 'utf8')) as { regionalDexSize?: number; pokedex?: { regionalSize: number; nationalSize: number } } : null;
  const dex = ctx.state.pokedex ?? (old?.pokedex ? { ratingMax: old.regionalDexSize ?? 0, regionalSize: old.pokedex.regionalSize, nationalSize: old.pokedex.nationalSize } : null);
  // Iniciales: sStarterMon de starter_choose.c (GRASS/FIRE/WATER_STARTER con IS_FRLG = FALSE).
  const starterC = source.read('src/starter_choose.c');
  const starterDefines = new Map([...starterC.matchAll(/#define\s+(\w+_STARTER)\s+\(IS_FRLG \? (SPECIES_\w+)\s*:\s*(SPECIES_\w+)\s*\)/g)].map((m) => [m[1] ?? '', (source.version === 'firered' ? m[2] : m[3]) ?? '']));
  const starterBlock = /sStarterMon\[[^\]]*\]\s*=\s*\{([^}]*)\}/.exec(starterC)?.[1] ?? '';
  const starters = starterBlock.split(',').map((t) => t.trim()).filter(Boolean).map((t) => starterDefines.get(t) ?? t);
  if (starters.length === 0) warnings.push('No se encontraron los iniciales en starter_choose.c');
  // PC del jugador al empezar: sNewGamePCItems de player_pc.c.
  const pcC = source.read('src/player_pc.c');
  const pcBlock = /sNewGamePCItems\[\]\[2\]\s*=\s*\{([\s\S]*?)\n\};/.exec(pcC)?.[1] ?? '';
  const newGamePcItems = [...pcBlock.matchAll(/\{\s*(ITEM_\w+),\s*(\d+)\s*\}/g)]
    .filter((m) => m[1] !== 'ITEM_NONE')
    .map((m) => ({ item: (m[1] ?? '').replace(/^ITEM_/, '').toLowerCase(), quantity: Number(m[2]) }));
  const metatiles = new Map([...source.read('include/constants/metatile_labels.h').matchAll(/#define\s+(METATILE_\w+)\s+(0x[0-9a-fA-F]+|\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
  const metatile = (label: string): number => {
    const id = metatiles.get(label);
    if (id === undefined) warnings.push(`Falta ${label}`);
    return id ?? 0;
  };
  // Movimientos de campo (gFieldMoveInfo de field_move.c): movimiento y medalla que lo desbloquea.
  const fieldMoveC = source.readPreprocessed('src/field_move.c');
  const fieldMoves: Record<string, { move: string; unlockFlag: string | null; feature?: FeatureId }> = {};
  // Los que el original deja sin poder usar si no se encienden (OW_*_FIELD_MOVE).
  const optionalMoves: Readonly<Record<string, FeatureId>> = { FIELD_MOVE_ROCK_CLIMB: 'fieldMoves.rockClimb', FIELD_MOVE_DEFOG: 'fieldMoves.defog' };
  for (const m of fieldMoveC.matchAll(/\[(FIELD_MOVE_\w+)\]\s*=\s*\{([\s\S]*?)\n\s*\},/g)) {
    const body = m[2] ?? '';
    const unlock = /\.unlockType\s*=\s*(\w+)/.exec(body)?.[1];
    const move = /\.moveID\s*=\s*(MOVE_\w+)/.exec(body)?.[1];
    const optional = optionalMoves[m[1] ?? ''];
    if (!move || (unlock === 'CANT_UNLOCK' && !optional)) continue;
    // .arg = IS_FRLG ? FLAG_TO_BADGE(A) : FLAG_TO_BADGE(B) -> B (Esmeralda); o FLAG_TO_BADGE(A).
    const flags = [...body.matchAll(/FLAG_TO_BADGE\((FLAG_\w+)\)/g)].map((f) => f[1] ?? '');
    const badge = unlock === 'BADGE_UNLOCK' ? (flags.length > 1 && source.version !== 'firered' ? flags[1] : flags[0]) ?? null : null;
    fieldMoves[m[1] ?? ''] = { move: move.replace(/^MOVE_/, '').toLowerCase(), unlockFlag: badge, ...(optional ? { feature: optional } : {}) };
  }
  if (!fieldMoves['FIELD_MOVE_SURF']) warnings.push('No se encontraron los movimientos de campo en field_move.c');
  // Movimientos de las MO: no se pueden olvidar.
  // (CannotForgetMove; con `moves.forgetHidden` sí se pueden.)
  const unforgettableMoves = [...source.read('src/data/items.h').matchAll(/\[ITEM_HM_(\w+)\]\s*=/g)].map((m) => (m[1] ?? '').toLowerCase());
  // Destinos de Vuelo (region_map.c): secciones de ciudad con flag de visitado y lugar de curación.
  const regionMapC = source.read('src/region_map.c');
  const sectionNames = new Map(
    (JSON.parse(source.read('src/data/region_map/region_map_sections.json')) as { map_sections: { id: string; name: string }[] }).map_sections.map((m) => [m.id, m.name] as const),
  );
  const healOfSection = new Map([...regionMapC.matchAll(/\[(MAPSEC_\w+)\]\s*=\s*\{[^}]*?(HEAL_LOCATION_\w+)\}/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
  const flyDestinations = [...regionMapC.matchAll(/case (MAPSEC_\w+):\s*return FlagGet\((FLAG_VISITED_\w+)\) \? MAPSECTYPE_CITY_CANFLY/g)].flatMap((m) => {
    const heal = healOfSection.get(m[1] ?? '');
    if (!heal || heal === 'HEAL_LOCATION_NONE') return [];
    // Excepciones por género del destino de Vuelo (Littleroot: fuera de la casa propia).
    const gendered = new RegExp(`case ${m[1]}:\\s*return \\(gSaveBlock2Ptr->playerGender == MALE \\? (HEAL_LOCATION_\\w+) : (HEAL_LOCATION_\\w+)\\)`).exec(regionMapC);
    return [{ name: sectionNames.get(m[1] ?? '') ?? m[1] ?? '', section: m[1] ?? '', visitedFlag: m[2] ?? '', healLocation: gendered?.[1] ?? heal, ...(gendered?.[2] ? { femaleHealLocation: gendered[2] } : {}) }];
  });
  if (flyDestinations.length === 0) warnings.push('No se encontraron destinos de Vuelo en region_map.c');
  // Horas de cada parte del día según OW_TIMES_OF_DAY (include/constants/rtc.h).
  const timesOfDay = (): GameConfig['timesOfDay'] => {
    const { defines } = source.readWithDefines('include/constants/rtc.h');
    const hours = (name: string): number => source.number(defines.get(name) ?? '0', defines);
    const range = (p: string): readonly [number, number] => [hours(`${p}_HOUR_BEGIN`), hours(`${p}_HOUR_END`)];
    return { morning: range('MORNING'), day: range('DAY'), evening: range('EVENING'), night: range('NIGHT') };
  };
  // MAP_X -> carpeta del mapa (id que usa el motor).
  const mapFolders = new Map<string, string>();
  for (const folder of readdirSync(join(source.root, 'data/maps'))) {
    const file = join(source.root, 'data/maps', folder, 'map.json');
    if (!existsSync(file)) continue;
    const id = (JSON.parse(readFileSync(file, 'utf8')) as { id?: string }).id;
    if (id) mapFolders.set(id, folder);
  }
  // GetMartEmployeeObjectEventId (field_specials.c): dependiente de cada tienda.
  const fieldSpecials = source.read('src/field_specials.c');
  const martTable = /sPokeMarts\[\]\[3\]\s*=\s*\{([\s\S]*?)\};/.exec(fieldSpecials)?.[1] ?? '';
  const martClerks: Record<string, string> = {};
  for (const m of martTable.matchAll(/MAP_GROUP\((MAP_\w+)\)[^,]*,\s*MAP_NUM\(\w+\)\s*,\s*(LOCALID_\w+)/g)) {
    const folder = mapFolders.get(m[1] ?? '');
    if (folder) martClerks[folder] = m[2] ?? '';
  }
  const tvDefines = source.readWithDefines('include/constants/tv.h').defines;
  const tvConst = (name: string): number => source.number(tvDefines.get(name) ?? '0', tvDefines);
  // Crianza (daycare.c, include/config/pokemon.h): longitud del ciclo de huevo (GetEggCycleLength), nivel al
  // eclosionar (EGG_HATCH_LEVEL) y habilidades que aceleran la eclosión (sIncreaseHatchingSpeedAbilities).
  const gen = (n: number): number => source.number(`GEN_${n}`);
  const cycleGen = source.number('P_EGG_CYCLE_LENGTH');
  const eggCycleLength = cycleGen >= gen(8) ? 128 : cycleGen === gen(4) ? 255 : cycleGen === gen(5) || cycleGen === gen(6) ? 257 : 256;
  const incubatorAbilities = [...(/sIncreaseHatchingSpeedAbilities\[\]\s*=\s*\{([^}]*)\}/.exec(source.read('src/ow_abilities.c'))?.[1] ?? '').matchAll(/ABILITY_(\w+)/g)]
    .map((a) => (a[1] ?? '').toLowerCase())
    .filter((a) => a !== 'none');
  const breeding = {
    pendingEggFlag: 'FLAG_PENDING_DAYCARE_EGG',
    eggCycleLength,
    hatchLevel: source.number('P_EGG_HATCH_LEVEL') >= gen(4) ? 1 : 5,
    incubatorAbilities,
    scatterbugForm: constToId(source.resolve('P_SCATTERBUG_LINE_FORM_BREED'), 'SPECIES_'),
    ovalCharm: 'oval_charm',
    // Script que lanza el motor al eclosionar un huevo (TryStartStepCountScript).
    hatchScript: 'EventScript_EggHatch',
    // sIncenseBabyTable: { SPECIES_WOBBUFFET, ITEM_LAX_INCENSE, SPECIES_WYNAUT }.
    incenseBabies: [...(/sIncenseBabyTable\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(source.read('src/daycare.c'))?.[1] ?? '').matchAll(/SPECIES_(\w+),\s*ITEM_(\w+),\s*SPECIES_(\w+)/g)]
      .map((m) => ({ parent: (m[1] ?? '').toLowerCase(), item: (m[2] ?? '').toLowerCase(), baby: (m[3] ?? '').toLowerCase() })),
    specialMoveItems: breedingSpecialMoves(source).map(({ offspring, item, move }) => ({ offspring, item, move })),
    texts: {
      compatibility: ['gDaycareText_GetAlongVeryWell', 'gDaycareText_GetAlong', 'gDaycareText_DontLikeOther', 'gDaycareText_PlayOther'],
      hatched: 'gText_HatchedFromEgg',
      nicknamePrompt: 'gText_NicknameHatchPrompt',
      eggName: 'gText_EggNickname',
    },
  };
  const mining = miningConfig(source);
  return { source, original, warnings, dex, starters, newGamePcItems, metatile, fieldMoves, unforgettableMoves, flyDestinations, timesOfDay, mapFolders, fieldSpecials, martClerks, tvConst, breeding, mining };
};

/** Las herramientas con las que se monta la configuración de un juego. */
export type ConfigTools = ReturnType<typeof configTools>;
