import type { GameConfig } from '../../domain/config/GameConfig';
import { text } from '../../shared/Texts';
import {
  DOME_BRAIN, DOME_PLAYER, decideRoundWinners, opponentOrder, selectedMons, tournamentIdOfOpponent,
  type DomeEnv, type DomeTournament, type DomeTrainer,
} from '../../domain/frontier/Dome';
import { EMPTY_FRONTIER, fixedIvFor, randomScaledTrainer, streakKey, type FrontierMonData, type FrontierState } from '../../domain/frontier/Frontier';
import { activeKey } from '../../domain/frontier/FrontierResults';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import type { GameSession } from '../session/GameSession';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { BattleTowerService } from './BattleTowerService';
import type { FacilityCallResult } from './FacilityService';

type FrontierConfig = NonNullable<GameConfig['frontier']>;

/** Lo que el runner hace por el Domo: sus pantallas. */
export interface DomeCallResult extends FacilityCallResult {
  /** ShowDomeOpponentInfo / ShowDomeTourneyTree / ShowPreviousDomeTourneyTree / ShowNonInteractiveDomeTourneyTree. */
  readonly screen?: 'opponent' | 'tree' | 'previous' | 'static';
}

/** Las estadísticas de una ficha a un nivel con un IV (CalcDomeMonStats): PS, Ataque, Defensa, Velocidad, At. Esp., Def. Esp. */
export type DomeStatCalc = (mon: FrontierMonData, level: number, iv: number) => Promise<readonly number[]>;

/**
 * El Domo Batalla (battle_dome.c): el torneo de 16 (los participantes, su orden por fuerza, el Ás), los rivales de cada
 * ronda, los combates de la consola, los dos Pokémon que saca cada rival y los datos del reto.
 */
export class DomeService {
  constructor(
    private readonly session: GameSession,
    private readonly random: IRandomPort,
    private readonly tower: BattleTowerService,
  ) {}

  private roll = (n: number): number => this.random.nextInt(Math.max(1, n));

  /** El Frente Batalla de la partida. */
  private state(): FrontierState {
    return this.session.requirePlayer().data.frontier ?? EMPTY_FRONTIER;
  }

  /** Guarda el Frente en la partida. */
  private save(state: FrontierState): void {
    this.session.player = this.session.requirePlayer().with({ frontier: state });
  }

  /** Guarda datos sueltos del Frente en la partida. */
  private setExtra(values: Readonly<Record<string, unknown>>): void {
    const s = this.state();
    this.save({ ...s, extra: { ...(s.extra ?? {}), ...values } });
  }

  /** En qué instalación está (VAR_FRONTIER_FACILITY). */
  private facility(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.facilityVar ?? 'VAR_FRONTIER_FACILITY');
  }

  /** Con qué modo de combate juega. */
  private mode(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.battleModeVar ?? 'VAR_FRONTIER_BATTLE_MODE');
  }

  /** El torneo guardado (o null). */
  tournament(): DomeTournament | null {
    return ((this.state().extra ?? {})['domeTournament'] as DomeTournament | undefined) ?? null;
  }

  /** Guarda el torneo en marcha. */
  private setTournament(t: DomeTournament): void {
    this.setExtra({ domeTournament: t });
  }

  /** El id de entrenador del cuadro como lo conocen los demás servicios (el Ás es el de la config). */
  trainerIdFor(config: FrontierConfig, id: string): string {
    return id === DOME_BRAIN ? config.frontierBrainTrainer ?? id : id;
  }

  /** Los tres Pokémon (especies y movimientos) de un participante, para las cuentas y las fichas. */
  async monsOf(index: number, brainMons?: readonly { readonly speciesId: string; readonly moves: readonly string[] }[]): Promise<{ species: string[]; moves: string[][] }> {
    const t = this.tournament()?.trainers[index];
    if (!t) return { species: [], moves: [] };
    if (t.id === DOME_PLAYER) {
      const pm = this.tournament()?.playerMons ?? [];
      return { species: pm.map((m) => m.species), moves: pm.map((m) => [...m.moves]) };
    }
    if (t.id === DOME_BRAIN) return { species: (brainMons ?? []).map((m) => m.speciesId), moves: (brainMons ?? []).map((m) => [...m.moves]) };
    const roster = (await this.tower.frontierData())?.rosters['frontier'];
    const mons = t.mons.map((k) => roster?.mons[k]).filter((m): m is FrontierMonData => !!m);
    return { species: mons.map((m) => m.speciesId), moves: mons.map((m) => [...m.moves]) };
  }

  /** Las especies y los movimientos de cada participante, para juzgarlos. `brainMons`: los del As del Frente. */
  private async monsTable(brainMons?: readonly { readonly speciesId: string; readonly moves: readonly string[] }[]): Promise<Map<number, { species: string[]; moves: string[][] }>> {
    const t = this.tournament();
    const map = new Map<number, { species: string[]; moves: string[][] }>();
    for (let i = 0; i < (t?.trainers.length ?? 0); i++) map.set(i, await this.monsOf(i, brainMons));
    return map;
  }

  /** CallBattleDomeFunction. */
  async call(config: FrontierConfig, temps: Readonly<Record<string, number>>, env: DomeEnv, stats: DomeStatCalc, chosenOrder: readonly number[], brainReady: boolean, brainMons: readonly { readonly speciesId: string; readonly moves: readonly string[]; readonly heldItemId?: string }[]): Promise<DomeCallResult> {
    const dc = config.dome;
    if (!dc) return {};
    const f = dc.functions;
    const fn = temps['VAR_0x8004'] ?? 0;
    const arg = temps['VAR_0x8005'] ?? 0;
    const value = temps['VAR_0x8006'] ?? 0;
    const state = this.state();
    const facility = this.facility(config);
    const mode = this.mode(config);
    const key = streakKey(config, facility, mode, state.lvlMode);
    const active = activeKey(config, facility, mode, state.lvlMode);
    const modeKey = `${mode}:${state.lvlMode}`;
    const extra = state.extra ?? {};
    switch (fn) {
      case f['init']: {
        const isActive = extra[active] === true;
        this.save({ ...state, challengeStatus: 0, battleNum: 0, challengePaused: false, disableRecordBattle: false, streaks: isActive ? state.streaks : { ...state.streaks, [key]: 0 } });
        this.tower.opponents = [];
        return { dynamicWarpHere: true };
      }
      case f['getData']: {
        const d = dc.data;
        const result = arg === d['winStreak'] ? state.streaks[key] ?? 0
          : arg === d['winStreakActive'] ? (extra[active] === true ? 1 : 0)
            : arg === d['attemptedSingles50'] ? Number(extra['domeAttempted:0:0'] ?? 0)
              : arg === d['attemptedSinglesOpen'] ? Number(extra['domeAttempted:0:1'] ?? 0)
                : arg === d['hasWonSingles50'] ? Number(extra['domeWon:0:0'] ?? 0)
                  : arg === d['hasWonSinglesOpen'] ? Number(extra['domeWon:0:1'] ?? 0)
                    : arg === d['attemptedChallenge'] ? Number(extra[`domeAttempted:${modeKey}`] ?? 0)
                      : arg === d['hasWonChallenge'] ? Number(extra[`domeWon:${modeKey}`] ?? 0)
                        : arg === d['prevTourneyType'] ? Number(extra['domeLvlMode'] ?? 0) * 2 - 3 + Number(extra['domeBattleMode'] ?? 0)
                          : null;
        return result === null ? {} : { temps: { VAR_RESULT: result } };
      }
      case f['setData']: {
        const d = dc.data;
        if (arg === d['winStreak']) this.save({ ...state, streaks: { ...state.streaks, [key]: value } });
        else if (arg === d['winStreakActive']) this.setExtra({ [active]: value !== 0 });
        else if (arg === d['attemptedSingles50']) this.setExtra({ 'domeAttempted:0:0': value });
        else if (arg === d['attemptedSinglesOpen']) this.setExtra({ 'domeAttempted:0:1': value });
        else if (arg === d['hasWonSingles50']) this.setExtra({ 'domeWon:0:0': value });
        else if (arg === d['hasWonSinglesOpen']) this.setExtra({ 'domeWon:0:1': value });
        else if (arg === d['attemptedChallenge']) this.setExtra({ [`domeAttempted:${modeKey}`]: value });
        else if (arg === d['hasWonChallenge']) this.setExtra({ [`domeWon:${modeKey}`]: value });
        else if (arg === d['selectedMons']) this.setExtra({ domeSelected: chosenOrder.map((i) => i + 1) });
        return {};
      }
      case f['getRoundText']:
        return { strVars: { 0: this.roundText(state.battleNum) } };
      case f['getOpponentName']:
        return { strVars: { 0: this.roundText(state.battleNum), 1: await this.nameOf(config, this.opponentIndex(config)) } };
      case f['initOpponentParty']:
        await this.initOpponentParty(config, env, brainMons);
        return {};
      case f['showOpponentInfo']:
        return { screen: 'opponent' };
      case f['showTourneyTree']:
        return { screen: 'tree' };
      case f['showPrevTourneyTree']:
        // ShowPreviousDomeTourneyTree: el modo de nivel de aquel torneo y la ronda final (se quedan así, como en el original).
        this.save({ ...state, lvlMode: Math.max(0, Number(extra['domeLvlMode'] ?? 1) - 1), battleNum: 3 });
        return { screen: 'previous' };
      case f['showStaticTourneyTree']:
        return { screen: 'static' };
      case f['setOpponentId']: {
        const t = this.tournament();
        const i = this.opponentIndex(config);
        this.tower.opponents = t && i >= 0 ? [this.trainerIdFor(config, t.trainers[i]?.id ?? '')] : [];
        return {};
      }
      case f['setOpponentGfx']: {
        const id = this.tower.opponents[0] ?? '';
        const gfx = id === config.frontierBrainTrainer ? config.brains?.[facility]?.gfxNum : (await this.tower.trainerData(id))?.graphicsNum;
        if (gfx !== undefined) this.session.player = this.session.requirePlayer().setVar('VAR_OBJ_GFX_ID_0', gfx);
        return {};
      }
      case f['resolveWinners']:
        await this.resolveWinners(config, arg, env, brainMons);
        return {};
      case f['save']:
        this.save({ ...state, challengeStatus: arg, challengePaused: true });
        return { temps: { [config.challengeStatusVar ?? 'VAR_TEMP_0']: 0 }, save: true };
      case f['incrementStreak']: {
        const next = Math.min(999, (state.streaks[key] ?? 0) + 1);
        const records = { ...state.records };
        if (next > (records[key] ?? 0)) records[key] = next;
        this.save({ ...state, streaks: { ...state.streaks, [key]: next }, records, extra: { ...extra, [`domeChampionships:${modeKey}`]: Math.min(999, Number(extra[`domeChampionships:${modeKey}`] ?? 0) + 1) } });
        return {};
      }
      case f['setTrainers']:
        return {};
      case f['resetSketch']:
        this.resetSketch();
        return {};
      case f['restoreHeldItems']:
        this.restoreHeldItems();
        return {};
      case f['reduceParty']: {
        // ReducePlayerPartyToSelectedMons: se lucha con los dos elegidos (en su orden).
        const party = this.session.requirePlayer().data.party;
        const chosen = chosenOrder.map((i) => party[i]).filter((m): m is PokemonData => !!m);
        if (chosen.length > 0) this.session.player = this.session.requirePlayer().with({ party: chosen });
        return {};
      }
      case f['compareSeeds']: {
        const t = this.tournament();
        const mine = t?.trainers.findIndex((x) => x.id === DOME_PLAYER) ?? 0;
        return { temps: { VAR_RESULT: this.opponentIndex(config) > mine ? 1 : 2 } };
      }
      case f['getWinnerName']: {
        const t = this.tournament();
        const i = t?.trainers.findIndex((x) => !x.eliminated) ?? -1;
        return { strVars: { 0: i >= 0 ? await this.nameOf(config, i) : '' } };
      }
      case f['initResultsTree']:
        if (!this.tournament() || state.challengeStatus === (config.challengeStatus?.['saving'] ?? 1)) await this.initRandomResults(config, env, stats);
        return {};
      case f['initTrainers']:
        await this.initTrainers(config, env, stats, brainReady, brainMons);
        return {};
      default:
        return {};
    }
  }

  /** gRoundsStringTable: el texto de la ronda. */
  roundText(round: number): string {
    return text(`dome.round.${round}`);
  }

  /** El número en el cuadro del rival del jugador en la ronda de ahora. */
  opponentIndex(config: FrontierConfig): number {
    const t = this.tournament();
    const dc = config.dome;
    if (!t || !dc) return -1;
    return tournamentIdOfOpponent(dc, t.trainers, this.state().battleNum, DOME_PLAYER);
  }

  /** CopyDomeTrainerName. */
  async nameOf(config: FrontierConfig, index: number): Promise<string> {
    const t = this.tournament()?.trainers[index];
    if (!t) return '';
    if (t.id === DOME_PLAYER) return this.session.requirePlayer().data.name;
    if (t.id === DOME_BRAIN) return (await this.tower.brainName(config, this.facility(config))) ?? '';
    return (await this.tower.trainerData(t.id))?.name ?? '';
  }

  /** GetRandomFrontierMonFromSet + las reglas del Domo: tres sin repetir ficha, especie ni objeto. */
  private pickMons(monSet: readonly string[], mons: Readonly<Record<string, FrontierMonData>>, highTier: number, lvl50: boolean): string[] {
    const out: string[] = [];
    for (let guard = 0; out.length < 3 && guard < 10000; guard++) {
      const k = monSet[this.roll(monSet.length)] ?? '';
      const m = mons[k];
      if (!m || (lvl50 && m.index > highTier)) continue;
      if (out.some((o) => o === k || mons[o]?.speciesId === m.speciesId || mons[o]?.heldItemId === m.heldItemId)) continue;
      out.push(k);
    }
    return out;
  }

  /** La puntuación de un equipo para ordenar el cuadro: la suma de las seis estadísticas más (tipos × nivel) / 20. */
  private score(statsList: readonly (readonly number[])[], types: readonly string[], level: number): number {
    const sum = statsList.reduce((s, st) => s + st.reduce((a, b) => a + b, 0), 0);
    return (sum + Math.trunc((new Set(types).size * level) / 20)) & 0xffff;
  }

  /** InitDomeTrainers: el jugador y 15 rivales (los 5 primeros, del desafío siguiente), ordenados por fuerza; el Ás. */
  private async initTrainers(config: FrontierConfig, env: DomeEnv, stats: DomeStatCalc, brainReady: boolean, brainMons: readonly { readonly speciesId: string; readonly moves: readonly string[] }[]): Promise<void> {
    const data = await this.tower.frontierData();
    const roster = data?.rosters['frontier'];
    const state = this.state();
    if (!roster) return;
    const player = this.session.requirePlayer();
    const full = state.savedParty ?? player.data.party;
    const chosen = state.selectedPartyMons.slice(0, 3).map((n) => full[n - 1]).filter((m): m is PokemonData => !!m);
    const facility = this.facility(config);
    const mode = this.mode(config);
    const streak = state.streaks[streakKey(config, facility, mode, state.lvlMode)] ?? 0;
    const lvl50 = state.lvlMode === 0;
    const level = lvl50 ? config.maxLevel50 ?? 50 : config.maxLevelOpen ?? 100;
    const trainers: { id: string; mons: string[] }[] = [{ id: DOME_PLAYER, mons: chosen.map((m) => String(m.speciesId)) }];
    for (let i = 1; i < 16; i++) {
      let id = '';
      for (let guard = 0; guard < 1000; guard++) {
        const idx = randomScaledTrainer(config, i > 5 ? streak : streak + 1, 0, this.roll);
        id = roster.trainers[idx]?.id ?? '';
        if (id && !trainers.some((t) => t.id === id)) break;
      }
      const t = roster.trainers.find((x) => x.id === id);
      trainers.push({ id, mons: t ? this.pickMons(t.monSet, roster.mons, config.highTierIndex ?? 849, lvl50) : [] });
    }
    const scores: number[] = [];
    scores.push(this.score(chosen.map((m) => [m.stats.hp, m.stats.attack, m.stats.defense, m.stats.speed, m.stats.spAttack, m.stats.spDefense]), chosen.flatMap((m) => env.speciesTypes(String(m.speciesId))), level));
    for (let i = 1; i < 16; i++) {
      const t = trainers[i]!;
      const tr = roster.trainers.find((x) => x.id === t.id);
      const iv = fixedIvFor(config, tr?.index ?? 0);
      const list: (readonly number[])[] = [];
      for (const k of t.mons) { const m = roster.mons[k]; if (m) list.push(await stats(m, level, iv)); }
      scores.push(this.score(list, t.mons.flatMap((k) => env.speciesTypes(roster.mons[k]?.speciesId ?? '')), level));
    }
    const indexOf = (id: string): number => roster.trainers.find((x) => x.id === id)?.index ?? -1;
    for (let i = 0; i < 15; i++) {
      for (let j = i + 1; j < 16; j++) {
        const swap = (scores[i] ?? 0) < (scores[j] ?? 0)
          || ((scores[i] ?? 0) === (scores[j] ?? 0) && (trainers[j]!.id === DOME_PLAYER || (trainers[i]!.id !== DOME_PLAYER && indexOf(trainers[i]!.id) > indexOf(trainers[j]!.id))));
        if (swap) {
          [scores[i], scores[j]] = [scores[j] ?? 0, scores[i] ?? 0];
          [trainers[i], trainers[j]] = [trainers[j]!, trainers[i]!];
        }
      }
    }
    // El Ás, al otro lado del cuadro que el jugador (en el puesto 0 o 1).
    if (brainReady) {
      const me = trainers.findIndex((t) => t.id === DOME_PLAYER);
      const j = (config.dome?.namePositions[me]?.[0] ?? 0) !== 0 ? 0 : 1;
      trainers[j] = { id: DOME_BRAIN, mons: brainMons.map((m) => m.speciesId) };
    }
    const playerMons = chosen.map((m) => ({
      species: String(m.speciesId), moves: m.moves.map((x) => String(x.moveId)),
      evs: [m.evs.hp, m.evs.attack, m.evs.defense, m.evs.speed, m.evs.spAttack, m.evs.spDefense], nature: String(m.nature),
    }));
    this.setExtra({ domeLvlMode: state.lvlMode + 1, domeBattleMode: mode + 1 });
    this.setTournament({ trainers: trainers.map((t): DomeTrainer => ({ ...t, eliminated: false, eliminatedAt: 0, forfeited: false })), winningMoves: [], playerMons });
  }

  /** InitRandomTourneyTreeResults: el torneo de antes que se ve en el vestíbulo sin haber jugado (nivel 50). */
  private async initRandomResults(config: FrontierConfig, env: DomeEnv, stats: DomeStatCalc): Promise<void> {
    const roster = (await this.tower.frontierData())?.rosters['frontier'];
    if (!roster) return;
    const level = config.maxLevel50 ?? 50;
    const trainers: { id: string; mons: string[] }[] = [];
    for (let i = 0; i < 16; i++) {
      let t = roster.trainers[0];
      for (let guard = 0; guard < 1000; guard++) {
        const idx = i < 5 ? this.roll(10) : i < 15 ? this.roll(20) + 10 : this.roll(10) + 30;
        t = roster.trainers.find((x) => x.index === idx);
        if (t && !trainers.some((x) => x.id === t!.id)) break;
      }
      if (!t) continue;
      trainers.push({ id: t.id, mons: this.pickMons(t.monSet, roster.mons, config.highTierIndex ?? 849, true) });
    }
    const scores: number[] = [];
    for (const t of trainers) {
      const iv = fixedIvFor(config, roster.trainers.find((x) => x.id === t.id)?.index ?? 0);
      const list: (readonly number[])[] = [];
      for (const k of t.mons) { const m = roster.mons[k]; if (m) list.push(await stats(m, level, iv)); }
      scores.push(this.score(list, t.mons.flatMap((k) => env.speciesTypes(roster.mons[k]?.speciesId ?? '')), level));
    }
    const indexOf = (id: string): number => roster.trainers.find((x) => x.id === id)?.index ?? -1;
    for (let i = 0; i < trainers.length - 1; i++) {
      for (let j = i + 1; j < trainers.length; j++) {
        if ((scores[i] ?? 0) < (scores[j] ?? 0) || ((scores[i] ?? 0) === (scores[j] ?? 0) && indexOf(trainers[i]!.id) > indexOf(trainers[j]!.id))) {
          [scores[i], scores[j]] = [scores[j] ?? 0, scores[i] ?? 0];
          [trainers[i], trainers[j]] = [trainers[j]!, trainers[i]!];
        }
      }
    }
    let t: DomeTournament = { trainers: trainers.map((x) => ({ ...x, eliminated: false, eliminatedAt: 0, forfeited: false })), winningMoves: [] };
    this.setExtra({ domeLvlMode: 1, domeBattleMode: 1 });
    this.setTournament(t);
    const table = await this.monsTable();
    for (let r = 0; r < 4 && config.dome; r++) t = decideRoundWinners(config.dome, t, r, env, (i) => table.get(i) ?? { species: [], moves: [] });
    this.setTournament(t);
  }

  /** InitDomeOpponentParty: los dos que saca el rival (GetDomeTrainerSelectedMons) con IV 3 (el fallo del original). */
  private async initOpponentParty(config: FrontierConfig, env: DomeEnv, brainMons: readonly { readonly speciesId: string; readonly moves: readonly string[] }[]): Promise<void> {
    const t = this.tournament();
    const i = this.opponentIndex(config);
    const opp = t?.trainers[i];
    if (!t || !opp) return;
    const playerSpecies = this.session.requirePlayer().data.party.map((m) => String(m.speciesId));
    const mons = await this.monsOf(i, brainMons);
    const bits = selectedMons(env, mons.moves, playerSpecies);
    const order = opponentOrder(bits, this.roll);
    if (opp.id === DOME_BRAIN) {
      this.tower.brainPick = order;
      this.tower.fixedParty = null;
      return;
    }
    // CreateDomeOpponentMon: sin el BUGFIX, GetDomeTrainerMonIvs recibe el número en el cuadro (0–15): IV 3.
    this.tower.brainPick = null;
    this.tower.fixedParty = { roster: 'frontier', keys: order.map((k) => opp.mons[k] ?? ''), iv: fixedIvFor(config, i) };
  }

  /** ResolveDomeRoundWinners: el resultado del combate del jugador y los de la consola de esa ronda (o de las que quedan). */
  private async resolveWinners(config: FrontierConfig, result: number, env: DomeEnv, brainMons: readonly { readonly speciesId: string; readonly moves: readonly string[] }[]): Promise<void> {
    const dc = config.dome;
    let t = this.tournament();
    if (!dc || !t) return;
    const round = this.state().battleNum;
    const trainers = t.trainers.map((x) => ({ ...x }));
    const moves = [...t.winningMoves];
    const last = this.session.lastBattleMoves;
    if (result === dc.playerWon) {
      const o = this.opponentIndex(config);
      if (o >= 0) {
        trainers[o] = { ...trainers[o]!, eliminated: true, eliminatedAt: round };
        moves[o] = last?.player ?? '';
      }
      t = { ...t, trainers, winningMoves: moves };
      this.setTournament(t);
      const table = await this.monsTable(brainMons);
      if (round < 3) t = decideRoundWinners(dc, t, round, env, (i) => table.get(i) ?? { species: [], moves: [] });
    } else {
      const me = trainers.findIndex((x) => x.id === DOME_PLAYER);
      if (me >= 0) {
        trainers[me] = { ...trainers[me]!, eliminated: true, eliminatedAt: round, forfeited: this.session.lastBattleOutcome === 'forfeited' || result === dc.playerRetired };
        moves[me] = last?.opponent ?? '';
      }
      t = { ...t, trainers, winningMoves: moves };
      this.setTournament(t);
      const table = await this.monsTable(brainMons);
      for (let r = round; r < 4; r++) t = decideRoundWinners(dc, t, r, env, (i) => table.get(i) ?? { species: [], moves: [] });
    }
    this.setTournament(t);
  }

  /** ResetSketchedMoves: lo que se aprendió con Esquema en el combate vuelve a ser Esquema, y pasa al equipo guardado. */
  private resetSketch(): void {
    const state = this.state();
    const full = state.savedParty ? [...state.savedParty] : null;
    const sel = ((state.extra ?? {})['domeSelected'] as number[] | undefined) ?? [];
    if (!full) return;
    const party = this.session.requirePlayer().data.party.map((mon, i) => {
      const n = (state.selectedPartyMons[(sel[i] ?? 0) - 1] ?? 0) - 1;
      const saved = full[n];
      if (!saved) return mon;
      const known = new Set(saved.moves.map((m) => String(m.moveId)));
      const moves = mon.moves.map((m) => (known.has(String(m.moveId)) ? m : { ...m, moveId: 'sketch' as never }));
      const fixed = { ...mon, moves };
      full[n] = fixed;
      return fixed;
    });
    this.session.player = this.session.requirePlayer().with({ party });
    this.save({ ...this.state(), savedParty: full });
  }

  /** RestoreDomePlayerPartyHeldItems: los dos que lucharon recuperan el objeto que llevaban. */
  private restoreHeldItems(): void {
    const state = this.state();
    const full = state.savedParty ?? [];
    const sel = ((state.extra ?? {})['domeSelected'] as number[] | undefined) ?? [];
    const party = this.session.requirePlayer().data.party.map((mon, i) => {
      const saved = full[(state.selectedPartyMons[(sel[i] ?? 0) - 1] ?? 0) - 1];
      return saved ? { ...mon, heldItemId: saved.heldItemId } : mon;
    });
    this.session.player = this.session.requirePlayer().with({ party });
  }
}
