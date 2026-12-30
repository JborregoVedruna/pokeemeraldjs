import { feature, featureOn } from '../../domain/config/Features';
import type { GameConfig } from '../../domain/config/GameConfig';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import type { Species } from '../../domain/pokemon/Species';
import type { OverworldEngine, WildEncounter } from '../../domain/services/OverworldEngine';
import type { MovementStep } from '../../domain/scripting/Movement';
import type { EncounterContext } from '../../domain/world/LeadPokemon';
import { lureActive, repelLevel, scaresAway } from '../../domain/world/LeadPokemon';
import { oppositeDirection, type Direction } from '../../domain/world/Direction';
import { directionTo } from '../../domain/world/Follower';
import { shinyOdds } from '../../domain/world/EncounterRules';
import { Collision, isSurfable, isTallGrass, wildEncounterMethod } from '../../domain/world/TileBehavior';
import { TilePosition, type TilePositionData } from '../../domain/world/TilePosition';
import { calmMood, spawnOffset, visibleWildTurn, type VisibleWild, type VisibleWildConfig, type WildBehavior, type WildMood } from '../../domain/world/VisibleWild';
import type { MapObjectEvent } from '../../domain/world/WorldMap';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { GameSession } from '../session/GameSession';

const FRAME_MS = 1000 / 60;
const DELTA: Readonly<Record<Direction, readonly [number, number]>> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
/** Fuera de esto, un objeto ya no se ve y se quita (RemoveObjectEventIfOutsideView). */
const VIEW = { x: 9, y: 8 } as const;

interface Creature {
  readonly info: VisibleWild & { readonly mon?: PokemonData };
  readonly behavior: WildBehavior;
  readonly mood: WildMood;
  /** Orden en el que salieron: el menor es el más viejo. */
  readonly born: number;
  nextAt: number;
  moving: boolean;
}

/** Lo que hace falta de los demás para crear uno. */
export interface VisibleWildSource {
  now(): number;
  context(): Promise<EncounterContext>;
  /** El errante que anda por aquí, si toca (TryStartRoamerEncounter): cuál y su nivel. */
  roamer(): Promise<{ readonly index: number; readonly mon: PokemonData } | null>;
  /** El del brote, si toca (DoMassOutbreakEncounterTest). */
  outbreak(): Promise<{ readonly species: string; readonly level: number } | null>;
  /** El salvaje de una instalación (Pirámide, Pike) si se está en ella; undefined: aquí no hay instalación. */
  facility(): Promise<PokemonData | null | undefined>;
  /** Un sitio de pesca raro (`rareFishing`): el que sale ahí. */
  rareFishing(at: TilePositionData): Promise<WildEncounter | null>;
  /** Choca con el jugador: empieza su script. */
  trigger(localId: number): Promise<void>;
}

/**
 * Los salvajes que se ven en el mapa (WE_OW_ENCOUNTERS, wild_encounter_ow.c): salen solos en las casillas con encuentros de
 * la pantalla, andan cada uno a su manera y, al chocar con uno, empieza el combate.
 */
export class VisibleWildService {
  private readonly creatures = new Map<number, Creature>();
  private countdownUntil = 0;
  private births = 0;
  private species: ReadonlyMap<string, Species> | null = null;

  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly overworld: OverworldEngine,
    private readonly presenter: IRendererPort,
    private readonly audio: IAudioPort,
    private readonly random: IRandomPort,
    private readonly gameConfig: () => Promise<GameConfig>,
    private readonly source: VisibleWildSource,
  ) {}

  /** El salvaje a la vista con ese número de objeto. */
  at(localId: number): VisibleWild | null {
    return this.creatures.get(localId)?.info ?? null;
  }

  /** El que está en esa casilla. */
  in(at: TilePositionData): number | null {
    for (const id of this.creatures.keys()) {
      const o = this.session.objects.get(id);
      if (o?.visible && o.x === at.x && o.y === at.y) return id;
    }
    return null;
  }

  /** ¿Chocar con uno empieza el combate? (con `repelStopsCollision`, no si hay un Repelente). */
  async collides(): Promise<boolean> {
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    return !(feature(config, 'visibleWild.repelStopsCollision') && repelLevel(player, config) !== null);
  }

  // ------------------------------------------------------------------ el mapa

  private carried: { readonly creature: Creature; readonly event: MapObjectEvent; readonly x: number; readonly y: number; readonly facing: Direction }[] = [];
  /** Se deja el mapa: cruzando a pie, los que se ven siguen ahí. */
  leavingMap(): void {
    this.carried = [...this.creatures].flatMap(([id, creature]) => {
      const o = this.session.objects.get(id);
      return o?.visible ? [{ creature, event: o.event, x: o.x, y: o.y, facing: o.facing }] : [];
    });
    this.creatures.clear();
  }

  /** `shift`: lo que cambian las coordenadas al cruzar a pie; null al llegar de otra manera. */
  async onMapLoaded(shift: { readonly dx: number; readonly dy: number } | null): Promise<void> {
    const carried = this.carried;
    this.carried = [];
    const config = await this.gameConfig();
    const type = this.session.currentMap?.data.mapType;
    if (!shift || !feature(config, 'visibleWild.enabled') || (feature(config, 'visibleWild.despawnInTowns') && (type === 'town' || type === 'city'))) return;
    for (const c of carried) {
      const at = { x: c.x + shift.dx, y: c.y + shift.dy };
      this.creatures.set(c.event.localId, { ...c.creature, moving: false });
      this.session.wildIds.add(c.event.localId);
      this.session.objects.set(c.event.localId, { event: { ...c.event, at }, ...at, facing: c.facing, homeFacing: c.facing, visible: true });
    }
  }

  /** Quita uno (OnOverworldWildEncounterDespawn). `quiet`: sin efecto, porque no se le ve. */
  async despawn(localId: number, quiet = false): Promise<void> {
    const creature = this.creatures.get(localId);
    const object = this.session.objects.get(localId);
    this.creatures.delete(localId);
    this.session.wildIds.delete(localId);
    this.session.objects.delete(localId);
    if (!object) return;
    await this.presenter.setObjectVisible(localId, false, null);
    if (quiet || !creature) return;
    const config = await this.gameConfig();
    void this.burst(object, false);
    if (feature(config, 'visibleWild.despawnSound') && config.visibleWild) this.audio.playSound(config.visibleWild.sounds.flee);
  }

  /** DespawnAllOverworldWildEncounters. */
  async clear(): Promise<void> {
    for (const id of [...this.creatures.keys()]) await this.despawn(id);
  }

  // ------------------------------------------------------------------ cada poco

  /** UpdateOverworldWildEncounter y el turno de cada uno: se llama con el jugador libre y mientras anda. */
  async tick(playerRushes = false): Promise<void> {
    const config = await this.gameConfig();
    const settings = config.visibleWild;
    const player = this.session.requirePlayer();
    const map = this.session.currentMap;
    if (!settings || !map) return;
    const inPyramid = /BattlePyramid/.test(String(map.id));
    const inPike = /BattlePike/.test(String(map.id));
    const off = !feature(config, 'visibleWild.enabled') || featureOn(config, 'visibleWild.disabledFlag', player) || featureOn(config, 'encounters.disabledFlag', player)
      || (inPyramid && !feature(config, 'visibleWild.inPyramid')) || (inPike && !feature(config, 'visibleWild.inPike'));
    if (off) {
      if (this.creatures.size > 0) await this.clear();
      return;
    }
    await this.leave();
    const now = this.source.now();
    for (const [id, creature] of [...this.creatures]) if (!creature.moving && now >= creature.nextAt) void this.act(id, creature, config, settings, playerRushes);
    if (now < this.countdownUntil) return;
    const spawned = await this.trySpawn(config, settings);
    const lure = lureActive(player) && this.creatures.size < settings.localIds.length;
    const full = feature(config, 'visibleWild.replaceOldest') && this.creatures.size >= settings.localIds.length;
    const frames = lure ? 0 : spawned && full ? settings.spawn.replacement : settings.spawn.minimum + (spawned ? settings.spawn.perActive * this.creatures.size : 0);
    this.countdownUntil = now + frames * FRAME_MS;
  }

  /** Los que ya no se ven, y los que ahuyenta el Repelente. */
  private async leave(): Promise<void> {
    const player = this.session.requirePlayer();
    const repel = repelLevel(player, await this.repository.getGameConfig());
    const at = player.position;
    for (const [id, creature] of [...this.creatures]) {
      const o = this.session.objects.get(id);
      if (!o) this.creatures.delete(id);
      else if (creature.info.keeps && this.session.requireMap().contains(TilePosition.of(o.x, o.y))) continue;
      else if (Math.abs(o.x - at.x) > VIEW.x || Math.abs(o.y - at.y) > VIEW.y) await this.despawn(id, true);
      else if (repel !== null && creature.info.level < repel) await this.despawn(id);
    }
  }

  /** ¿Hay alguien en esa casilla, quitando a `except`? */
  private occupied(x: number, y: number, except: number | null = null): boolean {
    const p = this.session.requirePlayer().position;
    if (p.x === x && p.y === y) return true;
    for (const [id, o] of this.session.objects) if (id !== except && o.visible && o.x === x && o.y === y) return true;
    return false;
  }

  /** Un intento de que salga uno. */
  private async trySpawn(config: GameConfig, settings: VisibleWildConfig): Promise<boolean> {
    const player = this.session.requirePlayer();
    const map = this.session.effectiveMap();
    let slot = settings.localIds.find((id) => !this.creatures.has(id));
    const full = slot === undefined;
    if (full) {
      if (!feature(config, 'visibleWild.replaceOldest')) return false;
      slot = [...this.creatures].filter(([, c]) => !c.info.keeps).sort((a, b) => a[1].born - b[1].born)[0]?.[0];
      if (slot === undefined) return false;
    }
    const mode = player.data.movementMode;
    const zone = mode === 'surf' || mode === 'underwater' ? 'water' : 'land';
    const offset = spawnOffset(settings.spawn, zone === 'water', this.random);
    const at = TilePosition.of(player.position.x + offset.dx, player.position.y + offset.dy);
    if (!map.contains(at)) return false;
    const tile = map.tileAt(at);
    // ELEVATION_TRANSITION y ELEVATION_MULTI_LEVEL dan problemas.
    if (tile.elevation === 0 || tile.elevation === 15 || tile.collision !== Collision.Passable || this.occupied(at.x, at.y)) return false;
    const ready = await this.source.facility();
    if (ready === undefined && wildEncounterMethod(tile.behavior, mode === 'surf' ? 'surf' : mode === 'underwater' ? 'underwater' : 'land') === null) return false;
    const info = await this.pick(config, at, zone, ready ?? null);
    if (!info || (feature(config, 'visibleWild.specialOnly') && info.category === 'wild')) return false;
    if (info.level < (repelLevel(player, config) ?? 0) || scaresAway(player, info.level, this.random)) return false;
    this.species ??= (await this.repository.getAllSpecies()) as ReadonlyMap<string, Species>;
    if (!this.species.get(info.species)?.sprites.overworld) return false;
    if (full) await this.despawn(slot!);
    const facing = (['down', 'up', 'left', 'right'] as const)[this.random.nextInt(4)]!;
    const event: MapObjectEvent = {
      kind: 'npc', localId: slot!, at: at.toJSON(), facing, scriptId: settings.script, wild: true,
      graphicsId: `mon:${info.species}${info.female ? ':f' : ''}${info.shiny ? ':shiny' : ''}`,
    };
    const behavior = settings.behaviors[settings.species[info.species] ?? settings.defaultBehavior];
    if (!behavior) return false;
    this.creatures.set(slot!, { info, behavior, mood: calmMood(), born: this.births++, nextAt: this.source.now() + 16 * FRAME_MS, moving: false });
    this.session.wildIds.add(slot!);
    this.session.objects.set(slot!, { event, x: at.x, y: at.y, facing, homeFacing: facing, visible: true });
    await this.presenter.setObjectVisible(slot!, true, event);
    const sparkles = info.shiny && feature(config, 'visibleWild.shinySparkle');
    if (sparkles) this.audio.playSound(settings.sounds.shiny);
    else this.cry(info.species, at.toJSON(), settings);
    void this.burst(at, sparkles);
    return true;
  }

  /** CreateEnemyPartyOWE: qué sale: el errante, el del sitio de pesca raro, el del brote o uno de la tabla. */
  private async pick(config: GameConfig, at: TilePosition, zone: 'land' | 'water', facility: PokemonData | null): Promise<Creature['info'] | null> {
    const player = this.session.requirePlayer();
    const look = async (id: string, level: number, category: VisibleWild['category'], mon?: PokemonData): Promise<Creature['info']> => {
      const species = await this.repository.getSpecies(id as never);
      const odds = shinyOdds(config, player, {});
      const shiny = mon ? mon.shiny : 'forced' in odds ? odds.forced : Array.from({ length: odds.rerolls + 1 }).some(() => this.random.nextInt(4096) === 0);
      const ratio = species.genderRatio;
      const female = mon ? mon.gender === 'female' : ratio === 254 || (ratio > 0 && ratio < 254 && this.random.nextInt(256) < ratio);
      const keeps = (shiny && feature(config, 'visibleWild.keepShiny')) || (category === 'rare_fishing' && feature(config, 'visibleWild.keepRareFishing'));
      return { species: id, level, shiny, female, category, keeps, ...(mon ? { mon } : {}) };
    };
    if (facility) return look(String(facility.speciesId), facility.level, 'wild', facility);
    const roamer = await this.source.roamer();
    if (roamer && ![...this.creatures.values()].some((c) => typeof c.info.category === 'object')) return look(String(roamer.mon.speciesId), roamer.mon.level, { roamer: roamer.index }, roamer.mon);
    if (zone === 'water' && feature(config, 'visibleWild.rareFishingSpots')) {
      const rare = await this.source.rareFishing(at.toJSON());
      if (rare) return look(String(rare.slot.speciesId), rare.level, 'rare_fishing');
    }
    const outbreak = zone === 'land' ? await this.source.outbreak() : null;
    if (outbreak) return look(outbreak.species, outbreak.level, 'outbreak');
    const encounter = this.overworld.rollEncounter(player, this.session.effectiveMap(), zone, this.random, { guaranteed: true, context: await this.source.context() });
    return encounter ? look(String(encounter.slot.speciesId), encounter.level, 'wild') : null;
  }

  /** PlayOWECry: el grito, más bajo cuanto más lejos y del lado en el que está. */
  private cry(species: string, at: TilePositionData, settings: VisibleWildConfig): void {
    const player = this.session.requirePlayer().position;
    const rx = (settings.spawn.width - 1) / 2;
    const ry = (settings.spawn.height - 1) / 2;
    const dx = Math.max(-rx, Math.min(rx, at.x - player.x));
    const dy = Math.min(ry, Math.abs(at.y - player.y));
    const volume = 80 - Math.floor(((Math.abs(dx) + dy) * 30) / (rx + ry));
    const pan = 212 + Math.floor(((dx + rx) * 88) / (2 * rx)) - 256;
    void this.audio.playCry(species, { volume, pan });
  }

  /** El efecto con el que sale o se va (GetOWESpawnDespawnAnimType). */
  private async burst(at: TilePositionData, shiny: boolean): Promise<void> {
    const map = this.session.requireMap();
    const pos = TilePosition.of(at.x, at.y);
    const behavior = map.contains(pos) ? map.tileAt(pos).behavior : 'normal';
    const under = map.data.mapType === 'underwater';
    // gOverworldWildEncounterFieldEffectInfo: su yOffset, contado desde el centro de la casilla.
    const [name, dy]: readonly [string, number] = shiny ? ['shiny_sparkle', -8]
      : isTallGrass(behavior) || behavior === 'ash_grass' ? ['jump_tall_grass', 0]
        : behavior === 'long_grass' ? ['jump_long_grass', -8]
          : under ? ['bubbles', -8]
            : isSurfable(behavior) ? ['jump_big_splash', 0] : ['ground_impact_dust', 4];
    await this.presenter.playFieldEffect(name, at, 0, { dy });
  }

  // ------------------------------------------------------------------ andar

  /** El turno de uno. */
  private async act(id: number, creature: Creature, config: GameConfig, settings: VisibleWildConfig, playerRushes: boolean): Promise<void> {
    const object = this.session.objects.get(id);
    const map = this.session.effectiveMap();
    if (!object) return;
    const player = this.session.requirePlayer().position;
    const follower = this.session.followerId === null ? undefined : this.session.objects.get(this.session.followerId);
    const zoneOf = (x: number, y: number): 'land' | 'water' | null => {
      const at = TilePosition.of(x, y);
      if (!map.contains(at)) return null;
      const b = map.tileAt(at).behavior;
      return wildEncounterMethod(b, 'land') ?? wildEncounterMethod(b, 'surf') ?? wildEncounterMethod(b, 'underwater');
    };
    const here = zoneOf(object.x, object.y);
    const inside = map.contains(TilePosition.of(object.x, object.y));
    // CheckRestrictedOWEMovement.
    const anywhere = feature(config, 'visibleWild.chaseAnywhere') && creature.mood.aware;
    const allowed = (x: number, y: number): boolean => {
      const at = TilePosition.of(x, y);
      if (!map.contains(at)) return false;
      const tile = map.tileAt(at);
      const from = inside ? map.tileAt(TilePosition.of(object.x, object.y)).elevation : tile.elevation;
      if (tile.collision !== Collision.Passable || map.warpAt(at) || (from !== tile.elevation && from !== 0 && tile.elevation !== 0 && tile.elevation !== 15 && from !== 15)) return false;
      if (anywhere) return true;
      if (feature(config, 'visibleWild.stayInMap') && !inside) return false;
      return !(feature(config, 'visibleWild.stayInTiles') && here !== null && zoneOf(x, y) !== here);
    };
    const target = (d: Direction): readonly [number, number] => [object.x + DELTA[d][0], object.y + DELTA[d][1]];
    const isPlayer = (x: number, y: number): boolean => (player.x === x && player.y === y) || (!!follower?.visible && follower.x === x && follower.y === y);
    const elevation = (x: number, y: number): number => (map.contains(TilePosition.of(x, y)) ? map.tileAt(TilePosition.of(x, y)).elevation : 0);
    const turn = visibleWildTurn(object, object.facing, creature.behavior, creature.mood, {
      player, playerRushes, sameElevation: [0, 15].includes(elevation(player.x, player.y)) || elevation(player.x, player.y) === elevation(object.x, object.y),
      free: (d) => { const [x, y] = target(d); return allowed(x, y) && !this.occupied(x, y, id); },
      facesPlayer: (d) => { const [x, y] = target(d); return allowed(x, y) && isPlayer(x, y); },
    }, settings, { fleeDespawn: feature(config, 'visibleWild.fleeDespawn'), stays: creature.info.keeps && feature(config, 'visibleWild.keepAgainstMovement') }, this.random);
    if (turn.kind === 'despawn') return this.despawn(id);
    if (turn.sound) this.audio.playSound(settings.sounds[turn.sound]);
    const steps: MovementStep[] = [];
    for (const step of turn.steps) {
      if (step.kind === 'walk') {
        const [x, y] = target(step.direction);
        object.facing = step.direction;
        if (isPlayer(x, y)) {
          await this.presenter.faceObject(id, step.direction);
          creature.nextAt = this.source.now() + 32 * FRAME_MS;
          if (await this.collides()) await this.source.trigger(id);
          return;
        }
        object.x = x;
        object.y = y;
      } else if (step.kind === 'face' || step.kind === 'walk_in_place' || step.kind === 'jump') object.facing = step.direction;
      steps.push(step);
    }
    creature.moving = true;
    await this.presenter.moveObject(id, steps).catch(() => undefined);
    creature.moving = false;
    creature.nextAt = this.source.now() + (turn.wait ?? 0) * FRAME_MS;
  }

  // ------------------------------------------------------------------ el combate

  /**
   * OWEApproachForBattle: llega hasta ponerse al lado del jugador (o del Pokémon que lo sigue) y se miran. Si algo le corta
   * el paso, se queda donde está.
   */
  async approach(localId: number): Promise<void> {
    const config = await this.gameConfig();
    const creature = this.creatures.get(localId);
    const object = this.session.objects.get(localId);
    if (!creature || !object || !feature(config, 'visibleWild.approachForBattle')) return;
    const beside = (at: TilePositionData): boolean => Math.abs(at.x - object.x) + Math.abs(at.y - object.y) <= 1;
    for (let guard = 0; guard < 12; guard++) {
      const player = this.session.requirePlayer().position;
      const follower = this.session.followerId === null ? undefined : this.session.objects.get(this.session.followerId);
      if (beside(player) || (follower?.visible && beside(follower))) return;
      const direction = directionTo(object, player);
      if (!direction) return;
      const [x, y] = [object.x + DELTA[direction][0], object.y + DELTA[direction][1]];
      if (this.occupied(x, y, localId)) return;
      Object.assign(object, { x, y, facing: direction });
      await this.presenter.moveObject(localId, [{ kind: 'walk', direction, speed: creature.behavior.activeSpeed }]);
    }
  }

  /** facetogether: el jugador y el salvaje se miran. */
  async faceEachOther(localId: number): Promise<void> {
    const object = this.session.objects.get(localId);
    const player = this.session.requirePlayer();
    const facing = object ? directionTo(player.position.toJSON(), object) : null;
    if (!object || !facing) return;
    this.session.player = player.face(facing);
    object.facing = oppositeDirection(facing);
    await Promise.all([this.presenter.faceObject('player', facing), this.presenter.faceObject(localId, object.facing)]);
  }

  /** StartWildBattleWithOWE: el que va a luchar deja de estar en el mapa. */
  async take(localId: number): Promise<Creature['info'] | null> {
    const info = this.creatures.get(localId)?.info ?? null;
    if (info) await this.despawn(localId, true);
    return info;
  }
}
