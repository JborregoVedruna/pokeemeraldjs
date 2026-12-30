import type { DowsingState } from '@pokejs/core';
import { LightLayer, type LightBearer } from '../overworld/LightLayer';
import { ParticleFx } from '../overworld/ParticleFx';
import { stoneTexture } from '../overworld/stone';
import { DowsingFx } from '../overworld/DowsingFx';
import { type ScratchCard, type TilePuzzleGame, type TilePuzzleRules, featureOn, framed, type CameraSpot, type MapDescent, type MapStage, outfitWorn, type GameApplication, type MessageOptions, type SpeechInk, type LineSlotsGame, type PhotoAlbumController, type SealCaseController, type AreaBoardController, type AreaObjectsController, type MapMachine, type FlipCardsGame, type Film } from '@pokejs/core';
import { playFilm } from '../overworld/FilmScreen';
import { MachineLayer } from '../overworld/MachineLayer';
import { MapEffects } from '../overworld/MapEffects';
import { playFlipCards } from '../overworld/FlipCardsScreen';
import { playTilePuzzle } from '../overworld/TilePuzzleScreen';
import { playScratchCards, type ScratchCardsView } from '../overworld/ScratchCardsScreen';
import { openAreaBoard, openAreaObjects } from '../overworld/SafariAreaScreens';
import { openDressUp, showFashionPhoto } from '../overworld/DressUpScreen';
import { openSealCase } from '../overworld/SealCaseScreen';
import type { DressUpController, FashionPhoto } from '@pokejs/core';
import { PHOTO_CENTER, openPhotoAlbum, showPhoto } from '../overworld/PhotoScreens';
import { playLineSlots } from '../overworld/LineSlotsScreen';
import { setTextRules } from '../menus/settings';
import { animateFront } from '../battle/MonAnimation';
import Phaser from 'phaser';
import type { BallMachine, ShatterEffect, DecorationController, DecorationSpotRequest, RotatingGateView, FallingSprite, ForgetMoveRequest, MoveRelearnerChoice, MoveRelearnerView, GameCornerView, MailView, RouletteGame, SlotMachineGame } from '@pokejs/core';
import { playRoulette, playSlotMachine, type GameCornerHost } from '../overworld/GameCorner';
import { arriveWith, fieldMovePose, leaveWith, showMonBand, type PlayerFxHost } from '../overworld/PlayerFx';
import { lookSpecies } from '../menus/ui';
import { isOutdoorMapType, type DoorLook, type DoorView, type PokemonData, type WarpEffect } from '@pokejs/core';
import { DoorLayer } from '../overworld/DoorLayer';
import { NightLightLayer } from '../overworld/NightLightLayer';
import { MENU_BLOCKING_KEY, chooseMoveToForget, openMenu, readMail, runMoveRelearner } from './MenuScene';
import {
  text as tr,
  FRAMES_PER_TILE,
  type DexNavSearchView,
  feature,
  type GameConfig,
  isObjectVisible,
  type Direction,
  type DomainEvent,
  type IAudioPort,
  type IGameCommandBus,
  type IScriptPresenterPort,
  type MapEvent,
  type MapObjectEvent,
  type MetatileChange,
  type MovementAffine,
  type MovementStep,
  type PlayerState,
  type PresenterTarget,
  type TilePositionData,
  type WorldMap,
  type ListRequest,
  type QuantityRequest,
  type RegionMapView,
  type FlyMapRequest,
  type FieldPropSprite,
  type EasyChatRequest,
  type FishingPlan,
  type FishingResult,
  type NamingRequest,
  type BardPerformance,
  type BattleCatalog,
  appearanceSpeciesId,
  isSurfable,
  isWaterBridge,
  isTallGrass,
  type TileBehavior,
  type InPlacePace,
  monSprites,
  OBJ_EVENT_MON,
  OBJ_EVENT_MON_SHINY,
} from '@pokejs/core';
import { DEPTH, QUIET_WEATHER, REGISTRY_KEYS, RUN_STEP_MS, SCENE_KEYS, SCREEN_HEIGHT, SCREEN_WIDTH, TILE_SIZE, TURN_MS, WALK_STEP_MS } from '../constants';
import { CHARACTER_FRAME, NPC_PALETTES, PLAYER_PALETTE, characterFrame, ensureCharacterTexture, ensureItemTexture, ensureSurfBlobTexture, ensureBikeTexture } from '../graphics/CharacterSprites';
import { enterHelp } from '../help/enterHelp';
import { HeldRepeat } from '../input/HeldRepeat';
import { KeyboardInput } from '../input/KeyboardInput';
import { everyFrame, tween } from '../menus/screenFx';
import { GrassFx, type FieldEffectSheet } from '../overworld/GrassFx';
import { GROUND_DEPTH, GroundFx } from '../overworld/GroundFx';
import type { Tracks } from '../overworld/groundEffects';
import { DexNavWindow } from '../overworld/DexNavWindow';
import { isFollowerEmote, playPokeball, playTransform, showFollowerEmote } from '../overworld/FollowerFx';
import { ARROW_Y, WINDOW as DIALOG_WINDOW, DialogBox } from '../overworld/DialogBox';
import { TileAnimator, type CycleState, type MovableTileset, type TilesetMotion } from '../overworld/TileAnimator';
import { runMatchCall } from '../overworld/MatchCallBox';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { fontToFit, measureText, wrapText } from '../gba/GbaFonts';
import { WeatherLayer } from '../overworld/WeatherLayer';
import { CableCarBackground, type CableCarTilemaps } from '../overworld/CableCarBackground';
import { CableCarSprites, CABLE_CAR_FRAMES } from '../overworld/CableCarSprites';
import type { VirtualPad } from '../input/VirtualPad';
import type { EventPlayable } from './EventPlayable';

/** Con esta intensidad, la sombra de los personajes es negra del todo. */
const SHADOW_BLACK = 16;
const PLAYER_TEXTURE = 'pokejs.player';
const ITEM_TEXTURE = 'pokejs.item';
const SURF_TEXTURE = 'pokejs.surf_blob';
const BIKE_TEXTURES = { mach_bike: 'pokejs.bike_mach', acro_bike: 'pokejs.bike_acro' } as const;
/** Hojas de personas y Pokémon de los mapas (assets/characters, extractor characters). */
const charTexture = (id: string): string => `char:${id}`;
interface CharacterIndex {
  readonly sprites: Readonly<Record<string, { readonly sheet: string; readonly frameWidth: number; readonly frameHeight: number; readonly shadow?: 's' | 'm' | 'l'; readonly tracks?: Tracks; readonly sink?: number }>>;
  readonly shadows?: Readonly<Record<'s' | 'm' | 'l', string>>;
  /** OBJ_EVENT_GFX_* por valor (lo que guardan las VAR_OBJ_GFX_ID_n). */
  readonly gfx: readonly string[];
  readonly player: Readonly<Record<'male' | 'female', Readonly<Record<string, string>>>>;
}
/** Pasos en bici: la Acrobática como correr; la Carrera, más rápida. */
const BIKE_STEP_MS = { mach_bike: 90, acro_bike: RUN_STEP_MS } as const;
/** La clave del dibujo de un objeto del mapa. */
const propTexture = (graphicsId: string): string => `prop:${graphicsId}`;
/** La clave de uno de los personajes dibujados de reserva, para cuando falta el suyo. */
const npcTexture = (i: number): string => `pokejs.npc.${i % NPC_PALETTES.length}`;
const FRAME_MS = 1000 / 60;
/** Las fases del brillo de las bolas de una máquina: sin brillar y las cuatro de cada destello. */
const GLOW_PHASES = 9;
/** Objetos que no son personas (se dibujan como un objeto del suelo). */
const isPropGraphic = (graphicsId: string): boolean => /bag|item|ball|truck|box|berry/.test(graphicsId);
/** Cada cuánto se envía el latido del mundo (NPC que deambulan). */
const WORLD_TICK_MS = 250;
const DELTA: Readonly<Record<Direction, { x: number; y: number }>> = {
  up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
};
type Actor = Phaser.GameObjects.Sprite | Phaser.GameObjects.Image;
/** sElevationToPriority (event_object_movement.c): la prioridad del sprite según la elevación de su casilla. */
const ELEVATION_TO_PRIORITY = [2, 2, 2, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 0, 0, 2];

/** Lo que recibe una escena en el mapa (`runOverworldCutscene`). */
export interface OverworldCutscene {
  readonly scene: Phaser.Scene;
  readonly camera: Phaser.Cameras.Scene2D.Camera;
  /** Quita el negro de `holdOverworldBlack` (si no se llama, se quita al acabar). */
  reveal(): void;
  /** Cambia metatiles del mapa mostrado (como setmetatile + DrawWholeMapView). */
  setMetatiles(cells: readonly { readonly x: number; readonly y: number; readonly metatile: number }[]): void;
  /** Sprite de un objeto del mapa por su local id, o null. */
  object(localId: number): Phaser.GameObjects.Sprite | Phaser.GameObjects.Image | null;
  playSound(id: string): void;
  /** Llama a `step` una vez por fotograma (60 fps) hasta que devuelva true. */
  everyFrame(step: () => boolean): Promise<void>;
}

/** Posición en píxeles del pie del personaje para una celda (los sprites miden 16x20). */
const toPixel = (tile: TilePositionData): { x: number; y: number } => ({
  x: tile.x * TILE_SIZE + TILE_SIZE / 2,
  y: tile.y * TILE_SIZE + TILE_SIZE,
});

interface TiledTileset {
  readonly name: string;
  readonly image: string;
  /** `animations`: el fichero de lo que se mueve en él (TilesetMotion), si algo lo hace. */
  readonly properties?: readonly { readonly name: string; readonly value: string }[];
}

/** La clave de lo que se mueve en un tileset. */
const motionKey = (tileset: string): string => `tilesetMotion:${tileset}`;

/**
 * Overworld: dibuja el tilemap de Tiled exportado por el pipeline y anima
 * lo que decide el OverworldEngine. No decide colisiones ni encuentros.
 */
export class OverworldScene extends Phaser.Scene implements EventPlayable, Omit<IScriptPresenterPort, 'playEvolution' | 'playTrade'> {
  private player: Phaser.GameObjects.Sprite | null = null;
  private tilemap: Phaser.Tilemaps.Tilemap | null = null;
  private layers: Record<'below' | 'above' | 'cover', Phaser.Tilemaps.TilemapLayer | null> = { below: null, above: null, cover: null };
  /** Objetos del mapa por localId (el identificador con el que los citan los scripts). */
  private readonly mapObjects = new Map<number, Actor>();
  private keyboard: KeyboardInput | null = null;
  private dialog: DialogBox | null = null;
  private bus: IGameCommandBus | null = null;
  private sinceTick = 0;
  /** Zona del último cartel mostrado (solo se anuncia al cambiar de zona). */
  private lastRegion: string | null = null;
  private lastNamedMap: string | null = null;
  private regionPopup: Phaser.GameObjects.Container | null = null;
  /** Las casillas que se mueven. */
  private readonly tiles = new TileAnimator();
  /** Oscuridad (cuevas, gimnasio de Dewford): rectángulo negro con un círculo de luz sobre el jugador. */
  private weather: WeatherLayer | null = null;
  /** La oscuridad de un mapa en el que alumbran los personajes. */
  private candles: LightLayer | null = null;
  /** Las puertas que se abren, sobre el suelo y bajo los personajes. */
  /** Las luces que se encienden de noche. */
  readonly nightLights = new NightLightLayer({ scene: this, load: (queue) => this.loadOnce(queue) });
  private readonly doors = new DoorLayer({ scene: this, load: (queue) => this.loadOnce(queue), wait: (ms) => this.wait(ms), above: () => this.layers.above }, DEPTH.ground + 0.5);
  /** Las partículas que sueltan los guiones. */
  particles = new ParticleFx(this);
  private darkness: { layer: Phaser.GameObjects.Graphics; hole: Phaser.GameObjects.Graphics; radius: number } | null = null;
  private footstep: 1 | 2 = 1;
  /** Tabla de Surf bajo el jugador (visible mientras nada). */
  /** Los puentes tienen un paso por debajo (`field.surfUnderBridges`). */
  private deckBridges = false;
  private surfBlob: Phaser.GameObjects.Image | null = null;
  private bike: Phaser.GameObjects.Image | null = null;
  private bikeMode: 'mach_bike' | 'acro_bike' | null = null;
  /** Objetos inanimados con hoja propia (árbol cortable, roca, canto rodado…), por graphicsId. */
  private props: Readonly<Record<string, FieldPropSprite>> | null = null;
  /** Mapa dibujado ahora mismo. */
  private shownMap: WorldMap | null = null;
  /** Índice de hojas de personajes (null hasta cargarlo). */
  private chars: CharacterIndex | null = null;
  /** Los trajes que hay en este juego. */
  private outfits: GameConfig['outfits'];
  /** Mapas conectados dibujados alrededor del actual (como el original, que los muestra). */
  private neighbors: Phaser.Tilemaps.Tilemap[] = [];
  /** Puertas giratorias dibujadas (y el mapa al que pertenecen, para volver a dibujarlas tras un combate). */
  private gates: { mapId: string; views: { x: number; y: number; sheet: string; size: number; orientation: number }[]; images: Phaser.GameObjects.Image[] } | null = null;
  /** El borde del layout repetido alrededor del mapa (debajo del mapa y de los conectados). */
  private borderMap: Phaser.Tilemaps.Tilemap | null = null;
  /** Zona por la que puede moverse la cámara: el mapa y sus conexiones. */
  private viewBounds = { x: 0, y: 0, width: 0, height: 0 };
  private gender: 'male' | 'female' = 'male';
  private surfing = false;
  /** Buceando (PLAYER_AVATAR_STATE_UNDERWATER): el sprite del jugador sobre el Pokémon, que sube y baja. */
  private underwater = false;
  private underwaterBob = { y: 0, step: 1, timer: 0 };
  /** Escena automática en curso (camión): el jugador no tiene el control. */
  private cutscene = false;

  constructor() {
    super({ key: SCENE_KEYS.overworld });
  }

  /** Monta la escena del mapa. */
  create(): void {
    const base = this.registry.get(REGISTRY_KEYS.assetsBaseUrl) as string | undefined;
    if (base) this.load.setBaseURL(base);
    ensureCharacterTexture(this, PLAYER_TEXTURE, PLAYER_PALETTE);
    NPC_PALETTES.forEach((p, i) => ensureCharacterTexture(this, npcTexture(i), p));
    ensureItemTexture(this, ITEM_TEXTURE);
    ensureSurfBlobTexture(this, SURF_TEXTURE);

    this.cameras.main.setBackgroundColor('#000000');
    this.cameras.main.roundPixels = true;
    if (this.registry.get(HOLD_BLACK_KEY) === true) this.cameras.main.setAlpha(0);
    this.player = this.add.sprite(0, 0, PLAYER_TEXTURE, characterFrame('down')).setOrigin(0.5, 1);
    this.surfBlob = this.add.image(0, 0, SURF_TEXTURE).setOrigin(0.5, 1).setVisible(false);
    ensureBikeTexture(this, BIKE_TEXTURES.mach_bike, 0xe63946);
    ensureBikeTexture(this, BIKE_TEXTURES.acro_bike, 0x2a9d8f);
    this.bike = this.add.image(0, 0, BIKE_TEXTURES.mach_bike).setOrigin(0.5, 1).setVisible(false);
    this.weather = new WeatherLayer(this, undefined, (id) => this.audio()?.playSound(id));
    const quiet = (on: boolean): void => this.weather?.setQuiet(on);
    this.game.events.on(QUIET_WEATHER, quiet);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(QUIET_WEATHER, quiet);
      this.weather?.stopRain();
    });
    const dialog = new DialogBox(this);
    this.dialog = dialog;

    const bus = this.registry.get(REGISTRY_KEYS.commandBus) as IGameCommandBus | undefined;
    const pad = (this.registry.get(REGISTRY_KEYS.pad) as VirtualPad | undefined) ?? null;
    // Con un menú abierto encima, el mapa no recibe botones.
    if (bus) this.keyboard = new KeyboardInput(this, bus, pad, (button, source) => this.menuBlocking() || dialog.handle(button, source), (message) => void this.showMessage([message], { ask: 'none' }).then(() => this.closeMessage()));
    this.bus = bus ?? null;
    const repeats = new HeldRepeat((b) => this.keyboard?.isDown(b) ?? false, (b) => void (this.menuBlocking() || dialog.repeat(b)));
    everyFrame(this, () => repeats.tick());
    // En el mapa, R busca lo registrado en el DexNav.
    enterHelp(this, { owns: (button) => button === 'r' && !this.isFrozen() && !!(this.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.session.player?.data.dexNav?.registered });
  }

  /** ¿Hay un menú del juego encima (y no está dejando paso al mundo)? */
  private menuBlocking(): boolean {
    return this.cutscene || this.registry.get(MENU_BLOCKING_KEY) === true || this.scene.isActive(SCENE_KEYS.recap);
  }

  /** Con un cuadro de texto o un menú delante, los personajes no se mueven. */
  isFrozen(): boolean {
    return this.dialog?.isActive === true || this.menuBlocking();
  }

  /** Un fotograma: botones, oscuridad, cámara y efectos. */
  override update(_time: number, delta: number): void {
    if (!this.menuBlocking()) this.keyboard?.update();
    this.updateDarkness();
    this.candles?.update(this.lightBearers());
    if (this.bike?.visible && this.player) this.bike.setPosition(this.player.x, this.player.y + 1).setDepth(this.player.depth - 1);
    if (this.surfBlob?.visible && this.player) {
      this.surfBlob.setPosition(this.player.x, this.player.y + 2).setDepth(this.player.depth - 1);
      if (this.surfBlob.texture.key === charTexture('surf_blob')) this.surfBlob.setFrame(characterFrame((this.player.getData('facing') as Direction | undefined) ?? 'down'));
    }
    this.weather?.update(delta);
    this.updateFollower();
    this.updateInPlace();
    this.updateShadows();
    this.nightLights.update(!!this.player && this.tweens.isTweening(this.player));
    this.grass.update(delta);
    this.ground.update(delta);
    this.tiles.update(delta);
    this.updateUnderwaterBob(delta);
    this.sinceTick += delta;
    if (this.sinceTick >= WORLD_TICK_MS) {
      this.sinceTick = 0;
      if (this.bus && !this.bus.busy && !this.dialog?.isActive && !this.menuBlocking()) void this.bus.dispatch({ type: 'world.tick', ...(this.keyboard?.isRunning() ? { brake: true } : {}) });
    }
  }

  /** Carga (si hace falta) el .tmj y su tileset, y monta el mapa con el jugador en su sitio. */
  async showMap(map: WorldMap, state: PlayerState): Promise<void> {
    // Por tilemap (no por mapa): un mapa puede cargarse con otro layout (setmaplayoutindex).
    const mapKey = `map:${map.data.tiledAsset}`;
    await this.loadOnce(() => {
      if (!this.cache.tilemap.exists(mapKey)) this.load.tilemapTiledJSON(mapKey, map.data.tiledAsset);
    });
    const tiled = this.cache.tilemap.get(mapKey) as { data: { tilesets: TiledTileset[] } } | undefined;
    const tilesetInfo = tiled?.data.tilesets[0];
    if (!tilesetInfo) throw new Error(`El tilemap ${map.data.tiledAsset} no tiene tileset`);
    const imageKey = await this.loadTileset(tilesetInfo, map.data.tiledAsset);

    // Al pasar andando de un mapa a otro el clima cambia poco a poco; en lo demás se entra desde negro.
    const walked = this.shownMap?.data.connections?.some((c) => String(c.mapId) === String(map.id)) ?? false;
    this.clearMap();
    this.shownMap = map;
    this.tiles.restart(map.id, walked);
    const tilemap = this.make.tilemap({ key: mapKey });
    const tileset = tilemap.addTilesetImage(tilesetInfo.name, imageKey);
    if (!tileset) throw new Error(`No se pudo crear el tileset ${tilesetInfo.name}`);
    this.moveTiles(tileset);
    this.layers = {
      below: tilemap.createLayer('below', tileset, 0, 0)?.setDepth(DEPTH.ground) ?? null,
      above: tilemap.createLayer('above', tileset, 0, 0)?.setDepth(DEPTH.overhead) ?? null,
      // Lo que tapa los reflejos (solo en los mapas con agua o hielo que reflejan).
      cover: tilemap.getLayerIndexByName('cover') !== null ? tilemap.createLayer('cover', tileset, 0, 0)?.setDepth(GROUND_DEPTH.cover) ?? null : null,
    };
    this.tilemap = tilemap;
    // A oscuras, con las luces por su hoja de dibujo.
    // Mapa nuevo: las partículas del anterior se fueron con él.
    this.particles = new ParticleFx(this);
    const { lights } = map.data;
    if (lights) this.candles = new LightLayer(this, Object.fromEntries(Object.entries(lights).map(([id, radius]) => [charTexture(id), radius])), this.layers.above);
    // Casillas que los scripts ya habían cambiado (puertas abiertas al cargar el mapa…).
    this.paintMetatiles((map.data.tileOverrides ?? []).map((c) => ({ ...c, above: map.data.metatiles?.[String(c.metatile)]?.above ?? false })));

    // Hojas de sprites de los árboles de bayas que hay en el mapa.
    const berries = [...new Set(map.data.events.flatMap((e) => ('berryTree' in e && e.berryTree ? [e.berryTree.item] : [])))];
    await this.loadOnce(() => {
      for (const item of berries) this.queueBerrySheet(item);
    });
    // Objetos inanimados con hoja de sprites propia (índice que exporta el pipeline).
    await this.loadProps(map);
    // Personas y Pokémon del mapa, y el avatar del jugador (andar, correr, bicis, surf).
    this.gender = state.data.gender;
    const game = await (this.registry.get(REGISTRY_KEYS.app) as { queries?: { gameConfig(): Promise<GameConfig> } } | undefined)?.queries?.gameConfig().catch(() => null);
    this.deckBridges = game?.field.surfUnderBridges === true;
    this.followerBobs = feature(game, 'followers.bobbing');
    this.restlessPokemon = feature(game, 'overworld.restlessPokemon');
    this.shadowAlpha = feature(game, 'overworld.shadowIntensity') / SHADOW_BLACK;
    this.popupStyle = game && feature(game, 'mapPopup.style') === 'bw' ? { time: feature(game, 'mapPopup.time'), color: feature(game, 'mapPopup.color'), transparent: feature(game, 'mapPopup.transparent') } : null;
    if (this.dialog) this.dialog.nameBoxRules = { dynamic: feature(game, 'nameBox.dynamicWidth'), max: feature(game, 'nameBox.maxWidth') };
    setTextRules({
      instant: () => {
        const player = (this.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.session?.player;
        return feature(game, 'text.instant') || (!!player && featureOn(game, 'text.instantFlag', player));
      },
      autoScrollFrames: feature(game, 'text.autoScroll') ? feature(game, 'text.autoScrollFrames') : null,
    });
    this.outfits = game?.outfits;
    await this.characterIndex();
    const avatar = Object.values(this.playerSheets());
    await this.loadCharacters([...avatar, 'surf_blob', ...map.data.events.flatMap((e) => ('graphicsId' in e && e.graphicsId ? [this.resolveGfx(e.graphicsId, state, (e as { gfxValue?: number }).gfxValue)] : []))]);
    await this.fieldEffectSheets();
    await this.loadOnce(() => {
      this.grass.queue();
      this.ground.queue();
    });
    for (const event of map.data.events) {
      if (isObjectVisible(event, state)) this.addMapObject(event);
    }
    this.underwater = state.data.movementMode === 'underwater';
    this.underwaterBob = { y: 0, step: 1, timer: 0 };
    this.setSurfing(state.data.movementMode === 'surf');
    this.setBike(state.data.movementMode === 'mach_bike' || state.data.movementMode === 'acro_bike' ? state.data.movementMode : null);
    this.placePlayer(state.position.toJSON(), state.facing);
    for (const o of this.whiteoutOverlay.splice(0)) o.destroy();
    // Al cargar un mapa el jugador vuelve a verse (lo oculta un set_invisible antes de caer por un agujero).
    this.player?.setVisible(true);
    const covered = await this.drawNeighbors(map);
    this.drawBorder(map, tilesetInfo.name, imageKey, covered);
    // Las plataformas y verjas, cada una donde esté.
    this.machines?.clear();
    if (map.data.machines) await this.machineLayer().show(map.data.machines, (variable) => state.getVar(variable));
    if (map.data.flashes) await this.machineLayer().prepare(map.data.flashes);
    // Las puertas giratorias siguen ahí al volver a dibujar el mismo mapa (tras un combate).
    if (this.gates) {
      const views = this.gates.views;
      if (this.gates.mapId === map.id) await this.showRotatingGates(views);
      else {
        for (const img of this.gates.images) img.destroy();
        this.gates = null;
      }
    }
    this.setupCamera(map.data.width * TILE_SIZE, map.data.height * TILE_SIZE);
    this.applyFlash(map.data.flashLevel ?? 0, false);
    // La Pirámide: su radio de luz en píxeles (pyramidLightRadius).
    if (map.data.lightRadius !== undefined) void this.setLightRadius(map.data.lightRadius);
    this.weather?.set(map.data.weather ?? 'none', !walked);
    this.weatherName = map.data.weather ?? 'none';
    void this.loadShadows();
    const region = map.data.regionName ?? null;
    this.region = region ? { name: region, section: map.data.regionMapSection, weather: map.data.weather ?? undefined } : null;
    // Sale cada vez que se cambia de mapa; en la misma zona, no si el juego lo pide así (o en sus zonas sin repetir).
    const quiet = feature(game, 'overworld.hideRepeatPopup') || (game?.field.quietSections ?? []).includes(map.data.regionMapSection ?? '');
    if (map.data.showMapName && region && map.id !== this.lastNamedMap && (region !== this.lastRegion || !quiet)) void this.showRegionName(region, map.data.regionMapSection, map.data.weather ?? undefined);
    this.lastNamedMap = map.id;
    if (map.data.showMapName || !region) this.lastRegion = region;
  }

  /** El sonido del juego, si lo hay. */
  private audio(): IAudioPort | null {
    return (this.registry.get(REGISTRY_KEYS.audio) as IAudioPort | undefined) ?? null;
  }

  /** Enseña un suceso del mapa y espera a que acabe. */
  playEvent(event: DomainEvent): Promise<void> {
    switch (event.type) {
      case 'player.turned':
        this.setFacing(event.facing, 0);
        return this.wait(TURN_MS);
      case 'player.moved': {
        this.playerLook(event.running && !this.bikeMode && !this.surfing);
        // Paso forzado por la casilla (corriente, hielo…): su duración y, si es "quieto", sin mover los pies.
        const ms = event.frames !== undefined ? event.frames * FRAME_MS : this.bikeMode ? BIKE_STEP_MS[this.bikeMode] : event.running ? RUN_STEP_MS : WALK_STEP_MS;
        // MovementAction_Spin…: se desliza mientras gira en el sitio (un cuarto de vuelta cada dos fotogramas).
        if (event.spin && this.player) {
          const player = this.player;
          const around: Readonly<Record<Direction, Direction>> = { down: 'left', left: 'up', up: 'right', right: 'down' };
          const turning = this.time.addEvent({ delay: FRAME_MS * 2, loop: true, callback: () => this.faceActor(player, around[(player.getData('facing') as Direction | undefined) ?? 'down']) });
          return this.walkActor(player, event.to, (player.getData('facing') as Direction | undefined) ?? event.facing, ms, true).finally(() => turning.remove());
        }
        const step = this.player ? this.walkActor(this.player, event.to, event.facing, ms, event.still === true) : Promise.resolve();
        // Lo que brilla al pisarlo.
        void step.then(() => this.machines?.flash(event.to, 'step'));
        // Al dejar de correr vuelve la hoja de andar (si no empieza otro paso enseguida).
        void step.then(() => this.time.delayedCall(FRAME_MS * 3, () => {
          if (this.player && !this.tweens.isTweening(this.player)) this.playerLook(false);
        }));
        return step;
      }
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
        return this.jumpTo(event.to, event.facing, true);
      case 'player.surf_dismounted':
        this.setSurfing(false);
        return this.jumpTo(event.to, event.facing, true);
      case 'object.pushed': {
        const actor = this.mapObjects.get(event.localId);
        if (!actor) return Promise.resolve();
        const target = toPixel(event.to);
        this.walkInPlace(event.direction, WALK_STEP_MS);
        return new Promise((resolve) => {
          this.tweens.add({ targets: actor, x: target.x, y: target.y, duration: WALK_STEP_MS * 2, ease: 'Linear', onComplete: () => {
            actor.setDepth(this.depthFor(actor, actor.y));
            resolve();
          } });
        });
      }
      case 'player.blocked':
        // Un muro invisible se enciende y suena a lo suyo.
        if (!this.machines?.flash({ x: event.at.x + (event.facing === 'right' ? 1 : event.facing === 'left' ? -1 : 0), y: event.at.y + (event.facing === 'down' ? 1 : event.facing === 'up' ? -1 : 0) }, 'bump')) this.audio()?.playSfx('bump');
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

  /** Quita el mapa dibujado. */
  private clearMap(): void {
    for (const n of this.neighbors) n.destroy();
    this.neighbors = [];
    this.borderMap?.destroy();
    this.borderMap = null;
    this.candles?.destroy();
    this.candles = null;
    this.doors.clear();
    this.nightLights.clear();
    this.tilemap?.destroy();
    this.layers = { below: null, above: null, cover: null };
    this.tilemap = null;
    for (const o of this.mapObjects.values()) o.destroy();
    this.mapObjects.clear();
    this.dexNav?.clear();
    this.grass.clear();
    this.ground.clear();
    this.cutTiles.clear();
    void this.clearEmergingGrass();
  }

  /** Pone a un personaje u objeto en el mapa. */
  private addMapObject(event: MapEvent): void {
    if (event.kind !== 'npc' && event.kind !== 'trainer' && event.kind !== 'item_ball') return;
    if (event.invisible) return;
    this.mapObjects.get(event.localId)?.destroy();
    const { x, y } = toPixel(event.at);
    // Los objetos con gráfico variable (var_N) pueden ser inanimados: los muñecos y cojines de las bases secretas.
    const propId = this.resolveGfx(event.graphicsId, undefined, event.gfxValue);
    /** Una estatua lleva su hoja en piedra. */
    const paint = (key: string): string => (event.kind === 'npc' && event.stone ? stoneTexture(this, key) : key);
    const actor: Actor =
      event.berryTreeId !== undefined
        ? this.berryTreeSprite(x, y, event.berryTree ?? null)
        : this.props?.[propId] && this.textures.exists(propTexture(propId))
        ? this.add.sprite(x, y, propTexture(propId), 0).setData('prop', propId)
        : this.textures.exists(charTexture(this.resolveGfx(event.graphicsId, undefined, event.gfxValue)))
        ? this.add.sprite(x, y, paint(charTexture(this.resolveGfx(event.graphicsId, undefined, event.gfxValue))), characterFrame(event.facing))
        : event.kind === 'item_ball' || isPropGraphic(event.graphicsId)
        ? this.add.image(x, y, ITEM_TEXTURE)
        : this.add.sprite(x, y, npcTexture(event.localId), characterFrame(event.facing));
    // Gráfico que aún no estaba cargado (p. ej. el rival que pone un script): se carga y se cambia.
    const gfx = this.resolveGfx(event.graphicsId, undefined, event.gfxValue);
    if (actor instanceof Phaser.GameObjects.Sprite && !this.textures.exists(charTexture(gfx)) && (this.chars?.sprites[gfx] || this.monSheet(gfx))) {
      void this.loadCharacters([gfx]).then(() => {
        if (actor.active && this.textures.exists(charTexture(gfx))) actor.setTexture(paint(charTexture(gfx)), characterFrame((actor.getData('facing') as Direction | undefined) ?? event.facing));
      });
    }
    // Lo que se alarga hacia delante (una compuerta vista de lado) baja de los pies.
    const look = this.chars?.sprites[gfx];
    actor.setOrigin(0.5, look?.sink ? 1 - look.sink / look.frameHeight : 1).setDepth(this.depthFor(actor, y, x));
    actor.setData('facing', event.facing).setData('originalFacing', event.facing);
    // shadowSize de su gráfico (las bolas de objeto: la del gráfico de la bola).
    const shadow = this.props?.[propId]?.shadow ?? this.chars?.sprites[gfx]?.shadow ?? (event.follower || event.wild ? this.monSheet(gfx)?.shadow : undefined) ?? (event.kind === 'item_ball' ? this.chars?.sprites['item_ball']?.shadow ?? 's' : undefined);
    if (shadow && event.berryTreeId === undefined) actor.setData('shadow', shadow);
    // Los salvajes a la vista tampoco se están quietos.
    if (event.wild) actor.setData('wild', true);
    if (event.movement?.kind === 'in_place') actor.setData('inPlace', event.movement.pace);
    if (event.disguise === 'tree' || event.disguise === 'mountain') void this.putDisguise(actor, `${event.disguise}_disguise`);
    // MovementType_Wander_Step3: los Pokémon que van de un lado a otro, salvajes o no, andan en el sitio mientras esperan.
    const restless = this.restlessPokemon && (event.wild || (event.movement?.kind === 'wander' && !!this.monSheet(gfx)));
    if (event.follower || restless) actor.setData('follower', event.follower ?? 'pokemon');
    this.mapObjects.set(event.localId, actor);
    if (event.onSurfBlob && this.textures.exists(charTexture('surf_blob'))) {
      const blob = this.add.sprite(x, y + 2, charTexture('surf_blob'), 0).setOrigin(0.5, 1);
      actor.setData('blob', blob);
      actor.once(Phaser.GameObjects.Events.DESTROY, () => blob.destroy());
    }
    this.ground.spawn(actor, event.at);
  }

  // ------------------------------------------------------- árboles de bayas

  /** La clave de los dibujos de un árbol de bayas. */
  private berrySheetKey(item: string): string {
    return `berry:${item}`;
  }

  /** Pone a cargar los dibujos de un árbol de bayas. */
  private queueBerrySheet(item: string): void {
    const key = this.berrySheetKey(item);
    if (!this.textures.exists(key)) this.load.spritesheet(key, `berry_trees/${item.replace(/_berry$/, '')}.png`, { frameWidth: 16, frameHeight: 32 });
  }

  /**
   * Árbol de bayas: tierra (etapa 1), brote (2), árbol crecido (3), en flor (4)
   * y con bayas (5), más el tronco (6) y los capullos (7), que se ven como crecido; las etapas con dos fotogramas se mecen como en el original.
   */
  private berryTreeSprite(x: number, y: number, tree: { readonly item: string; readonly stage: number } | null): Phaser.GameObjects.Sprite {
    const sprite = this.add.sprite(x, y, ITEM_TEXTURE).setData('berryTree', true);
    this.applyBerryTree(sprite, tree);
    return sprite;
  }

  /** Le pone al árbol el dibujo de su etapa; sin árbol, lo esconde. */
  private applyBerryTree(sprite: Phaser.GameObjects.Sprite, tree: { readonly item: string; readonly stage: number } | null): void {
    const key = tree ? this.berrySheetKey(tree.item) : '';
    if (!tree || !this.textures.exists(key)) {
      sprite.stop();
      sprite.setVisible(false);
      return;
    }
    const frames = tree.stage <= 1 ? [0] : tree.stage === 2 ? [1, 2] : tree.stage === 3 || tree.stage > 5 ? [3, 4] : tree.stage === 4 ? [5, 6] : [7, 8];
    const anim = `${key}:${tree.stage}`;
    if (!this.anims.exists(anim)) {
      this.anims.create({ key: anim, frames: frames.map((frame) => ({ key, frame })), frameRate: 2, repeat: -1 });
    }
    sprite.setVisible(true).setTexture(key, frames[0]).play(anim);
  }

  /** Cambia el dibujo de un árbol de bayas. */
  async updateBerryTree(target: number, tree: { readonly item: string; readonly stage: number } | null): Promise<void> {
    if (tree) await this.loadOnce(() => this.queueBerrySheet(tree.item));
    const actor = this.mapObjects.get(target);
    if (actor instanceof Phaser.GameObjects.Sprite) this.applyBerryTree(actor, tree);
  }

  /**
   * Vista del mapa del menú de compra (BuyMenuDrawMapBg de shop.c): la casilla de delante del jugador queda en
   * (64, 64) de la pantalla. Devuelve la función que deja la cámara como estaba.
   */
  shopView(): () => void {
    const cam = this.cameras.main;
    const player = this.player;
    if (!player) return () => undefined;
    const facing = (player.getData('facing') as Direction | undefined) ?? 'down';
    const tx = Math.floor(player.x / TILE_SIZE) + (facing === 'left' ? -1 : facing === 'right' ? 1 : 0);
    const ty = Math.floor((player.y - 1) / TILE_SIZE) + (facing === 'up' ? -1 : facing === 'down' ? 1 : 0);
    const bounds = new Phaser.Geom.Rectangle(cam.getBounds().x, cam.getBounds().y, cam.getBounds().width, cam.getBounds().height);
    const hadBounds = cam.useBounds;
    cam.stopFollow();
    cam.removeBounds();
    cam.setScroll(tx * TILE_SIZE - 64, ty * TILE_SIZE - 64);
    return () => {
      if (hadBounds) cam.setBounds(bounds.x, bounds.y, bounds.width, bounds.height);
      cam.startFollow(player, true, 1, 1, 0, CHARACTER_FRAME.height / 2 - TILE_SIZE / 2);
    };
  }

  /** Pone al jugador en una casilla. */
  private placePlayer(tile: TilePositionData, facing: Direction): void {
    const player = this.player;
    if (!player) return;
    const { x, y } = toPixel(tile);
    this.tweens.killTweensOf(player);
    player.setPosition(x, y).setFrame(characterFrame(facing)).setDepth(this.depthFor(player, y, x));
    player.setData('facing', facing);
    this.playerLook(false);
    this.ground.spawn(player, tile);
    this.cameras.main.startFollow(player, true, 1, 1, 0, CHARACTER_FRAME.height / 2 - TILE_SIZE / 2);
  }

  /**
   * Mapas más pequeños que la pantalla (interiores) se centran. Con mapas conectados, la
   * cámara puede pasar al otro mapa (que se ve dibujado), así que el jugador sigue centrado
   * junto a ese borde, como en el original.
   */
  private setupCamera(width: number, height: number): void {
    const v = this.viewBounds;
    const x0 = Math.min(0, v.x);
    const y0 = Math.min(0, v.y);
    const x1 = Math.max(width, v.x + v.width);
    const y1 = Math.max(height, v.y + v.height);
    const w = x1 - x0;
    const h = y1 - y0;
    const bx = w < SCREEN_WIDTH ? x0 - (SCREEN_WIDTH - w) / 2 : x0;
    const by = h < SCREEN_HEIGHT ? y0 - (SCREEN_HEIGHT - h) / 2 : y0;
    this.cameras.main.setBounds(bx, by, Math.max(w, SCREEN_WIDTH), Math.max(h, SCREEN_HEIGHT));
  }

  /** Carga la imagen de un tileset (su ruta es relativa a la del mapa, `asset`) y, si algo se mueve en él, cómo. Devuelve la clave de la imagen. */
  private async loadTileset(info: TiledTileset, asset: string): Promise<string> {
    const imageKey = `tileset:${info.name}`;
    const path = (relative: string): string => new URL(relative, `https://x/${asset}`).pathname.slice(1);
    const motion = info.properties?.find((p) => p.name === 'animations')?.value;
    await this.loadOnce(() => {
      if (!this.textures.exists(imageKey)) this.load.image(imageKey, path(info.image));
      if (motion && !this.cache.json.exists(motionKey(info.name))) this.load.json(motionKey(info.name), path(motion));
    });
    return imageKey;
  }

  /** Mueve las casillas de un tileset que ya está en pantalla (el mar, las flores…). */
  private moveTiles(tileset: Phaser.Tilemaps.Tileset): void {
    const motion = this.cache.json.get(motionKey(tileset.name)) as TilesetMotion | undefined;
    if (motion) this.tiles.attach(tileset as unknown as MovableTileset, motion);
  }

  /** Pone en marcha un ciclo de casillas de ese mapa que lleva un script (las luces de la Liga). */
  playTileCycle(cycle: string, map: string, state: () => CycleState, fresh: boolean): void { this.tiles.play(cycle, map, state, fresh); }

  /**
   * Fuera del mapa se ve su borde (border.bin): los 2×2 metatiles repetidos según la casilla (GetBorderBlockAt), en
   * vez de negro. Va por debajo del mapa y de los mapas conectados, que lo tapan donde los hay.
   */
  private drawBorder(map: WorldMap, tilesetName: string, imageKey: string, covered: readonly { x: number; y: number; w: number; h: number }[]): void {
    const border = map.data.border;
    if (!border || border.length < 4) return;
    // Lo que la cámara puede llegar a enseñar fuera del mapa: media pantalla y una casilla más.
    const mx = Math.ceil(SCREEN_WIDTH / 2 / TILE_SIZE) + 2;
    const my = Math.ceil(SCREEN_HEIGHT / 2 / TILE_SIZE) + 2;
    const w = map.data.width + mx * 2;
    const h = map.data.height + my * 2;
    const tm = this.make.tilemap({ tileWidth: TILE_SIZE, tileHeight: TILE_SIZE, width: w, height: h });
    const ts = tm.addTilesetImage(tilesetName, imageKey, TILE_SIZE, TILE_SIZE, 0, 0, 1);
    if (!ts) return;
    this.moveTiles(ts);
    const below = tm.createBlankLayer('border_below', ts, -mx * TILE_SIZE, -my * TILE_SIZE)?.setDepth(DEPTH.ground - 1);
    const above = tm.createBlankLayer('border_above', ts, -mx * TILE_SIZE, -my * TILE_SIZE)?.setDepth(DEPTH.overhead - 1);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const mapX = x - mx;
        const mapY = y - my;
        if (mapX >= 0 && mapY >= 0 && mapX < map.data.width && mapY < map.data.height) continue;
        if (covered.some((r) => mapX >= r.x && mapY >= r.y && mapX < r.x + r.w && mapY < r.y + r.h)) continue;
        const metatile = border[(mapX & 1) + (mapY & 1) * 2] ?? 0;
        below?.putTileAt(metatile * 2 + 1, x, y);
        above?.putTileAt(metatile * 2 + 2, x, y);
      }
    }
    this.borderMap = tm;
  }

  /** Dibuja los mapas conectados (MapConnection) pegados a cada borde del actual. */
  private async drawNeighbors(map: WorldMap): Promise<{ x: number; y: number; w: number; h: number }[]> {
    const covered: { x: number; y: number; w: number; h: number }[] = [];
    const width = map.data.width * TILE_SIZE;
    const height = map.data.height * TILE_SIZE;
    this.viewBounds = { x: 0, y: 0, width, height };
    for (const c of map.data.connections ?? []) {
      const key = `map:${c.mapId}`;
      const asset = `maps/${c.mapId}.tmj`;
      try {
        await this.loadOnce(() => {
          if (!this.cache.tilemap.exists(key)) this.load.tilemapTiledJSON(key, asset);
        });
        const tiled = this.cache.tilemap.get(key) as { data: { width: number; height: number; tilesets: TiledTileset[] } } | undefined;
        const info = tiled?.data.tilesets[0];
        if (!tiled || !info) continue;
        const imageKey = await this.loadTileset(info, asset);
        const nw = tiled.data.width * TILE_SIZE;
        const nh = tiled.data.height * TILE_SIZE;
        const off = c.offset * TILE_SIZE;
        const at =
          c.direction === 'up' ? { x: off, y: -nh }
          : c.direction === 'down' ? { x: off, y: height }
          : c.direction === 'left' ? { x: -nw, y: off }
          : { x: width, y: off };
        const tm = this.make.tilemap({ key });
        const ts = tm.addTilesetImage(info.name, imageKey);
        if (!ts) continue;
        this.moveTiles(ts);
        tm.createLayer('below', ts, at.x, at.y)?.setDepth(DEPTH.ground);
        tm.createLayer('above', ts, at.x, at.y)?.setDepth(DEPTH.overhead);
        this.neighbors.push(tm);
        covered.push({ x: at.x / TILE_SIZE, y: at.y / TILE_SIZE, w: tiled.data.width, h: tiled.data.height });
        // La cámara puede asomarse al mapa vecino (lo justo para seguir centrada en el jugador).
        const v = this.viewBounds;
        const x1 = v.x + v.width;
        const y1 = v.y + v.height;
        const mx = SCREEN_WIDTH / 2 + TILE_SIZE;
        const my = SCREEN_HEIGHT / 2 + TILE_SIZE;
        const nx0 = c.direction === 'left' ? Math.min(v.x, -mx) : v.x;
        const ny0 = c.direction === 'up' ? Math.min(v.y, -my) : v.y;
        const nx1 = c.direction === 'right' ? Math.max(x1, width + mx) : x1;
        const ny1 = c.direction === 'down' ? Math.max(y1, height + my) : y1;
        this.viewBounds = { x: nx0, y: ny0, width: nx1 - nx0, height: ny1 - ny0 };
      } catch {
        /* mapa vecino aún no exportado: ese borde se queda como estaba */
      }
    }
    return covered;
  }

  // ----------------------------------------------------------- animaciones

  /** Gira al jugador. */
  private setFacing(direction: Direction, step: 0 | 1 | 2): void {
    if (this.player) this.faceActor(this.player, direction, step);
  }

  /** Gira a alguien, quieto o en uno de sus pasos. */
  private faceActor(actor: Actor, direction: Direction, step: 0 | 1 | 2 = 0): void {
    actor.setData('facing', direction);
    // Los árboles de bayas no tienen orientación (su hoja de sprites es otra).
    if (actor instanceof Phaser.GameObjects.Sprite && !actor.getData('berryTree') && !actor.getData('prop')) actor.setFrame(characterFrame(direction, step));
  }

  /** Con qué pie toca el próximo paso. */
  private nextFoot(): 1 | 2 {
    this.footstep = this.footstep === 1 ? 2 : 1;
    return this.footstep;
  }

  /** El jugador anda hasta esa casilla. */
  private walkTo(to: TilePositionData, facing: Direction, duration: number): Promise<void> {
    return this.player ? this.walkActor(this.player, to, facing, duration) : Promise.resolve();
  }

  /** Alguien anda hasta esa casilla. `lockAnim`: sin mover los pies; `quiet`: sin efectos en el suelo. */
  private walkActor(actor: Actor, to: TilePositionData, facing: Direction, duration: number, lockAnim = false, quiet = false): Promise<void> {
    const target = toPixel(to);
    if (!quiet) this.ground.begin(actor, this.tileOf(actor), to, facing, (actor.getData('facing') as Direction | undefined) ?? facing);
    // MOVEMENT_ACTION_LOCK_ANIM: se desliza con el fotograma que tenía (no se gira ni mueve los pies).
    if (!lockAnim) this.faceActor(actor, facing, this.nextFoot());
    return new Promise((resolve) => {
      this.tweens.add({
        targets: actor,
        x: target.x,
        y: target.y,
        duration,
        ease: 'Linear',
        onUpdate: (tween) => {
          actor.setDepth(this.depthFor(actor, actor.y));
          // Pie adelantado durante la primera mitad del paso, de pie en la segunda.
          if (tween.progress > 0.5 && !lockAnim) this.faceActor(actor, facing, 0);
        },
        onComplete: () => {
          if (!quiet) this.ground.finish(actor, to);
          resolve();
        },
      });
    });
  }

  /** El jugador anda sin moverse (choca). */
  private walkInPlace(facing: Direction, duration: number): Promise<void> {
    return this.player ? this.walkInPlaceActor(this.player, facing, duration) : Promise.resolve();
  }

  /** Alguien anda sin moverse. */
  private async walkInPlaceActor(actor: Actor, facing: Direction, duration: number): Promise<void> {
    this.faceActor(actor, facing, this.nextFoot());
    await this.wait(duration / 2);
    this.faceActor(actor, facing, 0);
    await this.wait(duration / 2);
  }

  /** `special`: los saltos con los que se sube y se baja del agua no levantan nada al caer (MovementAction_JumpSpecial*). */
  private jumpTo(to: TilePositionData, facing: Direction, special = false): Promise<void> {
    return this.player ? this.jumpActor(this.player, to, facing, WALK_STEP_MS * 2, !special) : Promise.resolve();
  }

  /** Alguien salta hasta esa casilla. `landing`: con el polvo al caer. */
  private jumpActor(actor: Actor, to: TilePositionData, facing: Direction, duration: number, landing = true): Promise<void> {
    const from = { x: actor.x, y: actor.y };
    const target = toPixel(to);
    // En los saltos de dos casillas, la segunda empieza a la mitad (JUMP_HALFWAY).
    const start = this.tileOf(actor);
    const far = Math.abs(to.x - start.x) + Math.abs(to.y - start.y) > 1;
    const middle = far ? { x: start.x + Math.sign(to.x - start.x), y: start.y + Math.sign(to.y - start.y) } : to;
    let halfway = !far;
    this.ground.begin(actor, start, middle, facing, (actor.getData('facing') as Direction | undefined) ?? facing, true);
    this.faceActor(actor, facing, 0);
    return new Promise((resolve) => {
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration,
        onUpdate: (tween) => {
          const t = tween.getValue() ?? 0;
          const hop = Math.sin(Math.PI * t) * 8;
          actor.setData('hop', hop);
          if (!halfway && t >= 0.5) {
            halfway = true;
            this.ground.begin(actor, middle, to, facing, facing, true);
          }
          actor.setPosition(from.x + (target.x - from.x) * t, from.y + (target.y - from.y) * t - hop);
          actor.setDepth(this.depthFor(actor, from.y + (target.y - from.y) * t, from.x + (target.x - from.x) * t));
        },
        onComplete: () => {
          actor.setPosition(target.x, target.y);
          actor.setData('hop', 0);
          this.ground.finish(actor, to, landing && actor.getData('noLandingFx') !== true);
          resolve();
        },
      });
    });
  }

  /** El destello de un encuentro. */
  private async encounterFlash(): Promise<void> {
    for (let i = 0; i < 2; i++) {
      this.cameras.main.flash(180, 255, 255, 255);
      await this.wait(220);
    }
  }

  /**
   * Cartel con el nombre del lugar (map_name_popup.c): el tema de la zona (madera, mármol, piedra, ladrillo…)
   * en la esquina, que baja 2 px por fotograma desde 40 px más arriba, se queda 2 s y vuelve a subir.
   * El nombre va centrado en sus 80 px (GetFontIdToFit: FONT_NORMAL, o más estrecha si no cabe) en y = 3.
   */
  /** El cartel al estilo de Blanco y Negro (null: el de siempre). */
  private popupStyle: { readonly time: 'none' | '12h' | '24h'; readonly color: 'black' | 'white'; readonly transparent: boolean } | null = null;

  /** Las dos franjas de OW_POPUP_GENERATION GEN_5: el nombre arriba y, abajo, la hora. */
  private async showStripes(name: string, style: NonNullable<OverworldScene['popupStyle']>): Promise<void> {
    const keys = ['primary', 'secondary'].map((n) => `map_popup:bw_${n}_${style.color}`);
    await this.loadOnce(() => {
      if (!this.cache.json.exists('map_popup')) this.load.json('map_popup', '../data/map_popup.json');
      for (const key of keys) if (!this.textures.exists(key)) this.load.image(key, `${key.replace(':', '/')}.png`);
    });
    this.regionPopup?.destroy();
    const colors = (this.cache.json.get('map_popup') as { bw?: Record<string, TextColors> } | undefined)?.bw?.[style.color] ?? TEXT_COLORS.white;
    const back = (key: string, y: number): Phaser.GameObjects.Image => this.add.image(0, y, key).setOrigin(0).setAlpha(style.transparent ? 15 / 16 : 1);
    const parts: Phaser.GameObjects.Components.Transform[] = [back(keys[0]!, 0), new GbaText(this, 8, 3, name, { colors, font: 'short' })];
    const below: Phaser.GameObjects.Components.Transform[] = [back(keys[1]!, 0)];
    if (style.time !== 'none') {
      const now = new Date((this.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.queries.worldTime() ?? Date.now());
      const minutes = String(now.getMinutes()).padStart(2, '0');
      const clock = style.time === '24h' ? `${now.getHours()}:${minutes}` : `${now.getHours() % 12 || 12}:${minutes} ${tr(now.getHours() < 12 ? 'rtc.sText_AM' : 'rtc.sText_PM')}`;
      const label = new GbaText(this, 0, 8, clock, { colors, font: 'small' });
      below.push(label.setX(240 - label.width - 5));
    }
    const strip = (y: number, objects: readonly Phaser.GameObjects.Components.Transform[]): Phaser.GameObjects.Container => this.add.container(0, y, objects as unknown as Phaser.GameObjects.GameObject[]).setScrollFactor(0).setDepth(DEPTH.ui - 1);
    const [top, bottom] = [strip(-24, parts), strip(160, below)];
    const popup = this.add.container(0, 0);
    popup.once('destroy', () => [top, bottom].forEach((o) => o.destroy()));
    this.regionPopup = popup;
    const slide = (out: boolean, done: () => void): void => {
      this.tweens.add({ targets: top, y: out ? -24 : 0, duration: 12 * FRAME_MS });
      this.tweens.add({ targets: bottom, y: out ? 160 : 136, duration: 12 * FRAME_MS, onComplete: done });
    };
    this.time.delayedCall(30 * FRAME_MS, () => popup.active && slide(false, () => this.time.delayedCall(120 * FRAME_MS, () => popup.active && slide(true, () => popup.destroy()))));
  }

  /** El cartel con el nombre del sitio, con el marco que le toca. */
  private async showRegionName(name: string, section: string | undefined, weather: string | undefined): Promise<void> {
    if (this.popupStyle) return this.showStripes(name, this.popupStyle);
    await this.loadOnce(() => {
      if (!this.cache.json.exists('map_popup')) this.load.json('map_popup', '../data/map_popup.json');
    });
    const data = this.cache.json.get('map_popup') as { default: string; sections: Record<string, string>; text: Record<string, TextColors> } | undefined;
    let theme = (section && data?.sections[section]) || data?.default || 'wood';
    if (theme === 'underwater' && weather === 'underwater_bubbles') theme = 'underwater_bubbles';
    const key = `map_popup:${theme}`;
    await this.loadOnce(() => {
      if (!this.textures.exists(key)) this.load.image(key, `map_popup/${theme}.png`);
    });
    this.regionPopup?.destroy();
    const colors = data?.text[theme] ?? TEXT_COLORS.dark;
    const label = new GbaText(this, 0, 8 + 3, name, { colors, font: fontToFit(name, 'normal', 80) });
    label.setX(8 + Math.floor((80 - label.width) / 2));
    const parts: Phaser.GameObjects.GameObject[] = [label];
    if (this.textures.exists(key)) parts.unshift(this.add.image(0, 0, key).setOrigin(0));
    const popup = this.add.container(0, -40, parts).setScrollFactor(0).setDepth(DEPTH.ui - 1);
    this.regionPopup = popup;
    const frames = (n: number): number => (n * 1000) / 60;
    this.tweens.add({
      targets: popup,
      y: 0,
      duration: frames(20),
      onComplete: () => {
        this.tweens.add({ targets: popup, y: -40, delay: frames(120), duration: frames(20), onComplete: () => popup.destroy() });
      },
    });
  }

  // ------------------------------------------- presentador de scripts (IScriptPresenterPort)

  /** La canción del bardo (Task_BardSong): se calla la música, canta mientras se escribe la letra y vuelve la música. */
  async showBardSong(song: BardPerformance): Promise<void> {
    const audio = this.audio();
    const dialog = this.dialog;
    if (!dialog) return;
    await audio?.preload?.([...new Set(song.phonemes.map((p) => p.song))]);
    dialog.showInstant('');
    await audio?.fadeMusic?.('out', (64 * 1000) / 60);
    const next = [...song.phonemes];
    await new Promise<void>((resolve) => {
      let elapsed = 0;
      let shown = '';
      const step = (_time: number, delta: number): void => {
        elapsed += delta;
        const frame = Math.floor((elapsed * 60) / 1000);
        while (next[0] && next[0].at <= frame) {
          const p = next.shift()!;
          audio?.sing?.(p.song, p.volume, p.pitch);
        }
        const page = Math.max(0, song.reveal.findLastIndex((times) => times.length > 0 && (times[0] ?? 0) <= frame));
        const text = (song.pages[page] ?? '').slice(0, (song.reveal[page] ?? []).filter((t) => t <= frame).length);
        if (text !== shown) dialog.showInstant((shown = text));
        if (frame < song.frames) return;
        this.events.off(Phaser.Scenes.Events.UPDATE, step);
        resolve();
      };
      this.events.on(Phaser.Scenes.Events.UPDATE, step);
    });
    void audio?.fadeMusic?.('in', (96 * 1000) / 60);
  }

  /** La ventana de las llamadas del POKéNAV. */
  async showMatchCall(pages: readonly string[]): Promise<void> {
    const dialog = this.dialog;
    if (!dialog) return;
    await runMatchCall({
      scene: this,
      load: (enqueue) => this.loadOnce(enqueue).then(() => undefined),
      playSound: (id) => this.audio()?.playSound(id),
      capture: (handler) => (dialog.capture = handler),
    }, pages);
  }

  /** De qué color se escribe lo siguiente que se diga; `null`, el de siempre. */
  setSpeechInk(ink: SpeechInk | null): void {
    if (this.dialog) this.dialog.ink = ink;
  }

  /** Dice un texto; con pregunta, devuelve lo elegido. */
  showMessage(pages: readonly string[], options: MessageOptions): Promise<boolean> {
    if (this.dialog && options.sign && options.ask === 'none') return this.dialog.showSign(pages, options.waitForButton ?? true);
    if (this.dialog && options.alone) return this.dialog.ask();
    return this.dialog ? this.dialog.show(pages, options.ask, options.waitForButton ?? true, options.speaker) : Promise.resolve(true);
  }

  /** Cierra el cuadro de texto. */
  async closeMessage(): Promise<void> {
    this.dialog?.close();
  }

  /**
   * Task_ShowPokemonJumpRecords / Task_ShowDodrioBerryPickingRecords: el ancho es el del título o el del texto más
   * largo + `numberPad`, en casillas pares; la ventana va centrada (tilemapLeft = (30 - ancho) / 2). Título centrado en
   * y = 1, cada texto a la izquierda y su número a la derecha. A o B la cierra.
   */
  async showRecordsBoard(board: { readonly title: string; readonly top: number; readonly height: number; readonly numberPad: number; readonly rows: readonly { readonly text: string; readonly value: string; readonly textY: number; readonly numberY: number }[] }): Promise<void> {
    const widest = (s: string): number => Math.max(...s.split('\n').map((l) => measureText('normal', l)));
    let width = widest(board.title);
    for (const r of board.rows) width = Math.max(width, widest(r.text) + board.numberPad);
    width = Math.ceil(width / 8);
    if (width & 1) width++;
    const left = Math.floor((30 - width) / 2);
    const depth = DEPTH.ui - 30;
    const objects: { destroy(): void }[] = [];
    objects.push(new GbaWindow(this, { left, top: board.top, width, height: board.height }, { depth }));
    const x0 = left * 8;
    const y0 = board.top * 8;
    const text = (x: number, y: number, s: string): GbaText => {
      const t = new GbaText(this, x0 + x, y0 + y, s, { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 1);
      objects.push(t);
      return t;
    };
    const title = text(0, 1, board.title);
    title.setX(x0 + Math.floor((width * 8 - title.width) / 2));
    for (const r of board.rows) {
      text(0, r.textY, r.text);
      const n = text(0, r.numberY, r.value);
      n.setX(x0 + width * 8 - n.width);
    }
    try {
      await this.waitAOrB();
    } finally {
      for (const o of objects) o.destroy();
    }
  }

  /** Espera A o B sin cuadro de diálogo (las ventanas propias: récords, el texto tras perder…). */
  private brailleWindow: Phaser.GameObjects.Container | null = null;

  /**
   * ScrCmd_braillemessage: la ventana (marco del menú, fondo blanco) centrada al ancho de la línea más larga (16 px por
   * letra, hasta 28 casillas) y 4 casillas más 3 por salto de línea; el texto en FONT_BRAILLE desde (3, 8), con 24 px
   * por línea. Con `wait` (braillemsgbox), espera A o B y la cierra. Con `dialog`, en el cuadro de diálogo, como en Rojo Fuego.
   */
  async showBraille(codes: readonly number[], options: { readonly wait: boolean; readonly dialog?: boolean }): Promise<void> {
    const key = 'gba:font:braille';
    await this.loadOnce(() => {
      if (!this.textures.exists(key)) this.load.spritesheet(key, 'ui/fonts/braille.png', { frameWidth: 16, frameHeight: 16 });
    });
    this.closeBrailleNow();
    const lines: number[][] = [[]];
    for (const c of codes) {
      if (c < 0) lines.push([]);
      else lines[lines.length - 1]!.push(c);
    }
    const width = Math.min(28, Math.floor((Math.max(...lines.map((l) => l.length)) * 16) / 8));
    const height = Math.min(18, 4 + (lines.length - 1) * 3);
    const own = { left: Math.floor((30 - (width + 2)) / 2) + 1, top: Math.floor((20 - (height + 2)) / 2) + 1, width, height };
    const window = options.dialog ? DIALOG_WINDOW : own;
    const text = options.dialog ? { x: 0, y: 1 } : { x: 3, y: 8 };
    const container = this.add.container(0, 0).setScrollFactor(0).setDepth(DEPTH.ui);
    container.add(new GbaWindow(this, window, { frame: options.dialog ? 'dialog' : 'std' }));
    lines.forEach((line, row) => {
      line.forEach((code, i) => {
        container.add(this.add.image(window.left * 8 + text.x + i * 16, window.top * 8 + text.y + row * 24, key, code & 0x3f).setOrigin(0));
      });
    });
    this.brailleWindow = container;
    if (options.wait) {
      await this.waitAOrB();
      this.closeBrailleNow();
    }
  }

  /**
   * El ojo de buey (FieldCB_ShowPortholeView / Task_HandlePorthole): el S.S. Tidal fijo en (112, 80) mirando hacia su
   * lado mientras `step` mueve al jugador invisible; A pide salir tras el paso en curso.
   */
  async porthole(view: { readonly ship: string; readonly facing: 'left' | 'right'; readonly screen: readonly [number, number] }, step: () => Promise<boolean>): Promise<void> {
    await this.loadCharacters([view.ship]);
    const ship = this.textures.exists(charTexture(view.ship))
      ? this.add.sprite(view.screen[0], view.screen[1], charTexture(view.ship), characterFrame(view.facing)).setScrollFactor(0).setDepth(DEPTH.overhead + 1)
      : null;
    let exit = false;
    const dialog = this.dialog;
    if (dialog) {
      dialog.capture = (button) => {
        if (button === 'a') exit = true;
        return true;
      };
    }
    try {
      // MOVEMENT_ACTION_WALK_FAST_*: una casilla cada 8 fotogramas (aunque el jugador no se vea).
      const stepMs = (8 * 1000) / 60;
      while (!exit) {
        const started = this.time.now;
        if (await step()) break;
        const left = stepMs - (this.time.now - started);
        if (left > 0) await new Promise<void>((resolve) => this.time.delayedCall(left, () => resolve()));
      }
    } finally {
      if (dialog) dialog.capture = null;
      ship?.destroy();
    }
  }

  /** Cierra el cartel en braille. */
  async closeBraille(): Promise<void> {
    this.closeBrailleNow();
  }

  /** La flecha del cartel en braille (CreateTextCursorSprite: 16×16, con el centro 3 a la derecha y 4 debajo) y lo que la mueve. */
  private brailleArrow: { image: Phaser.GameObjects.Image; timer: Phaser.Time.TimerEvent } | null = null;

  /** Pone o quita la flecha que sube y baja detrás del cartel en braille. */
  brailleCursor(at: { readonly x: number; readonly y: number } | null): void {
    this.brailleArrow?.timer.remove();
    this.brailleArrow?.image.destroy();
    this.brailleArrow = null;
    if (!at) return;
    const key = 'gba:text_cursor';
    const image = this.add.image(at.x + 3, at.y + 4, key).setScrollFactor(0).setDepth(DEPTH.ui + 2).setVisible(this.textures.exists(key));
    if (!image.visible) {
      this.load.image(key, 'ui/text_cursor.png');
      this.load.once(`filecomplete-image-${key}`, () => { if (image.active) image.setTexture(key).setVisible(true); });
      this.load.start();
    }
    let step = 0;
    // SpriteCB_TextCursor: un paso cada 9 fotogramas.
    const timer = this.time.addEvent({ delay: (9 * 1000) / 60, loop: true, callback: () => image.setY(at.y + 4 + (ARROW_Y[step = (step + 1) % ARROW_Y.length] ?? 0)) });
    this.brailleArrow = { image, timer };
  }

  /** Quita el cartel en braille. */
  private closeBrailleNow(): void {
    this.brailleWindow?.destroy(true);
    this.brailleWindow = null;
  }

  /** Espera a A o B. */
  private waitAOrB(): Promise<void> {
    return new Promise<void>((resolve) => {
      const dialog = this.dialog;
      if (!dialog) return resolve();
      dialog.capture = (button) => {
        if (button === 'a' || button === 'b') {
          dialog.capture = null;
          resolve();
        }
        return true;
      };
    });
  }

  private framedPicture: { destroy(): void }[] = [];

  /**
   * OpenMuseumFossilPic y ScriptMenu_ShowPokemonPic: una imagen dentro de una ventana de 8×8 casillas con el marco normal, sobre el mapa. Se queda hasta
   * `hideFramedPicture`.
   * @param picture `sprite`: la dirección de la imagen (64×64, o una tira de fotogramas de ese tamaño, de la que se ve el primero); `left` y `top`: la casilla de la ventana.
   */
  async showFramedPicture(picture: { readonly sprite: string; readonly left: number; readonly top: number }): Promise<void> {
    await this.hideFramedPicture();
    const key = `asset:${picture.sprite}`;
    if (!this.textures.exists(key)) {
      this.load.spritesheet(key, picture.sprite, { frameWidth: 64, frameHeight: 64 });
      await new Promise<void>((resolve) => {
        this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        this.load.start();
      });
    }
    const depth = DEPTH.ui - 40;
    // La ventana, en (x, y) + 1 casilla (CreateWindowFromRect), y el dibujo en su centro: (x·8 + 40, y·8 + 40).
    this.framedPicture = [
      new GbaWindow(this, { left: picture.left + 1, top: picture.top + 1, width: 8, height: 8 }, { depth }),
      this.add.image(picture.left * 8 + 40, picture.top * 8 + 40, key, 0).setScrollFactor(0).setDepth(depth + 1),
    ];
  }

  /** CloseMuseumFossilPic. */
  async hideFramedPicture(): Promise<void> {
    for (const o of this.framedPicture) o.destroy();
    this.framedPicture = [];
  }

  /** Espera a que se pulse A o B (waitbuttonpress). */
  waitForButton(): Promise<void> {
    // ScrCmd_waitbuttonpress: A o B. Sin cuadro de texto en pantalla (tras braillemessage), sin flecha.
    if (this.dialog && !this.dialog.isActive) return this.waitAOrB();
    return this.dialog ? this.dialog.waitForButton() : Promise.resolve();
  }

  /** Pide una opción de un menú; −1 si se cancela. */
  async choose(prompt: string, options: readonly string[], settings?: Parameters<DialogBox['choose']>[2]): Promise<number> {
    const index = this.dialog ? await this.dialog.choose(prompt, options, settings) : 0;
    // Con pregunta propia (elegir inicial…) el cuadro se cierra; si era un menú sobre un mensaje, lo cierra el script.
    if (prompt) this.dialog?.close();
    return index;
  }

  /** Pide una línea de una lista larga; −1 si se cancela. */
  chooseFromList(request: ListRequest): Promise<number> {
    return this.dialog ? this.dialog.chooseFromList(request) : Promise.resolve(-1);
  }

  /** Pide una cantidad; 0 si se cancela. */
  chooseQuantity(request: QuantityRequest): Promise<number> {
    return this.dialog ? this.dialog.chooseQuantity(request) : Promise.resolve(0);
  }

  /** Mapa de Hoenn (mapas de pared, field_region_map.c). */
  async showRegionMap(view: RegionMapView, fly?: FlyMapRequest['destinations']): Promise<number> {
    return this.runRegionMap(view, null, fly);
  }

  /** Mapa de Vuelo (CB2_OpenFlyMap de region_map.c): índice del destino elegido o -1. */
  async chooseFlyDestination(request: FlyMapRequest): Promise<number> {
    return this.runRegionMap(request.view, request.destinations);
  }

  /**
   * Mapa de la región del original: el mapa, el icono del jugador que parpadea, el cursor pequeño (que se mueve
   * casilla a casilla por la rejilla de 28×15 y cuyo nombre de zona sale en la ventana 17,17 de 12×2) y:
   * - en el de pared, el título HOENN (22,1 de 7×2); A o B cierran;
   * - en el de Vuelo, los destinos (verde si se ha estado, gris si no; el del cursor parpadea) y "¿Adónde volar?"
   *   (1,18 de 14×2); A sobre un destino visitado lo elige y B cancela.
   */
  private async runRegionMap(view: RegionMapView, fly: FlyMapRequest['destinations'] | null, rider?: FlyMapRequest['destinations']): Promise<number> {
    const { data, position, gender } = view;
    // Una textura por mapa: en Kanto hay cuatro.
    const mapKey = `ui:region_map:${data.image}`;
    const iconKey = `ui:region_map_${gender}`;
    await this.loadOnce(() => {
      if (!this.textures.exists(mapKey)) this.load.image(mapKey, data.image);
      if (!this.textures.exists(iconKey)) this.load.image(iconKey, data.playerIcons[gender]);
      if (!this.textures.exists('fly_map:cursor')) this.load.spritesheet('fly_map:cursor', 'fly_map/cursor_small.png', { frameWidth: 16, frameHeight: 16 });
      for (const k of ['can_8x8', 'can_16x8', 'can_8x16', 'cant_8x8', 'cant_16x8', 'cant_8x16'])
        if (fly && !this.textures.exists(`fly_map:${k}`)) this.load.image(`fly_map:${k}`, `fly_map/${k}.png`);
    });
    this.dialog?.close();
    const depth = DEPTH.ui + 40;
    const cell = data.cellSize;
    const objects: { destroy(): void }[] = [this.add.image(0, 0, mapKey).setOrigin(0).setScrollFactor(0).setDepth(depth)];
    const sections = Object.values(data.sections);
    const sectionAt = (x: number, y: number): RegionMapView['data']['sections'][string] | undefined =>
      sections.find((sec) => x >= sec.x && x < sec.x + sec.width && y >= sec.y && y < sec.y + sec.height);
    // Destinos de Vuelo (CreateFlyDestIcons): forma según el tamaño de la zona.
    const flyIcons: { sprite: Phaser.GameObjects.Image; section: string }[] = [];
    if (fly) {
      for (const d of fly) {
        const sec = data.sections[d.section];
        if (!sec) continue;
        const shape = sec.width === 2 ? '16x8' : sec.height === 2 ? '8x16' : '8x8';
        const img = this.add.image((data.origin.x + sec.x) * cell, (data.origin.y + sec.y) * cell, `fly_map:${d.visited ? 'can' : 'cant'}_${shape}`).setOrigin(0).setScrollFactor(0).setDepth(depth + 1);
        objects.push(img);
        if (d.visited) flyIcons.push({ sprite: img, section: d.section });
      }
    }
    if (position) {
      const icon = this.add
        .image((data.origin.x + position.cellX) * cell - 4, (data.origin.y + position.cellY) * cell - 4, iconKey)
        .setOrigin(0)
        .setScrollFactor(0)
        .setDepth(depth + 2);
      this.tweens.add({ targets: icon, alpha: 0.2, duration: 300, yoyo: true, repeat: -1 });
      objects.push(icon);
    }
    let cx = position?.cellX ?? 0;
    let cy = position?.cellY ?? 0;
    const cursor = this.add.sprite(0, 0, 'fly_map:cursor', 0).setScrollFactor(0).setDepth(depth + 3);
    objects.push(cursor);
    let blink = 0;
    const blinker = this.time.addEvent({
      delay: 1000 / 60,
      loop: true,
      callback: () => {
        blink = (blink + 1) % 40;
        cursor.setFrame(blink < 20 ? 0 : 1);
        const here = sectionAt(cx, cy)?.id;
        for (const f of flyIcons) f.sprite.setVisible(f.section !== here || blink % 34 < 17);
      },
    });
    objects.push({ destroy: () => blinker.remove(false) });
    objects.push(new GbaWindow(this, { left: 17, top: 17, width: 12, height: 2 }, { depth: depth + 4 }));
    let regionTitle: GbaText | null = null;
    if (fly) {
      objects.push(new GbaWindow(this, { left: 1, top: 18, width: 14, height: 2 }, { depth: depth + 4 }));
      objects.push(new GbaText(this, 8, 18 * 8 + 1, tr('gText_FlyToWhere'), { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 5));
    } else {
      // El nombre de la región lo dan los datos del mapa (title).
      const title = regionTitle = new GbaText(this, 0, 8 + 1, view.data.title ? tr(view.data.title) : '', { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 5);
      title.setX(22 * 8 + Math.floor((0x38 - title.width) / 2));
      objects.push(new GbaWindow(this, { left: 22, top: 1, width: 7, height: 2 }, { depth: depth + 4 }), title);
    }
    let nameText: GbaText | null = null;
    objects.push({ destroy: () => nameText?.destroy() });
    /** Con OW_FLAG_POKE_RIDER, el título dice que R vuela a la ciudad del cursor (PrintTitleWindowText). */
    const flight = (): number => (rider ?? []).findIndex((d) => d.visited && d.section === sectionAt(cx, cy)?.id);
    let riding: GbaText | null = null;
    objects.push({ destroy: () => riding?.destroy() });
    const place = (): void => {
      cursor.setPosition((data.origin.x + cx) * cell + 4, (data.origin.y + cy) * cell + 4);
      nameText?.destroy();
      nameText = new GbaText(this, 17 * 8, 17 * 8 + 1, sectionAt(cx, cy)?.name ?? '', { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 5);
      riding?.destroy();
      riding = null;
      const canFly = flight() >= 0;
      regionTitle?.setVisible(!canFly);
      if (canFly) {
        riding = new GbaText(this, 0, 8 + 1, tr('field_region_map.FlyPromptText'), { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 5);
        riding.setX(22 * 8 + Math.floor((0x38 - riding.width) / 2));
      }
    };
    place();
    const leaveHelp = enterHelp(this, { owns: (button) => button === 'r' && flight() >= 0 });
    const result = await new Promise<number>((resolve) => {
      if (!this.dialog) return resolve(-1);
      this.dialog.capture = (button) => {
        if (button === 'up' && cy > 0) cy--;
        else if (button === 'down' && cy < 14) cy++;
        else if (button === 'left' && cx > 0) cx--;
        else if (button === 'right' && cx < 27) cx++;
        else if (button === 'r' && flight() >= 0) return resolve(flight()), true;
        else if (button === 'b' || (button === 'a' && !fly)) resolve(-1);
        else if (button === 'a' && fly) {
          const here = sectionAt(cx, cy)?.id;
          const index = fly.findIndex((d) => d.section === here && d.visited);
          if (index >= 0) resolve(index);
          return true;
        } else return true;
        place();
        return true;
      };
    });
    leaveHelp();
    if (this.dialog) this.dialog.capture = null;
    for (const o of objects) o.destroy();
    return result;
  }

  /** El POKéNAV lo muestra la UI externa (panel web). */
  async openPokenav(): Promise<void> {}

  /** Enseña las fichas del Casino; `null`, las quita. */
  async showCoins(amount: number | null): Promise<void> {
    this.dialog?.showCoins(amount);
  }

  private dexNav: DexNavWindow | null = null;
  /** Lo que se ve al buscar con el DexNav. */
  async showDexNavSearch(view: DexNavSearchView | null): Promise<void> {
    this.dexNav ??= new DexNavWindow(this, (q) => this.loadOnce(q), () => this.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog | undefined, () => (this.player ? this.tileOf(this.player).y : 0));
    await this.dexNav.show(view);
  }

  /** Enseña el polvo de bayas; `null`, lo quita. */
  async showBerryPowder(amount: number | null): Promise<void> {
    this.dialog?.showBerryPowder(amount);
  }

  /** Enseña los ahorros; `null`, los quita. */
  async showSavings(view: { readonly saved: number; readonly held: number } | null): Promise<void> {
    this.dialog?.showSavings(view);
  }

  /** Pide una cantidad grande; 0 si se cancela. */
  async chooseAmount(max: number): Promise<number> {
    return this.dialog?.chooseAmount(max) ?? 0;
  }

  /** Enseña el dinero; `null`, lo quita. */
  async showMoney(amount: number | null): Promise<void> {
    this.dialog?.showMoney(amount);
  }

  /** Enseña los Puntos de Batalla. */
  async showBattlePoints(points: number): Promise<void> {
    this.dialog?.showBattlePoints(points);
  }

  /** Quita los Puntos de Batalla. */
  async closeBattlePoints(): Promise<void> {
    this.dialog?.showBattlePoints(null);
  }

  /** SetCameraPanning: la cámara se desplaza esos píxeles respecto al jugador. */
  async setCameraPanning(x: number, y: number): Promise<void> {
    const cam = this.cameras.main;
    if (this.player) cam.startFollow(this.player, true, 1, 1, -x, CHARACTER_FRAME.height / 2 - TILE_SIZE / 2 - y);
  }

  /** La ficha para olvidar un movimiento (como menú encima del mapa). */
  chooseMoveToForget(request: ForgetMoveRequest): Promise<number> {
    return chooseMoveToForget(this.game, request);
  }

  /** La pantalla de recordar movimientos. */
  runMoveRelearner(view: MoveRelearnerView, onChoose: MoveRelearnerChoice): Promise<void> {
    return runMoveRelearner(this.game, view, onChoose);
  }

  /** Elegir la mitad del equipo (combates con pareja). */
  chooseHalfParty(max: number): Promise<number[] | null> {
    return openMenu(this.game, { kind: 'chooseHalfParty', max });
  }

  /** Leer una carta. */
  readMail(view: MailView): Promise<void> {
    return readMail(this.game, view);
  }

  /**
   * Teleférico (cable_car.c): fundido, las montañas y la cabina cruzando la pantalla en diagonal durante 570 fotogramas
   * (subiendo hacia arriba a la izquierda, bajando al revés), y fundido de salida.
   */
  private async fadeCamera(way: 'in' | 'out', ms: number, white = false): Promise<void> {
    const camera = this.cameras.main;
    const c = white ? 255 : 0;
    await new Promise<void>((resolve) => {
      camera.once(way === 'in' ? Phaser.Cameras.Scene2D.Events.FADE_IN_COMPLETE : Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => resolve());
      if (way === 'in') camera.fadeIn(ms, c, c, c);
      else camera.fadeOut(ms, c, c, c);
    });
  }

  /**
   * La vista previa de un sitio (map_preview_screen.c): su dibujo con el nombre arriba a la izquierda, un rato o hasta B. Las de
   * los sitios al aire libre se funden con el mapa; las de las cuevas entran y salen por blanco; las demás, por negro.
   * `fade` son los fotogramas que tardan en entrar y en irse; sin él, 280 ms cada cosa.
   */
  async showMapPreview(view: { readonly image: string; readonly name: string | null; readonly style: 'fade_in' | 'cave' | 'basic'; readonly frames: number; readonly fade?: { readonly in: number; readonly out: number } }): Promise<void> {
    const key = `map_preview:${view.image}`;
    await this.loadOnce(() => {
      if (!this.textures.exists(key)) this.load.image(key, view.image);
    }).catch(() => undefined);
    if (!this.textures.exists(key)) return void (await this.fadeCamera('in', 250));
    const depth = DEPTH.ui + 60;
    const root = this.add.container(0, 0, [this.add.image(0, 0, key).setOrigin(0)]).setScrollFactor(0).setDepth(depth);
    if (view.name) {
      const width = measureText('normal', view.name);
      const box = width > 104 ? 177 : 104;
      root.add(this.add.rectangle(0, 0, width > 104 ? 176 : 104, 16, 0xffffff).setOrigin(0));
      root.add(new GbaText(this, Math.floor((box - width) / 2), 2, view.name, { colors: TEXT_COLORS.red }));
    }
    const white = view.style === 'cave';
    // Lo que tarda en aparecer y en irse: lo que diga el sitio o lo de siempre.
    const [enter, leave] = view.fade ? [view.fade.in * FRAME_MS, view.fade.out * FRAME_MS] : [280, 280];
    await this.fadeCamera('in', enter, white);
    // JOY_NEW(B_BUTTON) la salta.
    await new Promise<void>((resolve) => {
      const dialog = this.dialog;
      const before = dialog?.capture ?? null;
      const end = (): void => {
        if (dialog) dialog.capture = before;
        timer.remove();
        resolve();
      };
      const timer = this.time.delayedCall(view.frames * FRAME_MS, end);
      if (dialog) dialog.capture = (button) => {
        if (button === 'b') end();
        return true;
      };
    });
    if (view.style === 'fade_in') {
      // Un paso de mezcla cada tres fotogramas y otro de quitar: 48 en total.
      await new Promise<void>((resolve) => void this.tweens.add({ targets: root, alpha: 0, duration: 48 * FRAME_MS, onComplete: () => resolve() }));
      root.destroy();
    } else {
      await this.fadeCamera('out', leave, white);
      root.destroy();
      await this.fadeCamera('in', 280, white);
    }
  }

  /** Un barco rápido cruza el mar (seagallop.c): 140 fotogramas y el fundido, entre dos franjas negras. */
  async playFerry(view: { readonly eastbound: boolean; readonly sound: string }): Promise<void> {
    const leaveHelp = enterHelp(this, { place: () => null });
    const water = `ferry/water_${view.eastbound ? 'eb' : 'wb'}.png`;
    await this.loadOnce(() => {
      if (!this.textures.exists(water)) this.load.image(water, water);
      if (!this.textures.exists('ferry:boat')) this.load.image('ferry:boat', 'ferry/ferry_sprite.png');
      if (!this.textures.exists('ferry:wake')) this.load.spritesheet('ferry:wake', 'ferry/wake.png', { frameWidth: 32, frameHeight: 32 });
    }).catch(() => undefined);
    const depth = DEPTH.ui + 60;
    const sea = this.add.tileSprite(0, 0, 240, 160, water).setOrigin(0);
    const wakes = this.add.container(0, 0);
    const boat = this.add.image(view.eastbound ? 0 : 240, 92, 'ferry:boat').setFlipX(view.eastbound);
    const bars = [0, 136].map((y) => this.add.rectangle(0, y, 240, 24, 0).setOrigin(0));
    const root = this.add.container(0, 0, [sea, wakes, boat, ...bars]).setScrollFactor(0).setDepth(depth);
    this.audio()?.playSound(view.sound);
    void this.fadeCamera('in', 280);
    const start = boat.x;
    const speed = view.eastbound ? 3 : -3;
    let left: Promise<void> | null = null;
    const next = this.frameClock();
    for (let n = 0, out = false; !out; ) {
      const steps = await next();
      for (let k = 0; k < steps; k++, n++) {
        sea.tilePositionX += view.eastbound ? 6 : -6;
        boat.x = start + speed * (n + 1);
        if (n % 5 === 0 && Math.abs(boat.x - start) < 300) {
          const wake = this.add.image(boat.x, 92, 'ferry:wake', 0).setFlipX(view.eastbound);
          wakes.add(wake);
          this.time.delayedCall(20 * FRAME_MS, () => wake.active && wake.setFrame(1));
          this.time.delayedCall(40 * FRAME_MS, () => wake.active && wake.setFrame(2));
          this.time.delayedCall(55 * FRAME_MS, () => wake.active && wake.destroy());
        }
        if (n === 140) left = this.fadeCamera('out', 280).then(() => void (out = true));
      }
      if (n > 400) break;
    }
    await left;
    leaveHelp();
    root.destroy();
  }

  /** Task_SSAnneRun: el barco se va un píxel cada cinco fotogramas, con su estela detrás y una nube de humo cada 70. */
  async playShipDeparture(localId: number): Promise<void> {
    const ship = this.mapObjects.get(localId);
    if (!ship) return;
    await this.loadOnce(() => {
      if (!this.textures.exists('ferry:ship_wake')) this.load.spritesheet('ferry:ship_wake', 'ferry/ship_wake.png', { frameWidth: 16, frameHeight: 32 });
      if (!this.textures.exists('ferry:ship_smoke')) this.load.spritesheet('ferry:ship_smoke', 'ferry/ship_smoke.png', { frameWidth: 16, frameHeight: 16 });
    }).catch(() => undefined);
    const camera = this.cameras.main;
    const start = ship.x;
    const wake = this.add.image(0, camera.scrollY + 109, 'ferry:ship_wake', 0).setDepth(ship.depth + 1);
    const next = this.frameClock();
    for (let n = 0; ; ) {
      const steps = await next();
      for (let k = 0; k < steps; k++) {
        n++;
        ship.x = start - Math.floor(n / 5);
        wake.setX(ship.x + 80 + Math.min(22, Math.floor(n / 6))).setFrame(Math.floor(n / 12) % 2);
        if (n % 70 === 0 && ship.x + 49 - camera.scrollX >= -32) {
          const smoke = this.add.image(ship.x + 49, camera.scrollY + 78, 'ferry:ship_smoke', 0).setDepth(ship.depth + 2);
          this.tweens.add({ targets: smoke, x: smoke.x + 20, duration: 80 * FRAME_MS, onComplete: () => smoke.destroy() });
          for (const [frame, at] of [[1, 10], [2, 30], [3, 50]] as const) this.time.delayedCall(at * FRAME_MS, () => smoke.active && smoke.setFrame(frame));
        }
      }
      if (ship.x - camera.scrollX < -120) break;
    }
    wake.destroy();
  }

  /** El viaje en teleférico, de subida o de bajada. */
  async playCableCar(down: boolean): Promise<void> {
    const camera = this.cameras.main;
    await new Promise<void>((resolve) => {
      camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => resolve());
      camera.fadeOut(250, 0, 0, 0);
    });
    // El jugador dentro de la cabina (GameConfig.playerGraphics) y los que pueden pasar por abajo.
    const app = this.registry.get(REGISTRY_KEYS.app) as GameApplication;
    const playerGfx = (await app.queries.gameConfig()).playerGraphics?.standing[app.session.player?.data.gender ?? 'male'] ?? '';
    const hikers = ['hiker', 'camper', 'picnicker'];
    await this.loadCharacters([playerGfx, ...hikers]);
    await this.loadOnce(() => {
      if (!this.textures.exists('cable_car:tiles')) this.load.image('cable_car:tiles', 'cable_car/tiles.png');
      for (const name of ['car', 'door', 'cable']) if (!this.textures.exists(`cable_car:${name}`)) this.load.image(`cable_car:${name}`, `cable_car/${name}.png`);
      if (!this.cache.json.exists('cable_car:tilemaps')) this.load.json('cable_car:tilemaps', 'cable_car/tilemaps.json');
    }).catch(() => undefined);
    // Por encima del mapa (incluida su capa de arriba, DEPTH.overhead) y por debajo de los diálogos.
    const depth = DEPTH.ui - 20;
    const tilemaps = this.cache.json.get('cable_car:tilemaps') as CableCarTilemaps | undefined;
    const background = tilemaps && this.textures.exists('cable_car:tiles')
      ? new CableCarBackground(this, tilemaps, { texture: 'cable_car:tiles', tilesPerRow: tilemaps.tilesPerRow, rowsPerPalette: tilemaps.rowsPerPalette }, down, depth)
      : null;
    // Los sprites van entre los árboles y el suelo (prioridad 2): depth + 3.
    const random = Math.random();
    const hiker = hikers[Math.floor(random * 0x10000) % hikers.length] ?? null;
    const sprites = new CableCarSprites(this, {
      car: 'cable_car:car',
      door: 'cable_car:door',
      cable: 'cable_car:cable',
      player: this.textures.exists(charTexture(playerGfx)) ? charTexture(playerGfx) : null,
      hiker: hiker && this.textures.exists(charTexture(hiker)) ? charTexture(hiker) : null,
    }, down, depth + 3, () => random);
    camera.fadeIn(250, 0, 0, 0);
    // Un paso por fotograma, como Task_CableCar y Task_AnimateBgGoing* (timer hasta 570).
    const nextFrames = this.frameClock();
    for (let timer = 0; timer < CABLE_CAR_FRAMES; ) {
      const n = await nextFrames();
      for (let k = 0; k < n && timer < CABLE_CAR_FRAMES; k++) {
        timer++;
        background?.step(timer);
        sprites.step(timer);
      }
      sprites.update(n * FRAME_MS);
    }
    await new Promise<void>((resolve) => {
      camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => resolve());
      camera.fadeOut(250, 0, 0, 0);
    });
    background?.destroy();
    sprites.destroy();
  }

  /**
   * DoDomeConfetti (hall_of_fame.c, Task_DoDomeConfetti): durante 180 fotogramas, un confeti cada 3 en una x al azar
   * arriba de la pantalla; cae uno por fotograma (1/4 de ellos, dos) meciéndose con el seno y desaparece a los 110.
   * No espera: el script sigue mientras cae.
   */
  async playDomeConfetti(): Promise<void> {
    const key = 'hall_of_fame:data';
    if (!this.cache.json.exists(key)) await this.loadOnce(() => this.load.json(key, '../data/hall_of_fame.json')).catch(() => undefined);
    const data = this.cache.json.get(key) as { readonly confetti?: { readonly sheet: string; readonly frames: number } } | undefined;
    const sheet = data?.confetti;
    if (!sheet) return;
    const tex = `img:${sheet.sheet}`;
    if (!this.textures.exists(tex)) await this.loadOnce(() => this.load.spritesheet(tex, sheet.sheet, { frameWidth: 8, frameHeight: 8 })).catch(() => undefined);
    if (!this.textures.exists(tex)) return;
    const live: { s: Phaser.GameObjects.Image; x: number; y: number; dy: number; extra: number; sine: number }[] = [];
    let timer = 180;
    const tick = (): void => {
      if (timer > 0 && timer % 3 === 0 && live.length < 64) {
        const x = Math.floor(Math.random() * 240);
        const y = -Math.floor(Math.random() * 8);
        const s = this.add.image(x, y, tex, Math.floor(Math.random() * sheet.frames)).setScrollFactor(0).setDepth(DEPTH.ui - 1);
        live.push({ s, x, y, dy: 0, extra: Math.random() * 4 < 1 ? 1 : 0, sine: 0 });
      }
      if (timer > 0) timer--;
      for (const c of [...live]) {
        if (c.dy > 110) {
          c.s.destroy();
          live.splice(live.indexOf(c), 1);
          continue;
        }
        c.dy += 1 + c.extra;
        const amp = (Math.floor(Math.random() * 4) + 8) * Math.sin((c.sine / 256) * Math.PI * 2);
        c.sine = (c.sine + 4) & 0xff;
        c.s.setPosition(c.x + amp, c.y + c.dy);
      }
      if (timer === 0 && live.length === 0) this.time.removeEvent(event);
    };
    const event = this.time.addEvent({ delay: 1000 / 60, loop: true, callback: tick });
  }

  /** Task_ShakeCamera (field_specials.c): cada `delay` fotogramas la cámara pasa al otro lado, `shakes` veces. */
  async shakeCamera(shake: { readonly vertical: number; readonly horizontal: number; readonly shakes: number; readonly delay: number }): Promise<void> {
    const camera = this.cameras.main;
    // Tiembla alrededor del encuadre que hubiera (la vista desplazada tras RemoveCameraObject, por ejemplo).
    const base = { x: camera.followOffset.x, y: camera.followOffset.y };
    let h = shake.horizontal;
    let v = shake.vertical;
    for (let i = 0; i < shake.shakes; i++) {
      h = -h;
      v = -v;
      camera.setFollowOffset(base.x - h, base.y - v);
      await new Promise<void>((resolve) => this.time.delayedCall((shake.delay * 1000) / 60, () => resolve()));
    }
    camera.setFollowOffset(base.x, base.y);
  }

  /**
   * Efecto de campo animado en una casilla (field_effects/index.json): invisible durante `delayFrames`, luego su
   * animación (cada fotograma con su duración) y desaparece. La promesa se cumple al aparecer.
   */
  async playFieldEffect(name: string, at: { readonly x: number; readonly y: number }, delayFrames: number, options: { readonly flipX?: boolean; /** Píxeles por debajo del centro de la casilla. */ readonly dy?: number } = {}): Promise<void> {
    const info = (await this.fieldEffectSheets())?.[name];
    if (!info) return;
    const key = `field_effect:${name}`;
    if (!this.textures.exists(key)) await this.loadOnce(() => this.load.spritesheet(key, info.sheet, { frameWidth: info.frameWidth, frameHeight: info.frameHeight })).catch(() => undefined);
    if (!this.textures.exists(key)) return;
    await this.wait(delayFrames * FRAME_MS);
    // En el centro de la casilla (SetSpritePosToOffsetMapCoords(…, 8, 8)), por delante de quien la pisa.
    const sprite = this.add.sprite(at.x * TILE_SIZE + TILE_SIZE / 2, at.y * TILE_SIZE + TILE_SIZE / 2 + (options.dy ?? 0), key, 0).setDepth(DEPTH.actors + (at.y + 1) * TILE_SIZE + 1).setFlipX(options.flipX === true);
    void (async () => {
      for (let f = 0; f < info.durations.length; f++) {
        sprite.setFrame(f);
        await this.wait((info.durations[f] ?? 1) * FRAME_MS);
      }
      sprite.destroy();
    })();
  }

  /** El índice de efectos de campo (field_effects/index.json). */
  private async fieldEffectSheets(): Promise<Readonly<Record<string, FieldEffectSheet>> | undefined> {
    if (!this.cache.json.exists('field_effects')) await this.loadOnce(() => this.load.json('field_effects', 'field_effects/index.json')).catch(() => undefined);
    return this.cache.json.get('field_effects') as Readonly<Record<string, FieldEffectSheet>> | undefined;
  }

  /** PlayerDescendMirageTower: el objeto baja píxeles por fotograma hasta la altura del jugador. */
  async descendObject(target: number, pixelsPerFrame: number): Promise<void> {
    const actor = this.mapObjects.get(target);
    const player = this.player;
    if (!actor || !player) return;
    const nextFrames = this.frameClock();
    while (actor.y < player.y) actor.y = Math.min(player.y, actor.y + pixelsPerFrame * (await nextFrames()));
  }

  /**
   * Reloj de fotogramas para las animaciones por fotograma del original: espera al siguiente y dice cuántos
   * fotogramas de 1/60 s han pasado de verdad (un temporizador tarda algo más de 16 ms y la animación se alargaría).
   */
  private frameClock(): () => Promise<number> {
    let last = this.time.now;
    return async () => {
      await this.wait(FRAME_MS);
      const frames = Math.max(1, Math.round((this.time.now - last) / FRAME_MS));
      last += frames * FRAME_MS;
      return frames;
    };
  }

  /**
   * Task_FossilFallAndSink: un sprite suelto cae por la pantalla y, al llegar abajo, se borra píxel a píxel en orden
   * aleatorio. Las coordenadas son de la pantalla (la cámara), con la x en el borde izquierdo y la y en el centro.
   */
  async playFallingSprite(sprite: FallingSprite): Promise<void> {
    const info = this.props?.[sprite.graphic];
    const key = propTexture(sprite.graphic);
    if (!info) return;
    if (!this.textures.exists(key)) {
      await this.loadOnce(() => this.load.spritesheet(key, info.sprite, { frameWidth: info.frameWidth, frameHeight: info.frameHeight })).catch(() => undefined);
      if (!this.textures.exists(key)) return;
    }
    // Copia en un lienzo para poder borrarle píxeles.
    const canvasKey = `${key}:falling`;
    if (this.textures.exists(canvasKey)) this.textures.remove(canvasKey);
    const canvas = this.textures.createCanvas(canvasKey, info.frameWidth, info.frameHeight);
    if (!canvas) return;
    const frame = this.textures.getFrame(key, 0);
    canvas.drawFrame(key, frame.name, 0, 0);
    const view = this.cameras.main.worldView;
    const image = this.add.image(view.x + sprite.x, view.y + sprite.fromY, canvasKey).setOrigin(0, 0.5).setDepth(10_000);
    const nextFrames = this.frameClock();
    let y = sprite.fromY;
    while (y < sprite.toY) {
      y = Math.min(sprite.toY, y + sprite.pixelsPerFrame * (await nextFrames()));
      image.setPosition(this.cameras.main.worldView.x + sprite.x, this.cameras.main.worldView.y + y);
    }
    // Orden aleatorio de los píxeles (Shuffle de disintegrateRand).
    const total = Math.min(sprite.disintegratePixels, info.frameWidth * info.frameHeight);
    const order = Array.from({ length: total }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j] as number, order[i] as number];
    }
    const ctx = canvas.getContext();
    for (let i = 0, frames = 1; i < order.length; frames = await nextFrames()) {
      for (let k = 0; k < sprite.disintegratePerFrame * frames && i < order.length; k++, i++) {
        const p = order[i] as number;
        ctx.clearRect(p % info.frameWidth, Math.floor(p / info.frameWidth), 1, 1);
      }
      canvas.refresh();
    }
    image.destroy();
    this.textures.remove(canvasKey);
  }

  /** Pide un texto con el teclado de nombres. */
  askText(prompt: string, options: { readonly initial: string; readonly maxLength: number; readonly naming?: NamingRequest }): Promise<string> {
    return this.dialog ? this.dialog.askText(prompt, options.initial, options.maxLength, options.naming) : Promise.resolve(options.initial);
  }

  /**
   * FldEff_PokecenterHeal (field_effect.c), fotograma a fotograma: PokeballGlowEffect_PlaceBalls pone una bola cada 25
   * (sPokeballCoordOffsets, dos columnas), 32 después suena la sintonía, aparece el monitor (parpadea 8 veces de 16
   * fotogramas) y las bolas brillan (Flash1: tres vueltas de 4 fases de 8 fotogramas, con un desfase por color; Flash2:
   * una vuelta igual para todos); 30 fotogramas después se quitan. La hoja de la bola trae las 9 paletas. Los monitores
   * de FldEff_HallOfFameRecord (modo 'blink') aparecen y desaparecen cada 16 fotogramas durante 128 desde ese momento; el del Salón
   * de Kanto pasa sus dibujos (modo 'sequence') y el de su Centro Pokémon brilla con las bolas (`glows`: usa su paleta).
   */
  async playHealMachine(count: number, machine: BallMachine, hooks: { ball(): void; fanfare(): void }): Promise<void> {
    const ballKey = 'fx:pokeball_glow';
    const monitorKey = (image: string): string => `fx:${image}`;
    await this.loadOnce(() => {
      if (!this.textures.exists(ballKey)) this.load.spritesheet(ballKey, 'field_effects/pokeball_glow.png', { frameWidth: 8, frameHeight: 8 });
      for (const m of machine.monitors) {
        if (!this.textures.exists(monitorKey(m.image))) this.load.spritesheet(monitorKey(m.image), m.image, { frameWidth: m.frameWidth, frameHeight: m.frameHeight });
      }
    });
    if (!this.textures.exists(ballKey)) {
      hooks.fanfare();
      return;
    }
    // Las que se miden desde la máquina de este mapa se quedan en él; las demás, fijas en la pantalla.
    const place = machine.places ? machine.places[String(this.shownMap?.id ?? '')] : ([0, 0] as const);
    if (!place) {
      hooks.fanfare();
      return;
    }
    const [scroll, pace] = [machine.places ? 1 : 0, machine.pace ?? 25];
    const OFFSETS = machine.offsets ?? [[0, 0], [6, 0], [0, 4], [6, 4], [0, 8], [6, 8]];
    // La máquina del mapa puede estar pintada con lo que tapa al jugador: entonces van por encima.
    const depth = DEPTH.overhead + (machine.places ? 1 : -1);
    const balls: Phaser.GameObjects.Image[] = [];
    const monitors = machine.monitors
      .filter((m) => this.textures.exists(monitorKey(m.image)))
      .map((m) => {
        // Cada uno, desde su propio sitio en este mapa o, si no lo tiene, desde el de la máquina.
        const [x, y] = m.places?.[String(this.shownMap?.id ?? '')] ?? place;
        return { ...m, sprite: this.add.image(x + m.x, y + m.y, monitorKey(m.image), 0).setScrollFactor(scroll).setDepth(depth).setVisible(false) };
      });
    // Lo que dura cada uno desde que se encienden.
    const lasts = (m: BallMachine['monitors'][number]): number => (m.mode === 'sequence' ? (m.frames?.length ?? 0) * (m.hold ?? 8) : 128);
    const monitorsLast = Math.max(0, ...monitors.map(lasts));
    // En qué fase del brillo están las bolas (0: sin brillar).
    let glow = 0;
    let state = 0;
    let timer = 0;
    let counter = 0;
    let laps = 0;
    let left = Math.max(1, count);
    let monitorFrame = -1;
    const frameMs = 1000 / 60;
    await new Promise<void>((resolve) => {
      let acc = 0;
      const step = (): boolean => {
        // Los monitores (sAnim_Flicker del Centro Pokémon; SpriteCB_HallOfFameMonitor) van por su cuenta desde que se activan.
        if (monitorFrame >= 0) {
          for (const m of monitors) {
            const drawing = m.mode === 'sequence' ? m.frames?.[Math.floor(monitorFrame / (m.hold ?? 8))] ?? 0 : Math.floor(monitorFrame / 16) % 2;
            if (m.mode === 'blink') m.sprite.setVisible(drawing === 0);
            else m.sprite.setVisible(monitorFrame < lasts(m)).setFrame(m.glows ? drawing * GLOW_PHASES + glow : drawing);
          }
          if (++monitorFrame >= monitorsLast) {
            for (const m of monitors) m.sprite.destroy();
            monitorFrame = -2;
          }
        }
        switch (state) {
          case 0: // PlaceBalls
            if (timer === 0 || --timer === 0) {
              timer = pace;
              const [dx, dy] = OFFSETS[counter] ?? [0, 0];
              balls.push(this.add.image(place[0] + machine.firstBall[0] + dx, place[1] + machine.firstBall[1] + dy, ballKey, 0).setScrollFactor(scroll).setDepth(depth));
              counter++;
              left--;
              hooks.ball();
            }
            if (left === 0) {
              timer = 32;
              state = 1;
            }
            break;
          case 1: // TryPlaySe
            if (--timer === 0) {
              state = 2;
              timer = 8;
              counter = 0;
              laps = 0;
              hooks.fanfare();
              monitorFrame = 0;
            }
            break;
          case 2: // Flash1
            if (--timer === 0) {
              timer = 8;
              counter = (counter + 1) & 3;
              if (counter === 0) laps++;
            }
            glow = 1 + counter;
            for (const b of balls) b.setFrame(glow);
            if (laps > 2) {
              state = 3;
              timer = 8;
              counter = 0;
            }
            break;
          case 3: // Flash2
            if (--timer === 0) {
              timer = 8;
              counter = (counter + 1) & 3;
              if (counter === 3) {
                state = 4;
                timer = 30;
              }
            }
            glow = 5 + counter;
            for (const b of balls) b.setFrame(glow);
            break;
          case 4: // WaitAfterFlash
            if (--timer === 0) {
              for (const b of balls) b.destroy();
              return true;
            }
            break;
        }
        return false;
      };
      const onUpdate = (_t: number, delta: number): void => {
        acc += delta;
        while (acc >= frameMs) {
          acc -= frameMs;
          if (step()) {
            this.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
            // El monitor termina su parpadeo solo.
            if (monitorFrame >= 0) this.time.delayedCall((monitorsLast - monitorFrame) * frameMs, () => monitors.forEach((m) => m.sprite.destroy()));
            resolve();
            return;
          }
        }
      };
      this.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    });
  }

  /**
   * SpriteCB_UnderwaterSurfBlob (field_effect_helpers.c): bajo el agua el jugador sube y baja 1 px cada 4 fotogramas y
   * cambia de sentido cada 16 (el y2 del sprite; aquí, moviendo su origen para no tocar los pasos).
   */
  private underwaterBobAcc = 0;
  /** El vaivén del jugador bajo el agua. */
  private updateUnderwaterBob(delta: number): void {
    if (!this.player) return;
    if (!this.underwater) {
      if (this.underwaterBob.y !== 0) {
        this.underwaterBob.y = 0;
        this.player.setOrigin(0.5, 1);
      }
      return;
    }
    this.underwaterBobAcc += delta;
    const frameMs = 1000 / 60;
    while (this.underwaterBobAcc >= frameMs) {
      this.underwaterBobAcc -= frameMs;
      const b = this.underwaterBob;
      if ((b.timer++ & 3) === 0) b.y += b.step;
      if ((b.timer & 15) === 0) b.step = -b.step;
    }
    this.player.setOrigin(0.5, 1 - this.underwaterBob.y / this.player.height);
  }

  /** El clima del mapa (para los que quitan las sombras: niebla diagonal y burbujas bajo el agua). */
  private weatherName = 'none';
  /** La hierba que se mueve al pisarla. */
  private readonly grass = new GrassFx(
    this,
    () => this.cache.json.get('field_effects') as Readonly<Record<string, FieldEffectSheet>> | undefined,
    (tile) => this.shownBehavior(tile),
  );
  /** Los demás efectos del suelo. */
  private readonly ground: GroundFx = new GroundFx(
    this,
    {
      sheets: () => this.cache.json.get('field_effects') as Readonly<Record<string, FieldEffectSheet>> | undefined,
      behaviorAt: (tile) => this.shownBehavior(tile),
      tracksOf: (actor) => this.tracksOf(actor),
      reflects: (actor) => actor.getData('wild') !== true,
      playEffect: (name, at, dy) => void this.playFieldEffect(name, at, 0, { dy }),
      playSound: (id) => this.audio()?.playSound(id),
    },
    this.grass,
  );

  /** El comportamiento de una casilla tal como se ve ahora (la hierba segada ya no lo es). */
  private shownBehavior(tile: TilePositionData): TileBehavior {
    const map = this.shownMap;
    if (!map || tile.x < 0 || tile.y < 0 || tile.x >= map.data.width || tile.y >= map.data.height) return 'normal';
    const cut = this.cutTiles.get(`${tile.x},${tile.y}`);
    return (cut !== undefined ? map.data.metatiles?.[String(cut)]?.behavior : undefined) ?? map.data.tiles[tile.y * map.data.width + tile.x]?.behavior ?? 'normal';
  }

  /** FLDEFF_TREE_DISGUISE / FLDEFF_MOUNTAIN_DISGUISE: el dibujo que lo tapa, 16 píxeles por encima de sus pies. */
  private async putDisguise(actor: Actor, name: string): Promise<void> {
    const info = (await this.fieldEffectSheets())?.[name];
    const key = `field_effect:${name}`;
    if (!info) return;
    if (!this.textures.exists(key)) await this.loadOnce(() => this.load.spritesheet(key, info.sheet, { frameWidth: info.frameWidth, frameHeight: info.frameHeight })).catch(() => undefined);
    if (!actor.active || !this.textures.exists(key)) return;
    const cover = this.add.sprite(actor.x, actor.y - 16, key, 0).setDepth(actor.depth + 0.4);
    actor.setData('disguise', { cover, info });
    actor.once(Phaser.GameObjects.Events.DESTROY, () => cover.destroy());
  }

  /** StartRevealDisguise / UpdateRevealDisguise: cae y se ve quién había detrás. */
  private async dropDisguise(actor: Actor): Promise<void> {
    const disguise = actor.getData('disguise') as { cover: Phaser.GameObjects.Sprite; info: FieldEffectSheet } | undefined;
    if (!disguise) return;
    actor.setData('disguise', undefined);
    for (let f = 0; f < disguise.info.durations.length; f++) {
      disguise.cover.setFrame(f);
      await this.wait((disguise.info.durations[f] ?? 1) * FRAME_MS);
    }
    disguise.cover.destroy();
  }

  /** Quien anda, trota o corre en el sitio (MovementType_WalkInPlace…): un pie en la primera mitad de cada paso; parado durante los guiones. */
  private updateInPlace(): void {
    const frozen = this.isFrozen() || (this.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.scripts?.isRunning === true;
    for (const actor of this.mapObjects.values()) {
      const pace = actor.getData('inPlace') as InPlacePace | undefined;
      if (!pace || !(actor instanceof Phaser.GameObjects.Sprite) || actor.getData('prop')) continue;
      const frames = { slow: 32, normal: 16, fast: 8, faster: 4 }[pace];
      const phase = Math.floor(this.time.now / ((frames / 2) * FRAME_MS)) % 4;
      actor.setFrame(characterFrame((actor.getData('facing') as Direction | undefined) ?? 'down', frozen || phase % 2 === 1 ? 0 : phase === 0 ? 1 : 2));
    }
  }

  /** Las huellas que deja su gráfico (TRACKS_*). */
  private tracksOf(actor: Actor): Tracks | undefined {
    const prop = actor.getData('prop') as string | undefined;
    if (prop) return this.props?.[prop]?.tracks;
    if (actor.getData('berryTree') || actor.texture.key === ITEM_TEXTURE) return 'none';
    const id = /^char:(.+)$/.exec(actor.texture.key)?.[1];
    if (!id) return actor === this.player && this.bikeMode ? 'bike' : undefined;
    return this.chars?.sprites[id]?.tracks ?? this.monSheet(id)?.tracks;
  }

  /** Casillas cambiadas desde que se dibujó el mapa: su metatile. */
  private readonly cutTiles = new Map<string, number>();
  /** La sombra de cada objeto del mapa y del jugador. */
  private readonly shadows = new Map<Phaser.GameObjects.GameObject, Phaser.GameObjects.Image>();

  /** Ajustes de quien sigue al jugador (GameConfig), leídos al montar el mapa. */
  private followerBobs = false;
  /** OW_MON_WANDER_WALK: los Pokémon que van de un lado a otro no paran quietos. */
  private restlessPokemon = true;
  /** OW_SHADOW_INTENSITY: lo que tapa la sombra de los personajes, de 0 a 1. */
  private shadowAlpha = 0.25;

  /** El Pokémon que sigue al jugador no para quieto (UpdateMonMoveInPlace) y el acompañante lleva debajo el suyo en el agua. */
  private updateFollower(): void {
    for (const actor of this.mapObjects.values()) {
      const kind = actor.getData('follower') as string | undefined;
      const blob = actor.getData('blob') as Phaser.GameObjects.Sprite | undefined;
      if (blob?.active) blob.setPosition(actor.x, actor.y + 2).setDepth(actor.depth - 1).setVisible(actor.visible).setFrame(characterFrame((actor.getData('facing') as Direction | undefined) ?? 'down'));
      if (kind !== 'pokemon' || !(actor instanceof Phaser.GameObjects.Sprite) || !actor.visible) continue;
      const phase = Math.floor(this.time.now / (8 * FRAME_MS)) % 4;
      if (!this.tweens.isTweening(actor)) actor.setFrame(characterFrame((actor.getData('facing') as Direction | undefined) ?? 'down', phase === 0 ? 1 : phase === 2 ? 2 : 0));
      // sprite->y2 ^= -1: un píxel arriba y abajo mientras anda.
      actor.setDisplayOrigin(actor.width / 2, actor.height + (this.followerBobs && phase % 2 === 0 ? 1 : 0));
    }
  }

  /** Carga las sombras de los personajes. */
  private async loadShadows(): Promise<void> {
    const index = await this.characterIndex();
    const paths = index.shadows;
    if (!paths) return;
    await this.loadOnce(() => {
      for (const [size, path] of Object.entries(paths)) if (!this.textures.exists(`shadow:${size}`)) this.load.image(`shadow:${size}`, path);
    }).catch(() => undefined);
  }

  /**
   * Sombras de OW_OBJECT_VANILLA_SHADOWS = FALSE (SetUpShadow / UpdateShadowFieldEffect): cada objeto con shadowSize
   * lleva su sombra 4 px por encima de sus pies, semitransparente (OBJ_BLEND), salvo en las cuevas
   * (CurrentMapHasShadows), con niebla diagonal o burbujas (noShadows) y sobre hierba alta, charcos, agua, arena
   * profunda o aguas termales.
   */
  private updateShadows(): void {
    const map = this.shownMap;
    // Bajo el agua no hay sombras (MetatileBehavior_IsSurfableWaterOrUnderwater).
    const enabled = !!map && map.data.mapType !== 'underground' && map.data.mapType !== 'underwater' && this.weatherName !== 'fog_diagonal' && this.weatherName !== 'underwater_bubbles';
    const actors: [Phaser.GameObjects.GameObject & { x: number; y: number; depth: number; visible: boolean; active: boolean }, string | undefined][] = [];
    for (const a of this.mapObjects.values()) actors.push([a as never, (a as Phaser.GameObjects.Sprite).getData?.('shadow') as string | undefined]);
    if (this.player) {
      const gender = (this.player.getData('gender') as 'male' | 'female' | undefined) ?? 'male';
      const gfx = this.chars?.player[gender]?.['normal'];
      actors.push([this.player, (gfx && this.chars?.sprites[gfx]?.shadow) ?? 'm']);
    }
    const seen = new Set<Phaser.GameObjects.GameObject>();
    for (const [actor, size] of actors) {
      if (!size || !actor.active) continue;
      let show = enabled && actor.visible && this.textures.exists(`shadow:${size}`);
      if (show && map) {
        const at = { x: Math.floor(actor.x / TILE_SIZE), y: Math.floor((actor.y - 1) / TILE_SIZE) };
        const behavior = map.contains(at as never) ? map.tileAt(at as never).behavior : 'normal';
        if (isTallGrass(behavior) || behavior === 'long_grass' || behavior === 'puddle' || isSurfable(behavior) || this.ground.hidesShadow(actor as never)) show = false;
        if (actor === this.player && this.surfBlob?.visible) show = false;
      }
      if (!show) continue;
      seen.add(actor);
      let shadow = this.shadows.get(actor);
      if (!shadow) {
        shadow = this.add.image(0, 0, `shadow:${size}`).setAlpha(this.shadowAlpha);
        this.shadows.set(actor, shadow);
      }
      shadow.setPosition(actor.x, actor.y - 4).setDepth(actor.depth - 0.5).setVisible(true);
    }
    for (const [actor, shadow] of this.shadows) {
      if (seen.has(actor)) continue;
      if (!actor.active) {
        shadow.destroy();
        this.shadows.delete(actor);
      } else shadow.setVisible(false);
    }
  }

  /**
   * El tinte por la hora (OW_ENABLE_DNS): un rectángulo que multiplica el mapa, los objetos y los sprites del clima
   * (en el original también son objetos), por debajo de la oscuridad de las cuevas y de la interfaz.
   */
  private timeTintLayer: Phaser.GameObjects.Rectangle | null = null;

  /**
   * UpdatePalettesWithTime: TimeMixPalettes multiplica cada color de las paletas del mapa y de los objetos por el
   * factor de cada canal; aquí, una capa con mezcla MULTIPLY. Las luces (lightPalettes, customLightColor) y las
   * paletas de noche (swapPalettes) no las usa ningún tileset de Esmeralda (todas a 0), y los únicos sprites que no se
   * tiñen (BLEND_IMMUNE_FLAG) son de interfaz, que va por encima de esta capa.
   */
  setTimeTint(tint: readonly [number, number, number] | null): void {
    if (!tint) {
      this.timeTintLayer?.setVisible(false);
      return;
    }
    const channel = (v: number): number => Math.max(0, Math.min(255, Math.round((v / 256) * 255)));
    const color = (channel(tint[0]) << 16) | (channel(tint[1]) << 8) | channel(tint[2]);
    if (!this.timeTintLayer) {
      this.timeTintLayer = this.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, color).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.overhead + 8).setBlendMode(Phaser.BlendModes.MULTIPLY);
    }
    this.timeTintLayer.setFillStyle(color).setVisible(true);
  }

  /** La pantalla negra con el texto tras perder (se quita al dibujar el mapa al que se reaparece). */
  private whiteoutOverlay: { destroy(): void }[] = [];

  /**
   * FieldCB_RushInjuredPokemonToCenter: la pantalla en negro y el texto en blanco con sombra gris
   * (sWhiteoutTextColors) en (2, 48) de la ventana de 30×11 casillas, una página tras otra con A.
   */
  async showWhiteoutMessage(pages: readonly string[]): Promise<void> {
    const depth = DEPTH.ui + 200;
    this.whiteoutOverlay.push(this.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(depth));
    for (const page of pages) {
      const text = new GbaText(this, 2, 5 * 8 + 8, page, { colors: TEXT_COLORS.white }).setScrollFactor(0).setDepth(depth + 1);
      await this.waitAOrB();
      text.destroy();
    }
  }

  /** El objeto invisible que sigue la cámara (SpawnCameraObject). */
  private cameraObject: Phaser.GameObjects.Image | null = null;

  /**
   * SpawnCameraObject: un objeto invisible en el centro de lo que se ve (gSaveBlock1Ptr->pos), al que pasa a seguir
   * la cámara con el mismo encuadre.
   */
  async spawnCameraObject(at: { readonly x: number; readonly y: number }, exact = false): Promise<void> {
    this.cameraObject?.destroy();
    const base = CHARACTER_FRAME.height / 2 - TILE_SIZE / 2;
    const cam = this.cameras.main;
    // Si la cámara sigue al jugador con un desfase (tras RemoveCameraObject), el centro está ahí y no en `at`.
    const p = this.player && cam.followOffset && !exact ? { x: this.player.x - cam.followOffset.x, y: this.player.y - cam.followOffset.y + base } : toPixel(at);
    const obj = this.add.image(p.x, p.y, '__DEFAULT').setVisible(false);
    this.cameraObject = obj;
    cam.stopFollow();
    cam.startFollow(obj, true, 1, 1, 0, base);
  }

  /** Mueve la cámara suelta. */
  async moveCameraObject(steps: readonly MovementStep[]): Promise<void> {
    const obj = this.cameraObject;
    if (!obj) return;
    // Es invisible: solo se desplaza (sin fotogramas de sprite).
    for (const step of steps) {
      const d = step.kind === 'walk' ? DELTA[step.direction] : step.kind === 'walk_diag' ? { x: step.dx, y: step.dy } : null;
      if (step.kind === 'delay') await this.wait(step.frames * FRAME_MS);
      if (!d || (step.kind !== 'walk' && step.kind !== 'walk_diag')) continue;
      const to = { x: obj.x + d.x * TILE_SIZE, y: obj.y + d.y * TILE_SIZE };
      await new Promise<void>((resolve) => this.tweens.add({ targets: obj, x: to.x, y: to.y, duration: FRAMES_PER_TILE[step.speed] * FRAME_MS, ease: 'Linear', onComplete: () => resolve() }));
    }
  }

  /**
   * RemoveCameraObject: la cámara vuelve a seguir al jugador, pero por movimiento (no salta): lo que se ve se queda
   * donde estaba el objeto y desde ahí acompaña al jugador.
   */
  async removeCameraObject(): Promise<void> {
    const obj = this.cameraObject;
    this.cameraObject = null;
    const cam = this.cameras.main;
    cam.stopFollow();
    const base = CHARACTER_FRAME.height / 2 - TILE_SIZE / 2;
    if (this.player) cam.startFollow(this.player, true, 1, 1, obj ? this.player.x - obj.x : 0, base + (obj ? this.player.y - obj.y : 0));
    obj?.destroy();
  }

  /** Lo que hay encima del mapa durante una escena. */
  private effects: MapEffects | null = null;

  /** Los efectos de encima del mapa (ver overworld/MapEffects.ts). */
  mapEffects(stage: MapStage): MapEffects {
    if (!this.effects) {
      this.effects = new MapEffects({
        scene: this, audio: () => this.audio(), loadOnce: (enqueue) => this.loadOnce(enqueue),
        feet: (object) => {
          const actor = this.actorOf(object ?? 'player') ?? this.player;
          return { x: actor?.x ?? 0, y: (actor?.y ?? 0) - TILE_SIZE / 2 };
        },
      }, stage);
      // Se hacen de nuevo en cada mapa.
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.effects = null; });
    }
    return this.effects;
  }

  /** Las máquinas del mapa. */
  private machines: MachineLayer | null = null;

  /** Las plataformas, verjas y demás del mapa (ver overworld/MachineLayer.ts). */
  machineLayer(): MachineLayer {
    if (!this.machines) {
      this.machines = new MachineLayer({ scene: this, audio: () => this.audio(), loadOnce: (enqueue) => this.loadOnce(enqueue), shake: (shake) => this.shakeCamera(shake), rider: () => this.player });
      // Se hacen de nuevo si la escena vuelve a empezar.
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.machines = null; });
    }
    return this.machines;
  }

  /** Lleva la cámara a mirar a otro sitio, en puntos desde el jugador y sin salirse del mapa; `null`, de vuelta a él de golpe. */
  async panCamera(spot: CameraSpot | null): Promise<void> {
    if (!this.player) return;
    if (!spot) {
      this.cameraObject?.destroy();
      this.cameraObject = null;
      this.cameras.main.stopFollow();
      this.cameras.main.startFollow(this.player, true, 1, 1, 0, CHARACTER_FRAME.height / 2 - TILE_SIZE / 2);
      return;
    }
    if (!this.cameraObject) await this.spawnCameraObject({ x: 0, y: 0 });
    const eye = this.cameraObject as Phaser.GameObjects.Image | null;
    if (!eye) return;
    const base = CHARACTER_FRAME.height / 2 - TILE_SIZE / 2;
    const map = this.shownMap;
    // El objeto que sigue la cámara va `base` más arriba que lo que se ve en el centro.
    const x = framed(this.player.x + spot.x, (map?.data.width ?? 0) * TILE_SIZE, SCREEN_WIDTH);
    const y = framed(this.player.y - base + spot.y, (map?.data.height ?? 0) * TILE_SIZE, SCREEN_HEIGHT) + base;
    if (spot.frames === 0) eye.setPosition(x, y);
    else await tween(this, { targets: eye, x, y, duration: spot.frames * FRAME_MS, ease: 'Linear' });
  }

  /** Alguien baja del cielo hasta su sitio, un punto por fotograma y batiendo las alas. */
  async flyDown({ object, height, sound, first, every }: MapDescent): Promise<void> {
    const actor = this.mapObjects.get(object);
    if (!actor) return;
    const ground = actor.y;
    // Mientras baja, tapa a quien tenga detrás.
    actor.setVisible(true).setData('fixedDepth', DEPTH.overhead + 1).setDepth(DEPTH.overhead + 1);
    await everyFrame(this, (age) => {
      if (age >= first && (age - first) % every === 0) this.audio()?.playSound(sound);
      actor.y = ground - Math.max(0, height - age);
      return age >= height;
    }).done;
    actor.setData('fixedDepth', undefined);
    actor.setDepth(this.depthFor(actor, actor.y));
  }

  /** La hierba de la que sale quien se escondía (sGrassSpriteId). */
  private emergingGrass: Phaser.GameObjects.Sprite | null = null;

  /** Deja a alguien por encima de la hierba, o saliendo de ella. */
  async setObjectAboveGrass(target: number, options: { readonly emerging: boolean; readonly front: boolean }): Promise<void> {
    const actor = this.mapObjects.get(target);
    if (!actor) return;
    // fixedPriority: deja de ordenarse por su altura en el mapa.
    actor.setData('fixedDepth', actor.depth + (options.front ? TILE_SIZE + 1 : 0));
    actor.setDepth(this.depthFor(actor, actor.y, actor.x));
    if (!options.emerging || !this.textures.exists('field_effect:long_grass')) return;
    await this.clearEmergingGrass();
    this.emergingGrass = this.add.sprite(actor.x, actor.y - TILE_SIZE / 2, 'field_effect:long_grass', 0).setDepth(actor.depth + 0.5);
  }

  /** Quita la hierba que tapaba a quien salía de ella. */
  async clearEmergingGrass(): Promise<void> {
    this.emergingGrass?.destroy();
    this.emergingGrass = null;
  }

  /** Pone a alguien en un fotograma concreto. */
  async setObjectFrame(target: number, frame: number): Promise<void> {
    const actor = this.mapObjects.get(target);
    const frames = this.props?.[actor?.getData('prop') as string]?.frames ?? 0;
    if (actor instanceof Phaser.GameObjects.Sprite && frame < frames) actor.setFrame(frame);
  }

  /** Task_MoveDeoxysRock: en línea recta, los mismos píxeles en cada fotograma. */
  async slideObject(target: number, to: TilePositionData, frames: number): Promise<void> {
    const actor = this.mapObjects.get(target);
    if (!actor) return;
    const { x, y } = toPixel(to);
    await new Promise<void>((resolve) => {
      this.tweens.add({ targets: actor, x, y, duration: frames * FRAME_MS, ease: 'Linear', onUpdate: () => actor.setDepth(this.depthFor(actor, actor.y)), onComplete: () => resolve() });
    });
    actor.setPosition(x, y).setDepth(this.depthFor(actor, y, x));
  }

  /**
   * Task_DestroyDeoxysRock: la cámara tiembla 4 px en vertical; a los `rumbleFrames` el objeto desaparece, el mapa se
   * pone blanco y vuelve, salen volando sus cuatro trozos y el temblor baja 1 px cada 20 fotogramas hasta parar.
   */
  async shatterObject(target: number, effect: ShatterEffect, onBurst: () => void): Promise<void> {
    const actor = this.mapObjects.get(target);
    if (!actor) return;
    const info = (await this.fieldEffectSheets())?.[effect.fragments];
    const key = `field_effect:${effect.fragments}`;
    if (info && !this.textures.exists(key)) await this.loadOnce(() => this.load.spritesheet(key, info.sheet, { frameWidth: info.frameWidth, frameHeight: info.frameHeight })).catch(() => undefined);
    const camera = this.cameras.main;
    const base = { x: camera.followOffset.x, y: camera.followOffset.y };
    const pieces: Phaser.GameObjects.Sprite[] = [];
    let white: Phaser.GameObjects.Rectangle | null = null;
    let shake = 4;
    const frames = this.frameClock();
    let ending = 0;
    for (let frame = 0; shake > 0 || (white?.alpha ?? 0) > 0; ) {
      const passed = await frames();
      for (let i = 0; i < passed; i++) {
        frame++;
        if (frame === effect.rumbleFrames) {
          onBurst();
          actor.setVisible(false);
          white = this.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0xffffff).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.actors - 1);
          if (this.textures.exists(key)) for (let n = 0; n < 4; n++) pieces.push(this.add.sprite(actor.x, actor.y - actor.height / 2 - 4, key, n).setDepth(DEPTH.overhead - 1));
        } else if (frame > effect.rumbleFrames) {
          pieces.forEach((p, n) => p.setPosition(p.x + (n % 2 === 0 ? -16 : 16), p.y + (n < 2 ? -12 : 12)));
          if (white) white.setAlpha(Math.max(0, white.alpha - 1 / 16));
          if (++ending > 20) {
            ending = 0;
            shake--;
          }
        }
        // Cada 2 fotogramas, al otro lado.
        camera.setFollowOffset(base.x, base.y + (Math.floor(frame / 2) % 2 === 1 ? shake : -shake));
      }
    }
    camera.setFollowOffset(base.x, base.y);
    for (const p of pieces) p.destroy();
    white?.destroy();
  }

  /** Hace unos movimientos seguidos con el jugador o con un personaje. */
  async moveObject(target: PresenterTarget, steps: readonly MovementStep[]): Promise<void> {
    const actor = this.actorOf(target);
    if (!actor) return;
    for (const step of steps) await this.playStep(actor, step);
  }

  /** Enseña o esconde a un personaje; si no estaba, lo crea. */
  async setObjectVisible(target: number, visible: boolean, event: MapObjectEvent | null): Promise<void> {
    const actor = this.mapObjects.get(target);
    if (!visible) {
      actor?.destroy();
      this.mapObjects.delete(target);
      return;
    }
    if (actor) actor.setVisible(true);
    else if (event) {
      // El gráfico puede haber cambiado (VAR_OBJ_GFX_ID: los muñecos de las bases): que esté cargado.
      await this.ensureProp(this.resolveGfx(event.graphicsId, undefined, event.gfxValue));
      await this.loadCharacters([this.resolveGfx(event.graphicsId, undefined, event.gfxValue)]);
      if (!this.mapObjects.has(target)) this.addMapObject(event);
    }
  }

  /** Carga la hoja de un objeto inanimado (field_props) si hace falta. */
  private async ensureProp(id: string): Promise<boolean> {
    const info = this.props?.[id];
    if (!info) return false;
    if (!this.textures.exists(propTexture(id))) {
      await this.loadOnce(() => this.load.spritesheet(propTexture(id), info.sprite, { frameWidth: info.frameWidth, frameHeight: info.frameHeight })).catch(() => undefined);
    }
    return this.textures.exists(propTexture(id));
  }

  /** Ventana de texto fija (la planta del ascensor): con el marco del original y cada línea centrada en su ancho. */
  private textWindow: { destroy(): void }[] = [];

  /** Una ventana con texto fijo. */
  async showTextWindow(rect: { readonly left: number; readonly top: number; readonly width: number; readonly height: number }, lines: readonly { readonly text: string; readonly y: number; readonly x?: number; readonly align?: 'left' | 'right' }[]): Promise<void> {
    await this.closeTextWindow();
    const depth = DEPTH.ui - 40;
    const objects: { destroy(): void }[] = [new GbaWindow(this, rect, { depth })];
    for (const line of lines) {
      // Varias líneas (salto de línea): cada una 16 px más abajo, con la misma alineación.
      line.text.split('\n').forEach((part, k) => {
        const width = measureText('normal', part);
        const offset = line.x === undefined ? Math.floor((rect.width * 8 - width) / 2) : line.align === 'right' ? line.x - width : line.x;
        objects.push(new GbaText(this, rect.left * 8 + offset, rect.top * 8 + line.y + k * 16, part, { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 1));
      });
    }
    this.textWindow = objects;
  }

  /** Cierra la ventana de texto fijo. */
  async closeTextWindow(): Promise<void> {
    for (const o of this.textWindow) o.destroy();
    this.textWindow = [];
  }

  /** RotatingGate_CreateGate: cada puerta centrada en la esquina de su casilla, girada según su orientación. */
  async showRotatingGates(gates: readonly RotatingGateView[]): Promise<void> {
    const mapId = this.shownMap?.id;
    if (!mapId) return;
    for (const img of this.gates?.images ?? []) img.destroy();
    await this.loadOnce(() => {
      for (const g of gates) if (g.sheet && !this.textures.exists(`gate:${g.sheet}`)) this.load.image(`gate:${g.sheet}`, g.sheet);
    }).catch(() => undefined);
    const images = gates.map((g) =>
      this.add.image(g.x * TILE_SIZE, g.y * TILE_SIZE, `gate:${g.sheet}`).setAngle(g.orientation * 90).setDepth(DEPTH.ground + 1),
    );
    this.gates = { mapId, views: gates.map((g) => ({ ...g })), images };
  }

  /** SpriteCallback_RotatingGate: 90° en un sentido (más deprisa corriendo o en bici). */
  async rotateGate(index: number, rotation: 'clockwise' | 'anticlockwise', fast: boolean): Promise<void> {
    const img = this.gates?.images[index];
    const view = this.gates?.views[index];
    if (!img || !view) return;
    view.orientation = (view.orientation + (rotation === 'clockwise' ? 1 : 3)) % 4;
    this.tweens.killTweensOf(img);
    await new Promise<void>((resolve) => {
      this.tweens.add({ targets: img, angle: img.angle + (rotation === 'clockwise' ? 90 : -90), duration: fast ? 133 : 266, onComplete: () => resolve() });
    });
  }

  /** La mochila del original en modo dama de Lilycove. */
  async chooseBagItem(mode: 'favor_lady' | 'quiz_lady' | 'apprentice'): Promise<string | null> {
    return (await openMenu(this.game, { kind: 'ladyBag', mode })) as string | null;
  }

  /** El PC de adornos (decoration.c): el menú encima del mapa. */
  async runDecorationMenu(controller: DecorationController): Promise<void> {
    await openMenu(this.game, { kind: 'decoration', controller });
  }

  /** Lo que se ve mientras se elige sitio para un adorno (cursor, jugador decorando y lo que sigue la cámara). */
  private decorating: {
    readonly objects: { destroy(): void }[];
    readonly cursor: Phaser.GameObjects.Container;
    readonly avatar: Phaser.GameObjects.Image;
    readonly target: Phaser.GameObjects.Zone;
    readonly request: DecorationSpotRequest;
    at: { x: number; y: number };
    blinking: boolean;
  } | null = null;

  /** Un tile de 16×16 del tileset del mapa como fotograma (para dibujar un adorno flotando). */
  private tilesetFrame(gid: number): { key: string; frame: string } | null {
    const tileset = this.tilemap?.tilesets[0];
    if (!tileset) return null;
    const key = tileset.image?.key;
    const coords = tileset.getTileTextureCoordinates(gid) as { x: number; y: number } | null;
    if (!key || !coords) return null;
    const texture = this.textures.get(key);
    const frame = `decor:${gid}`;
    if (!texture.has(frame)) texture.add(frame, 0, coords.x, coords.y, TILE_SIZE, TILE_SIZE);
    return { key, frame };
  }

  /** Coloca el cursor, el jugador decorando y lo que sigue la cámara en una casilla (esquina inferior izquierda). */
  private placeDecorating(x: number, y: number): void {
    const d = this.decorating;
    if (!d) return;
    const w = d.request.decoration?.width ?? 1;
    const h = d.request.decoration?.height ?? 1;
    d.cursor.setPosition(x * TILE_SIZE, (y - h + 1) * TILE_SIZE);
    // SetUpPlacingDecorationPlayerAvatar: el jugador en la casilla de la derecha (8 px menos con los de 3 de ancho).
    d.avatar.setPosition((x + w) * TILE_SIZE + TILE_SIZE / 2 - (w === 3 ? 8 : 0), (y + 1) * TILE_SIZE + 2);
    d.target.setPosition(x * TILE_SIZE + TILE_SIZE / 2, (y + 1) * TILE_SIZE - CHARACTER_FRAME.height / 2);
  }

  /** Mueve el cursor por el mapa para colocar un adorno; `null` si se cancela. */
  async pickDecorationSpot(request: DecorationSpotRequest): Promise<TilePositionData | null> {
    const dialog = this.dialog;
    const map = this.shownMap;
    if (!dialog || !map) return null;
    if (!this.decorating) {
      const objects: { destroy(): void }[] = [];
      const cursor = this.add.container(0, 0).setDepth(DEPTH.overhead + 5);
      objects.push(cursor);
      const deco = request.decoration;
      if (request.mode === 'put_away') {
        // El cursor de caja (put_away_cursor.png con la paleta del jugador).
        const key = `decor:put_away_${this.gender}`;
        await this.loadOnce(() => {
          if (!this.textures.exists(key)) this.load.image(key, `decorations/ui/put_away_cursor_${this.gender}.png`);
        }).catch(() => undefined);
        if (this.textures.exists(key)) cursor.add(this.add.image(0, 0, key).setOrigin(0));
      } else if (deco?.graphicsId && (await this.ensureProp(deco.graphicsId))) {
        // Muñecos y cojines: su sprite, apoyado en la casilla de abajo.
        cursor.add(this.add.image((deco.width * TILE_SIZE) / 2, deco.height * TILE_SIZE, propTexture(deco.graphicsId), 0).setOrigin(0.5, 1));
      } else if (deco?.metatiles) {
        // Los metatiles del adorno (SetDecorSelectionMetatiles): la capa de abajo y la de arriba de cada uno.
        deco.metatiles.forEach((metatile, i) => {
          const px = (i % deco.width) * TILE_SIZE;
          const py = Math.floor(i / deco.width) * TILE_SIZE;
          for (const gid of [metatile * 2 + 1, metatile * 2 + 2]) {
            const f = this.tilesetFrame(gid);
            if (f) cursor.add(this.add.image(px, py, f.key, f.frame).setOrigin(0));
          }
        });
      }
      const avatarId = request.playerGraphics;
      await this.ensureProp(avatarId);
      const avatar = this.add.image(0, 0, this.textures.exists(propTexture(avatarId)) ? propTexture(avatarId) : PLAYER_TEXTURE, 0).setOrigin(0.5, 1).setDepth(DEPTH.overhead + 6);
      const target = this.add.zone(0, 0, 1, 1);
      objects.push(avatar, target);
      this.decorating = { objects, cursor, avatar, target, request, at: { ...request.start }, blinking: true };
      // Parpadeo del cursor (InitializePuttingAwayCursorSprite2: 15 de cada 32 fotogramas visible).
      let frame = 0;
      const blink = this.time.addEvent({
        delay: FRAME_MS,
        loop: true,
        callback: () => {
          const d = this.decorating;
          if (!d) return;
          frame = (frame + 1) & 31;
          d.cursor.setVisible(!d.blinking || frame < 15);
        },
      });
      objects.push({ destroy: () => blink.remove(false) });
      const cam = this.cameras.main;
      cam.stopFollow();
      this.placeDecorating(request.start.x, request.start.y);
      cam.startFollow(target, true, 1, 1);
    }
    const d = this.decorating;
    d.blinking = true;
    const w = request.decoration?.width ?? 1;
    const h = request.decoration?.height ?? 1;
    // ApplyCursorMovement_IsInvalid: el adorno entero dentro del mapa.
    const valid = (x: number, y: number): boolean => x >= 0 && y - h + 1 >= 0 && x + w - 1 < map.data.width && y < map.data.height;
    return new Promise<TilePositionData | null>((resolve) => {
      const taps: Direction[] = [];
      let moving: { dx: number; dy: number; frame: number } | null = null;
      let done = false;
      const finish = (value: TilePositionData | null): void => {
        done = true;
        dialog.capture = null;
        this.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
        d.blinking = false;
        resolve(value);
      };
      dialog.capture = (button) => {
        if (done) return false;
        if (button === 'up' || button === 'down' || button === 'left' || button === 'right') taps.push(button);
        else if (button === 'a' && !moving) finish({ ...d.at });
        else if (button === 'b' && !moving) finish(null);
        return true;
      };
      // Task_SelectLocation: 2 px por fotograma, 8 fotogramas por casilla, mientras se mantenga la dirección.
      const onUpdate = (): void => {
        if (done) return;
        if (moving) {
          moving.frame++;
          const t = moving.frame / 8;
          this.placeDecorating(d.at.x - moving.dx + moving.dx * t, d.at.y - moving.dy + moving.dy * t);
          if (moving.frame >= 8) moving = null;
          return;
        }
        // Las pulsaciones sueltas van en orden; si no hay ninguna, la dirección que se mantiene.
        const dir = taps.shift() ?? this.keyboard?.heldDirection() ?? null;
        if (!dir) return;
        const delta = DELTA[dir];
        if (!valid(d.at.x + delta.x, d.at.y + delta.y)) return;
        d.at = { x: d.at.x + delta.x, y: d.at.y + delta.y };
        moving = { dx: delta.x, dy: delta.y, frame: 0 };
      };
      this.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    });
  }

  /** Quita el cursor de colocar adornos. */
  async endDecorationSpot(): Promise<void> {
    const d = this.decorating;
    this.decorating = null;
    if (!d) return;
    for (const o of d.objects) o.destroy();
    if (this.player) this.cameras.main.startFollow(this.player, true, 1, 1, 0, CHARACTER_FRAME.height / 2 - TILE_SIZE / 2);
  }

  /** Pone a alguien en otra casilla sin que ande. */
  async setObjectPosition(target: PresenterTarget, position: TilePositionData, facing: Direction): Promise<void> {
    if (target === 'player') {
      this.placePlayer(position, facing);
      return;
    }
    const actor = this.mapObjects.get(target);
    if (!actor) return;
    const { x, y } = toPixel(position);
    this.tweens.killTweensOf(actor);
    actor.setPosition(x, y).setDepth(this.depthFor(actor, y, x));
    this.faceActor(actor, facing);
  }

  /** Gira al jugador o a un personaje. */
  async faceObject(target: PresenterTarget, direction: Direction): Promise<void> {
    const actor = this.actorOf(target);
    if (actor) this.faceActor(actor, direction);
  }

  /** Espera ese tiempo. */
  delay(ms: number): Promise<void> {
    return this.wait(ms);
  }

  /** Cambia lo oscuro que está el mapa. */
  async setFlashLevel(level: number, animate: boolean): Promise<void> {
    await this.applyFlash(level, animate);
  }

  /** Cambia el clima. */
  async setWeather(weather: string): Promise<void> {
    this.weather?.set(weather);
    this.weatherName = weather;
  }

  /** Efecto de los orbes en marcha (Task_OrbEffect). */
  private orb: {
    dark: Phaser.GameObjects.Graphics; color: Phaser.GameObjects.Graphics; circle: Phaser.GameObjects.Graphics; shake: Phaser.Time.TimerEvent | null;
    rgb: number; lo: number; hi: number; radius: number; centerX: number; centerY: number; follow: () => void;
    /** El encuadre de la cámara antes de temblar. */
    base: { x: number; y: number };
  } | null = null;

  /**
   * Task_OrbEffect (field_screen_effect.c): dentro de un círculo que crece 2 píxeles por fotograma (de 1 a 160) desde
   * (centerX, centerY), el fondo se mezcla con el color del orbe (BLDALPHA 12/7: color × 12/16 + fondo × 7/16); luego
   * la cámara tiembla ±4 píxeles en vertical cada 4 fotogramas hasta fadeOutOrbEffect.
   */
  async startOrbEffect(orb: { readonly blue: boolean; readonly centerX: number; readonly centerY: number }): Promise<void> {
    this.endOrbEffect();
    const circle = this.make.graphics({}, false);
    const mask = circle.createGeometryMask();
    const dark = this.add.graphics().setScrollFactor(0).setDepth(DEPTH.overhead + 9).setMask(mask);
    const color = this.add.graphics().setScrollFactor(0).setDepth(DEPTH.overhead + 9).setMask(mask).setBlendMode(Phaser.BlendModes.ADD);
    // La máscara va en coordenadas del mundo: se redibuja cada fotograma donde está la cámara (fija en pantalla).
    const follow = (): void => {
      const view = this.cameras.main.worldView;
      circle.clear().fillStyle(0xffffff, 1).fillCircle(view.x + state.centerX, view.y + state.centerY, state.radius);
    };
    const state = {
      dark, color, circle, shake: null as Phaser.Time.TimerEvent | null, rgb: orb.blue ? 0x0000ff : 0xff0000, lo: 12, hi: 7,
      radius: 1, centerX: orb.centerX, centerY: orb.centerY, follow, base: { x: this.cameras.main.followOffset.x, y: this.cameras.main.followOffset.y },
    };
    this.orb = state;
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, follow);
    this.drawOrbBlend();
    await new Promise<void>((resolve) => {
      const grow = (): void => {
        if (state.radius >= 160 || this.orb !== state) {
          resolve();
          return;
        }
        state.radius = Math.min(160, state.radius + 2);
        this.time.delayedCall(FRAME_MS, grow);
      };
      grow();
    });
    if (this.orb !== state) return;
    let up = false;
    const cam = this.cameras.main;
    state.base = { x: cam.followOffset.x, y: cam.followOffset.y };
    state.shake = this.time.addEvent({
      delay: 4 * FRAME_MS,
      loop: true,
      callback: () => {
        up = !up;
        cam.setFollowOffset(state.base.x, state.base.y + (up ? -4 : 4));
      },
    });
  }

  /** FadeOutOrbEffect: deja de temblar y, cada 8 fotogramas, alterna bajar el color y subir el fondo hasta quitarlo. */
  async fadeOutOrbEffect(): Promise<void> {
    const state = this.orb;
    if (!state) return;
    state.shake?.remove();
    state.shake = null;
    this.cameras.main.setFollowOffset(state.base.x, state.base.y);
    let dir = 0;
    while (this.orb === state && (state.lo > 0 || state.hi < 16)) {
      await this.wait(8 * FRAME_MS);
      dir ^= 1;
      if (dir) state.lo = Math.max(0, state.lo - 1);
      else state.hi = Math.min(16, state.hi + 1);
      this.drawOrbBlend();
    }
    if (this.orb === state) this.endOrbEffect();
  }

  /** Dibuja la luz del orbe con sus pesos de ahora. */
  private drawOrbBlend(): void {
    const o = this.orb;
    if (!o) return;
    o.dark.clear().fillStyle(0x000000, 1 - o.hi / 16).fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    o.color.clear().fillStyle(o.rgb, o.lo / 16).fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  }

  /** Quita la luz del orbe. */
  private endOrbEffect(): void {
    const o = this.orb;
    if (!o) return;
    this.orb = null;
    this.events.off(Phaser.Scenes.Events.POST_UPDATE, o.follow);
    if (o.shake) this.cameras.main.setFollowOffset(o.base.x, o.base.y);
    o.shake?.remove();
    o.dark.clearMask(true);
    o.color.clearMask(false);
    o.dark.destroy();
    o.color.destroy();
    o.circle.destroy();
  }

  /**
   * El círculo de luz de la Pirámide (WriteBattlePyramidViewScanlineEffectBuffer): oscuro fuera del radio, en píxeles,
   * alrededor del jugador.
   */
  /** BlendPalettes hacia un color y vuelta, `times` veces, `step` de 16 niveles por fotograma (a 60 Hz). */
  async blendFlash(color: number, times: number, step: number): Promise<void> {
    const layer = this.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, color, 0).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.overhead + 20);
    try {
      for (let t = 0; t < times; t++) {
        for (let level = step; level <= 16; level += step) { layer.setAlpha(level / 16); await this.wait(1000 / 60); }
        for (let level = 16 - step; level >= 0; level -= step) { layer.setAlpha(level / 16); await this.wait(1000 / 60); }
      }
    } finally {
      layer.destroy();
    }
  }

  /** El radio de luz alrededor del jugador (la Pirámide). */
  async setLightRadius(radius: number): Promise<void> {
    if (!this.darkness) {
      const layer = this.add.graphics().setScrollFactor(0).setDepth(DEPTH.overhead + 10);
      layer.fillStyle(0x000000, 1).fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
      const hole = this.make.graphics({}, false);
      const mask = hole.createGeometryMask();
      mask.setInvertAlpha(true);
      layer.setMask(mask);
      this.darkness = { layer, hole, radius };
    }
    this.darkness.radius = radius;
    this.updateDarkness();
    await this.wait(1000 / 30);
  }

  /** Cómo se llama el sitio que se ve. */
  private region: { readonly name: string; readonly section: string | undefined; readonly weather: string | undefined } | null = null;
  /** Saca el cartel del mapa que se ve. */
  announceMap(): void {
    if (this.region) void this.showRegionName(this.region.name, this.region.section, this.region.weather);
  }

  /** ShowMapNamePopup: el cartel del nombre del mapa (con el piso en la Pirámide). */
  async showMapName(name: string, floor?: number): Promise<void> {
    await this.showRegionName(floor !== undefined ? tr(`map_popup.pyramid.${floor}`) : name, undefined, undefined);
  }

  /** Radio de luz por nivel (sFlashLevelToRadius de field_screen_effect.c). */
  private static readonly FLASH_RADIUS = [200, 72, 64, 56, 48, 40, 32, 24, 0] as const;

  /** Cambia el radio de luz de Destello, poco a poco si se pide. */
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

  /** Los personajes que podrían llevar una luz. */
  private lightBearers(): LightBearer[] {
    return [...this.mapObjects.values()].filter((actor): actor is Phaser.GameObjects.Sprite => actor instanceof Phaser.GameObjects.Sprite);
  }

  /** La oscuridad sigue al jugador. */
  private updateDarkness(): void {
    const d = this.darkness;
    const player = this.player;
    if (!d || !player) return;
    // La máscara se dibuja en coordenadas del mundo: la cámara se le aplica igual que al resto.
    d.hole.clear().fillStyle(0xffffff, 1).fillCircle(player.x, player.y - CHARACTER_FRAME.height / 2, d.radius);
  }

  /** Abre o cierra una puerta del mapa. */
  async drawDoor(door: DoorView, look: DoorLook): Promise<void> {
    await this.doors.draw(door, look);
  }

  /** Cambia casillas del mapa. */
  async setMetatiles(changes: readonly (MetatileChange & { readonly above: boolean })[]): Promise<void> {
    this.paintMetatiles(changes);
  }

  /** Cada metatile son dos tiles del tileset compuesto: 2·id (bajo el jugador) y 2·id+1 (sobre él). */
  private paintMetatiles(changes: readonly (MetatileChange & { readonly above: boolean })[]): void {
    for (const c of changes) {
      this.cutTiles.set(`${c.x},${c.y}`, c.metatile);
      this.layers.below?.putTileAt(c.metatile * 2 + 1, c.x, c.y);
      this.layers.cover?.removeTileAt(c.x, c.y);
      if (c.above) this.layers.above?.putTileAt(c.metatile * 2 + 2, c.x, c.y);
      else this.layers.above?.removeTileAt(c.x, c.y);
    }
  }

  /**
   * Escena en el mapa mostrado (`runOverworldCutscene`): bloquea al jugador, da a `play` lo necesario para
   * animarla (cámara, metatiles, objetos, sonidos y fotogramas) y al acabar devuelve la cámara al jugador.
   * Si no hay mapa, solo quita el negro de `holdOverworldBlack`.
   */
  async runCutscene(play: (cutscene: OverworldCutscene) => Promise<void>): Promise<void> {
    const map = this.shownMap;
    const cam = this.cameras.main;
    const reveal = (): void => {
      this.registry.set(HOLD_BLACK_KEY, false);
      cam.setAlpha(1);
    };
    if (!map) {
      reveal();
      return;
    }
    const api: OverworldCutscene = {
      scene: this,
      camera: cam,
      reveal,
      setMetatiles: (cells) =>
        this.paintMetatiles(cells.map((c) => ({ ...c, impassable: false, above: map.data.metatiles?.[String(c.metatile)]?.above ?? false }))),
      object: (localId) => this.mapObjects.get(localId) ?? null,
      playSound: (id) => this.audio()?.playSound(id),
      everyFrame: (step) =>
        new Promise((resolve) => {
          let acc = 0;
          const onUpdate = (_time: number, delta: number): void => {
            acc += delta;
            while (acc >= FRAME_MS) {
              acc -= FRAME_MS;
              if (step()) {
                this.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
                resolve();
                return;
              }
            }
          };
          this.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
        }),
    };
    this.cutscene = true;
    try {
      await play(api);
    } finally {
      reveal();
      cam.useBounds = true;
      if (this.player) cam.startFollow(this.player, true, 1, 1, 0, CHARACTER_FRAME.height / 2 - TILE_SIZE / 2);
      this.cutscene = false;
    }
  }

  /** Índice de las hojas de personajes (se carga una vez). */
  private async characterIndex(): Promise<CharacterIndex> {
    if (this.chars) return this.chars;
    await this.loadOnce(() => {
      if (!this.cache.json.exists('characters')) this.load.json('characters', 'characters/index.json');
    }).catch(() => undefined);
    this.chars = (this.cache.json.get('characters') as CharacterIndex | undefined) ?? { sprites: {}, gfx: [], player: { male: {}, female: {} } };
    return this.chars;
  }

  /**
   * Hoja de un Pokémon en el mapa (`mon:<especie>[:f][:shiny]`, de OBJ_EVENT_MON): su sprite de seguidor, con el
   * mismo formato que las de personajes.
   */
  private monSheet(id: string): { sheet: string; frameWidth: number; frameHeight: number; shadow?: 's' | 'm' | 'l'; tracks?: Tracks } | null {
    const m = /^mon:([^:]+)(:f)?(:shiny)?$/.exec(id);
    if (!m) return null;
    const catalog = this.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog | undefined;
    const species = catalog?.species.get(m[1] ?? '');
    const sprites = species ? monSprites(species, m[2] ? { gender: 'female' } : {}) : undefined;
    const path = m[3] ? sprites?.overworldShiny : sprites?.overworld;
    const size = sprites?.overworldSize ?? 32;
    return path ? { sheet: path, frameWidth: size, frameHeight: size, ...(sprites?.overworldShadow ? { shadow: sprites.overworldShadow } : {}), ...(sprites?.overworldTracks ? { tracks: sprites.overworldTracks } : {}) } : null;
  }

  /** Carga las hojas que falten de estos gráficos. */
  private async loadCharacters(ids: readonly string[]): Promise<void> {
    const index = await this.characterIndex();
    const missing = [...new Set(ids)].flatMap((id) => {
      const s = index.sprites[id] ?? this.monSheet(id);
      return s && !this.textures.exists(charTexture(id)) ? [[id, s] as const] : [];
    });
    if (missing.length === 0) return;
    await this.loadOnce(() => {
      for (const [id, s] of missing) this.load.spritesheet(charTexture(id), s.sheet, { frameWidth: s.frameWidth, frameHeight: s.frameHeight });
    }).catch(() => undefined);
  }

  /** var_N (OBJ_EVENT_GFX_VAR_N): el gráfico lo dice VAR_OBJ_GFX_ID_N (el rival, por ejemplo). */
  private resolveGfx(graphicsId: string, state?: PlayerState, fixed?: number): string {
    const m = /^var_([0-9a-f])$/.exec(graphicsId);
    if (!m) return graphicsId;
    const player = state ?? (this.registry.get(REGISTRY_KEYS.app) as { session?: { player?: PlayerState | null } } | undefined)?.session?.player ?? null;
    // El valor con el que se creó el objeto (MapObjectEvent.gfxValue), o la variable de ahora.
    const value = fixed ?? player?.getVar(`VAR_OBJ_GFX_ID_${(m[1] ?? '0').toUpperCase()}`) ?? 0;
    // OBJ_EVENT_MON + especie (getdaycaregfx): el Pokémon con su sprite de mapa.
    if (value & OBJ_EVENT_MON) {
      const catalog = this.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog | undefined;
      const number = value & (OBJ_EVENT_MON_SHINY - 1);
      const species = catalog ? [...catalog.species.values()].find((sp) => sp.nationalDex === number && !sp.baseSpecies) : undefined;
      if (species) return `mon:${species.id}${value & OBJ_EVENT_MON_SHINY ? ':shiny' : ''}`;
    }
    return this.chars?.gfx[value] ?? graphicsId;
  }


  /**
   * Hoja del jugador según lo que hace (andar, correr, bici, surf), como los avatares del
   * original. Devuelve false si no hay hojas del original (se queda la generada).
   */
  private playerLook(running: boolean): boolean {
    const set = this.playerSheets();
    if (!this.player) return false;
    const id = this.underwater ? set['underwater'] : this.surfing ? set['surfing'] : this.bikeMode ? set[this.bikeMode] : running ? set['running'] : set['normal'];
    if (!id || !this.textures.exists(charTexture(id))) return false;
    const key = charTexture(id);
    if (this.player.texture.key !== key) this.player.setTexture(key, Number(this.player.frame.name) || 0);
    return true;
  }

  /** Las hojas del jugador, por postura: las de su sexo y, encima, las del traje que lleve puesto. */
  private playerSheets(): Readonly<Record<string, string>> {
    const player = (this.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.session?.player;
    return { ...this.chars?.player[this.gender], ...outfitWorn(this.outfits, player)?.sprites[this.gender] };
  }

  /** Se ha puesto o quitado un traje: se cargan sus hojas y se le vuelve a dibujar. */
  async refreshPlayer(): Promise<void> {
    await this.loadCharacters(Object.values(this.playerSheets()));
    this.playerLook(false);
  }

  /** El jugador o el personaje con ese número. */
  private actorOf(target: PresenterTarget): Actor | null {
    return target === 'player' ? this.player : (this.mapObjects.get(target) ?? null);
  }

  /**
   * La profundidad de un sprite en (x, y) (el pie): por su altura en el mapa (y), y con la prioridad de su elevación
   * (sElevationToPriority: las elevaciones pares desde la 4, como los puentes o la cima de la Pirámide, van sobre la capa
   * de arriba del mapa). Como ObjectEventUpdateElevation, las casillas de elevación 0 o 15 no la cambian.
   */
  private depthFor(actor: Actor, y: number, x = actor.x): number {
    const fixed = actor.getData('fixedDepth') as number | undefined;
    if (fixed !== undefined) return fixed;
    const map = this.shownMap;
    let elevation = (actor.getData('elevation') as number | undefined) ?? 3;
    if (map) {
      const tx = Math.floor(x / TILE_SIZE);
      const ty = Math.round(y / TILE_SIZE) - 1;
      const tile = tx >= 0 && ty >= 0 && tx < map.data.width && ty < map.data.height ? map.data.tiles[ty * map.data.width + tx] : undefined;
      const e = tile?.elevation;
      // Quien aparece ya encima de un puente (al cargar la partida) va por arriba, salvo que esté navegando; no se apunta, que aún puede no saberse.
      if (this.deckBridges && e === 15 && tile && isWaterBridge(tile.behavior) && actor.getData('elevation') === undefined && !(actor === this.player && this.surfing)) elevation = 4;
      if (e !== undefined && e !== 0 && e !== 15) {
        elevation = e;
        actor.setData('elevation', e);
      }
    }
    const priority = ELEVATION_TO_PRIORITY[elevation] ?? 2;
    // Sobre la capa de arriba (DEPTH.overhead) pero por debajo de la oscuridad y el clima: ordenados por y en un margen.
    return priority <= 1 ? DEPTH.overhead + 1 + y / 10_000 : DEPTH.actors + y;
  }

  /** En qué casilla está dibujado. */
  private tileOf(actor: Actor): TilePositionData {
    return { x: Math.floor(actor.x / TILE_SIZE), y: Math.round(actor.y / TILE_SIZE) - 1 };
  }

  /**
   * Gira el sprite `units` (256 = una vuelta, en el sentido del GBA) alrededor de su centro. El origen de los sprites está en
   * los pies: se mueve lo justo para que el centro se quede donde estaba.
   */
  private tiltActor(actor: Actor, units: number): void {
    if (!(actor instanceof Phaser.GameObjects.Sprite)) return;
    const angle = (-units * Math.PI * 2) / 256;
    actor.setRotation(angle);
    const [w, h] = [actor.width, actor.height];
    actor.setDisplayOrigin(w / 2 + (Math.sin(angle) * h) / 2, h / 2 + (Math.cos(angle) * h) / 2);
  }

  /** sAffineAnimTable_KyogreGroudon: avanza solo mientras dura el paso (affineAnimPaused entre uno y otro). */
  private spinActor(actor: Actor, kind: MovementAffine, frames: number): void {
    const before = actor.getData('affine') as { kind: MovementAffine; frame: number; units: number } | null;
    const state = before?.kind === kind ? before : { kind, frame: 0, units: before?.units ?? 0 };
    actor.setData('affine', state);
    let last = 0;
    this.tweens.addCounter({
      from: 0, to: frames, duration: frames * FRAME_MS,
      onUpdate: (tween) => {
        for (const now = Math.floor(tween.getValue() ?? 0); last < now; last++) {
          const f = state.frame++;
          if (kind === 'attack') state.units = 10;
          // Al despertar, un poco más cada 4 fotogramas; luego se mece: 16 pasos a un lado y 16 al otro, uno cada 2.
          else if (kind === 'south_start') state.units += f % 4 === 0 ? 1 : 0;
          else if (f % 2 === 0) state.units += f % 64 < 32 ? -1 : 1;
        }
        if (actor.active && actor.getData('affine') === state) this.tiltActor(actor, state.units);
      },
    });
  }

  /** Hace uno de los movimientos de un script. */
  private async playStep(actor: Actor, step: MovementStep): Promise<void> {
    const facing = (actor.getData('facing') as Direction | undefined) ?? 'down';
    // lock_facing_direction: anda mirando hacia donde miraba.
    const locked = actor.getData('facingLocked') === true;
    switch (step.kind) {
      case 'keep_walking':
        actor.setData('inPlace', step.pace);
        return;
      case 'reveal':
        return this.dropDisguise(actor);
      case 'landing_effect':
        actor.setData('noLandingFx', !step.on);
        return;
      case 'lock_facing':
        actor.setData('facingLocked', step.locked);
        return;
      case 'walk': {
        const from = this.tileOf(actor);
        const d = DELTA[step.direction];
        if (step.affine) this.spinActor(actor, step.affine, FRAMES_PER_TILE[step.speed]);
        const running = step.run === true && actor === this.player && this.playerLook(true);
        await this.walkActor(actor, { x: from.x + d.x, y: from.y + d.y }, locked ? facing : step.direction, FRAMES_PER_TILE[step.speed] * FRAME_MS, step.lockAnim === true || actor.getData('inanimate') === true, step.quiet === true);
        if (running) this.playerLook(false);
        return;
      }
      case 'affine':
        actor.setData('affine', null);
        this.tiltActor(actor, 0);
        return;
      case 'walk_in_place':
        return this.walkInPlaceActor(actor, step.direction, FRAMES_PER_TILE[step.speed] * FRAME_MS);
      case 'walk_diag': {
        const from = this.tileOf(actor);
        return this.walkActor(actor, { x: from.x + step.dx, y: from.y + step.dy }, locked ? facing : step.dx > 0 ? 'right' : 'left', FRAMES_PER_TILE[step.speed] * FRAME_MS);
      }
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
      case 'face_away_player': {
        if (!this.player || actor === this.player) return;
        const me = this.tileOf(actor);
        const them = this.tileOf(this.player);
        const dx = them.x - me.x;
        const dy = them.y - me.y;
        this.faceActor(actor, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'left' : 'right') : dy > 0 ? 'up' : 'down');
        return;
      }
      case 'pose': {
        // StartSpriteAnimInDirection(DIR_SOUTH, ANIM_NURSE_BOW): quieto 8, el fotograma de la reverencia y quieto 8.
        if (!(actor instanceof Phaser.GameObjects.Sprite) || actor.texture.frameTotal <= step.frame + 1) return;
        this.faceActor(actor, 'down');
        await this.wait(8 * FRAME_MS);
        actor.setFrame(step.frame);
        await this.wait(step.frames * FRAME_MS);
        this.faceActor(actor, 'down');
        await this.wait(8 * FRAME_MS);
        return;
      }
      case 'hand_over': {
        // La hoja trae seis dibujos para dejarlas y otros seis para recogerlas, de cuatro fotogramas cada uno.
        const sheet = this.playerSheets()['handing'];
        if (actor !== this.player || !this.player || !sheet || !this.textures.exists(charTexture(sheet))) return;
        const [player, first] = [this.player, step.give ? 0 : 6];
        player.setTexture(charTexture(sheet), first);
        for (let i = 0; i < 6; i++) {
          player.setFrame(first + i);
          await this.wait(4 * FRAME_MS);
        }
        // Tras dejarlas se queda con las manos en el mostrador; tras recogerlas vuelve a su dibujo de siempre.
        if (step.give) return;
        this.playerLook(false);
        this.faceActor(player, (player.getData('facing') as Direction | undefined) ?? 'up');
        return;
      }
      case 'animate':
        // MovementAction_DisableAnimation / RestoreAnimation: el sprite anda sin mover los pies.
        actor.setData('inanimate', !step.on);
        return;
      case 'face_original':
        this.faceActor(actor, (actor.getData('originalFacing') as Direction | undefined) ?? facing);
        return;
      case 'delay':
        return this.wait(step.frames * FRAME_MS);
      case 'wait_step':
        return this.wait(FRAMES_PER_TILE[step.speed] * FRAME_MS);
      case 'pokeball':
        if (actor instanceof Phaser.GameObjects.Sprite) await playPokeball(this, (q) => this.loadOnce(q), actor, step.phase, step.ball ?? 'poke_ball', step.fast === true);
        return;
      case 'transform':
        await this.loadCharacters([step.graphicsId]);
        if (actor instanceof Phaser.GameObjects.Sprite) await playTransform(this, actor, charTexture(step.graphicsId));
        return;
      case 'shift': {
        // Se mueve lo que cambia respecto a lo que ya estaba fuera de su casilla.
        const [x, y] = (actor.getData('shift') as readonly [number, number] | undefined) ?? [0, 0];
        actor.setPosition(actor.x + step.x - x, actor.y + step.y - y).setData('shift', [step.x, step.y]);
        return this.wait(step.frames * FRAME_MS);
      }
      case 'emote':
        if (isFollowerEmote(step.emote)) return actor instanceof Phaser.GameObjects.Sprite ? showFollowerEmote(this, (q) => this.loadOnce(q), actor, step.emote) : undefined;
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
    const used = new Set(map.data.events.flatMap((e) => {
      if (!('graphicsId' in e)) return [];
      const id = this.resolveGfx(e.graphicsId);
      return props[id] ? [id] : [];
    }));
    await this.loadOnce(() => {
      for (const id of used) {
        const info = props[id];
        if (info && !this.textures.exists(propTexture(id))) this.load.spritesheet(propTexture(id), info.sprite, { frameWidth: info.frameWidth, frameHeight: info.frameHeight });
      }
    }).catch(() => undefined);
  }

  /** Lo sube a una bici o lo baja. */
  private setBike(mode: 'mach_bike' | 'acro_bike' | null): void {
    this.bikeMode = mode;
    // Con las hojas del original, la bici va dibujada con el jugador.
    if (this.playerLook(false)) {
      this.bike?.setVisible(false);
      return;
    }
    if (!this.bike) return;
    if (mode) this.bike.setTexture(BIKE_TEXTURES[mode]);
    this.bike.setVisible(mode !== null);
    if (this.player) this.bike.setPosition(this.player.x, this.player.y + 1).setDepth(this.player.depth - 1);
  }

  /** Lo pone a surfear o lo devuelve a tierra. */
  private setSurfing(surfing: boolean): void {
    this.surfing = surfing;
    this.playerLook(false);
    if (this.surfBlob && this.textures.exists(charTexture('surf_blob')) && this.surfBlob.texture.key !== charTexture('surf_blob')) this.surfBlob.setTexture(charTexture('surf_blob'), 0);
    if (!this.surfBlob || !this.player) return;
    this.surfBlob.setVisible(surfing).setPosition(this.player.x, this.player.y + 2).setDepth(this.player.depth - 1);
  }

  /** El editor de frases lo pone la página (DOM): en Phaser solo se cancela. */
  async composeEasyChat(_request: EasyChatRequest): Promise<readonly number[] | null> {
    return null;
  }

  /**
   * Pesca del original (Fishing_* de field_player_avatar.c): el jugador saca la caña (sAnimTable_Fishing,
   * oeste 0-3, norte 4-7, sur 8-11 y el este en espejo), los puntos salen en el cuadro de diálogo cada 20
   * fotogramas (A antes de tiempo la recoge) y, al picar, "¡Ha picado!" en la segunda línea y hay que pulsar A
   * antes de `reelFrames`. Cada ronda extra repite los puntos. Al acabar, guarda la caña.
   */
  async playFishing(plan: FishingPlan, texts: { readonly bite: string }): Promise<FishingResult> {
    const player = this.player;
    const facing = (player?.getData('facing') as Direction | undefined) ?? 'down';
    const set = this.playerSheets();
    const fishKey = set['fishing'] ? charTexture(set['fishing']) : null;
    const base = facing === 'up' ? 4 : facing === 'down' ? 8 : 0;
    const previous = player ? { key: player.texture.key, frame: player.frame.name, flip: player.flipX } : null;
    const frames = (n: number) => this.wait(Math.round((n * 1000) / 60));
    const rodFrame = (k: number): void => {
      if (player && fishKey && this.textures.exists(fishKey)) player.setTexture(fishKey, base + k).setFlipX(facing === 'right');
    };
    // Cuadro de diálogo (2,15 de 27×4) para los puntos y "¡Ha picado!".
    const box = new GbaWindow(this, { left: 2, top: 15, width: 27, height: 4 }, { frame: 'dialog', depth: DEPTH.ui });
    const text = new GbaText(this, 16, 15 * 8 + 1, '', { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(DEPTH.ui + 1);
    box.setVisible(false);
    let pressed = false;
    if (this.dialog) this.dialog.capture = (button) => {
      if (button === 'a') pressed = true;
      return true;
    };
    let dots = '';
    try {
      // sAnim_TakeOutRod*: 4 fotogramas de 4.
      for (let k = 0; k < 4; k++) {
        rodFrame(k);
        await frames(4);
      }
      await frames(44);
      box.setVisible(true);
      for (let round = 0; round < plan.dots.length; round++) {
        dots = '';
        text.setText('');
        pressed = false;
        for (let dot = 0; dot < (plan.dots[round] ?? 1); dot++) {
          await frames(20);
          if (pressed) return round === 0 ? 'no_nibble' : 'got_away';
          dots += '· ';
          text.setText(dots);
        }
        await frames(20);
        if (pressed) return round === 0 ? 'no_nibble' : 'got_away';
        if (round === 0 && !plan.bite) return 'no_nibble';
        // ¡Ha picado!: sAnim_HookedPokemon* y hay que pulsar A a tiempo.
        text.setText(`${dots}\n${texts.bite}`);
        pressed = false;
        let waited = 0;
        while (!pressed && waited < plan.reelFrames) {
          rodFrame(waited % 12 < 6 ? 2 : 3);
          await frames(1);
          waited++;
        }
        rodFrame(3);
        if (!pressed) return 'got_away';
      }
      return 'hooked';
    } finally {
      if (this.dialog) this.dialog.capture = null;
      box.destroy();
      text.destroy();
      // sAnim_PutAwayRod*: 3, 2, 1, 0.
      for (const [k, n] of [[3, 4], [2, 6], [1, 6], [0, 6]] as const) {
        rodFrame(k);
        await frames(n);
      }
      if (player && previous) player.setTexture(previous.key, previous.frame).setFlipX(previous.flip);
    }
  }

  /** Lo que necesitan del mapa las máquinas del Casino. */
  private gameCornerHost(): GameCornerHost {
    return {
      scene: this,
      wait: (ms) => this.wait(ms),
      setCapture: (fn) => {
        if (this.dialog) this.dialog.capture = fn;
      },
      ask: async (text, yesno) => {
        // Mientras pregunta, los botones son del cuadro.
        const { dialog } = this;
        const capture = dialog?.capture ?? null;
        if (dialog) dialog.capture = null;
        try {
          return await this.showMessage(text.split(/\n\n/), { ask: yesno ? 'yesno' : 'none' });
        } finally {
          if (dialog) dialog.capture = capture;
        }
      },
      closeMessage: () => this.closeMessage(),
      audio: () => this.audio(),
      loadOnce: (enqueue) => this.loadOnce(enqueue),
      assetsBase: '',
      held: (button) => this.keyboard?.isDown(button) ?? false,
    };
  }

  /** La tragaperras de líneas (ver overworld/LineSlotsScreen.ts). */
  async playLineSlots(game: LineSlotsGame, view: GameCornerView): Promise<void> {
    await playLineSlots(this.gameCornerHost(), game, view);
  }

  /** Una escena de cine en 3D (ver overworld/FilmScreen.ts). */
  async playFilm(film: Film): Promise<void> {
    await playFilm(this.gameCornerHost(), film);
  }

  /** Una foto, con la cámara centrada en el grupo y no en el jugador (ver overworld/PhotoScreens.ts). */
  async showPhoto(view: { readonly shutter?: string; readonly caption?: string; readonly many?: boolean }): Promise<number> {
    await this.panCamera({ ...PHOTO_CENTER, frames: 0 });
    const next = await showPhoto(this.gameCornerHost(), view);
    await this.panCamera(null);
    return next;
  }

  /** Las cápsulas de las Poké Balls (ver overworld/SealCaseScreen.ts). */
  openSealCase(box: SealCaseController, at: number): Promise<{ readonly capsule: number } | null> {
    return openSealCase(this.gameCornerHost(), box, at);
  }

  /** Viste a un Pokémon (ver overworld/DressUpScreen.ts). */
  openDressUp(box: DressUpController): Promise<FashionPhoto | null> {
    return openDressUp(this.gameCornerHost(), box);
  }

  /** La foto de un Pokémon vestido (ver overworld/DressUpScreen.ts). */
  showFashionPhoto(photo: FashionPhoto, view: { readonly picture: string; readonly title: string }): Promise<void> {
    return showFashionPhoto(this.gameCornerHost(), photo, view);
  }

  /** El tablero de las zonas del Safari (ver overworld/SafariAreaScreens.ts). */
  openAreaBoard(board: AreaBoardController): Promise<void> {
    return openAreaBoard(this.gameCornerHost(), board);
  }

  /** Los objetos que se pueden poner en la zona (ver overworld/SafariAreaScreens.ts). */
  openAreaObjects(list: AreaObjectsController): Promise<number | null> {
    return openAreaObjects(this.gameCornerHost(), list);
  }

  /** Vuelve a poner lo que hay suelto por el mapa, que ha cambiado. */
  async refreshMachines(machines: readonly MapMachine[]): Promise<void> {
    await this.machineLayer().show(machines, (variable) => (this.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.session.player?.getVar(variable) ?? 0);
  }

  /** El álbum de fotos (ver overworld/PhotoScreens.ts). */
  openPhotoAlbum(album: PhotoAlbumController, at: number): Promise<number | null> {
    return openPhotoAlbum(this.gameCornerHost(), album, at);
  }

  /** Las tarjetas de rascar (ver overworld/ScratchCardsScreen.ts). */
  async playScratchCards(cards: readonly ScratchCard[], view: ScratchCardsView): Promise<void> {
    await playScratchCards(this.gameCornerHost(), cards, view);
  }

  /** El puzle de piezas (ver overworld/TilePuzzleScreen.ts). Devuelve si se ha resuelto. */
  async playTilePuzzle(game: TilePuzzleGame, view: { readonly index: number; readonly sounds: TilePuzzleRules['sounds'] }): Promise<boolean> {
    return playTilePuzzle(this.gameCornerHost(), game, view);
  }

  /** Un cartel dibujado en medio de la pantalla (OpenAlphHiddenRoom), hasta que se pulsa A o B. */
  async showPlaque(picture: string): Promise<void> {
    const key = `asset:${picture}`;
    await this.loadOnce(() => {
      if (!this.textures.exists(key)) this.load.image(key, picture);
    });
    const plaque = this.add.image(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2, key).setScrollFactor(0).setDepth(DEPTH.ui - 40);
    try {
      await this.waitForButton();
    } finally {
      plaque.destroy();
    }
  }

  /** El juego de levantar cartas (ver overworld/FlipCardsScreen.ts). */
  async playFlipCards(game: FlipCardsGame, view: GameCornerView): Promise<void> {
    await playFlipCards(this.gameCornerHost(), game, view);
  }

  /** Tragaperras del Casino (ver overworld/GameCorner.ts). */
  async playSlotMachine(game: SlotMachineGame, view: GameCornerView): Promise<void> {
    await playSlotMachine(this.gameCornerHost(), game, view);
  }

  /** Ruleta del Casino. */
  async playRoulette(game: RouletteGame, view: GameCornerView): Promise<void> {
    await playRoulette(this.gameCornerHost(), game, view);
  }

  /**
   * Escena de eclosión (egg_hatch.c): el huevo tiembla tres veces y se agrieta (con trozos de cáscara), espera,
   * la pantalla se funde a blanco con una lluvia de trozos y el estallido, y aparece el Pokémon. Los tiempos son
   * los de SpriteCB_Egg_Shake1..3, WaitHatch, Hatch y Reveal (en fotogramas de 60 Hz).
   */
  async playEggHatch(speciesId: string, shiny: boolean, personality: number, gender?: string): Promise<void> {
    const leaveHelp = enterHelp(this, { place: () => null });
    const frames = (n: number): number => Math.round((n * 1000) / 60);
    const eggKey = 'egg:hatch';
    const shardKey = 'egg:shard';
    const catalog = this.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog | undefined;
    const look = appearanceSpeciesId(catalog?.species.get(speciesId), speciesId, personality);
    const lookSpecies = catalog?.species.get(look);
    // Con P_GENDER_DIFFERENCES, la hembra sale con su sprite.
    const sprites = lookSpecies ? monSprites(lookSpecies, gender ? { gender } : {}) : null;
    const frontPath = sprites ? (shiny ? sprites.frontShiny : sprites.front) : `pokemon/${look}/front.png`;
    const monKey = `hatchmon:${frontPath}`;
    await this.loadOnce(() => {
      if (!this.textures.exists(eggKey)) this.load.spritesheet(eggKey, 'pokemon/egg/hatch.png', { frameWidth: 32, frameHeight: 32 });
      if (!this.textures.exists(shardKey)) this.load.spritesheet(shardKey, 'pokemon/egg/shard.png', { frameWidth: 8, frameHeight: 8 });
      if (!this.textures.exists(monKey)) this.load.spritesheet(monKey, frontPath, { frameWidth: 64, frameHeight: 64 });
    }).catch(() => undefined);
    const cx = SCREEN_WIDTH / 2;
    const cy = SCREEN_HEIGHT / 2 - 16;
    const bg = this.add.rectangle(cx, SCREEN_HEIGHT / 2, SCREEN_WIDTH, SCREEN_HEIGHT, 0x101828);
    const egg = this.textures.exists(eggKey) ? this.add.sprite(cx, cy + 16, eggKey, 0) : null;
    const mon = this.textures.exists(monKey) ? this.add.sprite(cx, cy + 9, monKey, 0).setVisible(false) : null;
    const white = this.add.rectangle(cx, SCREEN_HEIGHT / 2, SCREEN_WIDTH, SCREEN_HEIGHT, 0xffffff).setAlpha(0);
    const container = this.add.container(0, 0, [bg, ...(egg ? [egg] : []), ...(mon ? [mon] : []), white]).setScrollFactor(0).setDepth(DEPTH.ui - 1);
    const audio = this.audio();
    const mapMusic = this.shownMap?.data.music ?? null;
    // Task_EggHatchPlayBGM: la melodía corta y, un segundo después, la de la evolución.
    const music = (await (this.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.queries.gameConfig())?.audio;
    if (music?.evolutionIntro) audio?.playMusic(music.evolutionIntro, { loop: false });
    // CreateRandomEggShardSprite: un trozo sale hacia arriba con velocidad al azar y cae.
    const shard = (): void => {
      if (!egg || !this.textures.exists(shardKey)) return;
      const piece = this.add.image(egg.x, egg.y - 8, shardKey, Math.floor(Math.random() * 4));
      container.addAt(piece, container.list.length - 1);
      const vx = (Math.random() * 2 - 1) * 40;
      const up = 30 + Math.random() * 30;
      this.tweens.add({ targets: piece, x: piece.x + vx, duration: 700, ease: 'Linear' });
      this.tweens.add({ targets: piece, y: piece.y - up, duration: 300, ease: 'Quad.easeOut', yoyo: true, onComplete: () => this.tweens.add({ targets: piece, y: piece.y + 120, duration: 500, ease: 'Quad.easeIn', onComplete: () => piece.destroy() }) });
    };
    // Una sacudida: `length` fotogramas con x2 = Sin(idx, amp), y la grieta en el fotograma 15.
    const shake = async (length: number, amplitude: number, crack: number, shards: number): Promise<void> => {
      let idx = 0;
      for (let t = 1; t <= length; t++) {
        idx = (idx + 20) & 0xff;
        if (egg) egg.x = cx + Math.round(Math.sin((idx / 256) * Math.PI * 2) * amplitude);
        if (t === 15) {
          audio?.playSound('se_ball');
          egg?.setFrame(crack);
          for (let i = 0; i < shards; i++) shard();
        }
        await this.wait(frames(1));
      }
      if (egg) egg.x = cx;
    };
    try {
      await this.wait(frames(60));
      if (music?.evolution) audio?.playMusic(music.evolution);
      await shake(20, 1, 1, 1);
      await this.wait(frames(30));
      await shake(20, 2, 2, 0);
      await this.wait(frames(30));
      await shake(38, 2, 3, 2);
      await this.wait(frames(50));
      // Fundido a blanco con la lluvia de 16 trozos y el estallido.
      for (let i = 0; i < 16; i++) shard();
      await new Promise<void>((resolve) => this.tweens.add({ targets: white, alpha: 1, duration: frames(32), onComplete: () => resolve() }));
      audio?.playSound('se_egg_hatch');
      egg?.setVisible(false);
      // Aparece el Pokémon (BATTLER_AFFINE_EMERGE) y sube 9 píxeles mientras vuelve el color.
      if (mon) {
        mon.setVisible(true).setScale(0.3);
        this.tweens.add({ targets: mon, scale: 1, y: cy, duration: frames(10) });
      }
      await this.wait(frames(8));
      await new Promise<void>((resolve) => this.tweens.add({ targets: white, alpha: 0, duration: frames(32), onComplete: () => resolve() }));
      void audio?.playCry(speciesId);
      if (mon) animateFront(this, mon, look);
      await this.wait(frames(70));
    } finally {
      leaveHelp();
      container.destroy();
      if (mapMusic) audio?.playMusic(mapMusic);
    }
  }

  /** La pose del jugador y la franja con el Pokémon (FLDEFF_FIELD_MOVE_SHOW_MON). */
  async showFieldMoveMon(mon: PokemonData, options: { readonly pose: boolean }): Promise<void> {
    const catalog = this.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog | undefined;
    const species = catalog ? lookSpecies(catalog, mon) : undefined;
    const path = (mon.shiny ? species?.sprites.frontShiny : species?.sprites.front) ?? `pokemon/${mon.speciesId}/front.png`;
    const key = `fieldmon:${path}`;
    await this.loadOnce(() => {
      if (!this.textures.exists(key)) this.load.spritesheet(key, path, { frameWidth: 64, frameHeight: 64 });
      for (const [k, file] of [['field:streaks', 'field_move_streaks'], ['field:streaks_indoors', 'field_move_streaks_indoors']] as const)
        if (!this.textures.exists(k)) this.load.image(k, `field_effects/${file}.png`);
    }).catch(() => undefined);
    if (!this.textures.exists(key)) return;
    const host = this.playerFx();
    const restore = options.pose && host ? await fieldMovePose(host) : null;
    // IsMapTypeOutdoors: Ruta, pueblo, ciudad, submarino y las rutas marítimas.
    await showMonBand(this, { mon: key, outdoors: isOutdoorMapType(this.shownMap?.data.mapType), cry: () => void this.audio()?.playCry(species?.id ?? mon.speciesId) });
    restore?.();
  }

  /** El jugador embiste el árbol de delante dos veces; a cada golpe tiembla el suelo y caen hojas de la copa. */
  async playTreeShake(tree: TilePositionData, facing: Direction): Promise<void> {
    const actor = this.player;
    if (!actor) return;
    // Hacia dónde se lanza: un tercio de casilla y vuelta.
    const [dx, dy] = [facing === 'left' ? -5 : facing === 'right' ? 5 : 0, facing === 'up' ? -5 : facing === 'down' ? 5 : 0];
    const { x, y } = actor;
    for (let blow = 0; blow < 2; blow++) {
      // Ida rápida, golpe y regreso a su sitio.
      await new Promise<void>((resolve) => void this.tweens.add({ targets: actor, x: x + dx, y: y + dy, duration: 4 * FRAME_MS, yoyo: true, onComplete: () => resolve() }));
      actor.setPosition(x, y);
      this.cameras.main.shake(8 * FRAME_MS, 0.008);
      // Las hojas, en el árbol y en la copa, que está una casilla más arriba.
      void this.playFieldEffect('secret_power_tree', tree, 0);
      void this.playFieldEffect('secret_power_tree', { x: tree.x, y: tree.y - 1 }, 4);
      await this.wait(16 * FRAME_MS);
    }
    // Hasta que cae la última hoja: cinco dibujos de ocho fotogramas, menos lo que ya se ha esperado.
    await this.wait(28 * FRAME_MS);
  }

  /** Treparrocas: a lomos del Pokémon, tramo a tramo, levantando polvo (RockClimb_Ride). */
  async playRockClimb(step: { readonly kind: 'mount' | 'ride' | 'dismount'; readonly to: TilePositionData; readonly facing: Direction }): Promise<void> {
    if (!this.player) return;
    if (step.kind === 'mount') {
      await this.loadOnce(() => {
        if (!this.textures.exists(charTexture('rock_climb_blob'))) this.load.spritesheet(charTexture('rock_climb_blob'), 'characters/rock_climb_blob.png', { frameWidth: 32, frameHeight: 32 });
      }).catch(() => undefined);
      this.setSurfing(true);
      if (this.surfBlob && this.textures.exists(charTexture('rock_climb_blob'))) this.surfBlob.setTexture(charTexture('rock_climb_blob'), characterFrame(step.facing));
      return this.jumpTo(step.to, step.facing);
    }
    const from = this.tileOf(this.player);
    if (step.kind === 'ride') {
      void this.playFieldEffect('rock_climb_dust', from, 0);
      return this.walkActor(this.player, step.to, step.facing, RUN_STEP_MS);
    }
    void this.playFieldEffect('rock_climb_dust', from, 0);
    this.setSurfing(false);
    await this.jumpTo(step.to, step.facing);
  }

  /** La pose de usar un movimiento de campo, sin Pokémon (FLDEFF_USE_VS_SEEKER). */
  async playPlayerPose(): Promise<void> {
    const host = this.playerFx();
    if (host) (await fieldMovePose(host))();
  }

  private dowsingFx: DowsingFx | null = null;
  /** El Zahorí que se lleva puesto, sobre el jugador. */
  async showDowsing(view: { readonly state: DowsingState; readonly sounds: boolean } | null): Promise<void> {
    this.dowsingFx ??= new DowsingFx(this, (q) => this.loadOnce(q), () => this.player, () => this.gender, () => void this.audio()?.playSound('se_itemfinder'));
    await this.dowsingFx.show(view);
  }

  private itemCard: { destroy(): void }[] = [];
  /** ScriptShowItemDescription: el objeto y lo que hace en una ventana arriba; si ya se conocía, solo su dibujo en el cuadro. */
  async showItemDescription(view: { readonly icon: string; readonly description: string | null } | null): Promise<void> {
    for (const o of this.itemCard.splice(0)) o.destroy();
    if (!view) return;
    const key = `items:${view.icon}`;
    if (!this.textures.exists(key)) await this.loadOnce(() => this.load.image(key, view.icon)).catch(() => undefined);
    const depth = DEPTH.ui + 5;
    const icon = (x: number, y: number): void => {
      if (this.textures.exists(key)) this.itemCard.push(this.add.image(x, y, key).setScrollFactor(0).setDepth(depth + 1));
    };
    if (view.description === null) return icon(209, 136);
    const lines = wrapText('small', view.description.replace(/\n/g, ' '), 196);
    this.itemCard.push(
      new GbaWindow(this, { left: 1, top: 1, width: 28, height: 3 }, { depth }),
      new GbaText(this, 36, 8 + (lines.includes('\n') ? 0 : 4), lines, { font: 'small', colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 1),
    );
    icon(22, 20);
  }

  /** Cómo se va o llega el jugador (caer, Vuelo, Teletransporte, la Cuerda Huida, la arena de Lavaridge). */
  async playWarpEffect(effect: WarpEffect, phase: 'out' | 'in'): Promise<void> {
    const host = this.playerFx();
    if (host) await (phase === 'out' ? leaveWith(host, effect) : arriveWith(host, effect));
  }

  /** Lo que necesitan del mapa los efectos del jugador; `null` si no está. */
  private playerFx(): PlayerFxHost | null {
    const player = this.player;
    if (!player) return null;
    const set = this.playerSheets();
    const texture = (id: string | undefined): string => (id ? charTexture(id) : '');
    const camera = this.cameras.main;
    const base = CHARACTER_FRAME.height / 2 - TILE_SIZE / 2;
    let still = false;
    return {
      scene: this,
      audio: this.audio(),
      player,
      gender: this.gender,
      look: { normal: texture(set['normal']), riding: texture(set['surfing']), pose: texture(set['field_move']) },
      load: (enqueue) => this.loadOnce(enqueue).catch(() => undefined),
      face: (direction) => this.faceActor(player, direction),
      facing: () => (player.getData('facing') as Direction | undefined) ?? 'down',
      effect: (name) => void this.playFieldEffect(name, this.tileOf(player), 0),
      march: (direction, ms) => this.walkInPlaceActor(player, direction, ms),
      jump: (direction) => this.playStep(player, { kind: 'jump', direction, distance: 1 }),
      freeze: (on) => {
        if (on) camera.stopFollow();
        else {
          camera.stopFollow();
          camera.startFollow(player, true, 1, 1, 0, base);
        }
        still = on;
      },
      pan: (y) => {
        if (still) camera.setScroll(camera.scrollX, this.panFrom(camera, y));
        else camera.setFollowOffset(0, base - y);
      },
    };
  }

  /** La posición de la cámara parada sin el temblor anterior, más el nuevo. */
  private panned = 0;
  /** Cuánto hay que mover la cámara para apartarla esos píxeles. */
  private panFrom(camera: Phaser.Cameras.Scene2D.Camera, y: number): number {
    const to = camera.scrollY - this.panned + y;
    this.panned = y;
    return to;
  }

  /** Bocadillo sobre la cabeza ("!", "?" o corazón). */
  /**
   * Bocadillo del original (FldEff_ExclamationMarkIcon de trainer_see.c): 16 px por encima del centro del
   * personaje, que salta (velocidad -5 que va frenando) y se queda hasta que acaba su animación (60 fotogramas).
   */
  private async emote(actor: Actor, kind: 'exclamation' | 'question' | 'heart' | 'double_exclamation' | 'x'): Promise<void> {
    const key = `field_effects:emotion_${kind}`;
    await this.loadOnce(() => {
      if (!this.textures.exists(key)) this.load.image(key, `field_effects/emotion_${kind}.png`);
    });
    const y0 = actor.y - CHARACTER_FRAME.height / 2 - 16;
    const bubble = this.add.image(actor.x, y0, key).setDepth(DEPTH.overhead + 1);
    let offset = 0;
    let velocity = -5;
    const timer = this.time.addEvent({
      delay: 1000 / 60,
      repeat: 59,
      callback: () => {
        offset += velocity;
        velocity = Math.min(0, velocity + 1);
        bubble.setPosition(actor.x, actor.y - CHARACTER_FRAME.height / 2 - 16 + offset);
      },
    });
    await this.wait(1000);
    timer.remove(false);
    bubble.destroy();
  }

  // -------------------------------------------------------------- utilidades

  /** Espera ese tiempo. */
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

/** Mientras está activo, el overworld no se ve (cámara transparente) aunque se dibuje un mapa. */
const HOLD_BLACK_KEY = 'pokejs.overworld.holdBlack';

/**
 * Deja el overworld en negro hasta que una escena lo muestre (`OverworldCutscene.reveal`): así, al acabar la
 * presentación del profesor, no se ve el mapa de la partida nueva mientras carga.
 */
export const holdOverworldBlack = (game: Phaser.Game): void => {
  game.registry.set(HOLD_BLACK_KEY, true);
  const scene = game.scene.getScene(SCENE_KEYS.overworld) as OverworldScene | null;
  scene?.cameras?.main?.setAlpha(0);
};

/**
 * Escena en el mapa de la partida (cada juego pone las suyas; p. ej. el camión de `emerald/`). Mientras
 * dura, el jugador no se mueve; al acabar, la cámara vuelve a seguirle.
 */
export const runOverworldCutscene = (game: Phaser.Game, play: (cutscene: OverworldCutscene) => Promise<void>): Promise<void> => {
  const scene = game.scene.getScene(SCENE_KEYS.overworld) as OverworldScene | null;
  if (scene) return scene.runCutscene(play);
  game.registry.set(HOLD_BLACK_KEY, false);
  return Promise.resolve();
};
