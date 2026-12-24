import type { SourceContext } from './SourceContext';

/** FRONTIER_FACILITY_X / FRONTIER_MODE_Y → nombres del motor (tower, singles, linkMultis…). */
const facilityName = (s: string): string => s.toLowerCase();
/** El nombre de un modo como lo usa el motor (`MULTI_LINK` → `multiLink`). */
const modeName = (s: string): string => s.toLowerCase().replace(/_(\w)/g, (_, c: string) => c.toUpperCase());

/**
 * Los salones del Frente (field_specials.c): el maníaco que cuenta de una instalación cada día
 * (ShowFrontierManiacMessage, UpdateFrontierManiac), el jugador que apuesta por un reto (ShowFrontierGambler*,
 * FrontierGamblerSetWonOrLost, UpdateFrontierGambler) y la niña de las naturalezas (gNaturesInfo.natureGirlMessage).
 */
export const readLounges = (source: SourceContext) => {
  const fs = source.read('src/field_specials.c');
  const bf = source.read('include/constants/battle_frontier.h');
  const def = (name: string): number => Number(new RegExp(String.raw`#define\s+${name}\s+(\d+)`).exec(bf)?.[1] ?? 0);
  const fn = (name: string): string => new RegExp(String.raw`void ${name}\([^)]*\)\s*\{([\s\S]*?)\n\}`).exec(fs)?.[1] ?? '';
  const labels = (body: string, table: string): string[] => [...(new RegExp(String.raw`${table}\[\][^=]*=\s*\{([\s\S]*?)\};`).exec(body)?.[1] ?? '').matchAll(/\b(BattleFrontier_\w+)\b/g)].map((m) => m[1] ?? '');
  const varOf = (body: string, re: RegExp): string => re.exec(body)?.[1] ?? '';

  // El maníaco: por FRONTIER_MANIAC_*, sus tres mensajes, los dos umbrales de racha y de qué instalación y modo es.
  const maniacFn = fn('ShowFrontierManiacMessage');
  const maniacIds = [...bf.matchAll(/#define\s+FRONTIER_MANIAC_(\w+)\s+(\d+)/g)].filter((m) => !/COUNT$/.test(m[1] ?? '')).map((m) => [m[1] ?? '', Number(m[2])] as const);
  const msgBlock = /sFrontierManiacMessages\[\]\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n    \};/.exec(maniacFn)?.[1] ?? '';
  const thrBlock = /sFrontierManiacStreakThresholds\[\]\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n    \};/.exec(maniacFn)?.[1] ?? '';
  const maniac = {
    var: varOf(maniacFn, /VarGet\((VAR_\w+)\)/),
    count: def('FRONTIER_MANIAC_FACILITY_COUNT'),
    entries: maniacIds.sort((a, b) => a[1] - b[1]).map(([name]) => {
      const msgs = [...(new RegExp(String.raw`\[FRONTIER_MANIAC_${name}\]\s*=\s*\{([^}]*)\}`).exec(msgBlock)?.[1] ?? '').matchAll(/\b(BattleFrontier_\w+)\b/g)].map((m) => m[1] ?? '');
      const thr = (new RegExp(String.raw`\[FRONTIER_MANIAC_${name}\]\s*=\s*\{([^}]*)\}`).exec(thrBlock)?.[1] ?? '').split(',').map((v) => Number(v.trim())).filter((v) => !Number.isNaN(v));
      const [fac = '', ...rest] = name.split('_');
      const mode = fac === 'TOWER' ? (rest.join('_') === 'LINK' ? 'LINK_MULTIS' : rest.join('_')) : 'SINGLES';
      return { messages: msgs, thresholds: thr, facility: facilityName(fac), mode: modeName(mode) };
    }),
  };

  // El jugador de apuestas: el reto del día (VAR_FRONTIER_GAMBLER_CHALLENGE), el apostado y su estado.
  const lookingFn = fn('ShowFrontierGamblerLookingMessage');
  const goFn = fn('ShowFrontierGamblerGoMessage');
  const resultFn = fn('FrontierGamblerSetWonOrLost');
  const gambler = {
    challengeVar: varOf(lookingFn, /VarGet\((VAR_\w+)\)/),
    setVar: varOf(lookingFn, /VarSet\((VAR_\w+)/),
    stateVar: varOf(resultFn, /VarGet\((VAR_FRONTIER_GAMBLER_STATE)\)/),
    count: def('FRONTIER_GAMBLER_CHALLENGE_COUNT'),
    looking: labels(lookingFn, 'sFrontierGamblerLookingMessages'),
    go: labels(goFn, 'sFrontierGamblerGoMessages'),
    challenges: [...(/sFrontierChallenges\[\]\s*=\s*\{([\s\S]*?)\};/.exec(resultFn)?.[1] ?? '').matchAll(/FRONTIER_CHALLENGE\(FRONTIER_FACILITY_(\w+),\s*FRONTIER_MODE_(\w+)\)/g)]
      .map((m) => ({ facility: facilityName(m[1] ?? ''), mode: modeName(m[2] ?? '') })),
    states: { placedBet: def('FRONTIER_GAMBLER_PLACED_BET'), won: def('FRONTIER_GAMBLER_WON'), lost: def('FRONTIER_GAMBLER_LOST') },
  };

  // La niña de las naturalezas: el mensaje de cada naturaleza.
  const natureGirl = Object.fromEntries([...source.read('src/pokemon.c').matchAll(/\[NATURE_(\w+)\]\s*=\s*\{([\s\S]*?)\n    \}/g)]
    .map((m) => [(m[1] ?? '').toLowerCase(), /\.natureGirlMessage\s*=\s*(\w+)/.exec(m[2] ?? '')?.[1] ?? '']));

  return { maniac, gambler, natureGirl };
};
