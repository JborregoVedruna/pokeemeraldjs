import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SPECIAL_ACTIONS, type GameConfig } from '@pokejs/core';

/**
 * Cobertura de los `special` de los scripts exportados (CLAUDE.md, FASE 15 tanda 5): cada `special` /
 * `specialvar` tiene una acción del motor, está en una de las tablas de datos de GameConfig.specials (o en las
 * de RotatingNpc / TrendyPhrase), se ignora a propósito, o está aquí abajo como pendiente de su fase.
 * Regla: los `special` nuevos se añaden con una acción genérica en core y su nombre en emeraldSpecials.ts.
 */
const PENDING: Readonly<Record<string, readonly string[]>> = {
  // FASE 16 (por tandas; ver CLAUDE.md).
  // FASE 18 por tandas: 2) tiempo de las Rutas 119 y 123; 3) puertas giratorias del gimnasio de Fortree;
  // 5) Lilycove: grandes almacenes (ascensor y lotería), Olvida-movimientos, club de fans y sus entrevistas de TV, y la
  // dama de Lilycove (concurso de preguntas y favores; la de concursos es de la FASE 20).
  'FASE 18': [
    'SetRoute119Weather', 'SetRoute123Weather', 'IsGrassTypeInParty',
    'RotatingGate_InitPuzzle', 'RotatingGate_InitPuzzleAndGraphics',
    'CloseDeptStoreElevatorWindow', 'GetDeptStoreDefaultFloorChoice', 'MoveElevator', 'SetDeptStoreFloor', 'ShowDeptStoreElevatorFloorSelect',
    'BufferLottoTicketNumber', 'DoLotteryCornerComputerEffect', 'EndLotteryCornerComputerEffect', 'PickLotteryCornerTicket',
    'RetrieveLotteryNumber', 'TryPutLotteryWinnerReportOnAir', 'GetPlayerTrainerIdOnesDigit', 'ScriptCheckFreePokemonStorageSpace',
    'BufferMoveDeleterNicknameAndMove', 'GetNumMovesSelectedMonHas', 'IsLastMonThatKnowsSurf', 'MoveDeleterChooseMoveToForget', 'MoveDeleterForgetMove',
    'InterviewAfter', 'InterviewBefore', 'BufferFanClubTrainerName', 'GetNumFansOfPlayerInTrainerFanClub', 'IsFanClubMemberFanOfPlayer',
    'PutFanClubSpecialOnTheAir', 'ShouldHideFanClubInterviewer', 'TryLoseFansFromPlayTime', 'TryPutTrainerFanClubOnAir',
    'Script_GetLilycoveLadyId', 'SetLilycoveLadyGfx',
    'BufferFavorLadyItemName', 'BufferFavorLadyPlayerName', 'BufferFavorLadyRequest', 'DidFavorLadyLikeItem', 'FavorLadyGetPrize',
    'GetFavorLadyState', 'HasAnotherPlayerGivenFavorLadyItem', 'IsFavorLadyThresholdMet', 'Script_DoesFavorLadyLikeItem',
    'Script_FavorLadyOpenBagMenu', 'SetFavorLadyState_Complete',
    'BufferQuizAuthorNameAndCheckIfLady', 'BufferQuizCorrectAnswer', 'BufferQuizPrizeItem', 'BufferQuizPrizeName', 'ClearQuizLadyPlayerAnswer',
    'ClearQuizLadyQuestionAndAnswer', 'GetQuizAuthor', 'GetQuizLadyState', 'IsQuizAnswerCorrect', 'IsQuizLadyWaitingForChallenger',
    'QuizLadyGetPlayerAnswer', 'QuizLadyPickNewQuestion', 'QuizLadyRecordCustomQuizData', 'QuizLadySetCustomQuestion',
    'QuizLadySetWaitingForChallenger', 'QuizLadyShowQuizQuestion', 'QuizLadyTakePrizeForCustomQuiz', 'Script_QuizLadyOpenBagMenu',
    'SetQuizLadyState_Complete', 'SetQuizLadyState_GivePrize',
  ],
  // Zona Safari.
  'FASE 19': ['EnterSafariMode'],
  // Concursos, licuadora, Pokéblocks, cuadros del museo y la dama de Lilycove de concursos.
  'FASE 20': [
    'BufferContestWinnerMonName', 'CountPlayerMuseumPaintings', 'DoBerryBlending', 'DoContestHallWarp', 'GetContestLadyCategory',
    'GetContestLadyMonSpecies', 'GetContestPlayerId', 'GetFirstFreePokeblockSlot', 'GiveMonArtistRibbon', 'HasPlayerGivenContestLadyPokeblock',
    'IsContestDebugActive', 'IsContestWithRSPlayer', 'OpenPokeblockCaseForContestLady', 'PutLilycoveContestLadyShowOnTheAir',
    'RemoveRecordsWindow', 'SaveMuseumContestPainting', 'Script_BufferContestLadyCategoryAndMonName', 'SetContestCategoryStringVarForInterview',
    'SetContestLadyGivenPokeblock', 'SetContestTrainerGfxIds', 'ShouldContestLadyShowGoOnAir', 'ShowBerryBlenderRecordWindow', 'TryEnterContestMon',
  ],
  // Salón de la Fama en el PC, Latios/Latias errantes, el tiempo anormal (Groudon/Kyogre), el S.S. Tidal y el diploma.
  'FASE 22': [
    'AccessHallOfFamePC', 'InitRoamer', 'CreateAbnormalWeatherEvent', 'GetAbnormalWeatherMapNameAndType',
    'GetLilycoveSSTidalSelection', 'ScriptMenu_CreateLilycoveSSTidalMultichoice', 'Special_ShowDiploma',
  ],
  // Vestíbulos del Frente Batalla.
  'FASE 23': ['SaveGame'],
  // Cable, Salón Unión, mezcla de registros y Regalo Misterioso.
  'FASE MULTIJUGADOR': [
    'CloseLink', 'DoCableClubWarp', 'LoadPlayerBag', 'RunUnionRoom', 'Script_ResetUnionRoomTrade', 'SetCableClubWarp',
    'TryBattleLinkup', 'TryBecomeLinkLeader', 'TryJoinLinkGroup', 'TryRecordMixLinkup', 'TryTradeLinkup',
    'ValidateMixingGameLanguage', 'ValidateSavedWonderCard',
    // Bases secretas de otros jugadores (llegan por mezcla de registros): combates contra su dueño y el REGISTRO.
    'DeclinedSecretBaseBattle', 'DoSpecialTrainerBattle', 'DrewSecretBaseBattle', 'GetSecretBaseOwnerAndState',
    'LostSecretBaseBattle', 'PrepSecretBaseBattleFlags', 'SetBattledOwnerFromResult', 'ShowSecretBaseRegistryMenu',
    'WonSecretBaseBattle',
    // Concursos y licuadora por cable.
    'ClearLinkContestFlags', 'GetLinkPartnerNames', 'SetLinkContestPlayerGfx', 'SpawnLinkPartnerObjectEvent', 'TryBerryBlenderLinkup',
    'TryContestEModeLinkup', 'TryContestGModeLinkup',
  ],
};

const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../../../apps/web/public/data/${name}`, import.meta.url), 'utf8')) as T;

interface ScriptsJson {
  readonly labels: Readonly<Record<string, { readonly kind: string; readonly commands?: readonly { readonly op: string; readonly args: readonly unknown[] }[] }>>;
}

describe('cobertura de los special de los scripts', () => {
  const config = read<GameConfig>('game_config.json');
  const scripts = read<ScriptsJson>('scripts.json');
  const used = new Set<string>();
  for (const label of Object.values(scripts.labels)) {
    for (const cmd of label.commands ?? []) {
      const name = cmd.op === 'special' ? cmd.args[0] : cmd.op === 'specialvar' ? cmd.args[1] : undefined;
      if (typeof name === 'string') used.add(name);
    }
  }
  const sp = config.specials;
  const tables: readonly Readonly<Record<string, unknown>>[] = [
    sp.actions, sp.genderedStrings, sp.menus, sp.metatileTables, sp.metatileRemaps, sp.frontMetatile, sp.conditionals,
    sp.mapLocalIds, sp.constantResults ?? {}, sp.flagSpecials ?? {}, sp.notAtMap ?? {}, sp.respawnResets, sp.narrations,
    sp.randomFlags ?? {}, sp.cameraShakes ?? {}, sp.objectDescents ?? {}, sp.fallingSprites ?? {},
    config.rotatingNpc.specials, config.easyChat.trendyPhrase.specials,
  ];
  const pending = new Set(Object.values(PENDING).flat());
  const handled = (name: string): boolean => sp.ignored.includes(name) || tables.some((t) => Object.hasOwn(t, name));

  it('todo special tiene acción, tabla, está ignorado o pendiente de su fase', () => {
    const missing = [...used].filter((n) => !handled(n) && !pending.has(n)).sort();
    expect(missing).toEqual([]);
  });

  it('los pendientes siguen usándose y no tienen ya acción (si no, hay que quitarlos de la lista)', () => {
    const stale = [...pending].filter((n) => !used.has(n) || handled(n)).sort();
    expect(stale).toEqual([]);
  });

  it('cada special de la tabla apunta a una acción que existe en el motor', () => {
    const known = new Set<string>(SPECIAL_ACTIONS);
    const unknown = Object.entries(sp.actions).filter(([, action]) => !known.has(action));
    expect(unknown).toEqual([]);
  });
});
