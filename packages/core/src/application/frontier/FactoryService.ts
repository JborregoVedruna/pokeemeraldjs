import type { GameConfig } from '../../domain/config/GameConfig';
import { EMPTY_FRONTIER, randomScaledTrainer, streakKey, type FrontierMonData, type FrontierState } from '../../domain/frontier/Frontier';
import { activeKey } from '../../domain/frontier/FrontierResults';
import {
  factoryFixedIv, factoryMonId, generateOpponentMons, generateRentals, monsByIndex, moveBattleStyle, mostCommonType,
  opponentBattleStyle, pastRentalsRank, type RentalMon, type StyleMove,
} from '../../domain/frontier/Factory';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import type { GameSession } from '../session/GameSession';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { BattleTowerService } from './BattleTowerService';
import type { FacilityCallResult } from './FacilityService';

type FrontierConfig = NonNullable<GameConfig['frontier']>;

/** Lo que el runner hace por la Fábrica: abrir sus pantallas o crear los Pokémon de alquiler. */
export interface FactoryCallResult extends FacilityCallResult {
  /** DoBattleFactorySelectScreen / DoBattleFactorySwapScreen. */
  readonly screen?: 'select' | 'swap';
  /** SetPlayerAndOpponentParties: crear el equipo del jugador con estos alquileres. */
  readonly buildParty?: boolean;
  /** RestorePlayerPartyHeldItems: cada alquilado vuelve a llevar el objeto de su ficha. */
  readonly restoreItems?: boolean;
}

/** Crea un Pokémon de alquiler (CreateRentalMon / CreateFacilityMon): ficha, nivel e IV. */
export type RentalBuilder = (mon: FrontierMonData, level: number, iv: number, abilityId?: string) => Promise<PokemonData>;

/**
 * La Fábrica Batalla (battle_factory.c) y lo de alquiler de la Carpa de Slateport (battle_tent.c): los seis de alquiler,
 * el rival y sus tres, las pistas de tipo y estilo, el cambio y el equipo de cada combate.
 */
export class FactoryService {
  /** sPerformedRentalSwap. */
  private performedSwap = false;

  constructor(
    private readonly session: GameSession,
    private readonly random: IRandomPort,
    private readonly tower: BattleTowerService,
  ) {}

  /** El Frente Batalla de la partida. */
  private state(): FrontierState {
    return this.session.requirePlayer().data.frontier ?? EMPTY_FRONTIER;
  }

  /** Guarda el Frente en la partida. */
  private save(state: FrontierState): void {
    this.session.player = this.session.requirePlayer().with({ frontier: state });
  }

  private roll = (n: number): number => this.random.nextInt(Math.max(1, n));

  /** En qué instalación está (VAR_FRONTIER_FACILITY). */
  private facility(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.facilityVar ?? 'VAR_FRONTIER_FACILITY');
  }

  /** Con qué modo de combate juega. */
  private mode(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.battleModeVar ?? 'VAR_FRONTIER_BATTLE_MODE');
  }

  /** ¿Se está en la Carpa y no en la Fábrica? (FRONTIER_LVL_TENT). */
  private tent(config: FrontierConfig): boolean {
    return !!config.tents && this.state().lvlMode === config.tents.lvlMode;
  }

  /** De qué lista salen los Pokémon de alquiler. */
  private rosterName(config: FrontierConfig): string {
    return this.tent(config) ? 'tent' : 'frontier';
  }

  /** rentalMons[0..5] (los seis de alquiler; tras elegir, 0..2 del jugador y 3..5 del último rival). */
  rentals(): RentalMon[] {
    return [...(((this.state().extra ?? {})['factoryRentals'] as RentalMon[] | undefined) ?? [])];
  }

  /** Guarda datos sueltos del Frente en la partida. */
  private setExtra(values: Readonly<Record<string, unknown>>): void {
    const state = this.state();
    this.save({ ...state, extra: { ...(state.extra ?? {}), ...values } });
  }

  /** gFrontierTempParty: las fichas del próximo rival. */
  private opponentKeys(): string[] {
    return [...(((this.state().extra ?? {})['factoryOpponent'] as string[] | undefined) ?? [])];
  }

  /** La clave de la racha de ahora: instalación, modo y nivel. */
  private streakKeyNow(config: FrontierConfig): string {
    const state = this.state();
    return streakKey(config, this.facility(config), this.mode(config), state.lvlMode);
  }

  /** Cuántos retos completos lleva la racha; con ellos mejoran los de alquiler. */
  private challengeNum(config: FrontierConfig): number {
    return Math.floor((this.state().streaks[this.streakKeyNow(config)] ?? 0) / (config.stagesPerChallenge ?? 7));
  }

  /** La clave con la que se cuentan los cambios hechos en esta racha. */
  private rentsKey(config: FrontierConfig): string {
    return `rents:${this.streakKeyNow(config)}`;
  }

  /** El nivel de los alquileres: 30 en la Carpa, 50 o 100 en la Fábrica. */
  level(config: FrontierConfig): number {
    if (this.tent(config)) return config.tents?.minLevel ?? 30;
    return this.state().lvlMode === 0 ? config.maxLevel50 ?? 50 : config.maxLevelOpen ?? 100;
  }

  /** Los Pokémon que se pueden alquilar. */
  async roster(config: FrontierConfig): Promise<Readonly<Record<string, FrontierMonData>>> {
    return (await this.tower.frontierData())?.rosters[this.rosterName(config)]?.mons ?? {};
  }

  /** CallBattleFactoryFunction. */
  async call(config: FrontierConfig, temps: Readonly<Record<string, number>>, styles: (key: string) => Promise<number[]>, types: (species: string) => Promise<readonly string[]>): Promise<FactoryCallResult> {
    const fc = config.factory;
    if (!fc) return {};
    const f = fc.functions;
    const fn = temps['VAR_0x8004'] ?? 0;
    const arg = temps['VAR_0x8005'] ?? 0;
    const value = temps['VAR_0x8006'] ?? 0;
    const state = this.state();
    const facility = this.facility(config);
    const mode = this.mode(config);
    const key = this.streakKeyNow(config);
    const active = activeKey(config, facility, mode, state.lvlMode);
    const rentsKey = this.rentsKey(config);
    switch (fn) {
      case f['init']: {
        // InitFactoryChallenge: el reto en blanco; sin racha activa, racha y cambios a 0; alquileres vacíos.
        const isActive = state.extra?.[active] === true;
        this.save({
          ...state, challengeStatus: 0, battleNum: 0, challengePaused: false, disableRecordBattle: false, trainerIds: [],
          streaks: isActive ? state.streaks : { ...state.streaks, [key]: 0 },
          extra: { ...(state.extra ?? {}), ...(isActive ? {} : { [rentsKey]: 0 }), factoryRentals: [], factoryOpponent: [] },
        });
        this.performedSwap = false;
        this.tower.opponents = [];
        this.tower.fixedParty = null;
        return { dynamicWarpHere: true };
      }
      case f['getData']:
        if (arg === fc.data['winStreak']) return { temps: { VAR_RESULT: state.streaks[key] ?? 0 } };
        if (arg === fc.data['winStreakActive']) return { temps: { VAR_RESULT: state.extra?.[active] === true ? 1 : 0 } };
        if (arg === fc.data['winStreakSwaps']) return { temps: { VAR_RESULT: Number(state.extra?.[rentsKey] ?? 0) } };
        return {};
      case f['setData']:
        if (arg === fc.data['winStreak']) this.save({ ...state, streaks: { ...state.streaks, [key]: value } });
        else if (arg === fc.data['winStreakActive']) this.setExtra({ [active]: value !== 0 });
        else if (arg === fc.data['winStreakSwaps'] && this.performedSwap) {
          this.setExtra({ [rentsKey]: value });
          this.performedSwap = false;
        }
        return {};
      case f['save']:
        // SaveFactoryChallenge (como SaveXxxChallenge).
        this.save({ ...state, challengeStatus: arg, challengePaused: true });
        return { temps: { [config.challengeStatusVar ?? 'VAR_TEMP_0']: 0 }, save: true };
      case f['selectRentMons']:
        return { screen: 'select' };
      case f['swapRentMons']:
        return { screen: 'swap' };
      case f['setSwapped']:
        this.performedSwap = true;
        return {};
      case f['setOpponentMons']:
        this.setOpponentRentals();
        return {};
      case f['setParties']:
        return { buildParty: true };
      case f['setOpponentGfx']: {
        const data = await this.tower.trainerData(this.tower.opponents[0] ?? '');
        if (data) this.session.player = this.session.requirePlayer().setVar('VAR_OBJ_GFX_ID_0', data.graphicsNum);
        return {};
      }
      case f['generateOpponentMons']:
        await this.generateOpponent(config);
        return {};
      case f['generateRentalMons']:
        await this.generateRentals(config);
        return {};
      case f['getOpponentMonType']: {
        const mons = await this.roster(config);
        const list = await Promise.all(this.opponentKeys().map((k) => types(mons[k]?.speciesId ?? '')));
        return { temps: { VAR_RESULT: mostCommonType(list, fc.types) } };
      }
      case f['getOpponentStyle']: {
        const all = (await Promise.all(this.opponentKeys().map((k) => styles(k)))).flat();
        return { temps: { VAR_RESULT: opponentBattleStyle(fc, all) } };
      }
      case f['resetHeldItems']:
        return { restoreItems: true };
      default:
        return {};
    }
  }

  /** Las funciones de alquiler de la Carpa de Slateport (las demás son las de todas las Carpas). */
  async tentCall(config: FrontierConfig, name: string, fn: number): Promise<FactoryCallResult | null> {
    const f = config.tentFunctions?.[name]?.functions ?? {};
    if (fn === f['selectRentMons']) return { screen: 'select' };
    if (fn === f['swapRentMons']) return { screen: 'swap' };
    if (fn === f['generateOpponentMons']) {
      await this.generateTentOpponent(config);
      return {};
    }
    if (fn === f['generateRentalMons']) {
      await this.generateRentals(config);
      return {};
    }
    return null;
  }

  /** GenerateInitialRentalMons (Fábrica o Carpa). */
  private async generateRentals(config: FrontierConfig): Promise<void> {
    const fc = config.factory;
    const mons = await this.roster(config);
    const byIndex = monsByIndex(mons);
    const tent = this.tent(config);
    let ids: number[];
    let rank = 0;
    if (tent || !fc) {
      ids = generateRentals(() => this.roll(byIndex.length), byIndex, 6, false);
    } else {
      const lvl50 = this.state().lvlMode === 0;
      const challengeNum = this.challengeNum(config);
      rank = pastRentalsRank(fc, Number(this.state().extra?.[this.rentsKey(config)] ?? 0));
      ids = generateRentals((i) => factoryMonId(fc, lvl50, challengeNum, i < rank, this.roll), byIndex, 6, true);
    }
    // CreateFrontierFactorySelectableMons: los del rango mejor, con los IV del desafío siguiente.
    const challengeNum = this.challengeNum(config);
    const rentals: RentalMon[] = ids.map((id, i) => ({
      key: byIndex[id]?.[0] ?? '',
      iv: tent || !fc ? 0 : factoryFixedIv(fc, i < rank ? challengeNum + 1 : challengeNum, false),
    }));
    this.setExtra({ factoryRentals: rentals });
  }

  /** GenerateOpponentMons de la Fábrica: el rival (sin repetir en el reto) y sus tres. */
  private async generateOpponent(config: FrontierConfig): Promise<void> {
    const fc = config.factory;
    const data = await this.tower.frontierData();
    const roster = data?.rosters['frontier'];
    if (!fc || !roster) return;
    const state = this.state();
    const challengeNum = this.challengeNum(config);
    let trainerId = '';
    for (let guard = 0; guard < 1000; guard++) {
      const index = randomScaledTrainer(config, challengeNum, state.battleNum, this.roll);
      trainerId = roster.trainers[index]?.id ?? '';
      if (trainerId && !state.trainerIds.slice(0, state.battleNum).includes(trainerId)) break;
    }
    this.tower.opponents = [trainerId];
    const trainerIds = [...state.trainerIds];
    if (state.battleNum < (config.stagesPerChallenge ?? 7) - 1) trainerIds[state.battleNum] = trainerId;
    const byIndex = monsByIndex(roster.mons);
    const rentalSpecies = this.rentals().map((r) => roster.mons[r.key]?.speciesId ?? '');
    const lvl50 = state.lvlMode === 0;
    const ids = generateOpponentMons(() => factoryMonId(fc, lvl50, challengeNum, false, this.roll), byIndex, rentalSpecies, lvl50 ? config.highTierIndex ?? 849 : Number.MAX_SAFE_INTEGER);
    const keys = ids.map((id) => byIndex[id]?.[0] ?? '');
    this.save({ ...state, trainerIds, extra: { ...(state.extra ?? {}), factoryOpponent: keys } });
    this.setFixedParty(config);
  }

  /** GenerateOpponentMons de la Carpa de Slateport: un rival con más de 8 en su lista, y tres de ella. */
  private async generateTentOpponent(config: FrontierConfig): Promise<void> {
    const roster = (await this.tower.frontierData())?.rosters['tent'];
    if (!roster) return;
    const state = this.state();
    let trainer = roster.trainers[0];
    for (let guard = 0; guard < 1000; guard++) {
      const t = roster.trainers[this.roll(roster.trainers.length)];
      if (!t || state.trainerIds.slice(0, state.battleNum).includes(t.id)) continue;
      if (t.monSet.length > 8) { trainer = t; break; }
    }
    if (!trainer) return;
    this.tower.opponents = [trainer.id];
    const trainerIds = [...state.trainerIds];
    if (state.battleNum < (config.tents?.stages ?? 3) - 1) trainerIds[state.battleNum] = trainer.id;
    const rentalSpecies = this.rentals().map((r) => roster.mons[r.key]?.speciesId ?? '');
    const keys: string[] = [];
    for (let guard = 0; keys.length < 3 && guard < 10000; guard++) {
      const k = trainer.monSet[this.roll(trainer.monSet.length)] ?? '';
      const mon = roster.mons[k];
      if (!mon || rentalSpecies.includes(mon.speciesId)) continue;
      if (keys.some((o) => roster.mons[o]?.speciesId === mon.speciesId)) continue;
      if (mon.heldItemId && keys.some((o) => roster.mons[o]?.heldItemId === mon.heldItemId)) continue;
      keys.push(k);
    }
    this.save({ ...state, trainerIds, extra: { ...(state.extra ?? {}), factoryOpponent: keys } });
    this.setFixedParty(config);
  }

  /** El equipo del rival para FillFactoryTrainerParty: IV del desafío (los del último combate, más altos); 0 en la Carpa. */
  setFixedParty(config: FrontierConfig): void {
    const fc = config.factory;
    const keys = this.opponentKeys();
    if (keys.length === 0) {
      this.tower.fixedParty = null;
      return;
    }
    const tent = this.tent(config);
    const state = this.state();
    const last = state.battleNum >= (config.stagesPerChallenge ?? 7) - 1;
    const brain = this.tower.opponents[0] === config.frontierBrainTrainer;
    const challengeNum = this.challengeNum(config);
    const iv = tent || !fc ? 0 : factoryFixedIv(fc, brain ? challengeNum + 2 : challengeNum, brain ? false : last);
    this.tower.fixedParty = { roster: this.rosterName(config), keys, iv };
  }

  /** SetRentalsToOpponentParty: los tres del rival pasan a rentalMons[3..5] para poder cambiarlos. */
  private setOpponentRentals(): void {
    const rentals = this.rentals();
    const iv = this.tower.fixedParty?.iv ?? 0;
    this.opponentKeys().forEach((key, i) => { rentals[3 + i] = { key, iv }; });
    this.setExtra({ factoryRentals: rentals });
  }

  /** Select_CopyMonsToPlayerParty: los elegidos (en orden) pasan a rentalMons[0..2]; el equipo entero queda guardado. */
  chooseRentals(order: readonly number[], party: readonly PokemonData[]): void {
    const rentals = this.rentals();
    const chosen = order.map((i) => ({ ...rentals[i]!, ...(party[i]?.abilityId ? { abilityId: party[i]!.abilityId } : {}) }));
    const state = this.state();
    const full = state.savedParty ?? this.session.requirePlayer().data.party;
    this.save({ ...state, savedParty: full, extra: { ...(state.extra ?? {}), factoryRentals: chosen } });
    this.session.player = this.session.requirePlayer().with({ party: order.map((i) => party[i]).filter((m): m is PokemonData => !!m) });
  }

  /** CopySwappedMonData: el del rival `enemy` ocupa el sitio del alquilado `player` (amistad 0). */
  swap(player: number, enemy: number, mon: PokemonData): void {
    const rentals = this.rentals();
    const from = rentals[3 + enemy];
    if (!from) return;
    rentals[player] = { ...from, ...(mon.abilityId ? { abilityId: mon.abilityId } : {}) };
    this.setExtra({ factoryRentals: rentals });
    const party = [...this.session.requirePlayer().data.party];
    party[player] = { ...mon, friendship: 0 };
    this.session.player = this.session.requirePlayer().with({ party });
  }

  /** Los estilos de los cuatro movimientos de una ficha (GetMoveBattleStyle). */
  static stylesOf(config: FrontierConfig, moves: readonly StyleMove[]): number[] {
    const fc = config.factory;
    return fc ? moves.map((m) => moveBattleStyle(fc, m)) : [];
  }
}
