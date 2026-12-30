import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GameConfig, MetatileChange } from '@pokejs/core';
import { evalExpr } from '../../lib/c/preprocessor';
import { readApprentice } from '../../lib/apprentice';
import { tutorialCatch } from '../../lib/demoBattles';
import { easyChatWordId } from '../../lib/easyChatWords';
import type { ExtractContext } from '../../lib/Extractor';
import { readLounges } from '../../lib/lounges';
import { parseMetatileRemap } from '../../lib/metatileSpecials';
import { objectEventGfxIds } from '../../lib/objectEvents';
import { readPike } from '../../lib/pike';
import { readPyramid } from '../../lib/pyramid';
import { readRankingHall } from '../../lib/rankingHall';
import { EMERALD_SPECIAL_ACTIONS } from '../emeraldSpecials';
import { specialEvents } from '../specialEvents';
import { eventIslandsField, eventTickets } from '../eventIslands';
import { indexMapIds } from '../scripts';
import { rareFishing } from '../visibleWild';
import { BIG_GUY_GIRL, COMMON_FLAGS, COMMON_IGNORED, ambientCries, cText, commonConfig, commonField, commonSpecials, gameClearConfig, healMachine, pcOff, pcOn, whiteoutConfig } from './common';
import { rockSmashConfig } from './rockSmash';
import type { ConfigTools } from './tools';

/**
 * Lo propio de Esmeralda que el motor necesita como datos (data/game_config.json): rival, casa, músicas, lugares y los `special` de los
 * scripts que solo necesitan una tabla. Lo que se puede leer del código fuente se lee; el resto se documenta aquí con su origen.
 */
export const emeraldConfig = (tools: ConfigTools): GameConfig => {
  const { source, metatile, mapFolders, fieldSpecials, tvConst } = tools;
  // Puertas de las salas del gimnasio de Petalburg (PetalburgGymSetDoorMetatiles de field_specials.c):
  // esquina superior de cada puerta por sala; la puerta abierta ocupa dos filas (+8 la de abajo).
  const doorsByRoom: Record<number, readonly (readonly [number, number])[]> = {
    1: [[1, 104], [7, 104]], 2: [[1, 78], [7, 78]], 3: [[1, 91], [7, 91]], 4: [[7, 39]],
    5: [[1, 52], [7, 52]], 6: [[1, 65]], 7: [[7, 13]], 8: [[1, 26]],
  };
  const openDoor = metatile('METATILE_PetalburgGym_SlidingDoor_Frame4');
  const doorTables: Record<string, readonly MetatileChange[]> = Object.fromEntries(
    Object.entries(doorsByRoom).map(([room, doors]) => [
      room,
      doors.flatMap(([x, y]) => [
        { x, y, metatile: openDoor, impassable: true },
        { x, y: y + 1, metatile: openDoor + 8, impassable: true },
      ]),
    ]),
  );
  // Pantalla del PC (PCTurnOnEffect_SetMetatile): según VAR_0x8004 = PC_LOCATION_OTHER / BRENDANS_HOUSE / MAYS_HOUSE.
  const pcScreen = (state: 'On' | 'Off'): Record<string, number> => ({
    0: metatile(`METATILE_Building_PC_${state}`),
    1: metatile(`METATILE_BrendansMaysHouse_BrendanPC_${state}`),
    2: metatile(`METATILE_BrendansMaysHouse_MayPC_${state}`),
  });
  // El Frente Batalla (frontier_util.c, include/constants/battle_frontier.h): las instalaciones y modos, las
  // variables, los estados del reto, los topes, los tamaños de equipo, los símbolos (FLAG_SYS_TOWER_SILVER + 2 · f),
  // los PB de sBattlePointAwards y los Ases de gFrontierBrainInfo.
  const frontierConfig = () => {
    const bf = source.read('include/constants/battle_frontier.h');
    const fu = source.read('include/constants/frontier_util.h');
    const glob = source.read('include/constants/global.h');
    const def = (text: string, name: string, fallback: number): number => Number(new RegExp(String.raw`#define\s+${name}\s+(\d+)\b`).exec(text)?.[1] ?? fallback);
    const camel = (s: string): string => s.toLowerCase().replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
    const code = source.read('src/frontier_util.c').replace(/\r/g, '');
    const awardsBody = /sBattlePointAwards\[[^\]]*\]\[[^\]]*\]\[\d+\]\s*=\s*\{([\s\S]*?)\n\};/.exec(code)?.[1] ?? '';
    const facilities = [...bf.matchAll(/#define\s+FRONTIER_FACILITY_(\w+)\s+(\d+)/g)].map((m) => (m[1] ?? '').toLowerCase());
    const modes = Object.fromEntries([...bf.matchAll(/#define\s+FRONTIER_MODE_(\w+)\s+(\d+)/g)].filter((m) => m[1] !== 'COUNT').map((m) => [camel(m[1] ?? ''), Number(m[2])]));
    const bpAwards = [...awardsBody.matchAll(/\[FRONTIER_FACILITY_(\w+)\][^\n]*\n\s*\{([\s\S]*?)\n    \}/g)].map((f) => {
      const out: number[][] = [];
      for (const m of (f[2] ?? '').matchAll(/\[FRONTIER_MODE_(\w+)\]\s*=\s*\{([^}]*)\}/g)) out[modes[camel(m[1] ?? '')] ?? 0] = (m[2] ?? '').split(',').map((x) => Number(x.trim()));
      return out;
    });
    const gfxIds = objectEventGfxIds(source.read('include/constants/event_objects.h'));
    const brainsBody = /gFrontierBrainInfo\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n\};/.exec(code)?.[1] ?? '';
    const brains = [...brainsBody.matchAll(/\[FRONTIER_FACILITY_\w+\]\s*=\s*\{([\s\S]*?)\n    \}/g)].map((m, f) => {
      const b = m[1] ?? '';
      const nums = (field: string): number[] => [...(new RegExp(String.raw`\.${field}\s*=\s*\{([^}]*)\}`).exec(b)?.[1] ?? '').matchAll(/(\d+)\s*(?:<<\s*(\d+))?/g)].map((x) => (x[2] ? Number(x[1]) << Number(x[2]) : Number(x[1])));
      return {
        trainerId: /\.trainerId\s*=\s*(TRAINER_\w+)/.exec(b)?.[1] ?? '',
        gfx: (/\.objEventGfx\s*=\s*OBJ_EVENT_GFX_(\w+)/.exec(b)?.[1] ?? '').toLowerCase(),
        // El número de su gráfico (SetFrontierBrainObjEventGfx pone VAR_OBJ_GFX_ID_0).
        gfxNum: Math.max(0, gfxIds.indexOf(`OBJ_EVENT_GFX_${/\.objEventGfx\s*=\s*OBJ_EVENT_GFX_(\w+)/.exec(b)?.[1] ?? ''}`)),
        female: /\.isFemale\s*=\s*TRUE/.test(b),
        battledBit: nums('battledBit'),
        streakAppearances: nums('streakAppearances'),
        lost: [0, 1].map((i) => `frontier.brain_lost_${f}_${i}`),
        won: [0, 1].map((i) => `frontier.brain_won_${f}_${i}`),
      };
    });
    const trainerIndex = new Map([...source.read('include/constants/battle_frontier_trainers.h').matchAll(/#define\s+(FRONTIER_TRAINER_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
    const ranges = (name: string): number[][] => [...(new RegExp(String.raw`${name}\[\]\[2\]\s*=\s*\{([\s\S]*?)\};`).exec(code)?.[1] ?? '').matchAll(/\{\s*(FRONTIER_TRAINER_\w+)\s*,\s*(FRONTIER_TRAINER_\w+)\s*\}/g)]
      .map((m) => [trainerIndex.get(m[1] ?? '') ?? 0, trainerIndex.get(m[2] ?? '') ?? 0]);
    const flagNames = [...source.read('include/constants/flags.h').matchAll(/#define\s+(FLAG_SYS_(\w+)_(SILVER|GOLD))\s/g)].map((m) => m[1] ?? '');
    return {
      dataIds: Object.fromEntries([...fu.matchAll(/#define\s+FRONTIER_DATA_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
      facilities,
      modes,
      challengeStatus: Object.fromEntries([...bf.matchAll(/#define\s+CHALLENGE_STATUS_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
      brainStatus: Object.fromEntries([...fu.matchAll(/#define\s+FRONTIER_BRAIN_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
      places: {
        pyramidFloor: 'BattleFrontier_BattlePyramidFloor', pyramidTop: 'BattleFrontier_BattlePyramidTop',
        pikePaths: 'BattleFrontier_BattlePikeThreePathRoom', pikeNormal: 'BattleFrontier_BattlePikeRoomNormal', pikeWild: 'BattleFrontier_BattlePikeRoomWildMons',
        // AllocateFrontierPassData y ShowFrontierMap: el mapa del Pase junta los dos de fuera, el este 55 casillas más allá.
        passSections: ['MAPSEC_BATTLE_FRONTIER', 'MAPSEC_ARTISAN_CAVE'],
        outside: { BattleFrontier_OutsideWest: 0, BattleFrontier_OutsideEast: 55 },
        facilities: ['Tower', 'Dome', 'Palace', 'Arena', 'Factory', 'Pike', 'Pyramid'].map((name) => `BattleFrontier_Battle${name}`),
      },
      facilityVar: 'VAR_FRONTIER_FACILITY',
      battleModeVar: 'VAR_FRONTIER_BATTLE_MODE',
      challengeStatusVar: 'VAR_TEMP_0',
      maxPoints: def(bf, 'MAX_BATTLE_FRONTIER_POINTS', 9999),
      maxStreak: def(bf, 'MAX_STREAK', 9999),
      stagesPerChallenge: def(bf, 'FRONTIER_STAGES_PER_CHALLENGE', 7),
      maxLevel50: def(bf, 'FRONTIER_MAX_LEVEL_50', 50),
      maxLevelOpen: def(bf, 'FRONTIER_MAX_LEVEL_OPEN', 100),
      pikeRooms: def(source.read('include/constants/battle_pike.h'), 'NUM_PIKE_ROOMS', 14),
      partySizes: { singles: def(glob, 'FRONTIER_PARTY_SIZE', 3), doubles: def(glob, 'FRONTIER_DOUBLES_PARTY_SIZE', 4), multis: def(glob, 'FRONTIER_MULTI_PARTY_SIZE', 2) },
      symbolFlags: facilities.map((_, f): [string, string] => [flagNames[f * 2] ?? '', flagNames[f * 2 + 1] ?? '']),
      bpAwards,
      brains,
      frontierBrainTrainer: 'TRAINER_FRONTIER_BRAIN',
      // GetRandomScaledFrontierTrainerId (sFrontierTrainerIdRanges / Hard), GetFrontierTrainerFixedIvs,
      // FRONTIER_MONS_HIGH_TIER y FRONTIER_MIN_LEVEL_OPEN.
      trainerRanges: ranges('sFrontierTrainerIdRanges'),
      trainerRangesHard: ranges('sFrontierTrainerIdRangesHard'),
      fixedIvs: [
        ...[...(/u8 GetFrontierTrainerFixedIvs[\s\S]*?\n\}/.exec(code)?.[0] ?? '').matchAll(/trainerId <= (FRONTIER_TRAINER_\w+)\)[^\n]*\n\s*fixedIv = (\w+)/g)]
          .map((m) => ({ upTo: trainerIndex.get(m[1] ?? '') ?? 0, iv: m[2] === 'MAX_PER_STAT_IVS' ? 31 : Number(m[2]) })),
        { upTo: 9999, iv: 31 },
      ],
      highTierIndex: def(source.read('include/constants/battle_frontier_mons.h'), 'FRONTIER_MONS_HIGH_TIER', 849),
      minLevelOpen: def(bf, 'FRONTIER_MIN_LEVEL_OPEN', 60),
      towerFunctions: Object.fromEntries([...source.read('include/constants/battle_tower.h').matchAll(/#define\s+BATTLE_TOWER_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
      // BufferBattleTowerElevatorFloors (sBattleTowerStreakThresholds) y HideBattleTowerReporter (tv.c).
      elevatorThresholds: [...(/sBattleTowerStreakThresholds\[\]\s*=\s*\{([^}]*)\}/.exec(source.read('src/field_specials.c'))?.[1] ?? '').matchAll(/\d+/g)].map(Number).filter((n) => n > 0),
      multiPartnerFlag: 'FLAG_CHOSEN_MULTI_BATTLE_NPC_PARTNER',
      reporter: { var: 'VAR_BRAVO_TRAINER_BATTLE_TOWER_ON', localId: 'LOCALID_TOWER_LOBBY_REPORTER', flag: 'FLAG_HIDE_BATTLE_TOWER_REPORTER', cancelFlag: 'FLAG_CANCEL_BATTLE_ROOM_CHALLENGE' },
      facilityIds: Object.fromEntries([...bf.matchAll(/#define\s+FACILITY_BATTLE_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
      // ShowPartnerCandidateMessage: los cinco textos (presentación, dos Pokémon, aceptar, rechazar) de cada clase.
      partnerTexts: Object.fromEntries([...(/sPartnerTrainerTextTables\[\]\s*=\s*\{([\s\S]*?)\};/.exec(source.read('src/battle_tower.c'))?.[1] ?? '').matchAll(/\{\s*(FACILITY_CLASS_\w+)\s*,\s*sPartnerTexts(\w+)\s*\}/g)]
        .map((m) => [m[1] ?? '', ['Intro', 'Mon1', 'Mon2Ask', 'Accept', 'Reject'].map((s) => `BattleFrontier_BattleTowerMultiPartnerRoom_Text_${m[2] ?? ''}${s}`)])),
      partnerMsgIds: Object.fromEntries([...source.read('include/constants/battle_tower.h').matchAll(/#define\s+PARTNER_MSGID_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
      // gNaturesInfo (pokemon.c): con qué probabilidad elige cada naturaleza un movimiento de ataque, defensa o apoyo
      // (con más y con menos de la mitad de PS: PALACE_STYLE acumulado), su frase al bajar de la mitad
      // (gBattlePalaceFlavorTextTable) y a quién ataca en dobles (PALACE_TARGET_*).
      palaceNatures: (() => {
        const code2 = source.read('src/pokemon.c');
        const flavorIds = Object.fromEntries([...(/gBattlePalaceFlavorTextTable\[\]\s*=\s*\{([\s\S]*?)\};/.exec(source.read('src/battle_message.c'))?.[1] ?? '').matchAll(/\[(B_MSG_\w+)\]\s*=\s*(STRINGID_\w+)/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
        const targets = Object.fromEntries([...source.read('include/pokemon.h').matchAll(/#define\s+(PALACE_TARGET_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
        return Object.fromEntries([...code2.matchAll(/\[NATURE_(\w+)\]\s*=\s*\{([\s\S]*?)\n    \}/g)].map((m) => {
          const b = m[2] ?? '';
          const p = (/PALACE_STYLE\((\d+),\s*(\d+),\s*(\d+),\s*(\d+)\)/.exec(b) ?? []).slice(1).map(Number);
          const [atk = 0, def = 0, atkLow = 0, defLow = 0] = p;
          return [(m[1] ?? '').toLowerCase(), {
            percents: [atk, atk + def, atkLow, atkLow + defLow],
            flavor: flavorIds[/\.battlePalaceFlavorText\s*=\s*(B_MSG_\w+)/.exec(b)?.[1] ?? ''] ?? '',
            target: targets[/\.battlePalaceSmokescreen\s*=\s*(PALACE_TARGET_\w+)/.exec(b)?.[1] ?? ''] ?? 0,
          }];
        }));
      })(),
      // Las Carpas (battle_tent.h y SetTentPtrsGetLevel): el modo de nivel FRONTIER_LVL_TENT, tres combates por reto,
      // el nivel mínimo y la lista de entrenadores de cada una (la Carpa usa las reglas de su instalación).
      tents: {
        lvlMode: [...(/enum\s+FrontierLevelMode\s*\{([^}]*)\}/.exec(source.read('include/constants/global.h'))?.[1] ?? '').matchAll(/FRONTIER_LVL_\w+/g)].map((m) => m[0]).indexOf('FRONTIER_LVL_TENT'),
        stages: def(source.read('include/constants/battle_tent.h'), 'TENT_STAGES_PER_CHALLENGE', 3),
        minLevel: def(source.read('include/constants/battle_tent.h'), 'TENT_MIN_LEVEL', 30),
        rosters: { palace: 'verdanturf', arena: 'fallarbor', factory: 'tent' },
      },
      // battle_palace.c y battle_tent.c: sus funciones, datos y premios (los de después de 41 seguidas en el Palacio).
      palace: (() => {
        const pc = source.read('src/battle_palace.c');
        const items = (name: string, c: string): string[] => [...(new RegExp(String.raw`${name}\[\]\s*=\s*\{([^}]*)\}`).exec(c)?.[1] ?? '').matchAll(/ITEM_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase());
        const h = source.read('include/constants/battle_palace.h');
        return {
          functions: Object.fromEntries([...h.matchAll(/#define\s+BATTLE_PALACE_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
          data: Object.fromEntries([...h.matchAll(/#define\s+PALACE_DATA_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
          earlyPrizes: items('sBattlePalaceEarlyPrizes', pc),
          latePrizes: items('sBattlePalaceLatePrizes', pc),
          latePrizeAfter: Number(/palaceWinStreaks\[battleMode\]\[lvlMode\]\s*>\s*(\d+)\)\s*\n\s*gSaveBlock2Ptr->frontier\.palacePrize/.exec(pc)?.[1] ?? 41),
        };
      })(),
      arena: (() => {
        const ac = source.read('src/battle_arena.c');
        const items = (name: string): string[] => [...(new RegExp(String.raw`${name}\[\]\s*=\s*\{([^}]*)\}`).exec(ac)?.[1] ?? '').matchAll(/ITEM_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase());
        const h = source.read('include/constants/battle_arena.h');
        return {
          functions: Object.fromEntries([...h.matchAll(/#define\s+BATTLE_ARENA_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
          data: Object.fromEntries([...h.matchAll(/#define\s+ARENA_DATA_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
          earlyPrizes: items('sShortStreakPrizeItems'),
          latePrizes: items('sLongStreakPrizeItems'),
          latePrizeAfter: Number(/arenaWinStreaks\[lvlMode\]\s*>\s*(\d+)\)/.exec(ac)?.[1] ?? 41),
        };
      })(),
      // battle_factory.c: funciones, datos, los rangos de Pokémon de alquiler por desafío (sInitialRentalMonPools,
      // por índice; los 8 primeros del nivel 50, los otros del abierto), los IV fijos (sFixedIVTable), los estilos de
      // cada efecto (gBattleMoveEffects.battleFactoryStyle) y cuántos movimientos hacen falta (sRequiredMoveCounts).
      factory: (() => {
        const fc = source.read('src/battle_factory.c');
        const h = source.read('include/constants/battle_factory.h');
        const mons = source.read('include/constants/battle_frontier_mons.h');
        const monIndex = new Map([...mons.matchAll(/#define\s+(FRONTIER_MONS?_\w+|NUM_FRONTIER_MONS)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
        const val = (expr: string): number => {
          const e = expr.trim();
          const minus = /^(\w+)\s*-\s*(\d+)$/.exec(e);
          if (minus) return (monIndex.get(minus[1] ?? '') ?? 0) - Number(minus[2]);
          return monIndex.get(e) ?? Number(e);
        };
        const ranges = [...(/sInitialRentalMonPools\[[^=]*=\s*\{([\s\S]*?)\n\};/.exec(fc)?.[1] ?? '').matchAll(/FRONTIER_MON_RANGE_POOL\(\s*([^,)]+),\s*([^)]+)\)/g)].map((m) => [val(m[1] ?? ''), val(m[2] ?? '')]);
        if (ranges.length !== 16) throw new Error(`Fábrica Batalla: ${ranges.length} rangos de alquiler en vez de 16`);
        const ivs = [...(/sFixedIVTable\[\]\[2\]\s*=\s*\{([\s\S]*?)\};/.exec(fc)?.[1] ?? '').matchAll(/\{\s*(\d+),\s*(\d+)\s*\}/g)].map((m) => [Number(m[1]), Number(m[2])]);
        const styleNames = [...(/enum\s+FactoryStyle\s*\{([^}]*)\}/.exec(h)?.[1] ?? '').matchAll(/FACTORY_STYLE_(\w+)/g)].map((m) => m[1] ?? '');
        const effects = source.read('src/data/battle_move_effects.h');
        const effectStyles: Record<string, number> = {};
        for (const m of effects.matchAll(/\[EFFECT_(\w+)\]\s*=\s*\{([\s\S]*?)\n    \}/g)) {
          const st = /^\s*\.battleFactoryStyle\s*=\s*FACTORY_STYLE_(\w+)/m.exec(m[2] ?? '')?.[1];
          if (st) effectStyles[(m[1] ?? '').toLowerCase()] = styleNames.indexOf(st);
        }
        const required = [...(/sRequiredMoveCounts\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/.exec(fc)?.[1] ?? '').matchAll(/\[FACTORY_STYLE_(\w+)\s*-\s*1\]\s*=\s*(\d+)/g)].map((m) => Number(m[2]));
        return {
          functions: Object.fromEntries([...h.matchAll(/#define\s+BATTLE_FACTORY_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
          data: Object.fromEntries([...h.matchAll(/#define\s+FACTORY_DATA_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
          rentalRanges: ranges,
          fixedIvs: ivs,
          styles: styleNames,
          effectStyles,
          requiredMoveCounts: required,
          // enum Type (include/constants/pokemon.h): el orden de los tipos de GetOpponentMostCommonMonType.
          types: [...(/enum\s+__attribute__\(\(packed\)\)\s+Type\s*\{([^}]*)\}/.exec(source.read('include/constants/pokemon.h'))?.[1] ?? '').matchAll(/TYPE_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase()).filter((t) => t !== 'number_of_mon_types'),
          pastRentalRanks: [...(/u8 GetNumPastRentalsRank[\s\S]*?\n\}/.exec(fc)?.[0] ?? '').matchAll(/rents\s*<\s*(\d+)/g)].map((m) => Number(m[1])),
        };
      })(),
      // battle_dome.c: funciones, datos, los cruces del torneo, las posiciones del cuadro y los umbrales de estilo.
      dome: (() => {
        const dc = source.read('src/battle_dome.c');
        const h = source.read('include/constants/battle_dome.h');
        const nums = (name: string): number[][] => {
          const body = new RegExp(String.raw`${name}\[[^\]]*\](?:\[[^\]]*\])?\s*=\s*\{([\s\S]*?)\n\};`).exec(dc)?.[1] ?? '';
          const rows = [...body.matchAll(/\{([^{}]*)\}/g)].map((m) => (m[1] ?? '').split(',').map((v) => v.trim()).filter(Boolean));
          return rows.map((r) => r.map((v) => {
            const t = /(\d+)\s*\*\s*NAME_ROW_HEIGHT/.exec(v);
            if (t) return Number(t[1]) * Number(/#define NAME_ROW_HEIGHT\s+(\d+)/.exec(dc)?.[1] ?? 16);
            if (/TOURNEYWIN_NAMES_LEFT/.test(v)) return 0;
            if (/TOURNEYWIN_NAMES_RIGHT/.test(v)) return 1;
            // NUM_POSSIBLE_MATCH_TRAINERS(ronda) = 16 / (1 << (4 - ronda - 1)) y las DOME_ROUND* de battle_dome.h.
            const round = (name: string): number => Number(new RegExp(String.raw`#define\s+${name}\s+(\d+)`).exec(h)?.[1] ?? 0);
            const expr = v.replace(/NUM_POSSIBLE_MATCH_TRAINERS\((DOME_\w+)\)/g, (_, r: string) => String(16 / (1 << (4 - round(r) - 1)))).replace(/DOME_\w+/g, (r) => String(round(r)));
            const mul = /^(\d+)\s*\*\s*(\d+)$/.exec(expr);
            return mul ? Number(mul[1]) * Number(mul[2]) : Number(expr);
          }));
        };
        const flat = (name: string): number[] => (new RegExp(String.raw`${name}\[[^\]]*\]\s*=\s*\{([^}]*)\}`).exec(dc)?.[1] ?? '').split(',').map((v) => Number(v.trim())).filter((v) => !Number.isNaN(v));
        const pointNames = [...h.matchAll(/#define\s+MOVE_POINTS_(\w+)\s+(\d+)/g)].map((m) => m[1] ?? '');
        const thresholds = [...(/sBattleStyleThresholds\[[^\]]*\]\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n\};/.exec(dc)?.[1] ?? '').matchAll(/\[DOME_BATTLE_STYLE_\w+\]\s*=\s*\{([^}]*)\}/g)]
          .map((m) => Object.fromEntries([...(m[1] ?? '').matchAll(/\[MOVE_POINTS_(\w+)\]\s*=\s*(\d+)/g)].map((x) => [pointNames.indexOf(x[1] ?? ''), Number(x[2])])));
        // sTourneyTreeLineSections: por entrenador y ronda, las casillas que se encienden ([x, y, entrada del tilemap]);
        // las secciones se escriben con macros LINESECTION_*(última casilla) y constantes LINE_* (paleta 6).
        const linePal = 6 << 12;
        const lineTiles = new Map([...dc.matchAll(/#define\s+(LINE_\w+)\s+\(LINE_PAL\s*\|\s*(0x[0-9A-Fa-f]+)\)/g)].map((m) => [m[1] ?? '', linePal | Number(m[2])]));
        const macros = new Map<string, { param: string | null; body: string }>();
        for (const m of dc.matchAll(/#define\s+(LINESECTION_\w+)(?:\((\w+)\))?[ \t]*((?:[^\n]*\\\r?\n)*[^\n]*)/g)) macros.set(m[1] ?? '', { param: m[2] ?? null, body: (m[3] ?? '').replace(/\\\r?\n/g, '\n') });
        const entries = (text: string, arg: string | null = null): number[][] => {
          const out: number[][] = [];
          for (const m of text.matchAll(/(LINESECTION_\w+)(?:\((\w+)\))?|\{\s*\.tile\s*=\s*(\w+),\s*\.y\s*=\s*(\d+),\s*\.x\s*=\s*(\d+)\s*\}/g)) {
            if (m[1]) {
              const mac = macros.get(m[1]);
              if (mac) out.push(...entries(mac.body, m[2] ?? null));
              continue;
            }
            let tile = m[3] ?? '';
            if (arg && tile === 'lastTile') tile = arg;
            out.push([Number(m[5]), Number(m[4]), lineTiles.get(tile) ?? 0]);
          }
          return out;
        };
        const sections: Record<string, number[][]> = {};
        for (const m of dc.matchAll(/static const struct TourneyTreeLineSection (\w+)\[\]\s*=\s*\{([\s\S]*?)\n\};/g)) sections[m[1] ?? ''] = entries(m[2] ?? '');
        const lineTable = [...(/sTourneyTreeLineSections\[[^\]]*\]\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n\};/.exec(dc)?.[1] ?? '').matchAll(/\{([^{}]*)\}/g)]
          .map((m) => (m[1] ?? '').split(',').map((v) => v.trim()).filter(Boolean).map((name) => sections[name] ?? []));
        return {
          functions: Object.fromEntries([...h.matchAll(/#define\s+BATTLE_DOME_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
          data: Object.fromEntries([...h.matchAll(/#define\s+DOME_DATA_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
          playerWon: Number(/#define DOME_PLAYER_WON_MATCH\s+(\d+)/.exec(h)?.[1] ?? 1),
          playerRetired: Number(/#define DOME_PLAYER_RETIRED\s+(\d+)/.exec(h)?.[1] ?? 9),
          idToOpponentId: nums('sIdToOpponentId'),
          treeOpponentIds: flat('sTourneyTreeTrainerOpponentIds'),
          treeTrainerIds: flat('sTourneyTreeTrainerIds2'),
          pairedTrainerIds: flat('sTournamentIdToPairedTrainerIds'),
          lastMatchCardNum: flat('sLastMatchCardNum'),
          trainerRoundToLastMatchCard: nums('sTrainerAndRoundToLastMatchCardNum'),
          competitorRangeByMatch: nums('sCompetitorRangeByMatch'),
          namePositions: nums('sTrainerNamePositions'),
          pokeballCoords: nums('sTourneyTreePokeballCoords'),
          lineSections: lineTable,
          styleThresholds: thresholds,
          statTextOffsets: [0, 5, 9, 12, 14],
          // gTrainerClasses[gFacilityClassToTrainerClass[FACILITY_CLASS_BRENDAN]]: la clase del jugador en su ficha.
          playerClass: (() => {
            const cls = /\[FACILITY_CLASS_BRENDAN\]\s*=\s*(TRAINER_CLASS_\w+)/.exec(source.read('src/data/pokemon/trainer_class_lookups.h'))?.[1] ?? '';
            return new RegExp(String.raw`\[${cls}\]\s*=\s*\{\s*_\("([^"]*)"\)`).exec(source.read('src/battle_main.c'))?.[1] ?? '';
          })(),
          texts: { twoGood: 0, oneGood: 15, twoBad: 21, oneBad: 36, balanced: 42 },
        };
      })(),
      // El Aprendiz (apprentice.c).
      apprentice: readApprentice(source, camel, easyChatWordId(source)),
      // Los salones (field_specials.c): el maníaco, el jugador de apuestas y la niña de las naturalezas.
      lounges: readLounges(source),
      // El Salón de Clasificación (frontier_util.c: ShowRankingHallRecordsWindow).
      rankingHall: readRankingHall(source),
      // El Pike Batalla (battle_pike.c, lib/pike.ts).
      pike: readPike(source, camel, easyChatWordId(source), objectEventGfxIds(source.read('include/constants/event_objects.h'))),
      // La Pirámide Batalla (battle_pyramid.c, lib/pyramid.ts).
      pyramid: readPyramid(source, camel),
      tentFunctions: (() => {
        const th = source.read('include/constants/battle_tent.h');
        const tc = source.read('src/battle_tent.c');
        const out: Record<string, { functions: Record<string, number>; rewards: string[] }> = {};
        // Cada Carpa, por la instalación del Frente a la que se parece.
        for (const [tent, name] of [['VERDANTURF', 'palace'], ['FALLARBOR', 'arena'], ['SLATEPORT', 'factory']] as const) {
          const reward = new RegExp(String.raw`s${tent[0]}${tent.slice(1).toLowerCase()}TentRewards\[\]\s*=\s*\{([^}]*)\}`).exec(tc)?.[1] ?? '';
          out[name] = {
            functions: Object.fromEntries([...th.matchAll(new RegExp(String.raw`#define\s+${tent}_TENT_FUNC_(\w+)\s+(\d+)`, 'g'))].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
            rewards: [...reward.matchAll(/ITEM_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase()),
          };
        }
        return out;
      })(),
      towerData: Object.fromEntries([...source.read('include/constants/battle_tower.h').matchAll(/#define\s+TOWER_DATA_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
    };
  };
  return {
    ...commonConfig(tools),
    // ItemUseOutOfBattle_WailmerPail y _Berry: lo que se usa con algo que hay delante.
    itemTargets: [
      { item: 'wailmer_pail', facing: 'BattleFrontier_OutsideEast_EventScript_Sudowoodo', script: 'BattleFrontier_OutsideEast_EventScript_WaterSudowoodo' },
      { item: 'wailmer_pail', facing: 'BerryTreeScript', soil: 'growing', script: 'BerryTree_EventScript_ItemUseWailmerPail' },
      { pocket: 'berries', facing: 'BerryTreeScript', soil: 'empty', script: 'BerryTree_EventScript_ItemUsePlantBerry', consume: true },
    ],
    rareFishing: rareFishing(source),
    rematch: {
      ...rematchConfig(source),
      // GetGameProgressFlags (vs_seeker.c) y IsValidLocationForVsSeeker (item_use.c).
      progressFlags: [...(/gameProgressFlags\[\]\s*=\s*\{([^}]*)\}/.exec(source.read('src/vs_seeker.c'))?.[1] ?? '').matchAll(/FLAG_\w+/g)].map((m) => m[0]),
      seekerMaps: [...(/validIndoorLocations\[\]\s*=\s*\{([\s\S]*?)\n {4}\};/.exec(source.read('src/item_use.c'))?.[1] ?? '').matchAll(/MAP_GROUP\((MAP_\w+)\)/g)].flatMap((m) => indexMapIds(source.root).get(m[1] ?? '') ?? []),
    },
    rockSmash: rockSmashConfig(source),
    // Gabby y Ty (GetGabbyAndTyLocalIds de tv.c y EASY_CHAT_TYPE_GABBY_AND_TY).
    interviewers: {
      localIds: Object.fromEntries([...(/void GetGabbyAndTyLocalIds\(void\)\s*\{([\s\S]*?)\n\}/.exec(source.read('src/tv.c'))?.[1] ?? '').matchAll(/case (\d+):\s*gSpecialVar_0x8004 = (LOCALID_\w+);\s*gSpecialVar_0x8005 = (LOCALID_\w+);/g)].map((m) => [m[1] ?? '', [m[2] ?? '', m[3] ?? ''] as const])),
      easyChatType: Number(/#define\s+EASY_CHAT_TYPE_GABBY_AND_TY\s+(\d+)/.exec(source.read('include/constants/easy_chat.h'))?.[1] ?? 10),
    },
    // Teleférico (CableCarWarp de field_specials.c): VAR_0x8004 = 0 sube al Monte Cenizo; si no, baja a la Ruta 112.
    // CableCarWarp: el id de mapa (nombre de carpeta), como los warps de los scripts.
    // Bases secretas (secret_base.c y fldeff_misc.c).
    secretBases: (() => {
      const ids = indexMapIds(source.root);
      const secretBaseC = source.read('src/secret_base.c');
      // sSecretBaseEntrancePositions: mapa, warp de llegada y casilla delante del PC de cada grupo (en su orden).
      const block = /sSecretBaseEntrancePositions\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/.exec(secretBaseC)?.[1] ?? '';
      const groups = [...block.matchAll(/MAP_NUM\((MAP_\w+)\)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)].map((m) => ({
        map: ids.get(m[1] ?? '') ?? (m[1] ?? ''),
        warpId: Number(m[2]),
        pcX: Number(m[3]),
        pcY: Number(m[4]),
      }));
      // sSecretBaseEntranceMetatiles con el tipo de base de cada entrada (GetSecretBaseTypeInFrontOfPlayer).
      const types: Record<string, number> = Object.fromEntries([...source.read('include/constants/secret_bases.h').matchAll(/#define\s+(SECRET_BASE_(?:RED|BROWN|BLUE|YELLOW)_CAVE|SECRET_BASE_TREE|SECRET_BASE_SHRUB)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
      const entrances = [
        { closed: 'General_SecretBase_TreeLeft', open: 'General_SecretBase_VineLeft', type: 'SECRET_BASE_TREE' },
        { closed: 'General_SecretBase_TreeRight', open: 'General_SecretBase_VineRight', type: 'SECRET_BASE_TREE', flipX: true },
        { closed: 'General_RedCaveIndent', open: 'General_RedCaveOpen', type: 'SECRET_BASE_RED_CAVE' },
        { closed: 'General_YellowCaveIndent', open: 'General_YellowCaveOpen', type: 'SECRET_BASE_YELLOW_CAVE' },
        { closed: 'General_BlueCaveIndent', open: 'General_BlueCaveOpen', type: 'SECRET_BASE_BLUE_CAVE' },
        { closed: 'Fallarbor_BrownCaveIndent', open: 'Fallarbor_BrownCaveOpen', type: 'SECRET_BASE_BROWN_CAVE' },
        { closed: 'Fortree_SecretBase_Shrub', open: 'Fortree_SecretBase_ShrubOpen', type: 'SECRET_BASE_SHRUB' },
      ].map((e) => ({ closed: metatile(`METATILE_${e.closed}`), open: metatile(`METATILE_${e.open}`), type: types[e.type] ?? 0, ...(e.flipX ? { flipX: true } : {}) }));
      const cave = 'SecretBase_EventScript_CaveUseSecretPower';
      const decorationFlags = [...source.read('include/constants/flags.h').matchAll(/#define\s+(FLAG_DECORATION_\d+)\s/g)].map((m) => m[1] ?? '');
      const num = (name: string): number => Number(new RegExp(`#define\\s+${name}\\s+(\\d+)`).exec(source.read('include/constants/global.h'))?.[1] ?? 0);
      return {
        groups,
        entrances,
        metatiles: { pc: metatile('METATILE_SecretBase_PC'), pcOn: metatile('METATILE_SecretBase_PC_On'), registerPc: metatile('METATILE_SecretBase_RegisterPC'), ground: metatile('METATILE_SecretBase_Ground') },
        maxDecorations: num('DECOR_MAX_SECRET_BASE'),
        maxRoomDecorations: num('DECOR_MAX_PLAYERS_HOUSE'),
        scripts: {
          checkEntrance: 'SecretBase_EventScript_CheckEntrance',
          enter: 'SecretBase_EventScript_Enter',
          // DecorationMenuAction_Cancel: al cerrar el menú de adornos se vuelve al menú del PC.
          pcCancel: 'SecretBase_EventScript_PCCancel',
          // FieldCallback_SecretBaseCave / Tree / Shrub, por tipo de base.
          useSecretPower: {
            [types['SECRET_BASE_RED_CAVE'] ?? 1]: cave, [types['SECRET_BASE_BROWN_CAVE'] ?? 2]: cave, [types['SECRET_BASE_BLUE_CAVE'] ?? 3]: cave,
            [types['SECRET_BASE_YELLOW_CAVE'] ?? 4]: cave, [types['SECRET_BASE_TREE'] ?? 5]: 'SecretBase_EventScript_TreeUseSecretPower',
            [types['SECRET_BASE_SHRUB'] ?? 6]: 'SecretBase_EventScript_ShrubUseSecretPower',
          },
        },
        initializedVar: 'VAR_SECRET_BASE_INITIALIZED',
        decorationFlags,
        // SpriteCB_*EntranceInit/Open: sonido, fotograma en que se abre la entrada y duración (40).
        fieldEffects: {
          FLDEFF_USE_SECRET_POWER_CAVE: { sprite: 'secret_power_cave', sound: 'se_m_rock_throw', toggleAt: 20, duration: 40 },
          FLDEFF_USE_SECRET_POWER_TREE: { sprite: 'secret_power_tree', sound: 'se_m_scratch', toggleAt: 40, duration: 40 },
          FLDEFF_USE_SECRET_POWER_SHRUB: { sprite: 'secret_power_shrub', sound: 'se_m_poison_powder', toggleAt: 20, duration: 40 },
        },
        // Lo que hacen los adornos (fldeff_misc.c, SecretBasePerStepCallback, field_player_avatar.c).
        decorationEffects: {
          // PopSecretBaseBalloon: el metatile pasa a +1, +2 y +3 cada 7 fotogramas; el sonido, al pasar a +2.
          balloons: {
            [metatile('METATILE_SecretBase_RedBalloon')]: 'se_balloon_red',
            [metatile('METATILE_SecretBase_BlueBalloon')]: 'se_balloon_blue',
            [metatile('METATILE_SecretBase_YellowBalloon')]: 'se_balloon_yellow',
            [metatile('METATILE_SecretBase_MudBall')]: 'se_mud_ball',
          },
          // ShatterSecretBaseBreakableDoor: se abre al pisarla (hacia abajo enseguida, hacia arriba a los 8 fotogramas).
          breakableDoor: { bottomOpen: metatile('METATILE_SecretBase_BreakableDoor_BottomOpen'), topOpen: metatile('METATILE_SecretBase_BreakableDoor_TopOpen'), sound: 'se_breakable_door' },
          // PlaySecretBaseMusicNoteMatSound: la nota de cada alfombra a los 8 fotogramas.
          noteMats: {
            [metatile('METATILE_SecretBase_NoteMat_C_Low')]: 'se_note_c', [metatile('METATILE_SecretBase_NoteMat_D')]: 'se_note_d',
            [metatile('METATILE_SecretBase_NoteMat_E')]: 'se_note_e', [metatile('METATILE_SecretBase_NoteMat_F')]: 'se_note_f',
            [metatile('METATILE_SecretBase_NoteMat_G')]: 'se_note_g', [metatile('METATILE_SecretBase_NoteMat_A')]: 'se_note_a',
            [metatile('METATILE_SecretBase_NoteMat_B')]: 'se_note_b', [metatile('METATILE_SecretBase_NoteMat_C_High')]: 'se_note_c_high',
          },
          // DoSecretBaseGlitterMatSparkle: el destello con su sonido a los 8 fotogramas.
          glitterMat: { fieldEffect: 'sparkle', sound: 'se_m_heal_bell', soundAt: 8 },
          // DoPlayerMatJump (dos saltos en el sitio) y DoPlayerMatSpin (gira y retrocede).
          jumpMat: { sound: 'se_ledge', jumps: 2 },
          spinMat: { sound: 'se_warp_in' },
          // FldEff_SandPillar: la columna de arena delante del jugador; al empezar rompe la parte de arriba y deja suelo
          // en la base; 18 fotogramas después, la base rota.
          sandPillar: {
            trigger: 'FLDEFF_SAND_PILLAR',
            fieldEffect: 'sand_pillar',
            sound: 'se_m_rock_throw',
            topWall: metatile('METATILE_SecretBase_SandOrnament_TopWall'),
            wallTopMid: metatile('METATILE_SecretBase_Wall_TopMid'),
            brokenTop: metatile('METATILE_SecretBase_SandOrnament_BrokenTop'),
            ground: metatile('METATILE_SecretBase_Ground'),
            brokenBase: metatile('METATILE_SecretBase_SandOrnament_BrokenBase'),
            breakBaseAfter: 18,
          },
          // InteractWithShieldOrTVDecoration: VAR_RESULT y, en los escudos, los puntos y el metal.
          shieldsAndTvs: {
            [metatile('METATILE_SecretBase_GoldShield_Base1')]: { result: 0, number: 100, text: 'gText_Gold' },
            [metatile('METATILE_SecretBase_SilverShield_Base1')]: { result: 0, number: 50, text: 'gText_Silver' },
            [metatile('METATILE_SecretBase_TV')]: { result: 1 },
            [metatile('METATILE_SecretBase_RoundTV')]: { result: 2 },
            [metatile('METATILE_SecretBase_CuteTV')]: { result: 3 },
          },
        },
      };
    })(),
    // Casillas con script que el motor no trae (GetInteractedMetatileScript de field_control_avatar.c).
    behaviorScripts: {
      secret_base_pc: { script: 'SecretBase_EventScript_PC' },
      // Comedero de Pokécubos de la Zona Safari (MB_POKEBLOCK_FEEDER).
      pokeblock_feeder: { script: 'EventScript_PokeBlockFeeder' },
      secret_base_sand_ornament: { script: 'SecretBase_EventScript_SandOrnament' },
      secret_base_tv_shield: { script: 'SecretBase_EventScript_ShieldOrToyTV' },
    },
    cableCar: (() => {
      const ids = indexMapIds(source.root);
      const id = (c: string): string => ids.get(c) ?? c;
      return { up: { map: id('MAP_MT_CHIMNEY_CABLE_CAR_STATION'), x: 6, y: 4 }, down: { map: id('MAP_ROUTE112_CABLE_CAR_STATION'), x: 6, y: 4 } };
    })(),
    // BATTLE_TYPE_FIRST_BATTLE (battle_controllers.c): CreateWildMon(SPECIES_ZIGZAGOON, 2).
    starterBattle: { species: 'SPECIES_ZIGZAGOON', level: 2 },
    // transferredSpecies: VAR_TEMP_TRANSFERRED_SPECIES es alias de VAR_TEMP_1 (vars.h) y los scripts se exportan con la de verdad.
    vars: { starterMon: 'VAR_STARTER_MON', pcBoxToSendMon: 'VAR_PC_BOX_TO_SEND_MON', transferredSpecies: 'VAR_TEMP_1' },
    audio: {
      wildBattle: 'mus_vs_wild',
      // BattleSetup_StartLegendaryBattle (battle_setup.c).
      legendaryBattle: {
        bySpecies: {
          groudon: 'mus_vs_kyogre_groudon', groudon_primal: 'mus_vs_kyogre_groudon', kyogre: 'mus_vs_kyogre_groudon', kyogre_primal: 'mus_vs_kyogre_groudon',
          rayquaza: 'mus_vs_rayquaza', rayquaza_mega: 'mus_vs_rayquaza',
          mew: 'mus_vs_mew',
          deoxys: 'mus_rg_vs_deoxys', deoxys_attack: 'mus_rg_vs_deoxys', deoxys_defense: 'mus_rg_vs_deoxys', deoxys_speed: 'mus_rg_vs_deoxys',
        },
        default: 'mus_rg_vs_legend',
      },
      wildVictory: 'mus_victory_wild',
      trainerVictory: 'mus_victory_trainer',
      caught: 'mus_caught',
      caughtIntro: 'mus_rg_caught_intro',
      obtainItem: 'mus_obtain_item',
      heal: 'mus_heal',
      shop: 'se_shop',
      // evolution_scene.c: MUS_EVOLUTION_INTRO y MUS_EVOLUTION durante la escena, MUS_EVOLVED al terminar, MUS_LEVEL_UP al aprender.
      evolutionIntro: 'mus_evolution_intro',
      evolution: 'mus_evolution',
      evolved: 'mus_evolved',
      levelUp: 'mus_level_up',
    },
    // El rival es May si el jugador es chico, Brendan si es chica.
    rivalName: { male: 'MAY', female: 'BRENDAN' },
    // DoWhiteOut sin lugar de curación guardado: la habitación del jugador.
    playerHome: { male: 'HEAL_LOCATION_LITTLEROOT_TOWN_BRENDANS_HOUSE_2F', female: 'HEAL_LOCATION_LITTLEROOT_TOWN_MAYS_HOUSE_2F' },
    eventTickets: eventTickets(source),
    specialEvents: specialEvents(source),
    // El cuentacuentos de Malvalona pregunta con un `yesnobox` que va detrás de su texto.
    askAfterText: true,
    storageName: { default: "SOMEONE'S PC", alternatives: [{ flag: 'FLAG_SYS_PC_LANETTE', name: "LANETTE'S PC" }] },
    // CountPlayerTrainerStars: Salón de la Fama (aquí, juego terminado); los cuadros del museo y los
    // símbolos del Frente Batalla se añaden con los concursos (FASE 20) y el Frente Batalla (FASE 23).
    trainerCard: { starFlags: ['FLAG_SYS_GAME_CLEAR'] },
    playerPics: { male: 'trainers/brendan.png', female: 'trainers/may.png' },
    playerGraphics: {
      standing: { male: 'rival_brendan_normal', female: 'rival_may_normal' },
      decorating: { male: 'brendan_decorating', female: 'may_decorating' },
    },
    battleScenes: {
      scenes: { gym: 'gym', magma: 'magma', aqua: 'aqua', sidney: 'sidney', phoebe: 'phoebe', glacia: 'glacia', drake: 'drake', frontier: 'frontier', link: 'frontier' },
      legendaries: ['groudon', 'kyogre', 'rayquaza'],
    },
    // tv.c: CheckForPlayersHouseNews, UpdateTVScreensOnMap, GetMomOrDadStringForTVMessage.
    tv: {
      showKinds: Object.fromEntries([...source.read('include/constants/tv.h').matchAll(/#define\s+TVSHOW_(\w+)\s+(\d+)/g)].map((m) => [m[2] ?? '', (m[1] ?? '').toLowerCase()])),
      interviewEasyChat: {
        interview: Number(/#define\s+EASY_CHAT_TYPE_INTERVIEW\s+(\d+)/.exec(source.read('include/constants/easy_chat.h'))?.[1] ?? 5),
        fanClub: Number(/#define\s+EASY_CHAT_TYPE_FAN_CLUB\s+(\d+)/.exec(source.read('include/constants/easy_chat.h'))?.[1] ?? 7),
        contest: Number(/#define\s+EASY_CHAT_TYPE_CONTEST_INTERVIEW\s+(\d+)/.exec(source.read('include/constants/easy_chat.h'))?.[1] ?? 11),
        tower: Number(/#define\s+EASY_CHAT_TYPE_BATTLE_TOWER_INTERVIEW\s+(\d+)/.exec(source.read('include/constants/easy_chat.h'))?.[1] ?? 12),
      },
      playersHouse: { male: 'LittlerootTown_BrendansHouse_1F', female: 'LittlerootTown_MaysHouse_1F' },
      latiFlag: 'FLAG_SYS_TV_LATIAS_LATIOS',
      movieFlag: 'FLAG_SYS_TV_HOME',
      startFlag: 'FLAG_SYS_TV_START',
      watchFlag: 'FLAG_SYS_TV_WATCH',
      momOrDadVar: 'VAR_TEMP_3',
      houseNews: { none: tvConst('PLAYERS_HOUSE_TV_NONE'), lati: tvConst('PLAYERS_HOUSE_TV_LATI'), movie: tvConst('PLAYERS_HOUSE_TV_MOVIE') },
      screenOn: metatile('METATILE_Building_TV_On'),
      screenOff: metatile('METATILE_Building_TV_Off'),
      mom: 'MOM',
      dad: 'DAD',
      // sPokeOutbreakSpeciesList (mass_outbreak.c).
      outbreaks: [...(/sPokeOutbreakSpeciesList\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n\};/.exec(source.read('src/mass_outbreak.c'))?.[1] ?? '').matchAll(/\[OUTBREAK_ID_\w+\]\s*=\s*\{([\s\S]*?)\}\s*,?\s*(?=\[|$)/g)].map((m) => {
        const body = m[1] ?? '';
        const field = (name: string): string => new RegExp(String.raw`\.${name}\s*=\s*([^,\n]+)`).exec(body)?.[1]?.trim() ?? '';
        return {
          species: field('species').replace(/^SPECIES_/, '').toLowerCase(),
          moves: [...(/\.moves\s*=\s*\{([^}]*)\}/.exec(body)?.[1] ?? '').matchAll(/MOVE_(\w+)/g)].map((mv) => (mv[1] ?? '').toLowerCase()),
          level: Number(field('level')),
          probability: Number(field('probability')),
          duration: Number(field('duration')),
          mapId: mapFolders.get(field('location')) ?? '',
        };
      }),
      // POKENEWS_* (include/constants/tv.h) y ShouldApplyPokeNewsEffect (tv.c).
      pokeNews: {
        kinds: tvConst('NUM_POKENEWS_TYPES'),
        countdown: tvConst('POKENEWS_COUNTDOWN'),
        // ShouldApplyPokeNewsEffect: la de Slateport, solo hablando con el gurú de la energía; la de Lilycove, en la azotea.
        sale: tvConst('POKENEWS_SLATEPORT'),
        places: [
          { kind: tvConst('POKENEWS_SLATEPORT'), mapId: mapFolders.get('MAP_SLATEPORT_CITY') ?? '', localIdName: 'LOCALID_SLATEPORT_ENERGY_GURU' },
          { kind: tvConst('POKENEWS_LILYCOVE'), mapId: mapFolders.get('MAP_LILYCOVE_CITY_DEPARTMENT_STORE_ROOFTOP') ?? '' },
        ],
        gameCorner: tvConst('POKENEWS_GAME_CORNER'),
        gameClearFlag: 'FLAG_SYS_GAME_CLEAR',
      },
    },
    // Bicis: objetos (secondaryId MACH_BIKE/ACRO_BIKE) y el reto del Camino Bici (field_specials.c).
    bikes: {
      items: { mach: 'mach_bike', acro: 'acro_bike' },
      cyclingRoad: {
        stateVar: 'VAR_CYCLING_CHALLENGE_STATE',
        recordTimeLow: 'VAR_CYCLING_ROAD_RECORD_TIME_L',
        recordTimeHigh: 'VAR_CYCLING_ROAD_RECORD_TIME_H',
        recordCollisions: 'VAR_CYCLING_ROAD_RECORD_COLLISIONS',
        northEntrance: 'Route110_SeasideCyclingRoadNorthEntrance',
        texts: {
          times: cText(fieldSpecials, 'sText_SpaceTimes'),
          timesMax: cText(fieldSpecials, 'sText_99TimesPlus'),
          seconds: cText(fieldSpecials, 'sText_SpaceSeconds'),
          minuteMax: cText(fieldSpecials, 'sText_1MinutePlus'),
        },
      },
    },
    rotatingNpc: mauvilleOldMan(source),
    // IsEasyChatGroupUnlocked (easy_chat.c) y la frase de moda de Dewford (dewford_trend.c).
    easyChat: {
      groupFlags: { trendy_saying: 'FLAG_UNLOCKED_TRENDY_SAYINGS', events: 'FLAG_SYS_GAME_CLEAR', move_1: 'FLAG_SYS_GAME_CLEAR', move_2: 'FLAG_SYS_GAME_CLEAR' },
      seenGroups: ['pokemon', 'pokemon_national'],
      nationalGroup: 'pokemon_national',
      trendyGroup: 'trendy_saying',
      profileFlag: 'FLAG_SYS_CHAT_USED',
      // EASY_CHAT_TYPE_* (include/constants/easy_chat.h): las pantallas que guardan algo del jugador.
      types: (() => {
        const ec = source.read('include/constants/easy_chat.h');
        const t = (name: string): number => Number(new RegExp(String.raw`#define\s+EASY_CHAT_TYPE_${name}\s+(\d+)`).exec(ec)?.[1] ?? -1);
        return { profile: t('PROFILE'), trendyPhrase: t('TRENDY_PHRASE'), questionnaire: t('QUESTIONNAIRE'), apprentice: t('APPRENTICE') };
      })(),
      trendyPhrase: {
        // Qué hace cada special de los scripts de Esmeralda con la frase de moda.
        specials: {
          BufferTrendyPhraseString: 'buffer_phrase',
          IsTrendyPhraseBoring: 'is_boring',
          GetDewfordHallPaintingNameIndex: 'phrase_variant',
          BufferDeepLinkPhrase: 'random_word',
        },
        firstChangeFlag: 'FLAG_SYS_CHANGED_DEWFORD_TREND',
        mixRecordFlag: 'FLAG_SYS_MIX_RECORD',
        firstGroup: 'conditions',
        secondGroups: ['lifestyle', 'hobbies'],
        randomWordGroups: ['hobbies', 'lifestyle'],
      },
    },
    region: 'REGION_HOENN',
    // EnableNationalPokedex (pokedex.c) activa FLAG_SYS_NATIONAL_DEX.
    pokedex: { regionalName: 'HOENN', regionalSize: tools.dex?.regionalSize ?? 0, nationalSize: tools.dex?.nationalSize ?? 0, nationalFlag: 'FLAG_SYS_NATIONAL_DEX' },
    fanClub: {
      counterVar: 'VAR_FANCLUB_FAN_COUNTER',
      timerVar: 'VAR_FANCLUB_LOSE_FAN_TIMER',
      firstMemberBit: 8,
      members: 8,
      trainerNames: ['sText_Wallace', 'sText_Wallace', 'sText_Winona', 'sText_Steven', 'sText_Wallace', 'sText_Phoebe', 'sText_Glacia', 'sText_Wallace'].map((s) => `field_specials.${s}`),
      // PlayerLoseRandomTrainerFan: el orden en que se pierden los fans.
      loseOrder: [0, 5, 6, 3, 2, 4, 7, 1],
      // UpdateTrainerFanClubGameClear: FANCLUB_GOT_FIRST_FANS (bit 7), SetInitialFansOfPlayer (miembros 6, 1 y 3), los
      // FlagClear de la función y VAR_LILYCOVE_FAN_CLUB_STATE = 1.
      gameClear: {
        gotFirstFansBit: 7,
        initialFans: [5, 0, 2],
        clearFlags: [...(/void UpdateTrainerFanClubGameClear\(void\)\s*\{([\s\S]*?)\n\}/.exec(fieldSpecials)?.[1] ?? '').matchAll(/FlagClear\((FLAG_\w+)\)/g)].map((m) => m[1] ?? ''),
        stateVar: 'VAR_LILYCOVE_FAN_CLUB_STATE',
        state: 1,
      },
      // TryGainNewFanFromCounter: FANCLUB_COUNTER (0x7F), sCounterIncrements (Drake, base, concurso, Torre), el club en
      // el estado 2, hasta 3 fans, y a partir de 20.
      counter: { mask: 0x7f, increments: [2, 1, 2, 1], stateVar: 'VAR_LILYCOVE_FAN_CLUB_STATE', state: 2, maxFans: 3, threshold: 20 },
    },
    // La Colina Entrenador (trainer_hill.c, include/constants/trainer_hill.h): los pisos en orden, la entrada y la
    // azotea, TRAINER_HILL_FUNC_* (en camelCase), los TRAINER_HILL_PLAYER_STATUS_*, HILL_MODE_EXPERT, la IA de los
    // combates de instalación (AI_FLAG_CHECK_BAD_MOVE | CHECK_VIABILITY | TRY_TO_FAINT), su música (GetBattleBGM:
    // como un TRAINER_CLASS_EXPERT) y los textos del tablón (PrintOnTrainerHillRecordsWindow).
    trainerHill: (() => {
      const c = source.read('include/constants/trainer_hill.h');
      const n = (name: string, fallback: number): number => Number(new RegExp(String.raw`#define\s+${name}\s+(\d+)\b`).exec(c)?.[1] ?? fallback);
      const camel = (s: string): string => s.toLowerCase().replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
      const functions = Object.fromEntries([...c.matchAll(/#define\s+TRAINER_HILL_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])) as NonNullable<GameConfig['trainerHill']>['functions'];
      return {
        activeVar: 'VAR_TRAINER_HILL_IS_ACTIVE',
        floorMaps: ['1F', '2F', '3F', '4F'].map((f) => mapFolders.get(`MAP_TRAINER_HILL_${f}`) ?? ''),
        entranceMap: mapFolders.get('MAP_TRAINER_HILL_ENTRANCE') ?? '',
        roofMap: mapFolders.get('MAP_TRAINER_HILL_ROOF') ?? '',
        battleScript: 'TrainerHill_EventScript_TrainerBattle',
        gameClearFlag: 'FLAG_SYS_GAME_CLEAR',
        aiFlags: ['check_bad_move', 'check_viability', 'try_to_faint'],
        battleMusic: 'mus_vs_trainer',
        expertMode: n('HILL_MODE_EXPERT', 3),
        statusLost: n('TRAINER_HILL_PLAYER_STATUS_LOST', 0),
        statusNormal: n('TRAINER_HILL_PLAYER_STATUS_NORMAL', 2),
        functions,
        records: {
          title: 'gText_TimeBoard',
          cleared: 'gText_TimeCleared',
          time: 'gText_XMinYDotZSec',
          modes: ['gText_NormalTagMatch', 'gText_VarietyTagMatch', 'gText_UniqueTagMatch', 'gText_ExpertTagMatch'],
        },
      };
    })(),
    // frontier_get: FRONTIER_DATA_BATTLE_OUTCOME (include/constants/frontier_util.h).
    frontier: {
      battleOutcomeData: Number(/#define\s+FRONTIER_DATA_BATTLE_OUTCOME\s+(\d+)/.exec(source.read('include/constants/frontier_util.h'))?.[1] ?? 5),
      functions: Object.fromEntries([...source.read('include/constants/frontier_util.h').matchAll(/#define\s+FRONTIER_UTIL_FUNC_(\w+)\s+(\d+)/g)]
        .map((m) => [(m[1] ?? '').toLowerCase().replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase()), Number(m[2])])),
      ...frontierConfig(),
    },
    // El tiempo anormal (field_specials.c): sAbnormalWeatherMapNumbers (ruta de cada ABNORMAL_WEATHER_* desde 1),
    // TERRA/MARINE_CAVE_LOCATIONS(_START) de weather.h, más de 999 pasos y dónde se espera a salir (las cuevas Terra y
    // Marina y el fondo marino de sus rutas, AbnormalWeatherHasExpired).
    abnormalWeather: (() => {
      const fs = source.read('src/field_specials.c');
      const body = /bool32 GetAbnormalWeatherMapNameAndType\(void\)\s*\{([\s\S]*?)\n\}/.exec(fs)?.[1] ?? '';
      const maps = [...body.matchAll(/MAP_NUM\((MAP_\w+)\)/g)].map((m) => mapFolders.get(m[1] ?? '') ?? '');
      const w = source.read('include/constants/weather.h');
      const num = (name: string, fallback: number): number => Number(new RegExp(String.raw`#define ${name}\s+(\d+)\b`).exec(w)?.[1] ?? fallback);
      const expired = /bool8 AbnormalWeatherHasExpired\(void\)\s*\{([\s\S]*?)\n\}/.exec(fs)?.[1] ?? '';
      const keepMaps = [...expired.matchAll(/case MAP_NUM\((MAP_\w+)\):/g)].map((m) => mapFolders.get(m[1] ?? '') ?? '').filter(Boolean);
      return {
        maps,
        marineStart: num('MARINE_CAVE_LOCATIONS_START', 9),
        terraCount: num('TERRA_CAVE_LOCATIONS', 8),
        marineCount: num('MARINE_CAVE_LOCATIONS', 8),
        locationVar: 'VAR_ABNORMAL_WEATHER_LOCATION',
        stepVar: 'VAR_ABNORMAL_WEATHER_STEP_COUNTER',
        shouldEndVar: 'VAR_SHOULD_END_ABNORMAL_WEATHER',
        defeatedKyogreFlag: 'FLAG_DEFEATED_KYOGRE',
        defeatedGroudonFlag: 'FLAG_DEFEATED_GROUDON',
        maxSteps: 999,
        keepMaps,
        endScript: 'AbnormalWeather_EventScript_EndEventAndCleanup_1',
      };
    })(),
    // Los errantes (roamer.c): InitRoamer (Latias si VAR_0x8004 = 0, Latios si no, nivel 40), sRoamerLocations (los
    // juegos de rutas; MAP_UNDEFINED son huecos), 1/4 de salir en un encuentro, 1/16 de saltar a otro juego y ROAMER_COUNT.
    roamers: (() => {
      const src = source.read('src/roamer.c');
      const body = /sRoamerLocations\[\]\[6\]\s*=\s*\{([\s\S]*?)\n\};/.exec(src)?.[1] ?? '';
      const locationSets = [...body.matchAll(/\{([^{}]*)\}/g)]
        .map((m) => [...(m[1] ?? '').matchAll(/MAP_NUM\((MAP_\w+)\)/g)].map((x) => mapFolders.get(x[1] ?? '') ?? '').filter(Boolean))
        .filter((set) => set.length > 0);
      const init = /void InitRoamer\(void\)\s*\{([\s\S]*?)\n\}/.exec(src)?.[1] ?? '';
      const adds = [...init.matchAll(/TryAddRoamer\(SPECIES_(\w+),\s*(\d+)\)/g)];
      return {
        candidates: adds.map((m, i) => ({ species: (m[1] ?? '').toLowerCase(), level: Number(m[2]), when: { variable: 'VAR_0x8004', ...(i === 0 ? { is: 0 } : { not: 0 }) } })),
        locationSets,
        encounterOdds: 4,
        otherSetOdds: 16,
        max: Number(/#define ROAMER_COUNT (\d+)/.exec(source.read('include/constants/global.h'))?.[1] ?? 1),
      };
    })(),
    // El S.S. Tidal (field_specials.c, field_special_scene.c): FLAG_SYS_CRUISE_MODE, VAR_CRUISE_STEP_COUNT hasta
    // SS_TIDAL_MAX_STEPS y SSTidalCorridor_EventScript_ReachedStepCount; el ojo de buey con los tramos de
    // GetSSTidalLocation (y = 20) y el barco en (112, 80) mirando al este al salir de Slateport.
    cruise: (() => {
      const fs = source.read('include/constants/field_specials.h');
      const state = new Map(source.enumValues(fs, 'SS_TIDAL_BOARD_SLATEPORT'));
      const v = (name: string): number => Number(state.get(name) ?? 0);
      return {
        flag: 'FLAG_SYS_CRUISE_MODE',
        stepVar: 'VAR_CRUISE_STEP_COUNT',
        maxSteps: Number(/#define SS_TIDAL_MAX_STEPS (\d+)/.exec(fs)?.[1] ?? 205),
        reachedScript: 'SSTidalCorridor_EventScript_ReachedStepCount',
        stateVar: 'VAR_SS_TIDAL_STATE',
        porthole: {
          flags: ['FLAG_DONT_TRANSITION_MUSIC', 'FLAG_HIDE_MAP_NAME_POPUP'],
          y: 20,
          ship: 'ss_tidal',
          screen: [112, 80] as const,
          routes: {
            [String(v('SS_TIDAL_DEPART_SLATEPORT'))]: {
              facing: 'right' as const, exitState: v('SS_TIDAL_EXIT_CURRENTS_RIGHT'),
              segments: [{ until: 60, mapId: 'Route134', base: 19, sign: 1 as const }, { until: 140, mapId: 'Route133', base: -60, sign: 1 as const }, { until: 9999, mapId: 'Route132', base: -140, sign: 1 as const }],
            },
            [String(v('SS_TIDAL_HALFWAY_SLATEPORT'))]: {
              facing: 'left' as const, exitState: v('SS_TIDAL_EXIT_CURRENTS_LEFT'),
              segments: [{ until: 66, mapId: 'Route132', base: 65, sign: -1 as const }, { until: 146, mapId: 'Route133', base: 145, sign: -1 as const }, { until: 9999, mapId: 'Route134', base: 224, sign: -1 as const }],
            },
          },
        },
      };
    })(),
    // SetContinueGameWarpToHealLocation (el cuarto del jugador) y la música de CB2_DoHallOfFameScreen.
    gameClear: {
      ...gameClearConfig(tools),
      continueAt: { male: 'HEAL_LOCATION_LITTLEROOT_TOWN_BRENDANS_HOUSE_2F', female: 'HEAL_LOCATION_LITTLEROOT_TOWN_MAYS_HOUSE_2F' },
      music: 'mus_hall_of_fame',
    },
    contest: {
      gameClearFlag: 'FLAG_SYS_GAME_CLEAR',
      playerGfx: ((ids: string[]) => ({ male: ids.indexOf('OBJ_EVENT_GFX_LINK_BRENDAN'), female: ids.indexOf('OBJ_EVENT_GFX_LINK_MAY') }))(objectEventGfxIds(source.read('include/constants/event_objects.h'))),
      rankVar: 'VAR_CONTEST_RANK',
      categoryVar: 'VAR_CONTEST_CATEGORY',
    },
    blender: {
      masterHideFlag: 'FLAG_HIDE_LILYCOVE_CONTEST_HALL_BLEND_MASTER',
      dailyVar: 'VAR_DAILY_BLENDER',
      names: {
        master: 'berry_blender.BLENDER_MASTER',
        mister: 'berry_blender.BLENDER_MISTER',
        groups: { '2': ['berry_blender.BLENDER_DUDE', 'berry_blender.BLENDER_LASSIE'], '3': ['berry_blender.BLENDER_MISS', 'berry_blender.BLENDER_LADDIE', 'berry_blender.BLENDER_LASSIE'] },
      },
    },
    // La dama de Lilycove (lady.c y src/data/lilycove_lady.h): su tipo sale del ID del jugador (% 6 >> 1), sus
    // gráficos, los favores (lo que pide, lo que le gusta y el premio) y las preguntas (palabras, respuesta y premio).
    lady: (() => {
      const data = source.read('src/data/lilycove_lady.h').replace(/\r/g, '');
      const ec = source.read('include/constants/easy_chat.h');
      const groupsEc = new Map([...ec.matchAll(/#define\s+(EC_GROUP_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
      const maskBits = Number(/#define\s+EC_MASK_BITS\s+(\d+)/.exec(ec)?.[1] ?? 9);
      const words = new Map([...ec.matchAll(/#define\s+(EC_WORD_\w+)\s+\(\((EC_GROUP_\w+)\s*<<\s*EC_MASK_BITS\)\s*\|\s*(\d+)\)/g)].map((m) => [m[1] ?? '', ((groupsEc.get(m[2] ?? '') ?? 0) << maskBits) | Number(m[3])]));
      const word = (name: string): number => (name === 'EC_EMPTY_WORD' ? 0xffff : words.get(name) ?? 0xffff);
      const item = (name: string): string => name.replace(/^ITEM_/, '').toLowerCase();
      const gfxIds = objectEventGfxIds(source.read('include/constants/event_objects.h'));
      const gfx = [...(/sLilycoveLadyGfxId\[\]\s*=\s*\{([\s\S]*?)\};/.exec(data)?.[1] ?? '').matchAll(/OBJ_EVENT_GFX_\w+/g)].map((m) => gfxIds.indexOf(m[0]));
      const questionWords = (name: string): number[] => [...(new RegExp(`${name}\\[QUIZ_QUESTION_LEN\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(data)?.[1] ?? '').matchAll(/EC_\w+/g)].map((m) => word(m[0]));
      const quiz = [...(/sQuizLadyQuestions\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(data)?.[1] ?? '').matchAll(/\.question\s*=\s*(\w+),\s*\.answer\s*=\s*(EC_\w+),\s*\.prize\s*=\s*(ITEM_\w+)/g)].map((m) => ({
        question: questionWords(m[1] ?? ''), answer: word(m[2] ?? ''), prize: item(m[3] ?? ''),
      }));
      const accepted = (name: string): string[] => [...(new RegExp(`${name}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(data)?.[1] ?? '').matchAll(/ITEM_\w+/g)].map((m) => m[0]).filter((i) => i !== 'ITEM_NONE').map(item);
      const favors = [...(/sFavorLady\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(data)?.[1] ?? '').matchAll(/\.acceptedItems\s*=\s*(\w+),\s*\.prize\s*=\s*(ITEM_\w+)/g)].map((m, i) => ({
        request: `lady.favor_${i}`, items: accepted(m[1] ?? ''), prize: item(m[2] ?? ''),
      }));
      // sContestLadyValues (por categoría): el gráfico y la especie de su Pokémon, su mote y el nombre de la categoría
      // (lady.contest_mon_<i>, lady.contest_category_<i>) y el del concurso.
      const contest = [...(/sContestLadyValues\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(data)?.[1] ?? '').matchAll(/\.monGfxId\s*=\s*(OBJ_EVENT_GFX_\w+),\s*\.monSpecies\s*=\s*SPECIES_(\w+),[\s\S]*?\.contestName\s*=\s*(\w+)/g)].map((m, i) => ({
        monGfx: gfxIds.indexOf(m[1] ?? ''), species: (m[2] ?? '').toLowerCase(), monName: `lady.contest_mon_${i}`, categoryName: `lady.contest_category_${i}`, contestName: m[3] ?? '',
      }));
      return { gfx, threshold: source.number('LILYCOVE_LADY_GIFT_THRESHOLD') || 5, favors, quiz, contest };
    })(),
    // El ordenador de la lotería (LotteryCornerComputerEffect): parpadea cada 6 fotogramas, 5 veces.
    lotteryComputer: {
      tiles: [
        { x: 11, y: 1, normal: metatile('METATILE_Shop_Laptop1_Normal'), flash: metatile('METATILE_Shop_Laptop1_Flash') },
        { x: 11, y: 2, normal: metatile('METATILE_Shop_Laptop2_Normal'), flash: metatile('METATILE_Shop_Laptop2_Flash') },
      ],
      period: 6,
      flickers: 5,
    },
    // Lotería (lottery_corner.c): GetLotteryNumber = VAR_LOTTERY_RND_H << 16 | VAR_LOTTERY_RND_L; sLotteryPrizes por
    // dígitos acertados (2 a 5).
    lottery: {
      lowVar: 'VAR_LOTTERY_RND_L',
      highVar: 'VAR_LOTTERY_RND_H',
      prizes: [...(/sLotteryPrizes\[\]\s*=\s*\{([^}]*)\}/.exec(source.read('src/lottery_corner.c'))?.[1] ?? '').matchAll(/ITEM_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase()),
    },
    // Puertas giratorias (rotating_gate.c): los puzles de cada mapa y las tablas de brazos y giros.
    rotatingGates: (() => {
      const src = source.read('src/rotating_gate.c');
      const enumNames = (re: RegExp): string[] => [...(re.exec(src)?.[0] ?? '').matchAll(/\b(GATE_SHAPE_\w+|GATE_ORIENTATION_\w+)\b/g)].map((m) => m[1] ?? '');
      const shapes = enumNames(/enum\s*\{[^}]*GATE_SHAPE_L1[\s\S]*?\};/);
      const ids = indexMapIds(source.root);
      const puzzles: Record<string, { x: number; y: number; shape: number; orientation: number }[]> = {};
      for (const [table, mapConst] of [['sRotatingGate_FortreePuzzleConfig', 'MAP_FORTREE_CITY_GYM'], ['sRotatingGate_TrickHousePuzzleConfig', 'MAP_ROUTE110_TRICK_HOUSE_PUZZLE6']] as const) {
        const body = new RegExp(`${table}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\r?\\n\\};`).exec(src)?.[1] ?? '';
        puzzles[ids.get(mapConst) ?? mapConst] = [...body.matchAll(/\{\s*(\d+),\s*(\d+),\s*(GATE_SHAPE_\w+),\s*GATE_ORIENTATION_(\d+)\s*\}/g)].map((m) => ({
          x: Number(m[1]), y: Number(m[2]), shape: shapes.indexOf(m[3] ?? ''), orientation: Number(m[4]) / 90,
        }));
      }
      const ARMS = ['NORTH', 'EAST', 'SOUTH', 'WEST'];
      const rotTable = (name: string): number[] =>
        [...(new RegExp(`${name}\\[4 \\* 4\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(src)?.[1] ?? '').matchAll(/GATE_ROT_NONE|GATE_ROT_(A?CW)\(GATE_ARM_(\w+),\s*(\d)\)/g)].map((m) =>
          m[1] ? ((m[1] === 'CW' ? 2 : 1) << 4) | (ARMS.indexOf(m[2] ?? '') << 1) | Number(m[3]) : 255,
        );
      const coords = (name: string): [number, number][] =>
        [...(new RegExp(`${name}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(src)?.[1] ?? '').matchAll(/\{\s*(-?\d+),\s*(-?\d+)\s*\}/g)].map((m) => [Number(m[1]), Number(m[2])]);
      const layoutBody = /sRotatingGate_ArmLayout\[\]\[4 \* 2\]\s*=\s*\{([\s\S]*?)\r?\n\};/.exec(src)?.[1] ?? '';
      const armLayout = [...layoutBody.replace(/\/\/[^\n]*/g, '').matchAll(/\{([^{}]*)\}/g)].map((m) => [...(m[1] ?? '').matchAll(/\d+/g)].map((n) => Number(n[0])));
      return {
        puzzles,
        armLayout,
        rotationInfo: { up: rotTable('sRotatingGate_RotationInfoNorth'), down: rotTable('sRotatingGate_RotationInfoSouth'), left: rotTable('sRotatingGate_RotationInfoWest'), right: rotTable('sRotatingGate_RotationInfoEast') },
        armPositions: { clockwise: coords('sRotatingGate_ArmPositionsClockwiseRotation'), anticlockwise: coords('sRotatingGate_ArmPositionsAntiClockwiseRotation') },
        // Las L1 y T1 son de 32×32 (sSpriteTemplate_RotatingGateRegular); el resto, de 64×64.
        sprites: ['l1', 'l2', 'l3', 'l4', 't1', 't2', 't3', 't4'].map((n) => ({ sheet: `rotating_gates/${n}.png`, size: n === 'l1' || n === 't1' ? 32 : 64 })),
        sound: 'se_rotating_gate',
      };
    })(),
    // sWeatherCycleRoute119 / 123 (field_weather_effect.c): el tiempo de cada etapa del ciclo diario.
    weatherCycles: Object.fromEntries(
      [...source.read('src/field_weather_effect.c').matchAll(/sWeatherCycle(\w+)\[WEATHER_CYCLE_LENGTH\]\s*=\s*\{([^}]*)\}/g)].map((m) => [
        `${(m[1] ?? '').toLowerCase()}_cycle`,
        [...(m[2] ?? '').matchAll(/WEATHER_(\w+)/g)].map((w) => (w[1] ?? '').toLowerCase()),
      ]),
    ),
    flags: {
      ...COMMON_FLAGS,
      // StartMenuPlayerNameCallback: con él, el nombre del jugador abre el Pase del Frente en vez de la ficha.
      frontierPass: 'FLAG_SYS_FRONTIER_PASS',
      pokenav: 'FLAG_SYS_POKENAV_GET',
      matchCall: 'FLAG_ADDED_MATCH_CALL_TO_POKENAV',
      clockSet: 'FLAG_SYS_CLOCK_SET',
    },
    field: {
      ...commonField(tools),
      // Por debajo de los puentes de las Rutas 110, 119 y 120 se navega: su altura vale también para quien va por el agua.
      surfUnderBridges: true,
      // CheckObjectGraphicsInFrontOfPlayer de SetUpFieldMove_Cut/RockSmash/Strength.
      fieldMoveTargets: { FIELD_MOVE_CUT: ['cuttable_tree'], FIELD_MOVE_ROCK_SMASH: ['breakable_rock'], FIELD_MOVE_STRENGTH: ['pushable_boulder'] },
      pushableGraphics: ['pushable_boulder'],
      surfMusic: 'mus_surf',
      // GetCurrLocationDefaultMusic: la Ruta 118 suena como la 110 al oeste de x = 24 y como la 119 al este.
      splitMusic: { mus_route118: { x: 24, west: 'mus_route110', east: 'mus_route119' } },
      // GetLocationMusic: el Instituto Meteorológico tomado por el Team Aqua (VAR_WEATHER_INSTITUTE_STATE = 0).
      locationMusic: [{ maps: ['Route119_WeatherInstitute_1F', 'Route119_WeatherInstitute_2F'], zeroVar: 'VAR_WEATHER_INSTITUTE_STATE', music: 'mus_mt_chimney' }],
      // Overworld_MapTypeAllowsTeleportAndFly (overworld.c).
      flyMapTypes: ['town', 'city', 'route', 'ocean_route'],
      // Suelo agrietado (SetCrackedFloorHoleMetatile de field_tasks.c) y música de la bici.
      crackedFloor: {
        variable: 'VAR_ICE_STEP_COUNT',
        holes: { [String(metatile('METATILE_Cave_CrackedFloor'))]: metatile('METATILE_Cave_CrackedFloor_Hole') },
        defaultHole: metatile('METATILE_Pacifidlog_SkyPillar_CrackedFloor_Hole'),
      },
      bikeMusic: 'mus_cycling',
      whiteout: whiteoutConfig(tools, { before: 'EventScript_WhiteOut', center: 'EventScript_AfterWhiteOutHeal', professor: 'PROF. BIRCH' }),
      // Puzles de braille (braille_puzzles.c): ShouldDoBraille*Effect (el mapa y las casillas) y DoBraille*Effect (los
      // metatiles, MAPGRID_IMPASSABLE y la flag); con qué movimiento se abre cada uno (fldeff_dig.c, fldeff_rocksmash.c,
      // fldeff_flash.c). Y la vuelta de Regice (sRegicePathCoords, VAR_REGICE_STEPS_* y su script de apertura).
      fieldMovePuzzles: (() => {
        const src = source.read('src/braille_puzzles.c');
        const body = (fn: string): string => new RegExp(String.raw`\b${fn}\(void\)\s*\{([\s\S]*?)\r?\n\}`).exec(src)?.[1] ?? '';
        return ([['Dig', 'FIELD_MOVE_DIG'], ['Regirock', 'FIELD_MOVE_ROCK_SMASH'], ['Registeel', 'FIELD_MOVE_FLASH']] as const).map(([name, move]) => {
          const should = body(`ShouldDoBraille${name}Effect`);
          const effect = body(`DoBraille${name}Effect`);
          const mapConst = /MAP_GROUP\((MAP_\w+)\)/.exec(should)?.[1] ?? '';
          return {
            move,
            mapId: mapFolders.get(mapConst) ?? mapConst,
            positions: [...should.matchAll(/pos\.x == (\d+) && gSaveBlock1Ptr->pos\.y == (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const),
            flag: /FlagSet\((FLAG_\w+)\)/.exec(effect)?.[1] ?? '',
            metatiles: [...effect.matchAll(/MapGridSetMetatileIdAt\(\s*(\d+) \+ MAP_OFFSET,\s*(\d+) \+ MAP_OFFSET,\s*(METATILE_\w+)(\s*\|\s*MAPGRID_IMPASSABLE)?\)/g)].map((m) => ({
              x: Number(m[1]), y: Number(m[2]), metatile: metatile(m[3] ?? ''), impassable: !!m[4],
            })),
            sound: 'se_bang',
          };
        });
      })(),
      lapPuzzles: (() => {
        const src = source.read('src/braille_puzzles.c');
        const path = [...(/sRegicePathCoords\[\]\[2\]\s*=\s*\{([\s\S]*?)\};/.exec(src)?.[1] ?? '').matchAll(/\{\s*(\d+),\s*(\d+)\s*\}/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
        const finish = /pos\.x == (\d+) && gSaveBlock1Ptr->pos\.y == (\d+)\)\s*return TRUE;\s*else\s*return FALSE;/.exec(src);
        return [{
          mapId: mapFolders.get('MAP_ISLAND_CAVE') ?? 'IslandCave',
          doneFlag: 'FLAG_SYS_BRAILLE_REGICE_COMPLETED',
          startedFlag: 'FLAG_TEMP_REGICE_PUZZLE_STARTED',
          failedFlag: 'FLAG_TEMP_REGICE_PUZZLE_FAILED',
          vars: ['VAR_REGICE_STEPS_1', 'VAR_REGICE_STEPS_2', 'VAR_REGICE_STEPS_3'],
          path,
          finish: [Number(finish?.[1] ?? 8), Number(finish?.[2] ?? 21)] as const,
          script: 'IslandCave_EventScript_OpenRegiEntrance',
        }];
      })(),
      ...eventIslandsField(source),
      quietSections: ['MAPSEC_BATTLE_FRONTIER'],
      // Las máquinas de bolas; FldEff_HallOfFameRecord (field_effect.c): tFirstBallX/Y y los monitores.
      ballMachines: {
        FLDEFF_POKECENTER_HEAL: healMachine(tools, { image: 'field_effects/pokecenter_monitor.png', frameWidth: 24, frameHeight: 16, x: 124, y: 24, mode: 'flicker' }),
        FLDEFF_HALL_OF_FAME_RECORD: {
          firstBall: [117, 52], fanfare: false, countEggs: true, ballSound: 'se_ball',
          monitors: [
            { image: 'field_effects/hof_monitor_big.png', frameWidth: 64, frameHeight: 16, x: 120, y: 24, mode: 'blink' },
            ...[40, 72, 168, 200].map((x) => ({ image: 'field_effects/hof_monitor_small.png', frameWidth: 32, frameHeight: 16, x, y: 8, mode: 'blink' as const })),
          ],
        },
      },
      ...ambientCries(tools, [{ map: 'Route130', unlessMirage: true }]),
      // SootopolisGymIcePerStepCallback y sSootopolisGymIceRowVars (field_tasks.c).
      thinIce: (() => {
        const tasks = source.read('src/field_tasks.c');
        const def = (n: string): number => Number(new RegExp(`#define\\s+${n}\\s+(\\d+)`).exec(tasks)?.[1] ?? 0);
        const rows = /sSootopolisGymIceRowVars\[\]\s*=\s*\{([\s\S]*?)\};/.exec(tasks)?.[1] ?? '';
        return {
          stepVar: 'VAR_ICE_STEP_COUNT',
          crackedMetatile: metatile('METATILE_SootopolisGym_Ice_Cracked'),
          brokenMetatile: metatile('METATILE_SootopolisGym_Ice_Broken'),
          crackSound: 'se_ice_crack',
          breakSound: 'se_ice_break',
          delayFrames: 4,
          left: def('ICE_PUZZLE_L'),
          right: def('ICE_PUZZLE_R'),
          top: def('ICE_PUZZLE_T'),
          bottom: def('ICE_PUZZLE_B'),
          rowVars: [...rows.replace(/\/\/[^\n]*/g, '').matchAll(/\b(VAR_\w+|0)\b/g)].map((m) => (m[1] === '0' ? '' : m[1] ?? '')),
        };
      })(),
      // Troncos de Pacifidlog (sFloatingBridgeMetatileOffsets…) y puentes de Fortree (TryLowerFortreeBridge).
      logBridge: (() => {
        const set = (s: string) => ({
          top: metatile(`METATILE_Pacifidlog_${s}Logs_VerticalTop`),
          bottom: metatile(`METATILE_Pacifidlog_${s}Logs_VerticalBottom`),
          left: metatile(`METATILE_Pacifidlog_${s}Logs_HorizontalLeft`),
          right: metatile(`METATILE_Pacifidlog_${s}Logs_HorizontalRight`),
        });
        return { floating: set('Floating'), half: set('HalfSubmerged'), submerged: set('Submerged'), sound: 'se_puddle', delayFrames: 8 };
      })(),
      swayingBridge: {
        pairs: [
          [metatile('METATILE_Fortree_BridgeOverGrass_Raised'), metatile('METATILE_Fortree_BridgeOverGrass_Lowered')],
          [metatile('METATILE_Fortree_BridgeOverTrees_Raised'), metatile('METATILE_Fortree_BridgeOverTrees_Lowered')],
        ],
        sound: 'se_bridge_walk',
      },
      // rotating_tile_puzzle.c: flechas de colores del gimnasio de Mossdeep y de la Casa Trampa (METATILE_ROW_WIDTH 8).
      rotatingTilePuzzle: {
        tileStart: metatile('METATILE_MossdeepGym_YellowArrow_Right'),
        trickHouseTileStart: metatile('METATILE_TrickHousePuzzle_Arrow_YellowOnWhite_Right'),
        rowWidth: 8,
      },
      // Ceniza (AshGrassPerStepCallback): la de Fallarbor pasa a su hierba; las demás, a la de Lavaridge.
      ashGrass: {
        cleared: { [String(metatile('METATILE_Fallarbor_AshGrass'))]: metatile('METATILE_Fallarbor_NormalGrass') },
        defaultCleared: metatile('METATILE_Lavaridge_NormalGrass'),
        item: 'soot_sack',
        variable: 'VAR_ASH_GATHER_COUNT',
        max: 9999,
        // StartAshFieldEffect(x, y, hierba, 4): la nube de ceniza sale a los 4 fotogramas y entonces cambia la casilla.
        fieldEffect: { name: 'ash', delayFrames: 4 },
      },
    },
    specials: {
      ...commonSpecials(tools, { male: 'LittlerootTown_BrendansHouse_2F_EventScript_TurnOffPlayerPC', female: 'LittlerootTown_MaysHouse_2F_EventScript_TurnOffPlayerPC' }),
      actions: EMERALD_SPECIAL_ACTIONS,
      ignored: [
        // Las ventanas del icono del servicio de canje y la del tutor del Frente: las abre y cierra el propio menú
        // de la lista (scrollablePreviews).
        'ShowFrontierExchangeCornerItemIconWindow', 'CloseFrontierExchangeCornerItemIconWindow', 'CloseBattleFrontierTutorWindow',
        // GetLilycoveSSTidalSelection: el menú del S.S. Tidal ya devuelve el SSTIDAL_SELECTION_* de cada opción.
        'GetLilycoveSSTidalSelection',
        // El sprite del anciano de Mauville (todos usan el del bardo; los personajes se dibujan en el motor).
        'SetMauvilleOldManObjEventGfx',
        // "Investigadores de tesoros": solo se emite en las partidas ajenas, por mezcla de registros (FASE MULTIJUGADOR).
        'TryPutTreasureInvestigatorsOnAir',
        // Concursos por cable / inalámbricos (FASE MULTIJUGADOR).
        'LinkContestTryShowWirelessIndicator', 'LinkContestTryHideWirelessIndicator', 'LinkContestWaitForConnection', 'LoadLinkContestPlayerPalettes',
        ...COMMON_IGNORED,
        'InitBirchState',
        // Tutorial de Wally: su equipo se presta y se devuelve (lo hace DemoBattleUseCase). LoadPlayerParty no se ignora:
        // en el Frente devuelve el equipo de antes del reto (la Fábrica alquila uno entero).
        'LoadWallyZigzagoon',
        // Base secreta: el aspecto del dueño (solo bases de otros, que llegan por mezcla de registros) y los
        // contadores del programa de TV de bases de amigos (InitSecretBaseVars).
        'SetSecretBaseOwnerGfxId', 'InitSecretBaseVars',
        // Lo que se toca en la base de un amigo para su programa de TV (en la propia no hace nada; las bases de
        // otros llegan con la FASE MULTIJUGADOR).
        'CheckInteractedWithFriendsDollDecor', 'CheckInteractedWithFriendsCushionDecor', 'CheckInteractedWithFriendsPosterDecor',
        'CheckInteractedWithFriendsSandOrnament', 'CheckInteractedWithFriendsFurnitureBottom', 'CheckInteractedWithFriendsFurnitureMiddle',
        'CheckInteractedWithFriendsFurnitureTop',
      ],
      genderedStrings: {
        GetRivalSonDaughterString: { strVar: 0, male: 'daughter', female: 'son' },
        GetPlayerBigGuyGirlString: BIG_GUY_GIRL,
      },
      menus: {
        // CreatePCMultichoice (script_menu.c).
        ScriptMenu_CreatePCMultichoice: {
          initial: 0,
          options: [
            { text: 'gText_SomeonesPC', unlessFlag: 'FLAG_SYS_PC_LANETTE' },
            { text: 'gText_LanettesPC', flag: 'FLAG_SYS_PC_LANETTE' },
            { text: 'gText_PlayersPC' },
            { text: 'gText_HallOfFame', flag: 'FLAG_SYS_GAME_CLEAR' },
            { text: 'gText_LogOff' },
          ],
        },
        // CreateLilycoveSSTidalMultichoice (script_menu.c): con VAR_0x8004 = 0, Slateport, el Frente Batalla (tras ver a
        // Scott en el barco) y cada isla de evento con su billete; con 1 (al enseñar varios billetes a la vez), solo los
        // que no se han enseñado aún (y se marcan). Al final SALIR, con el cursor en ella; cada una devuelve su
        // SSTIDAL_SELECTION_*.
        ScriptMenu_CreateLilycoveSSTidalMultichoice: {
          initial: -1,
          options: [
            { text: 'gText_SlateportCity', whenVar: { name: 'VAR_0x8004', value: 0 }, value: 0 },
            { text: 'gText_BattleFrontier', whenVar: { name: 'VAR_0x8004', value: 0 }, flag: 'FLAG_MET_SCOTT_ON_SS_TIDAL', value: 1 },
            ...([['gText_SouthernIsland', 'eon_ticket', 'FLAG_ENABLE_SHIP_SOUTHERN_ISLAND', 'FLAG_SHOWN_EON_TICKET', 2],
              ['gText_NavelRock', 'mystic_ticket', 'FLAG_ENABLE_SHIP_NAVEL_ROCK', 'FLAG_SHOWN_MYSTIC_TICKET', 3],
              ['gText_BirthIsland', 'aurora_ticket', 'FLAG_ENABLE_SHIP_BIRTH_ISLAND', 'FLAG_SHOWN_AURORA_TICKET', 4],
              ['gText_FarawayIsland', 'old_sea_map', 'FLAG_ENABLE_SHIP_FARAWAY_ISLAND', 'FLAG_SHOWN_OLD_SEA_MAP', 5]] as const).flatMap(([text, item, flag, shown, value]) => [
              { text, item, flag, whenVar: { name: 'VAR_0x8004', value: 0 }, value },
              { text, item, flag, whenVar: { name: 'VAR_0x8004', value: 1 }, unlessFlag: shown, setFlag: shown, value },
            ]),
            { text: 'gText_Exit', value: 6 },
          ],
        },
        // Tutorial del MATCH CALL: el menú de inicio con el cursor en POKéNAV.
        ScriptMenu_CreateStartMenuForPokenavTutorial: {
          initial: 3,
          options: ['POKéDEX', 'POKéMON', 'MOCHILA', 'POKéNAV', '{PLAYER}', 'GUARDAR', 'OPCIONES', 'SALIR'].map((text) => ({ text })),
        },
      },
      // Torre Espejismo (mirage_tower.c): aparece 1 de cada 2 veces (siempre con FLAG_FORCE_MIRAGE_TOWER_VISIBLE)
      // hasta que se coge el fósil.
      // SetRoute119Weather / SetRoute123Weather (field_specials.c): el tiempo del ciclo de cada ruta.
      weatherCycles: { SetRoute119Weather: 'route119_cycle', SetRoute123Weather: 'route123_cycle' },
      // IsGrassTypeInParty: ¿hay un Pokémon (no huevo) de ese tipo en el equipo?
      partyHasType: { IsGrassTypeInParty: 'grass' },
      // SetDeptStoreFloor / GetDeptStoreDefaultFloorChoice: la planta (enum DeptStoreFloorNumber) y la opción del menú
      // del ascensor según el destino del warp dinámico.
      dynamicWarpVars: {
        SetDeptStoreFloor: { variable: 'VAR_DEPT_STORE_FLOOR', values: { LilycoveCity_DepartmentStore_1F: 4, LilycoveCity_DepartmentStore_2F: 5, LilycoveCity_DepartmentStore_3F: 6, LilycoveCity_DepartmentStore_4F: 7, LilycoveCity_DepartmentStore_5F: 8, LilycoveCity_DepartmentStoreRooftop: 15 } },
        GetDeptStoreDefaultFloorChoice: { variable: 'VAR_RESULT', values: { LilycoveCity_DepartmentStore_5F: 0, LilycoveCity_DepartmentStore_4F: 1, LilycoveCity_DepartmentStore_3F: 2, LilycoveCity_DepartmentStore_2F: 3, LilycoveCity_DepartmentStore_1F: 4 } },
      },
      randomFlags: {
        SetMirageTowerVisibility: { flag: 'FLAG_MIRAGE_TOWER_VISIBLE', chance: 2, forceFlag: 'FLAG_FORCE_MIRAGE_TOWER_VISIBLE', unlessVar: 'VAR_MIRAGE_TOWER_STATE' },
      },
      // Temblores: InitMirageTowerShake y el techo que se desmorona (StartScreenShake(2, 1, 16, 3)).
      cameraShakes: {
        StartMirageTowerShake: { vertical: 2, horizontal: 2, shakes: 24, delay: 2 },
        DoMirageTowerCeilingCrumble: { vertical: 1, horizontal: 2, shakes: 16, delay: 3 },
        // Task_SealedChamberShakingEffect (braille_puzzles.c): solo en vertical, sin sonido (lo pone el script).
        DoSealedChamberShakingEffect_Long: { vertical: 2, horizontal: 0, shakes: 50, delay: 5, sound: null },
        DoSealedChamberShakingEffect_Short: { vertical: 3, horizontal: 0, shakes: 2, delay: 5, sound: null },
      },
      // CheckRelicanthWailord: Emerald pide Wailord el primero y Relicanth el último.
      partyOrder: { CheckRelicanthWailord: { first: 'wailord', last: 'relicanth' } },
      // StartRegiBattle (battle_setup.c): como el de legendario, con MUS_VS_REGI.
      battleMusic: { StartRegiBattle: 'mus_vs_regi' },
      // PlayerDescendMirageTower: la copia del jugador baja 4 píxeles por fotograma hasta donde está el jugador.
      objectDescents: {
        StartPlayerDescendMirageTower: { localId: 'LOCALID_ROUTE111_PLAYER_FALLING', pixelsPerFrame: 4 },
      },
      // Task_FossilFallAndSink: el fósil (16×16) sale en x = 128 por encima de la pantalla, baja 1 píxel por
      // fotograma hasta y = 96 y se deshace 2 píxeles por fotograma (FOSSIL_DISINTEGRATE_LENGTH = 0x100).
      fallingSprites: {
        StartMirageTowerFossilFallAndSink: { graphic: 'fossil', x: 128, fromY: -16, toY: 96, pixelsPerFrame: 1, disintegratePixels: 256, disintegratePerFrame: 2 },
      },
      metatileTables: {
        // La torre se deshace (SetInvisibleMirageTowerMetatiles, con VAR_MIRAGE_TOWER_STATE = 1).
        StartMirageTowerDisintegration: { variable: 'VAR_MIRAGE_TOWER_STATE', tables: { '1': mirageTowerTiles(source, metatile) }, sound: null },
        PetalburgGymUnlockRoomDoors: { variable: 'VAR_0x8004', tables: doorTables, sound: null },
        PetalburgGymSlideOpenRoomDoors: { variable: 'VAR_0x8004', tables: doorTables, sound: 'se_unlock' },
      },
      // Barreras e interruptores del gimnasio de Mauville (field_specials.c).
      metatileRemaps: Object.fromEntries(['MauvilleGymSetDefaultBarriers', 'MauvilleGymPressSwitch', 'MauvilleGymDeactivatePuzzle'].map((n) => [n, parseMetatileRemap(fieldSpecials, n, metatile) ?? {}])),
      frontMetatile: {
        DoPCTurnOnEffect: pcOn(pcScreen('On'), pcScreen('Off')),
        DoPCTurnOffEffect: pcOff(pcScreen('On'), pcScreen('Off')),
      },
      notAtMap: { PlayerNotAtTrainerHillEntrance: 'TrainerHill_Entrance' },
      // time_events.c / clock.c (DoDailyEvents) y el regalo semanal de Pacifidlog (field_specials.c).
      mirage: { highVar: 'VAR_MIRAGE_RND_H', lowVar: 'VAR_MIRAGE_RND_L' },
      dailySetFlags: ['FLAG_SYS_SHOAL_ITEM'],
      weeklyGiftDayVar: 'VAR_PACIFIDLOG_TM_RECEIVED_DAY',
      // UpdateShoalTideFlag (time_events.c): la marea alta de la Cueva Cardumen, por horas.
      hourFlags: {
        UpdateShoalTideFlag: {
          flag: 'FLAG_SYS_SHOAL_TIDE',
          hours: [...(/void UpdateShoalTideFlag\(void\)[\s\S]*?tide\[\]\s*=\s*\{([\s\S]*?)\};/.exec(source.read('src/time_events.c'))?.[1] ?? '').replace(/\/\/[^\n]*/g, '').matchAll(/\d+/g)].map((m) => Number(m[0])),
          fromOutdoors: true,
        },
      },
      // Lo que se ve junto a la lista mientras se elige: la descripción y el icono del servicio de canje
      // (FillFrontierExchangeCornerWindowAndItemIcon) y la ventana del tutor (ShowBattleFrontierTutorWindow).
      scrollablePreviews: scrollablePreviews(source, fieldSpecials),
      // ResetHealLocationFromDewford: tras volver en barco, se reaparece en Petalburg y no en Dewford.
      respawnResets: { ResetHealLocationFromDewford: { from: 'HEAL_LOCATION_DEWFORD_TOWN', to: 'HEAL_LOCATION_PETALBURG_CITY' } },
      conditionals: {
        // FoundBlackGlasses: ¿se recogió el objeto oculto de la Ruta 116?
        FoundBlackGlasses: { cases: [{ flag: 'FLAG_HIDDEN_ITEM_ROUTE_116_BLACK_GLASSES' }] },
        // TryUpdateRusturfTunnelState (field_specials.c): al romper una roca del túnel avanza su estado.
        TryUpdateRusturfTunnelState: {
          mapId: 'RusturfTunnel',
          unlessFlag: 'FLAG_RUSTURF_TUNNEL_OPENED',
          cases: [
            { flag: 'FLAG_HIDE_RUSTURF_TUNNEL_ROCK_1', setVar: { name: 'VAR_RUSTURF_TUNNEL_STATE', value: 4 } },
            { flag: 'FLAG_HIDE_RUSTURF_TUNNEL_ROCK_2', setVar: { name: 'VAR_RUSTURF_TUNNEL_STATE', value: 5 } },
          ],
        },
      },
      storyScene: 'rayquaza',
      demoBattles: {
        StartWallyTutorialBattle: wallyTutorial(source),
      },
    },
  };
};

/** El anciano de Mauville (mauville_old_man.c, trader.c y constants/global.h). */
/** Qué hace cada special de mauville_old_man.c y trader.c con el personaje que cambia de papel. */
const MAUVILLE_OLD_MAN_SPECIALS: GameConfig['rotatingNpc']['specials'] = {
  Script_GetCurrentMauvilleMan: 'current_role',
  HasBardSongBeenChanged: 'bard_song_changed',
  PlayBardSong: 'bard_play_song',
  SaveBardSongLyrics: 'bard_save_lyrics',
  HasHipsterTaughtWord: 'hipster_taught_word',
  HipsterTryTeachWord: 'hipster_teach_word',
  SetHipsterTaughtWord: 'hipster_set_taught',
  GetTraderTradedFlag: 'trader_traded',
  TraderMenuGetDecoration: 'trader_pick_offer',
  DoesPlayerHaveNoDecorations: 'trader_player_has_none',
  TraderShowDecorationMenu: 'trader_pick_own',
  IsDecorationCategoryFull: 'trader_category_full',
  TraderDoDecorationTrade: 'trader_trade',
  StorytellerGetFreeStorySlot: 'storyteller_free_slot',
  HasStorytellerAlreadyRecorded: 'storyteller_recorded',
  StorytellerStoryListMenu: 'storyteller_pick_story',
  Script_StorytellerDisplayStory: 'storyteller_tell',
  StorytellerUpdateStat: 'storyteller_update',
  Script_StorytellerInitializeRandomStat: 'storyteller_record_random',
  GiddyShouldTellAnotherTale: 'giddy_another_tale',
  GenerateGiddyLine: 'giddy_line',
};

/** El anciano de Mauville (mauville_old_man.c, trader.c) como personaje que cambia de papel. */
const mauvilleOldMan = (source: ExtractContext['source']): GameConfig['rotatingNpc'] => {
  const c = source.read('src/mauville_old_man.c');
  const trader = source.read('src/trader.c');
  const { defines } = source.readWithDefines('include/constants/easy_chat.h');
  const ec = (w: string) => evalExpr(w, defines);
  const globals = source.readWithDefines('include/constants/global.h').defines;
  const global = (name: string) => evalExpr(name, globals);
  const list = (name: string, text = c) => (new RegExp(`${name}\\[[^\\]]*\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(text)?.[1] ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const stories = [...(/sStorytellerStories\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(c)?.[1] ?? '').matchAll(/\{\s*(\w+),\s*(\d+),\s*(\w+),\s*(\w+),\s*(\w+)\s*\}/g)].map((m) => ({
    // 50 = GAME_STAT_SAVED_GAME (StorytellerGetGameStat).
    stat: m[1] === '50' ? 'saved_game' : (m[1] ?? '').replace(/^GAME_STAT_/, '').toLowerCase(),
    minVal: Number(m[2]),
    title: m[3] ?? '',
    action: m[4] ?? '',
    story: m[5] ?? '',
  }));
  const traderNames = list('sDefaultTraderNames', trader).map((x) => /"([^"]*)"/.exec(x)?.[1] ?? '');
  const traderDecor = list('sDefaultTraderDecorations', trader).map((x) => x.replace(/^DECOR_/, '').toLowerCase());
  return {
    specials: MAUVILLE_OLD_MAN_SPECIALS,
    bardSongType: ec('EASY_CHAT_TYPE_BARD_SONG'),
    bardLyrics: list('sDefaultBardSongLyrics').map(ec),
    traderItems: traderNames.map((name, i) => ({ name, decoration: traderDecor[i] ?? '' })),
    stories,
    storytellerTales: global('NUM_STORYTELLER_TALES'),
    giddy: {
      maxTales: global('GIDDY_MAX_TALES'),
      adjectives: list('sGiddyAdjectives'),
      questions: list('sGiddyQuestions'),
      is: 'GiddyText_Is',
      dontYouAgree: 'GiddyText_DontYouAgree',
      groups: ['pokemon', 'lifestyle', 'hobbies', 'move_1', 'move_2', 'pokemon_national'],
    },
    exitText: /gText_Exit\[\]\s*=\s*_\("([^"]*)"\)/.exec(source.read('src/strings.c'))?.[1] ?? 'EXIT',
  };
};

/**
 * Lo que acompaña a ciertas listas: en el servicio de canje, la descripción (en el cuadro de texto) y el icono del
 * objeto o adorno en su ventana de 4×4 en (2, 9); con los tutores, la descripción del movimiento en la ventana de 12×6
 * en (1, 7). Las descripciones son etiquetas de texto de los scripts.
 */
const scrollablePreviews = (source: ExtractContext['source'], fieldSpecials: string): Record<string, { readonly descriptions: readonly string[]; readonly icons?: readonly ({ readonly item?: string; readonly decor?: string } | null)[]; readonly window?: { readonly left: number; readonly top: number; readonly width: number; readonly height: number } }> => {
  const ids = source.enumValues(source.read('include/constants/field_specials.h'), 'SCROLL_MULTI_NONE');
  const exchange = source.read('src/data/battle_frontier/battle_frontier_exchange_corner.h');
  const arr = (text: string, name: string): string[] => [...(new RegExp(String.raw`${name}\[\]\s*=\s*\{([\s\S]*?)\};`).exec(text)?.[1] ?? '').matchAll(/\b([A-Za-z_]\w*)\b/g)].map((m) => m[1] ?? '');
  const window = (name: string): { left: number; top: number; width: number; height: number } => {
    const b = new RegExp(String.raw`${name}\s*=\s*\{([\s\S]*?)\};`).exec(fieldSpecials)?.[1] ?? '';
    const f = (k: string): number => Number(new RegExp(String.raw`\.${k}\s*=\s*(\d+)`).exec(b)?.[1] ?? 0);
    return { left: f('tilemapLeft'), top: f('tilemapTop'), width: f('width'), height: f('height') };
  };
  const out: Record<string, { descriptions: string[]; icons?: ({ item?: string; decor?: string } | null)[]; window?: { left: number; top: number; width: number; height: number } }> = {};
  const exchangeMenus: [string, string][] = [
    ['SCROLL_MULTI_BF_EXCHANGE_CORNER_DECOR_VENDOR_1', 'sFrontierExchangeCorner_Decor1'],
    ['SCROLL_MULTI_BF_EXCHANGE_CORNER_DECOR_VENDOR_2', 'sFrontierExchangeCorner_Decor2'],
    ['SCROLL_MULTI_BF_EXCHANGE_CORNER_VITAMIN_VENDOR', 'sFrontierExchangeCorner_Vitamins'],
    ['SCROLL_MULTI_BF_EXCHANGE_CORNER_HOLD_ITEM_VENDOR', 'sFrontierExchangeCorner_HoldItems'],
  ];
  for (const [menu, list] of exchangeMenus) {
    const id = ids.get(menu);
    if (id === undefined) continue;
    const things = arr(exchange, list).filter((t) => /^(ITEM|DECOR)_/.test(t));
    out[String(id)] = {
      descriptions: arr(exchange, `${list}Descriptions`),
      icons: things.map((t) => (t === 'ITEM_LIST_END' ? null : t.startsWith('DECOR_') ? { decor: t.replace(/^DECOR_/, '').toLowerCase() } : { item: t.replace(/^ITEM_/, '').toLowerCase() })),
    };
  }
  const tutorWindow = window('sBattleFrontierTutor_WindowTemplate');
  for (const [menu, list] of [['SCROLL_MULTI_BF_MOVE_TUTOR_1', 'sBattleFrontier_TutorMoveDescriptions1'], ['SCROLL_MULTI_BF_MOVE_TUTOR_2', 'sBattleFrontier_TutorMoveDescriptions2']] as const) {
    const id = ids.get(menu);
    if (id !== undefined) out[String(id)] = { descriptions: arr(fieldSpecials, list), window: tutorWindow };
  }
  return out;
};

/**
 * Revanchas (battle_setup.c: gRematchTable en el orden de REMATCH_*, include/constants/rematches.h): los equipos de
 * cada entrenador y su mapa (carpeta), REMATCH_SPECIAL_TRAINER_START, OW_REMATCH_BADGE_COUNT, STEP_COUNTER_MAX y el
 * 31 % de UpdateRandomTrainerRematches ((Random() % 100) <= 30).
 */
const rematchConfig = (source: ExtractContext['source']): NonNullable<GameConfig['rematch']> => {
  const order = [...(/enum\s*\{([\s\S]*?)\}/.exec(source.read('include/constants/rematches.h'))?.[1] ?? '').matchAll(/\b(REMATCH_\w+)\b/g)]
    .map((m) => m[1] ?? '')
    .filter((n) => n !== 'REMATCH_TABLE_ENTRIES');
  const table = source.read('src/battle_setup.c');
  const rows = new Map<string, { trainers: string[]; map: string }>();
  for (const m of table.matchAll(/\[(REMATCH_\w+)\]\s*=\s*REMATCH\(([^)]*)\)/g)) {
    const args = (m[2] ?? '').split(',').map((a) => a.trim());
    const map = args.pop() ?? '';
    rows.set(m[1] ?? '', { trainers: args.filter((a) => a.startsWith('TRAINER_')), map });
  }
  // MAP_* -> carpeta del mapa y su zona.
  const folders = new Map<string, { folder: string; sec: string | null }>();
  const mapsDir = join(source.root, 'data/maps');
  for (const dir of readdirSync(mapsDir)) {
    const file = join(mapsDir, dir, 'map.json');
    if (!existsSync(file)) continue;
    const json = JSON.parse(readFileSync(file, 'utf8')) as { id: string; region_map_section?: string };
    folders.set(json.id, { folder: dir, sec: json.region_map_section ?? null });
  }
  const entries = order.map((name) => {
    const row = rows.get(name);
    const where = row ? folders.get(row.map) : undefined;
    return { trainers: row?.trainers ?? [], mapId: where?.folder ?? '', mapSec: where?.sec ?? null };
  });
  return {
    entries,
    specialStart: Math.max(0, order.indexOf('REMATCH_WALLY_VR')),
    badgeCount: source.number('OW_REMATCH_BADGE_COUNT'),
    stepMax: 255,
    chancePercent: 31,
    matchCallFlag: 'FLAG_HAS_MATCH_CALL',
    // MapAllowsMatchCall (match_call.c): la Zona Safari, Sootopolis con Rayquaza y el Monte Cenizo con el Team Magma.
    callBlocked: [
      { mapSec: 'MAPSEC_SAFARI_ZONE' },
      { mapSec: 'MAPSEC_SOOTOPOLIS_CITY', flag: 'FLAG_HIDE_SOOTOPOLIS_CITY_RAYQUAZA', unlessFlag: 'FLAG_NEVER_SET_0x0DC' },
      { mapSec: 'MAPSEC_MT_CHIMNEY', flag: 'FLAG_MET_ARCHIE_METEOR_FALLS', unlessFlag: 'FLAG_DEFEATED_EVIL_TEAM_MT_CHIMNEY' },
    ],
    callChanceAbility: 'lightning_rod',
    // gym_leader_rematch.c: las dos listas (con Erico tras la Nueva Malvalona: FLAG_WATTSON_REMATCH_AVAILABLE) y sus
    // máximos (5 y 1); Random() % 100 <= 30; TryUpdateGymLeaderRematchFromWild (60) / FromTrainer (20).
    gymLeaders: (() => {
      const gym = source.read('src/gym_leader_rematch.c');
      const first = (name: string): string => rows.get(name)?.trainers[0] ?? '';
      const list = (array: string): string[] =>
        [...(new RegExp(String.raw`${array}\[\]\s*=\s*\{([\s\S]*?)\};`).exec(gym)?.[1] ?? '').matchAll(/(REMATCH_\w+)/g)].map((m) => first(m[1] ?? '')).filter(Boolean);
      return {
        gameClearFlag: 'FLAG_SYS_GAME_CLEAR',
        chance: 30,
        afterFlag: 'FLAG_WATTSON_REMATCH_AVAILABLE',
        after: list('GymLeaderRematches_AfterNewMauville'),
        afterMax: 5,
        before: list('GymLeaderRematches_BeforeNewMauville'),
        beforeMax: 1,
        wildEvery: Number(/GAME_STAT_WILD_BATTLES\)\s*%\s*(\d+)/.exec(table)?.[1] ?? 60),
        trainerEvery: Number(/GAME_STAT_TRAINER_BATTLES\)\s*%\s*(\d+)/.exec(table)?.[1] ?? 20),
      };
    })(),
  };
};

/** sInvisibleMirageTowerMetatiles (mirage_tower.c): las casillas que deja la torre al desaparecer. */
const mirageTowerTiles = (source: ExtractContext['source'], metatile: (name: string) => number): MetatileChange[] => {
  const block = /sInvisibleMirageTowerMetatiles\[\]\s*=\s*\{([\s\S]*?)\};/.exec(source.read('src/mirage_tower.c'))?.[1] ?? '';
  return [...block.matchAll(/\{\s*(\d+),\s*(\d+),\s*(METATILE_\w+)\s*\}/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), metatile: metatile(m[3] ?? ''), impassable: false }));
};

/** StartWallyTutorialBattle: LoadWallyZigzagoon (field_specials.c), su mochila (item_menu.c) y el RALTS (battle_setup.c). */
const wallyTutorial = (source: ExtractContext['source']): GameConfig['specials']['demoBattles'][string] => {
  const id = (c: string | undefined, prefix: string): string => (c ?? '').replace(prefix, '').toLowerCase();
  const own = /void LoadWallyZigzagoon\(void\)\s*\{([\s\S]*?)\n\}/.exec(source.read('src/field_specials.c'))?.[1] ?? '';
  const mine = /(SPECIES_\w+),\s*(\d+)/.exec(own);
  const setup = /void StartWallyTutorialBattle\(void\)\s*\{([\s\S]*?)\n\}/.exec(source.read('src/battle_setup.c'))?.[1] ?? '';
  const foe = /(SPECIES_\w+),\s*(\d+)/.exec(setup);
  const bag = [...(/void DoWallyTutorialBagMenu\(void\)\s*\{([\s\S]*?)\n\}/.exec(source.read('src/item_menu.c'))?.[1] ?? '').matchAll(/AddBagItem\((ITEM_\w+)/g)].map((m) => id(m[1], 'ITEM_'));
  const catching = tutorialCatch(bag);
  return {
    ...catching, name: 'WALLY', gender: 'male', back: 'wally', prompt: 'gText_WhatWillWallyDo', caught: 'STRINGID_GOTCHAPKMNCAUGHTWALLY',
    party: [{ species: id(mine?.[1], 'SPECIES_'), level: Number(mine?.[2] ?? 7), moves: [...own.matchAll(/monData = (MOVE_(?!NONE)\w+)/g)].map((m) => id(m[1], 'MOVE_')) }],
    foe: { species: id(foe?.[1], 'SPECIES_'), level: Number(foe?.[2] ?? 5), gender: 'male' },
    turns: [{ kind: 'fight', move: 0 }, { kind: 'fight', move: 0 }, ...catching.turns],
    returns: true, beforeThrow: 'STRINGID_YOUTHROWABALLNOWRIGHT', transition: id(/B_TRANSITION_\w+/.exec(setup)?.[0], 'B_TRANSITION_'),
  };
};
