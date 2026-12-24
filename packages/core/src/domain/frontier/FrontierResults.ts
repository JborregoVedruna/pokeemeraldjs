import type { GameConfig } from '../config/GameConfig';
import { streakKey, type FrontierState } from './Frontier';

type FrontierConfig = NonNullable<GameConfig['frontier']>;

/**
 * Las ventanas de resultados del Frente (ShowFacilityResultsWindow, frontier_util.c): el título de la instalación y,
 * para el nivel 50 y el abierto, la racha de ahora (o la anterior), el récord y lo propio de cada una (torneos del
 * Domo, salas del Pike, alquileres de la Fábrica…). Cada línea lleva la clave de su texto y sus variables; el título
 * va centrado.
 */
export interface ResultsLine {
  readonly key: string;
  readonly vars?: Readonly<Record<string, string | number>>;
  /** Variables que son a su vez una clave de texto (el nombre de la instalación del Salón de Clasificación). */
  readonly varKeys?: Readonly<Record<string, string>>;
  readonly x?: number;
  readonly y: number;
  /** Con `right`, `x` es el borde derecho (GetStringRightAlignXOffset). */
  readonly align?: 'right';
}

/** sRankingHallRecordsWindowTemplate: 26×17 casillas en 2,1. */
export const RANKING_HALL_WINDOW = { left: 2, top: 1, width: 26, height: 17 } as const;

/**
 * PrintHallRecords: el título (instalación y modo), el modo de nivel a la derecha (hasta 208) y los tres puestos
 * ("1.", "2.", "3." en x 8 y filas de 40 px desde la 33). Jugando solo, el único récord es el del jugador
 * (GetPlayerHallRecords; los demás llegan por mezcla de registros, FASE MULTIJUGADOR): su nombre en x 24 y su racha
 * alineada a la derecha en 200. Los múltiples por cable no tienen récord sin cable.
 */
export const rankingHallLines = (config: FrontierConfig, state: FrontierState, hall: number, lvlMode: number, playerName: string): ResultsLine[] => {
  const h = config.rankingHall?.[hall];
  if (!h) return [];
  const facility = (config.facilities ?? []).indexOf(h.facility);
  const mode = config.modes?.[h.mode] ?? 0;
  const record = facility < 0 ? 0 : state.records[streakKey(config, facility, mode, lvlMode)] ?? 0;
  const lines: ResultsLine[] = [
    { key: h.title, varKeys: { STR_VAR_1: h.name }, x: 0, y: 1 },
    { key: lvlMode === 0 ? 'gText_RecordsLv50' : 'gText_RecordsOpenLevel', x: 208, y: 1, align: 'right' },
  ];
  for (let pos = 0; pos < 3; pos++) lines.push({ key: `frontier.ranking_hall_${pos + 1}`, x: 8, y: 8 * (4 + 5 * pos) + 1 });
  if (record > 0 && h.mode !== 'linkMultis') {
    const y = 8 * 4 + 1;
    lines.push({ key: 'frontier.ranking_hall_name', vars: { NAME: playerName }, x: 24, y });
    lines.push({ key: h.streak, vars: { STR_VAR_2: pad4(record) }, x: 200, y, align: 'right' });
  }
  return lines;
};

/** sFrontierResultsWindowTemplate: 28×18 casillas en 1,1. */
export const RESULTS_WINDOW = { left: 1, top: 1, width: 28, height: 18 } as const;

/** La racha guardada: cuántas seguidas y si sigue en curso (winStreakActiveFlags). */
export const activeKey = (config: FrontierConfig, facility: number, mode: number, lvlMode: number): string =>
  `active:${streakKey(config, facility, mode, lvlMode)}`;

/** Un contador propio de una instalación ("total", "rents", "recordRents"…) en `extra`. */
export const counterKey = (name: string, config: FrontierConfig, facility: number, mode: number, lvlMode: number): string =>
  `${name}:${streakKey(config, facility, mode, lvlMode)}`;

/** Un número alineado a la derecha en cuatro cifras (9999 como mucho). */
const pad4 = (n: number): string => String(Math.min(9999, n)).padStart(4, ' ');

/** Las líneas de la ventana de resultados de `facility` en `mode` (ShowXxxResultsWindow). */
export const resultsLines = (config: FrontierConfig, state: FrontierState, facility: number, mode: number): ResultsLine[] => {
  const name = config.facilities?.[facility] ?? '';
  const modes = config.modes ?? {};
  const extra = state.extra ?? {};
  const streak = (lvl: number) => state.streaks[streakKey(config, facility, mode, lvl)] ?? 0;
  const record = (lvl: number) => state.records[streakKey(config, facility, mode, lvl)] ?? 0;
  const active = (lvl: number) => extra[activeKey(config, facility, mode, lvl)] === true;
  const counter = (c: string, lvl: number) => Number(extra[counterKey(c, config, facility, mode, lvl)] ?? 0);
  const label = (lvl: number) => (active(lvl) ? 'gText_Current' : 'gText_Prev');
  const hyphens: ResultsLine = { key: 'frontier.results_hyphens', x: 4, y: 81 };
  // TowerPrintStreak / PalacePrintStreak…: la etiqueta en x1 y "texto: nnnn" en x2.
  const pair = (labelKey: string, valueKey: string, n: number, x1: number, x2: number, y: number): ResultsLine[] => [
    { key: labelKey, x: x1, y },
    { key: valueKey, vars: { STR_VAR_1: pad4(n) }, x: x2, y },
  ];
  const levels = (x: number, y50: number, yOpen: number): ResultsLine[] => [
    { key: 'gText_Lv502', x, y: y50 },
    { key: 'gText_OpenLv', x, y: yOpen },
  ];
  const title = (key: string, row: number): ResultsLine => ({ key, y: row * 8 + 1 });
  switch (name) {
    case 'tower': {
      const t = mode === modes['singles'] ? 'gText_SingleBattleRoomResults' : mode === modes['doubles'] ? 'gText_DoubleBattleRoomResults'
        : mode === modes['multis'] ? 'gText_MultiBattleRoomResults' : 'gText_LinkMultiBattleRoomResults';
      return [title(t, 2), ...levels(16, 49, 97), hyphens,
        ...pair(label(0), 'gText_WinStreak', streak(0), 72, 132, 49), ...pair('gText_Record', 'gText_WinStreak', record(0), 72, 132, 65),
        ...pair(label(1), 'gText_WinStreak', streak(1), 72, 132, 97), ...pair('gText_Record', 'gText_WinStreak', record(1), 72, 132, 113)];
    }
    case 'dome': {
      const t = mode === modes['singles'] ? 'gText_SingleBattleTourneyResults' : 'gText_DoubleBattleTourneyResults';
      return [title(t, 0), ...levels(8, 33, 97), hyphens,
        ...pair(label(0), 'gText_ClearStreak', streak(0), 64, 121, 33), ...pair('gText_Record', 'gText_ClearStreak', record(0), 64, 121, 49),
        ...pair('gText_Total', 'gText_Championships', counter('total', 0), 64, 112, 65),
        ...pair(label(1), 'gText_ClearStreak', streak(1), 64, 121, 97), ...pair('gText_Record', 'gText_ClearStreak', record(1), 64, 121, 113),
        ...pair('gText_Total', 'gText_Championships', counter('total', 1), 64, 112, 129)];
    }
    case 'palace': {
      const t = mode === modes['singles'] ? 'gText_SingleBattleHallResults' : 'gText_DoubleBattleHallResults';
      return [title(t, 2), ...levels(16, 49, 97), hyphens,
        ...pair(label(0), 'gText_WinStreak', streak(0), 72, 131, 49), ...pair('gText_Record', 'gText_WinStreak', record(0), 72, 131, 65),
        ...pair(label(1), 'gText_WinStreak', streak(1), 72, 131, 97), ...pair('gText_Record', 'gText_WinStreak', record(1), 72, 131, 113)];
    }
    case 'pike':
      return [title('gText_BattleChoiceResults', 0), ...levels(8, 33, 97), hyphens,
        ...pair(label(0), 'gText_RoomsCleared', streak(0), 64, 114, 33), ...pair('gText_Record', 'gText_RoomsCleared', record(0), 64, 114, 49),
        ...pair('gText_Total', 'gText_TimesCleared', counter('total', 0), 64, 114, 65),
        ...pair(label(1), 'gText_RoomsCleared', streak(1), 64, 114, 97), ...pair('gText_Record', 'gText_RoomsCleared', record(1), 64, 114, 113),
        ...pair('gText_Total', 'gText_TimesCleared', counter('total', 1), 64, 114, 129)];
    case 'arena':
      return [hyphens, title('gText_SetKOTourneyResults', 2), ...levels(16, 49, 97),
        ...pair(label(0), 'gText_KOsInARow', streak(0), 72, 126, 49), ...pair('gText_Record', 'gText_KOsInARow', record(0), 72, 126, 65),
        ...pair(label(1), 'gText_KOsInARow', streak(1), 72, 126, 97), ...pair('gText_Record', 'gText_KOsInARow', record(1), 72, 126, 113)];
    case 'factory': {
      const t = mode === modes['singles'] ? 'gText_BattleSwapSingleResults' : 'gText_BattleSwapDoubleResults';
      // FactoryPrintStreak: la etiqueta, la racha y las veces que alquiló o cambió.
      const row = (labelKey: string, n: number, rents: number, y: number): ResultsLine[] => [
        ...pair(labelKey, 'gText_WinStreak', n, 8, 64, y), { key: 'gText_TimesVar1', vars: { STR_VAR_1: pad4(rents) }, x: 158, y },
      ];
      return [title(t, 0), ...levels(8, 33, 97), { key: 'gText_RentalSwap', x: 152, y: 33 }, hyphens,
        ...row(label(0), streak(0), counter('rents', 0), 49), ...row('gText_Record', record(0), counter('recordRents', 0), 65),
        ...row(label(1), streak(1), counter('rents', 1), 113), ...row('gText_Record', record(1), counter('recordRents', 1), 129)];
    }
    case 'pyramid':
      return [title('gText_BattleQuestResults', 2), ...levels(8, 49, 97), hyphens,
        ...pair(label(0), 'gText_FloorsCleared', streak(0), 64, 111, 49), ...pair('gText_Record', 'gText_FloorsCleared', record(0), 64, 111, 65),
        ...pair(label(1), 'gText_FloorsCleared', streak(1), 64, 111, 97), ...pair('gText_Record', 'gText_FloorsCleared', record(1), 64, 111, 113)];
    default:
      return [];
  }
};
