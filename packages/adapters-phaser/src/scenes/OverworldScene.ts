import Phaser from 'phaser';
import type { GameCornerView, IntroData, RouletteGame, SlotMachineGame } from '@pokejs/core';
import { playRoulette, playSlotMachine, type GameCornerHost } from '../overworld/GameCorner';
import { MENU_BLOCKING_KEY } from './MenuScene';
import {
  FRAMES_PER_TILE,
  isObjectVisible,
  type Direction,
  type DomainEvent,
  type IAudioPort,
  type IGameCommandBus,
  type IScriptPresenterPort,
  type MapEvent,
  type MapObjectEvent,
  type MetatileChange,
  type MovementStep,
  type PlayerState,
  type PresenterTarget,
  type TilePositionData,
  type WorldMap,
  type ListRequest,
  type QuantityRequest,
  type RegionMapView,
  type FieldPropSprite,
  type EasyChatRequest,
  type FishingPlan,
  type FishingResult,
} from '@pokejs/core';
import { DEPTH, REGISTRY_KEYS, RUN_STEP_MS, SCENE_KEYS, SCREEN_HEIGHT, SCREEN_WIDTH, TILE_SIZE, TURN_MS, WALK_STEP_MS } from '../constants';
import { CHARACTER_FRAME, NPC_PALETTES, PLAYER_PALETTE, characterFrame, ensureCharacterTexture, ensureItemTexture, ensureSurfBlobTexture, ensureBikeTexture } from '../graphics/CharacterSprites';
import { KeyboardInput } from '../input/KeyboardInput';
import { DialogBox } from '../overworld/DialogBox';
import { WeatherLayer } from '../overworld/WeatherLayer';
import type { VirtualPad } from '../input/VirtualPad';
import type { EventPlayable } from './EventPlayable';

const PLAYER_TEXTURE = 'pokejs.player';
const ITEM_TEXTURE = 'pokejs.item';
const SURF_TEXTURE = 'pokejs.surf_blob';
const BIKE_TEXTURES = { mach_bike: 'pokejs.bike_mach', acro_bike: 'pokejs.bike_acro' } as const;
/** Pasos en bici: la Acrobática como correr; la Carrera, más rápida. */
const BIKE_STEP_MS = { mach_bike: 90, acro_bike: RUN_STEP_MS } as const;
const propTexture = (graphicsId: string): string => `prop:${graphicsId}`;
const npcTexture = (i: number): string => `pokejs.npc.${i % NPC_PALETTES.length}`;
const FRAME_MS = 1000 / 60;
/** Objetos que no son personas (se dibujan como un objeto del suelo). */
const isPropGraphic = (graphicsId: string): boolean => /bag|item|ball|truck|box|berry/.test(graphicsId);
/** Cada cuánto se envía el latido del mundo (NPC que deambulan). */
const WORLD_TICK_MS = 250;
const DELTA: Readonly<Record<Direction, { x: number; y: number }>> = {
  up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
};
type Actor = Phaser.GameObjects.Sprite | Phaser.GameObjects.Image;

/** Posición en píxeles del pie del personaje para una celda (los sprites miden 16x20). */
const toPixel = (tile: TilePositionData): { x: number; y: number } => ({
  x: tile.x * TILE_SIZE + TILE_SIZE / 2,
  y: tile.y * TILE_SIZE + TILE_SIZE,
});

interface TiledTileset {
  readonly name: string;
  readonly image: string;
}

/**
 * Overworld: dibuja el tilemap de Tiled exportado por el pipeline y anima
 * lo que decide el OverworldEngine. No decide colisiones ni encuentros.
 */
export class OverworldScene extends Phaser.Scene implements EventPlayable, IScriptPresenterPort {
  private player: Phaser.GameObjects.Sprite | null = null;
  private tilemap: Phaser.Tilemaps.Tilemap | null = null;
  private layers: { below: Phaser.Tilemaps.TilemapLayer | null; above: Phaser.Tilemaps.TilemapLayer | null } = { below: null, above: null };
  /** Objetos del mapa por localId (el identificador con el que los citan los scripts). */
  private readonly mapObjects = new Map<number, Actor>();
  private keyboard: KeyboardInput | null = null;
  private dialog: DialogBox | null = null;
  private bus: IGameCommandBus | null = null;
  private sinceTick = 0;
  /** Zona del último cartel mostrado (solo se anuncia al cambiar de zona). */
  private lastRegion: string | null = null;
  private regionPopup: Phaser.GameObjects.Container | null = null;
  /** Oscuridad (cuevas, gimnasio de Dewford): rectángulo negro con un círculo de luz sobre el jugador. */
  private weather: WeatherLayer | null = null;
  private darkness: { layer: Phaser.GameObjects.Graphics; hole: Phaser.GameObjects.Graphics; radius: number } | null = null;
  private footstep: 1 | 2 = 1;
  /** Tabla de Surf bajo el jugador (visible mientras nada). */
  private surfBlob: Phaser.GameObjects.Image | null = null;
  private bike: Phaser.GameObjects.Image | null = null;
  private bikeMode: 'mach_bike' | 'acro_bike' | null = null;
  /** Objetos inanimados con hoja propia (árbol cortable, roca, canto rodado…), por graphicsId. */
  private props: Readonly<Record<string, FieldPropSprite>> | null = null;
  /** Mapa dibujado ahora mismo. */
  private shownMap: WorldMap | null = null;
  /** Escena automática en curso (camión): el jugador no tiene el control. */
  private cutscene = false;

  constructor() {
    super({ key: SCENE_KEYS.overworld });
  }

  create(): void {
    const base = this.registry.get(REGISTRY_KEYS.assetsBaseUrl) as string | undefined;
    if (base) this.load.setBaseURL(base);
    ensureCharacterTexture(this, PLAYER_TEXTURE, PLAYER_PALETTE);
    NPC_PALETTES.forEach((p, i) => ensureCharacterTexture(this, npcTexture(i), p));
    ensureItemTexture(this, ITEM_TEXTURE);
    ensureSurfBlobTexture(this, SURF_TEXTURE);

    this.cameras.main.setBackgroundColor('#000000');
    this.cameras.main.roundPixels = true;
    this.player = this.add.sprite(0, 0, PLAYER_TEXTURE, characterFrame('down')).setOrigin(0.5, 1);
    this.surfBlob = this.add.image(0, 0, SURF_TEXTURE).setOrigin(0.5, 1).setVisible(false);
    ensureBikeTexture(this, BIKE_TEXTURES.mach_bike, 0xe63946);
    ensureBikeTexture(this, BIKE_TEXTURES.acro_bike, 0x2a9d8f);
    this.bike = this.add.image(0, 0, BIKE_TEXTURES.mach_bike).setOrigin(0.5, 1).setVisible(false);
    this.weather = new WeatherLayer(this);
    const dialog = new DialogBox(this);
    this.dialog = dialog;

    const bus = this.registry.get(REGISTRY_KEYS.commandBus) as IGameCommandBus | undefined;
    const pad = (this.registry.get(REGISTRY_KEYS.pad) as VirtualPad | undefined) ?? null;
    // Con un menú abierto encima, el mapa no recibe botones.
    if (bus) this.keyboard = new KeyboardInput(this, bus, pad, (button, source) => this.menuBlocking() || dialog.handle(button, source), (message) => void this.showMessage([message], { ask: 'none' }).then(() => this.closeMessage()));
    this.bus = bus ?? null;
  }

  /** ¿Hay un menú del juego encima (y no está dejando paso al mundo)? */
  private menuBlocking(): boolean {
    return this.cutscene || this.registry.get(MENU_BLOCKING_KEY) === true;
  }

  override update(_time: number, delta: number): void {
    if (!this.menuBlocking()) this.keyboard?.update();
    this.updateDarkness();
    if (this.bike?.visible && this.player) this.bike.setPosition(this.player.x, this.player.y + 1).setDepth(this.player.depth - 1);
    if (this.surfBlob?.visible && this.player) {
      this.surfBlob.setPosition(this.player.x, this.player.y + 2).setDepth(this.player.depth - 1);
    }
    this.weather?.update(delta);
    this.sinceTick += delta;
    if (this.sinceTick >= WORLD_TICK_MS) {
      this.sinceTick = 0;
      if (this.bus && !this.bus.busy && !this.dialog?.isActive && !this.menuBlocking()) void this.bus.dispatch({ type: 'world.tick' });
    }
  }

  /** Carga (si hace falta) el .tmj y su tileset, y monta el mapa con el jugador en su sitio. */
  async showMap(map: WorldMap, state: PlayerState): Promise<void> {
    const mapKey = `map:${map.id}`;
    await this.loadOnce(() => {
      if (!this.cache.tilemap.exists(mapKey)) this.load.tilemapTiledJSON(mapKey, map.data.tiledAsset);
    });
    const tiled = this.cache.tilemap.get(mapKey) as { data: { tilesets: TiledTileset[] } } | undefined;
    const tilesetInfo = tiled?.data.tilesets[0];
    if (!tilesetInfo) throw new Error(`El tilemap ${map.data.tiledAsset} no tiene tileset`);
    const imageKey = `tileset:${tilesetInfo.name}`;
    // La ruta de la imagen en el .tmj es relativa al propio .tmj (maps/ -> ../tilesets/).
    const imagePath = new URL(tilesetInfo.image, `https://x/${map.data.tiledAsset}`).pathname.slice(1);
    await this.loadOnce(() => {
      if (!this.textures.exists(imageKey)) this.load.image(imageKey, imagePath);
    });

    this.clearMap();
    this.shownMap = map;
    const tilemap = this.make.tilemap({ key: mapKey });
    const tileset = tilemap.addTilesetImage(tilesetInfo.name, imageKey);
    if (!tileset) throw new Error(`No se pudo crear el tileset ${tilesetInfo.name}`);
    this.layers = {
      below: tilemap.createLayer('below', tileset, 0, 0)?.setDepth(DEPTH.ground) ?? null,
      above: tilemap.createLayer('above', tileset, 0, 0)?.setDepth(DEPTH.overhead) ?? null,
    };
    this.tilemap = tilemap;
    // Casillas que los scripts ya habían cambiado (puertas abiertas al cargar el mapa…).
    this.paintMetatiles((map.data.tileOverrides ?? []).map((c) => ({ ...c, above: map.data.metatiles?.[String(c.metatile)]?.above ?? false })));

    // Hojas de sprites de los árboles de bayas que hay en el mapa.
    const berries = [...new Set(map.data.events.flatMap((e) => ('berryTree' in e && e.berryTree ? [e.berryTree.item] : [])))];
    await this.loadOnce(() => {
      for (const item of berries) this.queueBerrySheet(item);
    });
    // Objetos inanimados con hoja de sprites propia (índice que exporta el pipeline).
    await this.loadProps(map);
    for (const event of map.data.events) {
      if (isObjectVisible(event, state)) this.addMapObject(event);
    }
    this.setSurfing(state.data.movementMode === 'surf');
    this.setBike(state.data.movementMode === 'mach_bike' || state.data.movementMode === 'acro_bike' ? state.data.movementMode : null);
    this.placePlayer(state.position.toJSON(), state.facing);
    this.setupCamera(map.data.width * TILE_SIZE, map.data.height * TILE_SIZE);
    this.applyFlash(map.data.flashLevel ?? 0, false);
    this.weather?.set(map.data.weather ?? 'none');
    const region = map.data.regionName ?? null;
    if (map.data.showMapName && region && region !== this.lastRegion) this.showRegionName(region);
    if (map.data.showMapName || !region) this.lastRegion = region;
  }

  private audio(): IAudioPort | null {
    return (this.registry.get(REGISTRY_KEYS.audio) as IAudioPort | undefined) ?? null;
  }

  playEvent(event: DomainEvent): Promise<void> {
    switch (event.type) {
      case 'player.turned':
        this.setFacing(event.facing, 0);
        return this.wait(TURN_MS);
      case 'player.moved':
        return this.walkTo(event.to, event.facing, this.bikeMode ? BIKE_STEP_MS[this.bikeMode] : event.running ? RUN_STEP_MS : WALK_STEP_MS);
      case 'player.slid':
        // Resbalar por el barro: sin animar los pasos, mirando adonde iba.
        return this.walkTo(event.to, event.facing, RUN_STEP_MS * Math.max(1, Math.abs(event.to.y - event.from.y)));
      case 'player.bike_changed':
        this.setBike(event.mode === 'walk' ? null : event.mode);
        return Promise.resolve();
      case 'player.jumped_ledge':
        this.audio()?.playSfx('ledge_jump');
        return this.jumpTo(event.to, event.facing);
      case 'player.surf_mounted':
        this.setSurfing(true);
        return this.jumpTo(event.to, event.facing);
      case 'player.surf_dismounted':
        this.setSurfing(false);
        return this.jumpTo(event.to, event.facing);
      case 'object.pushed': {
        const actor = this.mapObjects.get(event.localId);
        if (!actor) return Promise.resolve();
        const target = toPixel(event.to);
        this.walkInPlace(event.direction, WALK_STEP_MS);
        return new Promise((resolve) => {
          this.tweens.add({ targets: actor, x: target.x, y: target.y, duration: WALK_STEP_MS * 2, ease: 'Linear', onComplete: () => {
            actor.setDepth(DEPTH.actors + actor.y);
            resolve();
          } });
        });
      }
      case 'player.blocked':
        this.audio()?.playSfx('bump');
        // Andar contra la pared: anima el paso sin moverse (como en el original).
        return this.walkInPlace(event.facing, WALK_STEP_MS);
      case 'encounter.triggered':
        return this.encounterFlash();
      case 'game.error':
        return this.showMessage([event.message], { ask: 'none' }).then(() => this.closeMessage());
      default:
        return Promise.resolve();
    }
  }

  // ------------------------------------------------------------------ mapa

  private clearMap(): void {
    this.tilemap?.destroy();
    this.layers = { below: null, above: null };
    this.tilemap = null;
    for (const o of this.mapObjects.values()) o.destroy();
    this.mapObjects.clear();
  }

  private addMapObject(event: MapEvent): void {
    if (event.kind !== 'npc' && event.kind !== 'trainer' && event.kind !== 'item_ball') return;
    if (event.invisible) return;
    this.mapObjects.get(event.localId)?.destroy();
    const { x, y } = toPixel(event.at);
    const actor: Actor =
      event.berryTreeId !== undefined
        ? this.berryTreeSprite(x, y, event.berryTree ?? null)
        : this.props?.[event.graphicsId] && this.textures.exists(propTexture(event.graphicsId))
        ? this.add.sprite(x, y, propTexture(event.graphicsId), 0).setData('prop', event.graphicsId)
        : event.kind === 'item_ball' || isPropGraphic(event.graphicsId)
        ? this.add.image(x, y, ITEM_TEXTURE)
        : this.add.sprite(x, y, npcTexture(event.localId), characterFrame(event.facing));
    actor.setOrigin(0.5, 1).setDepth(DEPTH.actors + y);
    actor.setData('facing', event.facing).setData('originalFacing', event.facing);
    this.mapObjects.set(event.localId, actor);
  }

  // ------------------------------------------------------- árboles de bayas

  private berrySheetKey(item: string): string {
    return `berry:${item}`;
  }

  private queueBerrySheet(item: string): void {
    const key = this.berrySheetKey(item);
    if (!this.textures.exists(key)) this.load.spritesheet(key, `berry_trees/${item.replace(/_berry$/, '')}.png`, { frameWidth: 16, frameHeight: 32 });
  }

  /**
   * Árbol de bayas: tierra (etapa 1), brote (2), árbol crecido (3), en flor (4)
   * y con bayas (5); las etapas con dos fotogramas se mecen como en el original.
   */
  private berryTreeSprite(x: number, y: number, tree: { readonly item: string; readonly stage: number } | null): Phaser.GameObjects.Sprite {
    const sprite = this.add.sprite(x, y, ITEM_TEXTURE).setData('berryTree', true);
    this.applyBerryTree(sprite, tree);
    return sprite;
  }

  private applyBerryTree(sprite: Phaser.GameObjects.Sprite, tree: { readonly item: string; readonly stage: number } | null): void {
    const key = tree ? this.berrySheetKey(tree.item) : '';
    if (!tree || !this.textures.exists(key)) {
      sprite.stop();
      sprite.setVisible(false);
      return;
    }
    const frames = tree.stage <= 1 ? [0] : tree.stage === 2 ? [1, 2] : tree.stage === 3 ? [3, 4] : tree.stage === 4 ? [5, 6] : [7, 8];
    const anim = `${key}:${tree.stage}`;
    if (!this.anims.exists(anim)) {
      this.anims.create({ key: anim, frames: frames.map((frame) => ({ key, frame })), frameRate: 2, repeat: -1 });
    }
    sprite.setVisible(true).setTexture(key, frames[0]).play(anim);
  }

  async updateBerryTree(target: number, tree: { readonly item: string; readonly stage: number } | null): Promise<void> {
    if (tree) await this.loadOnce(() => this.queueBerrySheet(tree.item));
    const actor = this.mapObjects.get(target);
    if (actor instanceof Phaser.GameObjects.Sprite) this.applyBerryTree(actor, tree);
  }

  private placePlayer(tile: TilePositionData, facing: Direction): void {
    const player = this.player;
    if (!player) return;
    const { x, y } = toPixel(tile);
    this.tweens.killTweensOf(player);
    player.setPosition(x, y).setFrame(characterFrame(facing)).setDepth(DEPTH.actors + y);
    player.setData('facing', facing);
    this.cameras.main.startFollow(player, true, 1, 1, 0, CHARACTER_FRAME.height / 2 - TILE_SIZE / 2);
  }

  /** Mapas más pequeños que la pantalla (interiores) se centran. */
  private setupCamera(width: number, height: number): void {
    const bx = width < SCREEN_WIDTH ? -(SCREEN_WIDTH - width) / 2 : 0;
    const by = height < SCREEN_HEIGHT ? -(SCREEN_HEIGHT - height) / 2 : 0;
    this.cameras.main.setBounds(bx, by, Math.max(width, SCREEN_WIDTH), Math.max(height, SCREEN_HEIGHT));
  }

  // ----------------------------------------------------------- animaciones

  private setFacing(direction: Direction, step: 0 | 1 | 2): void {
    if (this.player) this.faceActor(this.player, direction, step);
  }

  private faceActor(actor: Actor, direction: Direction, step: 0 | 1 | 2 = 0): void {
    actor.setData('facing', direction);
    // Los árboles de bayas no tienen orientación (su hoja de sprites es otra).
    if (actor instanceof Phaser.GameObjects.Sprite && !actor.getData('berryTree') && !actor.getData('prop')) actor.setFrame(characterFrame(direction, step));
  }

  private nextFoot(): 1 | 2 {
    this.footstep = this.footstep === 1 ? 2 : 1;
    return this.footstep;
  }

  private walkTo(to: TilePositionData, facing: Direction, duration: number): Promise<void> {
    return this.player ? this.walkActor(this.player, to, facing, duration) : Promise.resolve();
  }

  private walkActor(actor: Actor, to: TilePositionData, facing: Direction, duration: number): Promise<void> {
    const target = toPixel(to);
    this.faceActor(actor, facing, this.nextFoot());
    return new Promise((resolve) => {
      this.tweens.add({
        targets: actor,
        x: target.x,
        y: target.y,
        duration,
        ease: 'Linear',
        onUpdate: (tween) => {
          actor.setDepth(DEPTH.actors + actor.y);
          // Pie adelantado durante la primera mitad del paso, de pie en la segunda.
          if (tween.progress > 0.5) this.faceActor(actor, facing, 0);
        },
        onComplete: () => resolve(),
      });
    });
  }

  private walkInPlace(facing: Direction, duration: number): Promise<void> {
    return this.player ? this.walkInPlaceActor(this.player, facing, duration) : Promise.resolve();
  }

  private async walkInPlaceActor(actor: Actor, facing: Direction, duration: number): Promise<void> {
    this.faceActor(actor, facing, this.nextFoot());
    await this.wait(duration / 2);
    this.faceActor(actor, facing, 0);
    await this.wait(duration / 2);
  }

  private jumpTo(to: TilePositionData, facing: Direction): Promise<void> {
    return this.player ? this.jumpActor(this.player, to, facing, WALK_STEP_MS * 2) : Promise.resolve();
  }

  private jumpActor(actor: Actor, to: TilePositionData, facing: Direction, duration: number): Promise<void> {
    const from = { x: actor.x, y: actor.y };
    const target = toPixel(to);
    this.faceActor(actor, facing, 0);
    return new Promise((resolve) => {
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration,
        onUpdate: (tween) => {
          const t = tween.getValue() ?? 0;
          const hop = Math.sin(Math.PI * t) * 8;
          actor.setPosition(from.x + (target.x - from.x) * t, from.y + (target.y - from.y) * t - hop);
          actor.setDepth(DEPTH.actors + from.y + (target.y - from.y) * t);
        },
        onComplete: () => {
          actor.setPosition(target.x, target.y);
          resolve();
        },
      });
    });
  }

  private async encounterFlash(): Promise<void> {
    for (let i = 0; i < 2; i++) {
      this.cameras.main.flash(180, 255, 255, 255);
      await this.wait(220);
    }
  }

  /** Cartel con el nombre de la zona que baja desde arriba y se va (como al entrar en una ruta). */
  private showRegionName(name: string): void {
    this.regionPopup?.destroy();
    const label = name.replace(/\b(\w)(\w*)/g, (_m, a: string, b: string) => a + b.toLowerCase());
    const text = this.add.text(8, 5, label, { fontFamily: 'monospace', fontSize: '10px', color: '#1d1d2b' });
    const width = Math.max(80, text.width + 16);
    const bg = this.add.rectangle(0, 0, width, 22, 0xf8f0d8).setOrigin(0).setStrokeStyle(2, 0x8a6a3a);
    const popup = this.add.container(4, -26, [bg, text]).setScrollFactor(0).setDepth(DEPTH.ui - 1);
    this.regionPopup = popup;
    this.tweens.add({
      targets: popup,
      y: 4,
      duration: 250,
      ease: 'Quad.easeOut',
      onComplete: () => {
        this.tweens.add({ targets: popup, y: -26, delay: 1600, duration: 250, ease: 'Quad.easeIn', onComplete: () => popup.destroy() });
      },
    });
  }

  // ------------------------------------------- presentador de scripts (IScriptPresenterPort)

  showMessage(pages: readonly string[], options: { readonly ask: 'none' | 'yesno'; readonly waitForButton?: boolean }): Promise<boolean> {
    return this.dialog ? this.dialog.show(pages, options.ask, options.waitForButton ?? true) : Promise.resolve(true);
  }

  async closeMessage(): Promise<void> {
    this.dialog?.close();
  }

  async choose(prompt: string, options: readonly string[], settings?: { readonly cancellable?: boolean; readonly initial?: number }): Promise<number> {
    const index = this.dialog ? await this.dialog.choose(prompt, options, settings) : 0;
    // Con pregunta propia (elegir inicial…) el cuadro se cierra; si era un menú sobre un mensaje, lo cierra el script.
    if (prompt) this.dialog?.close();
    return index;
  }

  chooseFromList(request: ListRequest): Promise<number> {
    return this.dialog ? this.dialog.chooseFromList(request) : Promise.resolve(-1);
  }

  chooseQuantity(request: QuantityRequest): Promise<number> {
    return this.dialog ? this.dialog.chooseQuantity(request) : Promise.resolve(0);
  }

  /** Mapa de Hoenn (mapas de pared): fondo, icono del jugador parpadeando y nombre de la zona. */
  async showRegionMap(view: RegionMapView): Promise<void> {
    const { data, position, gender } = view;
    const mapKey = 'ui:region_map';
    const iconKey = `ui:region_map_${gender}`;
    await this.loadOnce(() => {
      if (!this.textures.exists(mapKey)) this.load.image(mapKey, data.image);
      if (!this.textures.exists(iconKey)) this.load.image(iconKey, data.playerIcons[gender]);
    });
    this.dialog?.close();
    const depth = DEPTH.ui + 40;
    const objects: Phaser.GameObjects.GameObject[] = [this.add.image(0, 0, mapKey).setOrigin(0).setScrollFactor(0).setDepth(depth)];
    if (position) {
      const icon = this.add
        .image((data.origin.x + position.cellX) * data.cellSize - 4, (data.origin.y + position.cellY) * data.cellSize - 4, iconKey)
        .setOrigin(0)
        .setScrollFactor(0)
        .setDepth(depth + 1);
      this.tweens.add({ targets: icon, alpha: 0.2, duration: 300, yoyo: true, repeat: -1 });
      const label = this.add
        .text(4, SCREEN_HEIGHT - 14, position.section.name, { fontFamily: 'monospace', fontSize: '10px', color: '#ffffff', backgroundColor: '#1d1d2bcc', padding: { x: 4, y: 1 } })
        .setScrollFactor(0)
        .setDepth(depth + 1);
      objects.push(icon, label);
    }
    await this.dialog?.holdOverlay(objects);
  }

  /** El POKéNAV lo muestra la UI externa (panel web). */
  async openPokenav(): Promise<void> {}

  async showCoins(amount: number | null): Promise<void> {
    this.dialog?.showCoins(amount);
  }

  async showBerryPowder(amount: number | null): Promise<void> {
    this.dialog?.showBerryPowder(amount);
  }

  async showMoney(amount: number | null): Promise<void> {
    this.dialog?.showMoney(amount);
  }

  askText(prompt: string, options: { readonly initial: string; readonly maxLength: number }): Promise<string> {
    return this.dialog ? this.dialog.askText(prompt, options.initial, options.maxLength) : Promise.resolve(options.initial);
  }

  async moveObject(target: PresenterTarget, steps: readonly MovementStep[]): Promise<void> {
    const actor = this.actorOf(target);
    if (!actor) return;
    for (const step of steps) await this.playStep(actor, step);
  }

  async setObjectVisible(target: number, visible: boolean, event: MapObjectEvent | null): Promise<void> {
    const actor = this.mapObjects.get(target);
    if (!visible) {
      actor?.destroy();
      this.mapObjects.delete(target);
      return;
    }
    if (actor) actor.setVisible(true);
    else if (event) this.addMapObject(event);
  }

  async setObjectPosition(target: PresenterTarget, position: TilePositionData, facing: Direction): Promise<void> {
    if (target === 'player') {
      this.placePlayer(position, facing);
      return;
    }
    const actor = this.mapObjects.get(target);
    if (!actor) return;
    const { x, y } = toPixel(position);
    this.tweens.killTweensOf(actor);
    actor.setPosition(x, y).setDepth(DEPTH.actors + y);
    this.faceActor(actor, facing);
  }

  async faceObject(target: PresenterTarget, direction: Direction): Promise<void> {
    const actor = this.actorOf(target);
    if (actor) this.faceActor(actor, direction);
  }

  delay(ms: number): Promise<void> {
    return this.wait(ms);
  }

  async setFlashLevel(level: number, animate: boolean): Promise<void> {
    await this.applyFlash(level, animate);
  }

  async setWeather(weather: string): Promise<void> {
    this.weather?.set(weather);
  }

  /** Radio de luz por nivel (sFlashLevelToRadius de field_screen_effect.c). */
  private static readonly FLASH_RADIUS = [200, 72, 64, 56, 48, 40, 32, 24, 0] as const;

  private applyFlash(level: number, animate: boolean): Promise<void> {
    const radius = OverworldScene.FLASH_RADIUS[Math.max(0, Math.min(8, level))] ?? 200;
    if (level === 0 && !this.darkness) return Promise.resolve();
    if (!this.darkness) {
      const layer = this.add.graphics().setScrollFactor(0).setDepth(DEPTH.overhead + 10);
      layer.fillStyle(0x000000, 1).fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
      const hole = this.make.graphics({}, false);
      const mask = hole.createGeometryMask();
      mask.setInvertAlpha(true);
      layer.setMask(mask);
      this.darkness = { layer, hole, radius };
    }
    const darkness = this.darkness;
    const finish = () => {
      if (level === 0) {
        darkness.layer.clearMask(true);
        darkness.layer.destroy();
        darkness.hole.destroy();
        this.darkness = null;
      }
    };
    if (!animate) {
      darkness.radius = radius;
      this.updateDarkness();
      finish();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.tweens.addCounter({
        from: darkness.radius,
        to: radius,
        duration: 600,
        onUpdate: (tween) => {
          darkness.radius = tween.getValue() ?? radius;
        },
        onComplete: () => {
          finish();
          resolve();
        },
      });
    });
  }

  private updateDarkness(): void {
    const d = this.darkness;
    const player = this.player;
    if (!d || !player) return;
    // La máscara se dibuja en coordenadas del mundo: la cámara se le aplica igual que al resto.
    d.hole.clear().fillStyle(0xffffff, 1).fillCircle(player.x, player.y - CHARACTER_FRAME.height / 2, d.radius);
  }

  async setMetatiles(changes: readonly (MetatileChange & { readonly above: boolean })[]): Promise<void> {
    this.paintMetatiles(changes);
  }

  /** Cada metatile son dos tiles del tileset compuesto: 2·id (bajo el jugador) y 2·id+1 (sobre él). */
  private paintMetatiles(changes: readonly (MetatileChange & { readonly above: boolean })[]): void {
    for (const c of changes) {
      this.layers.below?.putTileAt(c.metatile * 2 + 1, c.x, c.y);
      if (c.above) this.layers.above?.putTileAt(c.metatile * 2 + 2, c.x, c.y);
      else this.layers.above?.removeTileAt(c.x, c.y);
    }
  }

  /**
   * Secuencia del camión de la mudanza al empezar partida (ExecuteTruckSequence y
   * Task_Truck1-3 de field_special_scene.c): puerta cerrada, pantalla en negro, el
   * camión arranca, la imagen y las cajas botan, frena, descargan y se abre la puerta.
   */
  playTruckIntro(truck: IntroData['truck']): Promise<void> {
    const map = this.shownMap;
    if (!map) return Promise.resolve();
    const door = (open: boolean): void =>
      this.paintMetatiles(truck.door.ys.map((y, i) => {
        const metatile = (open ? truck.door.open : truck.door.closed)[i] ?? 0;
        return { x: truck.door.x, y, metatile, impassable: false, above: map.data.metatiles?.[String(metatile)]?.above ?? false };
      }));
    // Las tres cajas que se mueven son objetos; su sprite va algo desplazado (BOXn_X/Y_OFFSET).
    const REST = [[3, 3], [0, -3], [-3, 0]] as const;
    const boxes = truck.boxes.map((id) => this.mapObjects.get(id) ?? null);
    const base = boxes.map((b) => (b ? { x: b.x, y: b.y } : null));
    const placeBoxes = (dx: number, dy: readonly number[]): void =>
      boxes.forEach((b, i) => {
        const at = base[i];
        const rest = REST[i] ?? [0, 0];
        if (b && at) b.setPosition(at.x + rest[0] - dx, at.y + rest[1] + (dy[i] ?? 0));
      });
    const boxY = (t: number): number => ((t + 120) % 180 === 0 ? -1 : 0);
    const camY = (t: number): number => (t % 120 === 0 ? -1 : t % 10 <= 4 ? 1 : 0);
    const HORIZONTAL = [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 2, 2, 2, 2, 2, -1, -1, -1, 0];
    const cam = this.cameras.main;
    const sound = (id: string): void => this.audio()?.playSound(id);

    this.cutscene = true;
    door(false);
    placeBoxes(0, [0, 0, 0]);
    cam.fadeOut(1, 0, 0, 0);
    cam.stopFollow();
    cam.useBounds = false;
    const sx = cam.scrollX;
    const sy = cam.scrollY;
    const pan = (x: number, y: number): void => void cam.setScroll(sx + x, sy + y);

    return new Promise((resolve) => {
      let state = 0;
      let timer = 0;
      let bobbing = false; // Task_Truck1
      let t1 = 0;
      let braking: 0 | 2 | 3 = 0; // Task_Truck2 / Task_Truck3
      let hTimer = 0;
      let step = 0;
      let vTimer = 0;
      let acc = 0;
      const finish = (): void => {
        this.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
        cam.useBounds = true;
        if (this.player) cam.startFollow(this.player, true, 1, 1, 0, CHARACTER_FRAME.height / 2 - TILE_SIZE / 2);
        this.cutscene = false;
        resolve();
      };
      const frame = (): boolean => {
        switch (state) {
          case 0:
            if (++timer === 90) { timer = 0; bobbing = true; state = 1; sound(truck.sounds.move); }
            break;
          case 1:
            if (++timer === 150) { cam.fadeIn(270, 0, 0, 0); timer = 0; state = 2; }
            break;
          case 2:
            if (++timer > 300 && !cam.fadeEffect.isRunning) {
              timer = 0; bobbing = false; braking = 2; hTimer = 0; step = 0; vTimer = 0; state = 3; sound(truck.sounds.stop);
            }
            break;
          case 3:
            if (braking === 0) { timer = 0; state = 4; }
            break;
          case 4:
            if (++timer === 90) { sound(truck.sounds.unload); timer = 0; state = 5; }
            break;
          case 5:
            if (++timer === 120) { door(true); sound(truck.sounds.door); placeBoxes(0, [0, 0, 0]); return true; }
            break;
        }
        if (bobbing) {
          placeBoxes(0, [boxY(t1 + 30) * 4, boxY(t1) * 2, boxY(t1) * 4]);
          if (++t1 === 30000) t1 = 0;
          pan(0, camY(t1));
        } else if (braking) {
          if (++hTimer > 5) { hTimer = 0; step++; }
          if (braking === 2) vTimer++;
          const dx = HORIZONTAL[step];
          if (dx === undefined) { braking = 0; pan(0, 0); }
          else {
            const vertical = braking === 2;
            if (dx === 2) braking = 3;
            pan(dx, vertical ? camY(vTimer) : 0);
            placeBoxes(dx, vertical ? [boxY(vTimer + 30) * 4, boxY(vTimer) * 2, boxY(vTimer) * 4] : [0, 0, 0]);
          }
        }
        return false;
      };
      const onUpdate = (_time: number, delta: number): void => {
        acc += delta;
        while (acc >= FRAME_MS) {
          acc -= FRAME_MS;
          if (frame()) { finish(); return; }
        }
      };
      this.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    });
  }

  private actorOf(target: PresenterTarget): Actor | null {
    return target === 'player' ? this.player : (this.mapObjects.get(target) ?? null);
  }

  private tileOf(actor: Actor): TilePositionData {
    return { x: Math.floor(actor.x / TILE_SIZE), y: Math.round(actor.y / TILE_SIZE) - 1 };
  }

  private async playStep(actor: Actor, step: MovementStep): Promise<void> {
    const facing = (actor.getData('facing') as Direction | undefined) ?? 'down';
    switch (step.kind) {
      case 'walk': {
        const from = this.tileOf(actor);
        const d = DELTA[step.direction];
        return this.walkActor(actor, { x: from.x + d.x, y: from.y + d.y }, step.direction, FRAMES_PER_TILE[step.speed] * FRAME_MS);
      }
      case 'walk_in_place':
        return this.walkInPlaceActor(actor, step.direction, FRAMES_PER_TILE[step.speed] * FRAME_MS);
      case 'jump': {
        const from = this.tileOf(actor);
        const d = DELTA[step.direction];
        const to = { x: from.x + d.x * step.distance, y: from.y + d.y * step.distance };
        return this.jumpActor(actor, to, step.direction, WALK_STEP_MS * Math.max(1, step.distance));
      }
      case 'face':
        this.faceActor(actor, step.direction);
        return this.wait(FRAME_MS);
      case 'face_player': {
        if (!this.player || actor === this.player) return;
        const me = this.tileOf(actor);
        const them = this.tileOf(this.player);
        const dx = them.x - me.x;
        const dy = them.y - me.y;
        this.faceActor(actor, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
        return;
      }
      case 'face_original':
        this.faceActor(actor, (actor.getData('originalFacing') as Direction | undefined) ?? facing);
        return;
      case 'delay':
        return this.wait(step.frames * FRAME_MS);
      case 'emote':
        return this.emote(actor, step.emote);
      case 'visibility':
        actor.setVisible(step.visible);
        return;
      case 'field_anim': {
        // Árbol que se corta / roca que se rompe: el resto de fotogramas de su hoja (8 frames cada uno).
        const id = actor.getData('prop') as string | undefined;
        const frames = id ? this.props?.[id]?.frames ?? 1 : 1;
        this.audio()?.playSfx(step.anim === 'cut_tree' ? 'cut' : 'rock_smash');
        if (!(actor instanceof Phaser.GameObjects.Sprite) || frames <= 1) return this.wait(32 * FRAME_MS);
        for (let f = 1; f < frames; f++) {
          actor.setFrame(f);
          await this.wait(8 * FRAME_MS);
        }
        return;
      }
      case 'ignored':
        return;
    }
  }

  /** Carga el índice de objetos inanimados y las hojas de los que aparecen en este mapa. */
  private async loadProps(map: WorldMap): Promise<void> {
    if (!this.props) {
      try {
        await this.loadOnce(() => {
          if (!this.cache.json.exists('field_props')) this.load.json('field_props', 'field_props/index.json');
        });
        this.props = (this.cache.json.get('field_props') as Record<string, FieldPropSprite> | undefined) ?? {};
      } catch {
        this.props = {};
      }
    }
    const props = this.props;
    const used = new Set(map.data.events.flatMap((e) => ('graphicsId' in e && props[e.graphicsId] ? [e.graphicsId] : [])));
    await this.loadOnce(() => {
      for (const id of used) {
        const info = props[id];
        if (info && !this.textures.exists(propTexture(id))) this.load.spritesheet(propTexture(id), info.sprite, { frameWidth: info.frameWidth, frameHeight: info.frameHeight });
      }
    }).catch(() => undefined);
  }

  private setBike(mode: 'mach_bike' | 'acro_bike' | null): void {
    this.bikeMode = mode;
    if (!this.bike) return;
    if (mode) this.bike.setTexture(BIKE_TEXTURES[mode]);
    this.bike.setVisible(mode !== null);
    if (this.player) this.bike.setPosition(this.player.x, this.player.y + 1).setDepth(this.player.depth - 1);
  }

  private setSurfing(surfing: boolean): void {
    if (!this.surfBlob || !this.player) return;
    this.surfBlob.setVisible(surfing).setPosition(this.player.x, this.player.y + 2).setDepth(this.player.depth - 1);
  }

  /**
   * Escena de evolución (evolution_scene.c): el Pokémon parpadea en blanco entre su forma
   * y la nueva cada vez más deprisa. Con `canStop`, B la detiene (devuelve false).
   */
  /** El editor de frases lo pone la página (DOM): en Phaser solo se cancela. */
  async composeEasyChat(_request: EasyChatRequest): Promise<readonly number[] | null> {
    return null;
  }

  /**
   * Minijuego de la pesca: una caña (línea y flotador dibujados aquí) hacia el agua,
   * puntos que aparecen cada 20 fotogramas (A antes de tiempo la recoge) y, al picar,
   * hay que pulsar A antes de `reelFrames`. Cada ronda extra repite los puntos.
   */
  async playFishing(plan: FishingPlan, texts: { readonly bite: string }): Promise<FishingResult> {
    const player = this.player;
    const facing = (player?.getData('facing') as Direction | undefined) ?? 'down';
    const delta = ({ up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const)[facing];
    const px = player?.x ?? 0;
    const py = (player?.y ?? 0) - CHARACTER_FRAME.height / 2;
    const tip = { x: px + delta[0] * TILE_SIZE * 0.8, y: py + delta[1] * TILE_SIZE * 0.8 };
    const rod = this.add.graphics().setDepth(DEPTH.actors + (player?.y ?? 0) + 1);
    rod.lineStyle(1, 0x6b4f2a).lineBetween(px, py, tip.x, tip.y);
    const bobber = this.add.circle(px + delta[0] * TILE_SIZE * 1.2, py + delta[1] * TILE_SIZE * 1.2 + 6, 2, 0xe63946).setDepth(rod.depth);
    const box = this.add.rectangle(4, SCREEN_HEIGHT - 46, SCREEN_WIDTH - 8, 42, 0xffffff).setOrigin(0).setStrokeStyle(2, 0x1d1d2b).setScrollFactor(0).setDepth(DEPTH.ui);
    const text = this.add.text(12, SCREEN_HEIGHT - 41, '', { fontFamily: 'monospace', fontSize: '10px', color: '#1d1d2b' }).setScrollFactor(0).setDepth(DEPTH.ui + 1);
    let pressed = false;
    if (this.dialog) this.dialog.capture = (button) => {
      if (button === 'a') pressed = true;
      return true;
    };
    const frames = (n: number) => this.wait(Math.round((n * 1000) / 60));
    try {
      await frames(60);
      for (let round = 0; round < plan.dots.length; round++) {
        text.setText('');
        pressed = false;
        for (let dot = 0; dot < (plan.dots[round] ?? 1); dot++) {
          await frames(20);
          if (pressed) return round === 0 ? 'no_nibble' : 'got_away';
          text.setText(text.text + '· ');
        }
        await frames(20);
        if (pressed) return round === 0 ? 'no_nibble' : 'got_away';
        if (round === 0 && !plan.bite) return 'no_nibble';
        // ¡Ha picado!: el flotador se hunde y hay que pulsar A a tiempo.
        text.setText(`${text.text}\n${texts.bite}`);
        bobber.setY(bobber.y + 2);
        pressed = false;
        let waited = 0;
        while (!pressed && waited < plan.reelFrames) {
          await frames(1);
          waited++;
        }
        bobber.setY(bobber.y - 2);
        if (!pressed) return 'got_away';
      }
      return 'hooked';
    } finally {
      if (this.dialog) this.dialog.capture = null;
      rod.destroy();
      bobber.destroy();
      box.destroy();
      text.destroy();
    }
  }

  private gameCornerHost(): GameCornerHost {
    return {
      scene: this,
      wait: (ms) => this.wait(ms),
      setCapture: (fn) => {
        if (this.dialog) this.dialog.capture = fn;
      },
      ask: (text, yesno) => this.showMessage(text.split(/\n\n/), { ask: yesno ? 'yesno' : 'none' }),
      closeMessage: () => this.closeMessage(),
      audio: () => this.audio(),
      loadOnce: (enqueue) => this.loadOnce(enqueue),
      assetsBase: '',
    };
  }

  /** Tragaperras del Casino (ver overworld/GameCorner.ts). */
  async playSlotMachine(game: SlotMachineGame, view: GameCornerView): Promise<void> {
    await playSlotMachine(this.gameCornerHost(), game, view);
  }

  /** Ruleta del Casino. */
  async playRoulette(game: RouletteGame, view: GameCornerView): Promise<void> {
    await playRoulette(this.gameCornerHost(), game, view);
  }

  /** Escena de intercambio: el Pokémon que se va sale por arriba y el que llega baja. */
  async playTrade(sent: string, received: string): Promise<void> {
    const key = (s: string) => `fieldmon:${s}`;
    await this.loadOnce(() => {
      for (const s of [sent, received]) if (!this.textures.exists(key(s))) this.load.spritesheet(key(s), `pokemon/${s}/front.png`, { frameWidth: 64, frameHeight: 64 });
    }).catch(() => undefined);
    const cx = SCREEN_WIDTH / 2;
    const cy = SCREEN_HEIGHT / 2 - 10;
    const bg = this.add.rectangle(cx, SCREEN_HEIGHT / 2, SCREEN_WIDTH, SCREEN_HEIGHT, 0x14213d);
    const out = this.textures.exists(key(sent)) ? this.add.image(cx, cy, key(sent), 0) : null;
    const into = this.textures.exists(key(received)) ? this.add.image(cx, -40, key(received), 0) : null;
    const container = this.add.container(0, 0, [bg, ...(out ? [out] : []), ...(into ? [into] : [])]).setScrollFactor(0).setDepth(DEPTH.ui - 1);
    const tween = (target: Phaser.GameObjects.Image, y: number) =>
      new Promise<void>((resolve) => this.tweens.add({ targets: target, y, duration: 900, ease: 'Sine.easeInOut', onComplete: () => resolve() }));
    try {
      await this.wait(500);
      if (out) await tween(out, -40);
      await this.wait(400);
      if (into) await tween(into, cy);
      await this.wait(800);
    } finally {
      container.destroy();
    }
  }

  async playEvolution(from: string, to: string, canStop: boolean): Promise<boolean> {
    const key = (s: string) => `fieldmon:${s}`;
    await this.loadOnce(() => {
      for (const s of [from, to]) if (!this.textures.exists(key(s))) this.load.spritesheet(key(s), `pokemon/${s}/front.png`, { frameWidth: 64, frameHeight: 64 });
    }).catch(() => undefined);
    const bg = this.add.rectangle(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2, SCREEN_WIDTH, SCREEN_HEIGHT, 0x101828);
    const a = this.textures.exists(key(from)) ? this.add.image(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2 - 10, key(from), 0) : null;
    const b = this.textures.exists(key(to)) ? this.add.image(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2 - 10, key(to), 0).setVisible(false) : null;
    const container = this.add.container(0, 0, [bg, ...(a ? [a] : []), ...(b ? [b] : [])]).setScrollFactor(0).setDepth(DEPTH.ui - 1);
    let cancelled = false;
    if (canStop && this.dialog) this.dialog.capture = (button) => {
      if (button === 'b') cancelled = true;
      return true;
    };
    try {
      await this.wait(500);
      // Parpadeos: de 400 ms a 60 ms entre una forma y otra, como silueta blanca.
      a?.setTintFill(0xffffff);
      b?.setTintFill(0xffffff);
      for (let i = 0, delay = 400; i < 16 && !cancelled; i++, delay = Math.max(60, Math.floor(delay * 0.82))) {
        a?.setVisible(i % 2 === 1);
        b?.setVisible(i % 2 === 0);
        await this.wait(delay);
      }
      a?.setVisible(true).clearTint();
      b?.setVisible(false);
      if (cancelled) {
        await this.wait(400);
        return false;
      }
      a?.setVisible(false);
      b?.setVisible(true).clearTint();
      this.cameras.main.flash(300, 255, 255, 255);
      await this.wait(700);
      return true;
    } finally {
      if (this.dialog) this.dialog.capture = null;
      container.destroy();
    }
  }

  /** El Pokémon que usa el movimiento de campo aparece en una franja (FLDEFF_FIELD_MOVE_SHOW_MON). */
  async showFieldMoveMon(speciesId: string): Promise<void> {
    const key = `fieldmon:${speciesId}`;
    await this.loadOnce(() => {
      if (!this.textures.exists(key)) this.load.spritesheet(key, `pokemon/${speciesId}/front.png`, { frameWidth: 64, frameHeight: 64 });
    }).catch(() => undefined);
    const band = this.add.rectangle(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2, SCREEN_WIDTH, 0, 0xf8f8f8).setStrokeStyle(2, 0x5aa9e6);
    const container = this.add.container(0, 0, [band]).setScrollFactor(0).setDepth(DEPTH.ui);
    const mon = this.textures.exists(key) ? this.add.image(SCREEN_WIDTH + 40, SCREEN_HEIGHT / 2, key, 0) : null;
    if (mon) container.add(mon);
    await new Promise<void>((resolve) => this.tweens.add({ targets: band, height: 72, duration: 150, onComplete: () => resolve() }));
    if (mon) await new Promise<void>((resolve) => this.tweens.add({ targets: mon, x: SCREEN_WIDTH / 2, duration: 250, ease: 'Cubic.easeOut', onComplete: () => resolve() }));
    await this.wait(600);
    if (mon) await new Promise<void>((resolve) => this.tweens.add({ targets: mon, x: -40, duration: 250, ease: 'Cubic.easeIn', onComplete: () => resolve() }));
    container.destroy();
  }

  /** Bocadillo sobre la cabeza ("!", "?" o corazón). */
  private async emote(actor: Actor, kind: 'exclamation' | 'question' | 'heart'): Promise<void> {
    const symbol = kind === 'exclamation' ? '!' : kind === 'question' ? '?' : '♥';
    const bubble = this.add
      .text(actor.x, actor.y - CHARACTER_FRAME.height - 2, symbol, {
        fontFamily: 'monospace', fontSize: '10px', fontStyle: 'bold', color: '#d62828', backgroundColor: '#ffffff', padding: { x: 2, y: 0 },
      })
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.overhead + 1);
    await this.wait(600);
    bubble.destroy();
  }

  // -------------------------------------------------------------- utilidades

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => this.time.delayedCall(ms, () => resolve()));
  }

  /** Ejecuta `enqueue` y espera a que el cargador termine (si no hay nada que cargar, resuelve ya). */
  private loadOnce(enqueue: () => void): Promise<void> {
    enqueue();
    if (this.load.list.size === 0 && !this.load.isLoading()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      this.load.once(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => reject(new Error(`No se pudo cargar ${file.src}`)));
      this.load.start();
    });
  }
}

/** Lanza la secuencia del camión en el overworld (partida nueva en InsideOfTruck). */
export const playTruckIntro = (game: Phaser.Game, truck: IntroData['truck']): Promise<void> =>
  (game.scene.getScene(SCENE_KEYS.overworld) as OverworldScene).playTruckIntro(truck);
