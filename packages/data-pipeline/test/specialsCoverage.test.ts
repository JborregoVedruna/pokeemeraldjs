import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SPECIAL_ACTIONS, type GameConfig } from '@pokejs/core';
import { layeredFile } from '../../pokeengine/files/layers.mjs';

const publicOf = (game: string): string => fileURLToPath(new URL(`../../${game}/public`, import.meta.url));

/**
 * Cobertura de los `special` de los scripts exportados (CLAUDE.md, sección 4; docs/historico.md, FASE 15 tanda 5): cada `special` /
 * `specialvar` tiene una acción del motor, está en una de las tablas de datos de GameConfig.specials (o en las
 * de RotatingNpc / TrendyPhrase), se ignora a propósito, o está aquí abajo como pendiente de su fase.
 * Regla: los `special` nuevos se añaden con una acción genérica en core y su nombre en la tabla del juego (emeraldSpecials.ts, kanto.ts).
 */
const EMERALD_PENDING: Readonly<Record<string, readonly string[]>> = {
  // Cable, Salón Unión, mezcla de registros y Regalo Misterioso.
  'FASE MULTIJUGADOR': [
    // La Torre Batalla múltiple por cable (FASE 23).
    'BattleTowerReconnectLink', 'LinkRetireStatusWithBattleTowerPartner', 'SaveForBattleTowerLink',
    'SetBattleTowerLinkPlayerGfx', 'TrySetBattleTowerLinkType',
    'CloseLink', 'DoCableClubWarp', 'LoadPlayerBag', 'RunUnionRoom', 'Script_ResetUnionRoomTrade', 'SetCableClubWarp',
    'TryBattleLinkup', 'TryBecomeLinkLeader', 'TryJoinLinkGroup', 'TryRecordMixLinkup', 'TryTradeLinkup',
    'ValidateMixingGameLanguage', 'ValidateSavedWonderCard',
    // Las salas de conexión: sentarse a combatir o a intercambiar y mezclar registros; las recepcionistas que miran al
    // jugador (callnative de link_scripts).
    'ColosseumPlayerSpotTriggered', 'PlayerEnteredTradeSeat', 'RecordMixingPlayerSpotTriggered', 'Script_ClearHeldMovement', 'Script_FacePlayer',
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
/** Los de Rojo Fuego: solo lo que necesita a otro jugador. */
const FIRERED_PENDING: typeof EMERALD_PENDING = {
  'FASE MULTIJUGADOR': [
    // El Club de Cable, el Salón Unión, la mezcla de registros y el Regalo Misterioso.
    'CloseLink', 'ColosseumPlayerSpotTriggered', 'DoCableClubWarp', 'LoadPlayerBag', 'PlayerEnteredTradeSeat', 'RunUnionRoom', 'Script_ClearHeldMovement', 'Script_FacePlayer',
    'Script_ResetUnionRoomTrade', 'SetCableClubWarp', 'ShowWirelessCommunicationScreen', 'TryBattleLinkup', 'TryBecomeLinkLeader', 'TryJoinLinkGroup', 'TryRecordMixLinkup',
    'TryTradeLinkup', 'ValidateMixingGameLanguage', 'ValidateSavedWonderCard',
    // El entrenador del e-Reader (Isla Séptima).
    'BufferEReaderTrainerName', 'CopyEReaderTrainerGreeting', 'DoSpecialTrainerBattle', 'SetEReaderTrainerGfxId', 'ValidateEReaderTrainer',
    // Los minijuegos inalámbricos de la Isla Segunda.
    'ChooseMonForWirelessMinigame', 'IsDodrioInParty', 'IsPokemonJumpSpeciesInParty',
  ],
};
/** Cada juego con sus datos, si están extraídos. */
const GAMES = [
  { game: 'pokeemerald', pending: EMERALD_PENDING }, { game: 'pokefirered', pending: FIRERED_PENDING },
].filter(({ game }) => existsSync(`${publicOf(game)}/data/scripts.json`));

const read = <T>(game: string, name: string): T => JSON.parse(readFileSync(layeredFile(publicOf(game), `data/${name}`)!, 'utf8')) as T;

interface ScriptsJson {
  readonly labels: Readonly<Record<string, { readonly kind: string; readonly commands?: readonly { readonly op: string; readonly args: readonly unknown[] }[] }>>;
}

describe.each(GAMES)('cobertura de los special de los scripts de $game', ({ game, pending: waiting }) => {
  const config = read<GameConfig>(game, 'game_config.json');
  const scripts = read<ScriptsJson>(game, 'scripts.json');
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
    sp.mapLocalIds, sp.constantResults ?? {}, sp.hourFlags ?? {}, sp.sizeRecords ?? {}, sp.recordBoards ?? {}, sp.flagSpecials ?? {}, sp.partyOrder ?? {}, sp.notAtMap ?? {}, sp.respawnResets, sp.demoBattles,
    sp.randomFlags ?? {}, sp.weatherCycles ?? {}, sp.partyHasType ?? {}, sp.dynamicWarpVars ?? {}, sp.cameraShakes ?? {}, sp.objectDescents ?? {}, sp.fallingSprites ?? {}, sp.soundLoops ?? {}, sp.tileCycles ?? {},
    config.rotatingNpc.specials, config.easyChat.trendyPhrase.specials,
  ];
  const pending = new Set(Object.values(waiting).flat());
  const handled = (name: string): boolean => sp.ignored.includes(name) || tables.some((t) => Object.hasOwn(t, name));

  it('todo special tiene acción, tabla, está ignorado o pendiente de su fase', () => {
    const missing = [...used].filter((n) => !handled(n) && !pending.has(n)).sort();
    expect(missing).toEqual([]);
  });

  it('los pendientes siguen usándose y no tienen ya acción (si no, hay que quitarlos de la lista)', () => {
    const stale = [...pending].filter((n) => !used.has(n) || handled(n)).sort();
    expect(stale).toEqual([]);
  });

  it('ningún special con acción está también ignorado (el motor mira antes la lista de ignorados)', () => {
    expect(sp.ignored.filter((name) => Object.hasOwn(sp.actions, name))).toEqual([]);
  });

  it('cada special de la tabla apunta a una acción que existe en el motor', () => {
    const known = new Set<string>(SPECIAL_ACTIONS);
    const unknown = Object.entries(sp.actions).filter(([, action]) => !known.has(action));
    expect(unknown).toEqual([]);
  });
});

describe.each(GAMES)('menús multichoice de los scripts de $game', ({ game }) => {
  it('todo multichoice de los scripts exportados tiene su menú (MULTI_* por nombre)', () => {
    const scripts = read<{ labels: Record<string, { kind: string; commands?: { op: string; args: unknown[] }[] }>; multichoices: Record<string, string[]> }>(game, 'scripts.json');
    const used = new Set<unknown>();
    for (const l of Object.values(scripts.labels)) for (const c of l.commands ?? []) if (c.op.startsWith('multichoice')) used.add(c.args[2]);
    const missing = [...used].filter((m) => typeof m !== 'string' || !scripts.multichoices[m]);
    expect(missing).toEqual([]);
  });
});
