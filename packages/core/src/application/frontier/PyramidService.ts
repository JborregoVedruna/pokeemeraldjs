import { isFrontierPlace } from '../../domain/frontier/FrontierPlaces';
import type { RandomSource } from '../../domain/services/RandomSource';
import type { Species } from '../../domain/pokemon/Species';
import { pickPyramidMon, pyramidRandomLevel, type PyramidRandomMon } from '../../domain/frontier/PyramidRandom';
import { moveSlot } from '../../domain/items/Inventory';
import type { GameConfig, PyramidWildMon } from '../../domain/config/GameConfig';
import { EMPTY_FRONTIER, randomScaledTrainer, streakKey, type FrontierState } from '../../domain/frontier/Frontier';
import { activeKey } from '../../domain/frontier/FrontierResults';
import { buildFloorLayout, floorTemplateId, pickupItem, placeFloorObjects, pyramidRound, type PyramidFloorLayout, type PyramidSquare } from '../../domain/frontier/Pyramid';
import type { InventoryData } from '../../domain/items/Inventory';
import type { MapObjectEvent } from '../../domain/world/WorldMap';
import type { GameSession } from '../session/GameSession';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { BattleTowerService } from './BattleTowerService';
import type { FacilityCallResult } from './FacilityService';

type FrontierConfig = NonNullable<GameConfig['frontier']>;

/** Lo que el runner hace por la Pirámide. */
export interface PyramidCallResult extends FacilityCallResult {
  /** UpdatePyramidLightRadius: el radio de luz nuevo (en píxeles). */
  readonly light?: number;
  /** El objeto de una bola (VAR_0x8000) para STD_FIND_ITEM. */
  readonly item?: string;
  /** Ocultar para siempre la bola de VAR_LAST_TALKED (HidePyramidItem). */
  readonly hideLastTalked?: boolean;
  /** ShowPostBattleHintText: la etiqueta del texto de pista. */
  readonly hint?: string;
  /** BattlePyramidStartMenu: el menú START de la Pirámide. */
  readonly startMenu?: boolean;
  /** SetPyramidFloorPalette: el piso cuya paleta se pone. */
  readonly floorPalette?: number;
}

/** Los ids de las bolas de la Mochila de la Pirámide (PYRAMID_BAG_ITEMS_COUNT huecos). */
export type PyramidBag = readonly (readonly [string, number])[];

/**
 * La Pirámide Batalla (battle_pyramid.c): el reto, los pisos al azar (cuadros, entrada, salida, entrenadores y bolas),
 * las bolas, las pistas tras los combates, la luz, los salvajes de cada ronda y la Mochila de la Pirámide.
 */
export class PyramidService {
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

  /** Los datos sueltos del Frente. */
  private extra(): Readonly<Record<string, unknown>> {
    return this.state().extra ?? {};
  }

  /** Guarda datos sueltos del Frente en la partida. */
  private setExtra(values: Readonly<Record<string, unknown>>): void {
    const s = this.state();
    this.save({ ...s, extra: { ...(s.extra ?? {}), ...values } });
  }

  /** Con qué modo de combate juega. */
  private mode(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.battleModeVar ?? 'VAR_FRONTIER_BATTLE_MODE');
  }

  /** En qué instalación está (VAR_FRONTIER_FACILITY). */
  private facility(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.facilityVar ?? 'VAR_FRONTIER_FACILITY');
  }

  /** Los pisos seguidos que lleva superados. */
  streak(config: FrontierConfig): number {
    const s = this.state();
    return s.streaks[streakKey(config, this.facility(config), this.mode(config), s.lvlMode)] ?? 0;
  }

  /** Los números al azar de los que salen los pisos de este reto (pyramidRandoms). */
  randoms(): number[] {
    return [...((this.extra()['pyramidRandoms'] as number[] | undefined) ?? [0, 0, 0, 0])];
  }

  /** El radio de luz guardado (pyramidLightRadius). */
  light(): number {
    return Number(this.extra()['pyramidLight'] ?? 0);
  }

  /** La Mochila de la Pirámide del modo de nivel de ahora. */
  bag(): PyramidBag {
    return ((this.extra()[`pyramidBag:${this.state().lvlMode}`] as PyramidBag | undefined) ?? []);
  }

  /** Guarda la mochila de la Pirámide de este nivel. */
  private setBag(bag: PyramidBag): void {
    this.setExtra({ [`pyramidBag:${this.state().lvlMode}`]: bag });
  }

  /** CallBattlePyramidFunction. */
  call(config: FrontierConfig, temps: Readonly<Record<string, number>>, itemNumber: (item: string) => number): PyramidCallResult {
    const pc = config.pyramid;
    if (!pc) return {};
    const f = pc.functions;
    const fn = temps['VAR_0x8004'] ?? 0;
    const arg = temps['VAR_0x8005'] ?? 0;
    const value = temps['VAR_0x8006'] ?? 0;
    const state = this.state();
    const facility = this.facility(config);
    const mode = this.mode(config);
    const key = streakKey(config, facility, mode, state.lvlMode);
    const active = activeKey(config, facility, mode, state.lvlMode);
    const lvlKey = (lvl: number) => streakKey(config, facility, mode, lvl);
    const activeFor = (lvl: number) => activeKey(config, facility, mode, lvl);
    switch (fn) {
      case f['init']: {
        // InitPyramidChallenge: el reto en blanco; sin racha activa, racha a 0 y la Mochila de la Pirámide de nuevo.
        const isActive = this.extra()[active] === true;
        this.save({ ...state, challengeStatus: 0, battleNum: 0, challengePaused: false, streaks: isActive ? state.streaks : { ...state.streaks, [key]: 0 } });
        if (!isActive) this.setBag(pc.bagStart.map(([i, q]) => [i, q] as const));
        this.tower.opponents = [];
        return {};
      }
      case f['getData']: {
        const d = pc.data;
        const ex = this.extra();
        const r = arg === d['prize'] ? (this.prize() ? itemNumber(this.prize()) : 0)
          : arg === d['winStreak'] ? state.streaks[key] ?? 0
            : arg === d['winStreakActive'] ? (ex[active] === true ? 1 : 0)
              : arg === d['winStreak50'] ? state.streaks[lvlKey(0)] ?? 0
                : arg === d['winStreakOpen'] ? state.streaks[lvlKey(1)] ?? 0
                  : arg === d['winStreakActive50'] ? (ex[activeFor(0)] === true ? 1 : 0)
                    : arg === d['winStreakActiveOpen'] ? (ex[activeFor(1)] === true ? 1 : 0)
                      : null;
        return r === null ? {} : { temps: { VAR_RESULT: r } };
      }
      case f['setData']: {
        const d = pc.data;
        if (arg === d['prize']) this.setExtra({ pyramidPrize: value ? this.prize() : '' });
        else if (arg === d['winStreak']) this.save({ ...state, streaks: { ...state.streaks, [key]: value } });
        else if (arg === d['winStreakActive']) this.setExtra({ [active]: value !== 0 });
        else if (arg === d['trainerFlags']) this.setExtra({ pyramidTrainerFlags: value });
        return {};
      }
      case f['save']:
        this.save({ ...state, challengeStatus: arg, challengePaused: true });
        return { temps: { [config.challengeStatusVar ?? 'VAR_TEMP_0']: 0 }, save: true };
      case f['setPrize']: {
        const list = (state.streaks[key] ?? 0) > pc.latePrizeAfter ? pc.latePrizes : pc.earlyPrizes;
        this.setExtra({ pyramidPrize: list[this.roll(list.length)] ?? '' });
        return {};
      }
      case f['givePrize']: {
        const item = this.prize();
        return item ? { givePrize: item } : { temps: { VAR_RESULT: 0 } };
      }
      case f['seedFloor']:
        // SeedPyramidFloor: cuatro números al azar para todo el piso y ningún entrenador vencido.
        this.setExtra({ pyramidRandoms: [0, 1, 2, 3].map(() => this.roll(65536)), pyramidTrainerFlags: 0, pyramidHidden: [] });
        return {};
      case f['setItem']: {
        // SetPickupItem: el objeto de la bola de VAR_LAST_TALKED.
        const id = floorTemplateId(pc, this.randoms(), state.battleNum);
        const lastTalked = this.session.requirePlayer().getVar('VAR_LAST_TALKED');
        const itemIndex = lastTalked - (pc.floorTemplates[id]?.numTrainers ?? 0) - 1;
        return { item: pickupItem(pc, this.randoms(), state.battleNum, state.streaks[key] ?? 0, state.lvlMode === 0, itemIndex) };
      }
      case f['hideItem']:
        return { hideLastTalked: true };
      case f['setTrainers']:
        return {};
      case f['showHintText']:
        return { hint: this.hintFor(config) };
      case f['updateStreak']: {
        const next = Math.min(999, (state.streaks[key] ?? 0) + 1);
        const records = { ...state.records };
        if (next > (records[key] ?? 0)) records[key] = next;
        this.save({ ...state, streaks: { ...state.streaks, [key]: next }, records });
        return {};
      }
      case f['currentLocation']:
        return { temps: { VAR_RESULT: this.location(config) } };
      case f['updateLight']:
        if (value === pc.lightSet) {
          this.setExtra({ pyramidLight: arg });
          return { light: arg };
        }
        // PYRAMID_LIGHT_INCR_RADIUS: crece de VAR_0x8005 en VAR_0x8005 hasta 120 (el runner lo anima).
        return { light: Math.min(120, this.light() + arg), temps: { VAR_RESULT: 2, VAR_0x8005: 0 } };
      case f['clearHeldItems']: {
        // ClearPyramidPartyHeldItems: los elegidos dejan sus objetos.
        const sel = new Set(state.selectedPartyMons.filter((n) => n > 0).map((n) => n - 1));
        const party = this.session.requirePlayer().data.party.map((m, i) => (sel.has(i) ? { ...m, heldItemId: null } : m));
        this.session.player = this.session.requirePlayer().with({ party });
        return {};
      }
      case f['setFloorPalette']:
        return { floorPalette: state.battleNum };
      case f['startMenu']:
        return { startMenu: true };
      case f['restoreParty']:
        return {};
      default:
        return {};
    }
  }

  /** El premio que le toca; vacío si no hay. */
  private prize(): string {
    return String(this.extra()['pyramidPrize'] ?? '');
  }

  /** Quita el premio, ya entregado. */
  clearPrize(): void {
    this.setExtra({ pyramidPrize: '' });
  }

  /** CurrentBattlePyramidLocation. */
  location(config: FrontierConfig): number {
    const pc = config.pyramid;
    const map = this.session.currentMap?.id;
    if (!pc) return 0;
    if (isFrontierPlace(config, map, 'pyramidFloor')) return pc.locations.floor;
    if (isFrontierPlace(config, map, 'pyramidTop')) return pc.locations.top;
    return pc.locations.none;
  }

  /** GetUniqueTrainerId: un entrenador del Frente para el puesto `index` (del desafío siguiente en el último piso). */
  private uniqueTrainer(config: FrontierConfig, index: number, taken: readonly string[]): string {
    const roster = this.tower.rosterSync('frontier');
    if (!roster) return '';
    const s = this.state();
    const challengeNum = Math.floor(this.streak(config) / 7);
    const floor = s.battleNum;
    for (let guard = 0; guard < 1000; guard++) {
      const idx = randomScaledTrainer(config, floor === 7 ? challengeNum + 1 : challengeNum, floor, this.roll);
      const id = roster.trainers[idx]?.id ?? '';
      if (id && !taken.slice(0, index).includes(id)) return id;
    }
    return roster.trainers[0]?.id ?? '';
  }

  /**
   * El piso de ahora (GenerateBattlePyramidFloorLayout + LoadBattlePyramidObjectEventTemplates): las celdas y los objetos,
   * sin los entrenadores vencidos (que se quedan pero sin ver al jugador) ni las bolas ya cogidas.
   */
  floor(config: FrontierConfig, squares: readonly PyramidSquare[]): { readonly layout: PyramidFloorLayout; readonly events: MapObjectEvent[] } | null {
    const pc = config.pyramid;
    if (!pc) return null;
    const s = this.state();
    const randoms = this.randoms();
    const layout = buildFloorLayout(pc, randoms, s.battleNum, squares);
    const roster = this.tower.rosterSync('frontier');
    const taken: string[] = [];
    const events = placeFloorObjects(pc, randoms, s.battleNum, squares, (index) => {
      const id = this.uniqueTrainer(config, index, taken);
      taken[index] = id;
      const t = roster?.trainers.find((x) => x.id === id);
      return { id, gfx: t?.graphicsId ?? 'youngster' };
    });
    this.save({ ...this.state(), trainerIds: taken.map((t) => t ?? '') });
    const hidden = new Set((this.extra()['pyramidHidden'] as number[] | undefined) ?? []);
    const flags = Number(this.extra()['pyramidTrainerFlags'] ?? 0);
    const out = events.filter((e) => !hidden.has(e.localId)).map((e) => {
      if (e.kind === 'trainer' && flags & (1 << (e.localId - 1))) return { ...e, sightRange: 0, movement: { kind: 'wander', axes: 'both' } as const, range: { x: 1, y: 1 } };
      return e;
    });
    return { layout, events: out };
  }

  /** HidePyramidItem: la bola cogida ya no está (ni al volver a cargar el piso). */
  hideItem(localId: number): void {
    const hidden = new Set((this.extra()['pyramidHidden'] as number[] | undefined) ?? []);
    hidden.add(localId);
    this.setExtra({ pyramidHidden: [...hidden] });
  }

  /** MarkPyramidTrainerAsBattled: ese entrenador queda vencido (ya no ve y deambula). */
  markTrainer(localId: number): void {
    this.setExtra({ pyramidTrainerFlags: Number(this.extra()['pyramidTrainerFlags'] ?? 0) | (1 << (localId - 1)) });
  }

  /** ShowPostBattleHintText: la pista del entrenador recién vencido (dirección de la salida, bolas o entrenadores). */
  private hintFor(config: FrontierConfig): string {
    const pc = config.pyramid;
    if (!pc) return '';
    const localId = this.session.requirePlayer().getVar('VAR_LAST_TALKED');
    const trainerId = this.state().trainerIds[localId - 1] ?? '';
    const roster = this.tower.rosterSync('frontier');
    const cls = roster?.trainers.find((t) => t.id === trainerId)?.facilityClass ?? '';
    const group = pc.textGroups.find(([c]) => c === cls)?.[1] ?? 0;
    let type = pc.hintTypes[localId - 1] ?? 0;
    const map = this.session.currentMap;
    const exit = this.exitOffset(config);
    const me = map ? this.session.objects.get(localId) : undefined;
    const origin = me ? { x: me.event.at.x, y: me.event.at.y } : { x: 0, y: 0 };
    const remainingItems = [...this.session.objects.values()].filter((o) => o.event.kind === 'item_ball' && o.visible).length;
    const template = pc.floorTemplates[floorTemplateId(pc, this.randoms(), this.state().battleNum)];
    let remainingTrainers = template?.numTrainers ?? 0;
    const flags = Number(this.extra()['pyramidTrainerFlags'] ?? 0);
    for (let i = 0; i < pc.maxTrainers; i++) if (flags & (1 << i)) remainingTrainers--;
    let index = 0;
    // GetPostBattleDirectionHintTextIndex: si la salida está a `min` casillas o más, la dirección; si no, el otro tipo.
    const direction = (min: number, fallback: number): void => {
      const dx = (exit?.x ?? 0) - origin.x;
      const dy = (exit?.y ?? 0) - origin.y;
      if (Math.abs(dx) >= min || Math.abs(dy) >= min || fallback === 0) {
        // Los textos: 0 arriba, 1 izquierda, 2 derecha, 3 abajo (con los empates del original).
        const x = dx;
        const y = dy;
        if (x > 0 && y > 0) index = x >= y ? 2 : 3;
        else if (x < 0 && y < 0) index = x > y ? 0 : 1;
        else if (x === 0) index = y > 0 ? 3 : 0;
        else if (y === 0) index = x > 0 ? 2 : 1;
        else if (x < 0) index = x + y > 0 ? 3 : 1;
        else index = x + y >= 0 ? 2 : 0;
        type = 0;
      } else type = fallback;
    };
    switch (type) {
      case 3: direction(8, 2); break;
      case 4: direction(8, 1); break;
      case 5: direction(16, 2); break;
      case 6: direction(16, 1); break;
      case 7: direction(24, 2); break;
      case 8: direction(24, 1); break;
      case 0: direction(8, 0); break;
      default: break;
    }
    if (type === 1) index = remainingItems;
    if (type === 2) index = remainingTrainers;
    return pc.hintTexts[group]?.[type]?.[index] ?? '';
  }

  /** Dónde está la salida del piso (para las pistas). */
  private exitOffset(config: FrontierConfig): { x: number; y: number } | null {
    const pc = config.pyramid;
    const map = this.session.currentMap;
    if (!pc || !map) return null;
    const ids = map.data.metatileIds ?? [];
    const i = ids.findIndex((m) => m === pc.exitMetatile);
    return i < 0 ? null : { x: i % map.data.width, y: Math.floor(i / map.data.width) };
  }

  /** GenerateBattlePyramidWildMon: el salvaje del hueco elegido con su nivel, habilidad, movimientos e IV. */
  wildMon(config: FrontierConfig, slotIndex: number, partyLevel: number): { readonly mon: PyramidWildMon; readonly level: number; readonly ivs: number | null } | null {
    const pc = config.pyramid;
    if (!pc) return null;
    const s = this.state();
    const round = pyramidRound(pc, this.streak(config));
    const list = (s.lvlMode === 0 ? pc.wildMons.lvl50 : pc.wildMons.open)[round] ?? [];
    const mon = list[slotIndex];
    if (!mon) return null;
    const level = s.lvlMode === 0 ? mon.lvl - 5 + this.roll(11) : partyLevel - mon.lvl - 5 + this.roll(11);
    return { mon, level: Math.max(1, Math.min(100, level)), ivs: this.streak(config) >= 140 ? this.roll(17) + 15 : null };
  }

  /** GenerateBattlePyramidWildMon con BATTLE_PYRAMID_RANDOM_ENCOUNTERS: uno al azar del tema de la ronda. */
  randomWildMon(config: FrontierConfig, slotIndex: number, partyLevel: number, all: Iterable<Species>, random: RandomSource): (PyramidRandomMon & { readonly level: number; readonly ivs: number | null }) | null {
    const pc = config.pyramid;
    if (!pc) return null;
    const s = this.state();
    const round = pyramidRound(pc, this.streak(config));
    const mon = pickPyramidMon(all, pc.wildRequirements?.[round] ?? {}, round, slotIndex, random);
    if (!mon) return null;
    const open = s.lvlMode !== 0;
    return { ...mon, level: pyramidRandomLevel(open ? Math.max(60, partyLevel) : 50, open, round, pc.rounds, random), ivs: this.streak(config) >= 140 ? this.roll(17) + 15 : null };
  }

  /** ChooseWildMonIndex_Land: el hueco (20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1 %). */
  landSlot(): number {
    const r = this.roll(100);
    const cuts = [20, 40, 50, 60, 70, 80, 85, 90, 94, 98, 99, 100];
    return cuts.findIndex((c) => r < c);
  }

  /** El modo de nivel guardado para el inventario: se cambia el del jugador por la Mochila de la Pirámide al entrar. */
  swapInBag(real: InventoryData, toPyramid: (bag: PyramidBag) => InventoryData): InventoryData | null {
    if (this.extra()['pyramidSavedBag']) return null;
    this.setExtra({ pyramidSavedBag: real, pyramidOrder: this.bag().map(([id]) => id) });
    return toPyramid(this.bag());
  }

  /** Al salir de la Pirámide: la Mochila de la Pirámide se guarda y vuelve la de verdad. */
  swapOutBag(current: InventoryData): InventoryData | null {
    const saved = this.extra()['pyramidSavedBag'] as InventoryData | undefined;
    if (!saved) return null;
    this.setBag(this.ordered(current));
    this.setExtra({ pyramidSavedBag: null, pyramidOrder: null });
    return saved;
  }

  /**
   * Dentro, la Mochila de la Pirámide es el inventario del jugador (por bolsillos): aquí vuelve a ser su lista única, en el
   * orden de sus huecos (`pyramidOrder`); lo recién conseguido, al final.
   */
  private ordered(inv: InventoryData): PyramidBag {
    const stacks = Object.values(inv).flat().map((s) => [String(s.itemId), s.quantity] as const);
    const order = (this.extra()['pyramidOrder'] as readonly string[] | null | undefined) ?? [];
    const place = (id: string): number => (order.includes(id) ? order.indexOf(id) : order.length);
    return [...stacks].sort((a, b) => place(a[0]) - place(b[0]));
  }

  /** Lo que enseña la pantalla de la Mochila de la Pirámide. */
  view(): { stacks: { itemId: string; quantity: number }[]; inside: boolean; lvlMode: number } {
    const inside = this.bagSaved;
    const bag = inside ? this.ordered(this.session.requirePlayer().data.inventory) : this.bag();
    return { stacks: bag.map(([itemId, quantity]) => ({ itemId, quantity })), inside, lvlMode: this.state().lvlMode };
  }

  /** MovePyramidBagItemSlotInList. */
  moveItem(from: number, to: number): void {
    const moved = moveSlot(this.bagSaved ? this.ordered(this.session.requirePlayer().data.inventory) : this.bag(), from, to);
    if (this.bagSaved) this.setExtra({ pyramidOrder: moved.map(([id]) => id) });
    else this.setBag(moved);
  }

  /** RemovePyramidBagItem con la mochila guardada (fuera de la Pirámide). */
  tossItem(id: string, quantity: number): void {
    this.setBag(this.bag().map(([i, q]) => (i === id ? [i, q - quantity] as const : [i, q] as const)).filter(([, q]) => q > 0));
  }

  /** ¿Está guardada aparte su mochila de verdad? */
  get bagSaved(): boolean {
    return !!this.extra()['pyramidSavedBag'];
  }
}
