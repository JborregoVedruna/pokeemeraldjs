import { isFrontierPlace } from '../../domain/frontier/FrontierPlaces';
import type { GameConfig } from '../../domain/config/GameConfig';
import { EMPTY_FRONTIER, brainStatus, randomScaledTrainer, streakKey, type FrontierState } from '../../domain/frontier/Frontier';
import { activeKey } from '../../domain/frontier/FrontierResults';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import type { GameSession } from '../session/GameSession';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { BattleTowerService } from './BattleTowerService';
import type { FacilityCallResult } from './FacilityService';

type FrontierConfig = NonNullable<GameConfig['frontier']>;
type PikeConfig = NonNullable<FrontierConfig['pike']>;

/** Lo que el runner hace por el Pike. */
export interface PikeCallResult extends FacilityCallResult {
  /** StatusInflictionScreenFlash: los tres destellos grises de la sala del estado. */
  readonly flash?: boolean;
  /** El equipo cambió (curaciones o estados). */
  readonly partyChanged?: boolean;
}

/** Lo que el servicio necesita de los datos (tipos de una especie y PP máximos de un movimiento). */
export interface PikeHelpers {
  readonly isTyped: (species: string, type: string) => boolean;
  readonly maxPp: (slot: PokemonData['moves'][number]) => number;
}

/** Los estados de la sala del estado (STATUS1_*) en el orden de PIKE_STATUS_*. */
const STATUS_KINDS = ['freeze', 'burn', 'toxic', 'paralysis', 'sleep'] as const;

/**
 * El Pike Batalla (battle_pike.c): las salas (combate, curación, NPC, estado, salvajes, combate difícil, doble y la
 * Reina), la pista de la dama, curar, los estados y los entrenadores de cada sala.
 */
export class PikeService {
  constructor(
    private readonly session: GameSession,
    private readonly random: IRandomPort,
    private readonly tower: BattleTowerService,
  ) {}

  private helpers: PikeHelpers = { isTyped: () => false, maxPp: (m) => m.pp };

  private roll = (n: number): number => this.random.nextInt(Math.max(1, n));

  /** El Frente Batalla de la partida. */
  private state(): FrontierState {
    return this.session.requirePlayer().data.frontier ?? EMPTY_FRONTIER;
  }

  /** Guarda el Frente en la partida. */
  private save(state: FrontierState): void {
    this.session.player = this.session.requirePlayer().with({ frontier: state });
  }

  /** Los datos sueltos del Frente. */
  private extra(): Readonly<Record<string, unknown>> {
    return this.state().extra ?? {};
  }

  /** Guarda datos sueltos del Frente en la partida. */
  private setExtra(values: Readonly<Record<string, unknown>>): void {
    const s = this.state();
    this.save({ ...s, extra: { ...(s.extra ?? {}), ...values } });
  }

  /** Uno de esos datos como número; 0 si no está. */
  private num(key: string): number {
    return Number(this.extra()[key] ?? 0);
  }

  /** En qué instalación está (VAR_FRONTIER_FACILITY). */
  private facility(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.facilityVar ?? 'VAR_FRONTIER_FACILITY');
  }

  /** Con qué modo de combate juega. */
  private mode(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.battleModeVar ?? 'VAR_FRONTIER_BATTLE_MODE');
  }

  /** Las salas seguidas que lleva superadas. */
  streak(config: FrontierConfig): number {
    const s = this.state();
    return s.streaks[streakKey(config, this.facility(config), this.mode(config), s.lvlMode)] ?? 0;
  }

  /** El equipo del jugador. */
  private party(): readonly PokemonData[] {
    return this.session.requirePlayer().data.party;
  }

  /** Le cambia el equipo al jugador. */
  private setParty(party: readonly PokemonData[]): void {
    this.session.player = this.session.requirePlayer().with({ party: [...party] });
  }

  /** Cuántos de los tres pueden sufrir un estado según la sala (1 hasta la 4, 2 hasta la 9, 3 después). */
  private statusCount(): number {
    const n = this.state().battleNum;
    return n <= 4 ? 1 : n <= 9 ? 2 : 3;
  }

  /** ¿Le quedan al menos dos en pie? (AtLeastTwoAliveMons). */
  private atLeastTwoAlive(): boolean {
    return this.party().slice(0, 3).filter((m) => m.currentHp === 0).length < 2;
  }

  /** ¿Hay alguno al que se le pueda causar un estado? (AtLeastOneHealthyMon). */
  private atLeastOneHealthy(): boolean {
    let healthy = 0;
    for (const m of this.party().slice(0, 3)) {
      if (m.status.kind === 'none' && m.currentHp > 0) healthy++;
      if (healthy === this.statusCount()) break;
    }
    return healthy > 0;
  }

  /** GetPikeQueenFightType: si en esta sala (o la siguiente) toca Lucy. */
  queenFightType(config: FrontierConfig, nextRoom: number): number {
    const facility = this.facility(config);
    const symbols = this.symbolsFor(config, facility);
    const brain = config.brains?.[facility];
    const ap = brain?.streakAppearances ?? [];
    const win = this.streak(config) + nextRoom;
    if (symbols <= 1) return win === (ap[symbols] ?? 0) - (ap[3] ?? 0) ? symbols + 1 : 0;
    if (win === (ap[0] ?? 0) - (ap[3] ?? 0)) return 3;
    if (win === (ap[1] ?? 0) - (ap[3] ?? 0) || (win > (ap[1] ?? 0) && (win - (ap[1] ?? 0) + (ap[3] ?? 0)) % (ap[2] ?? 1) === 0)) return 4;
    return 0;
  }

  /** Cuántos símbolos tiene de esa instalación. */
  private symbolsFor(config: FrontierConfig, facility: number): number {
    const [silver = '', gold = ''] = config.symbolFlags?.[facility] ?? [];
    const p = this.session.requirePlayer();
    return (silver && p.hasFlag(silver) ? 1 : 0) + (gold && p.hasFlag(gold) ? 1 : 0);
  }

  /** CallBattlePikeFunction. */
  async call(config: FrontierConfig, temps: Readonly<Record<string, number>>, h: PikeHelpers): Promise<PikeCallResult> {
    this.helpers = h;
    const isTyped = h.isTyped;
    const pk = config.pike;
    if (!pk) return {};
    const f = pk.functions;
    const fn = temps['VAR_0x8004'] ?? 0;
    const arg = temps['VAR_0x8005'] ?? 0;
    const value = temps['VAR_0x8006'] ?? 0;
    const state = this.state();
    const facility = this.facility(config);
    const mode = this.mode(config);
    const key = streakKey(config, facility, mode, state.lvlMode);
    const active = activeKey(config, facility, mode, state.lvlMode);
    switch (fn) {
      case f['init']: {
        const isActive = this.extra()[active] === true;
        this.save({ ...state, challengeStatus: 0, battleNum: 0, challengePaused: false, streaks: isActive ? state.streaks : { ...state.streaks, [key]: 0 } });
        this.tower.opponents = [];
        return {};
      }
      case f['setRoomType']: {
        const t = this.nextRoomType(pk, temps['VAR_0x8007'] ?? 0, isTyped);
        this.setExtra({ pikeRoomType: t.room });
        return t.partyChanged ? { partyChanged: true } : {};
      }
      case f['getData']: {
        const d = pk.data;
        const r = arg === d['prize'] ? this.num('pikePrize')
          : arg === d['winStreak'] ? state.streaks[key] ?? 0
            : arg === d['recordStreak'] ? state.records[key] ?? 0
              : arg === d['totalStreaks'] ? this.num(`pikeTotal:${state.lvlMode}`)
                : arg === d['winStreakActive'] ? (this.extra()[active] === true ? 1 : 0)
                  : null;
        return r === null ? {} : { temps: { VAR_RESULT: r } };
      }
      case f['setData']: {
        const d = pk.data;
        const max = config.maxStreak ?? 9999;
        if (arg === d['prize']) this.setExtra({ pikePrize: value });
        else if (arg === d['winStreak'] && value <= max) this.save({ ...state, streaks: { ...state.streaks, [key]: value } });
        else if (arg === d['recordStreak'] && value <= max && (state.records[key] ?? 0) < value) this.save({ ...state, records: { ...state.records, [key]: value } });
        else if (arg === d['totalStreaks'] && value <= max) this.setExtra({ [`pikeTotal:${state.lvlMode}`]: value });
        else if (arg === d['winStreakActive']) this.setExtra({ [active]: value !== 0 });
        return {};
      }
      case f['isFinalRoom']:
        return { temps: { VAR_RESULT: state.battleNum > pk.roomCount ? 1 : 0 } };
      case f['setRoomObjects']:
        return await this.roomObjects(config, pk);
      case f['getRoomType']:
        return { temps: { VAR_RESULT: this.num('pikeRoomType') } };
      case f['setInWildMonRoom']:
        this.setExtra({ pikeInWildRoom: true });
        return {};
      case f['clearInWildMonRoom']:
        this.setExtra({ pikeInWildRoom: false });
        return {};
      case f['save']:
        this.save({ ...state, challengeStatus: arg, challengePaused: true });
        return { temps: { [config.challengeStatusVar ?? 'VAR_TEMP_0']: 0 }, save: true };
      case f['getRoomStatus']:
        return { temps: { VAR_RESULT: this.num('pikeStatus') } };
      case f['getRoomStatusMon']:
        return { temps: { VAR_RESULT: this.num('pikeStatusMon') } };
      case f['healOneTwoMons']: {
        const n = this.roll(2) + 1;
        this.heal(n);
        return { temps: { VAR_RESULT: n }, partyChanged: true };
      }
      case f['bufferNpcMsg']: {
        const npc = pk.npcs[this.num('pikeNpcId')];
        const n = state.battleNum;
        const speechId = npc ? npc.speech[n <= 4 ? 0 : n <= 10 ? 1 : 2] ?? 0 : 0;
        return { strVars: { 3: await this.tower.speech(pk.npcSpeeches[speechId] ?? []) } };
      }
      case f['statusScreenFlash']:
        return { flash: true };
      case f['isIn']:
        return { temps: { VAR_RESULT: isFrontierPlace(config, this.session.currentMap?.id, 'pikePaths', 'pikeNormal', 'pikeWild') ? 1 : 0 } };
      case f['setHintRoom']:
        return this.setHintRoom(config, pk);
      case f['getHintRoomId']:
        return { temps: { VAR_RESULT: this.num('pikeHintIndex') } };
      case f['getRoomTypeHint']:
        return { temps: { VAR_RESULT: pk.roomTypeHints[this.num('pikeHintType')] ?? 0 } };
      case f['clearTrainerIds']:
        this.save({ ...state, trainerIds: [] });
        return {};
      case f['getTrainerIntro']: {
        const data = await this.tower.trainerData(this.tower.opponents[arg] ?? '');
        return { strVars: { 3: data ? await this.tower.speech(data.speech.before) : '' } };
      }
      case f['getQueenFightType']:
        return { temps: { VAR_RESULT: this.queenFightType(config, 0) } };
      case f['healMonsBeforeQueen']: {
        const n = pk.healBeforeQueen[this.num('pikeHintIndex')]?.[temps['VAR_0x8007'] ?? 0] ?? 0;
        this.heal(n);
        return { temps: { VAR_RESULT: n }, partyChanged: true };
      }
      case f['setHealRoomsDisabled']:
        this.setExtra({ pikeHealDisabled: arg !== 0 });
        return {};
      case f['isPartyFullHealth']:
        return { temps: { VAR_RESULT: this.party().slice(0, 3).every((m) => m.currentHp >= m.stats.hp && m.status.kind === 'none' && m.moves.every((mv) => mv.pp >= this.helpers.maxPp(mv))) ? 1 : 0 } };
      case f['saveHeldItems']: {
        // SaveMonHeldItems: los objetos de los tres elegidos (del equipo guardado).
        const full = state.savedParty ?? this.party();
        this.setExtra({ pikeHeldItems: state.selectedPartyMons.slice(0, 3).map((n) => full[n - 1]?.heldItemId ?? null) });
        return {};
      }
      case f['resetHeldItems']: {
        // RestoreMonHeldItems: los objetos de antes vuelven a los elegidos (en el equipo entero).
        const items = (this.extra()['pikeHeldItems'] as (string | null)[] | undefined) ?? [];
        const party = [...this.party()];
        state.selectedPartyMons.slice(0, 3).forEach((n, i) => {
          const m = party[n - 1];
          if (m) party[n - 1] = { ...m, heldItemId: items[i] ?? null };
        });
        this.setParty(party);
        return {};
      }
      default:
        return {};
    }
  }

  /** TryHealMons: cura del todo a `count` de los tres (al azar, solo los que lo necesitan). */
  private heal(count: number): void {
    if (count <= 0) return;
    const order = this.shuffle([0, 1, 2]);
    const party = [...this.party()];
    let left = count;
    for (const i of order) {
      const m = party[i];
      if (!m) continue;
      const needs = m.currentHp < m.stats.hp || m.status.kind !== 'none' || m.moves.some((mv) => mv.pp < this.helpers.maxPp(mv));
      if (!needs) continue;
      party[i] = { ...m, currentHp: m.stats.hp, status: { kind: 'none' }, moves: m.moves.map((mv) => ({ ...mv, pp: this.helpers.maxPp(mv) })) };
      if (--left === 0) break;
    }
    this.setParty(party);
  }

  /** La lista en otro orden, al azar. */
  private shuffle<T>(list: T[]): T[] {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.roll(i + 1);
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  }

  /** GetNextRoomType: la sala de la pista si es la puerta indicada; si no, otra al azar entre las que tienen efecto. */
  private nextRoomType(pk: PikeConfig, door: number, isTyped: (species: string, type: string) => boolean): { room: number; partyChanged: boolean } {
    const hinted = this.num('pikeHintType');
    if (hinted === pk.rooms['brain']) return { room: hinted, partyChanged: false };
    if (door === this.num('pikeHintIndex')) {
      const changed = hinted === pk.rooms['status'] ? this.inflictStatus(pk, isTyped) : false;
      return { room: hinted, partyChanged: changed };
    }
    const types = Object.values(pk.rooms).filter((r) => r !== pk.rooms['brain']).sort((a: number, b: number) => a - b);
    const hint = pk.roomTypeHints[hinted];
    const disabled = new Set(types.filter((t) => pk.roomTypeHints[t] === hint));
    if (!disabled.has(pk.rooms['doubleBattle'] ?? -1) && !this.atLeastTwoAlive()) disabled.add(pk.rooms['doubleBattle'] ?? -1);
    if (!disabled.has(pk.rooms['status'] ?? -1) && !this.atLeastOneHealthy()) disabled.add(pk.rooms['status'] ?? -1);
    if (this.extra()['pikeHealDisabled'] === true) {
      disabled.add(pk.rooms['healFull'] ?? -1);
      disabled.add(pk.rooms['healPart'] ?? -1);
    }
    const candidates = types.filter((t) => !disabled.has(t));
    const room = candidates[this.roll(candidates.length)] ?? 0;
    const changed = room === pk.rooms['status'] ? this.inflictStatus(pk, isTyped) : false;
    return { room, partyChanged: changed };
  }

  /** TryInflictRandomStatus: un estado al azar (veneno grave, congelación, parálisis, sueño, quemadura) a 1–3 de ellos. */
  private inflictStatus(pk: PikeConfig, isTyped: (species: string, type: string) => boolean): boolean {
    const order = this.shuffle([0, 1, 2]);
    const count = this.statusCount();
    const party = [...this.party()];
    const blockedByType = (m: PokemonData, s: typeof STATUS_KINDS[number]): boolean => {
      const sp = String(m.speciesId);
      if (s === 'toxic') return isTyped(sp, 'steel') || isTyped(sp, 'poison');
      if (s === 'freeze') return isTyped(sp, 'ice');
      if (s === 'paralysis') return isTyped(sp, 'ground') || isTyped(sp, 'electric');
      if (s === 'burn') return isTyped(sp, 'fire');
      return false;
    };
    const blockedByAbility = (m: PokemonData, s: typeof STATUS_KINDS[number]): boolean => {
      const a = String(m.abilityId ?? '');
      if (a === 'comatose') return true;
      return (s === 'freeze' && a === 'magma_armor') || (s === 'burn' && (a === 'water_veil' || a === 'water_bubble'))
        || (s === 'paralysis' && a === 'limber') || (s === 'sleep' && (a === 'insomnia' || a === 'vital_spirit'))
        || (s === 'toxic' && (a === 'immunity' || a === 'pastel_veil'));
    };
    let chosen: typeof STATUS_KINDS[number] | null = null;
    let last: string | null = null;
    for (let guard = 0; guard < 100 && !chosen; guard++) {
      const r = this.roll(100);
      const s = r < 35 ? 'toxic' : r < 60 ? 'freeze' : r < 80 ? 'paralysis' : r < 90 ? 'sleep' : 'burn';
      if (s === last) continue;
      last = s;
      let seen = 0;
      for (const i of order) {
        const m = party[i];
        if (m && m.status.kind === 'none' && m.currentHp > 0) {
          seen++;
          if (!blockedByType(m, s)) { chosen = s; break; }
        }
        if (seen === count) break;
      }
      if (seen === 0) return false;
    }
    if (!chosen) return false;
    const mon = chosen === 'freeze' ? pk.statusMons['dusclops'] : chosen === 'burn' ? (this.roll(2) ? pk.statusMons['dusclops'] : pk.statusMons['kirlia']) : pk.statusMons['kirlia'];
    let seen = 0;
    for (const i of order) {
      const m = party[i];
      if (m && m.status.kind === 'none' && m.currentHp > 0) {
        seen++;
        if (!blockedByAbility(m, chosen) && !blockedByType(m, chosen)) {
          party[i] = { ...m, status: chosen === 'sleep' ? { kind: 'sleep', turnsLeft: 7 } : chosen === 'toxic' ? { kind: 'toxic', counter: 0 } : { kind: chosen } };
        }
      }
      if (seen === count) break;
    }
    this.setParty(party);
    this.setExtra({ pikeStatus: pk.statuses[chosen] ?? 0, pikeStatusMon: mon ?? 0 });
    return true;
  }

  /** SetHintedRoom: la dama dice qué hay tras una puerta (o que viene la Reina). */
  private setHintRoom(config: FrontierConfig, pk: PikeConfig): PikeCallResult {
    if (this.queenFightType(config, 1)) {
      this.setExtra({ pikeHintIndex: this.roll(6), pikeHintType: pk.rooms['brain'] });
      return { temps: { VAR_RESULT: 1 } };
    }
    // Como el original: primero la puerta (Random() % 3) y luego el tipo.
    const index = this.roll(3);
    const disabledHeal = this.extra()['pikeHealDisabled'] === true;
    const all = Object.values(pk.rooms).filter((r) => r !== pk.rooms['brain']).sort((a: number, b: number) => a - b);
    const candidates = disabledHeal ? all.filter((r) => r !== pk.rooms['healFull'] && r !== pk.rooms['healPart']) : all;
    let type = candidates[this.roll(candidates.length)] ?? 0;
    if (type === pk.rooms['status'] && !this.atLeastOneHealthy()) type = pk.rooms['npc'] ?? 0;
    if (type === pk.rooms['doubleBattle'] && !this.atLeastTwoAlive()) type = pk.rooms['npc'] ?? 0;
    this.setExtra({ pikeHintIndex: index, pikeHintType: type });
    return { temps: { VAR_RESULT: 0 } };
  }

  /** SetupRoomObjectEvents: el aspecto de los dos objetos de la sala y los entrenadores (uno, difícil o dos). */
  private async roomObjects(config: FrontierConfig, pk: PikeConfig): Promise<PikeCallResult> {
    const room = this.num('pikeRoomType');
    const gfxNum = (name: string): number => config.pike?.objectGfx[name] ?? 0;
    let g0: number | null = gfxNum('link_receptionist');
    let g1: number | null = gfxNum('dusclops');
    const set: Record<string, number> = {};
    const prepare = async (difficult: boolean, two: boolean): Promise<void> => {
      const data = await this.tower.frontierData();
      const roster = data?.rosters['frontier'];
      if (!roster) return;
      const s = this.state();
      const challengeNum = Math.floor(this.streak(config) / pk.roomCount);
      const ids: string[] = [];
      for (let k = 0; k < (two ? 2 : 1); k++) {
        let id = '';
        for (let guard = 0; guard < 1000; guard++) {
          const idx = randomScaledTrainer(config, challengeNum, difficult ? (config.stagesPerChallenge ?? 7) - 1 : 1, this.roll);
          id = roster.trainers[idx]?.id ?? '';
          if (id && !s.trainerIds.slice(0, Math.max(0, s.battleNum - 1 + k)).includes(id) && !ids.includes(id)) break;
        }
        ids.push(id);
      }
      this.tower.opponents = ids;
      this.tower.fixedParty = null;
      const t0 = roster.trainers.find((t) => t.id === ids[0]);
      const t1 = roster.trainers.find((t) => t.id === ids[1]);
      if (t0) set['VAR_OBJ_GFX_ID_0'] = t0.graphicsNum;
      if (t1) set['VAR_OBJ_GFX_ID_1'] = t1.graphicsNum;
      const trainerIds = [...s.trainerIds];
      if (s.battleNum > 0) trainerIds[s.battleNum - 1] = ids[0] ?? '';
      this.save({ ...this.state(), trainerIds });
    };
    if (room === pk.rooms['singleBattle']) { await prepare(false, false); g0 = null; }
    else if (room === pk.rooms['healFull']) g0 = gfxNum('link_receptionist');
    else if (room === pk.rooms['npc']) {
      const id = this.roll(pk.npcs.length);
      this.setExtra({ pikeNpcId: id });
      g0 = gfxNum(pk.npcs[id]?.gfx ?? '');
    } else if (room === pk.rooms['status']) { g0 = gfxNum('gentleman'); g1 = gfxNum(this.num('pikeStatusMon') === pk.statusMons['dusclops'] ? 'dusclops' : 'kirlia'); }
    else if (room === pk.rooms['healPart']) g0 = gfxNum('gentleman');
    else if (room === pk.rooms['wildMons']) g0 = null;
    else if (room === pk.rooms['hardBattle']) { await prepare(true, false); g0 = null; g1 = gfxNum('link_receptionist'); }
    else if (room === pk.rooms['doubleBattle']) { await prepare(false, true); g0 = null; }
    else if (room === pk.rooms['brain']) {
      this.tower.opponents = [config.frontierBrainTrainer ?? ''];
      const brain = config.brains?.[this.facility(config)];
      if (brain?.gfxNum !== undefined) set['VAR_OBJ_GFX_ID_0'] = brain.gfxNum;
      g0 = null;
      g1 = gfxNum('link_receptionist');
    }
    let player = this.session.requirePlayer().setVar('VAR_OBJ_GFX_ID_0', gfxNum('link_receptionist')).setVar('VAR_OBJ_GFX_ID_1', gfxNum('dusclops'));
    if (g0 !== null) player = player.setVar('VAR_OBJ_GFX_ID_0', g0);
    if (g1 !== null) player = player.setVar('VAR_OBJ_GFX_ID_1', g1);
    for (const [k, v] of Object.entries(set)) player = player.setVar(k, v);
    this.session.player = player;
    return {};
  }

  /** TryGenerateBattlePikeWildMon: el salvaje de la sala de Pokémon (su nivel según el equipo y sus movimientos). */
  wildMon(config: FrontierConfig, species: string, keenEyeBlocks: (level: number) => boolean): { readonly species: string; readonly level: number; readonly moves: readonly string[] } | null {
    const pk = config.pike;
    if (!pk) return null;
    const s = this.state();
    const header = this.wildHeader(config);
    const list = (s.lvlMode === 0 ? pk.wildMons.lvl50 : pk.wildMons.open)[header] ?? [];
    const id = species === 'seviper' ? 0 : species === 'milotic' ? 1 : 2;
    const w = list[id];
    if (!w) return null;
    let level: number;
    if (s.lvlMode !== 0) {
      const highest = Math.max(0, ...this.party().map((m) => m.level));
      const min = config.minLevelOpen ?? 60;
      level = highest < min ? min : Math.max(min, highest - w.levelDelta);
    } else level = (config.maxLevel50 ?? 50) - w.levelDelta;
    if (keenEyeBlocks(level)) return null;
    return { species: w.species, level, moves: w.moves };
  }

  /** GetBattlePikeWildMonHeaderId: el grupo de salvajes según la racha. */
  wildHeader(config: FrontierConfig): number {
    const pk = config.pike;
    const w = this.streak(config);
    const n = pk?.roomCount ?? 14;
    return w <= 20 * n ? 0 : w <= 40 * n ? 1 : w <= 60 * n ? 2 : 3;
  }

  /** ¿Está en la sala de los Pokémon salvajes? */
  get inWildRoom(): boolean {
    return this.extra()['pikeInWildRoom'] === true;
  }

  /** ¿Toca ya el As del Frente, y con qué símbolo? */
  brainReady(config: FrontierConfig): number {
    const facility = this.facility(config);
    return brainStatus(config, facility, this.mode(config), this.streak(config), this.symbolsFor(config, facility));
  }
}
