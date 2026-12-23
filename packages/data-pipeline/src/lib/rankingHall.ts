import type { SourceContext } from './SourceContext';

/**
 * El Salón de Clasificación (frontier_util.c, record_mixing.c): para cada RANKING_HALL_*, de qué instalación y modo es
 * el récord (GetPlayerHallRecords), el nombre y el modo del título (sRecordsWindowChallengeTexts) y el texto de la racha
 * (sHallFacilityToRecordsText).
 */
export const readRankingHall = (source: SourceContext): { readonly facility: string; readonly mode: string; readonly name: string; readonly title: string; readonly streak: string }[] => {
  const fu = source.read('src/frontier_util.c');
  const rm = source.read('src/record_mixing.c');
  const ids = new Map([...source.read('include/constants/battle_frontier.h').matchAll(/#define\s+(RANKING_HALL_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
  const table = (name: string): Map<string, string[]> => {
    const body = new RegExp(String.raw`${name}\[\](?:\[\d+\])?\s*=\s*\{([\s\S]*?)\n\};`).exec(fu)?.[1] ?? '';
    return new Map([...body.matchAll(/\[(RANKING_HALL_\w+)\]\s*=\s*\{?\s*([^}\n]*?)\s*\}?,?\s*$/gm)].map((m) => [m[1] ?? '', (m[2] ?? '').split(',').map((x) => x.trim()).filter(Boolean)]));
  };
  const challenge = table('sRecordsWindowChallengeTexts');
  const streak = table('sHallFacilityToRecordsText');
  const players = /void GetPlayerHallRecords[\s\S]*?\n\}/.exec(rm)?.[0] ?? '';
  const out: { facility: string; mode: string; name: string; title: string; streak: string }[] = [];
  for (const [name, id] of ids) {
    // onePlayer[RANKING_HALL_X][i].winStreak = gSaveBlock2Ptr->frontier.<instalación>Record(Win)Streaks[FRONTIER_MODE_Y][i];
    const src = name === 'RANKING_HALL_TOWER_LINK'
      ? /twoPlayers\[i\]\.winStreak\s*=\s*gSaveBlock2Ptr->frontier\.(\w+?)Record\w*\[FRONTIER_MODE_(\w+)\]/.exec(players)
      : new RegExp(String.raw`onePlayer\[${name}\]\[i\]\.winStreak\s*=\s*gSaveBlock2Ptr->frontier\.(\w+?)Record\w*(?:\[FRONTIER_MODE_(\w+)\])?\[i\]`).exec(players);
    const [nameText = '', titleText = ''] = challenge.get(name) ?? [];
    out[id] = {
      facility: src?.[1] ?? '',
      mode: (src?.[2] ?? 'SINGLES').toLowerCase().replace(/_(\w)/g, (_, c: string) => c.toUpperCase()),
      name: nameText,
      title: titleText,
      streak: streak.get(name)?.[0] ?? '',
    };
  }
  return out;
};
