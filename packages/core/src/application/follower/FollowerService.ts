import { feature, featureNumber, featureOn } from '../../domain/config/Features';
import type { GameConfig } from '../../domain/config/GameConfig';
import type { BattleOutcome } from '../../domain/battle/BattleTypes';
import type { PlayerState } from '../../domain/player/PlayerState';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { appearanceSpeciesId } from '../../domain/pokemon/FormChanges';
import type { Species } from '../../domain/pokemon/Species';
import type { MovementStep } from '../../domain/scripting/Movement';
import { directionTo, firstLiveMon, followerReply, followStep, npcFollowerAbilities, type FollowerReply, type FollowersConfig, type NpcFollowerAbility } from '../../domain/world/Follower';
import { oppositeDirection, type Direction } from '../../domain/world/Direction';
import { isOutdoorMapType } from '../../domain/world/RegionMap';
import { Collision, forcedMovementFor, isSurfable, type TileBehavior } from '../../domain/world/TileBehavior';
import { TilePosition, type TilePositionData } from '../../domain/world/TilePosition';
import { timeOfDay } from '../../domain/world/TimeOfDay';
import type { MapObjectEvent } from '../../domain/world/WorldMap';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { GameSession } from '../session/GameSession';
import { FollowerTalk } from './FollowerTalk';

const DELTA: Readonly<Record<Direction, readonly [number, number]>> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** Cómo anda el jugador en el paso que sigue quien va detrás. */
export interface FollowedStep {
  readonly running: boolean;
  /** Anda despacio. */
  readonly creeping?: boolean;
  /** Salta un bordillo. */
  readonly jump?: boolean;
  /** La casilla lo empuja (corriente, hielo…). */
  readonly forced?: boolean;
}

/**
 * Quien sigue al jugador por el mapa: su primer Pokémon que puede luchar (OW_FOLLOWERS_ENABLED) o un personaje que un
 * script ha puesto a acompañarlo (FNPC_ENABLE_NPC_FOLLOWERS), que tiene preferencia. Es un objeto más del mapa, con el
 * número que le da el juego (FollowersConfig), así que se le habla y los scripts lo mueven como a cualquiera.
 */
export class FollowerService {
  /** Lo último que se comprobó del Pokémon: quién es y con qué aspecto va. */
  private shown: { readonly kind: 'pokemon' | 'npc'; readonly graphicsId: string } | null = null;
  /** El bocadillo que se está viendo. */
  private emoting: Promise<void> | null = null;
  /** Aspecto que ha copiado de un salvaje (OW_FOLLOWERS_COPY_WILD_PKMN), hasta que se vuelva a mirar. */
  private copied: string | null = null;

  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly presenter: IRendererPort,
    private readonly random: IRandomPort,
    private readonly gameConfig: () => Promise<GameConfig>,
    private readonly env: Omit<ConstructorParameters<typeof FollowerTalk>[4], 'behaviorAt'> & { mapMusic(): string | null },
  ) {
    this.scenes = new FollowerTalk(session, repository, presenter, random, { ...env, behaviorAt: (x, y) => this.behaviorAt(x, y) });
  }

  /** Lo que hace al hablarle, en los juegos con sus propias escenas, y su ánimo. */
  private readonly scenes: FollowerTalk;

  // ------------------------------------------------------------------ quién es

  /** El personaje que acompaña al jugador, si el juego los tiene. */
  private npc(config: GameConfig, player: PlayerState) {
    return feature(config, 'followerNpc.enabled') ? player.data.npcFollower ?? null : null;
  }

  /** Lo que el acompañante deja hacer (sin acompañante, todo): CheckFollowerNPCFlag. */
  async allows(ability: NpcFollowerAbility): Promise<boolean> {
    const npc = this.npc(await this.gameConfig(), this.session.requirePlayer());
    return !npc || npc.can[ability];
  }

  /** Lo mismo para el script del agua que se lanza al pulsar A (Surf, Cascada, Buceo). */
  async allowsWater(mode: string, script: string, config: GameConfig): Promise<boolean> {
    const { surf, waterfall, dive, emerge } = config.field.scripts;
    const ability: NpcFollowerAbility | null = script === surf ? 'surf' : script === waterfall ? 'waterfall' : script === dive || script === emerge || mode === 'underwater' ? 'dive' : null;
    return !ability || this.allows(ability);
  }

  /** El hueco del equipo del Pokémon que sigue (o seguiría) al jugador, o -1. */
  leaderIndex(config: GameConfig, player: PlayerState = this.session.requirePlayer()): number {
    const species = featureNumber(config, 'followers.allowedSpecies', player);
    const level = featureNumber(config, 'followers.allowedMetLevel', player);
    const location = featureNumber(config, 'followers.allowedMetLocation', player);
    const asks = (id: 'followers.allowedSpecies' | 'followers.allowedMetLevel' | 'followers.allowedMetLocation'): boolean => feature(config, id) !== null;
    return firstLiveMon(player.data.party, (m) =>
      (!asks('followers.allowedSpecies') || this.numberOf(m.speciesId) === species)
      && (!asks('followers.allowedMetLevel') || m.met?.level === level)
      && (!asks('followers.allowedMetLocation') || (config.followers?.mapSections.indexOf(m.met?.mapSection ?? '') ?? -1) === location));
  }
  private species: ReadonlyMap<string, Species> | null = null;
  /** El número de Pokédex de una especie; −1 si no existe. */
  private numberOf(id: string): number {
    return this.species?.get(id)?.nationalDex ?? -1;
  }

  /** La especie con la que se le ve: la letra de Unown y, si el juego lo quiere, la forma del clima. */
  private lookOf(config: GameConfig, mon: PokemonData): Species | undefined {
    const own = this.species?.get(appearanceSpeciesId(this.species.get(mon.speciesId), mon.speciesId, mon.personality)) ?? this.species?.get(mon.speciesId);
    if (!own) return undefined;
    const forms = feature(config, 'followers.weatherForms') ? config.followers?.weatherForms[String(own.id)] : undefined;
    const form = forms ? forms[this.session.weather] ?? forms['none'] : undefined;
    return (form ? this.species?.get(form) : undefined) ?? own;
  }

  /** GetFollowerInfo y las condiciones de UpdateFollowingPokemon: quién debe ir detrás ahora, o null. */
  private async wanted(): Promise<{ readonly kind: 'pokemon' | 'npc'; readonly graphicsId: string } | null> {
    const config = await this.gameConfig();
    const followers = config.followers;
    const player = this.session.requirePlayer();
    const map = this.session.currentMap;
    if (!followers || !map) return null;
    const npc = this.npc(config, player);
    if (npc) {
      const mode = player.data.movementMode;
      const sprite = mode === 'walk' || mode === 'run' ? undefined : followers.npcSprites[npc.graphicsId]?.[mode];
      return { kind: 'npc', graphicsId: sprite || npc.graphicsId };
    }
    if (!feature(config, 'followers.enabled') || featureOn(config, 'followers.disabledFlag', player) || player.hasFlag(followers.hideFlag)) return null;
    this.species ??= (await this.repository.getAllSpecies()) as ReadonlyMap<string, Species>;
    const mon = player.data.party[this.leaderIndex(config, player)];
    const look = mon ? this.lookOf(config, mon) : undefined;
    if (!mon || !look?.sprites.overworld) return null;
    if (map.data.mapType === 'indoor' && (look.sprites.overworldSize ?? 32) > followers.indoorMaxSize) return null;
    return { kind: 'pokemon', graphicsId: `mon:${this.copied ?? look.id}${mon.gender === 'female' ? ':f' : ''}${mon.shiny ? ':shiny' : ''}` };
  }

  /** El dibujo con el que anda por el mapa uno del equipo, con su sexo y sus colores; `null` si no tiene. */
  async graphicsOf(mon: PokemonData): Promise<string | null> {
    this.species ??= (await this.repository.getAllSpecies()) as ReadonlyMap<string, Species>;
    const look = this.lookOf(await this.gameConfig(), mon);
    return look?.sprites.overworld ? `mon:${look.id}${mon.gender === 'female' ? ':f' : ''}${mon.shiny ? ':shiny' : ''}` : null;
  }

  /** Los ajustes del que sigue y su número de objeto en el mapa, o `null` si están apagados. */
  private async ids(): Promise<{ readonly followers: FollowersConfig; readonly id: number } | null> {
    const followers = (await this.gameConfig()).followers;
    return followers && this.shown ? { followers, id: this.shown.kind === 'npc' ? followers.npcLocalId : followers.localId } : null;
  }
  /** El objeto del mapa con ese número. */
  private state(id: number) {
    return this.session.objects.get(id);
  }

  /** Está en el mapa y se le ve. */
  get visible(): boolean {
    return this.session.followerId !== null && this.session.objects.get(this.session.followerId)?.visible === true;
  }

  // ------------------------------------------------------------------ aparecer y desaparecer

  /** Quita del mapa a quien sigue al jugador (RemoveFollowingPokemon). */
  async remove(silent = false): Promise<void> {
    const id = this.session.followerId;
    this.shown = null;
    this.session.followerId = null;
    if (id === null) return;
    const was = this.session.objects.get(id);
    this.session.objects.delete(id);
    if (was?.visible && !silent) await this.presenter.setObjectVisible(id, false, null);
  }

  /**
   * UpdateFollowingPokemon: si ha cambiado quién sigue al jugador (otro primero, otra forma, un personaje nuevo), el nuevo
   * empieza escondido en el sitio del jugador y sale cuando este ande.
   */
  async update(silent = false): Promise<void> {
    const next = await this.wanted();
    const id = this.session.followerId;
    if (next && this.shown?.graphicsId === next.graphicsId && this.shown.kind === next.kind && id !== null && this.session.objects.has(id)) return;
    // El personaje que se monta en la bici o en el agua con el jugador cambia de dibujo sin irse.
    const same = next?.kind === 'npc' && this.shown?.kind === 'npc' && id !== null ? this.session.objects.get(id) : undefined;
    const keep = same?.visible ? { x: same.x, y: same.y, facing: same.facing } : null;
    await this.remove(silent);
    if (!next) return;
    this.shown = next;
    const ids = await this.ids();
    if (!ids) return;
    const player = this.session.requirePlayer();
    const at = keep ?? { ...player.position.toJSON(), facing: player.facing };
    const npc = player.data.npcFollower;
    const mode = player.data.movementMode;
    const event: MapObjectEvent = {
      kind: 'npc', localId: ids.id, at: { x: at.x, y: at.y }, graphicsId: next.graphicsId, facing: at.facing,
      scriptId: next.kind === 'npc' ? npc?.script ?? null : ids.followers.script, follower: next.kind,
      ...(next.kind === 'npc' && mode === 'surf' ? { onSurfBlob: true as const } : {}),
    };
    this.session.objects.set(ids.id, { event, x: at.x, y: at.y, facing: at.facing, homeFacing: at.facing, visible: !!keep });
    this.session.followerId = ids.id;
    if (keep && !silent) await this.presenter.setObjectVisible(ids.id, true, event);
  }

  /**
   * Al llegar a un mapa: quien sigue al jugador está escondido hasta que ande; cruzando a pie al de al lado sigue detrás
   * (`crossing`, hacia dónde se cruza).
   */
  async onMapLoaded(crossing: Direction | null): Promise<void> {
    const wasVisible = this.wasVisible;
    this.wasVisible = false;
    this.copied = null;
    this.shown = null;
    this.session.followerId = null;
    this.doorway = null;
    await this.update(true);
    const id = this.session.followerId;
    const state = id === null ? undefined : this.session.objects.get(id);
    if (!state || !crossing || !wasVisible) return;
    const [dx, dy] = DELTA[crossing];
    const at = this.session.requirePlayer().position;
    Object.assign(state, { x: at.x - dx, y: at.y - dy, facing: crossing, visible: true });
  }
  private wasVisible = false;
  /** Se deja el mapa: si se le veía, para que siga detrás al cruzar a pie al siguiente. */
  leavingMap(): void {
    this.wasVisible = this.visible;
  }

  /** El acompañante sale por la puerta por la que acaba de salir el jugador (Task_FollowerNPCOutOfDoor). */
  private doorway: TilePositionData | null = null;
  /** Avisa de que el jugador ha entrado por esa puerta: el personaje que lo sigue saldrá detrás. */
  cameThroughDoor(at: TilePositionData): void {
    if (this.shown?.kind === 'npc') this.doorway = at;
  }

  /** Lo mete en su Poké Ball (o, si es un personaje, deja de verse) en el sitio en el que está. */
  async hide(silent = false): Promise<void> {
    const id = this.session.followerId;
    const state = id === null ? undefined : this.session.objects.get(id);
    if (id === null || !state) return;
    const player = this.session.requirePlayer().position;
    if (state.visible) {
      state.visible = false;
      if (!silent) {
        if (this.shown?.kind === 'pokemon') await this.presenter.moveObject(id, [{ kind: 'pokeball', phase: 'enter', ball: await this.ball() }]);
        await this.presenter.setObjectVisible(id, false, null);
      }
    }
    if (state.visible) return;
    state.x = player.x;
    state.y = player.y;
  }

  /** ObjectEventSetPokeballGfx: la Ball en la que se capturó, si el juego quiere (si no, una Poké Ball). */
  private async ball(): Promise<string> {
    const config = await this.gameConfig();
    const mon = this.session.requirePlayer().data.party[this.leaderIndex(config)];
    return feature(config, 'followers.pokeballs') ? String(mon?.caughtBall ?? 'poke_ball') : 'poke_ball';
  }

  // ------------------------------------------------------------------ andar

  private behaviorAt = (x: number, y: number): TileBehavior | null => {
    const map = this.session.currentMap;
    const at = TilePosition.of(x, y);
    return map?.contains(at) ? map.tileAt(at).behavior : null;
  };

  /**
   * IsFollowerVisible: el Pokémon se guarda con Surf, buceando, en bici y mientras la casilla empuja al jugador. El
   * personaje va con él en todo, salvo cuando la casilla lo empuja.
   */
  private shouldShow(from: TilePositionData, to: TilePositionData, step: FollowedStep): boolean {
    if (step.forced) return false;
    const here = this.behaviorAt(to.x, to.y);
    if (here && forcedMovementFor(here)) return false;
    if (this.shown?.kind === 'npc') return true;
    const before = this.behaviorAt(from.x, from.y);
    return ['walk', 'run'].includes(this.session.requirePlayer().data.movementMode) && !(before && isSurfable(before));
  }

  /** El jugador da un paso: quien lo sigue va a la casilla que deja. Se resuelve cuando ha llegado. */
  async follow(from: TilePositionData, to: TilePositionData, step: FollowedStep): Promise<void> {
    await this.update();
    const id = this.session.followerId;
    const state = id === null ? undefined : this.session.objects.get(id);
    if (id === null || !state || !this.shown) return;
    if (!this.shouldShow(from, to, step)) return this.hide();
    const speed = step.creeping ? 'slow' : step.running ? (this.session.requirePlayer().data.movementMode === 'mach_bike' ? 'faster' : 'fast') : 'normal';
    if (!state.visible) {
      // Sale de su Ball (o de detrás del jugador) en la casilla que este deja; saltando, espera al paso siguiente.
      if (step.jump) return this.hide();
      const facing = directionTo(from, to) ?? 'down';
      const door = this.doorway;
      this.doorway = null;
      Object.assign(state, { x: from.x, y: from.y, facing: door ? 'down' : facing, visible: true });
      const event = { ...state.event, at: door ?? from, facing: state.facing };
      await this.presenter.setObjectVisible(id, true, event);
      if (this.shown.kind === 'pokemon') await this.presenter.moveObject(id, [{ kind: 'pokeball', phase: 'exit', ball: await this.ball(), ...(step.running ? { fast: true as const } : {}) }]);
      else if (door) {
        await this.presenter.moveObject(id, [{ kind: 'walk', direction: 'down', speed: 'normal' }]);
        if (feature(await this.gameConfig(), 'followerNpc.faceOnDoorExit')) await this.playerLooksAt(from);
      }
      return;
    }
    // FollowablePlayerMovement_Step: mientras el jugador salta, va despacio.
    const next = followStep(state, from, this.behaviorAt, step.jump ? 'slow' : speed);
    if (!next) return;
    Object.assign(state, { x: next.to.x, y: next.to.y, facing: next.facing });
    await this.presenter.moveObject(id, [next.step]);
    // A cada paso se le va pasando el ánimo que tenga.
    const config = await this.gameConfig();
    const mon = this.session.requirePlayer().data.party[this.leaderIndex(config)];
    if (mon && this.shown?.kind === 'pokemon' && config.followers?.scenes) this.scenes.step(mon);
    void this.tryCopyWild();
  }

  /** El jugador se gira hacia esa casilla. */
  private async playerLooksAt(at: TilePositionData): Promise<void> {
    const player = this.session.requirePlayer();
    const facing = directionTo(player.position.toJSON(), at);
    if (!facing) return;
    this.session.player = player.face(facing);
    await this.presenter.faceObject('player', facing);
  }

  /**
   * Un script mueve al jugador (applymovement): el Pokémon lo sigue también ahí, un paso por detrás; el personaje espera.
   * Cambia su estado y devuelve sus pasos, que duran lo mismo que los del jugador.
   */
  scriptSteps(steps: readonly MovementStep[]): { readonly id: number; readonly steps: readonly MovementStep[] } | null {
    const id = this.session.followerId;
    const state = id === null ? undefined : this.session.objects.get(id);
    if (id === null || !state?.visible || this.shown?.kind !== 'pokemon') return null;
    let player: TilePositionData = this.session.requirePlayer().position.toJSON();
    const out: MovementStep[] = [];
    for (const step of steps) {
      if (step.kind === 'walk' || (step.kind === 'jump' && step.distance > 0)) {
        const [dx, dy] = DELTA[step.direction];
        const distance = step.kind === 'jump' ? step.distance : 1;
        const next = followStep(state, player, this.behaviorAt, step.kind === 'walk' ? step.speed : 'slow');
        if (next) {
          out.push(next.step);
          Object.assign(state, { x: next.to.x, y: next.to.y, facing: next.facing });
        } else if (step.kind === 'walk') out.push({ kind: 'wait_step', speed: step.speed });
        player = { x: player.x + dx * distance, y: player.y + dy * distance };
      } else if (step.kind === 'delay') out.push(step);
      else if (step.kind === 'walk_in_place') out.push({ kind: 'wait_step', speed: step.speed });
    }
    return out.some((s) => s.kind === 'walk' || s.kind === 'jump') ? { id, steps: out } : null;
  }

  /**
   * TryStartFollowerTransformEffect: los que saben transformarse (y los que engañan con su aspecto) toman de vez en cuando
   * el de un salvaje de la zona, y al siguiente cambio vuelven a ser ellos.
   */
  private async tryCopyWild(): Promise<void> {
    const config = await this.gameConfig();
    const copycats = config.followers?.copycats;
    const map = this.session.currentMap;
    if (!copycats || !map || this.shown?.kind !== 'pokemon' || !feature(config, 'followers.copyWild')) return;
    const mon = this.session.requirePlayer().data.party[this.leaderIndex(config)];
    if (!mon || !(mon.moves.some((m) => copycats.moves.includes(String(m.moveId))) || copycats.abilities.includes(String(mon.abilityId)))) return;
    // El original lo mira en cada fotograma: aquí, una vez por paso de los dieciséis que dura.
    if (this.random.nextInt(0x10000) >= copycats.odds * 0x10000 * 16) return;
    const slots = (map.encounterTable('land', this.session.encounterTime) ?? map.encounterTable('water', this.session.encounterTime))?.slots ?? [];
    const wild = slots[this.random.nextInt(Math.max(1, slots.length))];
    if (!wild) return;
    this.copied = this.copied ? null : String(wild.speciesId);
    const next = await this.wanted();
    const id = this.session.followerId;
    const state = id === null ? undefined : this.session.objects.get(id);
    if (!next || id === null || !state?.visible) return;
    if (config.followers?.transformSound) this.env.playSound(config.followers.transformSound);
    this.shown = next;
    this.session.objects.set(id, { ...state, event: { ...state.event, graphicsId: next.graphicsId } });
    await this.presenter.moveObject(id, [{ kind: 'transform', graphicsId: next.graphicsId }]);
  }

  // ------------------------------------------------------------------ hablarle

  /** GetFollowerAction: enseña el bocadillo de su ánimo y devuelve lo que contesta (null si no hay quien conteste). */
  async talk(): Promise<FollowerReply | null> {
    const config = await this.gameConfig();
    const ids = await this.ids();
    const player = this.session.requirePlayer();
    const mon = player.data.party[this.leaderIndex(config, player)];
    const map = this.session.currentMap;
    const state = ids ? this.state(ids.id) : undefined;
    if (!ids || !mon || !map || !state) return null;
    // El juego que trae sus propias escenas lo hace todo ahí.
    if (ids.followers.scenes) {
      await this.scenes.talk({ id: ids.id, index: this.leaderIndex(config, player), at: { x: state.x, y: state.y }, facing: state.facing });
      return null;
    }
    const chart = await this.repository.getTypeChart();
    const types = this.species?.get(mon.speciesId)?.types ?? [];
    const reply = followerReply(ids.followers, {
      mon, species: String(mon.speciesId), types, at: { x: state.x, y: state.y },
      map: String(map.id), mapSection: map.data.regionMapSection ?? null, weather: this.session.weather, music: this.env.mapMusic(),
      time: timeOfDay(this.env.hour(), config.timesOfDay),
      naturalLight: isOutdoorMapType(map.data.mapType) && map.data.mapType !== 'underwater',
      behaviorAt: this.behaviorAt, effectiveness: (type) => chart.effectiveness(type as never, types as never),
      poisonHeals: mon.abilityId === 'poison_heal',
    }, (n) => this.random.nextInt(n));
    this.emoting = this.presenter.moveObject(ids.id, [{ kind: 'emote', emote: reply.emotion }]);
    return reply;
  }

  /** Le cambia el ánimo al que va detrás (ScrCmd_FollowMonAddMood), si hay uno. */
  async addMood(by: number): Promise<void> {
    const config = await this.gameConfig();
    const mon = this.session.requirePlayer().data.party[this.leaderIndex(config)];
    if (mon && config.followers?.scenes) this.scenes.addMood(mon, by);
  }

  /** waitfieldeffect FLDEFF_EMOTE: espera a que se vaya el bocadillo. */
  async waitEmote(): Promise<void> {
    await this.emoting;
    this.emoting = null;
  }

  // ------------------------------------------------------------------ el personaje acompañante

  /** setfollowernpc: un personaje del mapa pasa a seguir al jugador (hace falta que tenga flag). */
  async recruit(localId: number, flags: number, script: string | null, partner: string | null): Promise<void> {
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    const state = this.session.objects.get(localId);
    if (!feature(config, 'followerNpc.enabled') || player.data.npcFollower || !state?.event.hideFlag) return;
    if (this.shown?.kind === 'pokemon') await this.hide();
    await this.remove();
    const gfx = state.event.graphicsId;
    this.session.player = player.setFlag(state.event.hideFlag).with({ npcFollower: { graphicsId: gfx, script: script ?? state.event.scriptId, ...npcFollowerAbilities(flags), partner } });
    const at = { x: state.x, y: state.y, facing: state.facing };
    state.visible = false;
    await this.presenter.setObjectVisible(localId, false, null);
    await this.getOffBike();
    await this.update();
    const follower = this.session.followerId === null ? undefined : this.session.objects.get(this.session.followerId);
    if (!follower || this.session.followerId === null) return;
    Object.assign(follower, { ...at, visible: true });
    await this.presenter.setObjectVisible(this.session.followerId, true, { ...follower.event, at: { x: at.x, y: at.y }, facing: at.facing });
  }

  /** createfollowernpc: un personaje nuevo, que saldrá de detrás del jugador cuando ande. */
  async create(graphicsId: string, flags: number, script: string | null, partner: string | null): Promise<void> {
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    if (!feature(config, 'followerNpc.enabled') || player.data.npcFollower) return;
    if (this.shown?.kind === 'pokemon') await this.hide();
    this.session.player = player.with({ npcFollower: { graphicsId, script, ...npcFollowerAbilities(flags), partner } });
    await this.getOffBike();
    await this.update();
  }

  /** Si el acompañante no deja ir en bici, el jugador se baja. */
  private async getOffBike(): Promise<void> {
    const player = this.session.requirePlayer();
    if (!/bike/.test(player.data.movementMode) || player.data.npcFollower?.can.bike) return;
    this.session.player = player.with({ movementMode: 'walk' });
    await this.presenter.play({ type: 'player.bike_changed', mode: 'walk' });
  }

  /** destroyfollowernpc: el acompañante se va, y el Pokémon vuelve a salir cuando el jugador ande. */
  async dismiss(): Promise<void> {
    const player = this.session.requirePlayer();
    if (!player.data.npcFollower) return;
    await this.remove();
    this.session.player = player.with({ npcFollower: null });
    await this.update();
  }

  /** changefollowerbattler: con quién lucha a partir de ahora (null: con nadie). */
  setPartner(partner: string | null): void {
    const player = this.session.requirePlayer();
    if (player.data.npcFollower) this.session.player = player.with({ npcFollower: { ...player.data.npcFollower, partner } });
  }

  /** facefollowernpc: el jugador y el acompañante se miran. */
  async faceEachOther(): Promise<void> {
    const id = this.session.followerId;
    const state = id === null ? undefined : this.session.objects.get(id);
    if (id === null || !state?.visible || this.shown?.kind !== 'npc') return;
    const facing = directionTo(this.session.requirePlayer().position.toJSON(), state);
    if (!facing) return;
    await this.playerLooksAt(state);
    state.facing = oppositeDirection(facing);
    await this.presenter.faceObject(id, state.facing);
  }

  /** hidefollowernpc: anda hasta el jugador y deja de verse hasta que este vuelva a andar. */
  async walkIntoPlayer(speed: 'slow' | 'normal' | 'fast' | 'faster'): Promise<void> {
    const id = this.session.followerId;
    const state = id === null ? undefined : this.session.objects.get(id);
    if (id === null || !state?.visible || this.shown?.kind !== 'npc') return;
    const direction = directionTo(state, this.session.requirePlayer().position.toJSON());
    if (direction) await this.presenter.moveObject(id, [{ kind: 'walk', direction, speed }]);
    await this.hide();
  }

  /** Tras volar, teletransportarse o salir con la cuerda, el acompañante sale del jugador a una casilla libre. */
  async showAfterLeaving(): Promise<void> {
    const config = await this.gameConfig();
    const id = this.session.followerId;
    const state = id === null ? undefined : this.session.objects.get(id);
    const map = this.session.currentMap;
    if (id === null || !state || state.visible || !map || this.shown?.kind !== 'npc' || !feature(config, 'followerNpc.showAfterLeaving')) return;
    const at = this.session.requirePlayer().position.toJSON();
    const taken = new Set([...this.session.objects.values()].filter((o) => o !== state && o.visible).map((o) => `${o.x},${o.y}`));
    const side = (['down', 'right', 'left'] as const).find((d) => {
      const to = TilePosition.of(at.x + DELTA[d][0], at.y + DELTA[d][1]);
      return map.contains(to) && map.tileAt(to).collision === Collision.Passable && !taken.has(`${to.x},${to.y}`);
    });
    if (!side) return;
    Object.assign(state, { x: at.x + DELTA[side][0], y: at.y + DELTA[side][1], visible: true, facing: oppositeDirection(side) });
    await this.presenter.setObjectVisible(id, true, { ...state.event, at, facing: side });
    await this.presenter.moveObject(id, [{ kind: 'walk', direction: side, speed: 'normal' }, { kind: 'face', direction: state.facing }]);
  }

  /** FollowerNPC_TryRemoveFollowerOnWhiteOut. */
  onWhiteOut(): void {
    const player = this.session.requirePlayer();
    if (player.data.npcFollower?.leavesOnWhiteOut) this.session.player = player.with({ npcFollower: null });
  }

  /** Con quién lucha el jugador contra los entrenadores (PARTNER_*), o null. */
  async battlePartner(): Promise<string | null> {
    return this.npc(await this.gameConfig(), this.session.requirePlayer())?.partner ?? null;
  }

  /** ¿Hay que curar al equipo al acabar un combate con el acompañante? (FNPC_FLAG_HEAL_AFTER_FOLLOWER_BATTLE). */
  async healsAfterBattle(outcome: BattleOutcome | null): Promise<boolean> {
    return outcome?.kind !== 'lose' && (await this.battlePartner()) !== null && featureOn(await this.gameConfig(), 'followerNpc.healAfterBattle', this.session.requirePlayer());
  }
}
