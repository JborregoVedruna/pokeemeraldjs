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
  // FASE 21, por tandas (se van quitando al hacerlas).
  // Latios/Latias errantes, el tiempo anormal (Groudon/Kyogre), el S.S. Tidal y el diploma.
  // El Frente Batalla, por tandas.
  'FASE 23': [
    // 2) lo común: CallFrontierUtilFunc, elegir equipo, los Puntos de Batalla y la cámara de las salas.
    'ChoosePartyForBattleFrontier', 'GetFrontierBattlePoints', 'GiveFrontierBattlePoints',
    'TakeFrontierBattlePoints', 'ShowBattlePointsWindow', 'CloseBattlePointsWindow', 'UpdateBattlePointsWindow',
    'OffsetCameraForBattle',
    // 3) la Torre Batalla.
    'CallBattleTowerFunc', 'BufferBattleTowerElevatorFloors', 'TryHideBattleTowerReporter',
    // 4) el Palacio y la Carpa de Verdanturf; 5) la Arena y la Carpa de Fallarbor; 6) la Fábrica y la Carpa de Slateport.
    'CallBattlePalaceFunction', 'CallVerdanturfTentFunction', 'CallBattleArenaFunction', 'CallFallarborTentFunction',
    'CallBattleFactoryFunction', 'CallSlateportTentFunction',
    // 7) el Domo Batalla.
    'CallBattleDomeFunction', 'DoDomeConfetti',
    // 8) la Pirámide Batalla.
    'BattlePyramidChooseMonHeldItems', 'CallBattlePyramidFunction', 'ChooseItemsToTossFromPyramidBag',
    'DoBattlePyramidMonsHaveHeldItem', 'GetBattlePyramidHint', 'TryStoreHeldItemsInPyramidBag', 'ShowMapNamePopup',
    // 9) el Pike Batalla.
    'CallBattlePikeFunction', 'CloseBattlePikeCurtain',
    // 10) el resto: tutores, servicio de canje, Salón de Clasificación y los salones.
    'BufferBattleFrontierTutorMoveName', 'CloseBattleFrontierTutorWindow', 'CloseFrontierExchangeCornerItemIconWindow',
    'ShowFrontierExchangeCornerItemIconWindow', 'ScrollRankingHallRecordsWindow', 'ShowRankingHallRecordsWindow',
    'ShowFrontierGamblerGoMessage', 'ShowFrontierGamblerLookingMessage', 'ShowFrontierManiacMessage',
    'ShowNatureGirlMessage', 'BufferVarsForIVRater',
    // El Aprendiz (apprentice.c).
    'CallApprenticeFunction',
  ],
  // Cable, Salón Unión, mezcla de registros y Regalo Misterioso.
  'FASE MULTIJUGADOR': [
    // La Torre Batalla múltiple por cable (FASE 23).
    'BattleTowerReconnectLink', 'LinkRetireStatusWithBattleTowerPartner', 'SaveForBattleTowerLink',
    'SetBattleTowerLinkPlayerGfx', 'TrySetBattleTowerLinkType',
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
    // Entrenador del e-Reader (casa de los eventos misteriosos de Arrecípolis).
    'BufferEReaderTrainerName', 'CopyEReaderTrainerGreeting', 'SetEReaderTrainerGfxId',
    // Minijuegos inalámbricos del Casino de Mossdeep (solo con adaptador: IsWirelessAdapterConnected es 0).
    'ChooseMonForWirelessMinigame', 'IsDodrioInParty', 'IsPokemonJumpSpeciesInParty',
    // CHAMPION_SAVEWARP: solo lo mira el Salón Unión (para dejar entrar a los campeones).
    'SetChampionSaveWarp',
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
    sp.mapLocalIds, sp.constantResults ?? {}, sp.hourFlags ?? {}, sp.sizeRecords ?? {}, sp.recordBoards ?? {}, sp.flagSpecials ?? {}, sp.partyOrder ?? {}, sp.notAtMap ?? {}, sp.respawnResets, sp.narrations,
    sp.randomFlags ?? {}, sp.weatherCycles ?? {}, sp.partyHasType ?? {}, sp.dynamicWarpVars ?? {}, sp.cameraShakes ?? {}, sp.objectDescents ?? {}, sp.fallingSprites ?? {},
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

describe('menús multichoice de los scripts', () => {
  it('todo multichoice de los scripts exportados tiene su menú (MULTI_* por nombre)', () => {
    const scripts = read<{ labels: Record<string, { kind: string; commands?: { op: string; args: unknown[] }[] }>; multichoices: Record<string, string[]> }>('scripts.json');
    const used = new Set<unknown>();
    for (const l of Object.values(scripts.labels)) for (const c of l.commands ?? []) if (c.op.startsWith('multichoice')) used.add(c.args[2]);
    const missing = [...used].filter((m) => typeof m !== 'string' || !scripts.multichoices[m]);
    expect(missing).toEqual([]);
  });
});
