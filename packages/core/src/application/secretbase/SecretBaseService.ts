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
import { text } from '../../shared/Texts';
import type { Direction } from '../../domain/world/Direction';
import type { MovementStep } from '../../domain/scripting/Movement';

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

  /** Los datos del juego, leídos una sola vez. */
  private async gameConfig(): Promise<GameConfig> {
    this.config ??= await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    return this.config;
  }

  /** Los adornos del juego, o `null`. */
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

  /** La casilla dibujada ahí, contando los cambios hechos. */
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

  /** ¿Tiene el mapa sitios reservados para los adornos con forma de personaje? */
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
    const config = await this.gameConfig();
    const cfg = config.secretBases;
    const data = await this.decorationData();
    if (!cfg || !data) return;
    const service = new DecorationService(this.session, this.presenter, this.audio, data, cfg, { playerGraphics: config.playerGraphics?.decorating ?? { male: '', female: '' }, redrawDecorations: () => this.redrawDecorations(isPlayerRoom) });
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

  /** Hace un `special` de las bases secretas o de los adornos. */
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
      case 'secret_base.shield_or_tv': {
        // InteractWithShieldOrTVDecoration: según el metatile de delante (los escudos dicen sus puntos y su metal).
        const front = this.front();
        const entry = cfg.decorationEffects?.shieldsAndTvs[String(this.metatileAt(front.x, front.y))];
        if (!entry) return out;
        const strVars: Record<number, string> = {};
        if (entry.number !== undefined) strVars[0] = String(entry.number);
        if (entry.text) strVars[1] = text(entry.text);
        return { ...result(entry.result), strVars };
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
    const pillar = cfg.decorationEffects?.sandPillar;
    if (pillar && name === pillar.trigger) {
      // FldEff_SandPillar: la columna de arena delante; al empezar rompe la parte de arriba (contra la pared queda la
      // pared) y deja suelo; 18 fotogramas después, la base rota (que no se pisa).
      const sprite = this.presenter.playFieldEffect(pillar.fieldEffect, front, 0);
      this.audio.playSound(pillar.sound);
      const top = this.metatileAt(front.x, front.y - 1);
      await this.setTiles([
        top === pillar.topWall ? { x: front.x, y: front.y - 1, metatile: pillar.wallTopMid, impassable: true } : { x: front.x, y: front.y - 1, metatile: pillar.brokenTop, impassable: false },
        { ...front, metatile: pillar.ground, impassable: false },
      ], true);
      await wait(pillar.breakBaseAfter);
      await this.setTiles([{ ...front, metatile: pillar.brokenBase, impassable: true }], true);
      await sprite;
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

  /**
   * Al pisar una casilla de la base (SecretBasePerStepCallback y los movimientos forzados de las alfombras): los globos
   * y la bola de barro revientan, la puerta rompible se abre, las alfombras suenan, brillan, hacen saltar o girar.
   */
  async afterStep(depth = 0): Promise<void> {
    const fx = (await this.gameConfig()).secretBases?.decorationEffects;
    // `depth`: casillas a las que la alfombra de giro empuja seguidas (tope por si dos alfombras se devuelven sin fin).
    if (!fx || depth > 8) return;
    const player = this.session.requirePlayer();
    const { x, y } = player.position;
    const map = this.session.effectiveMap();
    const behavior = map.tileAt(player.position).behavior;
    const current = this.metatileAt(x, y);
    const wait = (frames: number): Promise<void> => this.presenter.delay(frames * FRAME_MS);
    switch (behavior) {
      case 'secret_base_balloon': {
        if (current === undefined) return;
        const sound = fx.balloons[String(current)];
        // PopSecretBaseBalloon: +1, +2 (con el sonido) y +3, cada 7 fotogramas, sin parar al jugador.
        void (async () => {
          for (let k = 1; k <= 3; k++) {
            await wait(7);
            if (k === 2 && sound) this.audio.playSound(sound);
            await this.setTiles([{ x, y, metatile: current + k, impassable: false }], true);
          }
        })();
        return;
      }
      case 'secret_base_breakable_door': {
        // Solo al entrar de frente (hacia abajo, enseguida) o de espaldas (hacia arriba, a los 8 fotogramas).
        if (player.facing !== 'down' && player.facing !== 'up') return;
        const open = async (): Promise<void> => {
          this.audio.playSound(fx.breakableDoor.sound);
          await this.setTiles([
            { x, y, metatile: fx.breakableDoor.bottomOpen, impassable: false },
            { x, y: y - 1, metatile: fx.breakableDoor.topOpen, impassable: false },
          ], true);
        };
        if (player.facing === 'down') await open();
        else void wait(8).then(open);
        return;
      }
      case 'secret_base_sound_mat': {
        const note = current !== undefined ? fx.noteMats[String(current)] : undefined;
        if (note) void wait(8).then(() => this.audio.playSound(note));
        return;
      }
      case 'secret_base_glitter_mat':
        void this.presenter.playFieldEffect(fx.glitterMat.fieldEffect, { x, y }, 0);
        void wait(fx.glitterMat.soundAt).then(() => this.audio.playSound(fx.glitterMat.sound));
        return;
      case 'secret_base_jump_mat':
        // DoPlayerMatJump: dos saltos en el sitio, cada uno con su sonido.
        for (let i = 0; i < fx.jumpMat.jumps; i++) {
          this.audio.playSound(fx.jumpMat.sound);
          await this.presenter.moveObject('player', [{ kind: 'jump', direction: player.facing, distance: 0 }]);
        }
        return;
      case 'secret_base_spin_mat':
        await this.spinMat(fx.spinMat.sound);
        // La casilla a la que retrocede cuenta como pisada (otra alfombra, un globo…), como en el original.
        await this.afterStep(depth + 1);
        return;
      default:
        return;
    }
  }

  /**
   * DoPlayerMatSpin: gira (abajo → izquierda → arriba → derecha) cada vez más despacio; tras pasar 4 veces por la
   * dirección en la que venía, al mirar hacia atrás retrocede una casilla andando despacio.
   */
  private async spinMat(sound: string): Promise<void> {
    const player = this.session.requirePlayer();
    const original = player.facing;
    const next: Readonly<Record<Direction, Direction>> = { down: 'left', left: 'up', up: 'right', right: 'down' };
    const opposite: Readonly<Record<Direction, Direction>> = { down: 'up', up: 'down', left: 'right', right: 'left' };
    const delays = [1, 1, 2, 4, 8];
    this.audio.playSound(sound);
    const steps: MovementStep[] = [];
    let facing = original;
    let passes = 0;
    for (let guard = 0; guard < 64; guard++) {
      facing = next[facing];
      steps.push({ kind: 'face', direction: facing });
      if (facing === original) passes++;
      if (passes > 3 && facing === opposite[original]) break;
      steps.push({ kind: 'delay', frames: delays[Math.min(passes, delays.length - 1)] ?? 8 });
    }
    const back = opposite[original];
    await this.presenter.moveObject('player', [...steps, { kind: 'walk', direction: back, speed: 'slow' }]);
    const current = this.session.requirePlayer();
    this.session.player = current.moveTo(current.mapId, current.position.step(back), back);
  }
}
