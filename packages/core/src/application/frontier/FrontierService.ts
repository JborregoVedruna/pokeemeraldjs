import type { GameConfig } from '../../domain/config/GameConfig';
import {
  battlePointsFor, brainStatus, currentStreak, EMPTY_FRONTIER, eligibleMons, incrementStreak, partySizeFor, symbolCount,
  type FrontierState,
} from '../../domain/frontier/Frontier';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import type { Species, SpeciesId } from '../../domain/pokemon/Species';
import { rawText } from '../../shared/Texts';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';

type FrontierConfig = NonNullable<GameConfig['frontier']>;

/** Lo que devuelve una función al script: variables (VAR_RESULT, VAR_TEMP_*, VAR_0x8004…) y STR_VAR_n. */
export interface FrontierCallResult {
  readonly temps?: Readonly<Record<string, number>>;
  readonly strVars?: Readonly<Record<number, string>>;
  /** FRONTIER_UTIL_FUNC_SOFT_RESET: reiniciar el juego. */
  readonly softReset?: boolean;
}

/**
 * Lo común del Frente Batalla (frontier_util.c): CallFrontierUtilFunc, los Puntos de Batalla y el equipo elegido para
 * el reto (que sustituye al equipo mientras dura y vuelve a él al acabar).
 */
export class FrontierService {
  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
  ) {}

  /** El Frente Batalla de la partida. */
  state(): FrontierState {
    return this.session.requirePlayer().data.frontier ?? EMPTY_FRONTIER;
  }

  /** Guarda el Frente en la partida. */
  private save(state: FrontierState): void {
    this.session.player = this.session.requirePlayer().with({ frontier: state });
  }

  /** En qué instalación está (VAR_FRONTIER_FACILITY). */
  private facility(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.facilityVar ?? 'VAR_FRONTIER_FACILITY');
  }

  /** Con qué modo de combate juega. */
  private mode(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.battleModeVar ?? 'VAR_FRONTIER_BATTLE_MODE');
  }

  /** IsTrainerFrontierBrain: el combate de ahora es contra el Ás. */
  private isBrain(config: FrontierConfig): boolean {
    return this.session.pendingTrainerBattle?.trainerId === config.frontierBrainTrainer || this.lastWasBrain;
  }

  /** Guarda el último combate en la partida y dice si había alguno (lo pone createGameApplication). */
  recordBattle: (() => boolean) | null = null;

  /** Si el último combate de instalación fue contra el Ás (para GiveBattlePoints tras volver). */
  lastWasBrain = false;

  /** Los PB del jugador (GetFrontierBattlePoints). */
  battlePoints(): number {
    return this.state().battlePoints;
  }

  /** GiveFrontierBattlePoints / TakeFrontierBattlePoints (VAR_0x8004 PB). */
  addBattlePoints(config: FrontierConfig, amount: number): void {
    const state = this.state();
    const max = config.maxPoints ?? 9999;
    this.save({ ...state, battlePoints: Math.max(0, Math.min(max, state.battlePoints + amount)), cardBattlePoints: Math.min(0xffff, state.cardBattlePoints + Math.max(0, amount)) });
  }

  /** ChoosePartyForBattleFrontier: los elegidos (puestos desde 0) quedan como el orden del reto (gSelectedOrderFromParty). */
  chosenOrder: number[] = [];

  /** Cuántos se eligen en la instalación y modo de ahora, y cuáles pueden entrar. */
  async selection(config: FrontierConfig): Promise<{ readonly count: number; readonly eligible: readonly number[] }> {
    const facility = this.facility(config);
    const party = this.session.requirePlayer().data.party;
    const banned = await this.bannedSet();
    const eligible = eligibleMons(party, this.state().lvlMode, config.maxLevel50 ?? 50, (id) => banned.has(id), config.facilities?.[facility] === 'pyramid');
    return { count: partySizeFor(config, facility, this.mode(config)), eligible };
  }

  private banned: Promise<Set<string>> | null = null;
  /** Las especies que no pueden entrar en el Frente (gFrontierBannedSpecies). */
  private bannedSet(): Promise<Set<string>> {
    this.banned ??= this.repository.getAllSpecies().then((all) => new Set([...all.values()].filter((s) => s.frontierBanned).map((s) => String(s.id)))).catch(() => new Set());
    return this.banned;
  }

  /** MakeCaughtBannedSpeciesList: las especies prohibidas que se han capturado (la de base de cada una), por orden. */
  async caughtBanned(): Promise<readonly Species[]> {
    const all = await this.repository.getAllSpecies().catch(() => new Map<string, Species>());
    const caught = new Set(this.session.requirePlayer().data.pokedex.caught.map(String));
    return [...all.values()].filter((s) => s.frontierBanned && !s.baseSpecies && caught.has(String(s.id))).sort((a, b) => a.nationalDex - b.nationalDex);
  }

  /** Lo que CheckPartyIneligibility deja en STR_VAR_1: cuántas de las capturadas están prohibidas y cuáles van en el equipo. */
  private async ineligibleText(): Promise<string> {
    const raw = (key: string): string => rawText(key) ?? '';
    const caught = (await this.caughtBanned()).length;
    const all = await this.repository.getAllSpecies().catch(() => new Map<string, Species>());
    const banned = await this.bannedSet();
    const isBanned = (id: string): boolean => banned.has(String((all as ReadonlyMap<string, Species>).get(id)?.baseSpecies ?? id));
    const own = [...new Set(this.session.requirePlayer().data.party.filter((m) => !m.isEgg).map((m) => String(m.speciesId)))].filter(isBanned);
    // AppendCaughtBannedMonSpeciesName: "A, B,\nC y D".
    const list = own.map((id, i) => {
      const n = i + 1;
      const join = n === 1 ? '' : raw(n === own.length ? 'gText_SpaceAndSpace' : 'gText_CommaSpace');
      return `${join}${n === 3 ? '\\n' : n === 6 ? '\\l' : ''}${(all as ReadonlyMap<string, Species>).get(id)?.name ?? ''}`;
    });
    return `${caught === 0 ? raw('gText_FrontierFacilityAreInelegible') : raw('gText_FrontierFacilityTotalCaughtSpeciesBanned').replace('{STR_VAR_2}', String(caught))}${own.length > 0 ? raw('gText_FrontierFacilityIncluding') + list.join('') : ''}`;
  }

  /** CallFrontierUtilFunc: la función de VAR_0x8004 con sus argumentos en VAR_0x8005 y VAR_0x8006. */
  async call(config: FrontierConfig, temps: Readonly<Record<string, number>>, lastBattleOutcome: number): Promise<FrontierCallResult> {
    const f = config.functions ?? {};
    const d = config.dataIds ?? {};
    const fn = temps['VAR_0x8004'] ?? 0;
    const arg = temps['VAR_0x8005'] ?? 0;
    const value = temps['VAR_0x8006'] ?? 0;
    const player = this.session.requirePlayer();
    const facility = this.facility(config);
    const mode = this.mode(config);
    let state = this.state();
    const symbols = symbolCount(config, facility, (flag) => player.hasFlag(flag));
    const brain = config.brains?.[facility];
    const heardBit = brain?.battledBit[Math.min(1, symbols)] ?? 0;
    switch (fn) {
      case f['getStatus']: {
        // GetChallengeStatus: VAR_TEMP_CHALLENGE_STATUS = el estado (0xFF si no hay), para los ON_FRAME.
        const status = state.challengeStatus;
        // FrontierGamblerSetWonOrLost: si se apostó por este reto, ganado (WON) o perdido (SAVING sin guardar, LOST).
        const cs = config.challengeStatus ?? {};
        const g = config.lounges?.gambler;
        if (g && status !== 0 && status !== cs['paused'] && player.getVar(g.stateVar) === g.states.placedBet) {
          const bet = g.challenges[player.getVar(g.setVar)];
          const mode = player.getVar(config.battleModeVar ?? 'VAR_FRONTIER_BATTLE_MODE');
          if (bet && config.facilities?.[facility] === bet.facility && config.modes?.[bet.mode] === mode) {
            this.session.player = this.session.requirePlayer().setVar(g.stateVar, status === cs['won'] ? g.states.won : g.states.lost);
          }
        }
        return { temps: { [config.challengeStatusVar ?? 'VAR_TEMP_0']: status === 0 ? 0xff : status } };
      }
      case f['getData']: {
        const result =
          arg === d['challengeStatus'] ? state.challengeStatus
            : arg === d['lvlMode'] ? state.lvlMode
              : arg === d['battleNum'] ? state.battleNum
                : arg === d['paused'] ? Number(state.challengePaused)
                  : arg === d['battleOutcome'] ? lastBattleOutcome
                    : arg === d['recordDisabled'] ? Number(state.disableRecordBattle)
                      : arg === d['heardBrainSpeech'] ? state.battledBrainFlags & heardBit
                        : 0;
        return { temps: { VAR_RESULT: result } };
      }
      case f['setData']: {
        if (arg === d['challengeStatus']) state = { ...state, challengeStatus: value };
        else if (arg === d['lvlMode']) state = { ...state, lvlMode: value };
        else if (arg === d['battleNum']) state = { ...state, battleNum: value };
        else if (arg === d['paused']) state = { ...state, challengePaused: value !== 0 };
        else if (arg === d['selectedMonOrder']) state = { ...state, selectedPartyMons: this.chosenOrder.map((i) => i + 1) };
        else if (arg === d['recordDisabled']) state = { ...state, disableRecordBattle: value !== 0 };
        else if (arg === d['heardBrainSpeech']) state = { ...state, battledBrainFlags: state.battledBrainFlags | heardBit };
        this.save(state);
        return {};
      }
      case f['setPartyOrder']: {
        // SetSelectedPartyOrder + ReducePlayerPartyToSelectedMons: se lucha con los VAR_0x8005 primeros elegidos; el
        // equipo entero se guarda para el final.
        const full = state.savedParty ?? player.data.party;
        const chosen = state.selectedPartyMons.slice(0, arg).map((n) => full[n - 1]).filter((m): m is PokemonData => !!m);
        this.save({ ...state, savedParty: full });
        this.session.player = this.session.requirePlayer().with({ party: chosen });
        return {};
      }
      case f['softReset']:
        return { softReset: true };
      case f['saveParty']: {
        // SaveSelectedParty: lo que cambió en los elegidos (PS, PP, experiencia…) vuelve al equipo entero, y este al jugador.
        const full = state.savedParty ? [...state.savedParty] : [...player.data.party];
        state.selectedPartyMons.forEach((n, i) => {
          const mon = player.data.party[i];
          if (mon && n >= 1 && n <= full.length) full[n - 1] = mon;
        });
        this.save({ ...state, savedParty: null });
        this.session.player = this.session.requirePlayer().with({ party: full });
        return {};
      }
      case f['getBrainStatus']:
        return { temps: { VAR_RESULT: brainStatus(config, facility, mode, currentStreak(state, config, facility, mode), symbols) } };
      case f['isBrain']:
        return { temps: { VAR_RESULT: this.isBrain(config) ? 1 : 0 } };
      case f['giveBattlePoints']: {
        const points = battlePointsFor(config, facility, mode, currentStreak(state, config, facility, mode), this.isBrain(config));
        const max = config.maxPoints ?? 9999;
        this.save({ ...state, battlePoints: Math.min(max, state.battlePoints + points), cardBattlePoints: Math.min(0xffff, state.cardBattlePoints + points) });
        return { strVars: { 0: String(points) } };
      }
      case f['getFacilitySymbols']:
        return { temps: { VAR_RESULT: symbols } };
      case f['giveFacilitySymbol']: {
        const flags = config.symbolFlags?.[facility];
        const flag = flags?.[symbols === 0 ? 0 : 1];
        if (flag) this.session.player = player.setFlag(flag);
        return {};
      }
      case f['checkIneligible']: {
        // CheckPartyIneligibility: VAR_RESULT trae el modo de nivel; VAR_0x8004 = TRUE si no hay bastantes.
        const lvlMode = temps['VAR_RESULT'] ?? state.lvlMode;
        const banned = await this.bannedSet();
        const eligible = eligibleMons(player.data.party, lvlMode, config.maxLevel50 ?? 50, (id) => banned.has(id), config.facilities?.[facility] === 'pyramid');
        if (eligible.length < partySizeFor(config, facility, mode)) return { temps: { VAR_0x8004: 1, VAR_0x8005: (await this.caughtBanned()).length }, strVars: { 0: await this.ineligibleText() } };
        this.save({ ...state, lvlMode });
        return { temps: { VAR_0x8004: 0 } };
      }
      case f['incrementStreak']:
        this.save(incrementStreak(state, config, facility, mode));
        return {};
      case f['restoreHeldItems']: {
        // RestoreHeldItems: los objetos de antes del reto vuelven a los elegidos.
        const full = state.savedParty ?? [];
        const party = player.data.party.map((mon, i) => {
          const original = full[(state.selectedPartyMons[i] ?? 0) - 1];
          if (!original) return mon;
          const { heldItemId: _item, ...rest } = mon;
          return original.heldItemId ? { ...rest, heldItemId: original.heldItemId } : rest;
        });
        this.session.player = player.with({ party: party as PokemonData[] });
        return {};
      }
      case f['saveBattle']:
        // SaveRecordBattle: el último combate se guarda y no se puede volver a pedir hasta el siguiente.
        this.save({ ...state, disableRecordBattle: true });
        return { temps: { VAR_RESULT: this.recordBattle?.() ? 1 : 0 } };
      case f['resetSketchMoves']:
        // ResetSketchedMoves: los movimientos aprendidos con Esquema durante el reto vuelven a ser Esquema.
        return {};
      case f['checkBattleType']:
      case f['checkVisitTrainer']:
      case f['checkAirTvShow']:
        // Tipo de combate grabado, el entrenador del e-Reader y el programa del Frente: no se dan jugando solo.
        return { temps: { VAR_RESULT: 0 } };
      default:
        return {};
    }
  }

  /** La instalación, sus símbolos y la racha de ahora (para el equipo del Ás). */
  brainContext(config: FrontierConfig): { readonly facility: number; readonly symbols: number; readonly streak: number } {
    const facility = this.facility(config);
    const player = this.session.requirePlayer();
    return { facility, symbols: symbolCount(config, facility, (f) => player.hasFlag(f)), streak: currentStreak(this.state(), config, facility, this.mode(config)) };
  }

  /** LoadPlayerParty: el equipo entero de antes del reto vuelve (lo que cambió en los elegidos se pierde). */
  restoreParty(): void {
    const state = this.state();
    if (!state.savedParty) return;
    this.session.player = this.session.requirePlayer().with({ party: state.savedParty });
    this.save({ ...state, savedParty: null });
  }

  /** La especie no puede entrar (para las listas de elegir). */
  async isBanned(speciesId: SpeciesId): Promise<boolean> {
    return (await this.bannedSet()).has(String(speciesId));
  }
}
