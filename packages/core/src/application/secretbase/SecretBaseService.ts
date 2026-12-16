import type { SpecialAction } from '../../domain/scripting/SpecialActions';
import { EMPTY_GAME_CONFIG, type GameConfig, type SecretBasesConfig } from '../../domain/config/GameConfig';
import type { DecorationData } from '../../domain/decoration/Decoration';
import { secretBaseGroup, type PlacedDecoration, type SecretBaseState } from '../../domain/secretbase/SecretBase';
import type { MetatileChange, WorldMap } from '../../domain/world/WorldMap';
import { TilePosition } from '../../domain/world/TilePosition';
import type { TileBehavior } from '../../domain/world/TileBehavior';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import { Collision } from '../../domain/world/TileBehavior';
import { DecorationService } from '../decoration/DecorationService';

/** Lo que el servicio le pide al intérprete (los warps los hace él, con sus fundidos y scripts de mapa). */
export interface SecretBaseHost {
  warp(mapId: string, warpId: number | null, x: number | null, y: number | null): Promise<void>;
  /** La animación de "X usó el movimiento" del Pokémon del equipo (antes de Poder Secreto). */
  showFieldMoveMon(partySlot: number): Promise<void>;
}

export interface SecretBaseOutcome {
  readonly temps: Readonly<Record<string, number>>;
  readonly strVars: Readonly<Record<number, string>>;
}

const FRAME_MS = 1000 / 60;

/**
 * Bases secretas (secret_base.c y los efectos de campo de fldeff_misc.c): crear la base con Poder Secreto, entrar y
 * salir, mudarse, cómo se ve al cargar el mapa (la entrada abierta fuera; dentro, los adornos y el PC) y el PC.
 * Solo existe la base del jugador: las de otros llegan por mezcla de registros (FASE MULTIJUGADOR).
 */
export class SecretBaseService {
  private config: GameConfig | null = null;
  private decorations: DecorationData | null = null;
  /**
   * El cambio de mapa pendiente: en el original EnterSecretBase y compañía solo crean una tarea y el warp ocurre en
   * el waitstate, después de los setvar que siguen al special (VAR_SECRET_BASE_INITIALIZED…).
   */
  private pending: (() => Promise<void>) | null = null;
  /** Casillas que cambian los adornos puestos (para devolverlas a como estaban al guardar uno). */
  private decorationKeys = new Set<string>();

  /** Hace el cambio de mapa pendiente (el intérprete lo llama en waitstate y al acabar el script). */
  async flushPending(): Promise<void> {
    const pending = this.pending;
    this.pending = null;
    if (pending) await pending();
  }

  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly presenter: IRendererPort,
    private readonly audio: IAudioPort,
    private readonly host: SecretBaseHost,
  ) {}

  private async gameConfig(): Promise<GameConfig> {
    this.config ??= await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    return this.config;
  }

  private async decorationData(): Promise<DecorationData | null> {
    this.decorations ??= await this.repository.getDecorations().catch(() => null);
    return this.decorations;
  }

  /** La casilla de delante del jugador. */
  private front(): { x: number; y: number } {
    const p = this.session.requirePlayer();
    const at = p.position.step(p.facing);
    return { x: at.x, y: at.y };
  }

  private metatileAt(x: number, y: number): number | undefined {
    const override = this.session.tileOverrides.get(`${x},${y}`);
    if (override) return override.metatile;
    const map = this.session.requireMap();
    if (x < 0 || y < 0 || x >= map.data.width || y >= map.data.height) return undefined;
    return map.data.metatileIds?.[y * map.data.width + x];
  }

  /** Cambia casillas (en la sesión y, si no es en silencio, en pantalla). */
  private async setTiles(changes: readonly MetatileChange[], draw: boolean): Promise<void> {
    if (changes.length === 0) return;
    for (const c of changes) this.session.tileOverrides.set(`${c.x},${c.y}`, c);
    if (!draw) return;
    const map = this.session.requireMap();
    await this.presenter.setMetatiles(changes.map((c) => ({ ...c, above: map.data.metatiles?.[String(c.metatile)]?.above ?? false })));
  }

  /** ¿Es este mapa la base del jugador? (Solo se entra en la suya.) */
  private isPlayersBaseMap(map: WorldMap, cfg: SecretBasesConfig): SecretBaseState | null {
    const base = this.session.requirePlayer().data.secretBase ?? null;
    if (!base || map.data.mapType !== 'secret_base') return null;
    return cfg.groups[secretBaseGroup(base.baseId)]?.map === map.id ? base : null;
  }

  /**
   * Al cargar un mapa (antes de dibujarlo): SetOccupiedSecretBaseEntranceMetatiles fuera; dentro de la base,
   * InitSecretBaseAppearance (los adornos y el PC escondido la primera vez) y los muñecos y cojines.
   */
  async onMapLoaded(map: WorldMap): Promise<void> {
    const cfg = (await this.gameConfig()).secretBases;
    if (!cfg) return;
    const player = this.session.requirePlayer();
    const base = player.data.secretBase ?? null;
    if (base) {
      for (const e of map.data.events) {
        if (e.kind !== 'secret_base' || e.baseId !== base.baseId) continue;
        const current = this.metatileAt(e.at.x, e.at.y);
        const entrance = cfg.entrances.find((t) => t.closed === current);
        if (entrance) await this.setTiles([{ x: e.at.x, y: e.at.y, metatile: entrance.open, impassable: true }], false);
      }
    }
    this.decorationKeys.clear();
    const own = this.isPlayersBaseMap(map, cfg);
    if (!own) {
      // La habitación del jugador: sus muñecos y cojines (los objetos con FLAG_DECORATION_N fuera de una base).
      if (map.data.mapType !== 'secret_base' && this.hasDecorationObjects(map, cfg)) {
        const data = await this.decorationData();
        if (data) this.showDecorationSprites(map, player.data.roomDecorations ?? [], data, cfg, false);
      }
      return;
    }
    const data = await this.decorationData();
    if (data) await this.applyDecorationTiles(map, own.decorations, data, false);
    if (player.getVar(cfg.initializedVar) === 1) {
      const pc = this.findMetatile(map, cfg.metatiles.pc);
      if (pc) await this.setTiles([{ ...pc, metatile: cfg.metatiles.ground, impassable: true }], false);
    }
    if (data) this.showDecorationSprites(map, own.decorations, data, cfg, false);
  }

  private hasDecorationObjects(map: WorldMap, cfg: SecretBasesConfig): boolean {
    return map.data.events.some((e) => (e.kind === 'npc' || e.kind === 'trainer') && 'hideFlag' in e && !!e.hideFlag && cfg.decorationFlags.includes(e.hideFlag));
  }

  /** Pone los metatiles de los adornos y recuerda qué casillas tocan. */
  private async applyDecorationTiles(map: WorldMap, placed: readonly PlacedDecoration[], data: DecorationData, draw: boolean): Promise<void> {
    const changes = this.decorationTiles(map, placed, data);
    for (const c of changes) this.decorationKeys.add(`${c.x},${c.y}`);
    await this.setTiles(changes, draw);
  }

  /**
   * Vuelve a pintar los adornos tras colocar o guardar uno (ClearRearrangementNonSprites + ShowDecorationOnMap): las
   * casillas que tenían adorno vuelven a las del mapa y se ponen los que quedan; luego los muñecos y cojines.
   */
  private async redrawDecorations(isPlayerRoom: boolean): Promise<void> {
    const cfg = (await this.gameConfig()).secretBases;
    const data = await this.decorationData();
    if (!cfg || !data) return;
    const map = this.session.requireMap();
    const player = this.session.requirePlayer();
    if (!isPlayerRoom) {
      const reverts: (MetatileChange & { above: boolean })[] = [];
      for (const key of this.decorationKeys) {
        this.session.tileOverrides.delete(key);
        const [x = 0, y = 0] = key.split(',').map(Number);
        const metatile = map.data.metatileIds?.[y * map.data.width + x];
        const tile = map.data.tiles[y * map.data.width + x];
        if (metatile === undefined || !tile) continue;
        reverts.push({ x, y, metatile, impassable: tile.collision === Collision.Blocked, elevation: tile.elevation, above: map.data.metatiles?.[String(metatile)]?.above ?? false });
      }
      this.decorationKeys.clear();
      if (reverts.length > 0) await this.presenter.setMetatiles(reverts);
      await this.applyDecorationTiles(map, player.data.secretBase?.decorations ?? [], data, true);
    }
    const placed = isPlayerRoom ? player.data.roomDecorations ?? [] : player.data.secretBase?.decorations ?? [];
    this.showDecorationSprites(map, placed, data, cfg, true);
  }

  /** El PC de adornos de la base o de la habitación (ShowSecretBaseDecorationMenu / DoPlayerRoomDecorationMenu). */
  async openDecorationMenu(isPlayerRoom: boolean): Promise<void> {
    const cfg = (await this.gameConfig()).secretBases;
    const data = await this.decorationData();
    if (!cfg || !data) return;
    const service = new DecorationService(this.session, this.presenter, this.audio, data, cfg, { redrawDecorations: () => this.redrawDecorations(isPlayerRoom) });
    await this.presenter.runDecorationMenu(service.controller(isPlayerRoom));
  }

  /** Dónde está un metatile en el mapa original (FindMetatileIdMapCoords). */
  private findMetatile(map: WorldMap, metatile: number): { x: number; y: number } | null {
    const i = map.data.metatileIds?.indexOf(metatile) ?? -1;
    return i < 0 ? null : { x: i % map.data.width, y: Math.floor(i / map.data.width) };
  }

  /**
   * ShowDecorationOnMap_: cada casilla del adorno (de abajo a la izquierda hacia arriba), sin pisar si es un
   * mueble de capa alta o una casilla "impasable"; contra la pared se usa la versión con fondo de pared (+1).
   */
  decorationTiles(map: WorldMap, placed: readonly PlacedDecoration[], data: DecorationData): MetatileChange[] {
    const behaviors = new Map<string, TileBehavior>();
    const behaviorAt = (x: number, y: number): TileBehavior | undefined => {
      const pos = TilePosition.of(x, y);
      return behaviors.get(`${x},${y}`) ?? (map.contains(pos) ? map.tileAt(pos).behavior : undefined);
    };
    const changes: MetatileChange[] = [];
    for (const p of placed) {
      const d = data.decorations.find((x) => x.id === p.id);
      if (!d || d.permission === 'sprite' || !d.metatiles) continue;
      const w = d.width ?? 1;
      const h = d.height ?? 1;
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const x = p.x + i;
          const y = p.y - h + 1 + j;
          const metatile = d.metatiles[j * w + i];
          if (metatile === undefined) continue;
          const info = map.data.metatiles?.[String(metatile)];
          const impassable = info?.behavior === 'secret_base_impassable' || (d.permission !== 'pass_floor' && (info?.layer ?? 0) !== 0);
          const overWall = d.permission !== 'wall' && behaviorAt(x, y) === 'secret_base_north_wall';
          const id = overWall ? metatile | 1 : metatile;
          const elevation = d.elevations?.[j * w + i];
          changes.push({ x, y, metatile: id, impassable, ...(elevation !== undefined ? { elevation } : {}) });
          const placedInfo = map.data.metatiles?.[String(id)];
          if (placedInfo) behaviors.set(`${x},${y}`, placedInfo.behavior);
        }
      }
    }
    return changes;
  }

  /**
   * InitSecretBaseDecorationSprites: los muñecos y cojines son los objetos de la base con FLAG_DECORATION_N, con el
   * gráfico en su VAR_OBJ_GFX_ID; se colocan en la casilla del adorno, en orden.
   */
  private showDecorationSprites(map: WorldMap, placed: readonly PlacedDecoration[], data: DecorationData, cfg: SecretBasesConfig, draw: boolean): void {
    let player = this.session.requirePlayer();
    const objects = map.data.events.filter((e) => (e.kind === 'npc' || e.kind === 'trainer') && 'hideFlag' in e && e.hideFlag && cfg.decorationFlags.includes(e.hideFlag));
    const wasVisible = new Set<number>();
    for (const o of objects) {
      if (o.kind !== 'npc' && o.kind !== 'trainer') continue;
      const state = this.session.objects.get(o.localId);
      if (state?.visible) wasVisible.add(o.localId);
      if (state) state.visible = false;
      if (o.hideFlag) player = player.setFlag(o.hideFlag);
    }
    let next = 0;
    for (const p of placed) {
      const d = data.decorations.find((x) => x.id === p.id);
      if (!d || d.permission !== 'sprite' || d.graphicsNum === undefined) continue;
      const flag = cfg.decorationFlags[next++];
      const object = objects.find((o) => 'hideFlag' in o && o.hideFlag === flag);
      if (!flag || !object || (object.kind !== 'npc' && object.kind !== 'trainer')) continue;
      const slot = /^var_([0-9a-f])$/.exec(object.graphicsId)?.[1];
      if (slot) player = player.setVar(`VAR_OBJ_GFX_ID_${slot.toUpperCase()}`, d.graphicsNum);
      player = player.clearFlag(flag);
      const state = this.session.objects.get(object.localId);
      if (state) {
        state.visible = true;
        state.x = p.x;
        state.y = p.y;
      }
      this.session.player = player;
      if (draw && state) {
        // Se vuelve a crear con el gráfico nuevo (VAR_OBJ_GFX_ID) en su casilla.
        void this.presenter.setObjectVisible(object.localId, false, null);
        void this.presenter.setObjectVisible(object.localId, true, { ...state.event, at: { x: p.x, y: p.y } });
      }
      wasVisible.delete(object.localId);
    }
    if (draw) for (const id of wasVisible) void this.presenter.setObjectVisible(id, false, null);
    this.session.player = player;
  }

  async run(action: SpecialAction, _temps: Readonly<Record<string, number>>, resultVar: string | null): Promise<SecretBaseOutcome> {
    const config = await this.gameConfig();
    const cfg = config.secretBases;
    const out = { temps: {} as Record<string, number>, strVars: {} as Record<number, string> };
    const result = (value: number): SecretBaseOutcome => ({ ...out, temps: { ...out.temps, [resultVar ?? 'VAR_RESULT']: value } });
    if (!cfg) return out;
    let player = this.session.requirePlayer();
    const base = player.data.secretBase ?? null;
    const map = this.session.requireMap();
    switch (action) {
      case 'secret_base.type_in_front': {
        // GetSecretBaseTypeInFrontOfPlayer: VAR_0x8007 (0 si no hay hueco).
        const front = this.front();
        const current = this.metatileAt(front.x, front.y);
        const entrance = cfg.entrances.find((e) => e.closed === current || e.open === current);
        return { ...out, temps: { VAR_0x8007: entrance?.type ?? 0 } };
      }
      case 'secret_base.has_base':
        return result(base ? 1 : 0);
      case 'secret_base.set': {
        // SetPlayerSecretBase: la base del hueco actual, en la sección del mapa de aquí.
        const id = this.session.currentSecretBaseId ?? 0;
        this.session.player = player.with({ secretBase: { baseId: id, mapSection: map.data.regionMapSection ?? null, decorations: [], timesEntered: 0 } });
        return out;
      }
      case 'secret_base.enter': {
        if (!base) return out;
        const group = cfg.groups[secretBaseGroup(base.baseId)];
        if (!group) return out;
        // SetDynamicWarp(0, mapa actual, WARP_ID_NONE): se vuelve a la casilla de delante del hueco.
        const at = player.position;
        player = player.with({
          secretBase: { ...base, timesEntered: Math.min(255, base.timesEntered + 1) },
          dynamicWarp: { mapConstant: map.id, warpId: null, x: at.x, y: at.y },
        });
        this.session.player = player;
        this.pending = () => this.host.warp(group.map, group.warpId, null, null);
        return out;
      }
      case 'secret_base.enter_new': {
        // EnterNewlyCreatedSecretBase: delante del PC, mirando hacia él, y el PC se ve.
        if (!base) return out;
        const group = cfg.groups[secretBaseGroup(base.baseId)];
        if (!group) return out;
        this.session.player = player.face('up');
        this.pending = async () => {
          await this.host.warp(group.map, null, group.pcX, group.pcY);
          this.session.player = this.session.requirePlayer().face('up');
          await this.presenter.faceObject('player', 'up');
          const here = this.session.requireMap();
          const pc = this.findMetatile(here, cfg.metatiles.pc);
          if (pc) await this.setTiles([{ ...pc, metatile: cfg.metatiles.pc, impassable: true }], true);
        };
        return out;
      }
      case 'secret_base.clear_and_leave':
      case 'secret_base.move_out': {
        // ClearAndLeaveSecretBase / MoveOutOfSecretBase: sin base y de vuelta a la entrada (que ya no se abre).
        const back = player.data.dynamicWarp ?? null;
        this.session.player = player.with({ secretBase: null });
        if (back) this.pending = () => this.host.warp(back.mapConstant, back.warpId ?? null, back.x ?? null, back.y ?? null);
        return out;
      }
      case 'secret_base.move_out_outside': {
        // MoveOutOfSecretBaseFromOutside: se cierra la entrada vieja si está en este mapa y se deja la base.
        if (base) {
          const old = map.data.events.find((e) => e.kind === 'secret_base' && e.baseId === base.baseId);
          if (old) {
            const current = this.metatileAt(old.at.x, old.at.y);
            const entrance = cfg.entrances.find((e) => e.open === current);
            if (entrance) await this.setTiles([{ x: old.at.x, y: old.at.y, metatile: entrance.closed, impassable: true }], true);
          }
        }
        this.session.player = this.session.requirePlayer().with({ secretBase: null });
        return out;
      }
      case 'secret_base.map_name': {
        // GetSecretBaseNearbyMapName: el nombre de la sección donde está la base.
        const region = await this.repository.getRegionMap().catch(() => null);
        const section = base?.mapSection ?? null;
        const name = section ? region?.sections[region.aliases[section] ?? section]?.name ?? '' : '';
        return { ...out, strVars: { 0: name } };
      }
      case 'secret_base.decoration_sprites': {
        const data = await this.decorationData();
        const own = this.isPlayersBaseMap(map, cfg);
        if (data && own) this.showDecorationSprites(map, own.decorations, data, cfg, true);
        return out;
      }
      case 'secret_base.pc_turn_off': {
        // DoSecretBasePCTurnOffEffect.
        this.audio.playSound('se_pc_off');
        const front = this.front();
        await this.setTiles([{ ...front, metatile: cfg.metatiles.pc, impassable: true }], true);
        return out;
      }
      case 'decoration.menu':
        await this.openDecorationMenu(false);
        return out;
      default:
        return out;
    }
  }

  /**
   * Animaciones de campo de las bases: Poder Secreto (FldEff_SecretPower*: el Pokémon, su sonido, el sprite en la
   * casilla de delante y la entrada que se abre a mitad) y el PC de la base al encenderse (Task_SecretBasePCTurnOn).
   */
  async fieldAnimation(name: string, partySlot: number): Promise<void> {
    const cfg = (await this.gameConfig()).secretBases;
    if (!cfg) return;
    const front = this.front();
    const wait = (frames: number): Promise<void> => this.presenter.delay(frames * FRAME_MS);
    if (name === 'FLDEFF_PCTURN_ON') {
      const pcOn = cfg.metatiles.pcOn;
      if (pcOn === undefined) return;
      // Encendido en los fotogramas 4, 12 y 20; apagado en el 8 y el 16.
      for (const on of [true, false, true, false, true]) {
        await wait(4);
        await this.setTiles([{ ...front, metatile: on ? pcOn : cfg.metatiles.pc, impassable: true }], true);
      }
      return;
    }
    const effect = cfg.fieldEffects[name];
    if (!effect) return;
    await this.host.showFieldMoveMon(partySlot);
    const current = this.metatileAt(front.x, front.y);
    const entrance = cfg.entrances.find((e) => e.closed === current || e.open === current);
    if (effect.sound) this.audio.playSound(effect.sound);
    void this.presenter.playFieldEffect(effect.sprite, front, 0, { flipX: entrance?.flipX === true });
    await wait(effect.toggleAt);
    // ToggleSecretBaseEntranceMetatile.
    if (entrance) await this.setTiles([{ ...front, metatile: current === entrance.closed ? entrance.open : entrance.closed, impassable: true }], true);
    await wait(Math.max(0, effect.duration - effect.toggleAt));
  }
}
