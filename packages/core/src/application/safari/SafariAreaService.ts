import type { GameConfig } from '../../domain/config/GameConfig';
import type { PlayerState } from '../../domain/player/PlayerState';
import {
  areaCallDue, areaEncounters, areaGround, areaMachines, newSafariAreas, objectAt, objectCounts, objectSpot, ownedObjects, passDays, swapAreas, withArea, withLots, withObject, withoutObject,
  type AreaObjectKind, type SafariAreasConfig, type SafariAreasState,
} from '../../domain/safari/SafariAreas';
import { fillBlocks, spotAt, type MapBlocks } from '../../domain/world/MapBlocks';
import { MapId, WorldMap } from '../../domain/world/WorldMap';
import { text } from '../../shared/Texts';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { AreaBoardController, AreaObjectsController, IScriptPresenterPort } from '../ports/driven/IScriptPresenterPort';
import type { GameSession } from '../session/GameSession';

/** Lo que la zona necesita del resto del juego. */
interface SafariAreaHost {
  config(): Promise<GameConfig>;
  /** Los minutos que se llevan jugados. */
  minutes(): number;
}

/** Lo que mide una casilla en pantalla. */
const TILE = 16;
/** No se ha puesto o no hay ningún objeto. */
export const NO_OBJECT = 255;
/** FieldSystem_CheckSafariObjectPlacement: se puede, no caben más en la zona, no se tiene nada que poner ahí o no hay sitio. */
const PLACE = { ok: 0, full: 1, nothing: 2, noRoom: 3 } as const;

/** Todo lo que hace falta para trabajar con la zona en la que se está. */
interface Here {
  readonly rules: SafariAreasConfig;
  readonly blocks: MapBlocks;
  readonly state: SafariAreasState;
  /** El hueco, y la casilla del jugador dentro de él. */
  readonly spot: number;
  readonly x: number;
  readonly y: number;
}

/** La Zona Safari hecha a gusto del jugador: monta su mapa, pone y quita objetos, cambia las zonas y cuenta los días. */
export class SafariAreaService {
  constructor(private readonly session: GameSession, private readonly repository: IDataRepositoryPort, private readonly presenter: IScriptPresenterPort, private readonly random: IRandomPort, private readonly host: SafariAreaHost) {}

  /** Las reglas, si el juego la tiene. */
  private async rules(): Promise<SafariAreasConfig | null> {
    return (await this.host.config()).safari?.areas ?? null;
  }

  /** Cómo está la del jugador; la primera vez le toca una al azar. */
  private stateOf(rules: SafariAreasConfig): SafariAreasState {
    const player = this.session.requirePlayer();
    if (player.data.safariAreas) return player.data.safariAreas;
    const fresh = newSafariAreas(rules, this.random.nextInt(rules.starts.length));
    this.session.player = player.with({ safariAreas: fresh });
    return fresh;
  }

  /** Guarda cómo queda. */
  private save(safariAreas: SafariAreasState): void {
    this.session.player = this.session.requirePlayer().with({ safariAreas });
  }

  /** El mapa con las zonas del jugador, sus objetos y los Pokémon de la zona en la que está; los demás mapas, como vienen. */
  async build(map: WorldMap): Promise<WorldMap> {
    const rules = await this.rules();
    const { blocks } = map.data;
    if (!rules || !blocks || String(map.id) !== rules.map) return map;
    const state = this.stateOf(rules);
    const filled = fillBlocks(map.data, blocks, state.areas.map(({ area }) => area));
    const machines = areaMachines(rules, blocks, state, this.session.requirePlayer().data.gender === 'female', TILE);
    const { x, y } = this.session.requirePlayer().position;
    return new WorldMap({ ...filled, machines, encounters: this.wildAt(rules, map, state, spotAt(blocks, x, y)?.spot ?? null) });
  }

  /** Los Pokémon de un hueco; fuera de las zonas, ninguno. */
  private wildAt(rules: SafariAreasConfig, map: WorldMap, state: SafariAreasState, spot: number | null): WorldMap['data']['encounters'] {
    this.wildSpot = spot;
    const here = spot === null ? undefined : state.areas[spot];
    return here ? areaEncounters(rules, map.data.blockWild?.[here.area] ?? [], here.objects, state.days[here.area] ?? 0) : [];
  }
  /** El hueco cuyos Pokémon salen ahora. */
  private wildSpot: number | null = null;

  /** Tras un paso: al cambiar de zona, cambian los Pokémon. */
  async afterStep(): Promise<void> {
    const here = this.session.currentMap?.data.blocks ? await this.here() : null;
    const map = this.session.currentMap;
    const rules = await this.rules();
    if (!map?.data.blocks || !rules || String(map.id) !== rules.map || (here?.spot ?? null) === this.wildSpot) return;
    this.session.currentMap = new WorldMap({ ...map.data, encounters: this.wildAt(rules, map, this.stateOf(rules), here?.spot ?? null) });
  }

  /** Dónde está el jugador dentro de sus zonas, o `null` si no está en ninguna. */
  private async here(): Promise<Here | null> {
    const rules = await this.rules();
    const map = this.session.currentMap;
    if (!rules || !map?.data.blocks || String(map.id) !== rules.map) return null;
    const { x, y } = this.session.requirePlayer().position;
    const at = spotAt(map.data.blocks, x, y);
    return at ? { rules, blocks: map.data.blocks, state: this.stateOf(rules), ...at } : null;
  }

  /** El guion que toca al pulsar A: poner algo en la casilla libre de delante, o quitar lo que haya (FieldSystem_CanPlaceSafariObject). */
  async script(): Promise<string | null> {
    const { safari } = await this.host.config();
    const here = await this.here();
    if (!here || !safari || !this.session.requirePlayer().hasFlag(safari.flag)) return null;
    if (this.facing(here) >= 0) return here.rules.scripts.remove;
    if (here.state.lots === 0) return null;
    return objectSpot(this.ground(here), here, this.session.requirePlayer().facing, 1, 1) ? here.rules.scripts.place : null;
  }

  /** ¿Se navega? Entonces lo que se pone va en el agua. */
  private get onWater(): boolean {
    return this.session.requirePlayer().data.movementMode === 'surf';
  }

  /** Dónde se puede poner algo en la zona en la que se está. */
  private ground({ rules, blocks, state, spot }: Here): ReturnType<typeof areaGround> {
    return areaGround(rules, blocks, state, spot, this.onWater);
  }

  /** El objeto que hay delante (su puesto en la zona); -1, ninguno. */
  private facing({ rules, state, spot, x, y }: Here): number {
    const { facing } = this.session.requirePlayer();
    const [dx, dy] = [facing === 'right' ? 1 : facing === 'left' ? -1 : 0, facing === 'down' ? 1 : facing === 'up' ? -1 : 0];
    return objectAt(rules, state.areas[spot]?.objects ?? [], x + dx, y + dy);
  }

  /** Los objetos que tiene el jugador. */
  private owned({ rules, state }: Pick<Here, 'rules' | 'state'>): number[] {
    return ownedObjects(rules, this.session.requirePlayer().data.trainerId, state.lots);
  }

  /** ¿Se puede poner algo aquí? (FieldSystem_CheckSafariObjectPlacement). */
  async check(): Promise<number> {
    const here = await this.here();
    if (!here) return PLACE.noRoom;
    if ((here.state.areas[here.spot]?.objects.length ?? 0) >= here.rules.most) return PLACE.full;
    // En tierra siempre cabe algo de una casilla; en el agua hay que tener algo que vaya allí, y que quepa.
    if (!this.onWater) return PLACE.ok;
    const kinds = this.owned(here).flatMap((id) => here.rules.objects[id] ?? []).filter(({ water }) => water);
    if (kinds.length === 0) return PLACE.nothing;
    return kinds.some((kind) => this.spotFor(here, kind)) ? PLACE.ok : PLACE.noRoom;
  }

  /** Dónde caería un objeto. */
  private spotFor(here: Here, { width, height }: AreaObjectKind): { readonly x: number; readonly y: number } | null {
    return objectSpot(this.ground(here), here, this.session.requirePlayer().facing, width, height);
  }

  /** SafariDecoration: se elige un objeto de la lista y se pone. Devuelve cuál, o `NO_OBJECT`. */
  async decorate(): Promise<number> {
    const here = await this.here();
    if (!here || !this.presenter.openAreaObjects) return NO_OBJECT;
    const { rules, state, spot } = here;
    const female = this.session.requirePlayer().data.gender === 'female';
    const left = rules.most - (state.areas[spot]?.objects.length ?? 0);
    /** Por qué no se puede poner uno (SafariDecoration_CheckObjectPlaceable). */
    const problem = (kind: AreaObjectKind): 'full' | 'land' | 'water' | 'space' | null =>
      (left <= 0 ? 'full' : kind.water !== this.onWater ? (this.onWater ? 'water' : 'land') : this.spotFor(here, kind) ? null : 'space');
    const list: AreaObjectsController = {
      left,
      objects: this.owned(here).flatMap((id) => {
        const kind = rules.objects[id];
        return kind ? [{ id, name: text(`safariObjects.${id}`), about: text(`safariObjects.about.${id}`), look: (female ? kind.looks[1] : undefined) ?? kind.looks[0], problem: problem(kind) }] : [];
      }),
    };
    const id = await this.presenter.openAreaObjects(list);
    const kind = id === null ? undefined : rules.objects[id];
    const at = kind && !problem(kind) ? this.spotFor(here, kind) : null;
    if (id === null || !at) return NO_OBJECT;
    this.save(withObject(state, spot, { id, ...at }));
    await this.redraw();
    return id;
  }

  /** FieldSystem_GetFacingSafariObject: cuál es el objeto de delante y su puesto. */
  async inFront(): Promise<{ readonly id: number; readonly index: number }> {
    const here = await this.here();
    const index = here ? this.facing(here) : -1;
    return { id: here?.state.areas[here.spot]?.objects[index]?.id ?? NO_OBJECT, index: Math.max(0, index) };
  }

  /** Quita un objeto de la zona en la que se está. */
  async remove(index: number): Promise<void> {
    const here = await this.here();
    if (!here) return;
    this.save(withoutObject(here.state, here.spot, index));
    await this.redraw();
  }

  /** Vuelve a poner los objetos del mapa: lo demás no ha cambiado. */
  private async redraw(): Promise<void> {
    const here = await this.here();
    const map = this.session.currentMap;
    if (!here || !map) return;
    const player: PlayerState = this.session.requirePlayer();
    const machines = areaMachines(here.rules, here.blocks, here.state, player.data.gender === 'female', TILE);
    this.session.currentMap = new WorldMap({ ...map.data, machines, encounters: this.wildAt(here.rules, map, here.state, here.spot) });
    await this.presenter.refreshMachines?.(machines);
  }

  /** SafariAreaCustomizer: se cambian las zonas o su orden. Si algo ha cambiado, se pone su bandera. */
  async customize(): Promise<void> {
    const rules = await this.rules();
    if (!rules || !this.presenter.openAreaBoard) return;
    let changed = false;
    /** Apunta un cambio. */
    const change = (state: SafariAreasState): void => {
      changed = true;
      this.save(state);
    };
    const board: AreaBoardController = {
      kinds: Array.from({ length: rules.kinds }, (_, i) => text(`safariAreas.${i}`)),
      areas: () => this.stateOf(rules).areas.map(({ area }) => area),
      // Cuántos objetos de cada clase hay solo se cuenta cuando ya se pueden poner.
      counts: (spot) => (this.stateOf(rules).lots > 0 ? objectCounts(rules, this.stateOf(rules).areas[spot]?.objects ?? []) : null),
      put: (spot, area) => (this.stateOf(rules).areas[spot]?.area === area ? undefined : change(withArea(this.stateOf(rules), spot, area))),
      swap: (a, b) => change(swapAreas(this.stateOf(rules), a, b)),
    };
    await this.presenter.openAreaBoard(board);
    const player = this.session.requirePlayer();
    this.session.player = changed ? player.setFlag(rules.changed) : player.clearFlag(rules.changed);
  }

  /** ScrCmd_CheckSafariZoneChallengeCompleted: ¿lleva el Pokémon que pide esa prueba, capturado por el jugador en la zona? */
  async passed(test: number): Promise<boolean> {
    const rules = await this.rules();
    const { party, trainerId } = this.session.requirePlayer().data;
    // Los que nacen de un huevo llegan al nivel 1: así no vale abrirlo dentro.
    return party.some((mon) => !mon.isEgg && String(mon.speciesId) === rules?.tests[test] && mon.originalTrainer?.id === trainerId && mon.met?.mapSection === rules.section && mon.met.level > 1);
  }

  /** Empieza a contar lo que falta para la siguiente llamada (ScrCmd_UpdateSafariZoneIGT) y, si el guarda da lotes de objetos, los apunta. */
  async wait(lots: number): Promise<void> {
    const rules = await this.rules();
    if (rules) this.save(withLots(this.stateOf(rules), lots, this.host.minutes()));
  }

  /** Mira si el guarda tiene que llamar, y lo deja pedido con su bandera. */
  async phone(): Promise<void> {
    const { safari, pokedex } = await this.host.config();
    const rules = safari?.areas;
    const player = this.session.requirePlayer();
    if (!rules || !player.data.safariAreas) return;
    // De una en una: hasta que no se atiende la que hay, no se pide otra.
    const { news, ...rest } = rules.calls;
    if (Object.values(rest).some((flag) => player.hasFlag(flag))) return;
    const call = areaCallDue(rules, player.data.safariAreas, player.getVar(rules.story), this.host.minutes(), player.hasFlag(pokedex.nationalFlag));
    const flags = [...(call ? [rules.calls[call]] : []), ...(player.data.safariAreas.news.length > 0 ? [news] : [])];
    this.session.player = flags.reduce((p, flag) => p.setFlag(flag), player);
  }

  /** Los nombres de las zonas con Pokémon nuevos, que se dan por contados. */
  async takeNews(): Promise<readonly string[]> {
    const rules = await this.rules();
    if (!rules) return [];
    const state = this.stateOf(rules);
    this.save({ ...state, news: [] });
    return state.news.map((area) => text(`safariAreas.${area}`));
  }

  /** Pasan unos días (SaveData_SafariZone_CheckAreasWithUpdatedEncounters): dentro de la zona se guardan para la salida. */
  async pass(days: number): Promise<void> {
    const { safari } = await this.host.config();
    const player = this.session.requirePlayer();
    if (!safari?.areas || !player.data.safariAreas?.lots) return;
    if (player.hasFlag(safari.flag)) this.save({ ...player.data.safariAreas, waiting: player.data.safariAreas.waiting + days });
    else await this.grow(safari.areas, player.data.safariAreas, days);
  }

  /** Al salir se cuentan los días que han pasado dentro. */
  async leave(): Promise<void> {
    const rules = await this.rules();
    const state = this.session.requirePlayer().data.safariAreas;
    if (rules && state && state.waiting > 0) await this.grow(rules, { ...state, waiting: 0 }, state.waiting);
  }

  /** Suma los días a las zonas puestas, mirando en el mapa qué Pokémon tiene cada una. */
  private async grow(rules: SafariAreasConfig, state: SafariAreasState, days: number): Promise<void> {
    const map = await this.repository.getMap(MapId(rules.map)).catch(() => null);
    this.save(passDays(rules, map?.data.blockWild ?? [], state, days));
  }
}
