import { friendshipContext } from '../pokemon/friendshipContext';
import { shiningLights } from '../../domain/world/NightLights';
import { synchronizedNature } from '../../domain/world/LeadPokemon';
import { NO_STATUS } from '../../domain/pokemon/StatusCondition';
import { adjustFriendship } from '../../domain/pokemon/Friendship';
import { POISON_STEPS, poisonedOut, poisonHurtsWalking, poisonParty } from '../../domain/world/FieldPoison';
import { fieldGen } from '../../domain/config/FieldRules';
import { onSale } from '../../domain/items/ShopCriteria';
import { fruitsOn } from '../../domain/berries/FruitTrees';
import { activeSafari, leaveSafari } from '../../domain/safari/SafariZones';
import { joinOpenings } from '../../domain/battle/BattleOpening';
import { encodeVoice } from '../../domain/audio/VoiceCry';
import type { PlayerStep } from '../use-cases/UpdateWorldUseCase';
import { giftBall, giftShiny, giftTemplate, type GiftDetails } from '../../domain/scripting/GiftMon';
import { SideServices } from './SideServices';
import { FlipCardsGame } from '../../domain/gamecorner/FlipCards';
import { LineSlotsGame, type LineSlotsRules } from '../../domain/gamecorner/LineSlots';
import { speechInk, type SpeechColorsConfig, type SpeechInk } from '../../domain/config/SpeechColors';
import { isFrontierPlace } from '../../domain/frontier/FrontierPlaces';
import { TrainerTowerService } from '../trainertower/TrainerTowerService';
import { PhotoService } from '../photos/PhotoService';
import { SealService } from '../seals/SealService';
import { NO_OBJECT, SafariAreaService } from '../safari/SafariAreaService';
import { FieldScenes } from './FieldScenes';
import { MiningGame } from '../../domain/minigames/Mining';
import { TilePuzzleGame } from '../../domain/puzzle/TilePuzzle';
import { ScratchCard } from '../../domain/gamecorner/ScratchCards';
import { AthleticsService } from '../athletics/AthleticsService';
import { ChallengeFlow } from '../challenge/ChallengeFlow';
import { atLevel, ChallengeService } from '../challenge/ChallengeService';
import { fullyHealed } from '../../domain/mechanics/Healing';
import { healsBefore } from '../../domain/battle/BringPick';
import type { BringPickUseCase } from '../use-cases/BringPickUseCase';
import { teraCharge } from '../../domain/battle/PlayerGimmicks';
import { resetBattleFeatures, canSkyBattle } from '../../domain/mechanics/Caps';
import type { Move } from '../../domain/pokemon/Move';
import { RELEARN_KINDS, RELEARN_TEXTS, activeRelearnKinds, hasRelearnKinds, relearnableMoves, type RelearnKind } from '../../domain/pokemon/Relearner';
import type { MenuPicture, MoveRelearnerView } from '../ports/driven/IScriptPresenterPort';
import { VsSeekerService } from '../world/VsSeekerService';
import { DOWSING_SOUNDS, dowsingState, type DowsingState } from '../../domain/world/Dowsing';
import { shakenSlots } from '../../domain/world/ShakeTrees';
import { rockSmashItem, rockSmashResult } from '../../domain/world/RockSmash';
import { DexNavService } from '../dexnav/DexNavService';
import { VisibleWildService } from '../world/VisibleWildService';
import { rareFishingSpot } from '../../domain/world/RareFishing';
import { outbreakEncounter } from '../../domain/tv/TvNews';
import { WardrobeService } from '../fashion/WardrobeService';
import { FollowerService, type FollowedStep } from '../follower/FollowerService';
import { pyramidBagFull } from '../../domain/frontier/Pyramid';
import type { DemoBattleConfig } from '../../domain/battle/DemoBattle';
import { closestHiddenItem, directionToHiddenItem } from '../../domain/world/HiddenItems';
import { feature, featureOn, ALWAYS } from '../../domain/config/Features';
import { directionTo } from '../../domain/world/Follower';
import { fluteOf, leadPokemon, scaresAway, wildLevel, type EncounterContext, type WildOrigin } from '../../domain/world/LeadPokemon';
import { ContestService } from '../contest/ContestService';
import { BerryBlenderService } from '../blender/BerryBlenderService';
import { placeOnFeeder, stepFeeders } from '../../domain/pokeblock/Pokeblock';
import { EMPTY_INTERVIEWERS, afterInterview, beforeInterview, interviewNumber, lastBattleTrivia } from '../../domain/tv/Interviewers';
import { EC_EMPTY_WORD, wordText } from '../../domain/easychat/EasyChat';
import { EMPTY_GAME_CONFIG, clearedOnMapChange, genderedValue, rivalNameOf, type GameConfig, type LogMetatiles, type MetatileRemap, type SpotReaction } from '../../domain/config/GameConfig';
import { text, textPages } from '../../shared/Texts';
import type { SpecialAction } from '../../domain/scripting/SpecialActions';
import { LadyService } from '../lady/LadyService';
import { BerryService } from '../berries/BerryService';
import { EasyChatFlow } from '../easychat/EasyChatFlow';
import { RotatingNpcService } from '../npc/RotatingNpcService';
import { resetRotatingNpcDaily } from '../../domain/npc/RotatingNpc';
import { TvService } from '../tv/TvService';
import { SlotMachineGame } from '../../domain/gamecorner/SlotMachine';
import { RouletteGame } from '../../domain/gamecorner/Roulette';
import { waldaPhraseInput } from '../../domain/storage/Wallpaper';
import { updateTrendyPhrasesPerDay } from '../../domain/easychat/TrendyPhrase';
import { pokerusDaysPassed } from '../../domain/pokemon/Pokerus';
import { formDaysPassed, tryFormChange } from '../../domain/pokemon/FormChanges';
import { timeOfDay } from '../../domain/world/TimeOfDay';
import type { IClockPort } from '../ports/driven/IClockPort';
import { PokenavService } from '../pokenav/PokenavService';
import { PlayerPcFlow, PokemonStorageFlow } from '../pc/PcFlows';
import * as Storage from '../../domain/storage/PokemonStorage';
import type { StorageLoc } from '../../domain/storage/PokemonStorage';
import { MartFlow } from '../shop/MartFlow';
import type { WildEncounter } from '../../domain/services/OverworldEngine';
import type { OverworldEngine, TrainerSighting } from '../../domain/services/OverworldEngine';
import type { PokemonFactory } from '../../domain/services/PokemonFactory';
import { PokemonInstance, type PokemonData, type PokemonUid } from '../../domain/pokemon/PokemonInstance';
import { SpeciesId, pokedexSpeciesId, type Species } from '../../domain/pokemon/Species';
import { formatScriptText } from '../../domain/scripting/ScriptText';
import { markCaught, pokedexRatingIndex, pokedexSummary } from '../../domain/pokedex/Pokedex';
import { ItemId, type Pocket } from '../../domain/items/Item';
import { giveEventTicket } from '../../domain/items/EventTicket';
import { startEvents, waitingEvent } from '../../domain/specialEvents/SpecialEvents';
import type { DecorationData } from '../../domain/decoration/Decoration';
import { MoveId, maxPp } from '../../domain/pokemon/Move';
import { natureFromPersonality } from '../../domain/pokemon/Nature';
import type { MovementStep } from '../../domain/scripting/Movement';
import { isTempVar, PARTY_SLOT_CANCEL, PC_MON_CHOSEN, ScriptEngine, fitsInBag, PICK_MODES, VIRTUAL_OBJECT_BASE, type AudioAction, type ObjectRef, type PickMode, type ScriptEffect, type ScriptRun } from '../../domain/scripting/ScriptEngine';
import type { MapScriptTableEntry, ScriptData } from '../../domain/scripting/ScriptData';
import { isOutdoorMapType } from '../../domain/world/RegionMap';
import { AmbientCries } from '../world/AmbientCries';
import { timeTint, type TimeTint } from '../../domain/world/TimeOfDay';
import { DIRECTION_DELTA, oppositeDirection, type Direction } from '../../domain/world/Direction';
import { TrainerId, trainerFlag, type Trainer } from '../../domain/trainer/Trainer';
import { clearRematchWant, rematchTrainerFor, requestRematch, stopSeeking, shouldRequestBattle, stepRematchCounter, updateRandomRematches, wantsRematch } from '../../domain/trainer/Rematch';
import { matchCallFlag, matchCallMessage } from '../../domain/pokenav/MatchCall';
import type { BattleOutcome } from '../../domain/battle/BattleTypes';
import type { Item } from '../../domain/items/Item';
import { rideAt, type MapMachine } from '../../domain/world/MapMachines';
import { TilePosition } from '../../domain/world/TilePosition';
import { Collision, isSurfable, isUnderBridge } from '../../domain/world/TileBehavior';
import { filmFor } from '../../domain/scene3d/Film';
import { outfitWorn, playerLookState } from '../../domain/player/Outfit';
import { canUseFieldMove, encounterMethodHere, fieldMoveExists } from '../../domain/world/FieldInteraction';
import { isOnBike, type HallOfFameTeam, type PlayerState } from '../../domain/player/PlayerState';
import { lapPuzzleStep } from '../../domain/world/LapPuzzle';
import { countStepPuzzle, STEP_PUZZLE_RESULTS, touchStepPuzzle } from '../../domain/world/StepLimitPuzzle';
import { HIDE_AND_SEEK_FOUND, hideAndSeekMove, nextHideAndSeekStep, type HideAndSeekConfig } from '../../domain/world/HideAndSeek';
import type { TilePositionData } from '../../domain/world/TilePosition';
import type { RoamerService } from '../world/RoamerService';
import { PhoneService } from '../phone/PhoneService';
import { RadioService } from '../radio/RadioService';
import { phoneDaysPassed } from '../../domain/phone/Phone';
import { radioDaysPassed, radioEffect } from '../../domain/radio/Radio';
import { activeContest, contestMinutesLeft, contestMonToBox, contestWild, endCatchContest, firstAble, judgeContest, startCatchContest } from '../../domain/catchContest/CatchContest';
import { collectGift, moveSavings, savingsLimit, waitingGift } from '../../domain/savings/Savings';
import type { RecapService } from '../recap/RecapService';
import type { TrainerHillService } from '../trainerhill/TrainerHillService';
import { FrontierService } from '../frontier/FrontierService';
import { BattleTowerService, TOWER_PARTNER, type TowerCallResult } from '../frontier/BattleTowerService';
import { FacilityService, type FacilityCallResult } from '../frontier/FacilityService';
import { FactoryService, type FactoryCallResult } from '../frontier/FactoryService';
import { DomeService, type DomeCallResult } from '../frontier/DomeService';
import { PyramidService, type PyramidCallResult } from '../frontier/PyramidService';
import { PikeService } from '../frontier/PikeService';
import { ApprenticeService, type ApprenticeHelpers } from '../frontier/ApprenticeService';
import { NATURES } from '../../domain/pokemon/Nature';
export type { PyramidCallResult };
import type { PyramidSquare } from '../../domain/frontier/Pyramid';
import { battleStyle, matchResult, matchTrainers, partyMovePoints, statsText, type DomeEnv, type DomeMoveInfo } from '../../domain/frontier/Dome';
import type { DomeTreeTrainer, DomeTreeMatch, DomeTreeView } from '../ports/driven/IScriptPresenterPort';
import { natureEffect } from '../../domain/pokemon/Nature';
import { brainStatus, brainSymbol, currentStreak } from '../../domain/frontier/Frontier';
import { calculateStats } from '../../domain/mechanics/StatCalculator';
import type { FrontierMonData } from '../../domain/frontier/Frontier';
import { streakKey } from '../../domain/frontier/Frontier';
import { rankingHallLines, resultsLines, RANKING_HALL_WINDOW, RESULTS_WINDOW } from '../../domain/frontier/FrontierResults';
import { Inventory, MAX_STACK } from '../../domain/items/Inventory';
import { encounterTime, shinyOdds, tablesAt } from '../../domain/world/EncounterRules';
import { ROD_ENCOUNTER_METHOD, canFish, fishingBonus, hasFishingMons, planFishing, type FishingResult, type FishingRod } from '../../domain/world/Fishing';
import { isObjectVisible, WorldMap, type MetatileChange } from '../../domain/world/WorldMap';
import { ok, err, domainError, type Result } from '../../shared/Result';
import type { FieldEffect, MenuPictures } from '../../domain/scripting/ScriptEngine';
import type { MapId, MapObjectEvent } from '../../domain/world/WorldMap';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { FlyMapRequest, PresenterTarget, TradeView, WarpEffect } from '../ports/driven/IScriptPresenterPort';
import { MonOrders } from '../pokemon/MonOrders';
import { WorldOrders } from './WorldOrders';
import { Doors } from '../world/Doors';
import { pokedexId } from '../pokemon/pokedexIds';
import { DaycareService } from '../breeding/DaycareService';
import { SecretBaseService } from '../secretbase/SecretBaseService';
import type { MoveLearnDialog, MoveLearnStyle } from '../pokemon/MoveLearnFlow';

type HealPoint = { readonly mapId: string; readonly x: number; readonly y: number };

const FRAME_MS = 1000 / 60;
/** Las funciones de `wardrobe` que abren una pantalla. */
const WARDROBE_SCREENS: ReadonlySet<string> = new Set(['dress', 'show_photo', 'title']);
/** Las funciones de `mon` que abren una pantalla. */
/** Las letras que caben en un código, si el juego no dice otra cosa (CODE_NAME_LENGTH). */
const CODE_LENGTH = 11;
/** Desde qué número van las formas y los objetos que ningún guion nombra: lejos de los del original, para no pisarlos. */
const FORM_NUMBERS = 5000;
const ITEM_NUMBERS = 5000;
const MON_SCREENS: ReadonlySet<string> = new Set(['tutor_choose', 'choose_move', 'relearn', 'teach', 'show_bond']);
/** Longitud máxima de un mote (POKEMON_NAME_LENGTH). */
/** BattleOutcome -> B_OUTCOME_* de pokeemerald. */
const BATTLE_OUTCOME: Readonly<Record<string, number>> = { win: 1, lose: 2, draw: 3, fled: 4, opponent_fled: 6, caught: 7, forfeited: 9 };

// POKEMON_NAME_LENGTH de pokeemerald-expansion.
const NICKNAME_LENGTH = 12;

export interface StartScriptedBattle {
  (encounter: WildEncounter, options: { readonly canEscape: boolean; /** Quién lucha al lado del jugador, y si van los equipos enteros. */ readonly partner?: { readonly trainer: Trainer; readonly whole: boolean }; readonly music?: string; readonly origin?: WildOrigin; readonly heldItem?: string | null; readonly legendary?: boolean; readonly fateful?: boolean; readonly mayPair?: boolean; readonly opponent?: PokemonData; readonly roamer?: boolean; readonly facility?: boolean; readonly ghost?: boolean }): Promise<boolean>;
}

/** Abre un combate contra un entrenador (con su texto de derrota ya puesto). Devuelve si empezó. */
export interface StartTrainerBattle {
  (trainer: Trainer, second?: Trainer | null, partner?: Trainer | null): Promise<boolean>;
}

/** La especie de una constante del original (`SPECIES_MEW` → `mew`). */
const speciesIdOf = (constant: string): string => constant.replace(/^SPECIES_/, '').toLowerCase();


/** FadeOutBGM(velocidad): 16 pasos de `velocidad` fotogramas. */
const FADE_STEP_MS = (16 * 1000) / 60;
/** Overworld_ChangeMusicTo y TransitionMapMusic: velocidad 8. */
const CHANGE_FADE_MS = FADE_STEP_MS * 8;

/**
 * Ejecuta scripts de eventos: conecta el ScriptEngine (puro) con la sesión,
 * el presentador (Phaser) y el resto de casos de uso (combates, warps…).
 */
/** LOTTERY_CORNER_SALT y MIRAGE_ISLAND_SALT. */
const LOTTERY_SALT = 0x03007173;
const MIRAGE_SALT = 0x0300714c;

/**
 * Lleva los scripts al juego: pide a `ScriptEngine` el siguiente efecto, lo hace (mensajes, movimientos, combates, menús…) y
 * le devuelve la respuesta.
 */
export class ScriptRunner {
  private engine: ScriptEngine | null = null;
  private data: ScriptData | null = null;
  private running = false;
  /** Elegir equipo antes de combatir (lo pone createGameApplication). */
  bringPick: BringPickUseCase | null = null;
  /** Escenas y mecanismos de los mapas de otros juegos. */
  readonly scenes: FieldScenes;

  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly presenter: IRendererPort,
    private readonly overworld: OverworldEngine,
    private readonly factory: PokemonFactory,
    private readonly random: IRandomPort,
    private readonly events: IEventPublisherPort,
    private readonly startBattle: StartScriptedBattle,
    private readonly audio: IAudioPort,
    private readonly startTrainerBattle: StartTrainerBattle = async () => false,
    private readonly clock: IClockPort | null = null,
  ) {
    this.wardrobe = new WardrobeService(session, repository, presenter, audio, random, { ask: (title) => this.easyChat.askWord(title), text: (word) => this.easyChat.wordOf(word) });
    this.followers = new FollowerService(session, repository, presenter, random, () => this.gameConfig(), { hour: () => this.hour(), mapMusic: () => this.mapMusic(), playSound: (id) => this.audio.playSound(id),
      day: () => new Date(this.clock?.now() ?? Date.now()).getDate(), playCry: (species) => this.audio.playCry(species), fanfare: (id) => void this.audio.playFanfare(id),
      giveAccessory: (id) => this.wardrobe.receive(id),
    });
    this.visibleWild = new VisibleWildService(session, repository, overworld, presenter, audio, random, () => this.gameConfig(), {
      now: () => this.clock?.now() ?? Date.now(),
      context: () => this.encounterContext(),
      roamer: async () => await this.roamers?.nearby(String(this.session.requirePlayer().mapId)) ?? null,
      outbreak: async () => {
        const active = this.outbreak();
        return active && outbreakEncounter(active, String(this.session.requirePlayer().mapId), (n) => this.random.nextInt(n)) ? { species: String(active.species), level: active.level } : null;
      },
      facility: async () => {
        const id = this.session.currentMap?.id;
        const { frontier } = await this.gameConfig();
        if (isFrontierPlace(frontier, id, 'pyramidFloor')) return (await this.pyramidEncounter(true))?.mon ?? null;
        if (isFrontierPlace(frontier, id, 'pikeWild')) return (await this.pikeEncounter(true))?.mon ?? null;
        return undefined;
      },
      rareFishing: (at) => this.rareFishing(at),
      trigger: (id) => this.meetWild(id),
    });
    this.side = new SideServices(session, random, {
      config: () => this.gameConfig(),
      species: () => this.allSpecies(),
      friendship: () => friendshipContext(session, this.repository),
      moveName: async (id) => (await this.repository.getMove(id as MoveId).catch(() => null))?.name ?? id,
      number: async (prefix, id) => (await this.engineReady()).constant(`${prefix}${id.toUpperCase()}`) ?? 0,
    });
    this.scenes = new FieldScenes(session, presenter, audio, random, {
      config: () => this.gameConfig(),
      setTiles: (changes) => this.setTilesNow([...changes]),
      sectionName: async (section) => (await this.repository.getRegionMap().catch(() => null))?.sections[section]?.name ?? this.session.currentMap?.data.regionName ?? '',
      warp: (mapId, x, y) => this.warp(mapId, null, x, y),
      speciesOf: (number) => this.side.speciesOf(number),
    });
    this.photos = new PhotoService(session, repository, presenter, {
      config: () => this.gameConfig(), now: () => this.clock?.now() ?? Date.now(), graphicsOf: (mon) => this.followers.graphicsOf(mon),
      sectionName: async (section) => (await this.repository.getRegionMap().catch(() => null))?.sections[section]?.name ?? '',
    });
    this.seals = new SealService(session, presenter, random, {
      config: () => this.gameConfig(),
      commit: (player) => {
        this.session.player = player;
        this.events.publish({ type: 'party.changed', party: player.data.party });
      },
      spritesOf: async (mon) => {
        const sprites = (await this.repository.getSpecies(mon.speciesId).catch(() => null))?.sprites;
        return sprites ? { icon: sprites.icon, front: mon.shiny ? sprites.frontShiny : sprites.front } : null;
      },
    });
    this.safariAreas = new SafariAreaService(session, repository, presenter, random, { config: () => this.gameConfig(), minutes: () => Math.floor((this.session.requirePlayer().data.playTimeMs + this.playedNow()) / 60_000) });
    this.dexNav = new DexNavService(session, repository, factory, presenter, audio, random, () => this.gameConfig(), () => this.clock?.now() ?? Date.now(), (script) => this.run(script));
    this.phone = new PhoneService(session, repository, random, {
      config: () => this.gameConfig(), now: () => this.clock?.now() ?? Date.now(),
      run: (script, temps) => {
        // Las variables de la llamada van con las que dejó el último guion.
        this.session.scriptTemps = { ...this.session.scriptTemps, ...temps };
        return this.run(script, null);
      },
    });
    this.radio = new RadioService(session, repository, audio, random, { config: () => this.gameConfig(), now: () => this.clock?.now() ?? Date.now(), restoreMusic: () => this.playMapMusic() });
    this.vsSeeker = new VsSeekerService(session, presenter, audio, random, () => this.gameConfig());
    this.berries = new BerryService(session, repository, presenter, random, events, clock);
    this.ambient = new AmbientCries(session, audio, random, clock ?? undefined);
    this.easyChat = new EasyChatFlow(session, repository, presenter, random);
    this.rotatingNpc = new RotatingNpcService(session, repository, presenter, random);
    this.tv = new TvService(session, repository, presenter, random);
    this.frontier = new FrontierService(session, repository);
    const service = new ChallengeService(session, repository, random, factory);
    this.challenges = {
      service,
      flow: new ChallengeFlow(service, repository, presenter, {
        // Los movimientos y los objetos van por su constante; las especies, por su tabla.
        numberOf: (kind, id) => (kind === 'species' ? this.speciesNumbers.get(id) ?? 0 : this.data?.constants?.[`${kind.toUpperCase()}_${id.toUpperCase()}`] ?? 0),
        save: () => this.saveRest(),
        partyChanged: () => this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party }),
        uncover: () => this.ensureVisible(),
      }),
    };
    this.athletics = new AthleticsService(session, repository, presenter, audio, random, {
      now: () => this.clock?.now() ?? Date.now(), uncover: () => this.ensureVisible(), restoreMusic: () => this.playMapMusic(),
      partyChanged: () => this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party }),
      section: () => this.session.currentMap?.data.regionMapSection ?? null, speciesNumber: (id) => this.speciesNumbers.get(id) ?? 0,
      national: async () => this.session.requirePlayer().hasFlag((await this.gameConfig()).pokedex.nationalFlag),
    });
    this.monOrders = new MonOrders(session, repository, factory, random, {
      config: () => this.gameConfig(), constant: (name) => this.data?.constants?.[name],
      constantName: (prefix, value) => this.engine?.constantName(prefix, value),
      partyChanged: () => this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party }),
      section: () => this.session.currentMap?.data.regionMapSection ?? null,
      showBond: async (bond) => this.presenter.showDiploma?.({ playerName: this.session.requirePlayer().data.name, national: false, bond }),
      learnMove: async (mon, moveId) => (await this.evolution?.learnMove(mon.uid, moveId, 'box')) ?? false,
      relearn: (slot) => this.teachRelearnerAt({ area: 'party', index: slot }, false, { kind: 'level', script: true }),
      relearnable: async (slot) => (await this.relearnableAt({ area: 'party', index: slot }, 'level', true)).length,
      chooseMove: (mon, newMove) => this.presenter.chooseMoveToForget({ mon, moveId: newMove ?? ('' as MoveId), unforgettable: [] }),
      chooseRow: (rows) => this.presenter.chooseFromList({ rows, cancellable: true }),
    });
    this.doors = new Doors(session, presenter, audio);
    this.worldOrders = new WorldOrders(session, repository, random, {
      config: () => this.gameConfig(), now: () => new Date(this.clock?.now() ?? Date.now()), constant: (name) => this.engine?.constant(name),
      trainer: (id) => this.trainerById(id), mapId: (constant) => this.resolveMapId(constant),
      whereIs: (target) => {
        const at = this.resolve(target);
        return at === null || (at !== 'player' && !session.objects.has(at)) ? null : this.positionOf(at);
      },
      whereStarts: (target) => {
        const at = this.resolve(target);
        const state = typeof at === 'number' ? session.objects.get(at) : undefined;
        return state ? state.spawn ?? state.event.at : null;
      },
      occupied: (x, y) => {
        const { position } = session.requirePlayer();
        return (position.x === x && position.y === y) || [...session.objects.values()].some((one) => one.visible && one.x === x && one.y === y);
      },
      stopDowsing: () => this.endDowsing(),
      preview: (frames) => this.scenes.showPreview(frames),
      save: () => this.saveRest(),
      bagChanged: (id) => {
        const { inventory } = session.requirePlayer();
        this.events.publish({ type: 'inventory.changed', itemId: ItemId(id), quantity: inventory.quantityOf(ItemId(id)), inventory: inventory.toJSON() });
      },
    });
    this.tower = new BattleTowerService(session, repository, random);
    this.facilities = new FacilityService(session, random, this.tower);
    this.factoryRentals = new FactoryService(session, random, this.tower);
    this.dome = new DomeService(session, random, this.tower);
    this.pyramid = new PyramidService(session, random, this.tower);
    this.pike = new PikeService(session, random, this.tower);
    this.apprentice = new ApprenticeService(session, random);
    this.tower.specialOpponents = this.apprenticeOpponents();
    this.blender = new BerryBlenderService(session, repository, random);
    this.contest = new ContestService(session, repository, random);
    this.daycare = new DaycareService(session, repository, presenter, random, audio);
    this.lady = new LadyService(session, repository, presenter, random, (id) => this.data?.constants?.[`ITEM_${id.toUpperCase()}`] ?? 0, (id) => this.speciesNumbers.get(id) ?? 0);
    this.secretBases = new SecretBaseService(session, repository, presenter, audio, {
      warp: (mapId, warpId, x, y) => this.warp(mapId, warpId, x, y),
      showFieldMoveMon: async (slot) => {
        const mon = this.session.requirePlayer().data.party[slot];
        if (!mon) return;
        await this.showFieldMon(mon);
      },
    });
  }

  /** El fotógrafo y el álbum. */
  readonly photos: PhotoService;

  /** Los sellos de las Poké Balls. */
  readonly seals: SealService;

  /** Las competiciones de Pokémon y el zumo. */
  readonly athletics: AthleticsService;
  /** Los accesorios y los fondos para vestir a los Pokémon. */
  readonly wardrobe: WardrobeService;

  /** Las consultas y los cambios sobre los Pokémon del jugador (`mon`). */
  readonly monOrders: MonOrders;
  readonly worldOrders: WorldOrders;
  private readonly doors: Doors;
  /** Los retos de combates seguidos: sus reglas y sus pantallas. */
  readonly challenges: { readonly service: ChallengeService; readonly flow: ChallengeFlow };

  /** La Zona Safari a gusto del jugador. */
  readonly safariAreas: SafariAreaService;

  /** El DexNav. */
  readonly dexNav: DexNavService;

  /** Los salvajes que se ven en el mapa. */
  readonly visibleWild: VisibleWildService;

  /** Quien sigue al jugador: su primer Pokémon o un personaje. */
  readonly followers: FollowerService;

  /** La dama de Lilycove. */
  private readonly lady: LadyService;

  /** Bases secretas. */
  private readonly secretBases: SecretBaseService;

  /**
   * Al pulsar A sin nada del motor delante: las casillas con script que da el juego (behaviorScripts) y los huecos
   * de base secreta (BG_EVENT_SECRET_BASE: mirando hacia arriba, si no es ya la base del jugador). True si lanzó algo.
   */
  async interactFallback(): Promise<boolean> {
    if (this.running) return false;
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    const map = this.session.effectiveMap();
    const front = player.position.step(player.facing);
    if (!map.contains(front)) return false;
    const behavior = config.behaviorScripts?.[map.tileAt(front).behavior];
    if (behavior && (!behavior.facing || behavior.facing === player.facing)) {
      await this.run(behavior.script, null);
      return true;
    }
    const spot = map.data.events.find((e) => e.kind === 'secret_base' && e.at.x === front.x && e.at.y === front.y);
    if (spot?.kind === 'secret_base' && player.facing === 'up' && config.secretBases) {
      // TrySetCurSecretBase: la base del jugador no vuelve a preguntar (se entra empujando contra ella).
      this.session.currentSecretBaseId = spot.baseId;
      if (player.data.secretBase?.baseId === spot.baseId) return false;
      this.session.scriptTemps = { ...this.session.scriptTemps, VAR_0x8004: spot.baseId };
      await this.run(config.secretBases.scripts.checkEntrance, null);
      return true;
    }
    return false;
  }

  /**
   * TryDoorWarp con MetatileBehavior_IsOpenSecretBaseDoor: empujar hacia arriba contra la entrada abierta de la base
   * del jugador (WarpIntoSecretBase: SecretBase_EventScript_Enter). True si entra.
   */
  async tryEnterSecretBase(direction: Direction): Promise<boolean> {
    if (this.running || direction !== 'up') return false;
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    const map = this.session.effectiveMap();
    const front = player.position.step('up');
    if (!config.secretBases || !map.contains(front) || map.tileAt(front).behavior !== 'secret_base_door') return false;
    const spot = map.data.events.find((e) => e.kind === 'secret_base' && e.at.x === front.x && e.at.y === front.y);
    if (spot?.kind !== 'secret_base' || player.data.secretBase?.baseId !== spot.baseId) return false;
    this.session.currentSecretBaseId = spot.baseId;
    await this.run(config.secretBases.scripts.enter, null);
    return true;
  }


  /** Guardería y huevos. */
  private readonly daycare: DaycareService;

  /**
   * Cada paso (TryStartStepCountScript): guardería y ciclos de los huevos; si uno eclosiona, EventScript_EggHatch
   * con su posición en VAR_0x8004.
   */
  /**
   * Cada paso (TryStartStepCountScript): el contador de las revanchas (IncrementRematchStepCounter) y las llamadas
   * del MATCH CALL (TryStartMatchCall): con el MATCH CALL, cada 10 pasos, cada 10 minutos, 3 de cada 10 veces (6 con
   * Pararrayos en cabeza), en un mapa con Vuelo y no bloqueado, llama un entrenador registrado al azar. Si está en su
   * ruta y quiere revancha, la pide; si no, puede pedirla desde otra ruta (ShouldTrainerRequestBattle) o hablar de
   * otra cosa. Devuelve si ha habido llamada.
   */
  async matchCallStep(): Promise<boolean> {
    const config = await this.gameConfig();
    const rematch = config.rematch;
    if (!rematch || this.running || this.session.mode !== 'overworld') return false;
    await this.vsSeeker.step();
    let player = this.session.requirePlayer();
    if (!(await this.vsSeeker.enabled())) player = stepRematchCounter(player, rematch, config.flags.badges);
    this.session.player = player;
    if (!player.hasFlag(rematch.matchCallFlag)) return false;
    // UpdateMatchCallStepCounter.
    this.session.matchCallSteps++;
    if (this.session.matchCallSteps < 10) return false;
    this.session.matchCallSteps = 0;
    // UpdateMatchCallMinutesCounter (InitMatchCallCounters lo pone 10 minutos por delante: la primera vez vale).
    const now = Math.floor((this.clock?.now() ?? Date.now()) / 60_000);
    const last = this.session.matchCallMinutes ?? now + 10;
    if (!(last > now || now - last > 9)) return false;
    this.session.matchCallMinutes = now;
    // CheckMatchCallChance.
    const lead = player.data.party[0];
    const chance = lead && !lead.isEgg && rematch.callChanceAbility && String(lead.abilityId) === rematch.callChanceAbility ? 2 : 1;
    if (this.random.nextInt(10) >= chance * 3) return false;
    // MapAllowsMatchCall.
    const map = this.session.currentMap;
    const mapSec = map?.data.regionMapSection ?? null;
    if (!map || !['route', 'town', 'city', 'ocean_route'].includes(map.data.mapType ?? '')) return false;
    if (rematch.callBlocked?.some((b) => b.mapSec === mapSec && (!b.flag || player.hasFlag(b.flag)) && (!b.unlessFlag || !player.hasFlag(b.unlessFlag)))) return false;
    // SelectMatchCallTrainer: uno de los registrados (sin los especiales).
    const registered = rematch.entries.slice(0, rematch.specialStart).map((e) => e.trainers[0] ?? '').filter((t) => t && player.hasFlag(matchCallFlag(t)));
    const caller = registered[this.random.nextInt(Math.max(1, registered.length))];
    if (!caller) return false;
    const entry = rematch.entries.find((e) => e.trainers[0] === caller);
    const sameRoute = !!entry?.mapSec && entry.mapSec === mapSec;
    if (sameRoute && !wantsRematch(player, caller)) return false;
    // SelectMatchCallMessage.
    let request: 'same' | 'different' | null = null;
    if (sameRoute) request = 'same';
    else {
      const day = Math.floor((this.clock?.now() ?? Date.now()) / 86_400_000);
      const seed = { dayCount: day, trendRand: player.data.trendyPhrases?.[0]?.rand ?? 0, trainerBattles: player.stat('trainer_battles') };
      if (shouldRequestBattle(player, rematch, config.flags.badges, caller, seed)) {
        request = 'different';
        player = requestRematch(player, rematch, caller);
        this.session.player = player;
      }
    }
    const data = await this.repository.getMatchCall();
    const messages = matchCallMessage(data, player, `trainer:${caller}`, () => this.random.nextInt(65_536) / 65_536, { seen: 0, caught: 0, total: 1 }, config.flags.gameClear, request);
    const pages = messages.flatMap((m) => formatScriptText(data.texts[m.text] ?? '', {
      playerName: player.data.name,
      rivalName: rivalNameOf(config, player.data),
      strVars: m.strVars,
    }));
    if (pages.length === 0) return false;
    this.running = true;
    try {
      await this.matchCall(pages);
    } finally {
      this.setSpeechInk(null);
      this.running = false;
    }
    return true;
  }

  /** StartMatchCall: suena el POKéNAV y se habla en su ventana. */
  private async matchCall(pages: readonly string[]): Promise<void> {
    this.audio.playSound('se_pokenav_call');
    if (this.presenter.showMatchCall) return this.presenter.showMatchCall(pages);
    await this.presenter.showMessage(pages, { ask: 'none' });
    await this.presenter.closeMessage();
  }

  /** Un paso para la guardería: puede abrirse un huevo. Devuelve si ha pasado algo. */
  async daycareStep(): Promise<boolean> {
    if (this.running || this.session.mode !== 'overworld') return false;
    const { hatchIndex } = await this.daycare.step();
    if (hatchIndex === null) return false;
    this.session.scriptTemps = { ...this.session.scriptTemps, VAR_0x8004: hatchIndex };
    await this.run((await this.gameConfig()).breeding?.hatchScript ?? '');
    return true;
  }

  /** El dibujo de cada opción de un menú que las enseña al lado. */
  private async menuPictures({ of, ids }: MenuPictures): Promise<readonly (MenuPicture | null)[]> {
    if (of === 'item') {
      const items = await this.repository.getAllItems();
      return ids.map((id) => { const icon = id ? items.get(ItemId(id))?.icon : null; return icon ? { path: icon, size: 24 } : null; });
    }
    const species = await this.repository.getAllSpecies();
    return ids.map((id) => { const icon = id ? species.get(SpeciesId(speciesIdOf(`SPECIES_${id.toUpperCase()}`)))?.sprites.icon : null; return icon ? { path: icon, size: 32 } : null; });
  }

  /** Los pasos desde la última vez que dolió el veneno (VAR_POISON_STEP_COUNTER). */
  private poisonSteps = 0;

  /** UpdatePoisonStepCounter: cada cuatro pasos, los envenenados pierden 1 PS. Devuelve si ha salido su guion. */
  async poisonStep(): Promise<boolean> {
    const config = await this.gameConfig();
    if (this.running || this.session.mode !== 'overworld' || !poisonHurtsWalking(config)) return false;
    // En las bases secretas no cuenta.
    if (this.session.requireMap().data.mapType === 'secret_base') return false;
    this.poisonSteps = (this.poisonSteps + 1) % POISON_STEPS;
    if (this.poisonSteps !== 0) return false;
    const player = this.session.requirePlayer();
    const { party, hurt, done } = poisonParty(player.data.party, config);
    if (hurt === 0) return false;
    this.session.player = player.with({ party });
    this.audio.playSound('se_field_poison');
    this.events.publish({ type: 'party.changed', party });
    // FLDPSN_FNT: alguno se ha quedado sin PS o se le ha pasado.
    const script = config.field.scripts.fieldPoison;
    if (done === 0 || !script) return false;
    await this.run(script);
    return true;
  }

  /** El teléfono con agenda, si el juego lo tiene. */
  readonly phone: PhoneService;

  /** La radio, si el juego la tiene. */
  readonly radio: RadioService;

  /** Un paso para el teléfono: devuelve si ha llamado alguien. */
  async phoneStep(): Promise<boolean> {
    if (this.running || this.session.mode !== 'overworld') return false;
    // El guarda de la Zona Safari llama cuando ha pasado un rato.
    await this.safariAreas.phone();
    return this.phone.step();
  }

  /** El Buscapelea. */
  readonly vsSeeker: VsSeekerService;
  /** Árboles de bayas (crecimiento y specials de BerryTreeScript). */
  private readonly berries: BerryService;
  /** Sistema de frases y frase de moda. */
  private readonly easyChat: EasyChatFlow;
  /** Personaje que cambia de papel (`RotatingNpc`). */
  private readonly rotatingNpc: RotatingNpcService;
  /** Televisión. */
  private readonly tv: TvService;

  /** La pantalla quedó en negro por un fadescreen y aún no ha vuelto. */
  private screenFaded = false;
  /** El script que acaba de hacer un warp (su waitstate lo termina). */
  private warpedRun: ScriptRun | null = null;
  /** La animación de la máquina del Centro Pokémon en curso (hasta que se quitan las bolas). */
  private pendingHealMachine: Promise<void> | null = null;
  /** Guarda la partida en su ranura (lo pone createGameApplication; lo usa el Salón de la Fama). */
  saveGame: (() => Promise<void>) | null = null;
  /** Los errantes (lo pone createGameApplication). */
  roamers: RoamerService | null = null;
  /** La Colina Entrenador (la pone createGameApplication). */
  trainerHill: TrainerHillService | null = null;
  /** La Torre Entrenador, si el juego la tiene. */
  trainerTower: TrainerTowerService | null = null;
  /** Encargos, masajes, tutores… */
  private readonly side: SideServices;
  /** Lo común del Frente Batalla. */
  readonly frontier: FrontierService;
  readonly tower: BattleTowerService;
  readonly facilities: FacilityService;
  readonly factoryRentals: FactoryService;
  readonly dome: DomeService;
  readonly pyramid: PyramidService;
  readonly pike: PikeService;
  readonly apprentice: ApprenticeService;
  /** El objeto que se le enseñó al aprendiz en la mochila (APPRENTICE_FUNC_OPEN_BAG). */
  private apprenticeItem = '';
  /** El brote masivo en curso (para el encuentro). */
  outbreak(): import('../../domain/tv/TvNews').ActiveOutbreak | null {
    return this.tv.outbreak();
  }

  /** Tras un combate salvaje: las noticias y los brotes (TryPutPokemonTodayOnAir). */
  async afterWildBattle(): Promise<void> {
    await this.tv.afterWildBattle();
  }

  /** Guarda en una ranura sin pasar por el bus de comandos (el script ya corre dentro de un comando). */
  saveToSlot: ((slot: string) => Promise<boolean>) | null = null;
  private pendingFanfare: Promise<void> | null = null;
  private pendingCry: Promise<void> | null = null;

  /** Vuelve a sonar la música del mapa actual (al entrar en él o al acabar un combate). */
  /** La música del sitio (GetCurrLocationDefaultMusic): la del mapa, salvo las de un lugar y las partidas en dos. */
  private locationMusic(map: WorldMap | null = this.session.currentMap, player: PlayerState | null = this.session.player): string | null {
    if (!map) return null;
    const field = this.config?.field;
    const special = field?.locationMusic?.find((m) => m.maps.includes(map.id) && (player?.getVar(m.zeroVar) ?? 0) === 0);
    if (special) return special.music;
    const music = map.data.music ?? null;
    const split = music ? field?.splitMusic?.[music] : undefined;
    if (split && player) return player.position.x < split.x ? split.west : split.east;
    return music;
  }

  /** Lo que debe sonar: la de hacer Surf, la de la bici o la del sitio (en algunas zonas, siempre la suya). */
  private mapMusic(map: WorldMap | null = this.session.currentMap, player: PlayerState | null = this.session.player): string | null {
    // Haciendo Surf suena su música en vez de la del mapa (como en el original).
    const mode = player?.data.movementMode;
    const own = this.config?.field.ownMusicSections?.includes(map?.data.regionMapSection ?? '');
    const surfMusic = mode === 'surf' && !own ? this.config?.field.surfMusic : undefined;
    // En bici suena la música de la bici (Overworld_SetSavedMusic(MUS_CYCLING) de bike.c).
    const bikeMusic = mode && isOnBike(mode) && !own ? this.config?.field.bikeMusic : undefined;
    return surfMusic || bikeMusic || this.locationMusic(map, player);
  }

  /** Los combates que solo se miran (DemoBattleUseCase; lo pone createGameApplication): `false` si se ha dejado a medias. */
  demoBattle: ((demo: DemoBattleConfig) => Promise<boolean>) | null = null;
  /** Vuelve a poner el combate guardado en la partida (lo pone createGameApplication). */
  recordedBattle: (() => Promise<void>) | null = null;

  /** `fadeMs`: la de antes se apaga primero (Overworld_ChangeMusicTo…); sin él, cambia en el acto (PlayNewMapMusic). */
  playMapMusic(fadeMs = 0): void {
    if (this.session.recapping) return;
    // La música del mapa quita la de la radio.
    this.session.radioSong = null;
    const music = this.mapMusic();
    if (music) this.audio.playMusic(music, { fadeMs });
    else this.audio.stopMusic(fadeMs || 500);
  }

  /** ¿Hay que dejar la música que suena al cambiar de mapa? (FLAG_DONT_TRANSITION_MUSIC). */
  private keepsMusic(): boolean {
    const flag = this.config?.field.dontTransitionMusicFlag;
    return !!flag && this.session.requirePlayer().hasFlag(flag);
  }

  /** TryFadeOutOldMapMusic: al empezar a salir de un mapa, su música se apaga si la del siguiente es otra (más deprisa si es interior). */
  leaveMusic(next: WorldMap, player: PlayerState): void {
    if (this.keepsMusic()) return;
    const indoors = next.data.mapType === 'indoor' || next.data.mapType === 'secret_base';
    this.audio.fadeOutUnless?.(this.mapMusic(next, player), FADE_STEP_MS * (indoors ? 2 : 4));
  }

  /** Lo que se lleva jugado desde que se cargó la partida, en milisegundos. */
  private playedNow(): number {
    return this.session.playClockStartedAt === null || !this.clock ? 0 : Math.max(0, this.clock.now() - this.session.playClockStartedAt);
  }

  /** ¿Se está ejecutando un script? */
  get isRunning(): boolean {
    return this.running;
  }

  // -------------------------------------------------------- ciclo del mapa

  /** Antes de dibujar un mapa: objetos según flags y script ON_TRANSITION. Devuelve el mapa efectivo. */
  async prepareMap(loaded: WorldMap): Promise<WorldMap> {
    this.mapLoads++;
    const config = await this.gameConfig();
    // Los eventos especiales encendidos en el menú principal ponen sus flags antes de mirar el mapa.
    const player = startEvents(config, this.session.requirePlayer(), this.session.activeEvents);
    this.session.player = player;
    // GenerateTrainerHillFloorLayout: un piso de la Colina toma el layout y los entrenadores del modo del reto.
    const hillMap = config.trainerHill && this.trainerHill ? await this.trainerHill.applyFloor(config.trainerHill, loaded) : loaded;
    const map = (await this.safariAreas.build(await this.pyramidFloor(config, hillMap))).withEncounterSet((variable) => player.getVar(variable));
    await this.pyramidBag(config, map);
    this.session.currentMap = map;
    this.session.helpPlace = null;
    this.session.rememberOutdoor();
    this.session.encounterTime = encounterTime(config, timeOfDay(this.hour(), config.timesOfDay), this.session.requirePlayer());
    if (!this.session.crossing) this.session.fishingChain = 0;
    // Al cargar un mapa, el jugador se crea visible (un ON_WARP puede ocultarlo después).
    this.session.playerInvisible = false;
    // Flags temporales (Fuerza, FLAG_TEMP_*…) que se borran al cambiar de mapa.
    const cleared = player.data.flags.filter((f) => clearedOnMapChange(config, f));
    let arrived = cleared.length > 0 ? player.with({ flags: player.data.flags.filter((f) => !cleared.includes(f)) }) : player;
    // Modo de movimiento según el mapa: bajo el agua se bucea; al emerger o salir del agua se nada o se anda.
    const tile = map.contains(arrived.position) ? map.tileAt(arrived.position) : null;
    const mode = arrived.data.movementMode;
    if (map.data.mapType === 'underwater') arrived = arrived.with({ movementMode: 'underwater' });
    // Donde no se puede ir en bici, se baja de ella (al entrar en casas, cuevas sin ciclismo…).
    else if (isOnBike(mode) && !map.data.allowCycling) arrived = arrived.with({ movementMode: 'walk' });
    // Navegando bajo un puente se sigue navegando.
    else if (mode === 'surf' && tile && config.field.surfUnderBridges && isUnderBridge(tile)) { /* nada que cambiar */ }
    else if ((mode === 'underwater' || mode === 'surf') && tile) arrived = arrived.with({ movementMode: isSurfable(tile.behavior) ? 'surf' : 'walk' });
    if (arrived !== player) this.session.player = arrived;
    this.followers.leavingMap();
    this.visibleWild.leavingMap();
    this.session.resetObjects(map, arrived);
    // Lo que pasa al pisar (setstepcallback) y los agujeros (setholewarp) son de cada mapa.
    this.session.stepCallback = null;
    this.session.cameraViewOffset = { x: 0, y: 0 };
    this.session.cameraObject = null;
    this.session.buriedObjects = new Set(map.data.events.flatMap((e) => ('disguise' in e && e.disguise === 'buried' ? [e.localId] : [])));
    this.session.crackedPending = [];
    this.session.holeWarp = null;
    this.session.bikeSpeed = 0;
    this.session.wildImmunitySteps = 0;
    await this.dexNav.onMapLoaded();
    if (this.session.rotatingGates?.mapId !== map.id) this.session.rotatingGates = null;
    // Mapas a oscuras: sin Destello, el máximo de oscuridad (SetDefaultFlashLevel de overworld.c).
    if (map.data.requiresFlash) this.session.flashLevel = config.field.flashFlag && arrived.hasFlag(config.field.flashFlag) ? 1 : config.field.darkFlashLevel;
    await this.dailyEvents(config);
    // TryUpdateRandomTrainerRematches: al llegar a un mapa, los registrados de ese mapa pueden querer revancha.
    await this.vsSeeker.onMapLoaded();
    // Con el Buscapelea en la mochila solo hay las revanchas que él encuentra.
    if (config.rematch && (await this.vsSeeker.enabled())) this.session.player = stopSeeking(this.session.requirePlayer());
    else if (config.rematch) this.session.player = updateRandomRematches(this.session.requirePlayer(), config.rematch, config.flags.badges, map.id, () => this.random.nextInt(65_536));
    await this.tv.onMapLoaded();
    await this.berries.update();
    // ClearTempFieldEventData: al cargar el mapa se borran las VAR_TEMP_*; las especiales (VAR_0x8000…, VAR_RESULT)
    // siguen como estaban (la sala previa de la Fábrica mira en su ON_WARP el VAR_0x8006 del script que hizo el warp).
    this.session.scriptTemps = Object.fromEntries(Object.entries(this.session.scriptTemps).filter(([k]) => !/^VAR_TEMP_/.test(k)));
    const scripts = (await this.load()).mapScripts[map.id];
    if (scripts?.onTransition) {
      await this.execute(scripts.onTransition, null, { silent: true });
      this.session.refreshObjectVisibility(this.session.requirePlayer());
    }
    // Los objetos se crean ahora (TrySpawnObjectEvents): los de gráfico var_N se quedan con el VAR_OBJ_GFX_ID_N de este
    // momento (el ON_WARP de las salas del Pike lo cambia luego, y Lucy, oculta, aparece con el suyo).
    for (const st of this.session.objects.values()) this.freezeGfx(st);
    // ON_LOAD: preparan la disposición del mapa (puertas abiertas, casillas cambiadas…).
    if (scripts?.onLoad) await this.execute(scripts.onLoad, null, { silent: true });
    // ON_RESUME: también al cargar el mapa (y al volver de un combate): pasos especiales, agujeros…
    if (scripts?.onResume) await this.execute(scripts.onResume, null, { silent: true });
    // La Pirámide: el radio de luz que ha puesto su ON_TRANSITION (pyramid_updatelight 32).
    if (isFrontierPlace((await this.gameConfig()).frontier, map.id, 'pyramidFloor', 'pyramidTop')) {
      this.session.currentMap = new WorldMap({ ...this.session.requireMap().data, lightRadius: this.pyramid.light() } as never);
    }
    // Bases secretas: la entrada abierta de la base del jugador y, dentro, sus adornos y su PC.
    await this.secretBases.onMapLoaded(map);
    // Un setweather de ON_TRANSITION se aplica al cargar el mapa, sin doweather (como pokeemerald).
    if (this.session.queuedWeather !== null) {
      this.session.weather = this.session.queuedWeather;
      this.session.queuedWeather = null;
    }
    // FLAG_DONT_TRANSITION_MUSIC: la música sigue (Overworld_PlaySpecialMapMusic no cambia la canción).
    if (!this.keepsMusic()) this.playMapMusic(CHANGE_FADE_MS);
    this.ambient.onMapLoaded(this.session.requireMap(), config);
    this.updateTimeTint(config, true);
    const crossing = this.session.crossing;
    this.session.crossing = null;
    await this.followers.onMapLoaded(crossing);
    await this.visibleWild.onMapLoaded(crossing ? this.session.crossingShift : null);
    const effective = this.session.effectiveMap();
    // FLAG_HIDE_MAP_NAME_POPUP: sin el cartel del nombre (ShowMapNamePopup no hace nada).
    if (config.field.hideMapNameFlag && effective.data.showMapName && this.session.requirePlayer().hasFlag(config.field.hideMapNameFlag)) {
      return new WorldMap({ ...effective.data, showMapName: false });
    }
    return effective;
  }

  /**
   * Sucesos diarios (DoDailyEvents de clock.c) al cambiar de día: se borran las flags
   * diarias, cambian las frases de moda y avanza el Pokérus.
   */
  /** El parpadeo del ordenador de la lotería en marcha (se para con EndLotteryCornerComputerEffect). */
  private lotteryFlicker: { stop: boolean } | null = null;

  /** Cambia casillas del mapa y las dibuja al momento. */
  private async setTilesNow(changes: readonly MetatileChange[]): Promise<void> {
    const map = this.session.requireMap();
    for (const c of changes) this.session.tileOverrides.set(`${c.x},${c.y}`, c);
    await this.presenter.setMetatiles(changes.map((c) => ({ ...c, above: map.data.metatiles?.[String(c.metatile)]?.above ?? false })));
  }

  /**
   * Especiales con animación o azar: el ascensor de los grandes almacenes (ventana "Now on:", viaje con la cámara que
   * vibra y las luces de la ventanilla), el ordenador de la lotería que parpadea y perder fans con el tiempo de juego.
   */
  private async withVar(run: ScriptRun, name: string | undefined, value: number): Promise<ScriptRun> {
    return (await this.engineReady()).patch(run, { temps: { [name ?? 'VAR_RESULT']: value } });
  }

  /** Hace un `special` del mapa. `silent`: sin enseñarlo; `resultVar`: dónde deja la respuesta. */
  private async fieldSpecial(action: SpecialAction, run: ScriptRun, silent: boolean, resultVar?: string): Promise<ScriptRun> {
    const config = await this.gameConfig();
    const frames = (n: number): Promise<void> => this.presenter.delay((n * 1000) / 60);
    const elevator = config.elevator;
    switch (action as string) {
      case 'sky_battle.try': {
        // TrySkyBattle: si alguno puede volar, el combate que venga será aéreo; la variable apunta quiénes van.
        const player = this.session.requirePlayer();
        const flag = feature(config, 'skyBattle.flag');
        const variable = feature(config, 'skyBattle.variable');
        const all = await this.repository.getAllSpecies();
        const able = player.data.party.map((m) => canSkyBattle(config, m, all.get(m.speciesId)));
        const ready = !!flag && typeof variable === 'string' && player.data.party.some((m, i) => able[i] && m.currentHp > 0);
        const engine = await this.engineReady();
        if (!ready) return engine.patch(run, { temps: { [resultVar ?? 'VAR_RESULT']: 0 } });
        const mask = able.reduce((bits, yes, i) => bits | (yes ? 1 << i : 0), 0);
        this.session.player = (flag === ALWAYS ? player : player.setFlag(flag)).setVar(variable, mask);
        return engine.patch(run, { temps: { [resultVar ?? 'VAR_RESULT']: 1 } });
      }
      case 'party.field_poison': {
        // Task_TryFieldPoisonWhiteOut: uno a uno, los que el veneno ha dejado sin PS (hasta la 3.ª generación) o a los que se les pasa.
        const faints = fieldGen(config, 'poisonDamage') < 4;
        for (const { uid } of this.session.requirePlayer().data.party) {
          const mon = this.session.requirePlayer().data.party.find((m) => m.uid === uid);
          if (!mon || !poisonedOut(mon, config)) continue;
          const cured = { ...(faints ? adjustFriendship(mon, 'faint_field_poison', await friendshipContext(this.session, this.repository)) : mon), status: NO_STATUS };
          const player = this.session.requirePlayer();
          this.session.player = player.with({ party: player.data.party.map((m) => (m.uid === uid ? cured : m)) });
          if (!silent) await this.presenter.showMessage(textPages(faints ? 'field.poison_fainted' : 'gText_PkmnFainted_FldPsn', { STR_VAR_1: mon.nickname ?? this.speciesName(mon.speciesId) }), { ask: 'none' });
        }
        if (!silent) await this.presenter.closeMessage();
        // Sin nadie en pie: FLDPSN_WHITEOUT, o FLDPSN_FRONTIER_WHITEOUT en las instalaciones, que tienen su propio final.
        const player = this.session.requirePlayer();
        const engine = await this.engineReady();
        const facility = isFrontierPlace(config.frontier, this.session.currentMap?.id, 'pyramidFloor', 'pyramidTop', 'pikePaths', 'pikeNormal', 'pikeWild');
        // FLDPSN_NO_WHITEOUT (0), FLDPSN_WHITEOUT (1) y FLDPSN_FRONTIER_WHITEOUT (2).
        const lost = player.firstAblePokemon() ? 0 : facility || (config.trainerHill && (await this.trainerHill?.inChallenge(config.trainerHill))) ? 2 : 1;
        return engine.patch(run, { temps: { VAR_RESULT: lost } });
      }
      case 'fruit_tree.look':
      case 'fruit_tree.pick': {
        // El árbol con el que se habla: qué da (VAR_0x8004) y cuántos (VAR_0x8005).
        const id = run.triggeredBy != null ? this.session.objects.get(run.triggeredBy)?.event.fruitTreeId ?? -1 : -1;
        const tree = config.fruitTrees?.[id];
        const engine = await this.engineReady();
        const player = this.session.requirePlayer();
        if (action as string === 'fruit_tree.look') {
          // ObjectEventInteractionGetApricornTreeData: y el nombre, en plural si hay más de uno.
          const count = fruitsOn(config.fruitTrees ?? [], player.data.pickedTrees ?? [], id, this.random);
          const own = this.itemNames.get(tree?.item ?? '') ?? '';
          const name = count === 1 ? own : this.itemPlurals.get(tree?.item ?? '') ?? `${own}s`;
          return engine.patch(run, { temps: { VAR_0x8004: engine.numberOf(`ITEM_${(tree?.item ?? '').toUpperCase()}`), VAR_0x8005: count }, strVars: { 0: name } });
        }
        // ObjectEventInteractionPickApricornTree: si caben, a la bolsa los que se han visto, y hasta mañana no da más.
        const count = run.temps['VAR_0x8005'] ?? 0;
        const fits = !!tree && count > 0 && fitsInBag(player, ItemId(tree.item), count);
        if (fits) {
          await this.addItem(tree.item, count);
          this.session.player = this.session.requirePlayer().with({ pickedTrees: [...(player.data.pickedTrees ?? []), id] });
        }
        return engine.patch(run, { temps: { VAR_0x8006: fits ? 1 : 0, VAR_RESULT: this.itemPockets.get(tree?.item ?? '') ?? 0 } });
      }
      case 'player.mount_bike': {
        // ForcePlayerOntoBike.
        const rider = this.session.requirePlayer();
        if (rider.data.movementMode !== 'walk') return run;
        this.session.player = rider.with({ movementMode: 'acro_bike' });
        if (!silent) await this.presenter.play({ type: 'player.bike_changed', mode: 'acro_bike' });
        this.playMapMusic(CHANGE_FADE_MS);
        return run;
      }
      case 'player.start_surfing': {
        // ForcePlayerToStartSurfing: ya está en el agua (se cae en la corriente).
        const at = this.session.requirePlayer();
        this.session.player = at.with({ movementMode: 'surf' });
        const here = at.position.toJSON();
        if (!silent) await this.presenter.play({ type: 'player.surf_mounted', from: here, to: here, facing: at.facing });
        this.playMapMusic();
        return run;
      }
      case 'player.stop_surfing': {
        // SeafoamIslandsB4F_CurrentDumpsPlayerOnLand: salta a tierra, hacia arriba.
        const at = this.session.requirePlayer();
        const to = at.position.step('up');
        this.session.player = at.moveTo(at.mapId, to, 'up').with({ movementMode: 'walk' });
        if (!silent) await this.presenter.play({ type: 'player.surf_dismounted', from: at.position.toJSON(), to: to.toJSON(), facing: 'up' });
        this.playMapMusic(CHANGE_FADE_MS);
        return run;
      }
      case 'player.fall': {
        // DoFallWarp: cae al destino que ya hay puesto.
        const target = this.session.holeWarp;
        const at = this.session.requirePlayer().position;
        if (target && !silent) await this.warp(target, null, at.x, at.y, false, false, 'fall');
        return run;
      }
      case 'trainer_tower.outside_lobby': {
        // IsPlayerNotInTrainerTowerLobby.
        const lobby = config.trainerTower?.lobbyMap === String(this.session.currentMap?.id ?? '');
        return (await this.engineReady()).patch(run, { temps: { [resultVar ?? 'VAR_RESULT']: lobby ? 0 : 1 } });
      }
      case 'recap.rest':
        this.recap?.rested();
        return run;
      case 'help.set':
        this.session.helpPlace = config.help?.scriptPlaces[run.temps['VAR_0x8004'] ?? 0] ?? null;
        return run;
      case 'help.backup':
        this.session.helpBackup = this.session.helpPlace;
        return run;
      case 'help.restore':
        this.session.helpPlace = this.session.helpBackup;
        return run;
      case 'help.from_map':
        this.session.helpPlace = null;
        return run;
      case 'pokedex.mark_seen':
      case 'dossier.unlock_note':
      case 'dossier.set_look':
      case 'pokedex.is_national':
      case 'party.has_species':
      case 'party.has_own_species':
      case 'mon.massage':
      case 'request.sample':
      case 'trophies.update':
      case 'starter_move.offer':
      case 'starter_move.learned':
      case 'slots.random_machine':
      case 'starter.species':
      case 'trainer_card.brags':
      case 'trainer_card.photo':
      case 'pokedex.count':
      {
        const out = await this.side.run(action, (name) => run.temps[name] ?? this.session.requirePlayer().getVar(name), resultVar ?? 'VAR_RESULT');
        return out ? (await this.engineReady()).patch(run, { ...(out.temps ? { temps: out.temps } : {}), ...(out.strVars ? { strVars: out.strVars } : {}) }) : run;
      }
      case 'trash_cans.set':
      case 'teleporter.housing':
      case 'teleporter.cable':
      case 'elevator.current_floor':
      case 'elevator.menu_position':
      case 'ferry.number':
      case 'ferry.left_of_sailor':
      case 'ferry.sail':
      case 'exhibit.open':
      case 'exhibit.close':
      case 'cruise_ship.depart': {
        const changed = await this.scenes.handle(action, (name) => run.temps[name] ?? this.session.requirePlayer().getVar(name));
        if (!changed) return run;
        const temps = resultVar && 'VAR_RESULT' in changed ? { ...changed, [resultVar]: changed['VAR_RESULT']! } : changed;
        return (await this.engineReady()).patch(run, { temps });
      }
      case 'tile_puzzle.open': {
        // AlphPuzzle_LaunchApp: el puzle siempre empieza de nuevo; si se resuelve, se pone su bandera.
        const index = run.temps['VAR_0x8004'] ?? 0;
        const board = config.tilePuzzle?.boards[index];
        if (!board || !config.tilePuzzle || !this.presenter.playTilePuzzle || silent) return run;
        const solved = await this.presenter.playTilePuzzle(new TilePuzzleGame(board), { index, sounds: config.tilePuzzle.sounds });
        if (solved) this.session.player = this.session.requirePlayer().setFlag(board.flag);
        return run;
      }
      case 'scratch_cards.play': {
        // ScratchOffCards_LaunchApp: se juegan todas las compradas; el guion da los premios, que se dejan como números.
        const rules = config.scratchCards;
        if (!rules) return run;
        const cards = Array.from({ length: rules.cards }, () => new ScratchCard(rules, this.random));
        if (!silent) await this.presenter.playScratchCards?.(cards, { sounds: rules.sounds, nameOf: (item) => this.itemNames.get(item) ?? item.toUpperCase() });
        const { constants } = await this.load();
        const temps: Record<string, number> = {};
        cards.forEach(({ prize }, i) => {
          temps[rules.variables.items[i] ?? ''] = prize ? constants?.[`ITEM_${prize.item.toUpperCase()}`] ?? 0 : 0;
          temps[rules.variables.counts[i] ?? ''] = prize?.count ?? 0;
        });
        return (await this.engineReady()).patch(run, { temps });
      }
      case 'plaque.show': {
        const picture = config.plaques?.[run.temps['VAR_0x8004'] ?? 0];
        if (picture && !silent) await this.presenter.showPlaque?.(picture);
        return run;
      }
      case 'mining.play': {
        if (!config.mining || !this.presenter.playMining || silent) return run;
        const game = new MiningGame(config.mining, { minItems: feature(config, 'mining.minItems'), maxItems: feature(config, 'mining.maxItems'), stones: feature(config, 'mining.stones') }, (n) => this.random.nextInt(n));
        const items = await this.repository.getAllItems();
        const constant = (i: number): string => game.items[i]?.object.item ?? '';
        await this.presenter.playMining({
          game, sounds: config.mining.sounds, ownMessageBox: feature(config, 'mining.ownMessageBox'),
          itemName: (i) => items.get(ItemId(constant(i).replace(/^ITEM_/, '').toLowerCase()))?.name ?? '',
          take: async (i) => {
            const item = items.get(ItemId(constant(i).replace(/^ITEM_/, '').toLowerCase()));
            return !!item && fitsInBag(this.session.requirePlayer(), item.id, 1) && (await this.addItem(constant(i), 1)) !== null;
          },
        });
        return run;
      }
      case 'item_ball.load': {
        // GetItemBallIdAndAmountFromTemplate: el objeto de la bola con la que se habla y cuántos son.
        const item = run.triggeredBy === null ? undefined : this.session.objects.get(run.triggeredBy)?.event.item;
        const number = item ? (await this.load()).constants?.[item.id] ?? 0 : 0;
        return (await this.engineReady()).patch(run, { temps: { [resultVar ?? 'VAR_RESULT']: number, VAR_0x8009: item?.quantity ?? 1 } });
      }
      case 'rock_smash.roll': {
        // rockSmashRNG: 0 nada, 1 un salvaje, 2 un objeto. Sin objetos, lo del salvaje se tira al buscarlo.
        const config = await this.gameConfig();
        const rules = feature(config, 'rockSmash.items');
        if (rules === 'none') return this.withVar(run, resultVar, 1);
        const tables = tablesAt(this.session.requireMap().data.encounters ?? [], this.session.encounterTime);
        const smasher = this.session.requirePlayer().data.party[run.temps['VAR_0x8006'] ?? 0];
        const result = rockSmashResult(rules, tables.find((t) => t.method === 'rock_smash')?.rate ?? 0, feature(config, 'rockSmash.itemChance'), smasher, run.temps['VAR_0x8004'] === 1, this.random);
        return this.withVar(run, resultVar, ['nothing', 'encounter', 'item'].indexOf(result));
      }
      case 'rock_smash.item': {
        const config = await this.gameConfig();
        const { id, mapType } = this.session.requireMap().data;
        const smasher = this.session.requirePlayer().data.party[run.temps['VAR_0x8006'] ?? 0];
        const item = config.rockSmash ? rockSmashItem(config.rockSmash, feature(config, 'rockSmash.items'), { id: String(id), mapType }, smasher, this.random) : null;
        const number = item ? (await this.load()).constants?.[`ITEM_${item.toUpperCase()}`] ?? 0 : 0;
        return (await this.engineReady()).patch(run, { temps: { VAR_0x8005: number } });
      }
      case 'dowsing.quiet':
      case 'dowsing.update':
        if (!silent) await this.updateDowsing(action === 'dowsing.quiet');
        return run;
      case 'follower.update':
        await this.followers.update(silent);
        return run;
      case 'follower.remove':
        await this.followers.remove(silent);
        return run;
      case 'contest.try_enter':
      case 'contest.mon_condition':
      case 'contest.rand':
      case 'contest.buffer_names':
      case 'contest.player_id':
      case 'contest.winner_id':
      case 'contest.buffer_winner_mon':
      case 'contest.buffer_winner_trainer':
      case 'contest.give_ribbon':
      case 'contest.has_won_before':
      case 'contest.should_ready_artist':
      case 'contest.trainer_gfx':
      case 'contest.show_mon_pic':
      case 'contest.hide_mon_pic':
      case 'contest.is_wireless':
      case 'contest.multiplayer_id':
      case 'contest.hall_warp':
      case 'contest.start':
      case 'contest.results':
      case 'contest.save_museum_painting':
      case 'contest.give_artist_ribbon':
      case 'contest.count_museum_paintings':
        return this.contestSpecial(action as string, run, silent, resultVar);
      case 'blender.start': {
        // DoBerryBlending: VAR_0x8004 rivales del ordenador (0 sería por cable, FASE MULTIJUGADOR).
        const opponents = run.temps['VAR_0x8004'] ?? 0;
        const controller = opponents > 0 && !silent ? await this.blender.controller(opponents) : null;
        if (controller && this.presenter.runBerryBlender) await this.presenter.runBerryBlender(controller);
        this.playMapMusic();
        return run;
      }
      case 'blender.show_records': {
        // ShowBerryBlenderRecordWindow: la ventana de 18×11 casillas en 6,4 con el récord de 2, 3 y 4 jugadores.
        if (silent) return run;
        const records = this.session.requirePlayer().data.blenderRecords ?? [0, 0, 0];
        const rpm = (r: number): string => `${String(Math.floor(r / 100)).padStart(3, ' ')}${text('berry_blender.sText_Dot')}${String(r % 100).padStart(2, '0')}${text('berry_blender.sText_RPM')}`;
        await this.presenter.showTextWindow({ left: 6, top: 4, width: 18, height: 11 }, [
          { text: text('berry_blender.sText_BlenderMaxSpeedRecord'), y: 1 },
          { text: text('berry_blender.sText_234Players'), y: 41, x: 4, align: 'left' },
          ...[0, 1, 2].map((i) => ({ text: rpm(records[i] ?? 0), y: 41 + i * 16, x: 140, align: 'right' as const })),
        ]);
        return run;
      }
      case 'records.hide':
        if (!silent) await this.presenter.closeTextWindow();
        return run;
      case 'scene.play':
        // Escena aparte de la historia y vuelta al mapa con su música (CB2_ReturnToFieldContinueScriptPlayMapMusic).
        if (!silent && this.presenter.playStoryScene && config.specials.storyScene) {
          await this.presenter.playStoryScene({ id: config.specials.storyScene, variant: run.temps['VAR_0x8004'] ?? 0 });
          this.playMapMusic();
          // Al volver al campo la pantalla aparece desde negro (FieldCB_ContinueScriptHandleMusic).
          if (this.screenFaded) {
            await this.presenter.fadeIn(250);
            this.screenFaded = false;
          }
        }
        return run;
      case 'event_ticket.give': {
        const ticket = config.eventTickets?.[run.temps['VAR_0x8004'] ?? 0];
        const item = ticket ? await this.repository.getItem(ItemId(ticket.item)).catch(() => null) : null;
        if (!ticket || !item) return run;
        const given = giveEventTicket(this.session.requirePlayer(), ticket, item);
        this.session.player = given.player;
        return (await this.engineReady()).setResult(run, ['given', 'already', 'no_room'].indexOf(given.result));
      }
      case 'puzzle.step_limit':
        return silent ? run : this.touchRock(run);
      case 'puzzle.step_limit_show': {
        // SetDeoxysRockPalette: el color de su nivel al volver al mapa.
        const player = this.session.requirePlayer();
        const puzzle = config.field.stepPuzzles?.find((p) => p.mapId === String(player.mapId));
        if (puzzle) await this.presenter.setObjectFrame?.(puzzle.localId, player.getVar(puzzle.levelVar));
        return run;
      }
      case 'hide_and_seek.above_grass': {
        // SetMewAboveGrass: se le ve por delante de la hierba; si sale ahora, la mueve y deja de esconderse.
        const player = this.session.requirePlayer();
        const game = config.field.hideAndSeek?.find((g) => g.mapId === String(player.mapId));
        const state = game ? this.session.objects.get(game.localId) : undefined;
        if (!game || !state) return run;
        const emerging = (run.temps['VAR_0x8004'] ?? 0) === 0;
        if (emerging) this.session.player = player.setVar(game.stepVar, HIDE_AND_SEEK_FOUND);
        this.session.buriedObjects.delete(game.localId);
        if (silent) return run;
        await this.presenter.setObjectVisible(game.localId, true, { ...state.event, at: { x: state.x, y: state.y }, facing: state.facing });
        // En el original, con el jugador debajo (DIR_NORTH) no pasa por delante de él.
        await this.presenter.setObjectAboveGrass?.(game.localId, { emerging, front: !emerging || player.facing !== 'up' });
        return run;
      }
      case 'hide_and_seek.clear_grass':
        if (!silent) await this.presenter.clearEmergingGrass?.();
        return run;
      case 'thin_ice.restore': {
        // SetIcefallCaveCrackedIceMetatiles: las que ya estaban agrietadas.
        const flagged = config.field.flaggedIce;
        for (const t of flagged?.tiles ?? []) if (this.session.requirePlayer().hasFlag(t.flag)) this.session.tileOverrides.set(`${t.x},${t.y}`, { x: t.x, y: t.y, metatile: flagged!.crackedMetatile, impassable: false });
        const ice = config.field.thinIce;
        if (ice) this.restoreThinIce(ice);
        return run;
      }
      case 'camera.spawn': {
        // SpawnCameraObject: un objeto invisible en la casilla del jugador, al que pasa a seguir la cámara.
        const p = this.session.requirePlayer().position;
        const x = p.x + this.session.cameraViewOffset.x;
        const y = p.y + this.session.cameraViewOffset.y;
        this.session.cameraObject = { x, y };
        if (!silent) await this.presenter.spawnCameraObject?.({ x, y });
        return run;
      }
      case 'camera.place': {
        // La cámara se va a una casilla cualquiera (VAR_0x8004 y VAR_0x8005) y se queda en ella.
        const at = { x: run.temps['VAR_0x8004'] ?? 0, y: run.temps['VAR_0x8005'] ?? 0 };
        this.session.cameraObject = at;
        if (!silent) await this.presenter.spawnCameraObject?.(at, true);
        return run;
      }
      case 'camera.remove':
        // RemoveCameraObject: la cámara vuelve a seguir al jugador desde donde está (sin saltar).
        if (this.session.cameraObject) {
          const p = this.session.requirePlayer().position;
          this.session.cameraViewOffset = { x: this.session.cameraObject.x - p.x, y: this.session.cameraObject.y - p.y };
        }
        this.session.cameraObject = null;
        if (!silent) await this.presenter.removeCameraObject?.();
        return run;
      case 'music.fade_out':
        // Script_FadeOutMapMusic: FadeOutMapMusic(4) (16 pasos de 4 fotogramas) y el script espera.
        if (!silent) {
          if (this.audio.fadeMusic) await this.audio.fadeMusic('out', (64 * 1000) / 60);
          this.audio.stopMusic();
        }
        return run;
      case 'orb_effect.start': {
        // DoOrbEffect: VAR_RESULT elige el orbe (0 rojo a la izquierda, 1 azul a la derecha, 2 rojo y 3 azul en medio).
        const which = run.temps['VAR_RESULT'] ?? 0;
        const orb = { blue: which === 1 || which >= 3, centerX: which === 0 ? 104 : which === 1 ? 136 : 120, centerY: 80 };
        if (!silent && this.presenter.startOrbEffect) this.pendingState = this.presenter.startOrbEffect(orb);
        return run;
      }
      case 'orb_effect.fade_out':
        if (!silent) void this.presenter.fadeOutOrbEffect?.();
        return run;
      case 'spray.last_type':
      case 'spray.count':
      case 'spray.first':
      case 'spray.menu':
      case 'spray.apply':
        return this.spraySpecial(action as string, run, silent, resultVar);
      case 'weekly_gift.days_left': {
        // GetDaysUntilPacifidlogTMAvailable: 0 si han pasado 7 días desde el último regalo; si no, los que faltan.
        const engine = await this.engineReady();
        const dayVar = config.specials.weeklyGiftDayVar ?? '';
        const days = this.gameDays();
        const received = this.session.requirePlayer().getVar(dayVar);
        const left = days - received >= 7 ? 0 : days < 0 ? 8 : 7 - (days - received);
        return engine.patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: left } });
      }
      case 'weekly_gift.set_received': {
        const dayVar = config.specials.weeklyGiftDayVar ?? '';
        this.session.player = this.session.requirePlayer().setVar(dayVar, this.gameDays() & 0xffff);
        const engine = await this.engineReady();
        return engine.patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: this.gameDays() & 0xffff } });
      }
      case 'clock.week_count': {
        // GetWeekCount: semanas desde que empezó el reloj del juego (hasta 9999).
        const engine = await this.engineReady();
        const start = this.session.requirePlayer().data.clockStartDay ?? this.today();
        const weeks = Math.min(9999, Math.floor(Math.max(0, this.today() - start) / 7));
        return engine.patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: weeks } });
      }
      case 'phone.prepare': {
        // Los nombres van a sus huecos, sin tocar los demás.
        const engine = await this.engineReady();
        const { temps, strVars } = await this.phone.prepare(run.temps['VAR_0x8004'] ?? 0);
        return engine.patch(run, { temps: { ...run.temps, ...temps }, strVars: Object.assign([...run.strVars], strVars) });
      }
      case 'phone.box_space': {
        const engine = await this.engineReady();
        const { free, strVars } = await this.phone.boxSpace();
        return engine.patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: free }, strVars: Object.assign([...run.strVars], strVars) });
      }
      case 'radio.playing': {
        // ¿Suena en la radio la música con ese número?
        const engine = await this.engineReady();
        const code = radioEffect((await this.gameConfig()).radio, this.session.radioSong)?.code;
        return engine.patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: code !== undefined && code === run.temps['VAR_0x8004'] ? 1 : 0 } });
      }
      case 'items.total':
      case 'items.look':
      case 'items.choose': {
        // Los de la colección que se llevan encima, con cuántos hay de cada uno.
        const { inventory } = this.session.requirePlayer();
        const all = await Promise.all((config.specials.collection ?? []).map((id) => this.repository.getItem(ItemId(id))));
        const owned = all.map((item) => ({ item, count: inventory.quantityOf(item.id) }));
        const engine = await this.engineReady();
        if (action === 'items.total') return engine.patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: owned.reduce((n, o) => n + o.count, 0) } });
        const row = ({ item, count }: (typeof owned)[number]) => ({ label: item.name, value: text('gText_xVar1', { STR_VAR_1: String(count) }), description: item.description });
        // Mirarla: salen todos, también los que no se tienen.
        if (action === 'items.look') {
          if (!silent) await this.presenter.chooseFromList({ rows: owned.map(row), cancellable: true, readOnly: true });
          return run;
        }
        // Elegir: solo los que hay, y luego cuántos; al dejar la cantidad se vuelve a la lista.
        const offered = owned.filter((o) => o.count > 0);
        let [chosen, quantity] = [-1, 0];
        while (!silent && quantity === 0) {
          chosen = await this.presenter.chooseFromList({ rows: offered.map(row), cancellable: true, initial: Math.max(0, chosen) });
          const picked = offered[chosen];
          if (!picked) break;
          quantity = await this.presenter.chooseQuantity({ max: picked.count });
        }
        const constant = quantity > 0 ? `ITEM_${String(offered[chosen]?.item.id).toUpperCase()}` : '';
        return engine.patch(run, { temps: { ...run.temps, VAR_0x8004: this.data?.constants?.[constant] ?? 0, VAR_0x8005: quantity } });
      }
      case 'player.look_state':
        // A pie, en bici, navegando o con un traje puesto.
        return (await this.engineReady()).patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: playerLookState((await this.gameConfig()).outfits, this.session.requirePlayer()) } });
      case 'film.play': {
        // La película número VAR_0x8004, de día o de noche y con quien juega.
        const film = config.films?.[run.temps['VAR_0x8004'] ?? 0];
        const time = timeOfDay(this.hour(), config.timesOfDay);
        if (film && !silent) await this.presenter.playFilm?.(filmFor(film, time === 'evening' || time === 'night' ? time : 'day', this.session.requirePlayer().data.gender));
        return run;
      }
      case 'map_effect.show':
        // El efecto número VAR_0x8004 de encima del mapa (sobre VAR_0x8005, si va sobre alguien): el `waitstate` espera a que acabe.
        if (!silent && this.presenter.showMapEffect && config.mapStage) this.pendingState = this.presenter.showMapEffect(config.mapStage, run.temps['VAR_0x8004'] ?? 0, run.temps['VAR_0x8005']);
        return run;
      case 'map_effect.hide':
        // Quita el que esté en el sitio del número VAR_0x8004, o todos si no hay ninguno con ese número.
        if (!silent && config.mapStage) await this.presenter.hideMapEffect?.(config.mapStage, run.temps['VAR_0x8004'] ?? 0);
        return run;
      case 'camera.pan_to':
        // El encuadre número VAR_0x8004; con uno que no está, la cámara vuelve al jugador. El `waitstate` espera a que llegue.
        if (!silent && this.presenter.panCamera) this.pendingState = this.presenter.panCamera(config.mapStage?.spots[run.temps['VAR_0x8004'] ?? 0] ?? null);
        return run;
      case 'object.descend': {
        // Quien baja del cielo: se le ve desde arriba hasta su sitio.
        const descent = config.mapStage?.descents[run.temps['VAR_0x8004'] ?? 0];
        if (!silent && descent && this.presenter.flyDown) this.pendingState = this.presenter.flyDown(descent);
        return run;
      }
      case 'photos.take':
        await this.photos.take(run.temps['VAR_0x8004'] ?? 0, silent);
        return run;
      case 'photos.full': {
        const full = await this.photos.full();
        return (await this.engineReady()).patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: full ? 1 : 0 } });
      }
      case 'seals.count':
        return (await this.engineReady()).patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: this.seals.count(run.temps['VAR_0x8004'] ?? 0) } });
      case 'seals.give':
        await this.seals.give(run.temps['VAR_0x8004'] ?? 0, run.temps['VAR_0x8005'] ?? 0);
        return run;
      case 'seals.give_random': {
        // Los tres que han tocado; 0, ninguno.
        const [first, second, third] = await this.seals.giveRandom();
        return (await this.engineReady()).patch(run, { temps: { ...run.temps, VAR_0x8004: first, VAR_0x8005: second, VAR_0x8006: third } });
      }
      case 'seals.name': {
        // El nombre del sello de VAR_RESULT, al hueco que dice VAR_0x8004 (de cuatro en adelante, en plural).
        const [id, where] = [run.temps['VAR_RESULT'] ?? 0, run.temps['VAR_0x8004'] ?? 0];
        const strVars = [...run.strVars];
        strVars[where % 4] = text(`${where >= 4 ? 'sealsMany' : 'seals'}.${id}`);
        return (await this.engineReady()).patch(run, { strVars });
      }
      case 'safari_areas.check':
        return (await this.engineReady()).patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: await this.safariAreas.check() } });
      case 'safari_areas.place':
        return (await this.engineReady()).patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: silent ? NO_OBJECT : await this.safariAreas.decorate() } });
      case 'safari_areas.front': {
        // Cuál es el objeto de delante, y su puesto entre los de la zona.
        const { id, index } = await this.safariAreas.inFront();
        return (await this.engineReady()).patch(run, { temps: { ...run.temps, VAR_0x8004: id, VAR_0x8005: index } });
      }
      case 'safari_areas.remove':
        await this.safariAreas.remove(run.temps['VAR_0x8004'] ?? 0);
        return run;
      case 'safari_areas.name': {
        // El nombre del objeto de VAR_RESULT, al hueco que dice VAR_0x8004.
        const strVars = [...run.strVars];
        strVars[run.temps['VAR_0x8004'] ?? 0] = text(`safariObjects.${run.temps['VAR_RESULT'] ?? 0}`);
        return (await this.engineReady()).patch(run, { strVars });
      }
      case 'safari_areas.customize':
        if (!silent) await this.safariAreas.customize();
        return run;
      case 'safari_areas.passed':
        return (await this.engineReady()).patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: (await this.safariAreas.passed(run.temps['VAR_0x8004'] ?? 0)) ? 1 : 0 } });
      case 'safari_areas.wait':
        await this.safariAreas.wait(run.temps['VAR_0x8004'] ?? 0);
        return run;
      case 'safari_areas.leave':
        await this.safariAreas.leave();
        return run;
      case 'safari_areas.news': {
        // Cuántas zonas tienen Pokémon nuevos; sus nombres, seguidos desde el hueco de VAR_0x8004.
        const names = await this.safariAreas.takeNews();
        const strVars = Object.assign([...run.strVars], Object.fromEntries(names.map((name, i) => [(run.temps['VAR_0x8004'] ?? 0) + i, name])));
        return (await this.engineReady()).patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: names.length }, strVars });
      }
      case 'machine.ride':
        await this.rideMachine(silent);
        return run;
      case 'machine.move':
        await this.moveMachine(run.temps['VAR_0x8004'] ?? 0, run.temps['VAR_0x8005'] ?? 0, silent);
        return run;
      case 'player.refresh_look':
        await this.presenter.refreshPlayer?.();
        return run;
      case 'party.first_able': return (await this.engineReady()).patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: firstAble(this.session.requirePlayer().data.party) } });
      case 'catch_contest.start': case 'catch_contest.end': case 'catch_contest.judge': case 'catch_contest.entry': case 'catch_contest.entered':
      case 'catch_contest.time_left': case 'catch_contest.mon_name': case 'catch_contest.rename':
        return this.catchContestSpecial(action, run, resultVar ?? null, silent);
      case 'savings.box': {
        // El cuadro con lo ahorrado y lo que se lleva encima.
        const { savings } = await this.gameConfig();
        const player = this.session.requirePlayer();
        if (!silent && savings) await this.presenter.showSavings?.((run.temps['VAR_0x8004'] ?? 0) === 1 ? { saved: player.getVar(savings.balance), held: player.data.money } : null);
        return run;
      }
      case 'savings.move': {
        // Se elige cuánto se mete o se saca: 0, hecho; 1, se ha dejado.
        const engine = await this.engineReady();
        const { savings } = await this.gameConfig();
        const withdraw = run.temps['VAR_0x8004'] === 1;
        const max = savings ? savingsLimit(this.session.requirePlayer(), savings, withdraw) : 0;
        const amount = silent || max === 0 ? 0 : await (this.presenter.chooseAmount?.(max) ?? this.presenter.chooseQuantity({ max }));
        if (savings && amount > 0) this.session.player = moveSavings(this.session.requirePlayer(), savings, amount, withdraw);
        return engine.patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: amount > 0 ? 0 : 1 } });
      }
      case 'savings.gift': {
        // El objeto que espera, en VAR_0x8004, y cuántos, en VAR_0x8005 y en la respuesta (0, ninguno).
        const engine = await this.engineReady();
        const { savings } = await this.gameConfig();
        const gift = savings ? waitingGift(this.session.requirePlayer(), savings) : null;
        const item = gift ? this.data?.constants?.[`ITEM_${gift.item.toUpperCase()}`] ?? 0 : 0;
        const quantity = item ? gift?.quantity ?? 0 : 0;
        return engine.patch(run, { temps: { ...run.temps, VAR_0x8004: item, VAR_0x8005: quantity, [resultVar ?? 'VAR_RESULT']: quantity } });
      }
      case 'savings.collect': {
        const { savings } = await this.gameConfig();
        if (savings) this.session.player = collectGift(this.session.requirePlayer(), savings);
        return run;
      }
      case 'clock.weekday':
      case 'clock.hour': {
        // El día de la semana (0, domingo) o la hora del dispositivo.
        const engine = await this.engineReady();
        const now = new Date(this.clock?.now() ?? Date.now());
        return engine.patch(run, { temps: { ...run.temps, [resultVar ?? 'VAR_RESULT']: action === 'clock.hour' ? now.getHours() : now.getDay() } });
      }
      case 'battle.white_out':
        // SetCB2WhiteOut: se pierde sin combate (como tras una derrota) y el script ya no sigue.
        if (!silent) await this.whiteOut();
        return { ...run, done: true };
      case 'safari.feeder_place': {
        // OpenPokeblockCaseOnFeeder: el Estuche de Pokécubos para elegir uno (su pantalla llega con la FASE 20); al
        // cerrarlo vuelve el mapa. Sin elegir ninguno, VAR_RESULT = 0xFFFF.
        const player = this.session.requirePlayer();
        const blocks = player.data.pokeblocks ?? [];
        const chosen = blocks.length > 0 && !silent && this.presenter.choosePokeblock ? await this.presenter.choosePokeblock(blocks) : -1;
        const engine = await this.engineReady();
        const strVars = [...run.strVars];
        const block = chosen >= 0 ? blocks[chosen] : undefined;
        if (block && player.data.safari && !feature(config, 'feeders.disabled')) {
          // PokeblockAction_UseOnPokeblockFeeder: se pone en el comedero y se gasta del estuche.
          const { dx, dy } = { up: { dx: 0, dy: -1 }, down: { dx: 0, dy: 1 }, left: { dx: -1, dy: 0 }, right: { dx: 1, dy: 0 } }[player.facing];
          const feeders = placeOnFeeder(player.data.safari.feeders ?? [], String(player.mapId), player.position.x + dx, player.position.y + dy, block);
          this.session.player = player.with({ safari: { ...player.data.safari, feeders }, pokeblocks: blocks.filter((_b, i) => i !== chosen) });
          strVars[0] = text(`gPokeblockNames_${block.color}`);
        }
        if (!silent) await this.ensureVisible();
        return engine.patch(run, { strVars, temps: { ...run.temps, VAR_RESULT: block ? chosen : 0xffff } });
      }
      case 'elevator.show_floor': {
        // ShowDeptStoreElevatorFloorSelect: "Now on:" y la planta (VAR_0x8005), centrados en 64 píxeles.
        if (!elevator || silent) return run;
        const floor = elevator.floorNames[String(run.temps['VAR_0x8005'] ?? 0)] ?? '';
        await this.presenter.showTextWindow(elevator.floorWindow, [{ text: text(elevator.nowOn), y: 1 }, { text: text(floor), y: 17 }]);
        return run;
      }
      case 'elevator.close_window':
        if (!silent) await this.presenter.closeTextWindow();
        return run;
      case 'elevator.move': {
        // MoveElevator: VAR_0x8005 planta de salida y VAR_0x8006 de llegada.
        if (!elevator || silent) return run;
        const from = run.temps['VAR_0x8005'] ?? 0;
        const to = run.temps['VAR_0x8006'] ?? 0;
        const descending = from > to;
        const delta = Math.min(Math.abs(from - to), elevator.tripLength.length - 1);
        this.audio.playSound(elevator.startSound);
        const rows = descending ? elevator.descending : elevator.ascending;
        // Task_MoveElevatorWindowLights: cada 6 fotogramas la ventanilla pasa a la etapa siguiente de las luces.
        const lights = (async () => {
          for (let step = 1; step <= (elevator.lightCycles[delta] ?? 0); step++) {
            await frames(6);
            const changes: MetatileChange[] = [];
            rows.forEach((row, y) => {
              for (let x = 0; x < rows.length; x++) changes.push({ x: elevator.lightsAt.x + x, y: elevator.lightsAt.y + y, metatile: row[step % row.length] ?? 0, impassable: true });
            });
            await this.setTilesNow(changes);
          }
        })();
        // Task_MoveElevator: la cámara sube y baja 1 píxel cada 3 fotogramas.
        await this.presenter.shakeCamera({ vertical: 1, horizontal: 0, shakes: elevator.tripLength[delta] ?? 0, delay: 3 });
        this.audio.playSound(elevator.arriveSound);
        await lights;
        return run;
      }
      case 'lottery.computer_on': {
        const pc = config.lotteryComputer;
        if (!pc || silent || this.lotteryFlicker) return run;
        const flicker = { stop: false };
        this.lotteryFlicker = flicker;
        void (async () => {
          let on = false;
          for (let i = 0; i < pc.flickers && !flicker.stop; i++) {
            await frames(pc.period);
            if (flicker.stop) break;
            on = !on;
            await this.setTilesNow(pc.tiles.map((t) => ({ x: t.x, y: t.y, metatile: on ? t.flash : t.normal, impassable: true })));
          }
          if (this.lotteryFlicker === flicker) this.lotteryFlicker = null;
        })();
        return run;
      }
      case 'lottery.computer_off': {
        const pc = config.lotteryComputer;
        if (this.lotteryFlicker) this.lotteryFlicker.stop = true;
        this.lotteryFlicker = null;
        if (pc && !silent) await this.setTilesNow(pc.tiles.map((t) => ({ x: t.x, y: t.y, metatile: t.normal, impassable: true })));
        return run;
      }
      case 'fan_club.lose_from_play_time': {
        // TryLoseFansFromPlayTime + PlayerLoseRandomTrainerFan: con 5 fans o más, uno cada 12 horas de juego; cada fan
        // del orden del original se va con 1/2 de probabilidad (si no se va ninguno, el último fan recorrido).
        const club = config.fanClub;
        if (!club) return run;
        let player = this.session.requirePlayer();
        const hours = Math.floor(player.data.playTimeMs / 3_600_000);
        let bits = player.getVar(club.counterVar);
        let timer = player.getVar(club.timerVar);
        const bit = (m: number): number => 1 << (club.firstMemberBit + m);
        const count = (): number => Array.from({ length: club.members }, (_, m) => ((bits & bit(m)) !== 0 ? 1 : 0) as number).reduce((a, b) => a + b, 0);
        const loseOne = (): void => {
          if (count() === 1) return;
          let idx = 0;
          for (let i = 0; i < club.loseOrder.length; i++) {
            const m = club.loseOrder[i] ?? 0;
            if ((bits & bit(m)) === 0) continue;
            idx = i;
            if (this.random.nextInt(2) === 1) {
              bits ^= bit(m);
              return;
            }
          }
          const m = club.loseOrder[idx] ?? 0;
          if ((bits & bit(m)) !== 0) bits ^= bit(m);
        };
        if (hours < 999) {
          for (let i = 0; ; i++) {
            if (count() < 5) {
              timer = hours;
              break;
            }
            if (i === club.members) break;
            if (hours - timer < 12) break;
            loseOne();
            timer += 12;
          }
        }
        player = player.setVar(club.counterVar, bits).setVar(club.timerVar, timer);
        this.session.player = player;
        return run;
      }
      case 'fan_club.gain_from_counter': {
        // TryGainNewFanFromCounter(VAR_0x8004): con el club abierto, cada suceso suma al contador; al pasar de 19 se gana
        // un fan al azar (PlayerGainRandomTrainerFan: cada uno que falta, con 1/2) si hay menos de 3, y vuelve a 0.
        const club = config.fanClub;
        const counter = club?.counter;
        if (!club || !counter) return run;
        let player = this.session.requirePlayer();
        if (player.getVar(counter.stateVar) !== counter.state) return run;
        let bits = player.getVar(club.counterVar);
        const add = counter.increments[run.temps['VAR_0x8004'] ?? player.getVar('VAR_0x8004')] ?? 0;
        const bit = (m: number): number => 1 << (club.firstMemberBit + m);
        const fans = Array.from({ length: club.members }, (_, m) => m).filter((m) => (bits & bit(m)) !== 0).length;
        if ((bits & counter.mask) + add > counter.threshold - 1) {
          if (fans < counter.maxFans) {
            let idx = 0;
            let gained = false;
            for (const m of club.gainOrder ?? Array.from({ length: club.members }, (_, i) => i)) {
              if ((bits & bit(m)) !== 0) continue;
              idx = m;
              if (this.random.nextInt(2) === 1) {
                bits |= bit(m);
                gained = true;
                break;
              }
            }
            if (!gained) bits |= bit(idx);
            bits &= ~counter.mask;
          } else bits = (bits & ~counter.mask) | counter.threshold;
        } else bits += add;
        player = player.setVar(club.counterVar, bits);
        this.session.player = player;
        return run;
      }
      case 'game.clear':
        if (!silent) await this.gameClear();
        return run;
      case 'game.credits':
        if (!silent) await this.credits();
        return run;
      case 'cruise.porthole':
        if (!silent) await this.porthole();
        return run;
      case 'abnormal_weather.create': {
        // CreateAbnormalWeatherEvent: Terra si se derrotó a Kyogre, Marina si a Groudon; si no, al azar.
        const aw = config.abnormalWeather;
        if (!aw) return run;
        let player = this.session.requirePlayer().setVar(aw.stepVar, 0);
        const r = this.random.nextInt(0x10000);
        const terra = (): number => (this.random.nextInt(0x10000) % aw.terraCount) + 1;
        const marine = (): number => (this.random.nextInt(0x10000) % aw.marineCount) + aw.marineStart;
        const location = player.hasFlag(aw.defeatedKyogreFlag) ? (r % aw.terraCount) + 1
          : player.hasFlag(aw.defeatedGroudonFlag) ? (r % aw.marineCount) + aw.marineStart
            : (r & 1) === 0 ? terra() : marine();
        player = player.setVar(aw.locationVar, location);
        this.session.player = player;
        return run;
      }
      case 'abnormal_weather.map_name_type': {
        // GetAbnormalWeatherMapNameAndType: el nombre de la ruta en STR_VAR_1; 1 si es de Kyogre.
        const aw = config.abnormalWeather;
        if (!aw) return run;
        const location = this.session.requirePlayer().getVar(aw.locationVar);
        const mapId = aw.maps[location - 1];
        const name = mapId ? (await this.repository.getMap(mapId as MapId).catch(() => null))?.data.regionName ?? '' : '';
        const engine = await this.engineReady();
        return engine.patch(run, { strVars: { 0: name }, temps: { [resultVar ?? 'VAR_RESULT']: location >= aw.marineStart ? 1 : 0 } });
      }
      case 'trainer_hill.call': {
        // CallTrainerHillFunction: la función de VAR_0x8004 (con VAR_0x8005 de argumento).
        const hill = config.trainerHill;
        if (!hill || !this.trainerHill) return run;
        const fn = run.temps['VAR_0x8004'] ?? 0;
        const engine = await this.engineReady();
        if (fn === hill.functions.givePrize) {
          // GiveChallengePrize: 2 si ya se dio (o no hay cuatro pisos), 1 si no cabe en la mochila, 0 y su nombre si sí.
          const prize = await this.trainerHill.prize(hill);
          if (!prize) return engine.patch(run, { temps: { VAR_RESULT: 2 } });
          if (this.session.requirePlayer().inventory.quantityOf(prize as ItemId) >= MAX_STACK) return engine.patch(run, { temps: { VAR_RESULT: 1 } });
          await this.addItem(prize, 1);
          await this.trainerHill.markPrizeReceived();
          return engine.patch(run, { temps: { VAR_RESULT: 0 }, strVars: { 1: this.itemNames.get(prize) ?? prize.toUpperCase() } });
        }
        const out = await this.trainerHill.call(hill, fn, run.temps['VAR_0x8005'] ?? 0);
        return engine.patch(run, {
          ...(out.result !== undefined ? { temps: { VAR_RESULT: out.result } } : {}),
          ...(out.strVars ? { strVars: out.strVars } : {}),
        });
      }
      case 'frontier.banned_list': {
        // ShowBattleFrontierCaughtBannedSpecies: la lista de las capturadas que no pueden entrar.
        const rows = (await this.frontier.caughtBanned()).map((s) => ({ label: s.name }));
        if (!silent && rows.length > 0) await this.presenter.chooseFromList({ rows, readOnly: true, window: { left: 1, top: 1, width: 12, rows: 6 } });
        return run;
      }
      case 'frontier.util': {
        // CallFrontierUtilFunc (frontier_util.c): la función de VAR_0x8004 (FrontierService).
        const frontier = config.frontier;
        if (!frontier) return run;
        const engine = await this.engineReady();
        const out = await this.frontier.call(frontier, run.temps, BATTLE_OUTCOME[this.session.lastBattleOutcome ?? ''] ?? 0);
        if (run.temps['VAR_0x8004'] === frontier.functions?.['resultsWindow']) {
          // ShowFacilityResultsWindow: la ventana de resultados de la instalación VAR_0x8005 en el modo VAR_0x8006.
          if (!silent) {
            const mode = (run.temps['VAR_0x8006'] ?? 0) >= Object.keys(frontier.modes ?? {}).length ? 0 : run.temps['VAR_0x8006'] ?? 0;
            const player = this.session.requirePlayer();
            const lines = resultsLines(frontier, this.frontier.state(), run.temps['VAR_0x8005'] ?? 0, mode)
              .map((l) => ({ text: text(l.key, { PLAYER: player.data.name, ...(l.vars ?? {}) }), y: l.y, ...(l.x !== undefined ? { x: l.x, align: 'left' as const } : {}) }));
            await this.presenter.showTextWindow(RESULTS_WINDOW, lines);
          }
          return run;
        }
        if (run.temps['VAR_0x8004'] === frontier.functions?.['bufferTrainerName']) {
          // BufferFrontierTrainerName: el nombre del rival en STR_VAR_1 (VAR_0x8005 = 0) o STR_VAR_2 (1).
          const data = await this.tower.trainerData(this.tower.opponents[0] ?? '');
          const name = data?.name ?? (this.tower.opponents[0] === frontier.frontierBrainTrainer ? (await this.trainerById(this.tower.opponents[0] ?? ''))?.name ?? '' : '');
          return engine.patch(run, { strVars: { [(run.temps['VAR_0x8005'] ?? 0) === 1 ? 1 : 0]: name } });
        }
        if (run.temps['VAR_0x8004'] === frontier.functions?.['setBrainObject']) {
          // SetFacilityBrainObjectEvent: el Ás es el rival (TRAINER_FRONTIER_BRAIN) y su gráfico va en VAR_OBJ_GFX_ID_0.
          const { facility } = this.frontier.brainContext(frontier);
          const brain = frontier.brains?.[facility];
          if (brain && frontier.frontierBrainTrainer) {
            this.tower.opponents = [frontier.frontierBrainTrainer];
            this.session.player = this.session.requirePlayer().setVar('VAR_OBJ_GFX_ID_0', brain.gfxNum ?? 0);
          }
        }
        // FRONTIER_DATA_BATTLE_OUTCOME se lee una vez (gBattleOutcome = 0).
        if (run.temps['VAR_0x8004'] === frontier.functions?.['getData'] && run.temps['VAR_0x8005'] === frontier.battleOutcomeData) this.session.lastBattleOutcome = null;
        if (out.softReset && !silent) {
          await this.presenter.softReset?.();
          return run;
        }
        return engine.patch(run, { ...(out.temps ? { temps: out.temps } : {}), ...(out.strVars ? { strVars: out.strVars } : {}) });
      }
      case 'pike.call': {
        // CallBattlePikeFunction.
        const frontier = config.frontier;
        if (!frontier) return run;
        const engine = await this.engineReady();
        const [allSpecies, allMoves] = await Promise.all([this.repository.getAllSpecies(), this.repository.getAllMoves()]);
        const out = await this.pike.call(frontier, run.temps, {
          isTyped: (sp, type) => (allSpecies.get(sp as never)?.types ?? []).some((t) => String(t) === type),
          maxPp: (slot) => maxPp(allMoves.get(slot.moveId) ?? { pp: slot.pp }, slot.ppUps),
        });
        if (out.flash && !silent) {
          // StatusInflictionScreenFlash: tres veces a gris (RGB 11,11,11) y vuelta, de 2 en 2 niveles por fotograma.
          await this.presenter.blendFlash?.(0x5a5a5a, 3, 2);
        }
        if (out.save && !silent && this.saveGame) await this.saveGame();
        return engine.patch(run, { ...(out.temps ? { temps: out.temps } : {}), ...(out.strVars ? { strVars: out.strVars } : {}) });
      }
      case 'apprentice.call': {
        // CallApprenticeFunction.
        const frontier = config.frontier;
        const cfg = frontier?.apprentice;
        if (!frontier || !cfg) return run;
        const engine = await this.engineReady();
        const fn = run.temps['VAR_0x8004'] ?? 0;
        if (fn === cfg.functions['trySetHeldItem']) {
          return engine.patch(run, { temps: { VAR_RESULT: this.apprentice.trySetHeldItem(cfg, this.apprenticeItem) ? 1 : 0 } });
        }
        const data = await this.frontierFacilityClassGfx();
        const out = await this.apprentice.call(frontier, run.temps, await this.apprenticeHelpers(), (fc) => data.get(fc) ?? 0);
        let patched = engine.patch(run, { ...(out.temps ? { temps: out.temps } : {}), ...(out.strVars ? { strVars: out.strVars } : {}) });
        if (silent) return patched;
        if (out.message) {
          // PrintApprenticeMessage: en el cuadro (con lo de STR_VAR_*); con TRUE espera A o B al acabar.
          const raw = (await this.load()).labels[out.message.label];
          const pages = formatScriptText(raw?.kind === 'text' ? raw.text : '', { playerName: this.session.requirePlayer().data.name, rivalName: '', strVars: patched.strVars });
          if (pages.length > 0) {
            await this.presenter.showMessage(pages, { ask: 'none', waitForButton: out.message.waitButton });
            this.specialOpenedMessage = true;
          }
        }
        if (out.menu) {
          // CreateApprenticeMenu: sin B (responder es obligatorio).
          const options = out.menu.optionKeys?.length ? out.menu.optionKeys.map((k) => text(k)) : out.menu.options;
          const index = await this.presenter.choose('', options, { cancellable: false, initial: 0, anchor: { left: out.menu.left, top: out.menu.top } });
          patched = engine.patch(patched, { temps: { VAR_RESULT: Math.max(0, index) } });
        }
        if (out.openBag) {
          // ApprenticeOpenBagMenu: la mochila con MOSTRAR; VAR_0x8005 el objeto y VAR_RESULT si se eligió uno.
          await this.ensureVisible();
          const item = await this.presenter.chooseBagItem('apprentice');
          this.apprenticeItem = item ?? '';
          patched = engine.patch(patched, { temps: { VAR_0x8005: item ? this.data?.constants?.[`ITEM_${item.toUpperCase()}`] ?? 1 : 0, VAR_RESULT: item ? 1 : 0 } });
        }
        return patched;
      }
      case 'frontier.maniac_message':
      case 'frontier.gambler_looking':
      case 'frontier.gambler_go':
      case 'frontier.nature_girl': {
        // ShowFrontierManiacMessage, ShowFrontierGambler{Looking,Go}Message y ShowNatureGirlMessage: un mensaje que
        // se queda en pantalla (ShowFieldMessage; el script sigue con waitmessage y waitbuttonpress).
        const frontier = config.frontier;
        const lounges = frontier?.lounges;
        if (!frontier || !lounges) return run;
        const player = this.session.requirePlayer();
        let label = '';
        if (action === 'frontier.maniac_message') {
          const which = player.getVar(lounges.maniac.var);
          const entry = lounges.maniac.entries[which];
          if (!entry) return run;
          const fac = (frontier.facilities ?? []).indexOf(entry.facility);
          const mode = frontier.modes?.[entry.mode] ?? 0;
          const streaks = this.frontier.state().streaks;
          const streak = Math.max(...[0, 1].map((lvl) => streaks[streakKey(frontier, fac, mode, lvl)] ?? 0));
          let i = 0;
          while (i < entry.thresholds.length && (entry.thresholds[i] ?? 0) < streak) i++;
          label = entry.messages[i] ?? '';
        } else if (action === 'frontier.gambler_looking') {
          const challenge = player.getVar(lounges.gambler.challengeVar);
          label = lounges.gambler.looking[challenge] ?? '';
          this.session.player = player.setVar(lounges.gambler.setVar, challenge);
        } else if (action === 'frontier.gambler_go') {
          label = lounges.gambler.go[player.getVar(lounges.gambler.setVar)] ?? '';
        } else {
          const loc = this.chosenLoc(run.temps);
          const mon = loc ? (loc.area === 'party' ? player.data.party[loc.index] : player.data.boxes[loc.box]?.[loc.index]) : null;
          label = mon ? lounges.natureGirl[String(mon.nature)] ?? '' : '';
        }
        if (label && !silent) await this.showFieldMessage(label);
        return run;
      }
      case 'frontier.iv_rater': {
        // BufferVarsForIVRater: VAR_0x8005 = la suma de los IV, VAR_0x8006 = la estadística del más alto (al azar entre
        // iguales, en el orden de NUM_STATS) y VAR_0x8007 = su valor.
        const player = this.session.requirePlayer();
        const loc = this.chosenLoc(run.temps);
        const mon = loc ? (loc.area === 'party' ? player.data.party[loc.index] : player.data.boxes[loc.box]?.[loc.index]) : null;
        if (!mon) return run;
        const ivs = [mon.ivs.hp, mon.ivs.attack, mon.ivs.defense, mon.ivs.speed, mon.ivs.spAttack, mon.ivs.spDefense];
        let best = 0;
        for (let i = 1; i < ivs.length; i++) {
          if ((ivs[best] ?? 0) < (ivs[i] ?? 0)) best = i;
          else if (ivs[best] === ivs[i] && this.random.nextInt(65_536) & 1) best = i;
        }
        return (await this.engineReady()).patch(run, { temps: { VAR_0x8005: ivs.reduce((a, b) => a + b, 0), VAR_0x8006: best, VAR_0x8007: ivs[best] ?? 0 } });
      }
      case 'frontier.ranking_hall_show':
      case 'frontier.ranking_hall_scroll': {
        // ShowRankingHallRecordsWindow (nivel 50) y ScrollRankingHallRecordsWindow (nivel abierto) del récord VAR_0x8005.
        const frontier = config.frontier;
        if (!frontier || silent) return run;
        const player = this.session.requirePlayer();
        const lines = rankingHallLines(frontier, this.frontier.state(), run.temps['VAR_0x8005'] ?? 0, action === 'frontier.ranking_hall_show' ? 0 : 1, player.data.name)
          .map((l) => ({
            text: text(l.key, { ...(l.vars ?? {}), ...Object.fromEntries(Object.entries(l.varKeys ?? {}).map(([k, v]) => [k, text(v)])) }),
            y: l.y, ...(l.x !== undefined ? { x: l.x, align: l.align ?? ('left' as const) } : {}),
          }));
        await this.presenter.showTextWindow(RANKING_HALL_WINDOW, lines);
        return run;
      }
      case 'frontier.tutor_move_name': {
        // BufferBattleFrontierTutorMoveName: el nombre del movimiento de VAR_0x8005 en STR_VAR_1.
        const id = (await this.engineReady()).constantName('MOVE_', run.temps['VAR_0x8005'] ?? 0);
        const move = id ? await this.repository.getMove(id.replace(/^MOVE_/, '').toLowerCase() as MoveId).catch(() => null) : null;
        return (await this.engineReady()).patch(run, { strVars: { 0: move?.name ?? '' } });
      }
      case 'pike.curtain': {
        // CloseBattlePikeCurtain: el telón de 3×4 delante del jugador, tres dibujos de 4 fotogramas.
        const start = config.frontier?.pike?.curtainMetatile;
        if (start === undefined) return run;
        const { x: px, y: py } = this.session.requirePlayer().position;
        for (let frame = 0; frame < 3; frame++) {
          if (!silent) await this.presenter.delay((4 * 1000) / 60);
          const tiles: MetatileChange[] = [];
          for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) tiles.push({ x: px + x - 1, y: py + y - 3, metatile: start + x + y * 8 + frame * 4 * 8, impassable: false });
          await this.setTiles(tiles, !silent);
        }
        return run;
      }
      case 'pyramid.call': {
        // CallBattlePyramidFunction.
        const frontier = config.frontier;
        if (!frontier) return run;
        const engine = await this.engineReady();
        const itemNumber = (item: string): number => this.data?.constants?.[`ITEM_${item.toUpperCase()}`] ?? 1;
        const out: PyramidCallResult = this.pyramid.call(frontier, run.temps, itemNumber);
        if (out.light !== undefined) {
          // UpdatePyramidLightRadius: el radio crece de 4 en 4 cada 2 fotogramas hasta el nuevo (con su sonido).
          const from = this.pyramid.light();
          if ((run.temps['VAR_0x8006'] ?? 0) === frontier.pyramid?.lightIncr && out.light > from) {
            const se = run.temps['VAR_0x8007'];
            if (se !== undefined && !silent) this.audio.playSound('se_save');
            for (let r = from; r < out.light; r += 4) if (!silent) await this.presenter.setLightRadius?.(Math.min(out.light, r + 4));
          } else if (!silent) await this.presenter.setLightRadius?.(out.light);
          const s = this.frontier.state();
          this.session.player = this.session.requirePlayer().with({ frontier: { ...s, extra: { ...(s.extra ?? {}), pyramidLight: out.light } } });
        }
        if (out.item) return engine.patch(run, { temps: { VAR_0x8000: itemNumber(out.item), VAR_0x8001: 1 } });
        if (out.hideLastTalked) {
          const id = this.session.requirePlayer().getVar('VAR_LAST_TALKED');
          this.pyramid.hideItem(id);
          const st = this.session.objects.get(id);
          if (st) st.visible = false;
          if (!silent) await this.presenter.setObjectVisible(id, false, null);
        }
        if (out.hint && !silent) {
          // ShowFieldMessage: la pista se queda en pantalla (el script sigue con waitmessage y waitbuttonpress).
          const raw = (await this.load()).labels[out.hint];
          const pages = formatScriptText(raw?.kind === 'text' ? raw.text : '', { playerName: this.session.requirePlayer().data.name, rivalName: '', strVars: [] });
          if (pages.length > 0) {
            await this.presenter.showMessage(pages, { ask: 'none', waitForButton: false });
            this.specialOpenedMessage = true;
          }
        }
        if (out.startMenu && !silent) await this.presenter.openStartMenu?.('pyramid');
        if (out.givePrize) {
          const before = this.session.requirePlayer().inventory.quantityOf(out.givePrize as ItemId);
          const item = await this.addItem(out.givePrize, 1);
          const got = !!item && this.session.requirePlayer().inventory.quantityOf(out.givePrize as ItemId) > before;
          if (got) this.pyramid.clearPrize();
          return engine.patch(run, { temps: { VAR_RESULT: got ? 1 : 0 }, strVars: { 0: item?.name ?? '' } });
        }
        if (out.save && !silent && this.saveGame) await this.saveGame();
        return engine.patch(run, { ...(out.temps ? { temps: out.temps } : {}), ...(out.strVars ? { strVars: out.strVars } : {}) });
      }
      case 'dome.confetti':
        // DoDomeConfetti: el confeti cae mientras el script sigue (VAR_0x8004 = 180 fotogramas).
        if (!silent) void this.presenter.playDomeConfetti?.();
        return (await this.engineReady()).patch(run, { temps: { VAR_0x8004: 180 } });
      case 'dome.call': {
        // CallBattleDomeFunction.
        const frontier = config.frontier;
        if (!frontier) return run;
        const engine = await this.engineReady();
        const env = await this.domeEnv();
        const { facility, symbols, streak } = this.frontier.brainContext(frontier);
        const mode = this.session.requirePlayer().getVar(frontier.battleModeVar ?? 'VAR_FRONTIER_BATTLE_MODE');
        const ready = brainStatus(frontier, facility, mode, currentStreak(this.frontier.state(), frontier, facility, mode), symbols) !== 0;
        const data = await this.tower.frontierData();
        const brainMons = data?.brainMons?.[facility]?.[Math.min(1, brainSymbol(frontier, facility, streak, symbols))] ?? [];
        const stats = async (mon: FrontierMonData, level: number, iv: number): Promise<readonly number[]> => {
          const sp = await this.repository.getSpecies(SpeciesId(mon.speciesId)).catch(() => null);
          if (!sp) return [0, 0, 0, 0, 0, 0];
          const ivs = { hp: iv, attack: iv, defense: iv, speed: iv, spAttack: iv, spDefense: iv };
          const evs = { hp: 0, attack: 0, defense: 0, speed: 0, spAttack: 0, spDefense: 0, ...mon.evs };
          const st = calculateStats(sp.baseStats, ivs, evs as never, level, mon.nature as never, mon.speciesId === 'shedinja' || !!sp.singleHp);
          // CalcDomeMonStats guarda las estadísticas (menos los PS) en un u8.
          return [st.hp, st.attack & 0xff, st.defense & 0xff, st.speed & 0xff, st.spAttack & 0xff, st.spDefense & 0xff];
        };
        const out: DomeCallResult = await this.dome.call(frontier, run.temps, env, stats, this.frontier.chosenOrder, ready, brainMons);
        if (out.screen && !silent && this.presenter.showDomeTree) {
          await this.presenter.showDomeTree(await this.domeView(frontier, out.screen, env, brainMons));
          await this.ensureVisible();
        }
        if (out.dynamicWarpHere) {
          const player = this.session.requirePlayer();
          this.session.player = player.with({ dynamicWarp: { mapConstant: String(player.mapId), warpId: null, x: player.position.x, y: player.position.y } });
        }
        if (out.save && !silent && this.saveGame) {
          const now = this.session.requirePlayer();
          const warp = now.data.dynamicWarp;
          const full = this.frontier.state().savedParty;
          let saved = full ? now.with({ party: full }) : now;
          if (warp && warp.x !== null && warp.y !== null) saved = saved.moveTo(warp.mapConstant as MapId, TilePosition.of(warp.x, warp.y), 'up');
          this.session.player = saved;
          try {
            await this.saveGame();
          } finally {
            this.session.player = now;
          }
        }
        return engine.patch(run, { ...(out.temps ? { temps: out.temps } : {}), ...(out.strVars ? { strVars: out.strVars } : {}) });
      }
      case 'factory.call': {
        // CallBattleFactoryFunction.
        const frontier = config.frontier;
        if (!frontier) return run;
        const engine = await this.engineReady();
        const out = await this.factoryRentals.call(frontier, run.temps, (key) => this.factoryStyles(frontier, key), async (species) => (await this.repository.getSpecies(SpeciesId(species)).catch(() => null))?.types ?? []);
        return this.afterFactory(engine, run, frontier, out, silent);
      }
      case 'palace.call':
      case 'arena.call':
      case 'tent.palace':
      case 'tent.arena':
      case 'tent.factory':
      case 'tower.call': {
        // CallBattleTowerFunc / CallBattlePalaceFunction / Call<Carpa>TentFunction: la función de VAR_0x8004.
        const frontier = config.frontier;
        if (!frontier) return run;
        const engine = await this.engineReady();
        const itemNumber = (item: string): number => this.data?.constants?.[`ITEM_${item.toUpperCase()}`] ?? 1;
        const out: FacilityCallResult & TowerCallResult = action === 'tower.call'
          ? await this.tower.call(frontier, run.temps, BATTLE_OUTCOME[this.session.lastBattleOutcome ?? ''] ?? 0)
          : action === 'palace.call' || action === 'arena.call'
            ? await (action === 'palace.call' ? this.facilities.palace(frontier, run.temps, itemNumber) : this.facilities.arena(frontier, run.temps, itemNumber))
            : (action === 'tent.factory' ? await this.factoryRentals.tentCall(frontier, 'factory', run.temps['VAR_0x8004'] ?? 0) : null)
              ?? await this.facilities.tent(frontier, action.replace(/^tent\./, ''), run.temps, itemNumber);
        if ('screen' in out && (out as FactoryCallResult).screen) return this.afterFactory(engine, run, frontier, out as FactoryCallResult, silent);
        if (out.givePrize) {
          // GiveXxxPrize: a la mochila si cabe (VAR_RESULT = TRUE y su nombre en STR_VAR_1).
          const before = this.session.requirePlayer().inventory.quantityOf(out.givePrize as ItemId);
          const item = await this.addItem(out.givePrize, 1);
          const got = !!item && this.session.requirePlayer().inventory.quantityOf(out.givePrize as ItemId) > before;
          if (got) this.facilities.clearPrize(frontier, action);
          return engine.patch(run, { temps: { VAR_RESULT: got ? 1 : 0 }, strVars: { 0: item?.name ?? '' } });
        }
        if (out.dynamicWarpHere) {
          // SetDynamicWarp(0, mapa de ahora, WARP_ID_NONE): volver aquí (al vestíbulo) al acabar.
          const player = this.session.requirePlayer();
          this.session.player = player.with({ dynamicWarp: { mapConstant: String(player.mapId), warpId: null, x: player.position.x, y: player.position.y } });
        }
        if (out.save && !silent && this.saveGame) {
          // SaveGameFrontier: se guarda con el equipo entero (LoadPlayerParty) y continuando en el warp dinámico (el
          // vestíbulo: SetContinueGameWarpStatusToDynamicWarp); después sigue todo como estaba.
          const now = this.session.requirePlayer();
          const warp = now.data.dynamicWarp;
          const full = this.frontier.state().savedParty;
          let saved = full ? now.with({ party: full }) : now;
          if (warp && warp.x !== null && warp.y !== null) saved = saved.moveTo(warp.mapConstant as MapId, TilePosition.of(warp.x, warp.y), 'up');
          this.session.player = saved;
          try {
            await this.saveGame();
          } finally {
            this.session.player = now;
          }
        }
        return engine.patch(run, { ...(out.temps ? { temps: out.temps } : {}), ...(out.strVars ? { strVars: out.strVars } : {}) });
      }
      case 'tower.elevator_floors': {
        // BufferBattleTowerElevatorFloors: del piso 4 (VAR_0x8005) al de la racha (VAR_0x8006); múltiple sin compañero, del 5 al 4.
        const frontier = config.frontier;
        if (!frontier) return run;
        const engine = await this.engineReady();
        const player = this.session.requirePlayer();
        const mode = player.getVar(frontier.battleModeVar ?? 'VAR_FRONTIER_BATTLE_MODE');
        if (mode === frontier.modes?.['multis'] && frontier.multiPartnerFlag && !player.hasFlag(frontier.multiPartnerFlag)) {
          return engine.patch(run, { temps: { VAR_0x8005: 5, VAR_0x8006: 4 } });
        }
        const state = this.frontier.state();
        const streak = state.streaks[streakKey(frontier, 0, mode, state.lvlMode)] ?? 0;
        const thresholds = frontier.elevatorThresholds ?? [];
        const i = thresholds.findIndex((t) => t > streak);
        return engine.patch(run, { temps: { VAR_0x8005: 4, VAR_0x8006: i >= 0 ? i + 5 : thresholds.length + 3 } });
      }
      case 'tower.hide_reporter': {
        // TryHideBattleTowerReporter: con el reto guardándose o cancelado, se va el reportero (HideBattleTowerReporter).
        const frontier = config.frontier;
        const reporter = frontier?.reporter;
        if (!frontier || !reporter) return run;
        let player = this.session.requirePlayer();
        const saving = this.frontier.state().challengeStatus === (frontier.challengeStatus?.['saving'] ?? 1);
        const cancel = player.hasFlag(reporter.cancelFlag);
        if (!saving && !cancel) return run;
        player = player.setVar(reporter.var, 0).setFlag(reporter.flag);
        if (cancel) player = player.clearFlag(reporter.cancelFlag);
        this.session.player = player;
        const localId = this.localIdOf(reporter.localId);
        const state = localId !== undefined ? this.session.objects.get(localId) : undefined;
        if (state && localId !== undefined) {
          state.visible = false;
          if (!silent) await this.presenter.setObjectVisible(localId, false, { ...state.event, at: { x: state.x, y: state.y }, facing: state.facing });
        }
        return run;
      }
      case 'frontier.get_points': {
        const engine = await this.engineReady();
        return engine.patch(run, { temps: { [resultVar ?? 'VAR_RESULT']: this.frontier.battlePoints() } });
      }
      case 'frontier.give_points':
      case 'frontier.take_points': {
        // GiveFrontierBattlePoints / TakeFrontierBattlePoints: VAR_0x8004 PB.
        if (!config.frontier) return run;
        const amount = run.temps['VAR_0x8004'] ?? 0;
        this.frontier.addBattlePoints(config.frontier, action === 'frontier.give_points' ? amount : -amount);
        return run;
      }
      case 'frontier.points_window':
        if (!silent) await this.presenter.showBattlePoints?.(this.frontier.battlePoints());
        return run;
      case 'frontier.close_points_window':
        if (!silent) await this.presenter.closeBattlePoints?.();
        return run;
      case 'pyramid.lobby_hint': {
        // GetBattlePyramidHint: la ronda de la racha de VAR_0x8004 (para decir de qué tipo son los salvajes).
        const engine = await this.engineReady();
        const rounds = config.frontier?.pyramid?.rounds ?? 20;
        return engine.patch(run, { temps: { VAR_RESULT: Math.floor((run.temps['VAR_0x8004'] ?? 0) / 7) % rounds } });
      }
      case 'pyramid.mons_have_items': {
        // DoBattlePyramidMonsHaveHeldItem: alguno de los tres lleva objeto.
        const engine = await this.engineReady();
        return engine.patch(run, { temps: { VAR_RESULT: this.session.requirePlayer().data.party.slice(0, 3).some((m) => !!m.heldItemId) ? 1 : 0 } });
      }
      case 'pyramid.store_items': {
        // TryStoreHeldItemsInPyramidBag: los objetos de los tres a la Mochila de la Pirámide (10 huecos); si no caben,
        // nada cambia y VAR_RESULT = 1.
        const engine = await this.engineReady();
        const bag = this.pyramid.bag().map(([i, q]) => [i, q] as [string, number]);
        const size = config.frontier?.pyramid?.bagSize ?? 10;
        const party = this.session.requirePlayer().data.party;
        let fits = true;
        for (const m of party.slice(0, 3)) {
          if (!m.heldItemId) continue;
          const slot = bag.find(([i]) => i === m.heldItemId);
          if (slot && slot[1] < 99) slot[1]++;
          else if (bag.length < size) bag.push([m.heldItemId, 1]);
          else { fits = false; break; }
        }
        if (fits) {
          const s = this.frontier.state();
          this.session.player = this.session.requirePlayer().with({
            party: party.map((m, i) => (i < 3 ? { ...m, heldItemId: null } : m)),
            frontier: { ...s, extra: { ...(s.extra ?? {}), [`pyramidBag:${s.lvlMode}`]: bag } },
          });
        }
        return engine.patch(run, { temps: { VAR_RESULT: fits ? 0 : 1 } });
      }
      case 'pyramid.toss_items':
        // ChooseItemsToTossFromPyramidBag: la Mochila de la Pirámide, solo para tirar (no caben los objetos del equipo).
        if (!silent) {
          await this.presenter.tossPyramidItems?.();
          await this.ensureVisible();
        }
        return run;
      case 'pyramid.choose_items': {
        // BattlePyramidChooseMonHeldItems: elegir de quién se quita el objeto.
        if (!silent && this.presenter.choosePartyMon) {
          const i = await this.presenter.choosePartyMon();
          const party = this.session.requirePlayer().data.party;
          if (i >= 0 && party[i]) this.session.player = this.session.requirePlayer().with({ party: party.map((m, k) => (k === i ? { ...m, heldItemId: null } : m)) });
          await this.ensureVisible();
        }
        return run;
      }
      case 'map.name_popup':
        // ShowMapNamePopup: el cartel con el nombre del mapa (en la Pirámide, con el piso).
        if (!silent) {
          // En la Pirámide, sBattlePyramid_MapHeaderStrings: el piso (o la cima, el 7).
          const { frontier: places } = await this.gameConfig();
          const top = isFrontierPlace(places, this.session.requireMap().id, 'pyramidTop');
          const inPyramid = top || isFrontierPlace(places, this.session.requireMap().id, 'pyramidFloor');
          await this.presenter.showMapName?.(this.session.requireMap().data.regionName ?? '', inPyramid ? (top ? 7 : this.frontier.state().battleNum) : undefined);
        }
        return run;
      case 'frontier.choose_party': {
        // ChoosePartyForBattleFrontier: elegir los Pokémon de la instalación (los que pueden entrar, sin repetir
        // especie ni objeto); VAR_RESULT = TRUE si se eligieron.
        const engine = await this.engineReady();
        if (silent || !config.frontier) return engine.patch(run, { temps: { VAR_RESULT: 0 } });
        const selection = await this.frontier.selection(config.frontier);
        // GetMaxBattleEntries: en el Frente, VAR_0x8005 (dos en la sala previa del Domo, DOME_BATTLE_PARTY_SIZE).
        const count = (run.temps['VAR_0x8005'] ?? 0) > 0 ? run.temps['VAR_0x8005'] ?? selection.count : selection.count;
        const eligible = selection.eligible;
        const chosen = await this.presenter.chooseHalfParty(count, { eligible, min: count, distinct: true });
        this.frontier.chosenOrder = chosen ?? [];
        // CB2_ReturnToFieldContinueScript: el campo vuelve desde negro (el script hizo fadescreen antes).
        await this.ensureVisible();
        return engine.patch(run, { temps: { VAR_RESULT: chosen && chosen.length > 0 ? 1 : 0 } });
      }
      case 'camera.offset_for_battle':
        // OffsetCameraForBattle: la cámara se desplaza 8 píxeles a la derecha (SetCameraPanning(8, 0)).
        if (!silent) await this.presenter.setCameraPanning?.(8, 0);
        return run;
      case 'save.game': {
        // SaveGame (start_menu.c): el diálogo de guardar; VAR_RESULT = 1 si se guardó (SAVE_SUCCESS), 0 si no.
        const engine = await this.engineReady();
        const write = this.saveToSlot;
        const saved = !silent && this.presenter.saveGame && write ? await this.presenter.saveGame(write) : false;
        return engine.patch(run, { temps: { [resultVar ?? 'VAR_RESULT']: saved ? 1 : 0 } });
      }
      case 'trainer_hill.records': {
        // ShowTrainerHillRecords: el tablón de tiempos de cada modo.
        const tower = config.trainerTower;
        if (tower && this.trainerTower && !silent && run.temps['VAR_0x8004'] === 1) {
          await this.presenter.showTrainerHillRecords?.({ ...tower.records, times: await this.trainerTower.records() });
          return run;
        }
        const hill = config.trainerHill;
        if (silent || !hill || !this.trainerHill) return run;
        const times = await this.trainerHill.records();
        await this.presenter.showTrainerHillRecords?.({ title: hill.records.title, cleared: hill.records.cleared, time: hill.records.time, modes: hill.records.modes, times });
        return run;
      }
      case 'roamer.init':
        await this.roamers?.init((variable) => run.temps[variable] ?? this.session.requirePlayer().getVar(variable));
        return run;
      case 'diploma.show': {
        // Special_ShowDiploma (diploma.c): el nacional si se han capturado todos (HasAllMons); si no, el de Hoenn.
        if (silent || !this.presenter.showDiploma) return run;
        const player = this.session.requirePlayer();
        const dex = pokedexSummary(player, await this.allSpecies(), config.regionalDexSize);
        await this.presenter.showDiploma({ playerName: player.data.name, national: dex.nationalComplete });
        return run;
      }
      case 'hall_of_fame.pc': {
        // AccessHallOfFamePC (hof_pc.c, CB2_DoHallOfFamePC): los equipos guardados, del más reciente al más antiguo.
        if (silent || !this.presenter.showHallOfFamePC) return run;
        const player = this.session.requirePlayer();
        const clear = config.gameClear;
        await this.presenter.showHallOfFamePC({
          teams: player.data.hallOfFame ?? [],
          entered: clear ? (player.data.stats?.[clear.enteredStat] ?? 0) : 0,
          nationalDex: player.hasFlag(config.pokedex.nationalFlag),
        });
        return run;
      }
      default:
        return run;
    }
  }

  /**
   * LookThroughPorthole + Task_HandlePorthole (field_special_scene.c): con el viaje en marcha, el jugador (invisible)
   * aparece en las corrientes de su tramo (GetSSTidalLocation) con el barco en la pantalla, y avanza una casilla
   * rápido por paso hacia su lado; cada paso cuenta (CountSSTidalStep) y, al llegar, el barco sale de las corrientes.
   * Con A se vuelve antes. Al salir, se vuelve al camarote (SetWarpDestinationToDynamicWarp + DoDiveWarp).
   */
  private async porthole(): Promise<void> {
    const config = await this.gameConfig();
    const cruise = config.cruise;
    if (!cruise) return;
    let player = this.session.requirePlayer();
    const route = cruise.porthole.routes[String(player.getVar(cruise.stateVar))];
    if (!route) return;
    const back = { mapId: String(player.mapId), x: player.position.x, y: player.position.y };
    player = player.setFlag(cruise.flag);
    for (const f of cruise.porthole.flags) player = player.setFlag(f);
    this.session.player = player;
    const where = (steps: number): { mapId: string; x: number } => {
      const seg = route.segments.find((s) => steps < s.until) ?? route.segments[route.segments.length - 1]!;
      return { mapId: seg.mapId, x: seg.base + seg.sign * steps };
    };
    const y = cruise.porthole.y;
    const start = where(player.getVar(cruise.stepVar));
    await this.warp(start.mapId, null, start.x, y);
    await this.presenter.moveObject('player', [{ kind: 'visibility', visible: false }]);
    let first = true;
    const step = async (): Promise<boolean> => {
      let p = this.session.requirePlayer();
      if (!first) {
        // IDLE_CHECK: CountSSTidalStep(1).
        const steps = p.getVar(cruise.stepVar) + 1;
        p = p.setVar(cruise.stepVar, steps);
        this.session.player = p;
        if (steps >= cruise.maxSteps) {
          this.session.player = p.setVar(cruise.stateVar, route.exitState);
          return true;
        }
      }
      first = false;
      // EXECUTE_MOVEMENT: una casilla rápido; al cambiar de tramo, el mapa de al lado (por su conexión).
      const next = where(p.getVar(cruise.stepVar) + 1);
      const map = this.session.requireMap();
      if (next.mapId !== map.id) {
        const nextMap = await this.repository.getMap(next.mapId as MapId);
        this.session.player = p.moveTo(nextMap.id, TilePosition.of(next.x, y), route.facing);
        await this.presenter.showMap(await this.prepareMap(nextMap), this.session.requirePlayer());
        await this.presenter.moveObject('player', [{ kind: 'visibility', visible: false }]);
        return false;
      }
      this.session.player = p.moveTo(map.id, TilePosition.of(next.x, y), route.facing);
      await this.presenter.moveObject('player', [{ kind: 'walk', direction: route.facing, speed: 'fast' }]);
      return false;
    };
    if (this.presenter.porthole) await this.presenter.porthole({ ship: cruise.porthole.ship, facing: route.facing, screen: cruise.porthole.screen }, step);
    else while (!(await step()));
    // EXIT_PORTHOLE.
    player = this.session.requirePlayer();
    for (const f of cruise.porthole.flags) player = player.clearFlag(f);
    this.session.player = player;
    await this.warp(back.mapId, null, back.x, back.y);
  }

  /**
   * GameClear (post_battle_event_funcs.c) y el Salón de la Fama (hall_of_fame.c): cura al equipo, pone la flag del fin
   * del juego, apunta el tiempo del primer Salón, deja la partida para continuar en casa, da la cinta de campeón, añade
   * el equipo al Salón (los 30 últimos) y guarda; luego los créditos y, como el original, vuelta al título.
   */
  private async gameClear(): Promise<void> {
    const config = await this.gameConfig();
    const clear = config.gameClear;
    if (!clear) return;
    await this.healParty();
    const replay = this.session.requirePlayer().hasFlag(clear.flag);
    let player = this.session.requirePlayer().setFlag(clear.flag);
    const elapsed = this.playedNow();
    const playTimeMs = player.data.playTimeMs + elapsed;
    if (!player.data.stats?.[clear.firstTimeStat]) {
      const secs = Math.floor(playTimeMs / 1000);
      const hms = (Math.floor(secs / 3600) << 16) | (Math.floor(secs / 60) % 60 << 8) | (secs % 60);
      player = player.with({ stats: { ...(player.data.stats ?? {}), [clear.firstTimeStat]: hms } });
    }
    // La cinta de campeón a los que no la tienen (los huevos no).
    let ribbonGet = false;
    const party = player.data.party.map((m) => {
      if (m.isEgg || (m.ribbons ?? []).includes(clear.ribbon)) return m;
      ribbonGet = true;
      return { ...m, ribbons: [...(m.ribbons ?? []), clear.ribbon] };
    });
    player = player.with({ party });
    if (ribbonGet) player = player.incrementStat(clear.ribbonStat).setFlag(clear.ribbonFlag);
    // Task_Hof_InitMonData + Task_Hof_InitTeamSaveData: el equipo entra al final (si están los 30, se va el más antiguo).
    const team: HallOfFameTeam = {
      mons: player.data.party.map((m) => ({
        speciesId: m.speciesId, level: m.level, nickname: m.nickname, personality: m.personality,
        otId: m.originalTrainer?.id ?? player.data.trainerId, shiny: m.shiny, isEgg: m.isEgg === true, gender: m.gender,
      })),
    };
    player = player.with({ hallOfFame: [...(player.data.hallOfFame ?? []), team].slice(-clear.maxTeams) });
    // SetContinueGameWarpToHealLocation: al continuar, en el sitio del lugar de curación (el cuarto del jugador; no
    // donde se reaparece al perder, que es la planta baja).
    const locations = await this.repository.getHealLocations().catch(() => []);
    const healLocation = locations.find((l) => l.id === genderedValue(clear.continueAt, player.data.gender));
    const home = healLocation?.fly ?? healLocation;
    const atHome = home ? player.with({ location: { mapId: home.mapId as MapId, position: { x: home.x, y: home.y }, facing: 'down' } }) : player;
    if (!this.presenter.showHallOfFame) {
      // Sin pantalla del Salón: se guarda el equipo y se sigue en casa.
      this.session.player = player;
      if (home) await this.warp(home.mapId, null, home.x, home.y);
      return;
    }
    this.session.player = atHome;
    this.audio.playMusic(clear.music);
    await this.presenter.showHallOfFame(
      { team: team.mons, playerName: player.data.name, trainerId: player.data.trainerId, playTimeMs, gender: player.data.gender, nationalDex: player.hasFlag(config.pokedex.nationalFlag) },
      {
        save: async () => {
          // save.c (SAVE_HALL_OF_FAME): cada vez que se guarda el Salón cuenta una entrada (hasta 999).
          const now = this.session.requirePlayer();
          if ((now.data.stats?.[clear.enteredStat] ?? 0) < 999) this.session.player = now.incrementStat(clear.enteredStat);
          await this.saveGame?.();
        },
      },
    );
    if (!clear.then) return this.credits(replay);
    let next = this.session.requirePlayer();
    for (const [name, value] of Object.entries(clear.then.vars)) next = next.setVar(name, value);
    for (const flag of clear.then.flags) next = next.setFlag(flag);
    this.session.player = next;
    await this.warp(clear.then.map, null, clear.then.x, clear.then.y);
  }

  /** CB2_StartCreditsSequence: los créditos y, al acabar, se reinicia. */
  private async credits(replay = true): Promise<void> {
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    const starter = config.starters[player.getVar(config.vars.starterMon)] ?? null;
    await this.presenter.showCredits?.({ gender: player.data.gender, caught: player.data.pokedex.caught, starter, replay });
    await this.presenter.softReset?.();
  }

  /** Un tiempo de ciclo (route119_cycle…) es el de la etapa de hoy (GetWeatherCycle… de field_weather_effect.c). */
  private async resolveWeather(weather: string): Promise<string> {
    const cycle = (await this.gameConfig()).weatherCycles?.[weather];
    if (!cycle?.length) return weather;
    return cycle[(this.session.requirePlayer().data.weatherCycleStage ?? 0) % cycle.length] ?? weather;
  }

  /**
   * sprays.c: al acabarse el Repelente, el script pregunta si usar otro. Los repelentes son los de `field.sprays` (los
   * tres seguidos desde ITEM_REPEL); los números van como en el original (los ITEM_* de los scripts).
   */
  private async spraySpecial(action: string, run: ScriptRun, silent: boolean, resultVar?: string): Promise<ScriptRun> {
    const engine = await this.engineReady();
    const config = await this.gameConfig();
    // GetLastUsedSprayType: tras un cebo, se ofrecen cebos.
    const lure = this.session.requirePlayer().data.lastSpray === 'lure';
    const sprays = (lure ? config.field.lures : config.field.sprays) ?? [];
    const number = (id: string): number => this.data?.constants?.[`ITEM_${id.toUpperCase()}`] ?? 0;
    const player = this.session.requirePlayer();
    const owned = sprays.filter((id) => player.inventory.quantityOf(ItemId(id)) > 0);
    // I_VAR_LAST_REPEL_LURE_USED: el último que se usó va el primero, si queda.
    const used = feature(config, 'items.lastSprayVariable') ? owned.indexOf(player.data.lastSprayItem ?? '') : -1;
    if (used > 0) owned.unshift(...owned.splice(used, 1));
    const temps: Record<string, number> = { ...run.temps };
    const result = resultVar ?? 'VAR_RESULT';
    if (action === 'spray.last_type') temps[result] = number(sprays[0] ?? 'repel');
    else if (action === 'spray.count') temps[result] = feature(config, 'items.sprayMenu') ? owned.length : Math.min(1, owned.length);
    else if (action === 'spray.first') temps[result] = owned[0] ? number(owned[0]) : 0;
    else if (action === 'spray.menu') {
      // DrawSprayMenu: los que hay (sus números en VAR_0x8004 y siguientes), CANCEL al final y VAR_0x8003 = cuántos.
      owned.forEach((id, i) => (temps[`VAR_0x${(0x8004 + i).toString(16).toUpperCase()}`] = number(id)));
      temps['VAR_0x8003'] = owned.length;
      const items = await this.repository.getAllItems().catch(() => new Map());
      const names = owned.map((id) => (items.get(ItemId(id)) as { name?: string } | undefined)?.name ?? id.toUpperCase());
      const index = silent ? -1 : await this.presenter.choose('', [...names, text('gText_Cancel2')], { cancellable: true, initial: 0 });
      temps['VAR_RESULT'] = index < 0 ? 127 : index;
    } else if (action === 'spray.apply') {
      // HandleSprayMenuChoice: el elegido (VAR_0x8004 + VAR_RESULT) y sus pasos (GetItemHoldEffectParam).
      const varName = `VAR_0x${(0x8004 + (temps['VAR_RESULT'] ?? 0)).toString(16).toUpperCase()}`;
      const chosenNumber = temps[varName] ?? temps['VAR_0x8004'] ?? 0;
      temps['VAR_0x8004'] = chosenNumber;
      const id = sprays.find((s) => number(s) === chosenNumber);
      const item = id ? await this.repository.getItem(ItemId(id)).catch(() => null) : null;
      const steps = item && (item.effect.kind === 'repel' || item.effect.kind === 'lure') ? item.effect.steps : 0;
      const variable = feature(config, 'items.lastSprayVariable');
      let sprayed = this.session.requirePlayer().with({ repelStepsLeft: steps, ...(id && variable ? { lastSprayItem: id } : {}) });
      if (typeof variable === 'string') sprayed = sprayed.setVar(variable, chosenNumber);
      this.session.player = sprayed;
    }
    return engine.patch(run, { temps });
  }

  /** gLocalTime.days: días desde que empezó el reloj del juego. */
  private gameDays(): number {
    return Math.max(0, this.today() - (this.session.requirePlayer().data.clockStartDay ?? this.today()));
  }

  /** Día local (desde 1970) según el reloj del sistema. */
  private today(): number {
    const now = new Date(this.clock?.now() ?? Date.now());
    return Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);
  }

  /** Lo que cambia al pasar los días (UpdatePerDay). */
  private async dailyEvents(config: GameConfig): Promise<void> {
    // UpdateDaysPassedSinceFormChange: hace falta la tabla de especies antes de tocar al jugador.
    const species = await this.repository.getAllSpecies();
    const today = this.today();
    let player = this.session.requirePlayer();
    // El reloj del juego empieza a contar días la primera vez (al poner la hora en el original).
    if (player.data.clockStartDay === undefined) {
      player = player.with({ clockStartDay: player.data.lastDailyUpdate ?? today });
      this.session.player = player;
    }
    const last = player.data.lastDailyUpdate;
    if (last === undefined || today <= last) {
      if (last === undefined) this.session.player = player.with({ lastDailyUpdate: today });
      return;
    }
    const days = today - last;
    const prefix = config.dailyFlagPrefix;
    if (prefix) player = player.with({ flags: player.data.flags.filter((f) => !f.startsWith(prefix)) });
    if (player.data.trendyPhrases?.length) player = player.with({ trendyPhrases: updateTrendyPhrasesPerDay(player.data.trendyPhrases, days, this.random) });
    player = player.with({ party: formDaysPassed(pokerusDaysPassed(player.data.party, days), days, (id) => species.get(SpeciesId(id))), lastDailyUpdate: today });
    // Con la semilla del día, la lotería y la isla salen de ella (una mezcla de la semilla y una sal).
    const seed = feature(config, 'overworld.dailySeed') ? this.random.nextInt(0x1_0000_0000) : null;
    const fromSeed = (salt: number): number => {
      let x = ((seed ?? 0) ^ salt) >>> 0;
      for (let i = 0; i < 3; i++) x = (Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
      return x;
    };
    // SetRandomLotteryNumber: un número de lotería nuevo cada día (VAR_LOTTERY_RND_L / _H).
    if (config.lottery && seed !== null) {
      const number = fromSeed(LOTTERY_SALT);
      player = player.setVar(config.lottery.lowVar, number & 0xffff).setVar(config.lottery.highVar, number >>> 16);
    } else if (config.lottery) {
      player = player.setVar(config.lottery.lowVar, this.random.nextInt(65_536)).setVar(config.lottery.highVar, this.random.nextInt(65_536));
    }
    // Roamers_SetRand: el sitio de la aparición masiva de hoy.
    if (config.swarms) player = player.setVar(config.swarms.variable, this.random.nextInt(config.swarms.places.length));
    // UpdateMirageRnd: el número de la isla Espejismo avanza un paso de ISO_RANDOMIZE2 por día.
    const mirage = config.specials.mirage;
    if (mirage) {
      let rnd = ((player.getVar(mirage.highVar) << 16) | (player.getVar(mirage.lowVar) & 0xffff)) >>> 0;
      if (seed !== null) rnd = fromSeed(MIRAGE_SALT);
      else for (let d = 0; d < days; d++) rnd = (Math.imul(1103515245, rnd) + 12345) >>> 0;
      player = player.setVar(mirage.highVar, rnd >>> 16).setVar(mirage.lowVar, rnd & 0xffff);
    }
    // SetShoalItemFlag y demás flags que se ponen cada día.
    for (const flag of config.specials.dailySetFlags ?? []) player = player.setFlag(flag);
    // UpdateFrontierManiac y UpdateFrontierGambler: la instalación del maníaco y el reto del jugador avanzan un puesto
    // por día.
    const lounges = config.frontier?.lounges;
    if (lounges) {
      for (const [v, n] of [[lounges.maniac.var, lounges.maniac.count], [lounges.gambler.challengeVar, lounges.gambler.count]] as const) {
        if (v && n > 0) player = player.setVar(v, (player.getVar(v) + days) % n);
      }
    }
    // UpdateWeatherPerDay: la etapa de los ciclos de tiempo avanza un paso por día.
    const cycleLength = Math.max(1, ...Object.values(config.weatherCycles ?? {}).map((c) => c.length));
    player = player.with({ weatherCycleStage: ((player.data.weatherCycleStage ?? 0) + days) % cycleLength });
    // ResetMauvilleOldManFlag: el personaje que cambia de papel vuelve a cantar, enseñar, intercambiar o grabar.
    if (player.data.rotatingNpc) player = player.with({ rotatingNpc: resetRotatingNpcDaily(player.data.rotatingNpc) });
    // Quien queda para combatir por teléfono se cansa de esperar.
    if (config.phone) player = phoneDaysPassed(player, config.phone, days, this.random);
    // La contraseña de la radio.
    if (config.radio) player = radioDaysPassed(player, config.radio, this.random);
    this.session.player = this.tv.daily(player, days);
    // El zumo se suaviza, y las tiendas de puntos vuelven a tener de todo.
    this.athletics.daysPassed(days);
    // DailyResetApricornTrees: los árboles vuelven a tener frutos.
    if (days > 0 && this.session.requirePlayer().data.pickedTrees) this.session.player = this.session.requirePlayer().with({ pickedTrees: [] });
    // Las zonas del Safari maduran con los días.
    await this.safariAreas.pass(days);
  }

  /**
   * Lo que pasa en cada paso (sPerStepCallbacks de field_tasks.c). Suelo agrietado: el que se
   * deja atrás se hunde; pisarlo sin ir a toda velocidad con la Bici Carrera, o pisar un
   * agujero, pone a 0 la variable de caída (y el script ON_FRAME del mapa hace caer).
   */
  async afterStep(previousBikeSpeed: number): Promise<void> {
    await this.countMapSteps();
    this.sideSteps(await this.gameConfig());
    // SafariZoneTakeStep: en la Zona Safari cada paso cuenta; al llegar a 0, "¡Se acabó el tiempo!".
    const safari = (await this.gameConfig()).safari;
    const walker = this.session.requirePlayer();
    await this.safariAreas.afterStep();
    // La batidora se mueve al andar.
    await this.athletics.afterStep();
    if (safari && !safari.areas && walker.hasFlag(safari.flag) && walker.data.safari) {
      // SafariZoneTakeStep: primero los comederos (DecrementFeederStepCounters) y luego los pasos.
      const steps = walker.data.safari.steps - 1;
      const feeders = stepFeeders(walker.data.safari.feeders ?? []);
      this.session.player = walker.with({ safari: { ...walker.data.safari, steps, feeders } });
      if (steps <= 0) {
        await this.run(safari.scripts.timesUp);
        await this.checkFrameScripts();
        return;
      }
    }
    // FieldSystem_UpdateBugContest: el concurso de capturas se acaba cuando pasa su tiempo.
    const contestConfig = (await this.gameConfig()).catchContest;
    const contest = activeContest(this.session.requirePlayer().data, contestConfig);
    if (contest && contestConfig && contestMinutesLeft(contest, contestConfig, this.clock?.now() ?? Date.now()) === 0) {
      await this.run(contestConfig.scripts.timeUp);
      await this.checkFrameScripts();
      return;
    }
    // CountSSTidalStep: en el viaje del S.S. Tidal cada paso cuenta; al llegar, SSTidalCorridor_EventScript_ReachedStepCount.
    const cruise = (await this.gameConfig()).cruise;
    const sailor = this.session.requirePlayer();
    if (cruise && sailor.hasFlag(cruise.flag)) {
      const steps = sailor.getVar(cruise.stepVar) + 1;
      this.session.player = sailor.setVar(cruise.stepVar, steps);
      if (steps >= cruise.maxSteps) {
        await this.run(cruise.reachedScript);
        await this.checkFrameScripts();
        return;
      }
    }
    // AbnormalWeatherHasExpired: a los 1000 pasos se acaba; dentro de las cuevas o bajo el agua, al salir (marca para
    // terminarlo); en su ruta, ahora con su script; en otro sitio, sin más.
    const aw = (await this.gameConfig()).abnormalWeather;
    const walker2 = this.session.requirePlayer();
    if (aw && walker2.getVar(aw.locationVar) !== 0) {
      const steps = walker2.getVar(aw.stepVar) + 1;
      if (steps > aw.maxSteps) {
        let p = walker2.setVar(aw.stepVar, 0);
        const here = String(p.mapId);
        const location = p.getVar(aw.locationVar);
        if (aw.keepMaps.includes(here)) p = p.setVar(aw.shouldEndVar, 1);
        else if (aw.maps[location - 1] === here) {
          this.session.player = p;
          await this.run(aw.endScript);
          await this.checkFrameScripts();
          return;
        } else p = p.setVar(aw.locationVar, 0);
        this.session.player = p;
      } else this.session.player = walker2.setVar(aw.stepVar, steps);
    }
    // ShouldDoBrailleRegicePuzzle (TryStartStepCountScript): cada paso cuenta para la vuelta; al completarla, su script.
    for (const puzzle of (await this.gameConfig()).field.lapPuzzles ?? []) {
      const now = this.session.requirePlayer();
      const step = lapPuzzleStep(now, puzzle, String(now.mapId), now.position.x, now.position.y);
      this.session.player = step.player;
      if (step.done) {
        await this.run(puzzle.script);
        await this.checkFrameScripts();
        return;
      }
    }
    if (this.session.stepCallback === 'STEP_CB_ASH') return this.ashStep();
    if (this.session.stepCallback === 'thin_ice') return this.thinIceStep();
    if (this.session.stepCallback === 'STEP_CB_ICEFALL_CAVE') return this.flaggedIceStep();
    if (this.session.stepCallback === 'log_bridge') return this.logBridgeStep();
    if (this.session.stepCallback === 'swaying_bridge') return this.swayingBridgeStep();
    if (this.session.stepCallback === 'STEP_CB_SECRET_BASE') return this.secretBases.afterStep();
    if (this.session.stepCallback !== 'STEP_CB_CRACKED_FLOOR') return;
    const config = (await this.gameConfig()).field.crackedFloor;
    if (!config) return;
    const player = this.session.requirePlayer();
    const map = this.session.effectiveMap();
    const holes: MetatileChange[] = [];
    this.session.crackedPending = this.session.crackedPending.filter((p) => {
      if (p.x === player.position.x && p.y === player.position.y) return true;
      const current = this.metatileAt(p.x, p.y);
      const hole = current !== undefined ? config.holes[String(current)] ?? config.defaultHole : undefined;
      if (hole !== undefined) holes.push({ x: p.x, y: p.y, metatile: hole, impassable: false });
      return false;
    });
    if (holes.length > 0) {
      for (const h of holes) this.session.tileOverrides.set(`${h.x},${h.y}`, h);
      const raw = this.session.requireMap();
      await this.presenter.setMetatiles(holes.map((c) => ({ ...c, above: raw.data.metatiles?.[String(c.metatile)]?.above ?? false })));
    }
    const behavior = map.tileAt(player.position).behavior;
    const fastest = player.data.movementMode === 'mach_bike' && previousBikeSpeed >= 2;
    if (behavior === 'cracked_floor_hole' || (behavior === 'cracked_floor' && !fastest)) {
      this.session.player = player.setVar(config.variable, 0);
    }
    if (behavior === 'cracked_floor' && !this.session.crackedPending.some((p) => p.x === player.position.x && p.y === player.position.y)) {
      this.session.crackedPending.push({ x: player.position.x, y: player.position.y });
    }
  }

  /**
   * Hielo fino (SootopolisGymIcePerStepCallback): el hielo fino que se pisa suma un paso y a los 4 fotogramas se
   * agrieta (y se apunta en la variable de su fila); el agrietado pone los pasos a 0 (el script ON_FRAME hace caer al
   * jugador) y a los 4 fotogramas se rompe. Las casillas cambian sin parar al jugador.
   */
  private async thinIceStep(): Promise<void> {
    const ice = (await this.gameConfig()).field.thinIce;
    if (!ice) return;
    const player = this.session.requirePlayer();
    const { x, y } = player.position;
    const behavior = this.session.effectiveMap().tileAt(player.position).behavior;
    const change = (metatile: number, sound: string): void => {
      const c: MetatileChange = { x, y, metatile, impassable: false };
      this.session.tileOverrides.set(`${x},${y}`, c);
      const raw = this.session.requireMap();
      void this.presenter.delay((ice.delayFrames * 1000) / 60).then(() => {
        this.audio.playSound(sound);
        return this.presenter.setMetatiles([{ ...c, above: raw.data.metatiles?.[String(metatile)]?.above ?? false }]);
      });
    };
    if (behavior === 'thin_ice') {
      let next = player.setVar(ice.stepVar, player.getVar(ice.stepVar) + 1);
      // MarkIcePuzzleCoordVisited: un bit por columna en la variable de la fila.
      const rowVar = y >= ice.top && y <= ice.bottom && x >= ice.left && x <= ice.right ? ice.rowVars[y] : '';
      if (rowVar) next = next.setVar(rowVar, next.getVar(rowVar) | (1 << (x - ice.left)));
      this.session.player = next;
      change(ice.crackedMetatile, ice.crackSound);
    } else if (behavior === 'cracked_ice') {
      this.session.player = player.setVar(ice.stepVar, 0);
      change(ice.brokenMetatile, ice.breakSound);
    }
  }

  /** IcefallCaveIcePerStepCallback: el hielo fino se agrieta y se apunta; el agrietado se rompe y se cae. */
  private async flaggedIceStep(): Promise<void> {
    const ice = (await this.gameConfig()).field.flaggedIce;
    if (!ice) return;
    const player = this.session.requirePlayer();
    const { x, y } = player.position;
    const behavior = this.session.effectiveMap().tileAt(player.position).behavior;
    if (behavior !== 'thin_ice' && behavior !== 'cracked_ice') return;
    const breaks = behavior === 'cracked_ice';
    if (!breaks) {
      const flag = ice.tiles.find((t) => t.x === x && t.y === y)?.flag;
      if (flag) this.session.player = player.setFlag(flag);
    }
    await this.presenter.delay((ice.delayFrames * 1000) / 60);
    this.audio.playSound(breaks ? ice.breakSound : ice.crackSound);
    await this.setTilesNow([{ x, y, metatile: breaks ? ice.brokenMetatile : ice.crackedMetatile, impassable: false }]);
    if (breaks) this.session.player = this.session.requirePlayer().setVar(ice.fallVar, 1);
  }

  /** El puzle de la roca (`stepPuzzles`) y el escondite (`hideAndSeek`) del mapa cuentan cada paso. */
  private async countMapSteps(): Promise<void> {
    const field = (await this.gameConfig()).field;
    const here = String(this.session.requirePlayer().mapId);
    for (const puzzle of field.stepPuzzles ?? []) if (puzzle.mapId === here) this.session.player = countStepPuzzle(this.session.requirePlayer(), puzzle);
    for (const game of field.hideAndSeek ?? []) {
      if (game.mapId !== here) continue;
      const player = this.session.requirePlayer();
      this.session.player = player.setVar(game.stepVar, nextHideAndSeekStep(player.getVar(game.stepVar)));
    }
  }

  /** El escondite que se juega en este mapa ahora mismo, o null. */
  private async hideAndSeekHere(): Promise<HideAndSeekConfig | null> {
    const player = this.session.requirePlayer();
    const game = (await this.gameConfig()).field.hideAndSeek?.find((g) => g.mapId === String(player.mapId));
    return game && !game.doneFlags.some((f) => player.hasFlag(f)) && this.session.objects.get(game.localId)?.visible ? game : null;
  }

  /** El paso del que se esconde que aún no ha acabado: hasta entonces no da otro. */
  private hidingStep = false;

  /** Lo que hace el jugador, para quien lo imita (UpdateWorldUseCase.copyPlayer). */
  onPlayerStep: ((step: PlayerStep) => void) | null = null;

  /**
   * Mientras el jugador da un paso, el que se esconde da el suyo (GetMewMoveDirection): sigue en su casilla aunque no se
   * le vea (se choca con él y se le puede hablar), y solo agita la hierba de vez en cuando.
   */
  async duringStep(from: TilePositionData, to: TilePositionData, step: FollowedStep = { running: false }): Promise<void> {
    void this.visibleWild.tick(step.running);
    this.onPlayerStep?.({ direction: this.session.requirePlayer().facing, distance: step.jump ? 2 : 1, running: step.running });
    await Promise.all([this.followers.follow(from, to, step), ...(step.jump ? [] : [this.hidingMove(from, to)])]);
  }

  /** El jugador ha salido por una puerta: el acompañante sale detrás. */
  cameThroughDoor(at: TilePositionData): void {
    this.followers.cameThroughDoor(at);
  }

  /** El que se esconde en la hierba da su paso. */
  private async hidingMove(from: TilePositionData, to: TilePositionData): Promise<void> {
    const game = await this.hideAndSeekHere();
    const state = game ? this.session.objects.get(game.localId) : undefined;
    if (!game || !state || this.hidingStep) return;
    const map = this.session.requireMap();
    const behaviorAt = (x: number, y: number): string => {
      const at = TilePosition.of(x, y);
      return map.contains(at) && map.tileAt(at).collision === Collision.Passable ? map.tileAt(at).behavior : 'unknown';
    };
    const move = hideAndSeekMove({
      steps: this.session.requirePlayer().getVar(game.stepVar), mon: state, from, to, rocks: game.rocks,
      canStep: (x, y) => ['tall_grass', 'long_grass'].includes(behaviorAt(x, y)),
    });
    const wasHidden = this.session.buriedObjects.has(game.localId);
    if (move.visible) this.session.buriedObjects.delete(game.localId);
    else this.session.buriedObjects.add(game.localId);
    if (move.visible && wasHidden) await this.presenter.setObjectVisible(game.localId, true, { ...state.event, at: { x: state.x, y: state.y }, facing: state.facing });
    const steps: MovementStep[] = [{ kind: 'visibility', visible: move.visible }];
    if (move.direction) {
      steps.push({ kind: 'walk', direction: move.direction, speed: 'normal', ...(move.rustles ? {} : { quiet: true }) });
      state.x += DIRECTION_DELTA[move.direction].dx;
      state.y += DIRECTION_DELTA[move.direction].dy;
      state.facing = move.direction;
    }
    this.hidingStep = true;
    void this.presenter.moveObject(game.localId, steps).finally(() => {
      this.hidingStep = false;
    });
  }

  /** La roca del puzle de este mapa (DoDeoxysRockInteraction): cambia de sitio y de color, y el script lo espera. */
  private async touchRock(run: ScriptRun): Promise<ScriptRun> {
    const player = this.session.requirePlayer();
    const puzzle = (await this.gameConfig()).field.stepPuzzles?.find((p) => p.mapId === String(player.mapId));
    if (!puzzle) return run;
    const touched = touchStepPuzzle(player, puzzle);
    this.session.player = touched.player;
    if (touched.result === 'failed' || touched.result === 'progressed') {
      const failed = touched.result === 'failed';
      const [x, y] = puzzle.positions[touched.level] ?? [0, 0];
      const state = this.session.objects.get(puzzle.localId);
      if (state) {
        state.x = x;
        state.y = y;
      }
      this.audio.playSound(failed ? puzzle.failSound : puzzle.moveSound);
      await this.presenter.setObjectFrame?.(puzzle.localId, touched.level);
      await this.presenter.slideObject?.(puzzle.localId, { x, y }, failed ? puzzle.failFrames : puzzle.moveFrames);
    }
    return (await this.engineReady()).setResult(run, STEP_PUZZLE_RESULTS.indexOf(touched.result));
  }

  /** Casilla anterior del jugador para los puentes (tPrevX / tPrevY). */
  private bridgeStep: { x: number; y: number } | null = null;

  /** Cambia casillas (y, si `draw`, las dibuja). */
  private setTiles(tiles: readonly MetatileChange[], draw: boolean): Promise<void> {
    for (const c of tiles) this.session.tileOverrides.set(`${c.x},${c.y}`, c);
    if (!draw || tiles.length === 0) return Promise.resolve();
    const raw = this.session.requireMap();
    return this.presenter.setMetatiles(tiles.map((c) => ({ ...c, above: raw.data.metatiles?.[String(c.metatile)]?.above ?? false })));
  }

  /** El comportamiento de esa casilla. */
  private behaviorAt(x: number, y: number): string {
    const map = this.session.effectiveMap();
    const p = TilePosition.of(x, y);
    return map.contains(p) ? map.tileAt(p).behavior : 'unknown';
  }

  /** TrySetPacifidlogBridgeMetatiles: los dos metatiles del tronco en (x, y) con el juego `set`. */
  private logTiles(set: LogMetatiles, x: number, y: number): MetatileChange[] {
    const b = this.behaviorAt(x, y);
    const t = (dx: number, dy: number, metatile: number): MetatileChange => ({ x: x + dx, y: y + dy, metatile, impassable: false });
    if (b === 'log_top') return [t(0, 0, set.top), t(0, 1, set.bottom)];
    if (b === 'log_bottom') return [t(0, -1, set.top), t(0, 0, set.bottom)];
    if (b === 'log_left') return [t(0, 0, set.left), t(1, 0, set.right)];
    if (b === 'log_right') return [t(-1, 0, set.left), t(0, 0, set.right)];
    return [];
  }

  /** Prepara los puentes que se hunden al pisarlos, con el jugador ya encima. */
  private async bridgeStepInit(draw: boolean): Promise<void> {
    const config = await this.gameConfig();
    const { x, y } = this.session.requirePlayer().position;
    this.bridgeStep = { x, y };
    if (this.session.stepCallback === 'log_bridge' && config.field.logBridge) {
      await this.setTiles(this.logTiles(config.field.logBridge.submerged, x, y), draw);
    } else if (this.session.stepCallback === 'swaying_bridge' && config.field.swayingBridge && this.behaviorAt(x, y) === 'swaying_bridge') {
      await this.setTiles(this.swayingTiles(config.field.swayingBridge, x, y, 'lower'), draw);
    }
  }

  /**
   * PacifidlogBridgePerStepCallback: el tronco que se deja se levanta (medio hundido y, a los 8 fotogramas,
   * flotando) y el que se pisa se hunde (medio y, a los 8, del todo); moverse de un extremo al otro del mismo tronco
   * lo deja hundido. Al pisar un tronco suena el chapoteo.
   */
  private async logBridgeStep(): Promise<void> {
    const logs = (await this.gameConfig()).field.logBridge;
    const prev = this.bridgeStep;
    if (!logs || !prev) return;
    const { x, y } = this.session.requirePlayer().position;
    if (x === prev.x && y === prev.y) return;
    const oldB = this.behaviorAt(prev.x, prev.y);
    const newB = this.behaviorAt(x, y);
    // ShouldRaisePacifidlogLogs / ShouldSinkPacifidlogLogs: ¿sigue en el mismo tronco?
    const sameLog = (oldB === 'log_top' && y > prev.y) || (oldB === 'log_bottom' && y < prev.y) || (oldB === 'log_left' && x > prev.x) || (oldB === 'log_right' && x < prev.x);
    const sameLogNew = (newB === 'log_top' && y < prev.y) || (newB === 'log_bottom' && y > prev.y) || (newB === 'log_left' && x < prev.x) || (newB === 'log_right' && x > prev.x);
    const raise = sameLog ? [] : this.logTiles(logs.floating, prev.x, prev.y);
    if (!sameLog) await this.setTiles(this.logTiles(logs.half, prev.x, prev.y), true);
    if (!sameLogNew) await this.setTiles(this.logTiles(logs.half, x, y), true);
    this.bridgeStep = { x, y };
    if (newB.startsWith('log_')) this.audio.playSound(logs.sound);
    const sink = this.logTiles(logs.submerged, x, y);
    void this.presenter.delay((logs.delayFrames * 1000) / 60).then(async () => {
      await this.setTiles(sink, true);
      await this.setTiles(raise, true);
    });
  }

  /** Las casillas que cambian al hundirse o levantarse un tramo del puente. */
  private swayingTiles(bridge: NonNullable<GameConfig['field']['swayingBridge']>, x: number, y: number, to: 'lower' | 'raise'): MetatileChange[] {
    const current = this.metatileAt(x, y);
    for (const [raised, lowered] of bridge.pairs) {
      if (to === 'lower' && current === raised) return [{ x, y, metatile: lowered, impassable: false }];
      if (to === 'raise' && current === lowered) return [{ x, y, metatile: raised, impassable: false }];
    }
    return [];
  }

  /**
   * FortreeBridgePerStepCallback: sobre el puente (elevación par) suena al pisarlo; al pasar de una tabla a otra, la
   * de atrás sube y la nueva baja, y la de atrás rebota (baja a los 5 fotogramas y a los 12, y vuelve a subir).
   * Sin el BUGFIX del original: al subir al puente desde fuera, la primera tabla no baja.
   */
  private async swayingBridgeStep(): Promise<void> {
    const bridge = (await this.gameConfig()).field.swayingBridge;
    const prev = this.bridgeStep;
    if (!bridge || !prev) return;
    const player = this.session.requirePlayer();
    const { x, y } = player.position;
    if (x === prev.x && y === prev.y) return;
    const cur = this.behaviorAt(x, y) === 'swaying_bridge';
    const was = this.behaviorAt(prev.x, prev.y) === 'swaying_bridge';
    const map = this.session.effectiveMap();
    const onBridge = (map.contains(player.position) ? map.tileAt(player.position).elevation : 0) % 2 === 0;
    if (onBridge && (cur || was)) this.audio.playSound(bridge.sound);
    this.bridgeStep = { x, y };
    if (!was || !onBridge) return;
    const old = { ...prev };
    await this.setTiles(this.swayingTiles(bridge, old.x, old.y, 'raise'), true);
    await this.setTiles(this.swayingTiles(bridge, x, y, 'lower'), true);
    // El rebote de la tabla de atrás (tBounceTime 16 -> 0: baja con %7 == 4 y se redibuja subida con %7 == 0).
    const frame = (n: number): Promise<void> => this.presenter.delay((n * 1000) / 60);
    void (async () => {
      for (const [lowerAt, raiseAt] of [[5, 9], [12, 16]] as const) {
        await frame(lowerAt === 5 ? 5 : lowerAt - 9);
        const down = this.swayingTiles(bridge, old.x, old.y, 'lower');
        await this.setTiles(down, true);
        await frame(raiseAt - lowerAt);
        await this.setTiles(this.swayingTiles(bridge, old.x, old.y, 'raise'), true);
      }
    })();
  }

  /** SetSootopolisGymCrackedIceMetatiles: al cargar el mapa, las casillas ya pisadas vuelven agrietadas. */
  private restoreThinIce(ice: NonNullable<GameConfig['field']['thinIce']>): void {
    const player = this.session.requirePlayer();
    for (let y = ice.top; y <= ice.bottom; y++) {
      const rowVar = ice.rowVars[y];
      if (!rowVar) continue;
      const bits = player.getVar(rowVar);
      for (let x = ice.left; x <= ice.right; x++) {
        if (bits & (1 << (x - ice.left))) this.session.tileOverrides.set(`${x},${y}`, { x, y, metatile: ice.crackedMetatile, impassable: false });
      }
    }
  }

  /** Ceniza (AshGrassPerStepCallback): la hierba pisada queda limpia y el Saco Hollín recoge la ceniza. */
  private async ashStep(): Promise<void> {
    const ash = (await this.gameConfig()).field.ashGrass;
    if (!ash) return;
    let player = this.session.requirePlayer();
    const map = this.session.effectiveMap();
    if (map.tileAt(player.position).behavior !== 'ash_grass') return;
    const current = this.metatileAt(player.position.x, player.position.y);
    const metatile = current !== undefined ? ash.cleared[String(current)] ?? ash.defaultCleared : ash.defaultCleared;
    const change: MetatileChange = { x: player.position.x, y: player.position.y, metatile, impassable: false };
    this.session.tileOverrides.set(`${change.x},${change.y}`, change);
    const raw = this.session.requireMap();
    const draw = (): Promise<void> => this.presenter.setMetatiles([{ ...change, above: raw.data.metatiles?.[String(metatile)]?.above ?? false }]);
    // UpdateAshFieldEffect: la nube sale tras un momento y entonces se dibuja la hierba (sin parar al jugador).
    if (ash.fieldEffect) void this.presenter.playFieldEffect(ash.fieldEffect.name, change, ash.fieldEffect.delayFrames).then(draw);
    else await draw();
    if (player.inventory.quantityOf(ItemId(ash.item)) > 0) {
      const count = player.getVar(ash.variable);
      if (count < ash.max) player = player.setVar(ash.variable, count + 1);
      this.session.player = player;
    }
  }

  /** Tras dibujar el mapa (o tras cada paso): tablas ON_WARP_INTO y ON_FRAME. */
  async afterEnter(): Promise<void> {
    const scripts = (await this.load()).mapScripts[this.session.requireMap().id];
    const entry = scripts ? this.firstMatching(scripts.onWarpInto) : null;
    if (entry) await this.execute(entry.script, null, { silent: true });
    await this.checkFrameScripts();
  }

  /** Ejecuta los scripts de la tabla ON_FRAME cuya variable coincide (cada uno debe cambiarla). */
  async checkFrameScripts(): Promise<boolean> {
    if (this.running || this.inFrameCheck || this.session.mode !== 'overworld') return false;
    this.inFrameCheck = true;
    try {
      return await this.frameScriptsLoop();
    } finally {
      this.inFrameCheck = false;
    }
  }

  /** Ejecuta los scripts que saltan solos según una variable, mientras quede alguno (MAP_SCRIPT_ON_FRAME_TABLE). */
  private async frameScriptsLoop(): Promise<boolean> {
    const all = (await this.load()).mapScripts;
    let ran = false;
    for (let guard = 0; guard < 8; guard++) {
      // La tabla del mapa de ahora (un script de la tabla puede haber llevado a otro mapa).
      const scripts = this.session.mode === 'overworld' ? all[this.session.requireMap().id] : undefined;
      if (!scripts) break;
      const entry = this.firstMatching(scripts.onFrame);
      if (!entry) break;
      const before = this.scriptVar(entry.variable);
      const mapBefore = this.session.currentMap?.id;
      await this.run(entry.script);
      ran = true;
      if (this.session.suspendedScript) break;
      // Si el script llevó a otro mapa, se miran los ON_FRAME del nuevo (sus VAR_TEMP_* empiezan de cero).
      if (this.session.currentMap?.id === mapBefore && this.scriptVar(entry.variable) === before) break;
    }
    return ran;
  }

  /** Disparador por coordenada en la casilla actual (al llegar por una conexión). */
  async checkCoordTrigger(): Promise<boolean> {
    const script = this.overworld.coordScriptAt(this.session.requirePlayer(), this.session.effectiveMap());
    if (!script) return false;
    await this.run(script);
    return true;
  }

  // ------------------------------------------------------------- ejecución

  /** Lo que miran los encuentros que no son de andar (Golpe Roca, la caña, Dulce Aroma). */
  private async encounterContext(ignoreAbility = false): Promise<EncounterContext> {
    const player = this.session.requirePlayer();
    const lead = leadPokemon(player);
    const types = new Map((await this.allSpecies()).map((x) => [String(x.id), x.types]));
    const held = lead?.heldItemId ? await this.repository.getItem(lead.heldItemId as never).catch(() => null) : null;
    const config = await this.gameConfig();
    const onAir = radioEffect(config.radio, this.session.radioSong);
    return {
      rules: config, ignoreAbility, time: this.session.encounterTime, flute: onAir?.rate ?? fluteOf(player, config.field.fluteFlags), broadcast: onAir?.broadcast ?? null, weather: this.session.weather,
      leadHoldEffect: held?.holdEffect ?? null, typesOf: (id) => types.get(id) ?? [],
    };
  }

  /** EventScript_HiddenItemScript: recoger un objeto escondido (VAR_0x8004 la flag, 0x8005 el objeto, 0x8009 cuántos). */
  async pickHiddenItem(label: string, hidden: { readonly item: string; readonly quantity: number; readonly flag: string }): Promise<void> {
    const engine = await this.engineReady();
    this.session.scriptTemps = {
      ...this.session.scriptTemps,
      VAR_0x8004: engine.constant(hidden.flag) ?? 0, VAR_0x8005: engine.constant(hidden.item) ?? 0, VAR_0x8009: hidden.quantity,
    };
    await this.run(label);
  }

  /** Monedero y Bote de Polvo con el botón de objeto registrado: el mensaje, en el mapa. */
  async sayItemCount(of: 'coins' | 'berry_powder'): Promise<Result<void>> {
    if (this.running || this.session.mode !== 'overworld') return err(domainError('item.busy', 'Ahora no se puede usar.'));
    const { data } = this.session.requirePlayer();
    const [key, amount] = of === 'coins' ? ['sText_CoinCase', data.coins ?? 0] as const : ['sText_PowderQty', data.berryPowder ?? 0] as const;
    this.running = true;
    try {
      await this.presenter.showMessage(textPages(`item_use.${key}`, { STR_VAR_1: String(amount) }), { ask: 'none' });
      await this.presenter.closeMessage();
    } finally {
      this.running = false;
    }
    return ok(undefined);
  }

  /**
   * Zahorí (ItemUseOutOfBattle_Itemfinder): si hay un objeto escondido cerca, pita cuatro veces y el jugador se gira hacia
   * él (o da una vuelta si está encima).
   */
  async useItemfinder(): Promise<Result<void>> {
    if (this.running || this.session.mode !== 'overworld') return err(domainError('item.busy', 'Ahora no se puede usar.'));
    const worn = feature(await this.gameConfig(), 'dowsing.flag');
    if (worn !== null) return this.toggleDowsing(worn);
    const map = this.session.effectiveMap();
    const player = this.session.requirePlayer();
    const found = closestHiddenItem(player, map, await this.mapNeighbours());
    const frames = (n: number): Promise<void> => this.presenter.delay((n * 1000) / 60);
    const say = async (key: string): Promise<void> => {
      await this.presenter.showMessage(textPages(`item_use.${key}`), { ask: 'none' });
      await this.presenter.closeMessage();
    };
    this.running = true;
    try {
      if (!found) {
        await say('sText_ItemFinderNothing');
        return ok(undefined);
      }
      for (let i = 0; i < 4; i++) {
        this.audio.playSound('se_itemfinder');
        await frames(32);
      }
      const turn = async (facing: Direction): Promise<void> => {
        this.session.player = this.session.requirePlayer().face(facing);
        await this.presenter.play({ type: 'player.turned', facing });
      };
      const direction = directionToHiddenItem(found);
      if (direction) {
        await turn(direction);
        await say('sText_ItemFinderNearby');
      } else {
        const clockwise: readonly Direction[] = ['up', 'right', 'down', 'left'];
        const from = clockwise.indexOf(player.facing);
        for (let i = 1; i <= 4; i++) {
          await turn(clockwise[(from + i) % 4]!);
          await frames(8);
        }
        await say('sText_ItemFinderOnTop');
      }
      return ok(undefined);
    } finally {
      this.running = false;
    }
  }

  /** Lo que se puede hacer con un objeto y lo que hay delante del jugador (ItemUseOutOfBattle_WailmerPail y _Berry). */
  async itemTarget(item: Pick<Item, 'id' | 'pocket'>): Promise<{ readonly target: import('../../domain/config/GameConfig').ItemTarget; readonly localId: number } | null> {
    // Los sitios donde ese objeto lanza un guion, sin nada delante.
    const spot = await this.reactionHere((r) => r.item === String(item.id));
    if (spot) return { target: { item: String(item.id), facing: '', script: spot.script }, localId: 0 };
    const targets = (await this.gameConfig()).itemTargets?.filter((t) => (t.item ? t.item === String(item.id) : t.pocket === item.pocket)) ?? [];
    if (targets.length === 0 || this.session.mode !== 'overworld') return null;
    const player = this.session.requirePlayer();
    const at = player.position.step(player.facing);
    for (const [localId, o] of this.session.objects) {
      if (!o.visible || o.x !== at.x || o.y !== at.y) continue;
      const tree = o.event.berryTreeId === undefined ? undefined : player.data.berryTrees?.[String(o.event.berryTreeId)];
      const soil = tree && tree.stage > 0 ? 'growing' : 'empty';
      const target = targets.find((t) => t.facing === o.event.scriptId && (!t.soil || t.soil === soil));
      if (target) return { target, localId };
    }
    return null;
  }

  /** Lo que pasa en esta casilla, mirando hacia donde se mira, con un objeto o un movimiento (`field.spotReactions`). */
  private async reactionHere(matches: (reaction: SpotReaction) => boolean): Promise<SpotReaction | undefined> {
    const reactions = (await this.gameConfig()).field.spotReactions;
    if (!reactions || this.session.mode !== 'overworld') return undefined;
    const { mapId, position, facing } = this.session.requirePlayer();
    return reactions.find((r) => matches(r) && r.mapId === String(mapId) && r.at[0] === position.x && r.at[1] === position.y && r.facing === facing);
  }

  /** Usa un objeto con lo que hay delante: lo gasta si toca y lanza su script. */
  async useItemOnTarget(item: Item): Promise<Result<void>> {
    const found = await this.itemTarget(item);
    if (!found || this.running) return err(domainError('item.cant_use', 'Aquí no se puede usar.'));
    const player = this.session.requirePlayer();
    if (found.target.consume) {
      const removed = player.inventory.remove(item.pocket, item.id, 1);
      if (!removed.ok) return removed;
      this.session.player = player.withInventory(removed.value);
    }
    await this.execute(found.target.script, found.localId, { silent: false }, `ITEM_${String(item.id).toUpperCase()}`);
    return ok(undefined);
  }

  /** Ejecuta un script entero. `triggeredBy`: el personaje con quien se habla. */
  async run(label: string, triggeredBy: number | null = null): Promise<void> {
    try {
      await this.execute(label, triggeredBy, { silent: false });
    } finally {
      this.session.readingSign = false;
    }
  }

  /** La vista previa del sitio al que se llega andando. */
  previewMap(map: WorldMap, fromSection: string | null): Promise<boolean> {
    return this.scenes.preview(map, fromSection);
  }

  /** StartEscalator: cada ocho fotogramas, los trozos de escalera junto al jugador pasan a su etapa siguiente. */
  async rideEscalator(up: boolean): Promise<() => Promise<void>> {
    const escalator = (await this.gameConfig()).field.escalator;
    if (!escalator) return async () => undefined;
    const { x, y } = this.session.requirePlayer().position;
    let running = true;
    this.audio.playSound(escalator.sound);
    const loop = (async () => {
      for (let stage = 0; running || stage % 3 !== 0; stage++) {
        const changes: MetatileChange[] = [];
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const current = this.metatileAt(x + dx, y + dy);
            const strip = escalator.strips.find((s) => current !== undefined && s.metatiles.includes(current));
            if (!strip || current === undefined) continue;
            const at = strip.metatiles.indexOf(current);
            changes.push({ x: x + dx, y: y + dy, metatile: strip.metatiles[(at + (up ? 2 : 1)) % 3]!, impassable: strip.impassable });
          }
        if (changes.length > 0) await this.setTilesNow(changes);
        await this.presenter.delay((8 * 1000) / 60);
      }
    })();
    return async () => {
      running = false;
      await loop;
    };
  }

  /**
   * Al volver de un combate: si se perdió, se reaparece en el último lugar de
   * curación; si era de entrenador y se ganó, queda marcado como derrotado y el
   * script sigue según su trainerbattle (terminar, continuar o saltar).
   */
  /** Concursos (contest_util.c). */
  readonly contest: ContestService;
  /** Licuadora de bayas (DoBerryBlending). */
  private readonly blender: BerryBlenderService;

  /** Los special y comandos de los concursos. */
  private async contestSpecial(action: string, run: ScriptRun, silent: boolean, resultVar?: string): Promise<ScriptRun> {
    const engine = await this.engineReady();
    const cfg = (await this.gameConfig()).contest;
    const temps: Record<string, number> = { ...run.temps };
    const strVars = [...run.strVars];
    const player = this.session.requirePlayer();
    const read = (name: string): number => temps[name] ?? player.getVar(name);
    const entry = this.contest.entry;
    const who = (i: number) => entry?.contestants[i];
    switch (action) {
      case 'contest.try_enter':
        temps['VAR_RESULT'] = cfg
          ? await this.contest.tryEnter(ContestService.category(read(cfg.categoryVar)), read(cfg.rankVar), temps['VAR_0x8004'] ?? 0, cfg)
          : 0;
        break;
      case 'contest.mon_condition':
        temps['VAR_0x8004'] = entry?.game?.round1[temps['VAR_0x8006'] ?? 0] ?? 0;
        break;
      case 'contest.rand':
        temps['VAR_RESULT'] = this.random.nextInt(65536) % Math.max(1, temps['VAR_RESULT'] ?? 1);
        break;
      case 'contest.buffer_names': {
        const c = who(temps['VAR_0x8006'] ?? 0);
        strVars[0] = c?.trainerName ?? '';
        strVars[2] = c?.nickname ?? '';
        temps['VAR_0x8004'] = c ? this.speciesNumbers.get(c.species) ?? 0 : 0;
        break;
      }
      case 'contest.player_id':
        temps['VAR_0x8004'] = this.contest.playerIndex;
        break;
      case 'contest.winner_id':
        temps['VAR_0x8005'] = this.contest.winnerId();
        break;
      case 'contest.buffer_winner_mon':
        strVars[0] = who(this.contest.winnerId())?.nickname ?? '';
        break;
      case 'contest.buffer_winner_trainer':
        strVars[2] = who(this.contest.winnerId())?.trainerName ?? '';
        break;
      case 'contest.give_ribbon':
        this.contest.giveRibbon();
        break;
      case 'contest.has_won_before':
        temps[resultVar ?? 'VAR_RESULT'] = this.contest.hasWonBefore() ? 1 : 0;
        break;
      case 'contest.save_museum_painting':
        await this.contest.saveWinner('museum');
        break;
      case 'contest.give_artist_ribbon':
        temps[resultVar ?? 'VAR_RESULT'] = this.contest.giveArtistRibbon() ? 1 : 0;
        break;
      case 'contest.count_museum_paintings':
        temps[resultVar ?? 'VAR_RESULT'] = await this.contest.countMuseumPaintings();
        break;
      case 'contest.should_ready_artist':
        temps['VAR_0x8004'] = this.contest.shouldReadyArtist() ? 1 : 0;
        break;
      case 'contest.trainer_gfx': {
        // SetContestTrainerGfxIds: el aspecto de los tres rivales en VAR_OBJ_GFX_ID_0..2.
        let p = this.session.requirePlayer();
        (entry?.gfx ?? []).slice(0, 3).forEach((g, i) => (p = p.setVar(`VAR_OBJ_GFX_ID_${i}`, g)));
        this.session.player = p;
        break;
      }
      case 'contest.show_mon_pic': {
        const c = who(temps['VAR_0x8006'] ?? 0);
        if (c && !silent) await this.presenter.showMonPic?.({ species: c.species, left: 10, top: 3 });
        break;
      }
      case 'contest.hide_mon_pic':
        if (!silent) await this.presenter.hideMonPic?.();
        break;
      case 'contest.is_wireless':
      case 'contest.multiplayer_id':
        // Sin juego en red (FASE MULTIJUGADOR).
        temps['VAR_RESULT'] = 0;
        break;
      case 'contest.hall_warp': {
        // DoContestHallWarp: SE_EXIT y al destino de setwarp (la sala de concursos de la categoría).
        const to = this.setWarp as { mapConstant: string; warpId: number | null; x: number | null; y: number | null } | null;
        this.setWarp = null;
        if (to && !silent) {
          this.audio?.playSound('se_exit');
          await this.warp(to.mapConstant, to.warpId, to.x, to.y);
        }
        break;
      }
      case 'contest.start': {
        const controller = this.contest.controller();
        if (controller && !silent && this.presenter.runContest) await this.presenter.runContest(controller);
        else if (controller) {
          // Sin escena: el concurso se juega solo (la IA elige también por el jugador).
          const game = controller.game;
          do {
            const moves = await controller.aiMoves();
            moves[this.contest.playerIndex] = controller.entry.contestants[this.contest.playerIndex]?.moves[0] ?? null;
            game.setChosenMoves(moves);
            for (let t = 0; t < 4; t++) game.doAppeal(t);
            game.finishRound();
          } while (game.nextRound());
          controller.finish();
        }
        break;
      }
      case 'contest.results': {
        const controller = this.contest.controller();
        if (controller && !silent) await this.presenter.showContestResults?.(controller);
        break;
      }
    }
    return engine.patch(run, { temps, strVars });
  }

  /** Gritos de ambiente del mapa (UpdateAmbientCry). */
  private readonly ambient: AmbientCries;

  /** Un paso del mundo con el jugador libre (Task_RunTimeBasedEvents): los gritos de ambiente. */
  async worldTick(): Promise<void> {
    const config = await this.gameConfig();
    this.session.encounterTime = encounterTime(config, timeOfDay(this.hour(), config.timesOfDay), this.session.requirePlayer());
    this.ambient.tick(config);
    this.updateTimeTint(config);
    await this.updateTimeForms(config);
    await this.visibleWild.tick();
  }

  private lastFormMinute = -1;

  /** FormChangeTimeUpdate: cada minuto, las formas que dependen de la hora (Shaymin vuelve a Tierra de noche). */
  private async updateTimeForms(config: GameConfig): Promise<void> {
    const now = new Date(this.clock?.now() ?? Date.now());
    if (now.getMinutes() === this.lastFormMinute) return;
    this.lastFormMinute = now.getMinutes();
    const night = timeOfDay(now.getHours(), config.timesOfDay) === 'night';
    const species = await this.repository.getAllSpecies();
    const party = this.session.requirePlayer().data.party;
    const next = party.map((m) => tryFormChange(m, 'time_of_day', (id) => species.get(SpeciesId(id)), { night }));
    if (next.some((m, i) => m !== party[i])) this.session.player = this.session.requirePlayer().with({ party: next });
  }

  private lastTint = '';

  /** UpdateTimeOfDay + UpdatePalettesWithTime: el tinte del mapa según la hora (solo con luz natural). */
  private updateTimeTint(config: GameConfig, force = false): void {
    const dns = config.field.dayNight;
    const map = this.session.currentMap;
    let tint: TimeTint | null = null;
    if (dns && map && dns.mapTypes.includes(map.data.mapType ?? '')) {
      const now = new Date(this.clock?.now() ?? Date.now());
      tint = timeTint(now.getHours(), now.getMinutes(), config.timesOfDay, dns.tints);
      if (tint.every((v) => v >= 256)) tint = null;
    }
    const key = tint ? tint.join(',') : '';
    if (force || key !== this.lastTint) {
      this.lastTint = key;
      this.presenter.setTimeTint?.(tint);
    }
    this.updateNightLights(config, force);
  }

  /** Las luces encendidas la última vez, para no repetirlo. */
  private lastLights = '';

  /** UpdateLightSprite: de noche se encienden las luces del mapa que no estén escondidas. */
  private updateNightLights(config: GameConfig, force: boolean): void {
    const night = timeOfDay(new Date(this.clock?.now() ?? Date.now()).getHours(), config.timesOfDay) === 'night';
    const player = this.session.requirePlayer();
    const lights = shiningLights(this.session.currentMap?.data.nightLights, night, (flag) => player.hasFlag(flag));
    const key = lights.map(({ at }) => `${at.x},${at.y}`).join(' ');
    // Al montar otro mapa se dice siempre: las de antes ya no están.
    if (!force && key === this.lastLights) return;
    this.lastLights = key;
    this.presenter.setNightLights?.(lights);
  }

  /** Destino de `setwarp` (sWarpDestination): lo usa quien llame después a WarpIntoMap. */
  private setWarp: { mapConstant: string; warpId: number | null; x: number | null; y: number | null } | null = null;
  /** Puzle de casillas giratorias en curso (sRotatingTilePuzzle): los objetos movidos y la flecha de la que salieron. */
  private rotatingPuzzle: { trickHouse: boolean; objects: { id: number; prevTile: number }[] } | null = null;
  /** Lo que espera `waitstate` (el efecto de los orbes al crecer). */
  private pendingState: Promise<void> | null = null;

  /** El viaje que empieza en la casilla del jugador: se sube, la máquina lo lleva y se baja. Si no hay ninguno, nada. */
  private async rideMachine(silent: boolean): Promise<void> {
    const machines = this.session.requireMap().data.machines ?? [];
    const before = this.session.requirePlayer();
    const found = rideAt(machines, before.position, (variable) => before.getVar(variable));
    if (!found) return;
    const { ride } = found;
    const machine = machines[found.machine] as MapMachine;
    // Quien lo acompaña no cabe: vuelve a su Poké Ball y sale al dar el siguiente paso.
    await this.followers.hide(silent);
    // Subirse: un paso más.
    if (ride.board) await this.stepPlayer(ride.board, silent);
    // El viaje: él y la máquina van a la vez.
    if (!silent) await this.presenter.rideMachine?.(found.machine, ride);
    const [dx, dy] = ride.path?.at(-1) ?? [0, 0];
    const player = this.session.requirePlayer();
    const { x, y } = player.position;
    this.session.player = player.setVar(machine.variable, ride.to).moveTo(player.mapId, TilePosition.of(x + Math.round(dx / 16), y + Math.round(dy / 16)), player.facing);
    if (!silent) await this.presenter.setMachine?.(found.machine, ride.to);
    // Y bajarse, que ya no es parte del viaje.
    if (ride.leave) await this.stepPlayer(ride.leave, silent);
  }

  /** El jugador da un paso en esa dirección, pase lo que pase en la casilla. */
  private async stepPlayer(direction: Direction, silent: boolean): Promise<void> {
    const player = this.session.requirePlayer();
    this.session.player = player.moveTo(player.mapId, player.position.step(direction), direction);
    if (!silent) await this.presenter.moveObject('player', [{ kind: 'walk', direction, speed: 'normal' }]);
  }

  /** Pone una máquina del mapa en otro sitio, enseñando cómo llega. */
  private async moveMachine(index: number, place: number, silent: boolean): Promise<void> {
    const machine = this.session.requireMap().data.machines?.[index];
    if (!machine) return;
    this.session.player = this.session.requirePlayer().setVar(machine.variable, place);
    if (silent) return;
    const arrive = machine.places[place]?.arrive;
    if (arrive?.sound) this.audio.playSound(arrive.sound);
    // Las demás que miran la misma variable (la cuerda y las palancas de un interruptor) cambian a la vez.
    const same = (this.session.requireMap().data.machines ?? []).flatMap((other, i) => (i !== index && other.variable === machine.variable ? [i] : []));
    await Promise.all([this.presenter.setMachine?.(index, place, arrive?.clip), ...same.map((i) => this.presenter.setMachine?.(i, place))]);
  }
  /** El objeto que está estallando (dofieldeffect), hasta su waitfieldeffect. */
  /** Script que sigue a segar la hierba. */
  private afterCutGrass: string | null = null;
  private pendingShatter: Promise<void> | null = null;
  /** El destello de dofieldeffectsparkle, hasta su waitfieldeffect. */
  private pendingSparkle: Promise<void> | null = null;


  /** Los pasos entre masaje y masaje (hasta 500) y los que espera quien ha pedido ver un Pokémon (luego pide otro). */
  private sideSteps(config: GameConfig): void {
    const side = config.sideServices;
    if (!side) return;
    let player = this.session.requirePlayer();
    if (side.massageVar && player.getVar(side.massageVar) < 500) player = player.setVar(side.massageVar, player.getVar(side.massageVar) + 1);
    const request = side.request;
    if (request && player.getVar(request.speciesVar) !== 0 && player.getVar(request.speciesVar) !== 0xffff) {
      const steps = player.getVar(request.stepVar) + 1;
      player = steps >= request.steps ? player.setVar(request.speciesVar, 0xffff).setVar(request.stepVar, 0) : player.setVar(request.stepVar, steps);
    }
    this.session.player = player;
  }

  /** Lo que se cuenta al continuar la partida (lo pone createGameApplication). */
  recap: RecapService | null = null;
  /** El combate en curso es el del fantasma de un guion. */
  private ghostBattle = false;
  /** El entrenador que ya está hecho para el próximo combate (la Torre Entrenador). */
  private readyTrainer: Trainer | null = null;
  /** Y los demás de ese combate: el segundo rival y el aliado. */
  private readyOthers: readonly Trainer[] = [];

  /** El que sale en el concurso de capturas en vez del de siempre; `null` si no hay concurso. */
  async contestEncounter(encounter: WildEncounter): Promise<WildEncounter | null> {
    const config = (await this.gameConfig()).catchContest;
    const contest = activeContest(this.session.requirePlayer().data, config);
    if (!contest || !config) return null;
    const { species, level } = contestWild(contest, config, this.random);
    return { ...encounter, slot: { ...encounter.slot, speciesId: SpeciesId(species) }, level };
  }

  /** Task_BugContestEncounter: tras un combate del concurso, se acaba si se ha perdido o si no quedan bolas. Dice si se ha acabado. */
  private async contestAfterBattle(outcome: BattleOutcome | null): Promise<boolean> {
    const config = (await this.gameConfig()).catchContest;
    const contest = activeContest(this.session.requirePlayer().data, config);
    if (!contest || !config) return false;
    const lost = outcome?.kind === 'lose' || outcome?.kind === 'draw';
    if (!lost && contest.balls > 0) return false;
    // Con la última bola bien lanzada, lo dice la megafonía; si no, se va derecho a los resultados.
    if (!lost && outcome?.kind === 'caught') {
      this.playMapMusic();
      await this.run(config.scripts.ballsUp);
    } else await this.warp(config.judging.map, null, config.judging.x, config.judging.y);
    await this.checkFrameScripts();
    return true;
  }

  /** El equipo de verdad mientras dura un combate amistoso. */
  private ownParty: readonly PokemonData[] | null = null;

  /** Para un combate amistoso: se guarda el equipo y los que pasan de ese nivel se bajan a él (TrainerHouse_NewBattleSetup). */
  private async capParty(level: number): Promise<void> {
    const player = this.session.requirePlayer();
    this.ownParty = player.data.party;
    const capped = await Promise.all(player.data.party.map(async (mon) => (mon.level > level ? atLevel(mon, level, await this.repository.getSpecies(mon.speciesId)) : mon)));
    this.session.player = player.with({ party: capped });
  }

  /** Tras un combate amistoso, el equipo vuelve a estar como antes. */
  private restoreParty(): void {
    if (this.ownParty) this.session.player = this.session.requirePlayer().with({ party: this.ownParty });
    this.ownParty = null;
  }

  /** Sigue con el script que pidió el combate, ya con su resultado. */
  async afterBattle(outcome: BattleOutcome | null): Promise<void> {
    this.session.lastBattleOutcome = outcome?.kind ?? null;
    this.restoreParty();
    // El mapa se ha vuelto a dibujar: el jugador que estaba oculto sigue oculto (su objeto conserva invisible).
    if (this.session.playerInvisible) await this.presenter.moveObject('player', [{ kind: 'visibility', visible: false }]);
    // CB2_EndSafariBattle: sin Safari Balls, o se acaba en el combate (vuelta a la entrada) o tras capturar.
    const safari = (await this.gameConfig()).safari;
    const safariState = this.session.requirePlayer().data.safari;
    if (safari && safariState && safariState.balls === 0) {
      if (outcome?.kind === 'no_safari_balls') {
        this.setWarp = null;
        await this.run(safari.scripts.outOfBallsMidBattle);
        const to = this.setWarp as { mapConstant: string; warpId: number | null; x: number | null; y: number | null } | null;
        this.setWarp = null;
        if (to) await this.warp(to.mapConstant, to.warpId, to.x, to.y);
        await this.checkFrameScripts();
        return;
      }
      if (outcome?.kind === 'caught') {
        this.playMapMusic();
        await this.run(safari.scripts.outOfBalls);
        await this.checkFrameScripts();
        return;
      }
    }
    if (await this.contestAfterBattle(outcome)) return;
    const pending = this.session.pendingTrainerBattle;
    this.session.pendingTrainerBattle = null;
    if (pending && !pending.frontier && !pending.facility && (await this.followers.healsAfterBattle(outcome))) {
      await this.healParty();
      this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party });
    }
    if (pending?.trainerId.startsWith('CHALLENGE_')) await this.challenges.service.afterBattle();
    await this.dexNav.afterBattle(outcome?.kind ?? null);
    // El primero puede ser otro (se debilitó, evolucionó): el nuevo saldrá cuando el jugador ande.
    await this.followers.update();
    const early = pending?.earlyRival;
    if (early?.heals && outcome?.kind === 'lose') await this.healParty();
    if (this.ghostBattle) {
      // CB2_EndMarowakBattle: VAR_RESULT, si no se le ha vencido.
      this.ghostBattle = false;
      if (this.session.suspendedScript) this.session.suspendedScript = (await this.engineReady()).setResult(this.session.suspendedScript, outcome?.kind === 'win' ? 0 : 1);
    }
    const goesOn = (early?.heals === true && outcome?.kind === 'lose') || pending !== null && !pending.facility && outcome?.kind === 'lose' && featureOn(await this.gameConfig(), 'battle.noWhiteoutFlag', this.session.requirePlayer());
    if (outcome?.kind === 'lose' && !pending?.facility && !goesOn) {
      this.session.suspendedScript = null;
      await this.whiteOut(outcome.forfeited);
      return;
    }
    // Perder en la Colina: sin desmayo; se vuelve al piso y su ON_RESUME lo lleva a la entrada (frontier_get). En el
    // Frente, el script sigue y mira el resultado.
    if (outcome?.kind === 'lose' && !pending?.frontier && !goesOn) this.session.suspendedScript = null;
    if (pending) {
      // HandleRematchVarsOnBattleEnd: tras la revancha ya no la quiere.
      const rematch = (await this.gameConfig()).rematch;
      this.vsSeeker.afterBattle(this.session.suspendedScript?.triggeredBy ?? null);
      if (pending.rematchOf && rematch) this.session.player = clearRematchWant(this.session.requirePlayer(), rematch, pending.rematchOf);
      if ((outcome?.kind === 'win' || (early && goesOn)) && !pending.frontier) {
        this.session.player = this.session.requirePlayer().setFlag(trainerFlag(pending.trainerId));
        if (pending.secondTrainerId) this.session.player = this.session.requirePlayer().setFlag(trainerFlag(pending.secondTrainerId));
      }
      const run = this.session.suspendedScript;
      if (run) {
        const engine = await this.engineReady();
        // Combates del Frente: al volver, VAR_RESULT = gBattleOutcome (como al acabar cualquier combate en el original).
        this.session.suspendedScript = pending.frontier
          ? engine.patch(run, { temps: { VAR_RESULT: BATTLE_OUTCOME[outcome?.kind ?? ''] ?? 0 } })
          : engine.afterTrainerBattle(early ? engine.setResult(run, outcome?.kind === 'lose' ? 1 : 0) : run, pending.after);
      }
    }
    this.playMapMusic();
    // ON_RESUME del mapa al volver al campo (CB2_ReturnToField).
    const mapScripts = this.session.currentMap ? (await this.load()).mapScripts[this.session.currentMap.id] : undefined;
    if (mapScripts?.onResume) {
      const shownBefore = [...this.session.objects].filter(([, o]) => o.visible).map(([id]) => id);
      await this.execute(mapScripts.onResume, null, { silent: true });
      // Lo que quita (el legendario capturado) ya no se ve al volver.
      for (const id of shownBefore) if (!this.session.objects.get(id)?.visible) await this.presenter.setObjectVisible(id, false, null);
    }
    if (mapScripts?.onReturnToField) await this.execute(mapScripts.onReturnToField, null, { silent: false });
    const hadScript = this.session.suspendedScript !== null;
    await this.resume();
    // Sin script que seguir, los ON_FRAME que haya dejado listos el ON_RESUME (perder en la Colina Entrenador: a la
    // entrada).
    if (!hadScript) await this.checkFrameScripts();
  }

  /**
   * Tras cada paso: si un entrenador ve al jugador, aparece la "!", se acerca
   * hasta quedar al lado y empieza su script (trainer_see.c).
   */
  async checkTrainerSight(): Promise<boolean> {
    if (this.running || this.session.mode !== 'overworld' || this.session.suspendedScript) return false;
    const player = this.session.requirePlayer();
    const rules = await this.gameConfig();
    if (featureOn(rules, 'overworld.noTrainerSightFlag', player)) return false;
    const sightings = [...this.overworld.findSpottingTrainers(player, this.session.effectiveMap(), (id) => player.hasFlag(trainerFlag(id)))];
    for (const one of [...sightings]) if (await this.cannotSee(one.trainer)) sightings.splice(sightings.indexOf(one), 1);
    const usable = feature(rules, 'overworld.doublesWithOneMon') ? 2 : player.data.party.filter((m) => !m.isEgg && m.currentHp > 0).length;
    // Los de combate doble no se acercan si el jugador no tiene dos que puedan luchar: le toca al siguiente.
    let index = 0;
    let data = sightings[0] ? await this.trainerById(sightings[0].trainer.trainerId) : null;
    while (data?.doubleBattle && usable < 2) {
      index += 1;
      const next = sightings[index];
      data = next ? await this.trainerById(next.trainer.trainerId) : null;
    }
    const sighting = sightings[index];
    if (!sighting || !data) return false;
    // Dos entrenadores normales a la vez y el jugador con dos Pokémon que puedan luchar: combate doble contra los
    // dos (gNoOfApproachingTrainers == 2, BATTLE_TYPE_TWO_OPPONENTS).
    const second = sightings[index + 1];
    if (second && !data.doubleBattle && usable >= 2) {
      const dataB = await this.trainerById(second.trainer.trainerId);
      const battleA = sighting.trainer.scriptId ? await this.peekTrainerBattle(sighting.trainer.scriptId, sighting.trainer.localId) : null;
      const battleB = second.trainer.scriptId ? await this.peekTrainerBattle(second.trainer.scriptId, second.trainer.localId) : null;
      if (dataB && !dataB.doubleBattle && battleA && battleB) {
        await this.twoTrainersBattle([sighting, data, battleA], [second, dataB, battleB]);
        return true;
      }
    }
    await this.approach(sighting, data);
    if (sighting.trainer.scriptId) await this.run(sighting.trainer.scriptId, sighting.trainer.localId);
    return true;
  }

  /** ¿Dice el guion del entrenador, antes de nada, que ahora no puede ver al jugador (cant_see)? Se mira sin hacer nada de lo que pone. */
  private async cannotSee({ scriptId, localId }: TrainerSighting['trainer']): Promise<boolean> {
    const engine = await this.engineReady();
    if (!scriptId || !engine.has(scriptId)) return false;
    const step = engine.next(engine.start(scriptId, localId, this.session.scriptTemps), {
      player: this.session.requirePlayer(), sight: true, speciesName: (s: string) => this.speciesName(s), itemName: (i: string) => this.itemNames.get(i) ?? i, localIdOf: (n: string) => this.localIdOf(n),
    } as never);
    return step.effect?.kind === 'cannot_see';
  }

  /** De quién es lo que se dice (gSpeakerName): su nombre sale encima del cuadro hasta que se cierra. */
  private speaker: string | null = null;

  /** El recuadro del nombre, si no lo tapa la flag del juego (PrepareNamebox). */
  private speakerOption(config: GameConfig, name: string | null): { speaker?: string } {
    return name && !featureOn(config, 'nameBox.suppressFlag', this.session.requirePlayer()) ? { speaker: name } : {};
  }

  /** El nombre de un entrenador para el recuadro de quien habla, si está encendido. */
  private async trainerSpeaker(trainer: Trainer): Promise<{ speaker?: string }> {
    const config = await this.gameConfig();
    return feature(config, 'nameBox.trainers') ? this.speakerOption(config, trainer.name) : {};
  }

  /** ¿Va el Pokémon del jugador detrás de él, a la vista? */
  get followerVisible(): boolean {
    return this.followers.visible;
  }

  /** SetTrainerMovementType: desde que ve al jugador (o se le habla) se queda quieto mirando hacia él. */
  private stopTrainer(localId: number): void {
    const state = this.session.objects.get(localId);
    if (state) state.movement = null;
  }

  /**
   * MovementAction_RevealTrainer y TRSEE_REVEAL_*: un entrenador escondido sale. El enterrado, de un salto entre una nube de ceniza; el
   * que se tapa con un árbol o una roca, los tira.
   */
  async revealTrainer(localId: number, facing: Direction | null = null): Promise<void> {
    const state = this.session.objects.get(localId);
    if (!state || state.event.kind !== 'trainer') return;
    const direction = facing ?? this.directionTowardsPlayer(state);
    if (this.session.buriedObjects.delete(localId)) {
      state.revealed = true;
      this.setFacing(localId, direction);
      this.audio.playSound('se_m_dig');
      void this.presenter.playFieldEffect('ash_puff', { x: state.x, y: state.y }, 0);
      // JumpInPlaceBuriedTrainer: sale con el tercer fotograma de la nube.
      await this.presenter.moveObject('player', [{ kind: 'delay', frames: 12 }]);
      await this.presenter.setObjectVisible(localId, true, { ...state.event, at: { x: state.x, y: state.y }, facing: direction });
      await this.presenter.moveObject(localId, [{ kind: 'jump', direction, distance: 0 }]);
    } else if (state.event.disguise && !state.revealed) {
      state.revealed = true;
      await this.presenter.moveObject(localId, [{ kind: 'reveal' }]);
    }
  }

  /** El entrenador ve al jugador: "!", se acerca hasta quedar a su lado y el jugador se gira hacia él. */
  private async approach(sighting: TrainerSighting, data: Trainer): Promise<void> {
    const { trainer, distance, direction } = sighting;
    if (data.encounterMusic) this.audio.playMusic(data.encounterMusic);
    this.stopTrainer(trainer.localId);
    await this.presenter.moveObject(trainer.localId, [{ kind: 'emote', emote: 'exclamation' }]);
    await this.revealTrainer(trainer.localId, direction);
    const steps: MovementStep[] = Array.from({ length: distance - 1 }, () => ({ kind: 'walk', direction, speed: 'normal' }));
    if (steps.length > 0) {
      this.applySteps(trainer.localId, steps);
      await this.presenter.moveObject(trainer.localId, steps);
    }
    const facing = oppositeDirection(direction);
    this.setFacing('player', facing);
    await this.presenter.faceObject('player', facing);
  }

  /** El personaje que acompaña al jugador, si lucha a su lado. */
  async companion(): Promise<Trainer | null> {
    return this.battlePartner(await this.followers.battlePartner());
  }

  /** Un compañero de combate (PARTNER_*), o null. */
  private async battlePartner(id: string | null | undefined): Promise<Trainer | null> {
    const ready = this.readyOthers.find((one) => String(one.id) === id);
    if (ready) return ready;
    return id ? await this.repository.getBattlePartner?.(TrainerId(id)).catch(() => null) ?? null : null;
  }

  /** Un entrenador por su id: los de la Colina Entrenador se hacen al vuelo; los demás, de trainers.json. */
  private async trainerById(id: string): Promise<Trainer | null> {
    const config = await this.gameConfig();
    // El Ás de la instalación (CreateFrontierBrainPokemon).
    if (config.frontier && id === config.frontier.frontierBrainTrainer) {
      const { facility, symbols, streak } = this.frontier.brainContext(config.frontier);
      const built = await this.tower.brainTrainer(config.frontier, facility, symbols, streak);
      if (built) return built;
    }
    // Los rivales del Frente (frontier.json), con su equipo al azar del tamaño del modo.
    if (config.frontier && this.tower.opponents.includes(id)) {
      const built = await this.tower.trainer(config.frontier, id, this.towerPartySize(config.frontier));
      if (built) return built;
    }
    if (this.readyTrainer && id === String(this.readyTrainer.id)) return this.readyTrainer;
    const ready = this.readyOthers.find((one) => String(one.id) === id);
    if (ready) return ready;
    const hill = config.trainerHill;
    if (hill && this.trainerHill) {
      const built = await this.trainerHill.trainer(hill, id);
      if (built) return built;
    }
    const trainer = await this.repository.getTrainer(TrainerId(id)).catch(() => null);
    // El rival lleva el nombre que se le puso al empezar (BattleStringExpandPlaceholders).
    return trainer?.name === '{RIVAL}' ? { ...trainer, name: rivalNameOf(config, this.session.requirePlayer().data) } : trainer;
  }

  /** FillFrontierTrainerParty: 3 Pokémon en individuales (FRONTIER_PARTY_SIZE), 4 en dobles, 2 en múltiples. */
  private towerPartySize(frontier: NonNullable<GameConfig['frontier']>): number {
    const mode = this.session.requirePlayer().getVar(frontier.battleModeVar ?? 'VAR_FRONTIER_BATTLE_MODE');
    const modes = frontier.modes ?? {};
    const sizes = frontier.partySizes ?? { singles: 3, doubles: 4, multis: 2 };
    return mode === modes['doubles'] ? sizes.doubles : mode === modes['multis'] || mode === modes['linkMultis'] ? sizes.multis : sizes.singles;
  }

  /**
   * GenerateBattlePyramidFloorLayout + LoadBattlePyramidObjectEventTemplates: el piso de la Pirámide de este reto (los 16
   * cuadros, sus entrenadores y bolas, la paleta del piso y el radio de luz); al llegar por el warp (1, 1), el jugador
   * aparece en la entrada.
   */
  private async pyramidFloor(config: GameConfig, map: WorldMap): Promise<WorldMap> {
    const frontier = config.frontier;
    const pc = frontier?.pyramid;
    if (!frontier || !pc || !isFrontierPlace(frontier, map.id, 'pyramidFloor')) return map;
    await this.tower.frontierData();
    const squares: PyramidSquare[] = [];
    for (const name of pc.squares) {
      const sq = await this.repository.getMap(name as MapId).catch(() => null);
      if (sq) squares.push({ tiles: sq.data.tiles, metatileIds: sq.data.metatileIds ?? [], events: sq.data.events });
    }
    const built = this.pyramid.floor(frontier, squares);
    if (!built) return map;
    const base = map.data.metatileIds ?? [];
    const overrides = built.layout.metatileIds.flatMap((m, i) => (m !== base[i] ? [{ x: i % map.data.width, y: Math.floor(i / map.data.width), metatile: m, impassable: (built.layout.tiles[i]?.collision ?? 0) !== 0 }] : []));
    const floor = Math.min(6, this.frontier.state().battleNum);
    const player = this.session.requirePlayer();
    if (built.layout.start && player.position.x === 1 && player.position.y === 1) {
      this.session.player = player.moveTo(player.mapId, TilePosition.of(built.layout.start.x, built.layout.start.y), player.facing);
    }
    return new WorldMap({
      ...map.data,
      tiles: built.layout.tiles as never,
      metatileIds: built.layout.metatileIds,
      tiledAsset: map.data.tiledAsset.replace(/\.tmj$/, `__floor${floor}.tmj`),
      events: [...map.data.events.filter((e) => e.kind === 'sign' || e.kind === 'coord_trigger'), ...built.events],
      tileOverrides: overrides,
      lightRadius: this.pyramid.light(),
    } as never);
  }

  /** La Mochila de la Pirámide: dentro de la Pirámide sustituye a la mochila (y al salir vuelve la de verdad). */
  private async pyramidBag(config: GameConfig, map: WorldMap): Promise<void> {
    const frontier = config.frontier;
    if (!frontier?.pyramid) return;
    const inside = isFrontierPlace(frontier, map.id, 'pyramidFloor', 'pyramidTop');
    const player = this.session.requirePlayer();
    const pocketOf = async (id: string) => (await this.repository.getItem(ItemId(id)).catch(() => null))?.pocket ?? 'items';
    if (inside && !this.pyramid.bagSaved && this.frontier.state().challengeStatus !== (frontier.challengeStatus?.['lost'] ?? 4)) {
      let inv = Inventory.empty();
      for (const [id, qty] of this.pyramid.bag()) {
        const added = inv.add(await pocketOf(id), ItemId(id), qty);
        if (added.ok) inv = added.value;
      }
      const swapped = this.pyramid.swapInBag(player.data.inventory, () => inv.toJSON());
      if (swapped) this.session.player = this.session.requirePlayer().withInventory(Inventory.fromJSON(swapped));
    } else if (!inside && this.pyramid.bagSaved) {
      const back = this.pyramid.swapOutBag(player.data.inventory);
      if (back) this.session.player = this.session.requirePlayer().withInventory(Inventory.fromJSON(back));
    }
  }

  /**
   * El menú START de la Pirámide: DESCANSAR (gText_BattlePyramidConfirmRest: guarda en pausa —PausePyramidChallenge— y
   * vuelve al título) o RETIRARSE (gText_BattlePyramidConfirmRetire y BattlePyramid_Retire).
   */
  async pyramidMenu(action: 'rest' | 'retire'): Promise<void> {
    const config = await this.gameConfig();
    const frontier = config.frontier;
    if (!frontier?.pyramid) return;
    const labels = (await this.load()).labels;
    const raw = labels[action === 'rest' ? 'gText_BattlePyramidConfirmRest' : 'gText_BattlePyramidConfirmRetire'];
    const pages = formatScriptText(raw?.kind === 'text' ? raw.text : '', { playerName: this.session.requirePlayer().data.name, rivalName: '', strVars: [] });
    const yes = await this.presenter.showMessage(pages, { ask: 'yesno' });
    await this.presenter.closeMessage();
    if (yes !== true) return;
    if (action === 'retire') {
      await this.run('BattlePyramid_Retire');
      return;
    }
    const s = this.frontier.state();
    this.session.player = this.session.requirePlayer().with({ frontier: { ...s, challengeStatus: frontier.challengeStatus?.['paused'] ?? 2, challengePaused: true } });
    if (this.saveGame) await this.saveGame();
    await this.presenter.softReset?.();
  }

  /** ShouldDisableRandomEncounters. */
  private randomWildOff(config: GameConfig): boolean {
    return !feature(config, 'encounters.random') || featureOn(config, 'encounters.disabledFlag', this.session.requirePlayer());
  }

  /** TryTriggerOverworldWildEncounter: el salvaje a la vista con el que se ha chocado (o al que se ha hablado). */
  async meetWild(localId: number): Promise<void> {
    await this.dexNav.end();
    const script = (await this.gameConfig()).visibleWild?.script;
    if (!script || this.running || this.session.mode !== 'overworld' || this.session.suspendedScript) return;
    await this.run(script, localId);
  }

  /** CheckFeebasAtCoords: el que sale en esa casilla si es uno de los sitios de pesca raros (media de las veces). */
  private async rareFishing(at: TilePositionData): Promise<WildEncounter | null> {
    const rare = (await this.gameConfig()).rareFishing;
    const player = this.session.requirePlayer();
    if (!rare || String(player.mapId) !== rare.map || this.random.nextInt(100) >= rare.odds) return null;
    if (!rareFishingSpot(this.session.requireMap(), at, rare, player.data.trendyPhrases?.[0]?.rand ?? 0)) return null;
    const speciesId = SpeciesId(rare.species);
    const level = wildLevel(player, rare.minLevel, rare.maxLevel, this.random);
    return { method: 'fishing_super', slot: { speciesId, minLevel: rare.minLevel, maxLevel: rare.maxLevel, weight: 100 }, level };
  }

  /** Lo que un script hace con un salvaje a la vista. */
  private async visibleWildEffect(effect: Extract<ScriptEffect, { kind: 'visible_wild' }>, run: ScriptRun): Promise<{ run: ScriptRun; suspend?: boolean }> {
    const target = this.resolve(effect.target);
    if (typeof target !== 'number') return { run };
    if (effect.op === 'approach') {
      await this.visibleWild.approach(target);
      return { run };
    }
    const info = await this.visibleWild.take(target);
    if (!info) return { run };
    const species = await this.repository.getSpecies(SpeciesId(info.species));
    const encounter: WildEncounter = { method: this.session.requirePlayer().data.movementMode === 'surf' ? 'water' : 'land', slot: { speciesId: species.id, minLevel: info.level, maxLevel: info.level, weight: 100 }, level: info.level };
    const outbreak = info.category === 'outbreak' ? this.outbreak() : null;
    const opponent = info.mon ?? this.factory.create({
      species, level: info.level, moves: await this.repository.getAllMoves(), shiny: { forced: info.shiny },
      template: { speciesId: species.id, level: info.level, ...(species.genderRatio > 0 && species.genderRatio < 254 ? { gender: info.female ? 'female' as const : 'male' as const } : {}), ...(outbreak ? { moves: outbreak.moves as never } : {}) },
    }, this.random).toJSON();
    const roamer = typeof info.category === 'object';
    if (typeof info.category === 'object') this.session.roamerBattle = info.category.roamer;
    this.session.suspendedScript = run;
    const facility = /BattlePyramid|BattlePike/.test(String(this.session.currentMap?.id));
    const started = await this.startBattle(encounter, { canEscape: true, opponent, ...(roamer ? { roamer } : {}), ...(facility ? { facility } : {}), mayPair: info.category === 'wild' && !facility });
    if (!started) this.session.suspendedScript = null;
    return { run, suspend: started };
  }

  /** La salida de un piso de la Pirámide: pisarla lanza BattlePyramid_WarpToNextFloor. */
  async pyramidExitStep(): Promise<boolean> {
    const config = await this.gameConfig();
    const pc = config.frontier?.pyramid;
    const map = this.session.currentMap;
    if (!pc || !map || !isFrontierPlace((await this.gameConfig()).frontier, map.id, 'pyramidFloor')) return false;
    const p = this.session.requirePlayer().position;
    if ((map.data.metatileIds?.[p.y * map.data.width + p.x] ?? -1) !== pc.exitMetatile) return false;
    await this.run('BattlePyramid_WarpToNextFloor');
    return true;
  }

  /**
   * Un salvaje de la Pirámide al dar un paso por el piso: WildEncounterCheck con la tasa del piso (×16 sobre 2880) y el
   * hueco de ChooseWildMonIndex_Land, que da el salvaje de la lista de la ronda.
   */
  async pyramidEncounter(guaranteed = false): Promise<{ readonly encounter: never; readonly mon: PokemonData } | null> {
    const config = await this.gameConfig();
    const frontier = config.frontier;
    const pc = frontier?.pyramid;
    const map = this.session.currentMap;
    if (!frontier || !pc || !map || !isFrontierPlace(frontier, map.id, 'pyramidFloor')) return null;
    const floor = Math.min(pc.floorEncounters.length - 1, this.frontier.state().battleNum);
    const table = pc.floorEncounters[floor];
    if (!table || (!guaranteed && (this.randomWildOff(config) || this.random.nextInt(2880) >= table.rate * 16))) return null;
    const slot = table.slots[this.pyramid.landSlot()] ?? 0;
    const party = this.session.requirePlayer().data.party;
    const partyLevel = Math.max(0, ...party.filter((m) => !m.isEgg).map((m) => m.level));
    if (feature(config, 'pyramid.randomEncounters')) {
      const [all, moves] = await Promise.all([this.repository.getAllSpecies(), this.repository.getAllMoves()]);
      const r = this.pyramid.randomWildMon(frontier, slot, partyLevel, all.values(), this.random);
      if (r) {
        const { species, level, ivs } = r;
        // Los que sabría a ese nivel, con el del tema en el sitio de uno de ellos.
        const known = species.levelUpMoves.filter((m) => m.level <= level).map((m) => m.moveId).filter((m, i, list) => list.lastIndexOf(m) === i).slice(-4);
        if (r.move && !known.includes(r.move as MoveId)) known[known.length < 4 ? known.length : this.random.nextInt(4)] = r.move as MoveId;
        const mon = this.factory.create({
          species, level, moves,
          template: { speciesId: species.id, level, moves: known, ...(r.ability ? { abilityId: r.ability } : {}), ...(ivs !== null ? { ivs: { hp: ivs, attack: ivs, defense: ivs, speed: ivs, spAttack: ivs, spDefense: ivs } } : {}) },
        }, this.random).toJSON();
        return { encounter: { method: 'land', slot: { speciesId: species.id, minLevel: level, maxLevel: level }, level } as never, mon };
      }
    }
    const w = this.pyramid.wildMon(frontier, slot, partyLevel);
    if (!w) return null;
    const [species, moves] = await Promise.all([this.repository.getSpecies(SpeciesId(w.mon.species)), this.repository.getAllMoves()]);
    const ability = w.mon.abilityNum === 2 ? undefined : species.abilities[w.mon.abilityNum] ?? species.abilities[0];
    const iv = w.ivs;
    const mon = this.factory.create({
      species, level: w.level, moves,
      template: { speciesId: species.id, level: w.level, moves: w.mon.moves as MoveId[], ...(ability ? { abilityId: String(ability) } : {}), ...(iv !== null ? { ivs: { hp: iv, attack: iv, defense: iv, speed: iv, spAttack: iv, spDefense: iv } } : {}) },
    }, this.random).toJSON();
    const encounter = { method: 'land', slot: { speciesId: species.id, minLevel: w.level, maxLevel: w.level }, level: w.level } as never;
    return { encounter, mon };
  }

  /**
   * La sala de los salvajes del Pike (StandardWildEncounter con gBattlePikeWildMonHeaders): en cualquier casilla, su tasa,
   * la especie del hueco y TryGenerateBattlePikeWildMon (nivel según el equipo, habilidad y movimientos).
   */
  async pikeEncounter(guaranteed = false): Promise<{ readonly encounter: never; readonly mon: PokemonData } | null> {
    const frontier = (await this.gameConfig()).frontier;
    const pk = frontier?.pike;
    const map = this.session.currentMap;
    if (!frontier || !pk || !map || !isFrontierPlace(frontier, map.id, 'pikeWild')) return null;
    const table = pk.encounters[this.pike.wildHeader(frontier)];
    if (!table || (!guaranteed && (this.randomWildOff(await this.gameConfig()) || this.random.nextInt(2880) >= table.rate * 16))) return null;
    const slotSpecies = table.species[this.pyramid.landSlot()] ?? table.species[0] ?? '';
    // CanEncounterWildMon: con Vista Lince o Intimidación, la mitad de las veces no sale si es 5 niveles más bajo.
    const keen = (level: number): boolean => scaresAway(this.session.requirePlayer(), level, this.random);
    const w = this.pike.wildMon(frontier, slotSpecies, keen);
    if (!w) return null;
    const [species, moves] = await Promise.all([this.repository.getSpecies(SpeciesId(w.species)), this.repository.getAllMoves()]);
    const hasSecond = species.abilities.length > 1 && !!species.abilities[1];
    const ability = species.abilities[hasSecond ? this.random.nextInt(2) : 0] ?? species.abilities[0];
    const mon = this.factory.create({
      species, level: w.level, moves,
      template: { speciesId: species.id, level: w.level, moves: w.moves as MoveId[], ...(ability ? { abilityId: String(ability) } : {}) },
    }, this.random).toJSON();
    const encounter = { method: 'land', slot: { speciesId: species.id, minLevel: w.level, maxLevel: w.level }, level: w.level } as never;
    return { encounter, mon };
  }

  /** Los datos de la pantalla del cuadro del Domo (Task_ShowTourneyTree, DisplayTrainerInfoOnCard, DisplayMatchInfoOnCard). */
  private async domeView(frontier: NonNullable<GameConfig['frontier']>, mode: DomeTreeView['mode'], env: DomeEnv, brainMons: readonly { readonly speciesId: string; readonly moves: readonly string[]; readonly nature: string; readonly evs: Readonly<Record<string, number>> }[]): Promise<DomeTreeView> {
    const dc = frontier.dome;
    const t = this.dome.tournament();
    const empty: DomeTreeView = { mode, trainers: [], matches: [], lines: [], namePositions: [], pokeballCoords: [], opponent: -1 };
    if (!dc || !t) return empty;
    const round = this.frontier.state().battleNum;
    const notInteractive = mode === 'static';
    const allMoves = await this.repository.getAllMoves();
    const allSpecies = await this.repository.getAllSpecies();
    const rare = await this.domeRareMoves(allSpecies);
    const info = (id: string): DomeMoveInfo | undefined => {
      const m = allMoves.get(id as MoveId);
      if (!m) return undefined;
      return {
        effect: m.effect.kind, power: m.power, accuracy: m.accuracy, pp: m.pp, status: m.category === 'status',
        ...((m.effect.params as { nonVolatileStatus?: string } | undefined)?.nonVolatileStatus ? { nonVolatile: (m.effect.params as { nonVolatileStatus: string }).nonVolatileStatus } : {}),
        secondary: (m.secondaryEffects ?? []).map((e) => ({ kind: e.kind, chance: e.chance ?? null, self: (e.params as { self?: boolean } | undefined)?.self === true, ...(e.params ? { params: e.params as Record<string, unknown> } : {}) })),
        traits: m.traits ?? [], target: String(m.target), machine: this.tmMoveIds.has(id), rare: rare.has(id),
      };
    };
    const lines: number[][] = [];
    const brainTrainer = frontier.frontierBrainTrainer ? await this.repository.getTrainer(TrainerId(frontier.frontierBrainTrainer)).catch(() => null) : null;
    const trainers: DomeTreeTrainer[] = [];
    for (let i = 0; i < t.trainers.length; i++) {
      const tr = t.trainers[i]!;
      if (tr.eliminated) {
        if (tr.eliminatedAt !== 0) lines.push(...(dc.lineSections[i]?.[tr.eliminatedAt - 1] ?? []).map((x) => [...x]));
      } else if (notInteractive ? round !== 1 : round !== 0) {
        const r = notInteractive ? round - 2 : mode === 'previous' ? round : round - 1;
        if (r >= 0) lines.push(...(dc.lineSections[i]?.[r] ?? []).map((x) => [...x]));
      }
      const shownRound = mode === 'previous' ? round : round - 1;
      const out = tr.eliminated && (notInteractive ? tr.eliminatedAt < round - 1 : tr.eliminatedAt <= shownRound);
      const mons = await this.dome.monsOf(i, brainMons);
      const name = await this.dome.nameOf(frontier, i);
      const data = tr.id !== 'player' && tr.id !== 'brain' ? await this.tower.trainerData(tr.id) : null;
      const cls = tr.id === 'player' ? dc.playerClass ?? '' : tr.id === 'brain' ? brainTrainer?.trainerClass ?? '' : data?.trainerClass ?? '';
      // Las estadísticas: los EV y la naturaleza de cada uno (del jugador, del Ás o de su ficha del Frente).
      const roster = (await this.tower.frontierData())?.rosters['frontier'];
      const statMons = tr.id === 'player' ? (t.playerMons ?? []).map((m) => ({ evs: m.evs, nature: m.nature }))
        : tr.id === 'brain' ? brainMons.map((m) => ({ evs: [m.evs['hp'] ?? 0, m.evs['attack'] ?? 0, m.evs['defense'] ?? 0, m.evs['speed'] ?? 0, m.evs['spAttack'] ?? 0, m.evs['spDefense'] ?? 0], nature: m.nature }))
          : tr.mons.map((k) => roster?.mons[k]).filter((m): m is FrontierMonData => !!m).map((m) => ({ evs: [m.evs['hp'] ?? 0, m.evs['attack'] ?? 0, m.evs['defense'] ?? 0, m.evs['speed'] ?? 0, m.evs['spAttack'] ?? 0, m.evs['spDefense'] ?? 0], nature: m.nature }));
      const mods = statMons.map((m) => {
        const eff = natureEffect(m.nature as never);
        return ['hp', 'attack', 'defense', 'speed', 'spAttack', 'spDefense'].map((s) => (eff.increased === eff.decreased ? 100 : s === eff.increased ? 110 : s === eff.decreased ? 90 : 100));
      });
      trainers.push({
        name, title: cls ? `${cls} ${name}` : name,
        sprite: tr.id === 'player' ? null : tr.id === 'brain' ? brainTrainer?.sprite ?? null : data?.sprite ?? null,
        species: mons.species, player: tr.id === 'player', out,
        potential: `dome.potential.${tr.id === 'brain' ? 16 : i}`,
        style: `dome.style.${battleStyle(dc, partyMovePoints(mons.moves, info))}`,
        stats: `dome.stats.${statsText(dc, statMons.map((m) => m.evs), mods)}`,
      });
    }
    const matches: DomeTreeMatch[] = [];
    for (let m = 0; m < 15; m++) {
      const res = matchResult(dc, t, m);
      const pair = matchTrainers(dc, t.trainers, m);
      const winnerName = res.winner >= 0 ? trainers[res.winner]?.name ?? '' : '';
      const moveId = res.loser >= 0 ? t.winningMoves[res.loser] ?? '' : '';
      matches.push({ title: `dome.match.${m}`, result: `dome.win.${res.text}`, vars: { STR_VAR_1: winnerName, STR_VAR_2: moveId ? allMoves.get(moveId as MoveId)?.name ?? moveId : '' }, trainers: pair });
    }
    void env;
    const reveal = notInteractive
      ? {
        revealOut: t.trainers.map((x, i) => (x.eliminated && x.eliminatedAt === round - 1 ? i : -1)).filter((i) => i >= 0),
        revealLines: t.trainers.flatMap((x, i) => (!x.eliminated && round >= 1 ? (dc.lineSections[i]?.[round - 1] ?? []).map((l) => [...l]) : [])),
      }
      : {};
    return { mode, trainers, matches, lines, namePositions: dc.namePositions, pokeballCoords: dc.pokeballCoords, opponent: this.dome.opponentIndex(frontier), ...reveal };
  }

  /** IsDomeRareMove: los movimientos que aprende por nivel menos del 5 % de las especies. */
  private rareCache: Promise<Set<string>> | null = null;
  /** Los movimientos raros que cuentan al juzgar a los del Domo. */
  private domeRareMoves(all: ReadonlyMap<SpeciesId, Species>): Promise<Set<string>> {
    this.rareCache ??= Promise.resolve().then(() => {
      const count = new Map<string, number>();
      for (const sp of all.values()) for (const id of new Set(sp.levelUpMoves.map((l) => String(l.moveId)))) count.set(id, (count.get(id) ?? 0) + 1);
      const limit = Math.floor(all.size / 20);
      return new Set([...count.entries()].filter(([, n]) => n < limit).map(([id]) => id));
    });
    return this.rareCache;
  }

  /** Un special acaba de dejar un mensaje abierto (ShowFieldMessage). */
  private specialOpenedMessage = false;

  /** Lo que el Domo necesita de movimientos, especies y tipos (cargado una vez). */
  private domeEnvCache: Promise<DomeEnv> | null = null;
  /** Lo que el Domo necesita para simular sus combates: movimientos, especies y tipos. */
  private domeEnv(): Promise<DomeEnv> {
    this.domeEnvCache ??= (async () => {
      const [moves, species, chart] = await Promise.all([this.repository.getAllMoves(), this.repository.getAllSpecies(), this.repository.getTypeChart()]);
      const sp = (id: string) => species.get(SpeciesId(id));
      return {
        roll: (n: number) => this.random.nextInt(Math.max(1, n)),
        moveType: (m: string) => String(moves.get(m as MoveId)?.type ?? 'normal'),
        movePower: (m: string) => moves.get(m as MoveId)?.power ?? 0,
        moveIsStatus: (m: string) => (moves.get(m as MoveId)?.category ?? 'status') === 'status',
        moveExplosion: (m: string) => (moves.get(m as MoveId)?.traits ?? []).includes('explosion'),
        speciesTypes: (s: string) => (sp(s)?.types ?? []).map(String),
        speciesAbility: (s: string, slot: number) => String(sp(s)?.abilities[slot] ?? sp(s)?.abilities[0] ?? ''),
        baseStatTotal: (s: string) => { const b = sp(s)?.baseStats; return b ? b.hp + b.attack + b.defense + b.speed + b.spAttack + b.spDefense : 0; },
        typeModifier: (a: string, d: string) => chart.multiplier(a as never, d as never),
      };
    })();
    return this.domeEnvCache;
  }

  /** Los estilos (GetMoveBattleStyle) de los cuatro movimientos de una ficha del roster de ahora. */
  private async factoryStyles(frontier: NonNullable<GameConfig['frontier']>, key: string): Promise<number[]> {
    const mon = (await this.factoryRentals.roster(frontier))[key];
    if (!mon) return [];
    const all = await this.repository.getAllMoves();
    return FactoryService.stylesOf(frontier, mon.moves.map((id) => {
      const m = all.get(id as MoveId);
      const self = (kind: string) => (m?.secondaryEffects ?? []).some((e) => e.kind === kind && (e.params as { self?: boolean } | undefined)?.self === true);
      return {
        effect: m?.effect.kind ?? '',
        accuracy: m?.accuracy ?? 0,
        recoil: Number((m?.effect.params as { recoilPercentage?: number } | undefined)?.recoilPercentage ?? 0),
        recharge: self('recharge'),
        selfStatDrop: self('stat_minus'),
        status: m?.effect.kind === 'non_volatile_status',
        explosion: (m?.traits ?? []).includes('explosion'),
      };
    }));
  }

  /** CreateRentalMon / CreateFacilityMon: un Pokémon de alquiler con su ficha, nivel, IV y habilidad. */
  private async buildRental(mon: FrontierMonData, level: number, iv: number, abilityId?: string): Promise<PokemonData> {
    const [species, moves] = await Promise.all([this.repository.getSpecies(SpeciesId(mon.speciesId)), this.repository.getAllMoves()]);
    const player = this.session.requirePlayer();
    // MOVE_RETURN pasa a MOVE_FRUSTRATION y, con Frustración, amistad 0 (si no, la máxima).
    const moveIds = mon.moves.map((m) => (m === 'return' ? 'frustration' : m));
    const created = this.factory.create({
      species, level, moves, originalTrainer: { name: player.data.name, id: player.data.trainerId ?? 0 },
      template: {
        speciesId: species.id, level, ...(mon.heldItemId ? { heldItemId: mon.heldItemId as ItemId } : {}),
        ...(abilityId ? { abilityId } : {}), nature: mon.nature as never,
        ivs: { hp: iv, attack: iv, defense: iv, spAttack: iv, spDefense: iv, speed: iv }, evs: mon.evs, moves: moveIds as MoveId[],
      },
    }, this.random).toJSON();
    return { ...created, ...(mon.heldItemId ? { heldItemId: mon.heldItemId as ItemId } : {}), friendship: moveIds.includes('frustration') ? 0 : 255 };
  }

  /** Lo que pide la Fábrica al runner: sus pantallas, crear el equipo o devolver los objetos. */
  private async afterFactory(engine: ScriptEngine, run: ScriptRun, frontier: NonNullable<GameConfig['frontier']>, out: FactoryCallResult, silent: boolean): Promise<ScriptRun> {
    const service = this.factoryRentals;
    const level = service.level(frontier);
    const roster = await service.roster(frontier);
    const build = async (r: { readonly key: string; readonly iv: number; readonly abilityId?: string }) => {
      const mon = roster[r.key];
      return mon ? this.buildRental(mon, level, r.iv, r.abilityId) : null;
    };
    const built = async (list: readonly { readonly key: string; readonly iv: number; readonly abilityId?: string }[]) =>
      (await Promise.all(list.map(build))).filter((m): m is PokemonData => !!m);
    if (out.screen === 'select') {
      // DoBattleFactorySelectScreen: elegir tres de los seis (en orden).
      const mons = await built(service.rentals());
      const order = !silent && this.presenter.factorySelect ? await this.presenter.factorySelect(mons) : [0, 1, 2];
      service.chooseRentals(order, mons);
      this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party });
      // CB2_ReturnToFieldContinueScript: el campo vuelve desde negro.
      if (!silent) await this.ensureVisible();
      return engine.patch(run, {});
    }
    if (out.screen === 'swap') {
      // DoBattleFactorySwapScreen: VAR_RESULT = TRUE si se queda con los suyos.
      const rentals = service.rentals();
      const enemies = await built(rentals.slice(3, 6));
      const party = this.session.requirePlayer().data.party;
      const choice = !silent && this.presenter.factorySwap ? await this.presenter.factorySwap(party, enemies) : null;
      const enemy = choice ? enemies[choice.enemy] : undefined;
      if (choice && enemy) {
        service.swap(choice.player, choice.enemy, enemy);
        this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party });
      }
      if (!silent) await this.ensureVisible();
      return engine.patch(run, { temps: { VAR_RESULT: choice && enemy ? 0 : 1 } });
    }
    if (out.buildParty) {
      // SetPlayerAndOpponentParties: el equipo de alquiler, en blanco (PS, PP y estado).
      const party = await built(service.rentals().slice(0, 3));
      this.session.player = this.session.requirePlayer().with({ party });
      service.setFixedParty(frontier);
    }
    if (out.restoreItems) {
      // RestorePlayerPartyHeldItems.
      const rentals = service.rentals();
      const party = this.session.requirePlayer().data.party.map((m, i) => {
        const item = roster[rentals[i]?.key ?? '']?.heldItemId;
        return { ...m, heldItemId: (item ?? null) as ItemId };
      });
      this.session.player = this.session.requirePlayer().with({ party });
    }
    if (out.dynamicWarpHere) {
      const player = this.session.requirePlayer();
      this.session.player = player.with({ dynamicWarp: { mapConstant: String(player.mapId), warpId: null, x: player.position.x, y: player.position.y } });
    }
    if (out.save && !silent && this.saveGame) {
      const now = this.session.requirePlayer();
      const warp = now.data.dynamicWarp;
      const full = this.frontier.state().savedParty;
      let saved = full ? now.with({ party: full }) : now;
      if (warp && warp.x !== null && warp.y !== null) saved = saved.moveTo(warp.mapConstant as MapId, TilePosition.of(warp.x, warp.y), 'up');
      this.session.player = saved;
      try {
        await this.saveGame();
      } finally {
        this.session.player = now;
      }
    }
    return engine.patch(run, { ...(out.temps ? { temps: out.temps } : {}), ...(out.strVars ? { strVars: out.strVars } : {}) });
  }

  /**
   * DoFacilityTrainerBattle (battle_frontier.c): el combate con el rival de ahora de la instalación (sin presentación:
   * la dice el script antes); en dobles, combate doble. Su frase al perder es su speechLose.
   */
  private async frontierBattle(facility: number): Promise<Extract<ScriptEffect, { kind: 'trainer_battle' }> | null> {
    const frontier = (await this.gameConfig()).frontier;
    const id = this.tower.opponents[0];
    if (!frontier || !id) return null;
    const data = await this.tower.trainerData(id);
    // Contra el Ás, su frase de gFrontierBrainInfo (y los PB de más al ganar, IsTrainerFrontierBrain).
    const brain = id === frontier.frontierBrainTrainer;
    this.frontier.lastWasBrain = brain;
    const defeat = brain ? (await this.trainerById(id))?.defeatText ?? '' : data ? await this.tower.speech(data.speech.lose) : '';
    const mode = this.session.requirePlayer().getVar(frontier.battleModeVar ?? 'VAR_FRONTIER_BATTLE_MODE');
    const fmt = (text: string) => (text ? formatScriptText(text, { playerName: this.session.requirePlayer().data.name, rivalName: '', strVars: [] }) : null);
    // Múltiples (FRONTIER_MODE_MULTIS): los dos rivales y el compañero de la consola.
    const pikeDouble = facility === frontier.facilityIds?.['pikeDouble'];
    const idB = mode === frontier.modes?.['multis'] || pikeDouble ? this.tower.opponents[1] : undefined;
    const dataB = idB ? await this.tower.trainerData(idB) : null;
    const palace = facility === frontier.facilityIds?.['palace'];
    const arena = facility === frontier.facilityIds?.['arena'];
    return {
      kind: 'trainer_battle', trainer: id, intro: null, defeat: fmt(defeat),
      after: { kind: 'continue' }, facePlayer: false, facility: true, frontier: true,
      transition: facility === frontier.facilityIds?.['dome'] ? 'dome' : 'frontier',
      ...(palace ? { palace: true } : {}),
      ...(arena ? { arena: true } : {}),
      ...(mode === frontier.modes?.['doubles'] ? { double: true } : {}),
      ...(idB ? { trainerB: idB, defeatB: fmt(dataB ? await this.tower.speech(dataB.speech.lose) : ''), ...(pikeDouble ? {} : { partner: TOWER_PARTNER }), double: true } : {}),
    };
  }

  /** Guarda sin preguntar. A mitad de un reto, con el equipo de siempre y en el vestíbulo, que es donde se despierta; lo que se está jugando no cambia. */
  private async saveRest(): Promise<void> {
    const now = this.session.requirePlayer();
    const { frontier, dynamicWarp: warp } = now.data;
    // Fuera de las salas se guarda tal cual.
    if (!frontier?.savedParty) return void await this.saveGame?.();
    let saved = now.with({ party: frontier.savedParty, frontier: { ...frontier, savedParty: null } });
    if (warp && warp.x !== null && warp.y !== null) saved = saved.moveTo(warp.mapConstant as MapId, TilePosition.of(warp.x, warp.y), 'up');
    this.session.player = saved;
    try {
      await this.saveGame?.();
    } finally {
      this.session.player = now;
    }
  }

  /** `mon`: una consulta o un cambio sobre los Pokémon del jugador, y lo que deja en la variable y en los textos. */
  private async monOrder(effect: Extract<ScriptEffect, { kind: 'mon_order' }>, run: ScriptRun, pendingMoves: Promise<void>[], messageOpen: boolean, opts: { silent: boolean }): Promise<{ run: ScriptRun; pendingMoves: Promise<void>[]; messageOpen: boolean }> {
    // Las que abren una pantalla esperan a que nadie se mueva y cierran el mensaje.
    const screen = !opts.silent && MON_SCREENS.has(effect.name);
    if (screen) {
      await Promise.all(pendingMoves);
      if (messageOpen) await this.presenter.closeMessage();
    }
    const after = { pendingMoves: screen ? [] : pendingMoves, messageOpen: messageOpen && !screen };
    const out = await this.monOrders.run(effect.name, effect.args, opts.silent);
    if (!out) {
      this.events.publish({ type: 'script.unsupported', op: 'mon', detail: effect.name });
      return { run, ...after };
    }
    const stored = this.storeVar(run, effect.resultVar, out.value);
    return { run: out.strVars ? (await this.engineReady()).patch(stored, { strVars: out.strVars }) : stored, ...after };
  }

  /** Una función de las competiciones de Pokémon: sus pantallas y lo que deja en la variable y en los textos. */
  private async athleticsCall(effect: Extract<ScriptEffect, { kind: 'athletics' }>, run: ScriptRun, pendingMoves: Promise<void>[], messageOpen: boolean, opts: { silent: boolean }): Promise<{ run: ScriptRun; pendingMoves: Promise<void>[]; messageOpen: boolean }> {
    // Quien se estuviera moviendo, acaba antes de que cambie la pantalla.
    await Promise.all(pendingMoves);
    const out = await this.athletics.run(effect.name, effect.args, opts.silent);
    if (!out) {
      this.events.publish({ type: 'script.unsupported', op: 'athletics', detail: effect.name });
      return { run, pendingMoves: [], messageOpen };
    }
    // Lo que deja: el número en su variable, y los nombres en los textos.
    let next = run;
    if (out.strVars) next = (await this.engineReady()).patch(next, { strVars: out.strVars });
    if (effect.resultVar && out.value !== undefined) next = await this.storeVar(next, effect.resultVar, out.value);
    return { run: next, pendingMoves: [], messageOpen };
  }

  /** Una función de los retos: sus pantallas, su combate o lo que deja en la variable. */
  private async challengeCall(effect: Extract<ScriptEffect, { kind: 'challenge' }>, run: ScriptRun, pendingMoves: Promise<void>[], messageOpen: boolean, opts: { silent: boolean }): Promise<{ run: ScriptRun; pendingMoves: Promise<void>[]; messageOpen: boolean; suspend?: boolean }> {
    const same = { run, pendingMoves, messageOpen };
    const out = await this.challenges.flow.run(effect.name, effect.args, opts.silent);
    if (!out) {
      this.events.publish({ type: 'script.unsupported', op: 'challenge', detail: effect.name });
      return same;
    }
    const { battle } = out;
    if (battle) {
      // Los rivales y el aliado ya están hechos: `trainerById` y `battlePartner` los encuentran por su nombre.
      this.readyTrainer = battle.trainer;
      this.readyOthers = [battle.second, battle.partner].flatMap((one) => one ?? []);
      return this.perform({
        kind: 'trainer_battle', trainer: String(battle.trainer.id), intro: null, defeat: this.defeatPages(battle.trainer), after: { kind: 'continue' }, facePlayer: false, facility: true, frontier: true, transition: 'frontier',
        ...(battle.double ? { double: true } : {}), ...(battle.weather ? { weather: battle.weather } : {}),
        ...(battle.second ? { trainerB: String(battle.second.id), defeatB: this.defeatPages(battle.second) } : {}), ...(battle.partner ? { partner: String(battle.partner.id) } : {}),
      }, run, pendingMoves, messageOpen, opts);
    }
    if (out.line !== undefined && !opts.silent) {
      // Lo que dice el rival: el cuadro queda abierto, y el guion lo cierra.
      await Promise.all(pendingMoves);
      await this.presenter.showMessage(this.pagesOf(out.line), { ask: 'none', waitForButton: false });
      return { run, pendingMoves: [], messageOpen: true };
    }
    const engine = await this.engineReady();
    return { ...same, run: engine.patch(this.storeVar(run, effect.resultVar, out.value), out.strVars ? { strVars: out.strVars } : {}) };
  }

  /** Deja un número en una variable, de las que se guardan o de las del guion. */
  private storeVar(run: ScriptRun, name: string | null, value: number | undefined): ScriptRun {
    if (!name || value === undefined) return run;
    if (isTempVar(name)) return { ...run, temps: { ...run.temps, [name]: value } };
    this.session.player = this.session.requirePlayer().setVar(name, value);
    return run;
  }

  /** Un texto de los datos, en páginas. */
  private pagesOf(line: string): string[] {
    return [...formatScriptText(line, { playerName: this.session.requirePlayer().data.name, rivalName: '', strVars: [] })];
  }

  /** Lo que dice un rival de los retos al perder. */
  private defeatPages(trainer: Trainer): string[] | null {
    return trainer.defeatText ? this.pagesOf(trainer.defeatText) : null;
  }

  /** CallTrainerTowerFunc: la función de VAR_0x8004; el combate deja el guion esperando y luego VAR_RESULT dice cómo acabó. */
  private async towerCall(config: NonNullable<GameConfig['trainerTower']>, run: ScriptRun, pendingMoves: Promise<void>[], messageOpen: boolean, opts: { silent: boolean }): Promise<{ run: ScriptRun; pendingMoves: Promise<void>[]; messageOpen: boolean; suspend?: boolean }> {
    const tower = this.trainerTower!;
    const value = (name: string): number => run.temps[name] ?? this.session.requirePlayer().getVar(name);
    const engine = await this.engineReady();
    const same = { run, pendingMoves, messageOpen };
    if (value('VAR_0x8004') === config.functions['givePrize']) {
      // GiveChallengePrize: 2, ya se dio; 1, no cabe; 0, dado.
      const prize = await tower.prize();
      if (!prize) return { ...same, run: engine.setResult(run, 2) };
      if (this.session.requirePlayer().inventory.quantityOf(prize as ItemId) >= MAX_STACK) return { ...same, run: engine.setResult(run, 1) };
      await this.addItem(prize, 1);
      await tower.prizeGiven();
      return { ...same, run: engine.patch(run, { temps: { VAR_RESULT: 0 }, strVars: { 1: this.itemNames.get(prize) ?? prize.toUpperCase() } }) };
    }
    const out = await tower.call(config, value);
    if (out.music) this.audio.playMusic(out.music);
    if (out.layout) await this.perform({ kind: 'map_layout', layout: out.layout }, run, pendingMoves, messageOpen, opts);
    if (out.battle) {
      this.readyTrainer = out.battle.trainer;
      return this.perform({ kind: 'trainer_battle', trainer: String(out.battle.trainer.id), intro: null, defeat: out.battle.defeat, after: { kind: 'continue' }, facePlayer: false, facility: true, frontier: true, transition: 'hill', ...(out.battle.trainer.doubleBattle ? { double: true } : {}) }, run, pendingMoves, messageOpen, opts);
    }
    return { ...same, run: engine.patch(run, { ...(out.result !== undefined ? { temps: { VAR_RESULT: out.result } } : {}), ...(out.strVars ? { strVars: out.strVars } : {}) }) };
  }

  /** El combate de instalación del objeto (la Colina): su presentación y su frase al perder, sin repetirse. */
  private async facilityBattle(localId: number): Promise<Extract<ScriptEffect, { kind: 'trainer_battle' }> | null> {
    // Pirámide Batalla: el entrenador del Frente de ese puesto (trainerIds[localId − 1]), con sus frases de Easy Chat.
    if (isFrontierPlace((await this.gameConfig()).frontier, this.session.currentMap?.id, 'pyramidFloor')) {
      const tid = this.session.objects.get(localId)?.event.kind === 'trainer' ? (this.session.objects.get(localId)?.event as { trainerId?: string }).trainerId ?? '' : '';
      if (!tid) return null;
      const data = await this.tower.trainerData(tid);
      this.tower.opponents = [tid];
      this.tower.fixedParty = null;
      const intro = data ? await this.tower.speech(data.speech.before) : '';
      const defeat = data ? await this.tower.speech(data.speech.lose) : '';
      const fmt = (t: string) => (t ? formatScriptText(t, { playerName: this.session.requirePlayer().data.name, rivalName: '', strVars: [] }) : null);
      return { kind: 'trainer_battle', trainer: tid, intro: fmt(intro), defeat: fmt(defeat), after: { kind: 'continue' }, facePlayer: true, facility: true, transition: 'pyramid', frontier: true, pyramidLocalId: localId } as never;
    }
    // Solo en los pisos de la Colina: en los demás mapas, cada entrenador lleva su script.
    const hill = (await this.gameConfig()).trainerHill;
    if (!hill || !this.trainerHill || this.trainerHill.floorOf(hill, String(this.session.currentMap?.id ?? '')) < 0) return null;
    const id = this.trainerHill.trainerIdOf(localId);
    if (!id) return null;
    const intro = await this.trainerHill.speech(id, 'before');
    const defeat = await this.trainerHill.speech(id, 'lose');
    return { kind: 'trainer_battle', trainer: id, intro: intro.length ? intro : null, defeat: defeat.length ? defeat : null, after: { kind: 'end' }, facePlayer: true, facility: true, transition: 'hill' };
  }

  /** El trainerbattle con el que empieza el script del entrenador (sin ejecutar nada), o null si no empieza así. */
  private async peekTrainerBattle(label: string, triggeredBy: number): Promise<Extract<ScriptEffect, { kind: 'trainer_battle' }> | null> {
    const facility = await this.facilityBattle(triggeredBy);
    if (facility) return facility;
    const engine = await this.engineReady();
    if (!engine.has(label)) return null;
    const step = engine.next(engine.start(label, triggeredBy, this.session.scriptTemps), {
      player: this.session.requirePlayer(),
      speciesName: (s: string) => this.speciesName(s),
      itemName: (i: string) => this.itemNames.get(i) ?? i,
      localIdOf: (n: string) => this.localIdOf(n),
    } as never);
    return step.effect?.kind === 'trainer_battle' && !step.effect.double ? step.effect : null;
  }

  /** Los dos se acercan y hablan, uno detrás de otro, y empieza el combate contra los dos. */
  private async twoTrainersBattle(...pairs: [TrainerSighting, Trainer, Extract<ScriptEffect, { kind: 'trainer_battle' }>][]): Promise<void> {
    const [first, second] = pairs;
    if (!first || !second) return;
    this.running = true;
    try {
      for (const [sighting, data, battle] of pairs) {
        await this.approach(sighting, data);
        if (battle.intro) {
          const { speechColors } = await this.gameConfig();
          if (speechColors) this.setSpeechInk(speechInk(speechColors, undefined, this.graphicsOf(sighting.trainer.localId)));
          await this.presenter.showMessage(battle.intro, { ask: 'none', ...(await this.trainerSpeaker(data)) });
          await this.presenter.closeMessage();
        }
      }
    } finally {
      this.running = false;
    }
    const withDefeat = (data: Trainer, battle: Extract<ScriptEffect, { kind: 'trainer_battle' }>): Trainer => ({ ...data, defeatText: battle.defeat ? battle.defeat.join('\n') : null });
    this.session.pendingTrainerBattle = {
      trainerId: first[0].trainer.trainerId, after: { kind: 'end' }, secondTrainerId: second[0].trainer.trainerId,
      ...(first[2].facility ? { facility: true } : {}),
      ...(first[2].transition ? { transition: first[2].transition } : {}),
    };
    const started = await this.startTrainerBattle(withDefeat(first[1], first[2]), withDefeat(second[1], second[2]), first[2].facility ? null : await this.battlePartner(await this.followers.battlePartner()));
    if (!started) this.session.pendingTrainerBattle = null;
  }

  /**
   * La ventana de una lista de ShowScrollableMultichoice y lo que la acompaña (las descripciones del servicio de canje en
   * el cuadro de texto con el icono del objeto o adorno; las de los tutores, en su ventana).
   */
  private async scrollMenuSettings(menu: number, options: readonly string[]): Promise<{
    window?: { left: number; top: number; width: number; height: number }; visible?: number; descriptions?: string[];
    icons?: (string | null)[]; descriptionWindow?: { left: number; top: number; width: number; height: number };
  }> {
    const config = await this.gameConfig();
    const layout = config.specials.scrollableLayouts?.[String(menu)];
    const preview = config.specials.scrollablePreviews?.[String(menu)];
    const out: Awaited<ReturnType<ScriptRunner['scrollMenuSettings']>> = {};
    if (layout) {
      out.window = { left: layout.left, top: layout.top, width: layout.width, height: layout.height };
      out.visible = layout.visible;
    }
    if (preview) {
      const labels = (await this.load()).labels;
      const player = this.session.requirePlayer().data;
      const names = { playerName: player.name, rivalName: rivalNameOf(await this.gameConfig(), player) };
      out.descriptions = preview.descriptions.map((label, i) => {
        const raw = labels[label];
        if (raw?.kind !== 'text') return options[i] ?? '';
        return formatScriptText(raw.text, { ...names, strVars: [] }).join('\n');
      });
      if (preview.window) out.descriptionWindow = preview.window;
      if (preview.icons) {
        const decorations = this.decorations?.decorations ?? [];
        out.icons = await Promise.all(preview.icons.map(async (icon) => {
          if (icon?.decor) return decorations.find((d) => d.id === icon.decor)?.icon ?? null;
          if (icon?.item) return (await this.repository.getItem(icon.item as ItemId).catch(() => null))?.icon ?? null;
          // ITEM_LIST_END: el icono de volver (ShowFrontierExchangeCornerItemIcon con ITEM_LIST_END).
          return 'items/return_to_field_arrow.png';
        }));
      }
    }
    return out;
  }

  /** Lo que necesita el aprendiz de los datos (aprendizaje, MT, nombres, frases). */
  private async apprenticeHelpers(): Promise<ApprenticeHelpers> {
    const [species, moves] = await Promise.all([this.repository.getAllSpecies(), this.repository.getAllMoves()]);
    const items = await this.repository.getAllItems().catch(() => new Map());
    // GetTMHMMoveId(1…NUM_ALL_MACHINES): los movimientos de las MT y MO por el orden de sus objetos.
    const machines = [...items.values()]
      .filter((i) => (i as Item).effect?.kind === 'teach_move')
      .sort((a, b) => ((this.data?.constants?.[`ITEM_${String((a as Item).id).toUpperCase()}`] ?? 0) - (this.data?.constants?.[`ITEM_${String((b as Item).id).toUpperCase()}`] ?? 0)))
      .map((i) => String(((i as Item).effect as { moveId: string }).moveId));
    return {
      levelUp: (sp) => (species.get(sp as never)?.levelUpMoves ?? []).map((l) => ({ level: l.level, move: String(l.moveId) })),
      canLearn: (sp, mv) => (species.get(sp as never)?.teachableMoves ?? []).some((m) => String(m) === mv),
      machines,
      validMove: (mv) => (moves.get(mv as MoveId) as { traits?: readonly string[] } | undefined)?.traits?.includes('validApprenticeMove') ?? false,
      speciesName: (sp) => this.speciesName(sp),
      moveName: (mv) => (moves.get(mv as MoveId) as { name?: string } | undefined)?.name ?? '',
      itemName: (it) => this.itemNames.get(it) ?? it.toUpperCase(),
      speech: (words) => this.tower.speech(words),
      text: (key) => text(key),
    };
  }

  /** FACILITY_CLASS_* → gráfico (gTowerMale/FemaleFacilityClasses), de las fichas de los aprendices de frontier.json. */
  private async frontierFacilityClassGfx(): Promise<Map<string, number>> {
    const data = await this.tower.frontierData();
    return new Map((data?.rosters['apprentices']?.trainers ?? []).map((t) => [t.facilityClass ?? '', t.graphicsNum]));
  }

  /**
   * Los aprendices guardados como rivales de la Torre: en individuales, si su racha es la de sus preguntas
   * (sApprenticeChallengeThreshold) y su modo de nivel; su ficha, su presentación y CreateApprenticeMon (nivel de la
   * instalación, IV 31, 85 EV en todo, la naturaleza de su personalidad, objeto y movimientos).
   */
  private apprenticeOpponents(): import('../frontier/BattleTowerService').SpecialTowerOpponents {
    const PREFIX = 'saved_apprentice:';
    const saved = (id: string) => this.apprentice.saved[Number(id.slice(PREFIX.length))] ?? null;
    return {
      handles: (id) => id.startsWith(PREFIX),
      pick: (winStreak, lvlMode) => {
        const cfg = this.config?.frontier?.apprentice;
        if (!cfg) return null;
        const list = this.apprentice.towerCandidates(cfg, winStreak, lvlMode);
        return list.length > 0 ? `${PREFIX}${list[this.random.nextInt(list.length)]}` : null;
      },
      data: async (id) => {
        const s = saved(id);
        return s ? this.tower.trainerData(`APPRENTICE_${s.id}`) : null;
      },
      intro: async (id) => {
        const s = saved(id);
        const label = s ? this.config?.frontier?.apprentice?.texts.challenge[s.id] : undefined;
        const raw = label ? (await this.load()).labels[label] : undefined;
        if (!s || raw?.kind !== 'text') return '';
        return raw.text.replace(/\{STR_VAR_1\}/g, s.playerName).replace(/\{STR_VAR_2\}/g, String(s.number));
      },
      trainer: async (_config, id, level) => {
        const s = saved(id);
        const data = s ? await this.tower.trainerData(`APPRENTICE_${s.id}`) : null;
        if (!s || !data) return null;
        const otId = (data as { otId?: number }).otId ?? 0;
        const ev = Math.floor(510 / 6);
        return {
          id: TrainerId(data.id), trainerClass: data.trainerClass, name: data.name, gender: data.gender,
          party: s.party.map((m) => {
            const personality = (((otId >> 8) | ((otId & 0xff) << 8)) + (this.speciesNumbers.get(m.species) ?? 0) + s.number) >>> 0;
            return {
              speciesId: SpeciesId(m.species), level, nature: NATURES[personality % NATURES.length] as never,
              ...(m.item ? { heldItemId: m.item as never } : {}),
              ivs: { hp: 31, attack: 31, defense: 31, spAttack: 31, spDefense: 31, speed: 31 },
              evs: { hp: ev, attack: ev, defense: ev, spAttack: ev, spDefense: ev, speed: ev },
              moves: m.moves as MoveId[],
            };
          }),
          items: [], aiFlags: [], doubleBattle: false, baseReward: 0, sprite: data.sprite,
          introText: null, defeatText: null, encounterMusic: null, battleMusic: data.battleMusic,
        } as unknown as Trainer;
      },
    };
  }

  /** El gráfico var_N de un objeto: el valor de VAR_OBJ_GFX_ID_N ahora (al crearlo). */
  private freezeGfx(state: { event: MapObjectEvent }): void {
    const m = /^var_([0-9a-f])$/.exec(state.event.graphicsId);
    if (!m) return;
    const value = this.session.requirePlayer().getVar(`VAR_OBJ_GFX_ID_${(m[1] ?? '0').toUpperCase()}`);
    (state as { event: MapObjectEvent }).event = { ...state.event, gfxValue: value };
  }

  /** ShowFieldMessage: el texto de la etiqueta en el cuadro, que se queda abierto (lo cierra closemessage). */
  private async showFieldMessage(label: string): Promise<void> {
    const raw = (await this.load()).labels[label];
    const player = this.session.requirePlayer().data;
    const pages = formatScriptText(raw?.kind === 'text' ? raw.text : '', { playerName: player.name, rivalName: rivalNameOf(await this.gameConfig(), player), strVars: [] });
    if (pages.length === 0) return;
    await this.presenter.showMessage(pages, { ask: 'none', waitForButton: false });
    this.specialOpenedMessage = true;
  }

  /** Continúa el script pausado (tras el combate de la elección de inicial). */
  async resume(): Promise<void> {
    const run = this.session.suspendedScript;
    if (!run) return;
    this.session.suspendedScript = null;
    await this.ensureVisible();
    await this.loop(run, { silent: false });
    await this.checkFrameScripts();
  }

  /** Mapas cargados (para saber si un script ha llevado a otro, aunque sea al mismo). */
  private mapLoads = 0;
  /** Se están mirando las tablas ON_FRAME (checkFrameScripts ya sigue con las del mapa nuevo). */
  private inFrameCheck = false;

  /** Prepara el mapa para un script, lo ejecuta y lo deja como estaba. */
  private async execute(label: string, triggeredBy: number | null, opts: { readonly silent: boolean; readonly strVars?: Readonly<Record<number, string>> }, selectedItem?: string): Promise<void> {
    const engine = await this.engineReady();
    if (!engine.has(label)) return;
    const topLevel = !this.running && !this.inFrameCheck;
    const loadsBefore = this.mapLoads;
    const start = engine.patch(engine.start(label, triggeredBy, this.session.scriptTemps), opts.strVars ? { strVars: opts.strVars } : {});
    await this.loop(selectedItem ? { ...start, selectedItem } : start, opts, label);
    // Un script (de una coordenada, de un objeto…) que ha llevado a otro mapa: el ON_FRAME del nuevo se mira al acabar
    // (en el original corre en el siguiente fotograma; la sala del Pike empieza así tras su warpsilent).
    if (topLevel && this.mapLoads !== loadsBefore && !this.session.suspendedScript) await this.checkFrameScripts();
  }

  /** Avanza el script, efecto a efecto, hasta que acaba. */
  private async loop(initial: ScriptRun, opts: { silent: boolean }, label = initial.stack[0]?.label ?? ''): Promise<void> {
    const engine = await this.engineReady();
    const config = await this.gameConfig();
    const species = await this.allSpecies();
    const pokedex = () => pokedexSummary(this.session.requirePlayer(), species, config.regionalDexSize);
    const wasRunning = this.running;
    this.running = true;
    const partyBefore = this.session.requirePlayer().data.party;
    const inventoryBefore = this.session.requirePlayer().data.inventory;
    const dataBefore = this.session.requirePlayer().data;
    let run = initial;
    let pendingMoves: Promise<void>[] = [];
    let messageOpen = false;
    try {
      for (let guard = 0; guard < 2_000; guard++) {
        const step = engine.next(run, { player: this.session.requirePlayer(), cameFrom: this.session.lastWarpFrom, eventGift: () => waitingEvent(config, this.session.requirePlayer(), this.session.activeEvents), speciesName: (s) => this.speciesName(s), speciesNumber: (id) => this.speciesNumbers.get(id) ?? 0, speciesHeight: (id) => this.speciesHeights.get(id) ?? 0, battleOutcome: BATTLE_OUTCOME[this.session.lastBattleOutcome ?? ''] ?? 0, ...(this.decorations ? { decorations: this.decorations } : {}), itemName: (i) => this.itemNames.get(i) ?? i.toUpperCase().replace(/_/g, ' '), itemNamePlural: (i, q) => (q === 1 ? this.itemNames.get(i) ?? i.toUpperCase() : this.itemPlurals.get(i) ?? `${this.itemNames.get(i) ?? i.toUpperCase()}s`), itemPocket: (i) => this.itemPockets.get(i) ?? 0, tmMoveName: (i) => this.tmMoveNames.get(i) ?? null, moveName: (i) => this.moveNames.get(i) ?? i.toUpperCase(), localIdOf: (n) => this.localIdOf(n), transferredSpecies: this.session.transferredSpecies, pokedex, wildSpecies: (t) => { const at = this.resolve(t); return typeof at === 'number' ? this.speciesNumbers.get(this.visibleWild.at(at)?.species ?? '') ?? 0 : 0; }, follower: { index: this.followers.leaderIndex(config), visible: this.followers.visible }, positionOf: (t) => { const at = this.resolve(t); return at === null || (at !== 'player' && !this.session.objects.has(at)) ? null : this.positionOf(at); }, facingOf: (t) => { const at = this.resolve(t); return at === null || (at !== 'player' && !this.session.objects.has(at)) ? null : this.facingOf(at); } });
        run = step.run;
        this.session.player = step.player;
        this.session.scriptTemps = run.temps;
        const effect = step.effect;
        if (!effect) break;
        const mapBefore = this.session.currentMap?.id;
        if (config.speechColors && !opts.silent) this.inkSpeech(config.speechColors, effect, run);
        const outcome = await this.perform(effect, run, pendingMoves, messageOpen, opts);
        pendingMoves = outcome.pendingMoves;
        messageOpen = outcome.messageOpen;
        run = outcome.run;
        // Un warp en medio del script: las VAR_TEMP_* son las del mapa nuevo (las limpió y puso su carga), no las viejas.
        // (También un warp al mismo mapa: warpsilent de la sala de compañeros de la Torre lo vuelve a cargar.)
        if (effect.kind === 'warp' || this.session.currentMap?.id !== mapBefore) run = { ...run, temps: { ...run.temps, ...this.session.scriptTemps, ...Object.fromEntries(Object.keys(run.temps).filter((k) => /^VAR_TEMP_/.test(k) && !(k in this.session.scriptTemps)).map((k) => [k, 0])) } };
        if (outcome.suspend) {
          this.session.suspendedScript = run;
          return;
        }
        if (run.done) break;
      }
      await Promise.all(pendingMoves);
      if (messageOpen) await this.presenter.closeMessage();
      if (!opts.silent) await this.secretBases.flushPending();
      if (!opts.silent) await this.ensureVisible();
    } finally {
      if (!wasRunning) this.setSpeechInk(null);
      this.running = wasRunning;
      const player = this.session.requirePlayer();
      if (player.data.party !== partyBefore) this.events.publish({ type: 'party.changed', party: player.data.party });
      // Cualquier cambio (objetos, dinero, medallas, flags…) se anuncia para la interfaz.
      if (player.data !== dataBefore || player.data.inventory !== inventoryBefore) {
        this.events.publish({ type: 'player.updated', player: player.toJSON() });
      }
      if (!this.session.suspendedScript) this.events.publish({ type: 'script.finished', scriptId: label });
    }
  }

  /** El color con el que se escribe ahora. */
  private speechInkNow: SpeechInk | null = null;

  /** Cambia el color de lo que se diga, si no es ya ese. */
  private setSpeechInk(ink: SpeechInk | null): void {
    if (ink === this.speechInkNow) return;
    this.speechInkNow = ink;
    this.presenter.setSpeechInk?.(ink);
  }

  /** ContextNpcGetTextColor: los mensajes del guion salen con el color de quien habla; los avisos del juego, con el de siempre. */
  private inkSpeech(config: SpeechColorsConfig, effect: ScriptEffect, run: ScriptRun): void {
    // Solo habla alguien en un mensaje o al retar; un aviso, un menú o una pregunta del juego no son de nadie.
    const spoken = effect.kind === 'message' || effect.kind === 'trainer_battle';
    this.setSpeechInk(spoken ? speechInk(config, run.speech, this.graphicsOf(run.triggeredBy)) : null);
  }

  /** El dibujo de un personaje: su nombre o, si depende de una variable, su número. */
  private graphicsOf(localId: number | null): string | number | null {
    const event = localId === null ? undefined : this.session.objects.get(localId)?.event;
    return event ? event.gfxValue ?? event.graphicsId : null;
  }

  /** Lo que un script hace con quien sigue al jugador. */
  private async followerEffect(
    effect: Extract<ScriptEffect, { kind: 'follower' }>, run: ScriptRun, pendingMoves: Promise<void>[], messageOpen: boolean, silent: boolean,
  ): Promise<{ run: ScriptRun; pendingMoves: Promise<void>[]; messageOpen: boolean }> {
    const same = { run, pendingMoves, messageOpen };
    switch (effect.op) {
      case 'talk': {
        // GetFollowerAction: lo que contesta y con qué script (VAR_RESULT: hacia dónde está lo que mira).
        const reply = await this.followers.talk();
        if (!reply) return same;
        const engine = await this.engineReady();
        const next = reply.looksAt ? engine.answer(run, { down: 1, up: 2, left: 3, right: 4 }[reply.looksAt]) : run;
        return { ...same, run: engine.call(next, reply.script, text(reply.text, { STR_VAR_1: run.strVars[0] ?? '' })) };
      }
      case 'wait_emote':
        await this.followers.waitEmote();
        return same;
      case 'hide':
        return { ...same, pendingMoves: [...pendingMoves, this.followers.hide(silent)] };
      case 'npc_set': {
        const target = this.resolve(effect.target);
        if (typeof target === 'number') await this.followers.recruit(target, effect.flags, effect.script, effect.partner);
        return same;
      }
      case 'npc_create':
        await this.followers.create(effect.graphicsId, effect.flags, effect.script, effect.partner);
        return same;
      case 'npc_destroy':
        await this.followers.dismiss();
        return same;
      case 'npc_face':
        await this.followers.faceEachOther();
        return same;
      case 'mood':
        await this.followers.addMood(effect.by);
        return same;
      case 'npc_partner':
        this.followers.setPartner(effect.partner);
        return same;
      case 'npc_hide':
        await this.followers.walkIntoPlayer(effect.speed);
        return same;
    }
  }

  /** Hace un efecto del script y devuelve cómo sigue. */
  private async perform(
    effect: ScriptEffect,
    run: ScriptRun,
    pendingMoves: Promise<void>[],
    messageOpen: boolean,
    opts: { silent: boolean },
  ): Promise<{ run: ScriptRun; pendingMoves: Promise<void>[]; messageOpen: boolean; suspend?: boolean }> {
    const same = { run, pendingMoves, messageOpen };
    switch (effect.kind) {
      case 'match_call':
        // pokenavcall (StartMatchCallFromScript); el script espera con waitmessage.
        if (messageOpen) await this.presenter.closeMessage();
        if (!opts.silent) await this.matchCall(effect.pages);
        return { ...same, messageOpen: false };
      case 'message': {
        if (effect.style === 'npc' && run.triggeredBy !== null) await this.faceTowardsPlayer(run.triggeredBy);
        if (effect.speaker !== undefined) this.speaker = effect.speaker;
        // Un yesnobox no trae texto: se pregunta debajo del que ya hay.
        const alone = effect.ask === 'yesno' && effect.pages.length === 0 && (await this.gameConfig()).askAfterText === true;
        const yes = await this.presenter.showMessage(effect.pages, { ask: effect.ask, ...(alone ? { alone: true as const } : {}), ...(this.session.readingSign ? { sign: true as const } : {}), ...(effect.waitForButton === false ? { waitForButton: false } : {}), ...this.speakerOption(await this.gameConfig(), this.speaker) });
        // EventScript_CancelMessageBox: al irse del cartel, el script acaba.
        if (this.session.readingSign && effect.ask === 'none' && !yes) {
          await this.presenter.closeMessage();
          return { run: { ...run, stack: [], done: true }, pendingMoves: [], messageOpen: false };
        }
        const next = effect.ask === 'yesno' ? (await this.engineReady()).answer(run, yes ? 1 : 0) : run;
        return { ...same, run: next, messageOpen: true };
      }
      case 'sign_frame':
        this.session.readingSign = effect.on;
        return same;
      case 'speaker':
        this.speaker = effect.name;
        return same;
      case 'item_description':
        if (!opts.silent) await this.describeItem(effect.item);
        return same;
      case 'close_message':
        this.speaker = null;
        if (messageOpen) await this.presenter.closeMessage();
        return { ...same, messageOpen: false };
      case 'move': {
        // El objeto de la cámara (SpawnCameraObject): se mueve invisible y la cámara lo sigue.
        if (effect.target === 'camera') {
          const cam = this.session.cameraObject;
          if (!cam) return same;
          for (const step of effect.steps) {
            if (step.kind === 'walk') {
              cam.x += DIRECTION_DELTA[step.direction].dx;
              cam.y += DIRECTION_DELTA[step.direction].dy;
            } else if (step.kind === 'walk_diag') {
              cam.x += step.dx;
              cam.y += step.dy;
            }
          }
          const promise = opts.silent ? Promise.resolve() : this.presenter.moveCameraObject?.(effect.steps) ?? Promise.resolve();
          return { ...same, pendingMoves: [...pendingMoves, promise] };
        }
        const target = this.resolve(effect.target);
        if (target === null) return same;
        // face_original se resuelve aquí: el presentador recibe siempre una dirección concreta.
        const home = target === 'player' ? null : (this.session.objects.get(target)?.homeFacing ?? null);
        const steps = effect.steps.map((step): MovementStep =>
          step.kind === 'face_original' && home ? { kind: 'face', direction: home } : step,
        );
        // El Pokémon que sigue al jugador va detrás también en las escenas.
        const behind = target === 'player' ? this.followers.scriptSteps(steps) : null;
        this.applySteps(target, steps);
        if (opts.silent) return same;
        return { ...same, pendingMoves: [...pendingMoves, this.presenter.moveObject(target, steps), ...(behind ? [this.presenter.moveObject(behind.id, behind.steps)] : [])] };
      }
      case 'visible_wild':
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        return { pendingMoves: [], messageOpen, ...(await this.visibleWildEffect(effect, run)) };
      case 'face_each_other': {
        const [one, two] = [this.resolve(effect.one), this.resolve(effect.two)];
        if (one === null || two === null) return same;
        const facing = directionTo(this.positionOf(one), this.positionOf(two));
        if (!facing) return same;
        this.setFacing(one, facing);
        this.setFacing(two, oppositeDirection(facing));
        if (!opts.silent) await Promise.all([this.presenter.faceObject(one, facing), this.presenter.faceObject(two, oppositeDirection(facing))]);
        return same;
      }
      case 'follower':
        return this.followerEffect(effect, run, pendingMoves, messageOpen, opts.silent);
      case 'wait_movement':
        await Promise.all(pendingMoves);
        // El barco del señor Briney (y similares) llevan al jugador más allá del borde del mapa.
        if (!opts.silent) await this.followConnectionsIfOutside();
        return { ...same, pendingMoves: [] };
      case 'object_visible': {
        const target = this.resolve(effect.target);
        if (target === null) return same;
        // hideobjectat / showobjectat LOCALID_PLAYER: solo se deja de dibujar (el jugador que cae con la Torre
        // Espejismo lo hace su copia).
        if (target === 'player') {
          this.session.playerInvisible = !effect.visible;
          if (!opts.silent) await this.presenter.moveObject('player', [{ kind: 'visibility', visible: effect.visible }]);
          return same;
        }
        const state = this.session.objects.get(target);
        if (!state) return same;
        // addobject: aparece en la posición de su plantilla (la de setobjectxyperm).
        if (effect.visible && !state.visible && state.spawn) {
          state.x = state.spawn.x;
          state.y = state.spawn.y;
        }
        state.visible = effect.visible;
        if (effect.create) this.freezeGfx(state);
        // removeobject activa la flag del objeto (así sigue oculto al volver al mapa).
        if (!effect.visible && effect.permanent && state.event.hideFlag) {
          this.session.player = this.session.requirePlayer().setFlag(state.event.hideFlag);
        }
        if (!opts.silent) await this.presenter.setObjectVisible(target, effect.visible, { ...state.event, at: { x: state.x, y: state.y }, facing: state.facing });
        return same;
      }
      case 'object_position': {
        const target = this.resolve(effect.target);
        if (target === null) return same;
        const facing = this.facingOf(target);
        if (target === 'player') {
          const player = this.session.requirePlayer();
          this.session.player = player.moveTo(player.mapId, TilePosition.of(effect.x, effect.y), facing);
        } else {
          const state = this.session.objects.get(target);
          // setobjectxyperm (SetObjEventTemplateCoords) solo cambia la plantilla: el objeto que ya está en pantalla
          // sigue donde está y saldrá ahí al volver a aparecer. Al cargar el mapa (ON_TRANSITION, en silencio) o
          // con el objeto oculto, es como si apareciera ya en su sitio.
          if (state && effect.perm && !opts.silent && state.visible) {
            state.spawn = { x: effect.x, y: effect.y };
            return same;
          }
          if (state) {
            state.x = effect.x;
            state.y = effect.y;
            if (effect.perm && !state.visible) state.spawn = { x: effect.x, y: effect.y };
          }
        }
        if (!opts.silent) await this.presenter.setObjectPosition(target, { x: effect.x, y: effect.y }, facing);
        return same;
      }
      case 'virtual_object': {
        // CreateVirtualObject: se dibuja como un objeto más, sin script, y desaparece al cambiar de mapa.
        const localId = VIRTUAL_OBJECT_BASE + effect.id;
        const event: MapObjectEvent = { kind: 'npc', localId, at: { x: effect.x, y: effect.y }, graphicsId: effect.graphicsId, facing: effect.direction, scriptId: null };
        this.session.objects.set(localId, { event, x: effect.x, y: effect.y, facing: effect.direction, homeFacing: effect.direction, visible: true });
        if (!opts.silent) await this.presenter.setObjectVisible(localId, true, event);
        return same;
      }
      case 'object_face': {
        const target = this.resolve(effect.target);
        if (target === null) return same;
        if (effect.direction === 'player') {
          if (target !== 'player') await this.faceTowardsPlayer(target, opts.silent);
          return same;
        }
        this.setFacing(target, effect.direction);
        if (!opts.silent) await this.presenter.faceObject(target, effect.direction);
        return same;
      }
      case 'object_buried': {
        // Escondido bajo la arena hasta que vea al jugador (RevealBuriedTrainer): sigue en el mapa (ve al jugador y
        // ocupa su casilla), pero no se dibuja (GameSession.effectiveMap lo marca como invisible).
        const target = this.resolve(effect.target);
        if (target === null || target === 'player') return same;
        this.session.buriedObjects.add(target);
        if (!opts.silent) await this.presenter.setObjectVisible(target, false, this.session.objects.get(target)?.event ?? null);
        return same;
      }
      case 'object_home_facing': {
        const target = this.resolve(effect.target);
        if (target === null || target === 'player') return same;
        const state = this.session.objects.get(target);
        if (state) {
          state.homeFacing = effect.direction;
          state.movement = effect.movement ?? null;
        }
        this.setFacing(target, effect.direction);
        if (!opts.silent && effect.movement?.kind === 'in_place') await this.presenter.moveObject(target, [{ kind: 'keep_walking', pace: effect.movement.pace }]);
        if (!opts.silent) await this.presenter.faceObject(target, effect.direction);
        return same;
      }
      case 'wait_button':
        await Promise.all(pendingMoves);
        if (!opts.silent) await this.presenter.waitForButton?.();
        return { ...same, pendingMoves: [] };
      case 'set_warp':
        this.setWarp = { mapConstant: effect.mapConstant, warpId: effect.warpId, x: effect.x, y: effect.y };
        return { run, pendingMoves, messageOpen };
      case 'warp': {
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        await this.warp(effect.mapConstant, effect.warpId, effect.x, effect.y, effect.teleport === true, effect.white === true, effect.effect ?? null, effect.door === true);
        this.warpedRun = run;
        return { run, pendingMoves: [], messageOpen: false };
      }
      case 'choose_party_mon': {
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        await this.ensureVisible();
        const engine = await this.engineReady();
        const loc = await this.chooseMon(effect.mode, effect.move, run.temps);
        // PARTY_SLOT_CANCEL si no se elige; PC_MON_CHOSEN con la caja y el hueco en VAR_MON_BOX_ID / VAR_MON_BOX_POS.
        const temps: Record<string, number> = { VAR_0x8004: !loc ? PARTY_SLOT_CANCEL : loc.area === 'party' ? loc.index : PC_MON_CHOSEN, VAR_RESULT: loc ? 1 : 0 };
        if (loc?.area === 'box') Object.assign(temps, { VAR_MON_BOX_ID: loc.box, VAR_MON_BOX_POS: loc.index });
        // CB2_ChooseMonForMoveRelearner: cuántos movimientos puede recordar.
        if (effect.relearn && loc) temps['VAR_0x8005'] = (await this.relearnableMoves(temps)).length;
        // checkspecies_choose: si el elegido es de la que se pide.
        if (effect.species) temps['VAR_RESULT'] = loc && String(Storage.monAt(this.session.requirePlayer(), loc)?.speciesId) === speciesIdOf(effect.species) ? 1 : 0;
        // SELECT_PC_MON_MOVE_TUTOR: MoveTutor_AfterChooseBoxMon enseña el movimiento (VAR_RESULT = si lo aprendió).
        if (effect.mode === 'move_tutor') temps['VAR_RESULT'] = loc && effect.move ? ((await this.tutorMove(loc, effect.move)) ? 1 : 0) : 0;
        return { run: engine.patch(run, { temps }), pendingMoves: [], messageOpen: false };
      }
      case 'random_berry': {
        // Script_GiveRandomBerry + giveitem: una baya al azar entre las dos (orden de las bayas).
        const berries = (await this.repository.getBerries().catch(() => ({ berries: [] as { item: string }[] }))).berries.map((b) => b.item);
        const lo = berries.indexOf(effect.from);
        const hi = berries.indexOf(effect.to);
        const pick = lo >= 0 && hi >= lo ? berries[lo + this.random.nextInt(hi - lo + 1)] : undefined;
        const engine = await this.engineReady();
        const item = pick ? await this.addItem(pick, 1) : null;
        if (!item) return { ...same, run: engine.setResult(run, 0) };
        if (!opts.silent) {
          const fanfare = this.audio.playFanfare((await this.gameConfig()).audio.obtainItem);
          await this.presenter.showMessage(textPages('field.obtained_item', { item: item.name }), { ask: 'none' });
          await fanfare;
        }
        return { ...same, run: engine.setResult(run, 1), messageOpen: !opts.silent };
      }
      case 'scripted_wild': {
        // dowildbattle: el script queda suspendido hasta el final del combate (GetBattleOutcome después).
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        const species = speciesIdOf(effect.species);
        this.session.suspendedScript = run;
        this.ghostBattle = effect.ghost === true;
        const legendary = effect.legendary ? (await this.gameConfig()).audio.legendaryBattle : undefined;
        const music = effect.music ?? (legendary ? legendary.bySpecies[species] ?? legendary.default : undefined);
        /** El encuentro y el objeto de uno de los que ha preparado el guion. */
        const found = (id: string, level: number): WildEncounter => ({ method: 'land', slot: { speciesId: SpeciesId(id), minLevel: level, maxLevel: level, weight: 100 }, level });
        const held = (item: string | null): string | null => (item ? String(item).replace(/^ITEM_/, '').toLowerCase() : null);
        // Con `createmon` y `setwilddoubleflag`, el segundo es el que se preparó.
        const made = this.takeFoes();
        const { second } = effect;
        const started = await this.startBattle(
          found(species, effect.level),
          { canEscape: true, origin: 'static', heldItem: held(effect.item), ...(second ? { second: { encounter: found(speciesIdOf(second.species), second.level), heldItem: held(second.item) } } : made.second ? { second: { encounter: found(String(made.second.speciesId), made.second.level), heldItem: null, opponent: made.second } } : {}), ...(effect.ghost ? { ghost: true } : {}), ...(effect.legendary ? { legendary: true } : {}), ...(effect.fateful ? { fateful: true } : {}), ...(music ? { music } : {}) },
        );
        if (!started) {
          this.session.suspendedScript = null;
          return { run, pendingMoves: [], messageOpen: false };
        }
        return { run, pendingMoves: [], messageOpen: false, suspend: true };
      }
      case 'prepared_wild': {
        // dowildbattle sin setwildbattle: el que ha dejado listo el DexNav.
        const made = this.takeFoes();
        const found = (mon: PokemonData): WildEncounter => ({ method: 'land', slot: { speciesId: mon.speciesId, minLevel: mon.level, maxLevel: mon.level, weight: 100 }, level: mon.level });
        // Los que ha dejado hechos el guion con `createmon`; si no, el del DexNav.
        const ready = made.first ? { encounter: found(made.first), mon: made.first } : await this.dexNav.take();
        if (!ready) return same;
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        this.session.suspendedScript = run;
        const started = await this.startBattle(ready.encounter, {
          canEscape: true, opponent: ready.mon, ...(made.first ? { origin: 'static' as const } : {}),
          ...(made.second ? { second: { encounter: found(made.second), heldItem: null, opponent: made.second } } : {}),
        });
        if (!started) this.session.suspendedScript = null;
        return { run, pendingMoves: [], messageOpen: false, suspend: started };
      }
      case 'ingame_trade': {
        if (effect.mon) await this.inGameTrade(effect.trade, effect.mon);
        return same;
      }
      case 'trade_scene': {
        if (opts.silent || !this.lastTrade) return same;
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        await this.presenter.playTrade(this.lastTrade);
        this.playMapMusic();
        return { run, pendingMoves: [], messageOpen: false };
      }
      case 'name_rater_show': {
        const result = effect.mon ? this.tv.nameRaterShow(effect.previous, effect.mon) : 0;
        return { ...same, run: (await this.engineReady()).patch(run, { temps: { VAR_RESULT: result } }) };
      }
      case 'rotating_npc': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        const outcome = await this.rotatingNpc.run(effect.action, run.temps, run.strVars);
        if (outcome.messageOpen && messageOpen) await this.presenter.closeMessage();
        return { run: (await this.engineReady()).patch(run, outcome), pendingMoves: [], messageOpen: outcome.messageOpen || messageOpen };
      }
      case 'cycling_road': {
        const engine = await this.engineReady();
        const outcome = await this.cyclingRoad(effect.action);
        return { ...same, run: engine.patch(run, outcome) };
      }
      case 'mon_pic':
        if (opts.silent) return same;
        await (effect.pic ? this.presenter.showMonPic?.(effect.pic) : this.presenter.hideMonPic?.());
        return same;
      case 'step_callback':
        this.session.stepCallback = effect.callback;
        this.bridgeStep = null;
        // Al poner el callback con el jugador encima, el tronco se hunde / el puente baja enseguida (estado 0).
        if (effect.callback === 'log_bridge' || effect.callback === 'swaying_bridge') await this.bridgeStepInit(!opts.silent);
        return same;
      case 'hole_warp':
        this.session.holeWarp = effect.mapConstant;
        return same;
      case 'warp_hole': {
        // Caer por un agujero: al mapa de abajo, en la misma casilla (SetWarpDestinationToFixedHoleWarp).
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        const target = effect.mapConstant ?? this.session.holeWarp;
        const at = this.session.requirePlayer().position;
        if (target) await this.warp(target, null, at.x, at.y, false, false, 'fall');
        return { run, pendingMoves: [], messageOpen: false };
      }
      case 'give_mon': {
        // VAR_RESULT: MON_GIVEN_TO_PARTY (0), MON_GIVEN_TO_PC (1) o MON_CANT_GIVE (2).
        const result = await this.giveMon(speciesIdOf(effect.species), effect.level, effect.species, effect.egg === true, effect.details);
        const engine = await this.engineReady();
        // SendMonToPC: la caja y el hueco del enviado quedan en VAR_MON_BOX_ID / VAR_MON_BOX_POS (para el mote).
        const boxed = result === 1 ? this.lastBoxedMon : null;
        const temps = boxed ? { VAR_RESULT: result, VAR_MON_BOX_ID: boxed.box, VAR_MON_BOX_POS: boxed.index } : { VAR_RESULT: result };
        return { ...same, run: engine.patch(run, { temps }) };
      }
      case 'give_item': {
        const item = await this.addItem(effect.item, effect.quantity);
        if (!item || opts.silent) return same;
        const fanfare = this.audio.playFanfare((await this.gameConfig()).audio.obtainItem);
        await this.describeItem(String(item.id));
        await this.presenter.showMessage(textPages('field.obtained_item', { item: item.name }), { ask: 'none' });
        await fanfare;
        await this.describeItem(null);
        return { ...same, messageOpen: true };
      }
      case 'choose_starter': {
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        const config = await this.gameConfig();
        const starters = effect.species;
        if (starters.length === 0) return same;
        const options = await Promise.all(starters.map((s) => this.repository.getSpecies(SpeciesId(speciesIdOf(s)))
          .then((sp) => ({ speciesId: sp.id as string, name: sp.name, category: sp.category ?? '' }))
          .catch(() => ({ speciesId: speciesIdOf(s), name: speciesIdOf(s), category: '' }))));
        // La pantalla de la mochila tapa el mapa: no se vuelve a ver el mapa (sigue fundido a negro
        // tras fadescreen) hasta después del combate.
        let index: number;
        if (this.presenter.chooseStarter) index = await this.presenter.chooseStarter(options);
        else {
          await this.ensureVisible();
          index = await this.presenter.choose(text('gText_ChoosePokemon'), options.map((o) => o.name));
        }
        const chosen = starters[index] ?? starters[0] ?? '';
        if (config.vars.starterMon) this.session.player = this.session.requirePlayer().setVar(config.vars.starterMon, index);
        await this.giveMon(speciesIdOf(chosen), config.starterLevel);
        const engine = await this.engineReady();
        const resumed = engine.setResult(run, index);
        const first = config.starterBattle;
        if (!first) return { ...same, run: resumed };
        this.session.suspendedScript = resumed;
        const firstSpecies = SpeciesId(speciesIdOf(first.species));
        const started = await this.startBattle(
          { method: 'land', slot: { speciesId: firstSpecies, minLevel: first.level, maxLevel: first.level, weight: 100 }, level: first.level },
          { canEscape: false, origin: 'static' },
        );
        if (!started) {
          this.session.suspendedScript = null;
          return { run: resumed, pendingMoves: [], messageOpen: false };
        }
        return { run: resumed, pendingMoves: [], messageOpen: false, suspend: true };
      }
      case 'trainer_battle': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        // trainerbattle_rematch: su siguiente equipo de revancha (GetRematchTrainerId).
        const config = await this.gameConfig();
        const trainerId = effect.rematch && config.rematch ? rematchTrainerFor(this.session.requirePlayer(), config.rematch, effect.trainer) : effect.trainer;
        const trainer = await this.trainerById(trainerId);
        if (!trainer) {
          this.events.publish({ type: 'script.unsupported', op: 'trainerbattle', detail: `${effect.trainer} no está en trainers.json` });
          return same;
        }
        // CreateTrainerPartyForPlayer: desde ahora, el jugador lleva el equipo de ese entrenador.
        const lender = effect.borrow ? await this.trainerById(effect.borrow) : null;
        if (lender) {
          this.session.player = this.session.requirePlayer().with({ party: [...(await this.trainerParty?.(lender) ?? [])] });
          this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party });
        }
        if (run.triggeredBy !== null) this.stopTrainer(run.triggeredBy);
        if (effect.facePlayer && run.triggeredBy !== null) await this.faceTowardsPlayer(run.triggeredBy);
        if (effect.intro) {
          if (trainer.encounterMusic) this.audio.playMusic(trainer.encounterMusic);
          await this.presenter.showMessage(effect.intro, { ask: 'none', ...(await this.trainerSpeaker(trainer)) });
        }
        if (messageOpen || effect.intro) await this.presenter.closeMessage();
        await this.ensureVisible();
        // Combate con pareja: el segundo rival y el compañero (battle_partners).
        const second = effect.trainerB ? await this.trainerById(effect.trainerB) : null;
        // El compañero de los múltiples de la Torre (FillPartnerParty) o uno de battle_partners.
        const partner = effect.partner === TOWER_PARTNER && config.frontier
          ? await this.tower.partnerTrainer(config.frontier)
          : await this.battlePartner(effect.partner ?? (effect.frontier || effect.facility ? null : await this.followers.battlePartner()));
        if (effect.partner && !partner) {
          this.events.publish({ type: 'script.unsupported', op: 'multi_2_vs_2', detail: `${effect.partner} no está en battle_partners.json` });
          return same;
        }
        this.session.pendingTrainerBattle = {
          trainerId, after: effect.after,
          ...(effect.earlyRival ? { earlyRival: effect.earlyRival } : {}),
          ...(second ? { secondTrainerId: effect.trainerB } : {}),
          ...(effect.rematch ? { rematchOf: effect.trainer } : {}),
          ...(effect.facility ? { facility: true } : {}),
          ...(effect.transition ? { transition: effect.transition } : {}),
          ...(effect.frontier ? { frontier: true } : {}),
          ...(effect.palace && config.frontier?.palaceNatures ? { palace: config.frontier.palaceNatures } : {}),
          ...(effect.arena ? { arena: true } : {}),
          ...(effect.weather ? { weather: effect.weather } : {}),
          ...(effect.whole ? { whole: true } : {}),
        };
        this.session.suspendedScript = run;
        if (effect.levelCap) await this.capParty(effect.levelCap);
        const started = await this.startTrainerBattle(
          { ...trainer, doubleBattle: trainer.doubleBattle || effect.double === true, defeatText: effect.defeat ? effect.defeat.join('\n') : null },
          second ? { ...second, defeatText: effect.defeatB ? effect.defeatB.join('\n') : null } : null,
          partner,
        );
        if (!started) {
          this.restoreParty();
          this.session.pendingTrainerBattle = null;
          this.session.suspendedScript = null;
          return { run, pendingMoves: [], messageOpen: false };
        }
        return { run, pendingMoves: [], messageOpen: false, suspend: true };
      }
      case 'bring_pick': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        const { request } = effect;
        const config = await this.gameConfig();
        const trainer = await this.trainerById(request.trainer);
        const second = request.trainerB ? await this.trainerById(request.trainerB) : null;
        const partner = request.partner ? await this.battlePartner(request.partner) : null;
        if (!this.bringPick || !trainer || !feature(config, 'bringPick.flag')) {
          this.events.publish({ type: 'script.unsupported', op: 'bringxpicky', detail: trainer ? 'falta bringPick.flag' : `${request.trainer} no está en trainers.json` });
          return same;
        }
        if (messageOpen) await this.presenter.closeMessage();
        await this.ensureVisible();
        if (healsBefore(config)) await this.healParty();
        // `release` y `end`: con algo mal en el equipo, el script acaba aquí.
        if (await this.bringPick.blocked(request)) return { run: { ...run, stack: [], done: true }, pendingMoves: [], messageOpen: false };
        this.session.pendingTrainerBattle = { trainerId: request.trainer, after: { kind: 'continue' }, ...(second ? { secondTrainerId: request.trainerB! } : {}) };
        this.session.suspendedScript = run;
        const said = (t: Trainer, lines: readonly string[] | null | undefined): Trainer => ({ ...t, defeatText: lines ? lines.join('\n') : null });
        if (await this.bringPick.start(request, said(trainer, request.defeat), second && said(second, request.defeatB), partner)) return { run, pendingMoves: [], messageOpen: false, suspend: true };
        this.session.pendingTrainerBattle = null;
        this.session.suspendedScript = null;
        return { run, pendingMoves: [], messageOpen: false };
      }
      case 'half_party': {
        if (effect.action === 'clear') {
          // LoadPlayerParty: también vuelve el equipo entero que guardó el Frente al reducirlo a los elegidos.
          this.session.halfParty = null;
          this.frontier.restoreParty();
          return same;
        }
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        await this.ensureVisible();
        // MULTI_PARTY_SIZE: la mitad del equipo.
        const chosen = await this.presenter.chooseHalfParty(3);
        this.session.halfParty = chosen && chosen.length > 0 ? chosen : null;
        return { run: (await this.engineReady()).setResult(run, this.session.halfParty ? 1 : 0), pendingMoves: [], messageOpen: false };
      }
      case 'multichoice': {
        await Promise.all(pendingMoves);
        if (opts.silent) return { ...same, run: (await this.engineReady()).setResult(run, effect.initial === 'keep' ? 0 : effect.initial) };
        await this.ensureVisible();
        const initial = effect.initial === 'keep' ? this.session.scrollMenuStart : effect.initial;
        this.session.scrollMenuStart = 0;
        const pictures = effect.pictures ? await this.menuPictures(effect.pictures) : null;
        const index = await this.presenter.choose('', effect.options, { cancellable: effect.cancellable, initial, ...(pictures ? { pictures } : {}), ...(effect.anchor ? { anchor: effect.anchor } : {}), ...(effect.visible ? { visible: effect.visible } : {}), ...(effect.scrollMenu !== undefined ? await this.scrollMenuSettings(effect.scrollMenu, effect.options) : {}) });
        // MULTI_B_PRESSED = 127, como en el original; si las opciones tienen valor propio, ese (GetLilycoveSSTidalSelection).
        return { ...same, run: (await this.engineReady()).setResult(run, index < 0 ? 127 : (effect.values?.[index] ?? index)) };
      }
      case 'berry_tree': {
        await Promise.all(pendingMoves);
        if ((effect.action === 'choose' || effect.action === 'choose_mulch') && !opts.silent) await this.ensureVisible();
        return { ...same, run: await this.berries.handle(effect.action, run, await this.engineReady(), effect.resultVar) };
      }
      case 'pokemon_storage':
      case 'player_pc': {
        await Promise.all(pendingMoves);
        if (opts.silent) return same;
        await this.ensureVisible();
        const { formItems, wallpapers, secretBases, seals: sealsConfig } = await this.gameConfig();
        const deps = {
          rules: await this.gameConfig(),
          species: await this.repository.getAllSpecies(), fusions: formItems?.fusions ?? [], session: this.session, repository: this.repository, presenter: this.presenter, audio: this.audio, events: this.events, wallpapers,
          ...(this.recap ? { recap: this.recap } : {}),
          // Las cápsulas salen siempre que el juego tenga sellos; sin ninguno, se dice.
          ...(sealsConfig ? { sealCase: async () => !this.seals.empty && (await this.seals.open(), true) } : {}),
          // El álbum sale en el menú cuando hay alguna foto.
          ...(this.photos.photos.length > 0 ? { photoAlbum: () => this.photos.open() } : {}),
          ...(secretBases ? { decorationMenu: () => this.secretBases.openDecorationMenu(true) } : {}),
        };
        if (effect.kind === 'pokemon_storage') await new PokemonStorageFlow(deps).run();
        else await new PlayerPcFlow(deps).run(effect.bedroom);
        return same;
      }
      case 'region_map': {
        await Promise.all(pendingMoves);
        if (opts.silent) return same;
        await this.ensureVisible();
        const destinations = await this.mapFlights();
        const picked = await this.presenter.showRegionMap(await new PokenavService(this.session, this.repository, this.random, this.events).regionMap(), destinations.length > 0 ? destinations : undefined);
        const section = destinations[picked]?.section;
        if (section) await this.flyToSection(section);
        return same;
      }
      case 'pokenav':
        await Promise.all(pendingMoves);
        if (opts.silent) return same;
        await this.presenter.openPokenav();
        return same;
      case 'shop': {
        await Promise.all(pendingMoves);
        if (opts.silent) return same;
        await this.ensureVisible();
        const mart = new MartFlow(this.session, this.repository, this.presenter, this.audio, this.events, this.recap);
        if (effect.decor) await mart.runDecorations(effect.items, effect.decor);
        else {
          // Las rebajas: con la noticia en su día y, según el juego, solo en un sitio o hablando con alguien.
          const news = (await this.gameConfig()).tv.pokeNews;
          const talked = run.triggeredBy !== null ? this.session.objects.get(run.triggeredBy)?.event.localIdName ?? null : null;
          const { shopCriteria, flags } = await this.gameConfig();
          await mart.run(onSale(effect.items, shopCriteria, this.session.requirePlayer(), flags.badges), !!news && this.tv.pokeNewsActive(news.sale, talked));
          this.recap?.leftShop();
        }
        return same;
      }
      case 'weather':
        if (effect.action === 'set') this.session.queuedWeather = effect.weather ? await this.resolveWeather(effect.weather) : effect.weather;
        else if (effect.action === 'reset') this.session.queuedWeather = this.session.requireMap().data.weather ?? 'none';
        else {
          this.session.weather = this.session.queuedWeather ?? this.session.weather;
          if (!opts.silent) await this.presenter.setWeather(this.session.weather);
        }
        return same;
      case 'flash':
        this.session.flashLevel = effect.level;
        if (!opts.silent) await this.presenter.setFlashLevel(effect.level, effect.animate);
        return same;
      case 'dive_warp':
        this.session.fixedDiveWarp = { mapConstant: effect.mapConstant, x: effect.x, y: effect.y };
        return same;
      case 'hour_flag': {
        // UpdateShoalTideFlag: la flag según la hora, solo si el último warp salió de un mapa exterior.
        const from = this.session.lastWarpFrom ? await this.repository.getMap(this.session.lastWarpFrom as MapId).catch(() => null) : null;
        if (effect.fromOutdoors && !(from && isOutdoorMapType(from.data.mapType))) return same;
        const set = effect.hours[this.hour()] === 1;
        const player = this.session.requirePlayer();
        this.session.player = set ? player.setFlag(effect.flag) : player.clearFlag(effect.flag);
        return same;
      }
      case 'move_warp':
        this.session.currentMap = this.session.requireMap().withWarpAt(effect.index, effect);
        return same;
      case 'map_layout': {
        // SetMapLayoutIndex: el layout se cambia en el mapa actual (se dibuja después, al terminar de cargarlo).
        const map = this.session.requireMap();
        const variant = map.data.layouts?.[effect.layout];
        if (variant) {
          const { cutGrass: _base, ...rest } = map.data;
          this.session.currentMap = new WorldMap({
            ...rest,
            tiles: variant.tiles,
            metatileIds: variant.metatileIds,
            tiledAsset: variant.tiledAsset,
            ...(variant.cutGrass ? { cutGrass: variant.cutGrass } : {}),
          });
        }
        return same;
      }
      case 'rotating_tiles':
        return this.rotatingTiles(effect, same, opts.silent === true);
      case 'set_metatiles': {
        const map = this.session.requireMap();
        for (const change of effect.tiles) this.session.tileOverrides.set(`${change.x},${change.y}`, change);
        if (opts.silent) return same;
        if (effect.sound) this.audio.playSound(effect.sound);
        await this.presenter.setMetatiles(effect.tiles.map((c) => ({ ...c, above: map.data.metatiles?.[String(c.metatile)]?.above ?? false })));
        return same;
      }
      case 'front_metatile': {
        // IsPlayerInFrontOfPC: delante tiene que haber una pantalla de esas.
        const player = this.session.requirePlayer();
        const { x, y } = player.position.step(player.facing);
        if (!effect.known.includes(this.metatileAt(x, y) ?? -1)) return same;
        const show = (metatile: number): Promise<{ run: ScriptRun; pendingMoves: Promise<void>[]; messageOpen: boolean }> =>
          this.perform({ kind: 'set_metatiles', tiles: [{ x, y, metatile, impassable: true }], sound: null }, run, pendingMoves, messageOpen, opts);
        const { flicker } = effect;
        if (!flicker || opts.silent) return show(effect.metatile);
        // Task_PCTurnOnEffect: el script sigue mientras parpadea, y acaba encendida.
        const blink = async (): Promise<void> => {
          for (let i = 0; i < flicker.times; i++) {
            await this.presenter.delay(flicker.frames * FRAME_MS);
            if (this.session.requireMap().id !== mapId) return;
            await show((flicker.times - i) % 2 === 1 ? effect.metatile : effect.other);
          }
        };
        const mapId = this.session.requireMap().id;
        return { ...same, pendingMoves: [...pendingMoves, blink()] };
      }
      case 'demo_battle': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        await this.demoBattle?.(effect.demo);
        this.playMapMusic();
        return { run, pendingMoves: [], messageOpen: false };
      }
      case 'find_item': {
        // La Poké Ball del suelo desaparece (para siempre: su flag) y el objeto va a la mochila.
        if (run.triggeredBy !== null) {
          await this.perform({ kind: 'object_visible', target: run.triggeredBy, visible: false, permanent: true }, run, pendingMoves, messageOpen, opts);
        }
        const item = await this.addItem(effect.item, effect.quantity);
        if (!item || opts.silent) return same;
        const fanfare = this.audio.playFanfare((await this.gameConfig()).audio.obtainItem);
        const name = this.session.requirePlayer().data.name;
        await this.describeItem(String(item.id));
        await this.presenter.showMessage(textPages(effect.quantity > 1 ? 'field.found_items' : 'STRINGID_XFOUNDONEY', { B_ATK_NAME_WITH_PREFIX: name, B_LAST_ITEM: item.name, name, quantity: effect.quantity, item: item.name }), { ask: 'none' });
        await fanfare;
        await this.describeItem(null);
        return { ...same, messageOpen: true };
      }
      case 'remove_item': {
        const player = this.session.requirePlayer();
        const item = await this.repository.getItem(ItemId(effect.item.replace(/^ITEM_/, '').toLowerCase())).catch(() => null);
        if (!item) return same;
        const removed = player.inventory.remove(item.pocket, item.id, effect.quantity);
        if (removed.ok) {
          this.session.player = player.withInventory(removed.value);
          this.events.publish({ type: 'inventory.changed', itemId: item.id, quantity: removed.value.quantityOf(item.id), inventory: removed.value.toJSON() });
        }
        return same;
      }
      case 'metatile_remap': {
        const remap = (await this.gameConfig()).specials.metatileRemaps?.[effect.special];
        if (!remap) return same;
        const tiles = this.remapMetatiles(remap, effect.selected);
        if (tiles.length === 0) return same;
        const map = this.session.requireMap();
        for (const change of tiles) this.session.tileOverrides.set(`${change.x},${change.y}`, change);
        if (opts.silent) return same;
        await this.presenter.setMetatiles(tiles.map((c) => ({ ...c, above: map.data.metatiles?.[String(c.metatile)]?.above ?? false })));
        return same;
      }
      case 'add_item':
        await this.addItem(effect.item, effect.quantity);
        return same;
      case 'money_box':
        if (!opts.silent) await this.presenter.showMoney(effect.amount);
        return same;
      case 'coins_box':
        if (!opts.silent) await this.presenter.showCoins(effect.amount);
        return same;
      case 'powder_box':
        if (!opts.silent) await this.presenter.showBerryPowder(effect.amount);
        return same;
      case 'berry_crush_rankings': {
        // Récords de velocidad del Machaca Bayas por número de jugadores (2..5); es un juego por cable.
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        const records = this.session.requirePlayer().data.berryCrushRecords ?? [];
        const rows = [0, 1, 2, 3].map((i) => {
          const speed = records[i] ?? 0;
          return { label: text('berry_crush.players', { count: i + 2 }), value: text('berry_crush.speed', { speed: (speed / 100).toFixed(2) }) };
        });
        await this.presenter.chooseFromList({ title: text('berry_crush.rankings_title'), rows, cancellable: true });
        return same;
      }
      case 'walda_naming': {
        // Escribir la frase (vacía = se queda la que había o, la primera vez, la de por defecto).
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        const config = await this.gameConfig();
        const player = this.session.requirePlayer();
        const current = player.data.walda ?? { phrase: '', colors: [0, 0] as const, iconId: 0, patternId: 0, unlocked: false };
        const input = opts.silent ? '' : await this.presenter.askText('', { initial: current.phrase, maxLength: config.wallpapers.walda.length, naming: { kind: 'walda' } });
        let result = waldaPhraseInput(current.phrase, input);
        let phrase = current.phrase;
        if (result === 2) {
          if (!current.phrase) phrase = config.wallpapers.walda.defaultPhrase;
          else result = 1;
        } else if (result === 0) phrase = input;
        this.session.player = player.with({ walda: { ...current, phrase } });
        return { run: (await this.engineReady()).patch(run, { temps: { VAR_0x8004: result }, strVars: { 0: phrase } }), pendingMoves: [], messageOpen: false };
      }
      case 'slot_machine':
      case 'roulette': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        const temps = effect.kind === 'roulette' ? await this.playRoulette(effect.table, effect.specialRate) : (await this.playSlots(effect.machine), {});
        return { run: (await this.engineReady()).patch(run, { temps }), pendingMoves: [], messageOpen: false };
      }
      case 'heal_party':
        await this.healParty();
        return same;
      case 'delay':
        if (!opts.silent) await this.presenter.delay(effect.frames * FRAME_MS);
        return same;
      case 'move_relearner': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        const result = effect.action === 'query' ? (await this.relearnableMoves(run.temps)).length > 0 : await this.teachRelearnerMove(run.temps, messageOpen);
        return { run: (await this.engineReady()).setResult(run, result ? 1 : 0), pendingMoves: [], messageOpen: effect.action === 'query' && messageOpen };
      }
      case 'interviewers': {
        const patch = await this.interviewers(effect.action);
        return { ...same, run: (await this.engineReady()).patch(run, patch) };
      }
      case 'cable_car': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        const cableCar = (await this.gameConfig()).cableCar;
        if (!cableCar) return same;
        await this.presenter.playCableCar(effect.down);
        const to = effect.down ? cableCar.down : cableCar.up;
        await this.warp(to.map, null, to.x, to.y);
        return { run, pendingMoves: [], messageOpen: false };
      }
      case 'lady': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        // Las pantallas (mochila, preguntas) cierran antes el mensaje.
        if (messageOpen && /open_bag|open_case|show_question|get_answer|set_custom/.test(effect.action)) await this.presenter.closeMessage();
        await this.load();
        const outcome = await this.lady.run(effect.action, run.temps, run.selectedItem, effect.resultVar);
        const patched = (await this.engineReady()).patch(run, {
          temps: { ...run.temps, ...outcome.temps },
          strVars: outcome.strVars,
          ...(outcome.selectedItem !== undefined ? { selectedItem: outcome.selectedItem } : {}),
        });
        return { run: patched, pendingMoves: [], messageOpen: /open_bag|open_case|show_question|get_answer|set_custom/.test(effect.action) ? false : messageOpen };
      }
      case 'create_mon': {
        // createmon: 0, en el equipo; 1, en el PC; 2, no se ha podido.
        const id = speciesIdOf(effect.species);
        if (!effect.foe) {
          const result = await this.giveMon(id, effect.level, effect.species, !!effect.details.isEgg, effect.details, effect.slot);
          return { ...same, run: (await this.engineReady()).setResult(run, result) };
        }
        if (effect.slot < 6) this.createdFoes[effect.slot] = await this.makeMon(id, effect.level, effect.details, !!effect.details.isEgg);
        return { ...same, run: (await this.engineReady()).setResult(run, effect.slot < 6 ? 0 : 2) };
      }
      case 'wild_double': this.wildDouble = true; return same;
      // Solo cuenta al mirar si el entrenador ve al jugador.
      case 'cannot_see': return same;
      case 'door':
        // Se mueven mientras el guion sigue; waitdooranim las espera.
        if (!opts.silent) effect.doors.forEach(({ x, y }, i) => void this.doors.move(x, y, effect.look, i === 0 && (effect.look === 'open' || effect.look === 'close')));
        return same;
      case 'wait_door': await this.doors.wait(); return same;
      case 'world_order': {
        const engine = await this.engineReady();
        const out = await this.worldOrders.run(effect.name, effect.args, opts.silent);
        if (!out) this.events.publish({ type: 'script.unsupported', op: 'world', detail: effect.name });
        // Cada respuesta, en su variable: las temporales, en el guion; las demás, en la partida.
        const stored = Object.entries(out?.vars ?? {}).reduce((next, [name, value]) => this.storeVar(next, name, value), run);
        return { ...same, run: out?.strVars ? engine.patch(stored, { strVars: out.strVars }) : stored };
      }
      case 'multi_wild': {
        // Los salvajes que ha dejado hechos `createmon`, contra el jugador y su compañero.
        this.wildDouble = true;
        const { first, second } = this.takeFoes();
        const partner = await this.battlePartner(effect.partner);
        if (opts.silent || !first || !partner) return same;
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        await this.ensureVisible();
        const found = (mon: PokemonData): WildEncounter => ({ method: 'land', slot: { speciesId: mon.speciesId, minLevel: mon.level, maxLevel: mon.level, weight: 100 }, level: mon.level });
        this.session.suspendedScript = run;
        const started = await this.startBattle(found(first), {
          canEscape: true, origin: 'static', opponent: first, partner: { trainer: partner, whole: effect.whole },
          ...(second ? { second: { encounter: found(second), heldItem: null, opponent: second } } : {}),
        });
        if (!started) this.session.suspendedScript = null;
        return { run, pendingMoves: [], messageOpen: false, suspend: started };
      }
      case 'pick_party_mon': {
        const mode = PICK_MODES[effect.mode] ?? 'normal';
        const engine = await this.engineReady();
        const move = mode === 'move_tutor' ? engine.constantName('MOVE_', run.temps['VAR_0x8005'] ?? 0) : undefined;
        let slot = PARTY_SLOT_CANCEL;
        for (const [i, mon] of this.session.requirePlayer().data.party.entries()) {
          if (!(await this.suits(mode, mon, move ? MoveId(move.replace(/^MOVE_/, '').toLowerCase()) : null, run.temps))) continue;
          slot = i;
          break;
        }
        return { ...same, run: engine.patch(run, { temps: { VAR_0x8004: slot } }) };
      }
      case 'enter_code': {
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        const maxLength = (await this.gameConfig()).secretCodes?.length ?? CODE_LENGTH;
        const typed = opts.silent ? '' : await this.presenter.askText('', { initial: '', maxLength, naming: { kind: 'code' } });
        return { run: (await this.engineReady()).patch(run, { strVars: { 1: typed } }), pendingMoves: [], messageOpen: false };
      }
      case 'check_code': return { ...same, run: (await this.engineReady()).setResult(run, (await this.gameConfig()).secretCodes?.codes[effect.code] ?? 0) };
      case 'battle_opening':
        // Se junta con lo que ya se hubiera pedido para el mismo combate.
        this.session.nextOpening = joinOpenings(this.session.nextOpening, effect.opening);
        return same;
      case 'mon_order': return this.monOrder(effect, run, pendingMoves, messageOpen, opts);
      case 'wardrobe': {
        // Las que abren una pantalla esperan a que nadie se mueva y cierran el mensaje.
        if (!opts.silent && WARDROBE_SCREENS.has(effect.name)) {
          await Promise.all(pendingMoves);
          if (messageOpen) await this.presenter.closeMessage();
          messageOpen = false;
        }
        const out = await this.wardrobe.run(effect.name, effect.args, opts.silent);
        if (!out) this.events.publish({ type: 'script.unsupported', op: 'wardrobe', detail: effect.name });
        const stored = this.storeVar(run, effect.resultVar, out?.value);
        return { run: out?.strVars ? (await this.engineReady()).patch(stored, { strVars: out.strVars }) : stored, pendingMoves, messageOpen };
      }
      case 'voice_cry': return { ...same, run: this.storeVar(run, effect.resultVar, Number(await this.voiceCry(effect.name, opts.silent))) };
      case 'athletics': return this.athleticsCall(effect, run, pendingMoves, messageOpen, opts);
      case 'challenge': return this.challengeCall(effect, run, pendingMoves, messageOpen, opts);
      case 'field_special': {
        const towerConfig = (await this.gameConfig()).trainerTower;
        if (effect.action === 'trainer_tower.call' && towerConfig && this.trainerTower) return this.towerCall(towerConfig, run, pendingMoves, messageOpen, opts);
        const hillConfig = (await this.gameConfig()).trainerHill;
        if (effect.action === 'trainer_hill.call' && hillConfig && this.trainerHill && run.temps['VAR_0x8004'] === hillConfig.functions.postBattleText) {
          // ShowTrainerHillPostBattleText (ShowFieldMessageFromBuffer): la frase de después en el cuadro, que queda
          // abierto (el script espera el botón y lo cierra).
          const id = run.triggeredBy !== null ? this.trainerHill.trainerIdOf(run.triggeredBy) : null;
          const pages = id ? await this.trainerHill.speech(id, 'after') : [];
          if (opts.silent || pages.length === 0) return same;
          await Promise.all(pendingMoves);
          await this.presenter.showMessage(pages, { ask: 'none', waitForButton: false });
          return { run, pendingMoves: [], messageOpen: true };
        }
        const frontierConfig = (await this.gameConfig()).frontier;
        if (effect.action === 'tower.call' && frontierConfig && run.temps['VAR_0x8004'] === frontierConfig.towerFunctions?.['partnerMsg']) {
          // ShowPartnerCandidateMessage (ShowFieldMessage): el texto del candidato en el cuadro, que queda abierto (el
          // script espera con waitmessage / waitbuttonpress o pregunta).
          const msg = run.triggeredBy !== null ? await this.tower.partnerMessage(frontierConfig, run.temps['VAR_0x8005'] ?? 0, run.triggeredBy) : null;
          if (!msg || opts.silent) return same;
          const engine = await this.engineReady();
          const strVars = [...run.strVars];
          const ids = frontierConfig.partnerMsgIds ?? {};
          const mon = run.temps['VAR_0x8005'] === ids['mon1'] || run.temps['VAR_0x8005'] === ids['mon2Ask'];
          for (const [i, v] of Object.entries(msg.strVars)) strVars[Number(i)] = v;
          if (mon) {
            const move = await this.repository.getMove(String(msg.strVars[0] ?? '') as MoveId).catch(() => null);
            strVars[0] = move?.name ?? '';
            strVars[1] = this.speciesName(String(msg.strVars[1] ?? ''));
          }
          const patched = engine.patch(run, { strVars });
          const raw = (await this.load()).labels[msg.label];
          const player = this.session.requirePlayer();
          const pages = formatScriptText(raw?.kind === 'text' ? raw.text : '', { playerName: player.data.name, rivalName: '', strVars });
          await Promise.all(pendingMoves);
          await this.presenter.showMessage(pages, { ask: 'none', waitForButton: false });
          return { run: patched, pendingMoves: [], messageOpen: true };
        }
        if (effect.action === 'frontier.facility_battle') {
          const battle = await this.frontierBattle(effect.arg ?? 0);
          if (!battle) return same;
          return this.perform(battle, run, pendingMoves, messageOpen, opts);
        }
        if (effect.action === 'trainer_hill.battle') {
          // FacilityTrainerBattle (BattleSetup_ConfigureFacilityTrainerBattle): el entrenador del objeto que habla; si
          // ya está vencido, el script sigue (su frase de después); si no, su presentación y el combate.
          const battle = run.triggeredBy !== null ? await this.facilityBattle(run.triggeredBy) : null;
          const pyramidId = (battle as { pyramidLocalId?: number } | null)?.pyramidLocalId;
          if (pyramidId !== undefined) {
            // MarkPyramidTrainerAsBattled: ya vencido no vuelve a luchar.
            const flags = Number(this.frontier.state().extra?.['pyramidTrainerFlags'] ?? 0);
            if (flags & (1 << (pyramidId - 1))) return same;
            this.pyramid.markTrainer(pyramidId);
            const st = this.session.objects.get(pyramidId);
            if (st && st.event.kind === 'trainer') (st as { event: MapObjectEvent }).event = { ...st.event, sightRange: 0 };
          }
          if (!battle || (pyramidId === undefined && this.session.requirePlayer().hasFlag(trainerFlag(battle.trainer)))) return same;
          return this.perform(battle, run, pendingMoves, messageOpen, opts);
        }
        const after = await this.fieldSpecial(effect.action, run, opts.silent ?? false, effect.resultVar);
        // Un special que deja un mensaje en pantalla (ShowFieldMessage: la pista de la Pirámide) lo cierra closemessage.
        const opened = this.specialOpenedMessage;
        this.specialOpenedMessage = false;
        return { ...same, run: after, messageOpen: same.messageOpen || opened };
      }
      case 'contest_painting': {
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        const painting = await this.contest.painting(effect.id);
        if (painting && !opts.silent) await this.presenter.showContestPainting?.(painting);
        return { run, pendingMoves: [], messageOpen: false };
      }
      case 'move_deleter': {
        const index = run.temps['VAR_0x8004'] ?? 0;
        const slot = run.temps['VAR_0x8005'] ?? 0;
        const player = this.session.requirePlayer();
        const mon = player.data.party[index];
        const engine = await this.engineReady();
        if (!mon) return same;
        const setResult = (value: number): ScriptRun => engine.patch(run, { temps: { ...run.temps, VAR_RESULT: value } });
        switch (effect.action) {
          case 'move_deleter.count':
            return { ...same, run: setResult(mon.moves.length) };
          case 'move_deleter.choose': {
            // MoveDeleterChooseMoveToForget: la ficha en modo elegir movimiento (sin movimiento nuevo); B = MAX_MON_MOVES.
            if (opts.silent) return same;
            if (messageOpen) await this.presenter.closeMessage();
            const chosen = await this.presenter.chooseMoveToForget({ mon, moveId: '' as MoveId, unforgettable: [] });
            const value = chosen >= 0 && chosen < mon.moves.length ? chosen : 4;
            return { run: engine.patch(run, { temps: { ...run.temps, VAR_0x8005: value } }), pendingMoves: [], messageOpen: false };
          }
          case 'move_deleter.buffer': {
            const species = await this.repository.getSpecies(mon.speciesId).catch(() => null);
            const moveId = mon.moves[slot]?.moveId;
            const move = moveId ? await this.repository.getMove(moveId).catch(() => null) : null;
            const strVars = [...run.strVars];
            strVars[0] = mon.nickname ?? species?.name.toUpperCase() ?? String(mon.speciesId);
            strVars[1] = move?.name ?? '';
            return { ...same, run: engine.patch(run, { strVars }) };
          }
          case 'move_deleter.last_surf': {
            // IsLastMonThatKnowsSurf: Surf no se puede borrar si nadie más del equipo ni del PC lo sabe.
            const surf = (await this.gameConfig()).fieldMoves['FIELD_MOVE_SURF']?.move ?? 'surf';
            if (String(mon.moves[slot]?.moveId) !== surf) return { ...same, run: setResult(0) };
            const knows = (p: PokemonData | null | undefined): boolean => !!p && p.moves.some((m) => String(m.moveId) === surf);
            const others = player.data.party.some((p, i) => i !== index && knows(p)) || player.data.boxes.some((box) => box.some(knows));
            return { ...same, run: setResult(others ? 0 : 1) };
          }
          case 'move_deleter.forget': {
            const moves = mon.moves.filter((_, i) => i !== slot);
            const updated = player.withParty(player.data.party.map((p, i) => PokemonInstance.create(i === index ? { ...p, moves } : p)));
            if (updated.ok) this.session.player = updated.value;
            return same;
          }
          default:
            return same;
        }
      }
      case 'rotating_gate': {
        // RotatingGate_InitPuzzle / _InitPuzzleAndGraphics (las puertas se dibujan aunque el script sea silencioso).
        const cfg = (await this.gameConfig()).rotatingGates;
        const mapId = this.session.requireMap().id;
        const puzzle = cfg?.puzzles[mapId];
        if (!cfg || !puzzle) return same;
        if (!effect.show || this.session.rotatingGates?.mapId !== mapId) this.session.rotatingGates = { mapId, orientations: puzzle.map((g) => g.orientation) };
        if (effect.show) {
          const orientations = this.session.rotatingGates.orientations;
          await this.presenter.showRotatingGates(puzzle.map((g, i) => ({ x: g.x, y: g.y, sheet: cfg.sprites[g.shape]?.sheet ?? '', size: cfg.sprites[g.shape]?.size ?? 32, orientation: orientations[i] ?? g.orientation })));
        }
        return same;
      }
      case 'party_has_type': {
        let found = false;
        for (const mon of this.session.requirePlayer().data.party) {
          if (mon.isEgg) continue;
          const species = await this.repository.getSpecies(mon.speciesId).catch(() => null);
          if (species?.types.some((t) => t === effect.type)) found = true;
        }
        const patched = (await this.engineReady()).patch(run, { temps: { ...run.temps, VAR_RESULT: found ? 1 : 0 } });
        return { ...same, run: patched };
      }
      case 'random_result': {
        const patched = (await this.engineReady()).patch(run, { temps: { ...run.temps, VAR_RESULT: this.random.nextInt(effect.max) } });
        return { ...same, run: patched };
      }
      case 'random_flag': {
        const player = this.session.requirePlayer();
        this.session.player = this.random.nextInt(Math.max(1, effect.chance)) === 0 ? player.setFlag(effect.flag) : player.clearFlag(effect.flag);
        return same;
      }
      case 'object_descend': {
        const target = this.resolve(effect.target);
        if (opts.silent || target === null || target === 'player') return same;
        await this.presenter.descendObject(target, effect.pixelsPerFrame);
        return same;
      }
      case 'special_evolution': {
        if (opts.silent || !this.evolution) return same;
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        const evolved = await this.evolution.special({ kind: 'script', trigger: effect.trigger }, effect.canStop, !effect.multiple);
        // EVO_EVENT_IMPOSSIBLE (0) o EVO_EVENT_SUCCESSFUL (2); con varios, cuántos.
        const result = effect.multiple ? evolved : evolved > 0 ? 2 : 0;
        return { run: (await this.engineReady()).setResult(run, result), pendingMoves: [], messageOpen: false };
      }
      case 'sound_loop': {
        // LoopWingFlapSE: suena ya y, sin que el script lo espere, las demás veces.
        if (opts.silent) return same;
        this.audio.playSound(effect.sound);
        void (async () => {
          for (let i = 1; i < effect.times; i++) {
            await this.presenter.delay((effect.frames * 1000) / 60);
            this.audio.playSound(effect.sound);
          }
        })();
        return same;
      }
      case 'shatter': {
        const shatter = (await this.gameConfig()).field.shatters?.[effect.effect];
        const target = this.resolve(effect.target);
        if (!shatter || target === null || target === 'player') return same;
        const state = this.session.objects.get(target);
        // RemoveObjectEventByLocalIdAndMap: al acabar se quita y su flag lo deja oculto.
        if (state) state.visible = false;
        if (state?.event.hideFlag) this.session.player = this.session.requirePlayer().setFlag(state.event.hideFlag);
        if (opts.silent) return same;
        this.audio.playSound(shatter.rumbleSound);
        this.pendingShatter = (async () => {
          await this.presenter.shatterObject?.(target, shatter, () => this.audio.playSound(shatter.burstSound));
          await this.presenter.setObjectVisible(target, false, null);
        })();
        return same;
      }
      case 'wait_shatter':
        await this.pendingShatter;
        this.pendingShatter = null;
        return same;
      case 'falling_sprite':
        if (!opts.silent) await this.presenter.playFallingSprite(effect.sprite);
        return same;
      case 'camera_shake':
        if (opts.silent) return same;
        if (effect.sound !== null) this.audio.playSound(effect.sound ?? 'se_m_strength');
        await this.presenter.shakeCamera(effect);
        return same;
      case 'fade': {
        if (opts.silent) return same;
        // BeginNormalPaletteFade: la paleta va de 2 en 2 (8 pasos y el último), cada paso de (speed + 1) fotogramas.
        const ms = effect.speed === undefined ? 250 : (9 * (effect.speed + 1) * 1000) / 60;
        const white = effect.white === true;
        if (effect.to === 'black' && !this.screenFaded) await this.presenter.fadeOut(ms, white);
        if (effect.to === 'clear' && this.screenFaded) await this.presenter.fadeIn(ms, white);
        this.screenFaded = effect.to === 'black';
        return same;
      }
      case 'sparkle':
        if (!opts.silent) this.pendingSparkle = this.presenter.playFieldEffect('sparkle', { x: effect.x, y: effect.y }, 0);
        return same;
      case 'wait_sparkle':
        await this.pendingSparkle;
        this.pendingSparkle = null;
        return same;
      case 'particles':
        // Se ven mientras el guion sigue: solo se espera cuando él lo pide.
        if (opts.silent) return same;
        if (effect.action === 'play') await this.presenter.playParticles?.(effect.group, effect.emitter, effect.mirrored);
        else if (effect.action === 'wait') await this.presenter.waitParticles?.();
        else await this.presenter.clearParticles?.(effect.group);
        return same;
      case 'records_board': {
        // Task_ShowPokemonJumpRecords / Task_ShowDodrioBerryPickingRecords: la ventana hasta pulsar A o B.
        const board = (await this.gameConfig()).specials.recordBoards?.[effect.board];
        if (!board || opts.silent || !this.presenter.showRecordsBoard) return same;
        const records = this.session.requirePlayer().data.minigameRecords ?? {};
        await this.presenter.showRecordsBoard({
          title: textPages(board.title).join(' '),
          top: board.top,
          height: board.height,
          numberPad: board.numberPad,
          rows: board.rows.map((r) => ({ text: textPages(r.text).join('\n'), value: String(records[r.record] ?? 0), textY: r.textY, numberY: r.numberY })),
        });
        return same;
      }
      case 'heal_machine': {
        if (opts.silent) return same;
        const config = await this.gameConfig();
        const machine = config.field.ballMachines?.[effect.machine];
        const party = this.session.requirePlayer().data.party;
        const count = machine?.countEggs ? party.length : party.filter((m) => !m.isEgg).length;
        const fanfare = (): void => {
          if (machine?.fanfare && config.audio.heal) this.pendingFanfare = this.audio.playFanfare(config.audio.heal);
        };
        if (machine && this.presenter.playHealMachine) {
          this.pendingHealMachine = this.presenter.playHealMachine(count, machine, { ball: () => void this.audio.playSound(machine.ballSound), fanfare });
        } else fanfare();
        return same;
      }
      case 'braille':
        if (opts.silent) return same;
        await this.presenter.showBraille?.(effect.codes, { wait: effect.wait, ...((await this.gameConfig()).field.brailleInDialog ? { dialog: true } : {}) });
        return same;
      case 'braille_cursor':
        if (!opts.silent) this.presenter.brailleCursor?.(effect.at);
        return same;
      case 'tile_cycle': {
        const cycle = (await this.gameConfig()).specials.tileCycles?.[effect.special];
        if (!cycle) return same;
        // También antes de dibujar el mapa (ON_RESUME): queda pedido para él.
        const has = (flag: string): boolean => this.session.player?.hasFlag(flag) ?? false;
        const map = String(this.session.requirePlayer().mapId);
        this.presenter.playTileCycle?.(cycle.maps?.[map] ?? cycle.cycle, map, () => (has(cycle.settle) ? 'settle' : has(cycle.run) && !has(cycle.pause) ? 'run' : 'wait'), !has(cycle.stop));
        return same;
      }
      case 'braille_close':
        if (!opts.silent) await this.presenter.closeBraille?.();
        return same;
      case 'wait_heal_machine':
        // PokeballGlowEffect_WaitForSound: las bolas se quitan y se espera a que acabe la sintonía.
        await this.pendingHealMachine;
        this.pendingHealMachine = null;
        await this.pendingFanfare;
        this.pendingFanfare = null;
        return same;
      case 'audio':
        if (!opts.silent) await this.playAudio(effect.action, effect.id);
        return same;
      case 'nickname': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        await this.ensureVisible();
        // ChangePokemonNicknameWithCallback: el mote anterior queda en STR_VAR_3.
        // Sin Pokémon elegido, el último del equipo (Common_EventScript_GetGiftMonPartySlot).
        const party = this.session.requirePlayer().data.party;
        const target: StorageLoc = effect.mon ?? { area: 'party', index: party.length - 1 };
        const before = Storage.monAt(this.session.requirePlayer(), target);
        const previous = before ? before.nickname ?? this.speciesName(before.speciesId) : '';
        await this.renameMon(target);
        return { run: (await this.engineReady()).patch(run, { strVars: { 2: previous } }), pendingMoves: [], messageOpen: false };
      }
      case 'daycare': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        // Los specials con menú o escena cierran antes el mensaje abierto.
        if (messageOpen && (effect.action === 'daycare.level_menu' || effect.action === 'egg.hatch')) await this.presenter.closeMessage();
        const outcome = await this.daycare.run(effect.action, run.temps, effect.resultVar);
        const patched = (await this.engineReady()).patch(run, { temps: outcome.temps, strVars: outcome.strVars });
        const closed = effect.action === 'daycare.level_menu' || effect.action === 'egg.hatch';
        return { run: patched, pendingMoves: [], messageOpen: closed ? false : messageOpen };
      }
      case 'secret_base': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        // Los que cambian de mapa o abren el menú de adornos cierran antes el mensaje.
        const closes = ['secret_base.enter', 'secret_base.enter_new', 'secret_base.clear_and_leave', 'secret_base.move_out', 'decoration.menu'].includes(effect.action);
        if (closes && messageOpen) await this.presenter.closeMessage();
        const outcome = await this.secretBases.run(effect.action, run.temps, effect.resultVar);
        const engine = await this.engineReady();
        const patched = engine.patch(run, { temps: outcome.temps, strVars: outcome.strVars });
        // DecorationMenuAction_Cancel: el menú de adornos de la base acaba volviendo al menú del PC.
        const after = effect.action === 'decoration.menu' ? (await this.gameConfig()).secretBases?.scripts.pcCancel : undefined;
        if (after) return { run: engine.start(after, run.triggeredBy, patched.temps), pendingMoves: [], messageOpen: false };
        return { run: patched, pendingMoves: [], messageOpen: closes ? false : messageOpen };
      }
      case 'field_animation': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        // El mensaje se queda (el PC de la base parpadea con "… encendió el PC." a la vista).
        await this.secretBases.fieldAnimation(effect.name, effect.partySlot);
        return { run, pendingMoves: [], messageOpen };
      }
      case 'tv': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        const outcome = await this.tv.run(effect.action, run.temps, effect.resultVar, this.hour());
        if (outcome.messageOpen && messageOpen) await this.presenter.closeMessage();
        const patched = (await this.engineReady()).patch(run, { temps: outcome.temps, strVars: outcome.strVars });
        return { run: patched, pendingMoves: [], messageOpen: outcome.messageOpen || messageOpen };
      }
      case 'time_events':
        await this.dailyEvents(await this.gameConfig());
        return same;
      case 'wall_clock': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        await this.ensureVisible();
        // Reloj de pared (wallclock.c): el motor usa la hora del sistema; "ponerlo en hora" solo lo marca como hecho.
        const config = await this.gameConfig();
        if (effect.set && config.flags.clockSet) this.session.player = this.session.requirePlayer().setFlag(config.flags.clockSet);
        const now = new Date(this.clock?.now() ?? Date.now());
        const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        await this.presenter.showMessage(textPages(effect.set ? 'clock.set' : 'clock.shows', { time }), { ask: 'none' });
        await this.presenter.closeMessage();
        return { run, pendingMoves: [], messageOpen: false };
      }
      case 'easy_chat': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        const keepMessage = effect.action === 'easy_chat.profile';
        if (messageOpen && (keepMessage || effect.action === 'easy_chat.screen')) await this.presenter.closeMessage();
        const outcome = await this.easyChat.run(effect.action, effect.type, effect.index ?? 0);
        const patched = (await this.engineReady()).patch(run, { temps: outcome.temps, strVars: outcome.strVars });
        return { run: patched, pendingMoves: [], messageOpen: outcome.messageOpen || (messageOpen && !keepMessage && effect.action !== 'easy_chat.screen') };
      }
      case 'password': {
        // Al escribir, la pantalla tapa el mapa: antes se cierra el cuadro de texto.
        if (opts.silent) return same;
        if (messageOpen && effect.action === 'write') await this.presenter.closeMessage();
        const { value, words } = await this.easyChat.password(effect.action, effect.args);
        // Las palabras, cada una a su variable; y el resultado.
        const written = (words ?? []).reduce((now, word, i) => this.storeVar(now, effect.vars[i] ?? null, word), run);
        return { run: this.storeVar(written, effect.resultVar, value), pendingMoves, messageOpen: messageOpen && effect.action !== 'write' };
      }
      case 'trendy_phrase': {
        if (opts.silent) return same;
        const outcome = await this.easyChat.trendy(effect.action, run);
        return { ...same, run: (await this.engineReady()).patch(run, { temps: outcome.temps, strVars: outcome.strVars }) };
      }
      case 'pokedex_rating': {
        if (opts.silent) return same;
        const [data, config] = await Promise.all([this.repository.getMatchCall().catch(() => null), this.gameConfig()]);
        const ratings = data?.professor.ratings ?? [];
        // Los singulares capturados no cuentan (GetPokedexRatingText).
        const caught = pokedexSummary(this.session.requirePlayer(), await this.allSpecies(), config.regionalDexSize).ratingCaught;
        const label = ratings[pokedexRatingIndex(Math.min(effect.caught, caught), config.regionalDexSize, ratings.length)];
        const text = label ? data?.texts[label] ?? '' : '';
        if (!text) return same;
        const player = this.session.requirePlayer();
        const pages = formatScriptText(text, { playerName: player.data.name, rivalName: rivalNameOf(config, player.data), strVars: run.strVars });
        await this.presenter.showMessage(pages, { ask: 'none' });
        return { ...same, messageOpen: true };
      }
      case 'field_effect': {
        if (opts.silent) return same;
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        await this.fieldEffect(effect.effect, effect.partySlot, effect.noPose);
        // Segar hierba no devuelve el control al script (su waitstate no se despierta): termina ahí.
        if (effect.effect === 'cut_grass') {
          const next = this.afterCutGrass;
          this.afterCutGrass = null;
          return { run: next ? (await this.engineReady()).start(next, null) : { ...run, done: true }, pendingMoves: [], messageOpen: false };
        }
        return { run, pendingMoves: [], messageOpen: false };
      }
      case 'wild_encounter': {
        // RockSmashWildEncounter: VAR_RESULT = 1 si empieza un combate (el script sigue después).
        const engine = await this.engineReady();
        // Con objetos en las rocas, ya se ha decidido que salga (rockSmashRNG).
        const guaranteed = feature(await this.gameConfig(), 'rockSmash.items') !== 'none';
        // Del árbol sacudido cae lo que diga su propia tabla, siempre que ahí viva alguien; de la roca, lo que diga el mapa.
        const shaken = effect.method === 'shake_tree';
        const where = shaken ? await this.shakenTreeMap() : this.session.requireMap();
        const encounter = opts.silent || !where ? null : this.overworld.rollEncounter(this.session.requirePlayer(), where, effect.method, this.random, { ...(guaranteed || shaken ? { guaranteed: true } : {}), context: await this.encounterContext(true) });
        if (!encounter) return { ...same, run: engine.setResult(run, 0) };
        await Promise.all(pendingMoves);
        if (messageOpen) await this.presenter.closeMessage();
        const resumed = engine.setResult(run, 1);
        this.session.suspendedScript = resumed;
        const started = await this.startBattle(encounter, { canEscape: true, mayPair: true });
        if (!started) {
          this.session.suspendedScript = null;
          return { run: engine.setResult(run, 0), pendingMoves: [], messageOpen: false };
        }
        return { run: resumed, pendingMoves: [], messageOpen: false, suspend: true };
      }
      case 'wait_state':
        // Tras un warp, waitstate detiene el script y nadie lo reanuda (ScriptContext_Stop: el mapa nuevo empieza con
        // su propio contexto); lo que siga en la etiqueta no se ejecuta (WarpToLobbyWon de las Carpas cae en
        // PauseChallenge).
        if (this.warpedRun && this.warpedRun.stack.length > 0 && this.warpedRun.stack[0]?.label === run.stack[0]?.label) {
          this.warpedRun = null;
          return { ...same, run: { ...run, stack: [], done: true } };
        }
        this.warpedRun = null;
        // El cambio de mapa de las bases secretas espera aquí (EnterSecretBase solo crea su tarea); el efecto de los
        // orbes, a que termine de crecer.
        if (!opts.silent) await this.secretBases.flushPending();
        await this.pendingState;
        this.pendingState = null;
        return same;
      case 'unsupported':
        this.events.publish({ type: 'script.unsupported', op: effect.op, detail: effect.detail });
        return same;
    }
  }

  /** Pone o quita música, fanfarrias y sonidos. */
  private async playAudio(action: AudioAction, id: string | null): Promise<void> {
    switch (action) {
      case 'music':
        if (id) this.audio.playMusic(id);
        return;
      case 'fade_music':
        if (id) this.audio.playMusic(id, { fadeMs: CHANGE_FADE_MS });
        return;
      case 'default_music':
        this.playMapMusic();
        return;
      case 'fade_out_music':
        // FadeOutBGMTemporarily(4 × velocidad): el script espera a que esté en silencio.
        await this.audio.fadeMusic?.('out', FADE_STEP_MS * 4 * (Number(id) || 1));
        return;
      case 'fade_in_music':
        void this.audio.fadeMusic?.('in', FADE_STEP_MS * 4 * (Number(id) || 1));
        return;
      case 'fade_default_music':
        this.playMapMusic(CHANGE_FADE_MS);
        return;
      case 'sound':
        if (id) this.audio.playSound(id);
        return;
      case 'fanfare':
        if (id) this.pendingFanfare = this.audio.playFanfare(id);
        return;
      case 'wait_fanfare':
        await this.pendingFanfare;
        this.pendingFanfare = null;
        return;
      case 'cry': {
        // playmoncry VAR_x: la variable tiene el número de especie (nacional), no su nombre.
        const species = id && /^\d+$/.test(id) ? [...this.speciesNumbers].find(([, n]) => n === Number(id))?.[0] ?? null : id;
        if (species) this.pendingCry = this.audio.playCry(species);
        return;
      }
      case 'wait_cry':
        await this.pendingCry;
        this.pendingCry = null;
        return;
    }
  }

  /**
   * Si un movimiento de script ha dejado al jugador fuera del mapa, se siguen las
   * conexiones (como cuando el GBA tiene cargados los mapas vecinos) hasta el mapa
   * donde está de verdad, y se muestra con un fundido.
   */
  private async followConnectionsIfOutside(): Promise<void> {
    let map = this.session.requireMap();
    const start = this.session.requirePlayer();
    let { x, y } = start.position;
    if (map.contains(start.position)) return;
    // Fuera por dos lados (el barco a Slateport cruza varias rutas): se buscan las conexiones
    // (en profundidad, pocas) hasta un mapa que contenga la posición.
    const search = async (from: WorldMap, px: number, py: number, depth: number, seen: Set<string>): Promise<{ map: WorldMap; x: number; y: number } | null> => {
      if (from.contains(TilePosition.of(px, py))) return { map: from, x: px, y: py };
      if (depth >= 6) return null;
      const { width, height } = from.data;
      const out: Direction[] = [];
      if (py < 0) out.push('up');
      if (py >= height) out.push('down');
      if (px < 0) out.push('left');
      if (px >= width) out.push('right');
      for (const direction of out) {
        const connection = from.connection(direction);
        if (!connection || seen.has(connection.mapId)) continue;
        const next = await this.repository.getMap(connection.mapId).catch(() => null);
        if (!next) continue;
        let nx = px;
        let ny = py;
        if (direction === 'down') {
          ny -= height;
          nx -= connection.offset;
        } else if (direction === 'up') {
          ny += next.data.height;
          nx -= connection.offset;
        } else if (direction === 'right') {
          nx -= width;
          ny -= connection.offset;
        } else {
          nx += next.data.width;
          ny -= connection.offset;
        }
        const found = await search(next, nx, ny, depth + 1, new Set([...seen, next.id]));
        if (found) return found;
      }
      return null;
    };
    const found = await search(map, x, y, 0, new Set([map.id]));
    if (!found) return;
    ({ map, x, y } = found);
    if (map.id === this.session.requireMap().id || !map.contains(TilePosition.of(x, y))) return;
    const from = this.session.requireMap().id;
    this.session.player = start.moveTo(map.id, TilePosition.of(x, y), start.facing);
    await this.presenter.fadeOut(250);
    const effective = await this.prepareMap(map);
    await this.presenter.showMap(effective, this.session.requirePlayer());
    await this.presenter.fadeIn(250);
    this.events.publish({ type: 'map.changed', from, to: map.id, position: { x, y }, facing: start.facing, via: 'connection' });
  }

  /** Metatile actual de una casilla (con los cambios de los scripts). */
  private metatileAt(x: number, y: number): number | undefined {
    const map = this.session.requireMap();
    const override = this.session.tileOverrides.get(`${x},${y}`);
    if (override) return override.metatile;
    if (x < 0 || y < 0 || x >= map.data.width || y >= map.data.height) return undefined;
    return map.data.metatileIds?.[y * map.data.width + x];
  }

  /** Casillas que cambian con un special de `metatileRemaps` (calculadas sobre el estado anterior). */
  private remapMetatiles(remap: MetatileRemap, selected: number): MetatileChange[] {
    const changes = new Map<string, MetatileChange>();
    const put = (x: number, y: number, metatile: number, impassable: boolean) => changes.set(`${x},${y}`, { x, y, metatile, impassable });
    remap.select?.coords.forEach((c, i) => put(c.x, c.y, i === selected ? remap.select!.selected : remap.select!.other, false));
    for (const c of remap.fixed?.coords ?? []) put(c.x, c.y, remap.fixed!.set.metatile, remap.fixed!.set.impassable);
    const area = remap.area;
    if (area && remap.rules) {
      for (let y = area.y0; y < area.y1; y++) {
        for (let x = area.x0; x < area.x1; x++) {
          const current = this.metatileAt(x, y);
          const rule = remap.rules.find((r) => r.from === current);
          if (!rule) continue;
          // Como en el original, la casilla de encima ya puede haber cambiado en esta pasada.
          const above = changes.get(`${x},${y - 1}`)?.metatile ?? this.metatileAt(x, y - 1);
          const to = rule.ifAbove === undefined || above === rule.ifAbove ? rule.to : rule.elseTo ?? rule.to;
          put(x, y, to.metatile, to.impassable);
        }
      }
    }
    return [...changes.values()];
  }

  /** Dulce Aroma o Miel (StartSweetScentFieldEffect): el aviso y un salvaje de la casilla, o el script de que no ha servido. */
  async sweetScent(message: readonly string[]): Promise<Result<void>> {
    const player = this.session.requirePlayer();
    const map = this.session.requireMap();
    const method = encounterMethodHere(player, map);
    const encounter = method ? this.overworld.rollEncounter(player, map, method, this.random, { guaranteed: true, context: await this.encounterContext() }) : null;
    if (!encounter) {
      const fail = (await this.gameConfig()).field.scripts.sweetScentFail;
      if (fail) await this.run(fail);
      return ok(undefined);
    }
    await this.presenter.showMessage(message, { ask: 'none' });
    await this.presenter.closeMessage();
    await this.startBattle(encounter, { canEscape: true });
    return ok(undefined);
  }

  /** Objetos que se usan en el mapa con su propio script o efecto: Miel, Mapa y Enlace a la Caja. */
  async useFieldItem(item: Item): Promise<Result<void>> {
    if (item.effect.kind === 'honey') {
      const player = this.session.requirePlayer();
      const removed = player.inventory.remove(item.pocket, item.id);
      if (!removed.ok) return removed;
      this.session.player = player.withInventory(removed.value);
      this.events.publish({ type: 'inventory.changed', itemId: item.id, quantity: removed.value.quantityOf(item.id), inventory: removed.value.toJSON() });
      return this.sweetScent(textPages('gText_PlayerUsedVar2', { PLAYER: player.data.name, STR_VAR_2: item.name }));
    }
    const script = item.effect.kind === 'field_script' ? (await this.gameConfig()).field.scripts[item.effect.script] : undefined;
    if (!script) return err(domainError('item.not_usable_here', `${item.name} no se puede usar ahora`));
    await this.run(script);
    return ok(undefined);
  }

  /** Añade un objeto (ITEM_*) a la mochila; devuelve el objeto o null si no existe. */
  private async addItem(constant: string, quantity: number): Promise<Item | null> {
    const item = await this.repository.getItem(ItemId(constant.replace(/^ITEM_/, '').toLowerCase())).catch(() => null);
    if (!item) return null;
    const player = this.session.requirePlayer();
    if (pyramidBagFull(player, String(item.id), quantity)) return null;
    const added = player.inventory.add(item.pocket, item.id, quantity);
    if (added.ok) {
      this.session.player = player.withInventory(added.value);
      this.events.publish({ type: 'inventory.changed', itemId: item.id, quantity: added.value.quantityOf(item.id), inventory: added.value.toJSON() });
      this.recap?.obtained(String(item.id));
    }
    return item;
  }

  /** Cura al equipo por completo (PS, estado y PP). */
  private async healParty(): Promise<void> {
    // HealPlayerParty: curarse vuelve a cargar el Teraorbe, si se lleva.
    const base = this.session.requirePlayer();
    const charge = teraCharge(base, await this.gameConfig());
    const player = charge ? base.setFlag(charge) : base;
    const moves = await this.repository.getAllMoves();
    const heal = (p: PokemonData): PokemonData => fullyHealed(p, moves);
    const healed = player.data.party.map(heal);
    const result = player.withParty(healed.map((p) => PokemonInstance.create(p)));
    if (!result.ok) return;
    // HealPlayerBoxes (OW_PC_HEAL >= GEN_8): al guardarlos en el PC ya no se curan, así que la curación llega también
    // a las cajas. Los huevos no tienen nada que curar.
    const healBoxes = (await this.gameConfig()).field.healBoxes === true;
    this.session.player = healBoxes
      ? result.value.with({ boxes: result.value.data.boxes.map((box) => box.map((m) => (m && !m.isEgg ? heal(m) : m))) })
      : result.value;
  }

  /**
   * Derrota: el equipo se cura y el jugador reaparece en el último lugar de
   * curación (setrespawn) o, si no hay, en su casa (DoWhiteOut).
   */
  private async whiteOut(forfeited = false): Promise<void> {
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    const home = genderedValue(config.playerHome, player.data.gender);
    const locations = await this.repository.getHealLocations().catch(() => []);
    const target = locations.find((l) => l.id === (player.data.respawn ?? home)) ?? locations.find((l) => l.id === home);
    // DoWhiteOut: EventScript_WhiteOut (reinicia el Alto Mando, recoloca al señor Briney…) y se cura el equipo.
    const before = config.field.whiteout?.beforeScript;
    if (before) await this.execute(before, null, { silent: true });
    await this.healParty();
    this.session.player = resetBattleFeatures(config, this.session.requirePlayer());
    this.followers.onWhiteOut();
    this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party });
    // Dentro de una zona Safari queda apuntado y, si es de las que echan, se vuelve a su entrada: lo que se diga allí lo pone su guion.
    const { safari } = config;
    const zone = activeSafari(config, player);
    if (zone && safari?.whiteout) this.session.player = this.session.requirePlayer().setVar(safari.whiteout.variable, safari.whiteout.value);
    if (safari && zone?.leavesOnWhiteout && zone.exit) {
      this.session.player = leaveSafari(this.session.requirePlayer(), safari);
      if (safari.whiteout) await this.presenter.showWhiteoutMessage?.(textPages(safari.whiteout.text, { PLAYER: player.data.name }));
      await this.warp(zone.exit.map, zone.exit.warp, null, null);
      this.events.publish({ type: 'player.updated', player: this.session.requirePlayer().toJSON() });
      await this.checkFrameScripts();
      return;
    }
    const cutscene = config.field.whiteout?.cutscene;
    const withScene = cutscene && target && (target.healer || target.home);
    if (target) {
      this.session.player = this.session.requirePlayer().face('up');
      if (withScene && this.presenter.showWhiteoutMessage) {
        // FieldCB_RushInjuredPokemonToCenter: con la pantalla en negro, el texto del jugador que corre al Centro (o a
        // casa); luego aparece el mapa y quien cura habla (EventScript_AfterWhiteOutHeal / ...MomHeal).
        await this.presenter.showWhiteoutMessage(textPages((forfeited ? (target.home ? cutscene.homeForfeitText : cutscene.centerForfeitText) : null) ?? (target.home ? cutscene.homeText : cutscene.centerText), { PLAYER: player.data.name }));
      }
      await this.warp(target.mapId, null, target.x, target.y);
    } else {
      this.playMapMusic();
    }
    this.events.publish({ type: 'player.updated', player: this.session.requirePlayer().toJSON() });
    if (withScene && target && cutscene) {
      // gSpecialVar_LastTalked = la enfermera (SetWhiteoutRespawnWarpAndHealerNPC).
      const healer = target.healer ? this.localIdOf(target.healer) : undefined;
      await this.execute(target.home ? cutscene.homeScript : cutscene.centerScript, healer ?? null, { silent: false, strVars: { 0: cutscene.professor ?? '' } });
    }
  }

  /** Los sitios a los que se puede volar desde el mapa (OW_FLAG_POKE_RIDER), si se puede desde aquí. */
  async mapFlights(): Promise<FlyMapRequest['destinations']> {
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    if (!featureOn(config, 'fly.fromMapFlag', player) || !config.field.flyMapTypes.includes(this.session.requireMap().data.mapType ?? '')) return [];
    return config.field.flyDestinations.map((d) => ({ name: d.name, section: d.section ?? '', visited: player.hasFlag(d.visitedFlag) }));
  }

  /** Vuela a una ciudad visitada, sin que salga ningún Pokémon (gSkipShowMonAnim). */
  async flyToSection(section: string): Promise<Result<void>> {
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    const allowed = (await this.mapFlights()).some((d) => d.section === section && d.visited);
    const d = config.field.flyDestinations.find((x) => x.section === section);
    if (!allowed || !d) return err(domainError('field_move.cant_use', 'No se puede usar aquí.'));
    const healId = player.data.gender === 'female' ? d.femaleHealLocation ?? d.healLocation : d.healLocation;
    const heal = (await this.repository.getHealLocations().catch(() => [])).find((h) => h.id === healId);
    const point = heal?.fly ?? (heal ? { mapId: heal.mapId, x: heal.x, y: heal.y } : null);
    if (!point) return err(domainError('field_move.cant_use', 'No se puede usar aquí.'));
    await this.escapeWarp(point, config, 'fly');
    return ok(undefined);
  }

  // ---- el Zahorí de Rubí Omega y Zafiro Alfa (oras_dowse.c)

  private dowsingState: DowsingState | null = null;

  /** ¿Lo lleva puesto? Con él no se corre. */
  get dowsing(): boolean {
    return this.session.player?.data.dowsing === true;
  }

  /** Task_UseORASDowsingMachine: ponérselo (bajando de la bici) o guardarlo. */
  private async toggleDowsing(flag: string): Promise<Result<void>> {
    let player = this.session.requirePlayer();
    if (player.data.dowsing) return this.endDowsing().then(() => ok(undefined));
    if (isOnBike(player.data.movementMode)) {
      await this.useBike(player.data.movementMode === 'mach_bike' ? 'mach' : 'acro');
      player = this.session.requirePlayer();
    }
    player = player.with({ dowsing: true });
    this.session.player = flag === '*' ? player : player.setFlag(flag);
    await this.updateDowsing();
    return ok(undefined);
  }

  /** EndORASDowsing: al montar en algo, entrar en combate o guardarlo. */
  async endDowsing(): Promise<void> {
    const player = this.session.player;
    if (!player?.data.dowsing) return;
    const flag = feature(await this.gameConfig(), 'dowsing.flag');
    const off = player.with({ dowsing: false });
    this.session.player = flag && flag !== '*' ? off.clearFlag(flag) : off;
    this.dowsingState = null;
    await this.presenter.showDowsing?.(null);
  }

  /** UpdateDowseState, tras cada paso o giro. `quiet`: mientras se recoge un objeto no se mueve. */
  async updateDowsing(quiet = false): Promise<void> {
    const player = this.session.player;
    if (!player?.data.dowsing || this.session.mode !== 'overworld') return;
    if (player.data.movementMode !== 'walk') return this.endDowsing();
    const sounds = feature(await this.gameConfig(), 'dowsing.sounds');
    const state = quiet ? 'none' : dowsingState(closestHiddenItem(player, this.session.effectiveMap(), await this.mapNeighbours()), player.facing);
    const sound = DOWSING_SOUNDS[state];
    if (sounds && sound && state !== this.dowsingState) this.audio.playSound(sound);
    this.dowsingState = state;
    await this.presenter.showDowsing?.({ state, sounds });
  }

  /** Los mapas de al lado, para buscar objetos escondidos cerca del borde. */
  private async mapNeighbours(): Promise<{ map: WorldMap; direction: Direction; offset: number }[]> {
    const near = await Promise.all(this.session.effectiveMap().data.connections.map(async (c) => {
      const map = await this.repository.getMap(c.mapId).catch(() => null);
      return map ? [{ map, direction: c.direction as Direction, offset: c.offset }] : [];
    }));
    return near.flat();
  }

  /** ScriptShowItemDescription y ScriptHideItemDescription (OW_SHOW_ITEM_DESCRIPTIONS). */
  private describedItem: string | null = null;
  /** Enseña la descripción de un objeto al conseguirlo (`items.showDescription`). */
  private async describeItem(id: string | null): Promise<void> {
    const mode = feature(await this.gameConfig(), 'items.showDescription');
    if (mode === 'never') return;
    if (id === null) {
      if (this.describedItem && mode === 'first') {
        const player = this.session.requirePlayer();
        const known = player.data.knownItems ?? [];
        if (!known.includes(this.describedItem)) this.session.player = player.with({ knownItems: [...known, this.describedItem] });
      }
      this.describedItem = null;
      await this.presenter.showItemDescription?.(null);
      return;
    }
    const item = await this.repository.getItem(ItemId(id.replace(/^ITEM_/, '').toLowerCase())).catch(() => null);
    if (!item) return;
    this.describedItem = String(item.id);
    const known = mode === 'first' && (this.session.requirePlayer().data.knownItems ?? []).includes(String(item.id));
    await this.presenter.showItemDescription?.({ icon: item.icon, description: known ? null : item.description });
  }

  /** La pose, solo a pie: ni montado en el agua, ni buceando (Cascada y Buceo no la hacen). */
  private showFieldMon(mon: PokemonData, noPose = false): Promise<void> {
    return this.presenter.showFieldMoveMon(mon, { pose: !noPose && this.session.requirePlayer().data.movementMode !== 'surf' && this.session.requirePlayer().data.movementMode !== 'underwater' });
  }

  /**
   * Efecto de un movimiento de campo (FLDEFF_USE_*): sale el Pokémon con su grito y,
   * según el movimiento, el jugador se sube al agua, trepa la cascada o bucea.
   */
  private async fieldEffect(effect: FieldEffect, partySlot: number, noPose = false): Promise<void> {
    const mon = this.session.requirePlayer().data.party[partySlot];
    if (mon) await this.showFieldMon(mon, noPose);
    const config = await this.gameConfig();
    const map = this.session.requireMap();
    let player = this.session.requirePlayer();
    switch (effect) {
      case 'surf': {
        const target = player.position.step(player.facing);
        if (!map.contains(target) || !isSurfable(map.tileAt(target).behavior)) return;
        const from = player.position;
        this.session.player = player.moveTo(map.id, target, player.facing).with({ movementMode: 'surf' });
        const event = { type: 'player.surf_mounted', from: from.toJSON(), to: target.toJSON(), facing: player.facing } as const;
        this.events.publish(event);
        await this.presenter.play(event);
        if (config.field.surfMusic) this.playMapMusic(CHANGE_FADE_MS);
        return;
      }
      case 'waterfall': {
        // Sube mientras la casilla en la que está sea cascada (Fldeff_UseWaterfall).
        for (let guard = 0; guard < 64; guard++) {
          const target = player.position.step('up');
          if (!map.contains(target)) break;
          const event = { type: 'player.moved', from: player.position.toJSON(), to: target.toJSON(), facing: 'up', running: false } as const;
          player = player.moveTo(map.id, target, 'up');
          this.session.player = player;
          await this.presenter.play(event);
          if (map.tileAt(target).behavior !== 'waterfall') break;
        }
        this.events.publish({ type: 'player.updated', player: player.toJSON() });
        return;
      }
      case 'dive': {
        // Bucear (dive) o emerger (emerge) a la misma casilla del mapa conectado; sin conexión, al destino fijo
        // de setdivewarp (SetDiveWarp de overworld.c).
        const destination = map.data.mapType === 'underwater' ? map.data.emergeMap : map.data.diveMap;
        if (destination) await this.warp(destination, null, player.position.x, player.position.y);
        else if (this.session.fixedDiveWarp) await this.warp(this.session.fixedDiveWarp.mapConstant, null, this.session.fixedDiveWarp.x, this.session.fixedDiveWarp.y);
        return;
      }
      case 'rock_climb': {
        const { facing } = player;
        const first = player.position.step(facing);
        const climbable = (p: TilePosition): boolean => map.contains(p) && map.tileAt(p).behavior === 'rock_climb';
        if (!climbable(first)) return;
        const go = async (kind: 'mount' | 'ride' | 'dismount', to: TilePosition): Promise<void> => {
          player = player.moveTo(map.id, to, facing);
          this.session.player = player;
          await this.presenter.playRockClimb?.({ kind, to: to.toJSON(), facing });
        };
        await go('mount', first);
        // RockClimb_WaitJumpOnRockClimbBlob: de lado, la pared puede ir en diagonal (primero se mira hacia la derecha).
        const { dx } = DIRECTION_DELTA[facing];
        const diagonal = dx === 0 ? 0 : [dx, -dx].find((dy) => climbable(TilePosition.of(first.x + dx, first.y + dy))) ?? 0;
        const next = (p: TilePosition): TilePosition => (diagonal === 0 ? p.step(facing) : TilePosition.of(p.x + dx, p.y + diagonal));
        for (let to = next(first); climbable(to); to = next(to)) {
          this.audio.playSound('se_m_rock_throw');
          await go('ride', to);
        }
        const landing = player.position.step(facing);
        if (map.contains(landing)) await go('dismount', landing);
        this.events.publish({ type: 'player.updated', player: player.toJSON() });
        return;
      }
      case 'whirlpool': {
        // Se cruza de lado a lado, montado en el Pokémon, hasta salir del remolino.
        if (config.field.whirlpoolSound) this.audio.playSound(config.field.whirlpoolSound);
        const { facing } = player;
        for (let guard = 0; guard < 64; guard++) {
          const target = player.position.step(facing);
          // Al otro lado tiene que haber agua: si no, se queda en el borde.
          if (!map.contains(target) || !isSurfable(map.tileAt(target).behavior)) break;
          const event = { type: 'player.moved', from: player.position.toJSON(), to: target.toJSON(), facing, running: false } as const;
          player = player.moveTo(map.id, target, facing);
          this.session.player = player;
          await this.presenter.play(event);
          if (map.tileAt(target).behavior !== 'whirlpool') break;
        }
        this.events.publish({ type: 'player.updated', player: player.toJSON() });
        return;
      }
      case 'shake_tree':
        // El golpe suena al chocar; lo que caiga lo sortea después el guion (wild.shake_tree).
        if (config.field.shakeTreeSound) this.audio.playSound(config.field.shakeTreeSound);
        await this.presenter.playTreeShake?.(player.position.step(player.facing).toJSON(), player.facing);
        return;
      case 'defog':
        // FieldMove_Defog: la niebla se va y no vuelve hasta que se entre otra vez en el mapa.
        this.audio.playSound('se_m_solar_beam');
        this.session.weather = 'none';
        this.session.queuedWeather = null;
        await this.presenter.setWeather('none');
        await this.presenter.delay(2000);
        return;
      case 'cut_grass': {
        const changes = this.grassAround();
        for (const change of changes) this.session.tileOverrides.set(`${change.x},${change.y}`, change);
        await this.presenter.setMetatiles(changes.map((c) => ({ ...c, above: map.data.metatiles?.[String(c.metatile)]?.above ?? false })));
        // CutGrassSpriteCallbackEnd: segar la hierba en la que alguien se esconde (IsMewPlayingHideAndSeek) lo espanta.
        this.afterCutGrass = (await this.hideAndSeekHere())?.grassCutScript ?? null;
        return;
      }
      case 'cut_tree':
      case 'rock_smash':
      case 'strength':
        return;
    }
  }

  /** El mapa con una sola tabla de encuentros: la del árbol que el jugador tiene delante. `null` si de él no cae nada. */
  private async shakenTreeMap(): Promise<WorldMap | null> {
    const { shakeTrees } = await this.gameConfig();
    const map = this.session.requireMap();
    const player = this.session.requirePlayer();
    const { x, y } = player.position.step(player.facing);
    // Qué vive en ese árbol depende del número de entrenador.
    const slots = shakeTrees ? shakenSlots(shakeTrees, map.data.name, x, y, player.data.trainerId) : null;
    return slots ? new WorldMap({ ...map.data, encounters: [{ method: 'shake_tree', rate: 100, slots }] }) : null;
  }

  /** Hierba que Corte siega alrededor del jugador (3×3, misma elevación: SetUpFieldMove_Cut). */
  private grassAround(): MetatileChange[] {
    const map = this.session.effectiveMap();
    const { x, y } = this.session.requirePlayer().position;
    const elevation = map.contains(TilePosition.of(x, y)) ? map.tileAt(TilePosition.of(x, y)).elevation : 0;
    return (map.data.cutGrass ?? []).filter((c) => {
      if (Math.abs(c.x - x) > 1 || Math.abs(c.y - y) > 1) return false;
      if (this.session.tileOverrides.has(`${c.x},${c.y}`)) return false;
      return map.tileAt(TilePosition.of(c.x, c.y)).elevation === elevation;
    });
  }

  /**
   * Movimiento de campo usado desde el menú del equipo (SetUpFieldMove_* de pokeemerald):
   * Corte, Golpe Roca, Fuerza, Destello, Vuelo, Teletransporte, Excavar, Dulce Aroma,
   * Ovoescudo/Batido. Devuelve un error si no se puede usar aquí.
   */
  /**
   * Reto del Camino Bici (Special_BeginCyclingRoadChallenge, FinishCyclingRoadChallenge,
   * GetRecordedCyclingRoadResults, UpdateCyclingRoadState): tiempo y choques, la nota en
   * VAR_RESULT (DetermineCyclingRoadResults) y el récord en tres variables.
   */
  private async cyclingRoad(action: 'begin' | 'finish' | 'record' | 'update'): Promise<{ temps?: Record<string, number>; strVars?: Record<number, string> }> {
    const road = (await this.gameConfig()).bikes.cyclingRoad;
    const now = this.clock?.now() ?? Date.now();
    let player = this.session.requirePlayer();
    const results = (frames: number, collisions: number) => {
      let result = collisions === 0 ? 5 : collisions < 4 ? 4 : collisions < 10 ? 3 : collisions < 20 ? 2 : collisions < 100 ? 1 : 0;
      const seconds = Math.floor(frames / 60);
      result += seconds <= 10 ? 5 : seconds <= 15 ? 4 : seconds <= 20 ? 3 : seconds <= 40 ? 2 : seconds < 60 ? 1 : 0;
      const times = collisions < 100 ? `${collisions}${road.texts.times}` : road.texts.timesMax;
      const time = frames < 3600 ? `${String(seconds).padStart(2, ' ')}.${String(Math.floor(((frames % 60) * 100) / 60)).padStart(2, '0')}${road.texts.seconds}` : road.texts.minuteMax;
      return { temps: { VAR_RESULT: result }, strVars: { 0: times, 1: time } };
    };
    switch (action) {
      case 'begin':
        this.session.cyclingChallenge = { startMs: now, collisions: 0 };
        return {};
      case 'finish': {
        const challenge = this.session.cyclingChallenge ?? { startMs: now, collisions: 0 };
        this.session.cyclingChallenge = null;
        const frames = Math.round(((now - challenge.startMs) * 60) / 1000);
        const record = player.getVar(road.recordTimeLow) + player.getVar(road.recordTimeHigh) * 65536;
        if (record === 0 || record > frames) {
          player = player.setVar(road.recordTimeLow, frames & 0xffff).setVar(road.recordTimeHigh, frames >>> 16).setVar(road.recordCollisions, challenge.collisions);
          this.session.player = player;
        }
        return results(frames, challenge.collisions);
      }
      case 'record': {
        const record = player.getVar(road.recordTimeLow) + player.getVar(road.recordTimeHigh) * 65536;
        if (record === 0) return { temps: { VAR_RESULT: 0 } };
        return { ...results(record, player.getVar(road.recordCollisions)), temps: { VAR_RESULT: 1 } };
      }
      case 'update': {
        // Al volver a la ruta (no por la entrada norte), el reto a medias se anula.
        if (this.session.lastWarpFrom === road.northEntrance) return {};
        const state = player.getVar(road.stateVar);
        if (state === 2 || state === 3) {
          this.session.player = player.setVar(road.stateVar, 0);
          this.session.cyclingChallenge = null;
        }
        return {};
      }
    }
  }

  /** Servicio de evolución (aprender movimientos con su aviso de olvidar), lo pone la aplicación. */
  evolution: Pick<import('../pokemon/EvolutionService').EvolutionService, 'special' | 'wouldEvolve'> & { learnMove(uid: PokemonUid, moveId: MoveId, style?: MoveLearnStyle, ui?: MoveLearnDialog, fullPp?: boolean): Promise<boolean> } | null = null;
  private lastTrade: TradeView | null = null;
  /** Dónde acabó el último Pokémon regalado que fue al PC (SendMonToPC). */
  private lastBoxedMon: { box: number; index: number } | null = null;

  /** Gabby y Ty (tv.c): guardar el último combate, la entrevista y lo que preguntan los scripts. */
  private async interviewers(action: string): Promise<{ temps?: Record<string, number>; strVars?: Record<number, string> }> {
    const config = await this.gameConfig();
    let player = this.session.requirePlayer();
    const state = player.data.interviewers ?? EMPTY_INTERVIEWERS;
    const save = (next: typeof state): void => {
      this.session.player = player.with({ interviewers: next });
    };
    switch (action) {
      case 'interviewers.before':
        save(beforeInterview(state, this.session.battleSummary));
        return {};
      case 'interviewers.after':
        save(afterInterview(state, this.session.currentMap?.data.regionMapSection ?? null));
        player = this.session.requirePlayer();
        this.session.player = player.incrementStat('got_interviewed');
        return {};
      case 'interviewers.battle_num':
        return { temps: { VAR_RESULT: interviewNumber(state) } };
      case 'interviewers.last_trivia':
        return { temps: { VAR_RESULT: lastBattleTrivia(state) } };
      case 'interviewers.last_quote': {
        if (state.quote === EC_EMPTY_WORD) return { temps: { VAR_RESULT: 0 } };
        const easyChat = await this.repository.getEasyChat?.().catch(() => null);
        const word = easyChat ? wordText(easyChat, state.quote) : '';
        save({ ...state, quote: EC_EMPTY_WORD });
        return { temps: { VAR_RESULT: 1 }, strVars: { 0: word } };
      }
      case 'interviewers.local_ids': {
        const ids = config.interviewers?.localIds[String(interviewNumber(state))];
        return { temps: { VAR_0x8004: ids ? this.localIdOf(ids[0]) ?? 0 : 0, VAR_0x8005: ids ? this.localIdOf(ids[1]) ?? 0 : 0 } };
      }
      default:
        return {};
    }
  }

  /** El Pokémon elegido con chooseboxmon (VAR_0x8004, o del PC con PC_MON_CHOSEN). */
  private chosenLoc(temps: Readonly<Record<string, number>>): StorageLoc | null {
    const selected = temps['VAR_0x8004'] ?? PARTY_SLOT_CANCEL;
    if (selected === PC_MON_CHOSEN) return { area: 'box', box: temps['VAR_MON_BOX_ID'] ?? 0, index: temps['VAR_MON_BOX_POS'] ?? 0 };
    return selected < 6 ? { area: 'party', index: selected } : null;
  }

  /** Los movimientos de ese tipo que puede recordar el elegido (setmoverelearnerstate). */
  private async relearnableMoves(temps: Readonly<Record<string, number>>): Promise<MoveId[]> {
    const loc = this.chosenLoc(temps);
    return loc ? this.relearnableAt(loc, RELEARN_KINDS[temps['MOVE_RELEARNER_STATE'] ?? 0] ?? 'level', true) : [];
  }

  /** Los movimientos que puede recordar el Pokémon de ese sitio. */
  private async relearnableAt(loc: StorageLoc, kind: RelearnKind, script: boolean): Promise<MoveId[]> {
    const player = this.session.requirePlayer();
    const mon = Storage.monAt(player, loc);
    if (!mon) return [];
    const [config, species, items] = await Promise.all([this.gameConfig(), this.repository.getAllSpecies(), this.repository.getAllItems()]);
    return relearnableMoves(kind, mon, { config, player, species, items, script });
  }

  /** El siguiente tipo, desde `from`, con algo que recordar (UpdateMoveRelearnerState). */
  private async relearnKindFrom(loc: StorageLoc, from: number, count: number): Promise<RelearnKind | null> {
    const active = activeRelearnKinds(await this.gameConfig(), this.session.requirePlayer());
    for (let i = 0; i < count; i++) {
      const kind = RELEARN_KINDS[(from + i) % RELEARN_KINDS.length]!;
      if (active.includes(kind) && (await this.relearnableAt(loc, kind, false)).length > 0) return kind;
    }
    return null;
  }

  /**
   * TeachMoveRelearnerMove (move_relearner.c): la lista de los que puede recordar (con sus PP y su descripción); al
   * elegir uno, "¿Enseñarle X?" y el flujo de aprender (con la ficha para olvidar si ya sabe cuatro). Salir de la lista
   * pregunta "¿Dejar de enseñarle un movimiento nuevo?". Devuelve si ha aprendido alguno.
   */
  private async teachRelearnerMove(temps: Readonly<Record<string, number>>, messageOpen: boolean): Promise<boolean> {
    return this.teachRelearnerAt(this.chosenLoc(temps), messageOpen, { kind: RELEARN_KINDS[temps['MOVE_RELEARNER_STATE'] ?? 0] ?? 'level', script: true });
  }

  /**
   * Lo que la ficha deja hacer con un Pokémon (ShouldShowRename / ShouldShowMoveRelearner de
   * pokemon_summary_screen.c): cambiarle el mote si no es un huevo y el EO es el jugador, y recordar movimientos si
   * tiene alguno que recordar.
   */
  async summaryOptions(loc: StorageLoc): Promise<{ readonly rename: boolean; readonly relearn: boolean }> {
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    const mon = Storage.monAt(player, loc);
    if (!mon) return { rename: false, relearn: false };
    const rename = feature(config, 'summary.rename') && !mon.isEgg && mon.originalTrainer?.id === player.data.trainerId;
    const relearn = feature(config, 'relearner.inSummary') && !mon.isEgg && (await this.relearnKindFrom(loc, 0, RELEARN_KINDS.length)) !== null;
    return { rename, relearn };
  }

  /** CB2_PssChangePokemonNickname: la pantalla del mote desde la ficha. */
  async renameFromSummary(loc: StorageLoc): Promise<void> {
    await this.renameMon(loc);
    this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party });
  }

  /** ItemUseOutOfBattle_ExpShare: enciende o apaga la experiencia para todo el equipo. `speak`: dice cómo queda (en el mapa). */
  async toggleExpShare(speak: boolean): Promise<Result<void>> {
    const name = feature(await this.gameConfig(), 'expShare.teamFlag');
    if (!name || name === '*') return err(domainError('item.cant_use', 'No se puede usar.'));
    const player = this.session.requirePlayer();
    const on = !player.hasFlag(name);
    this.session.player = on ? player.setFlag(name) : player.clearFlag(name);
    this.audio.playSound(on ? 'se_exp_max' : 'se_pc_off');
    if (speak) {
      await this.presenter.showMessage(textPages(on ? 'gText_ExpShareOn' : 'gText_ExpShareOff'), { ask: 'none' });
      await this.presenter.closeMessage();
    }
    return ok(undefined);
  }

  /** SwapMonMoves y SwapBoxMonMoves: cambia de sitio dos movimientos, con sus PP y sus Más PP. */
  swapMoves(loc: StorageLoc, a: number, b: number): void {
    const player = this.session.requirePlayer();
    const mon = Storage.monAt(player, loc);
    const [one, two] = [mon?.moves[a], mon?.moves[b]];
    if (!mon || !one || !two) return;
    this.session.player = Storage.replaceMonAt(player, loc, { ...mon, moves: mon.moves.map((m, i) => (i === a ? two : i === b ? one : m)) });
    this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party });
  }

  /** CB2_InitLearnMove desde la ficha (START en las páginas de movimientos). */
  async relearnFromSummary(loc: StorageLoc, contest = false): Promise<void> {
    const kind = await this.relearnKindFrom(loc, 0, RELEARN_KINDS.length);
    if (kind) await this.teachRelearnerAt(loc, false, { kind, script: false, contest });
    this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party });
  }

  /**
   * Con `script` (un personaje), al aprender uno se cierra; en la ficha se sigue con los que quedan y SELECT cambia de tipo.
   */
  private async teachRelearnerAt(loc: StorageLoc | null, messageOpen: boolean, options: { readonly kind: RelearnKind; readonly script: boolean; readonly contest?: boolean }): Promise<boolean> {
    if (!loc || !Storage.monAt(this.session.requirePlayer(), loc) || !this.evolution) return false;
    if (messageOpen) await this.presenter.closeMessage();
    const { evolution } = this;
    const { script } = options;
    const config = await this.gameConfig();
    const contestEffects = (await this.contest.data())?.effects ?? {};
    let { kind } = options;
    let moves: MoveId[] = [];
    let data: (Move | null)[] = [];
    const current = (): PokemonData => Storage.monAt(this.session.requirePlayer(), loc)!;
    const name = current().nickname ?? this.speciesName(current().speciesId);
    // CreateLearnableMovesList, con los datos de la ventana de combate y de la de concurso.
    const view = async (): Promise<MoveRelearnerView> => {
      const list = await this.relearnableAt(loc, kind, script);
      const pairs = await Promise.all(list.map(async (id) => [id, await this.repository.getMove(id).catch(() => null)] as const));
      if (feature(config, 'relearner.sorted')) pairs.sort((a, b) => ((a[1]?.name ?? '') < (b[1]?.name ?? '') ? -1 : 1));
      moves = pairs.map(([id]) => id);
      data = pairs.map(([, m]) => m);
      return {
        monName: name,
        moveText: textPages(RELEARN_TEXTS[script || hasRelearnKinds(config) ? kind : 'any']).join(' '),
        ...(feature(config, 'contest.hideData') ? { contest: 'hidden' as const } : options.contest ? { contest: 'first' as const } : {}),
        ...(!script && hasRelearnKinds(config) ? {
          next: async () => {
            const other = await this.relearnKindFrom(loc, RELEARN_KINDS.indexOf(kind) + 1, RELEARN_KINDS.length - 1);
            if (!other) return null;
            kind = other;
            return view();
          },
        } : {}),
        moves: data.map((m, i) => ({
          name: m?.name ?? String(moves[i]),
          typeName: m ? textPages(`gTypesInfo_${m.type.toUpperCase()}`).join(' ') : '',
          category: m?.category ?? 'status',
          pp: m?.pp ?? 0,
          power: m?.power ?? 0,
          accuracy: m?.accuracy ?? 0,
          description: m?.description ?? '',
          ...(m?.contest ? {
            contest: {
              categoryName: text(`contest.category.${m.contest.category}.name`),
              description: text(`contest_effect.${m.contest.effect}`),
              appeal: contestEffects[m.contest.effect]?.appeal ?? 0,
              jam: contestEffects[m.contest.effect]?.jam ?? 0,
            },
          } : {}),
        })),
      };
    };
    let learned = false;
    // Task_MoveRelearner_HandleInput: elegir uno pregunta "¿Enseñar X?" y sigue con LearnMove (en la ventana de la
    // pantalla); salir pregunta si renunciar. En modo script, al aprenderlo se cierra (VAR_RESULT = TRUE).
    await this.presenter.runMoveRelearner(await view(), async (index, ui) => {
      const chosen = moves[index];
      const move = data[index];
      if (index < 0 || !chosen || !move) return ui.ask(textPages(script ? 'gText_MoveRelearnerGiveUp' : 'gText_MoveRelearnerStop', { STR_VAR_1: name }));
      // ShouldConsumeTmItem: en la ficha, recordar uno de MT la gasta.
      const machine = !script && kind === 'machine' && !feature(config, 'relearner.allMachines')
        ? [...(await this.repository.getAllItems()).values()].find((i) => i.effect.kind === 'teach_move' && i.effect.moveId === chosen && !i.important) : undefined;
      const vars = { STR_VAR_2: move.name, STR_VAR_3: machine?.name ?? '' };
      if (!(await ui.ask(textPages(machine ? 'gText_MoveRelearnerTeachMoveConfirmUseTm' : 'gText_MoveRelearnerTeachMoveConfirm', vars)))) return false;
      if (!(await evolution.learnMove(current().uid, chosen, 'box', ui, script || feature(config, 'relearner.fullPp')))) return false;
      learned = true;
      if (script) return true;
      const player = this.session.requirePlayer();
      const removed = machine ? player.inventory.remove(machine.pocket, machine.id) : null;
      if (removed?.ok) this.session.player = player.withInventory(removed.value);
      return view();
    });
    return learned;
  }

  /** Tutor de movimientos (SELECT_PC_MON_MOVE_TUTOR, CanTeachMoveBoxMon): solo si la especie puede aprenderlo. */
  private async tutorMove(loc: StorageLoc, moveConstant: string): Promise<boolean> {
    const mon = Storage.monAt(this.session.requirePlayer(), loc);
    if (!mon || !this.evolution) return false;
    const moveId = MoveId(moveConstant.replace(/^MOVE_/, '').toLowerCase());
    const species = await this.repository.getSpecies(mon.speciesId).catch(() => null);
    const name = mon.nickname ?? this.speciesName(mon.speciesId);
    if (mon.isEgg || !species?.teachableMoves?.includes(moveId) || mon.moves.some((m) => m.moveId === moveId)) {
      await this.presenter.showMessage(textPages('gText_PkmnCantLearnMove', { STR_VAR_1: name, STR_VAR_2: moveConstant.replace(/^MOVE_/, '').replace(/_/g, ' ') }), { ask: 'none' });
      await this.presenter.closeMessage();
      return false;
    }
    // LearnMove de chooseboxmon.c (Task_LearnMove de field_specials.c).
    return this.evolution.learnMove(mon.uid, moveId, 'box');
  }

  /** ¿Vale ese Pokémon para eso? (sPcMonSelectionTypes): los huevos, casi nunca. */
  private async suits(mode: PickMode | 'party', mon: PokemonData, moveId: MoveId | null, temps: Readonly<Record<string, number>>): Promise<boolean> {
    if (mode === 'normal' || mode === 'party') return true;
    if (mon.isEgg) return false;
    switch (mode) {
      // Para un intercambio, la especie que se pide (VAR_0x8009).
      case 'trade': return (this.speciesNumbers.get(mon.speciesId as string) ?? -1) === (temps['VAR_0x8009'] ?? -2);
      case 'move_tutor': {
        if (!moveId) return true;
        const species = await this.repository.getSpecies(mon.speciesId).catch(() => null);
        return !mon.moves.some((m) => m.moveId === moveId) && !!species?.teachableMoves?.includes(moveId);
      }
      // Para olvidar hace falta saber dos; para recordar, que quede alguno.
      case 'move_deleter': return mon.moves.length > 1;
      case 'relearner': {
        const [config, species, items] = await Promise.all([this.gameConfig(), this.repository.getAllSpecies(), this.repository.getAllItems()]);
        const kind = RELEARN_KINDS[temps['MOVE_RELEARNER_STATE'] ?? 0] ?? 'level';
        return relearnableMoves(kind, mon, { config, player: this.session.requirePlayer(), species, items, script: true }).length > 0;
      }
      case 'evolution': {
        const trigger = (await this.engineReady()).constantName('EVO_TRIGGER_', temps['VAR_0x8005'] ?? 0);
        return !!trigger && !!(await this.evolution?.wouldEvolve(mon, { kind: 'script', trigger: trigger.replace(/^EVO_TRIGGER_/, '').toLowerCase() }));
      }
      default: return true;
    }
  }

  /** El equipo con el que lucharía un entrenador (lo pone createGameApplication). */
  trainerParty: ((trainer: Trainer) => Promise<readonly PokemonData[]>) | null = null;

  /** Los rivales que ha preparado `createmon`, por su hueco, y si el próximo combate salvaje es contra dos (sIsScriptedWildDouble). */
  private createdFoes: PokemonData[] = [];
  private wildDouble = false;

  /** El segundo rival de un combate de guion, si lo ha preparado con `createmon` y ha pedido que sea contra dos; lo preparado se gasta. */
  private takeFoes(): { readonly first: PokemonData | undefined; readonly second: PokemonData | undefined } {
    const [first, second] = [this.createdFoes[0], this.wildDouble ? this.createdFoes[1] : undefined];
    [this.createdFoes, this.wildDouble] = [[], false];
    return { first, second };
  }

  /**
   * chooseboxmon (OW_CHOOSE_FROM_PC_AND_PARTY): con la pantalla de las cajas se elige del equipo o del PC; sin
   * ella, de una lista del equipo. Los no válidos para el modo salen translúcidos (y en la guardería no se eligen).
   */
  private async chooseMon(mode: PickMode | 'party', move: string | null, temps: Readonly<Record<string, number>>): Promise<StorageLoc | null> {
    // ChoosePartyMon / ChooseContestMon: el menú del equipo ("Choose a POKéMON.").
    if (mode === 'party' && this.presenter.choosePartyMon) {
      const index = await this.presenter.choosePartyMon();
      return index >= 0 && index < this.session.requirePlayer().data.party.length ? { area: 'party', index } : null;
    }
    const moveId = move ? MoveId(move.replace(/^MOVE_/, '').toLowerCase()) : null;
    const player = this.session.requirePlayer();
    // Los filtros de chooseboxmon.c, calculados antes de abrir (la pantalla los pide sin esperar).
    const excluded = new Set<string>();
    if (mode !== 'normal') {
      const boxed = Array.from({ length: Storage.TOTAL_BOXES }, (_, b) => Storage.boxContents(player, b)).flat();
      for (const mon of player.data.party) if (!(await this.suits(mode, mon, moveId, temps))) excluded.add(mon.uid as string);
      // Con un guion solo evolucionan los del equipo.
      for (const mon of boxed) if (mode === 'evolution' || !(await this.suits(mode, mon, moveId, temps))) excluded.add(mon.uid as string);
    }
    if (this.presenter.runPokemonStorage && feature(await this.gameConfig(), 'pc.chooseFromBoxes')) {
      const deps = { session: this.session, repository: this.repository, presenter: this.presenter, audio: this.audio, events: this.events, wallpapers: (await this.gameConfig()).wallpapers, rules: await this.gameConfig() };
      return new PokemonStorageFlow(deps).chooseMon((mon) => excluded.has(mon.uid as string), mode === 'daycare');
    }
    const party = player.data.party;
    const names = party.map((m) => `${m.nickname ?? this.speciesName(m.speciesId)} ${text('ui.level', { level: m.level })}`);
    const index = names.length === 0 ? -1 : await this.presenter.choose(text('gText_ChoosePokemon'), names, { cancellable: true });
    const chosen = party[index];
    if (!chosen || (mode === 'daycare' && excluded.has(chosen.uid as string))) return null;
    return { area: 'party', index };
  }

  /** CreateInGameTradePokemon (trade.c): el Pokémon del intercambio, al nivel del que se da. */
  private async inGameTrade(tradeIndex: number, loc: StorageLoc): Promise<void> {
    const trade = (await this.gameConfig()).inGameTrades[tradeIndex];
    let player = this.session.requirePlayer();
    const given = Storage.monAt(player, loc);
    if (!trade || !given) return;
    const [species, moves] = await Promise.all([this.repository.getSpecies(SpeciesId(trade.species)), this.repository.getAllMoves()]);
    const created = this.factory.create(
      { species, level: given.level, moves, originalTrainer: { name: trade.otName, id: trade.otId }, template: { speciesId: species.id, level: given.level, ivs: trade.ivs, nature: natureFromPersonality(trade.personality) } },
      this.random,
    ).toJSON();
    const received: PokemonData = {
      ...created,
      nickname: trade.nickname,
      personality: trade.personality,
      heldItemId: trade.heldItem,
      met: { level: given.level, mapSection: 'METLOC_IN_GAME_TRADE' },
      condition: { cool: trade.conditions[0] ?? 0, beauty: trade.conditions[1] ?? 0, cute: trade.conditions[2] ?? 0, smart: trade.conditions[3] ?? 0, tough: trade.conditions[4] ?? 0, sheen: trade.sheen },
    };
    // El recibido ocupa el hueco del que se da, en el equipo o en la caja.
    player = markCaught(Storage.replaceMonAt(player, loc, received), await pokedexId(this.repository, trade.species));
    this.session.player = player.incrementStat('pokemon_trades');
    const { evolution: music, evolved: fanfare } = (await this.gameConfig()).audio;
    this.lastTrade = {
      sent: given, received,
      names: { STR_VAR_1: trade.otName, STR_VAR_2: given.nickname ?? (await this.repository.getSpecies(given.speciesId)).name, STR_VAR_3: trade.nickname },
      ...(music ? { music } : {}), ...(fanfare ? { fanfare } : {}),
    };
    this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party });
  }

  /** ¿Lleva puesto un traje con el que no se puede ir en bici, pescar ni irse con la cuerda? Con un movimiento, si no se puede usar ese. */
  private async dressed(fieldMove?: string): Promise<boolean> {
    const blocks = outfitWorn((await this.gameConfig()).outfits, this.session.requirePlayer())?.blocks;
    return !!blocks && (fieldMove === undefined || blocks.includes(fieldMove));
  }

  /** Subir a la bici o bajarse (ItemUseOutOfBattle_Bike): solo en mapas con allow_cycling. */
  async useBike(bike: 'mach' | 'acro'): Promise<Result<void>> {
    if (this.running || this.session.mode !== 'overworld') return err(domainError('bike.busy', 'Ahora no se puede usar.'));
    const player = this.session.requirePlayer();
    const mode = player.data.movementMode;
    const map = this.session.effectiveMap();
    let next: 'walk' | 'mach_bike' | 'acro_bike';
    const field = (await this.gameConfig()).field;
    if (isOnBike(mode)) {
      // FLAG_SYS_CYCLING_ROAD: en la cuesta no se puede bajar de la bici.
      if (field.cyclingRoadFlag && player.hasFlag(field.cyclingRoadFlag)) return err(domainError('bike.not_here', 'Aquí no se puede bajar de la bici.'));
      next = 'walk';
    } else {
      const tile = map.contains(player.position) ? map.tileAt(player.position).behavior : 'normal';
      if (await this.dressed() || !(await this.followers.allows('bike')) || !map.data.allowCycling || mode === 'surf' || mode === 'underwater' || tile === 'no_running' || tile === 'long_grass') {
        return err(domainError('bike.not_here', 'No se puede usar aquí.'));
      }
      next = bike === 'mach' && !field.singleBike ? 'mach_bike' : 'acro_bike';
    }
    this.session.player = player.with({ movementMode: next });
    this.session.bikeSpeed = 0;
    const event = { type: 'player.bike_changed', mode: next } as const;
    this.events.publish(event);
    await this.presenter.play(event);
    this.playMapMusic(CHANGE_FADE_MS);
    return ok(undefined);
  }

  /**
   * Pescar con una caña (ItemUseOutOfBattle_Rod y Task_Fishing): mirando al agua se
   * juega el minijuego y, si se engancha, empieza el combate con un Pokémon del grupo
   * de esa caña. Lo que se pesca y si pica lo decide el dominio; el tiempo, la vista.
   */
  async useRod(rod: FishingRod): Promise<Result<void>> {
    if (this.running || this.session.mode !== 'overworld') return err(domainError('fishing.busy', 'Ahora no se puede usar.'));
    const player = this.session.requirePlayer();
    const map = this.session.effectiveMap();
    if (!canFish(player, map) || await this.dressed()) return err(domainError('fishing.no_water', 'No se puede usar aquí.'));
    const config = await this.gameConfig();
    const rules = config.fishing;
    const lead = player.data.party.find((m) => m.currentHp > 0) ?? player.data.party[0];
    const stickyLead = !!lead && rules.stickyAbilities.includes(lead.abilityId as string);
    const plan = planFishing(rod, rules, this.random, { hasMons: hasFishingMons(map, rod, this.session.encounterTime), stickyLead, bonus: fishingBonus(config, player, map, timeOfDay(this.hour(), config.timesOfDay)), simple: fieldGen(config, 'fishingMinigame') <= 2 });
    this.running = true;
    let result: FishingResult;
    try {
      result = await this.presenter.playFishing(plan, { bite: rules.texts.bite });
    } finally {
      this.running = false;
    }
    if (result !== 'hooked') {
      this.session.fishingChain = 0;
      await this.presenter.showMessage([result === 'no_nibble' ? rules.texts.noNibble : rules.texts.gotAway], { ask: 'none' });
      await this.presenter.closeMessage();
      return ok(undefined);
    }
    await this.presenter.showMessage([rules.texts.hooked], { ask: 'none' });
    await this.presenter.closeMessage();
    const encounter = await this.rareFishing(player.position.step(player.facing).toJSON()) ?? this.overworld.rollEncounter(this.session.requirePlayer(), map, ROD_ENCOUNTER_METHOD[rod], this.random, { guaranteed: true, context: await this.encounterContext() });
    // UpdateChainFishingStreak: antes de crearlo, así que el primero ya cuenta como uno.
    this.session.fishingChain = Math.min(255, this.session.fishingChain + 1);
    if (encounter) await this.startBattle(encounter, { canEscape: true });
    return ok(undefined);
  }

  /** Overworld_ResetStateAfterFly/Teleport/DigEscRope (fuera Fuerza y Destello) y viaje al punto. */
  private async escapeWarp(point: HealPoint, config: GameConfig, effect: WarpEffect): Promise<void> {
    const cleared = [config.field.strengthFlag, config.field.flashFlag].filter(Boolean);
    this.session.player = this.session.requirePlayer().with({ flags: this.session.requirePlayer().data.flags.filter((f) => !cleared.includes(f)), movementMode: 'walk' }).face('down');
    this.running = true;
    try {
      await this.warp(point.mapId, null, point.x, point.y, false, false, effect);
    } finally {
      this.running = false;
    }
    await this.followers.showAfterLeaving();
    await this.afterEnter();
  }

  /**
   * Cuerda Huida (ItemUseOutOfBattle_EscapeRope): como Excavar, solo en mapas de los
   * que se puede escapar; se gasta y lleva a la última entrada desde el exterior.
   */
  async useEscapeRope(itemId: ItemId, itemName: string, pocket: Pocket = 'items', reusable = false): Promise<Result<void>> {
    if (this.running || this.session.mode !== 'overworld') return err(domainError('item.busy', 'Ahora no se puede usar.'));
    const player = this.session.requirePlayer();
    const escape = player.data.escape;
    if (activeSafari(await this.gameConfig(), player)?.noEscape || !this.session.effectiveMap().data.allowEscaping || !escape || await this.dressed() || !(await this.followers.allows('leaveRoute'))) return err(domainError('item.cant_use', 'No se puede usar aquí.'));
    // Con I_KEY_ESCAPE_ROPE la Cuerda Huida es un objeto clave que no se gasta.
    if (!reusable) {
      const removed = player.inventory.remove(pocket, itemId);
      if (!removed.ok) return removed;
      this.session.player = player.withInventory(removed.value);
      this.events.publish({ type: 'inventory.changed', itemId, quantity: removed.value.quantityOf(itemId), inventory: removed.value.toJSON() });
    } else if (player.inventory.quantityOf(itemId) <= 0) {
      return err(domainError('item.not_owned', 'No tienes ese objeto.'));
    }
    await this.presenter.showMessage(textPages('gText_PlayerUsedVar2', { PLAYER: player.data.name, STR_VAR_2: itemName }), { ask: 'none' });
    await this.presenter.closeMessage();
    await this.escapeWarp(escape, await this.gameConfig(), 'escape_rope');
    return ok(undefined);
  }

  /** Usa un movimiento fuera de combate desde el menú del equipo. Falla si ahí no se puede. */
  async useFieldMove(partyIndex: number, fieldMove: string, targetIndex: number | null = null): Promise<Result<void>> {
    if (this.running || this.session.mode !== 'overworld') return err(domainError('field_move.busy', 'Ahora no se puede usar.'));
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    const mon = player.data.party[partyIndex];
    const info = fieldMoveExists(config, fieldMove) ? config.fieldMoves[fieldMove] : undefined;
    if (!mon || !info || !mon.moves.some((m) => m.moveId === info.move)) return err(domainError('field_move.unknown', 'Ese POKéMON no conoce ese movimiento.'));
    if (info.unlockFlag && !player.hasFlag(info.unlockFlag)) return err(domainError('field_move.locked', 'Hace falta una MEDALLA para usarlo fuera de combate.'));
    const cantUse = err(domainError('field_move.cant_use', 'No se puede usar aquí.'));
    // Con según qué traje puesto, hay movimientos que no.
    if (await this.dressed(fieldMove)) return cantUse;
    const map = this.session.effectiveMap();
    const scripts = config.field.scripts;
    const name = mon.nickname ?? this.speciesName(mon.speciesId);
    const temps = { ...this.session.scriptTemps, FIELD_EFFECT_ARG_0: partyIndex, VAR_0x8004: partyIndex };
    const runScript = async (label: string | undefined, target: number | null = null): Promise<Result<void>> => {
      const engine = await this.engineReady();
      if (!label || !engine.has(label)) return cantUse;
      await this.loop(engine.patch(engine.start(label, target, temps), { strVars: { 0: name } }), { silent: false }, label);
      await this.checkFrameScripts();
      return ok(undefined);
    };
    // Objeto de delante sobre el que actúa el movimiento (árbol, roca, canto rodado).
    const frontObject = (graphics: readonly string[] = []): number | null => {
      const front = player.position.step(player.facing);
      const event = map.data.events.find((e) => (e.kind === 'npc' || e.kind === 'trainer' || e.kind === 'item_ball') && e.at.x === front.x && e.at.y === front.y && isObjectVisible(e, player));
      return event && 'graphicsId' in event && graphics.includes(event.graphicsId) ? event.localId : null;
    };
    const flyTarget = async (healId: string | undefined): Promise<HealPoint | null> => {
      const heal = (await this.repository.getHealLocations().catch(() => [])).find((h) => h.id === healId);
      return heal?.fly ?? (heal ? { mapId: heal.mapId, x: heal.x, y: heal.y } : null);
    };
    const escapeTo = async (point: HealPoint | null, effect: WarpEffect): Promise<Result<void>> => {
      if (!point) return cantUse;
      await this.escapeWarp(point, config, effect);
      return ok(undefined);
    };

    // Los sitios donde el movimiento lanza un guion (CheckUseFlashInAlphChamber): sale el Pokémon y lo demás lo hace el guion.
    const reaction = await this.reactionHere((r) => r.move === fieldMove);
    if (reaction) {
      await this.showFieldMon(mon);
      return runScript(reaction.script);
    }
    // Los puzles de braille (ShouldDoBrailleDigEffect, …Regirock…, …Registeel…): en su casilla, el movimiento abre
    // la entrada (FLDEFF_USE_TOMB_PUZZLE_EFFECT / EventScript_DigSealedChamber: sale el Pokémon y DoBraille*Effect).
    const puzzle = (config.field.fieldMovePuzzles ?? []).find(
      (p) => p.move === fieldMove && p.mapId === map.id && !player.hasFlag(p.flag) && (!p.facing || p.facing === player.facing) && p.positions.some(([x, y]) => x === player.position.x && y === player.position.y),
    );
    if (puzzle) {
      await this.showFieldMon(mon);
      for (const change of puzzle.metatiles) this.session.tileOverrides.set(`${change.x},${change.y}`, change);
      await this.presenter.setMetatiles(puzzle.metatiles.map((c) => ({ ...c, above: map.data.metatiles?.[String(c.metatile)]?.above ?? false })));
      this.audio.playSound(puzzle.sound);
      this.session.player = this.session.requirePlayer().setFlag(puzzle.flag);
      return ok(undefined);
    }
    switch (fieldMove) {
      case 'FIELD_MOVE_CUT': {
        const tree = frontObject(config.field.fieldMoveTargets[fieldMove]);
        if (tree !== null) return runScript(scripts.cutTree, tree);
        return this.grassAround().length > 0 ? runScript(scripts.cutGrass) : cantUse;
      }
      case 'FIELD_MOVE_ROCK_SMASH': {
        const rock = frontObject(config.field.fieldMoveTargets[fieldMove]);
        return rock !== null ? runScript(scripts.rockSmash, rock) : cantUse;
      }
      case 'FIELD_MOVE_STRENGTH': {
        const boulder = frontObject(config.field.fieldMoveTargets[fieldMove]);
        return boulder !== null && !player.hasFlag(config.field.strengthFlag) ? runScript(scripts.strength, boulder) : cantUse;
      }
      case 'FIELD_MOVE_SECRET_POWER': {
        // SetUpFieldMove_SecretPower: sin base, mirando hacia arriba a un hueco; el script según el tipo.
        const secretBases = config.secretBases;
        if (!secretBases || player.data.secretBase || player.facing !== 'up') return cantUse;
        const front = player.position.step('up');
        const spot = map.data.events.find((e) => e.kind === 'secret_base' && e.at.x === front.x && e.at.y === front.y);
        const current = map.data.metatileIds?.[front.y * map.data.width + front.x];
        const metatile = this.session.tileOverrides.get(`${front.x},${front.y}`)?.metatile ?? current;
        const entrance = secretBases.entrances.find((e) => e.closed === metatile);
        if (spot?.kind !== 'secret_base' || !entrance) return cantUse;
        this.session.currentSecretBaseId = spot.baseId;
        return runScript(secretBases.scripts.useSecretPower[String(entrance.type)]);
      }
      case 'FIELD_MOVE_ROCK_CLIMB': {
        const front = player.position.step(player.facing);
        return map.contains(front) && map.tileAt(front).behavior === 'rock_climb' ? runScript(scripts.rockClimb) : cantUse;
      }
      case 'FIELD_MOVE_WHIRLPOOL': {
        // Solo navegando y con el remolino delante.
        const front = player.position.step(player.facing);
        return player.data.movementMode === 'surf' && map.contains(front) && map.tileAt(front).behavior === 'whirlpool' ? runScript(scripts.whirlpool) : cantUse;
      }
      case 'FIELD_MOVE_HEADBUTT': {
        // Solo con un árbol de los que se sacuden delante.
        const front = player.position.step(player.facing);
        return map.contains(front) && map.tileAt(front).behavior === 'shake_tree' ? runScript(scripts.shakeTree) : cantUse;
      }
      case 'FIELD_MOVE_DEFOG':
        return /^fog_(horizontal|diagonal)$/.test(this.session.weather) ? runScript(scripts.defog) : cantUse;
      case 'FIELD_MOVE_FLASH': {
        if (!map.data.requiresFlash || player.hasFlag(config.field.flashFlag)) return cantUse;
        this.session.player = player.setFlag(config.field.flashFlag);
        if (config.field.flashSound) this.audio.playSound(config.field.flashSound);
        return runScript(scripts.flash);
      }
      case 'FIELD_MOVE_FLY': {
        if (activeSafari(config, player)?.noEscape || !(await this.followers.allows('leaveRoute'))) return cantUse;
        if (!config.field.flyMapTypes.includes(map.data.mapType ?? '')) return cantUse;
        if (!config.field.flyDestinations.some((d) => player.hasFlag(d.visitedFlag))) return cantUse;
        // Mapa de Vuelo del original (CB2_OpenFlyMap): todos los destinos, los no visitados en gris.
        if (!this.presenter.chooseFlyDestination) return cantUse;
        const view = await new PokenavService(this.session, this.repository, this.random, this.events).regionMap().catch(() => null);
        if (!view) return cantUse;
        const all = config.field.flyDestinations;
        const choice = await this.presenter.chooseFlyDestination({
          view,
          destinations: all.map((d) => ({ name: d.name, section: d.section ?? '', visited: player.hasFlag(d.visitedFlag) })),
        });
        const destination = all[choice] && player.hasFlag(all[choice].visitedFlag) ? all[choice] : undefined;
        if (!destination) return ok(undefined);
        await this.showFieldMon(mon);
        return escapeTo(await flyTarget(player.data.gender === 'female' ? destination.femaleHealLocation ?? destination.healLocation : destination.healLocation), 'fly');
      }
      case 'FIELD_MOVE_TELEPORT': {
        if (activeSafari(config, player)?.noEscape || !(await this.followers.allows('leaveRoute'))) return cantUse;
        if (!config.field.flyMapTypes.includes(map.data.mapType ?? '')) return cantUse;
        const home = genderedValue(config.playerHome, player.data.gender);
        const target = await flyTarget(player.data.respawn ?? home);
        if (!target) return cantUse;
        await this.showFieldMon(mon);
        return escapeTo(target, 'teleport');
      }
      case 'FIELD_MOVE_DIG': {
        if (activeSafari(config, player)?.noEscape || !(await this.followers.allows('leaveRoute'))) return cantUse;
        if (!map.data.allowEscaping || !player.data.escape) return cantUse;
        await this.showFieldMon(mon);
        return escapeTo(player.data.escape, 'escape_rope');
      }
      case 'FIELD_MOVE_SWEET_SCENT':
        return this.sweetScent(textPages('field.used_sweet_scent', { name }));
      case 'FIELD_MOVE_SOFT_BOILED':
      case 'FIELD_MOVE_MILK_DRINK': {
        // SetUpFieldMove_SoftBoiled: hace falta más de 1/5 de los PS; se cede esa cantidad a otro.
        const cost = Math.floor(mon.stats.hp / 5);
        if (mon.currentHp <= cost) return err(domainError('field_move.not_enough_hp', 'No tiene PS suficientes.'));
        let index = targetIndex;
        if (index === null) {
          const party = player.data.party;
          index = await this.presenter.choose(text('gText_UseOnWhichPokemon'), party.map((p) => `${p.nickname ?? this.speciesName(p.speciesId)} ${p.currentHp}/${p.stats.hp}`), { cancellable: true });
        }
        const target = player.data.party[index];
        if (index < 0 || !target) return ok(undefined);
        if (index === partyIndex || target.currentHp <= 0 || target.currentHp >= target.stats.hp) return cantUse;
        const healed = Math.min(cost, target.stats.hp - target.currentHp);
        const party = player.data.party.map((p, i) => PokemonInstance.create(i === partyIndex ? { ...p, currentHp: p.currentHp - cost } : i === index ? { ...p, currentHp: p.currentHp + healed } : p));
        const updated = player.withParty(party);
        if (!updated.ok) return updated;
        this.session.player = updated.value;
        this.events.publish({ type: 'party.changed', party: updated.value.data.party });
        await this.presenter.showMessage(textPages('gText_PkmnHPRestoredByVar2', { STR_VAR_1: target.nickname ?? this.speciesName(target.speciesId), STR_VAR_2: healed }), { ask: 'none' });
        await this.presenter.closeMessage();
        return ok(undefined);
      }
      // Enseñarle a decir algo (PartyMonContextMenuAction_Chatter).
      case 'FIELD_MOVE_CHATTER': return runScript(config.voiceCry?.script);
      default:
        // Surf, Cascada y Buceo se usan desde el agua (pulsando A delante).
        return canUseFieldMove(player, config, fieldMove) ? err(domainError('field_move.from_water', 'Se usa pulsando A delante del agua.')) : cantUse;
    }
  }

  /** La voz que aprende un Pokémon (scrcmd_sound.c): si ya sabe una (`has`), pedir el micrófono (`open`) y grabarla (`record`). Dice si ha ido bien. */
  private async voiceCry(action: string, silent: boolean): Promise<boolean> {
    const player = this.session.requirePlayer();
    if (action === 'has') return player.data.voiceCry !== undefined;
    if (silent) return false;
    if (action === 'open') return (await this.audio.openMicrophone?.()) ?? false;
    // Un segundo; si no se oye nada, no aprende nada y se queda con la que tenía.
    const samples = await this.audio.recordVoice?.();
    const data = samples ? encodeVoice(samples) : null;
    const { voiceCry } = await this.gameConfig();
    if (!data || !voiceCry) return false;
    this.session.player = this.session.requirePlayer().with({ voiceCry: { species: voiceCry.species, data } });
    return true;
  }

  /** Si un fadescreen dejó la pantalla en negro, la devuelve antes de mostrar algo que haya que ver. */
  private async ensureVisible(): Promise<void> {
    if (!this.screenFaded) return;
    this.screenFaded = false;
    await this.presenter.fadeIn(250);
  }

  /** Lo de los guiones de un concurso de capturas (`GameConfig.catchContest`). */
  private async catchContestSpecial(action: string, run: ScriptRun, resultVar: string | null, silent: boolean): Promise<ScriptRun> {
    const engine = await this.engineReady();
    const config = (await this.gameConfig()).catchContest;
    const player = this.session.requirePlayer();
    const contest = player.data.catchContest;
    const now = new Date(this.clock?.now() ?? Date.now());
    const index = run.temps['VAR_0x8004'] ?? player.getVar('VAR_0x8004');
    /** El número de una especie o un objeto en los guiones. */
    const number = (constant: string): number => this.data?.constants?.[constant.toUpperCase()] ?? 0;
    /** El guion, con esas variables cambiadas. */
    const answer = (temps: Record<string, number>): ScriptRun => engine.patch(run, { temps: { ...run.temps, ...temps } });
    const result = resultVar ?? 'VAR_RESULT';
    if (!config) return run;
    if (action === 'catch_contest.start') {
      this.session.player = startCatchContest(player, config, now.getDay(), now.getTime(), this.random);
      await this.followers.update();
      return run;
    }
    if (!contest) return answer({ [result]: 0 });
    switch (action) {
      case 'catch_contest.end':
        this.session.player = endCatchContest(player);
        this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party });
        await this.followers.update();
        return run;
      case 'catch_contest.judge': {
        // El puesto, el premio y la especie que trae el jugador (0, ninguna).
        const judged = judgeContest(player, contest, config, this.random);
        this.session.player = player.with({ catchContest: judged.contest });
        return answer({ VAR_0x8004: judged.place, VAR_0x8005: number(`ITEM_${judged.prize}`), VAR_0x8006: contest.mon ? number(`SPECIES_${contest.mon.speciesId}`) : 0 });
      }
      case 'catch_contest.entry': {
        // Quien quedó en ese puesto: el rival (255, el jugador), la especie y los puntos.
        const entry = contest.ranking?.[index];
        return answer({ VAR_0x8005: entry?.rival ?? 255, VAR_0x8006: entry?.species ? number(`SPECIES_${entry.species}`) : 0, VAR_0x8007: entry?.score ?? 0 });
      }
      case 'catch_contest.entered': return answer({ [result]: contest.rivals.some((r) => r.rival === index) ? 1 : 0 });
      // Mientras no se acabe del todo, se dice que queda un minuto.
      case 'catch_contest.time_left': return answer({ [result]: Math.max(1, contestMinutesLeft(contest, config, now.getTime())) });
      case 'catch_contest.rename': {
        if (contest.mon && !silent) this.session.player = player.with({ catchContest: { ...contest, mon: await this.typeNickname(contest.mon) } });
        return run;
      }
      default: {
        // Su nombre, y si va al PC.
        const name = contest.mon ? contest.mon.nickname ?? this.speciesName(contest.mon.speciesId) : '';
        return engine.patch(run, { temps: { ...run.temps, [result]: contestMonToBox(contest) ? 1 : 0 }, strVars: Object.assign([...run.strVars], { [index]: name }) });
      }
    }
  }

  /** Pantalla de mote (special ChangePokemonNickname): del equipo o, con PC_MON_CHOSEN, de la caja. */
  private async renameMon(loc: StorageLoc): Promise<void> {
    const mon = Storage.monAt(this.session.requirePlayer(), loc);
    if (mon) this.session.player = Storage.replaceMonAt(this.session.requirePlayer(), loc, await this.typeNickname(mon));
  }

  /** Pide el mote de un Pokémon y lo devuelve ya con él. */
  private async typeNickname(mon: PokemonData): Promise<PokemonData> {
    const speciesName = (await this.repository.getSpecies(mon.speciesId).catch(() => null))?.name ?? this.speciesName(mon.speciesId);
    // sMonNamingScreenTemplate: empieza vacía; dejarla vacía (o con espacios) mantiene el nombre que tenía.
    const typed = (await this.presenter.askText('', { initial: '', maxLength: NICKNAME_LENGTH, naming: { kind: 'mon', speciesId: mon.speciesId, speciesName: speciesName.toUpperCase(), gender: mon.gender } })).trim();
    if (typed === '') return mon;
    return { ...mon, nickname: typed === speciesName ? null : typed.slice(0, NICKNAME_LENGTH) };
  }

  // ------------------------------------------------------------ utilidades

  /** La máquina de scripts, creada la primera vez que hace falta. */
  private async engineReady(): Promise<ScriptEngine> {
    if (!this.engine) {
      this.engine = new ScriptEngine(await this.load(), await this.gameConfig());
      // Nombres de especies y objetos para los textos (bufferspeciesname, bufferitemname).
      let form = FORM_NUMBERS;
      for (const s of await this.allSpecies()) {
        // El número de una especie es el de la Pokédex; sus formas van detrás de todas.
        this.engine.know(`SPECIES_${String(s.id).toUpperCase()}`, s.baseSpecies ? form++ : s.nationalDex);
        this.speciesNames.set(s.id as string, s.name);
        this.speciesNumbers.set(s.id as string, s.nationalDex);
        this.speciesHeights.set(s.id as string, s.heightDm);
      }
      const items = await this.repository.getAllItems().catch(() => new Map());
      this.decorations = await this.repository.getDecorations().catch(() => null);
      let number = ITEM_NUMBERS;
      for (const [id, item] of items) {
        this.engine.know(`ITEM_${String(id).toUpperCase()}`, number++);
        this.itemNames.set(id as string, (item as { name: string }).name);
        const it = item as Item;
        if (it.pluralName) this.itemPlurals.set(id as string, it.pluralName);
        this.itemPockets.set(id as string, ['items', 'poke_balls', 'tm_hm', 'berries', 'key_items'].indexOf(String(it.pocket)));
      }
      // Movimiento de cada MT/MO (BufferTMHMMoveName).
      const teaches = [...items].filter(([, item]) => (item as Item).effect?.kind === 'teach_move');
      if (teaches.length > 0) {
        const moves = await this.repository.getAllMoves().catch(() => new Map());
        // Y el nombre de cada movimiento, para los que van en una variable.
        for (const [id, move] of moves) this.moveNames.set(String(id), (move as { name: string }).name);
        for (const [id, item] of teaches) {
          const moveId = ((item as Item).effect as { moveId: string }).moveId;
          this.tmMoveIds.add(moveId);
          this.tmMoveNames.set(id as string, (moves.get(MoveId(moveId)) as { name?: string } | undefined)?.name ?? moveId.toUpperCase().replace(/_/g, ' '));
        }
      }
    }
    return this.engine;
  }

  private decorations: DecorationData | null = null;
  private readonly speciesNames = new Map<string, string>();
  private readonly speciesNumbers = new Map<string, number>();
  private readonly speciesHeights = new Map<string, number>();
  private readonly itemNames = new Map<string, string>();
  private readonly itemPlurals = new Map<string, string>();
  /** El bolsillo (POCKET_*) de cada objeto, para checkitemtype. */
  private readonly itemPockets = new Map<string, number>();
  private readonly moveNames = new Map<string, string>();
  private readonly tmMoveNames = new Map<string, string>();
  /** Los movimientos que enseña una MT o MO (IsDomePopularMove). */
  private readonly tmMoveIds = new Set<string>();

  /** Hora local (para la ruleta). */
  private hour(): number {
    return new Date(this.clock?.now() ?? Date.now()).getHours();
  }

  /** Lo que se ve al jugar en el Casino: las fichas y, en la ruleta, los Pokémon que ayudan. */
  private gameCornerView(pokes: readonly string[] = []): import('../ports/driven/IScriptPresenterPort').GameCornerView {
    return { sounds: this.config?.gameCorner?.sounds ?? {}, pokeNames: pokes, hour: () => this.hour() };
  }

  /** Tragaperras: partida con las fichas del jugador; al levantarse se guardan y se cuentan las tiradas. */
  private async playSlots(machine: number): Promise<void> {
    const config = await this.gameConfig();
    const gc = config.gameCorner;
    if (!gc) return;
    if (gc.flipCards) return this.playFlipCards(gc.flipCards, config.maxCoins);
    if (gc.lineSlots) return this.playLineSlots(gc, gc.lineSlots, machine, config.maxCoins);
    const player = this.session.requirePlayer();
    const game = new SlotMachineGame(gc.slots, machine, player.data.coins ?? 0, config.maxCoins, this.random);
    this.recap?.playedSlots();
    await this.presenter.playSlotMachine(game, this.gameCornerView());
    let next = this.session.requirePlayer().with({ coins: game.coins });
    if (gc.dailySlotsVar) next = next.setVar(gc.dailySlotsVar, Math.min(0xffff, next.getVar(gc.dailySlotsVar) + game.spins));
    if (game.jackpots > 0) next = next.incrementStat(gc.jackpotStat, game.jackpots);
    this.session.player = next;
  }

  /** El juego de levantar cartas: con las fichas del jugador, que se guardan al levantarse. */
  private async playFlipCards(rules: NonNullable<NonNullable<GameConfig['gameCorner']>['flipCards']>, maxCoins: number): Promise<void> {
    const game = new FlipCardsGame(rules, this.session.requirePlayer().data.coins ?? 0, maxCoins, this.random);
    this.recap?.playedSlots();
    // La pantalla juega todas las manos y va cobrando; lo que quede sin cobrar se pierde.
    await this.presenter.playFlipCards?.(game, { ...this.gameCornerView(), sounds: rules.sounds, playerName: this.session.requirePlayer().data.name });
    this.session.player = this.session.requirePlayer().with({ coins: game.coins });
  }

  /** La tragaperras de líneas: como la otra, con las fichas del jugador, y al levantarse se guardan y se cuentan las tiradas. */
  private async playLineSlots(gc: NonNullable<GameConfig['gameCorner']>, rules: LineSlotsRules, machine: number, maxCoins: number): Promise<void> {
    // La partida empieza con las fichas que lleva encima, y la pantalla la juega entera.
    const game = new LineSlotsGame(rules, machine, this.session.requirePlayer().data.coins ?? 0, maxCoins, this.random);
    this.recap?.playedSlots();
    await this.presenter.playLineSlots?.(game, this.gameCornerView());
    // Al levantarse se recupera lo que quedara apostado o por cobrar.
    game.quit();
    let next = this.session.requirePlayer().with({ coins: game.coins });
    // Las tiradas del día (con tope de 16 bits) y los premios mayores de la ficha.
    if (gc.dailySlotsVar) next = next.setVar(gc.dailySlotsVar, Math.min(0xffff, next.getVar(gc.dailySlotsVar) + game.spins));
    if (game.jackpots > 0) next = next.incrementStat(gc.jackpotStat, game.jackpots);
    this.session.player = next;
  }

  /**
   * Ruleta (PlayRoulette): mensaje de entrada con la apuesta mínima, la partida y al salir
   * VAR_0x8004 = 1 si ya no llegan las fichas para la apuesta mínima.
   */
  private async playRoulette(table: number, specialRate: boolean): Promise<Record<string, number>> {
    const config = await this.gameConfig();
    const gc = config.gameCorner;
    if (!gc) return {};
    const player = this.session.requirePlayer();
    const coins = player.data.coins ?? 0;
    const helpers = gc.roulette.helpers.reduce((flags, species, i) => (player.data.party.some((m) => `SPECIES_${String(m.speciesId).toUpperCase()}` === species) ? flags | (1 << i) : flags), 0);
    const game = new RouletteGame(gc.roulette, table, specialRate, coins, config.maxCoins, helpers, this.random);
    const texts = gc.roulette.texts;
    const fmt = (text: string): string[] => formatScriptText(text, { playerName: player.data.name, rivalName: '', strVars: [String(game.minBet)] });
    await this.presenter.showCoins(coins);
    let play = false;
    if (game.canPlay()) {
      if (specialRate && table === 1) await this.presenter.showMessage(fmt(texts.specialRate), { ask: 'none' });
      play = await this.presenter.showMessage(fmt(texts.minimumWager), { ask: 'yesno' });
    } else await this.presenter.showMessage(fmt(texts.notEnoughCoins), { ask: 'none' });
    await this.presenter.closeMessage();
    if (play) {
      await this.presenter.playRoulette(game, this.gameCornerView(gc.roulette.pokes.map((p) => this.speciesName(p.species))));
      let next = this.session.requirePlayer().with({ coins: game.coins });
      if (gc.dailyRouletteVar) next = next.setVar(gc.dailyRouletteVar, Math.min(0xffff, next.getVar(gc.dailyRouletteVar) + game.spins));
      this.session.player = next;
    }
    await this.presenter.showCoins(null);
    return { VAR_0x8004: (this.session.requirePlayer().data.coins ?? 0) < game.minBet ? 1 : 0 };
  }

  private config: GameConfig | null = null;
  private species: readonly Species[] | null = null;

  /** Catálogo de especies (Pokédex). */
  private async allSpecies(): Promise<readonly Species[]> {
    this.species ??= [...(await this.repository.getAllSpecies().catch(() => new Map())).values()] as Species[];
    return this.species;
  }

  /** Lo propio del juego (game_config.json); sin datos, una configuración vacía. */
  async gameConfig(): Promise<GameConfig> {
    this.config ??= await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    return this.config;
  }

  /** Los scripts del juego, leídos una sola vez; vacíos si no hay. */
  private async load(): Promise<ScriptData> {
    if (!this.data) this.data = await this.repository.getScripts().catch(() => ({ labels: {}, mapScripts: {} }));
    return this.data;
  }

  /** El primero de la tabla cuya variable tiene el valor que pide. */
  private firstMatching(table: readonly MapScriptTableEntry[]): MapScriptTableEntry | null {
    return table.find((e) => this.scriptVar(e.variable) === (e.valueVar ? this.scriptVar(e.valueVar) : e.value)) ?? null;
  }

  /** Una variable como la leen los scripts: las temporales del mapa (VAR_TEMP_*, en scriptTemps) y si no, las del jugador. */
  private scriptVar(name: string): number {
    return this.session.scriptTemps[name] ?? this.session.requirePlayer().getVar(name);
  }

  /** El número de un personaje del mapa por su nombre. */
  private localIdOf(name: string): number | undefined {
    for (const [id, state] of this.session.objects) if (state.event.localIdName === name) return id;
    return undefined;
  }

  /** LOCALID_* / número / jugador -> destino del presentador (null si no existe en el mapa). */
  private resolve(ref: ObjectRef): PresenterTarget | null {
    if (ref === 'player') return 'player';
    if (typeof ref === 'number') return this.session.objects.has(ref) ? ref : null;
    for (const [id, state] of this.session.objects) if (state.event.localIdName === ref) return id;
    return null;
  }

  /** Dónde está el jugador o un personaje. */
  private positionOf(target: PresenterTarget): { x: number; y: number } {
    if (target === 'player') return this.session.requirePlayer().position.toJSON();
    const state = this.session.objects.get(target);
    return state ? { x: state.x, y: state.y } : { x: 0, y: 0 };
  }

  /**
   * rotating_tile_puzzle.c. MoveRotatingTileObjects: cada objeto sobre una flecha del color `puzzle` avanza una
   * casilla en su dirección sin animar el sprite (aunque su dirección pasa a ser la del paso). TurnRotatingTileObjects:
   * los movidos giran en sentido antihorario (las flechas siempre lo son) y esa pasa a ser su dirección fija.
   * Se copian las cuentas en u8 del original (con su comportamiento con metatiles anteriores a las flechas).
   */
  private rotatingTiles(
    effect: Extract<ScriptEffect, { kind: 'rotating_tiles' }>,
    same: { run: ScriptRun; pendingMoves: Promise<void>[]; messageOpen: boolean },
    silent: boolean,
  ): { run: ScriptRun; pendingMoves: Promise<void>[]; messageOpen: boolean } {
    const cfg = this.config?.field.rotatingTilePuzzle;
    if (effect.action === 'init') {
      this.rotatingPuzzle = { trickHouse: effect.trickHouse, objects: this.rotatingPuzzle?.objects ?? [] };
      return same;
    }
    if (effect.action === 'free') {
      this.rotatingPuzzle = null;
      return same;
    }
    const puzzle = this.rotatingPuzzle;
    if (!cfg || !puzzle) return same;
    const start = puzzle.trickHouse ? cfg.trickHouseTileStart : cfg.tileStart;
    const u8 = (n: number): number => n & 0xff;
    const tileNumAt = (x: number, y: number): number => u8(((this.metatileAt(x, y) ?? 0) - start) % cfg.rowWidth);
    const ARROWS: readonly Direction[] = ['right', 'down', 'left', 'up'];
    const CCW: Readonly<Record<Direction, Direction>> = { right: 'up', down: 'right', left: 'down', up: 'left' };
    const CW: Readonly<Record<Direction, Direction>> = { right: 'down', down: 'left', left: 'up', up: 'right' };
    // Diferencia entre la flecha de ahora y la anterior (s8): -1 o 3 en los puzles del juego, es decir, antihorario.
    const rotation = (now: number, prev: number): 'ccw' | 'cw' | 'none' => {
      const diff = ((now - prev) << 24) >> 24;
      if (diff < 0 || diff === 3) return diff === -3 ? 'cw' : 'ccw';
      return diff > 0 ? 'cw' : 'none';
    };
    const pendingMoves = [...same.pendingMoves];
    if (effect.action === 'move') {
      for (const [id, state] of this.session.objects) {
        const metatile = this.metatileAt(state.x, state.y) ?? 0;
        if (metatile < cfg.tileStart) continue;
        const row = u8(Math.trunc((metatile - start) / cfg.rowWidth));
        if (row >= 5 || row !== effect.puzzle) continue;
        const tileNum = tileNumAt(state.x, state.y);
        const direction = ARROWS[tileNum];
        if (!direction) continue;
        if (state.visible) {
          puzzle.objects.push({ id, prevTile: tileNum });
          const steps: MovementStep[] = [{ kind: 'walk', direction, speed: 'normal', lockAnim: true }];
          this.applySteps(id, steps);
          if (!silent) pendingMoves.push(this.presenter.moveObject(id, steps));
        } else {
          // TurnUnsavedRotatingTileObject (no pasa en el juego): solo cambia la plantilla.
          const d = DIRECTION_DELTA[direction];
          state.x += d.dx;
          state.y += d.dy;
          const turn = rotation(tileNumAt(state.x, state.y), tileNum);
          if (state.homeFacing && turn !== 'none') state.homeFacing = (turn === 'ccw' ? CCW : CW)[state.homeFacing];
        }
      }
      return { ...same, pendingMoves };
    }
    for (const { id, prevTile } of puzzle.objects) {
      const state = this.session.objects.get(id);
      if (!state) continue;
      const turn = rotation(tileNumAt(state.x, state.y), prevTile);
      if (turn === 'none') continue;
      const facing = (turn === 'ccw' ? CCW : CW)[state.facing];
      state.homeFacing = facing;
      const steps: MovementStep[] = [{ kind: 'face', direction: facing }];
      this.applySteps(id, steps);
      if (!silent) pendingMoves.push(this.presenter.moveObject(id, steps));
    }
    return { ...same, pendingMoves };
  }

  /** Hacia dónde mira el jugador o un personaje. */
  private facingOf(target: PresenterTarget): Direction {
    if (target === 'player') return this.session.requirePlayer().facing;
    return this.session.objects.get(target)?.facing ?? 'down';
  }

  /** Gira al jugador o a un personaje, sin dibujarlo. */
  private setFacing(target: PresenterTarget, facing: Direction): void {
    if (target === 'player') {
      this.session.player = this.session.requirePlayer().face(facing);
      return;
    }
    const state = this.session.objects.get(target);
    if (state) state.facing = facing;
  }

  /** Actualiza el estado (posición y orientación) con el resultado de los pasos; el presentador anima en paralelo. */
  private applySteps(target: PresenterTarget, steps: readonly MovementStep[]): void {
    if (target === 'player') {
      const last = [...steps].reverse().find((s) => s.kind === 'visibility');
      if (last && last.kind === 'visibility') this.session.playerInvisible = !last.visible;
    }
    let { x, y } = this.positionOf(target);
    let facing = this.facingOf(target);
    let locked = false;
    // set_invisible / set_visible: el objeto queda así (también en los scripts silenciosos, como un ON_WARP).
    let visible: boolean | null = null;
    for (const step of steps) {
      if (step.kind === 'visibility') {
        visible = step.visible;
      } else if (step.kind === 'lock_facing') {
        locked = step.locked;
      } else if (locked && (step.kind === 'walk' || step.kind === 'jump' || step.kind === 'walk_diag')) {
        // facingDirectionLocked: se mueve sin girarse.
        const d = step.kind === 'walk_diag' ? { dx: step.dx, dy: step.dy } : DIRECTION_DELTA[step.direction];
        const distance = step.kind === 'jump' ? step.distance : 1;
        x += d.dx * distance;
        y += d.dy * distance;
      } else if (step.kind === 'walk_diag') {
        x += step.dx;
        y += step.dy;
        // Las animaciones en diagonal miran hacia el lado (sAnimTable de los pasos en diagonal).
        facing = step.dx > 0 ? 'right' : 'left';
      } else if (step.kind === 'walk' || step.kind === 'jump') {
        const distance = step.kind === 'walk' ? 1 : step.distance;
        x += DIRECTION_DELTA[step.direction].dx * distance;
        y += DIRECTION_DELTA[step.direction].dy * distance;
        facing = step.direction;
      } else if (step.kind === 'walk_in_place' || step.kind === 'face') {
        facing = step.direction;
      } else if (step.kind === 'face_player' && target !== 'player') {
        facing = this.directionTowardsPlayer({ x, y });
      } else if (step.kind === 'face_away_player' && target !== 'player') {
        facing = oppositeDirection(this.directionTowardsPlayer({ x, y }));
      }
    }
    if (target === 'player') {
      const player = this.session.requirePlayer();
      this.session.player = player.moveTo(player.mapId, TilePosition.of(x, y), facing);
    } else {
      const state = this.session.objects.get(target);
      if (state) {
        state.x = x;
        state.y = y;
        state.facing = facing;
        // El último aspecto que toma se le queda.
        const look = steps.reduce<string | undefined>((last, step) => (step.kind === 'transform' ? step.graphicsId : last), undefined);
        if (look) state.look = look;
        // Quien se esconde en la hierba sigue ahí aunque no se le vea (solo es `invisible`).
        if (visible !== null && this.config?.field.hideAndSeek?.some((g) => g.localId === target && g.mapId === this.session.currentMap?.id)) {
          if (visible) this.session.buriedObjects.delete(target);
          else this.session.buriedObjects.add(target);
        } else if (visible !== null) state.visible = visible;
      }
    }
  }

  /** Hacia dónde hay que mirar desde ahí para ver al jugador. */
  private directionTowardsPlayer(from: { x: number; y: number }): Direction {
    const p = this.session.requirePlayer().position;
    const dx = p.x - from.x;
    const dy = p.y - from.y;
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
    return dy > 0 ? 'down' : 'up';
  }

  /** Gira a un personaje hacia el jugador. */
  private async faceTowardsPlayer(target: number, silent = false): Promise<void> {
    const direction = this.directionTowardsPlayer(this.positionOf(target));
    this.setFacing(target, direction);
    if (!silent) await this.presenter.faceObject(target, direction);
  }

  /** El nombre de una especie por su constante. */
  private speciesName(constant: string): string {
    const id = speciesIdOf(constant);
    return this.speciesNames.get(id) ?? id.replace(/^./, (c) => c.toUpperCase());
  }

  /** El Pokémon que describe un guion (CreateMonFromTemplate), recién conseguido aquí. */
  private async makeMon(speciesId: string, level: number, details: GiftDetails, egg: boolean): Promise<PokemonData> {
    const [species, moves] = await Promise.all([this.repository.getSpecies(SpeciesId(speciesId)), this.repository.getAllMoves()]);
    const player = this.session.requirePlayer();
    // CreateEgg: al nivel de eclosión, con los ciclos de huevo de la especie en la amistad y sin lugar de encuentro.
    const hatchLevel = (await this.gameConfig()).breeding?.hatchLevel ?? 5;
    const at = egg ? hatchLevel : level;
    // El color: el que diga el guion o, si no es un huevo, el que toque.
    const forced = giftShiny(details);
    const shiny = forced !== undefined ? { forced } : egg ? undefined : shinyOdds(await this.gameConfig(), player);
    const asked = Object.keys(details).length > 0 ? giftTemplate(species, at, details) : undefined;
    // En la 6.ª y la 7.ª generación, Sincronía también cuenta en los regalos, si el guion no pide una naturaleza.
    const nature = egg || details.nature !== undefined ? null
      : synchronizedNature(player, 'gift', { rules: await this.gameConfig(), random: this.random, undiscovered: species.eggGroups?.[0] === 'no_eggs_discovered' });
    const template = nature ? { ...(asked ?? giftTemplate(species, at, details)), nature } : asked;
    const mon = this.factory.create(
      { species, level: at, moves, originalTrainer: { name: player.data.name, id: player.data.trainerId }, ...(template ? { template } : {}), ...(shiny ? { shiny } : {}) },
      this.random,
    );
    const ball = giftBall(details);
    return egg
      ? { ...mon.toJSON(), isEgg: true, friendship: species.eggCycles, caughtBall: ball, met: { level: 0, mapSection: this.session.currentMap?.data.regionMapSection ?? null } }
      : { ...mon.toJSON(), caughtBall: ball, met: { level, mapSection: this.session.currentMap?.data.regionMapSection ?? null } };
  }

  /** Le da un Pokémon o un huevo al jugador: al equipo o, si está lleno, al PC. `details`: lo que diga el guion de cómo es. */
  private async giveMon(speciesId: string, level: number, speciesConstant = `SPECIES_${speciesId.toUpperCase()}`, egg = false, details: GiftDetails = {}, slot = 6): Promise<number> {
    const [species, data] = [await this.repository.getSpecies(SpeciesId(speciesId)), await this.makeMon(speciesId, level, details, egg)];
    const player = this.session.requirePlayer();
    let given = 0;
    // Con un hueco del equipo (`createmon`), en ese, aunque haya otro; si no, donde quepa.
    if (slot < player.data.party.length || player.data.party.length < 6) {
      const party = [...player.party];
      party[Math.min(slot, party.length)] = PokemonInstance.create(data);
      const result = player.withParty(party);
      if (result.ok) this.session.player = result.value;
    } else {
      const stored = Storage.storeMon(player, data);
      if (!stored.ok) return 2;
      // Common_EventScript_TransferredToPC lee la caja y la especie de estas variables.
      const boxVar = (await this.gameConfig()).vars.pcBoxToSendMon;
      this.session.player = boxVar ? stored.value.player.setVar(boxVar, stored.value.box) : stored.value.player;
      this.lastBoxedMon = { box: stored.value.box, index: stored.value.index };
      this.session.transferredSpecies = speciesConstant;
      given = 1;
    }
    const updated = this.session.requirePlayer();
    // Un huevo no cuenta en la Pokédex hasta que eclosiona.
    if (egg) return given;
    this.session.player = updated.with({
      pokedex: {
        seen: [...new Set([...updated.data.pokedex.seen, pokedexSpeciesId(species)])],
        caught: [...new Set([...updated.data.pokedex.caught, pokedexSpeciesId(species)])],
      },
    });
    return given;
  }

  /** Warp desde un script: misma secuencia que al cruzar una puerta. */
  private async warp(mapConstant: string, warpId: number | null, x: number | null, y: number | null, teleport = false, white = false, effect: WarpEffect | null = null, door = false): Promise<void> {
    const id = await this.resolveMapId(mapConstant);
    if (!id) {
      this.events.publish({ type: 'game.error', code: 'map.unavailable', message: `El mapa ${mapConstant} todavía no está disponible` });
      return;
    }
    const from = this.session.requireMap().id;
    const fromSection = this.session.requireMap().data.regionMapSection ?? null;
    this.session.lastWarpFrom = from;
    const map = await this.repository.getMap(id);
    let player = this.session.requirePlayer();
    if (x !== null && y !== null) {
      // FieldCB_DefaultWarpExit: al caer sobre una puerta, también se sale una casilla hacia abajo (Task_ExitDoor).
      const at = TilePosition.of(x, y);
      const front = at.step('down');
      const door = map.contains(at) && map.tileAt(at).behavior === 'door' && map.contains(front) && map.tileAt(front).collision === Collision.Passable;
      player = door ? player.moveTo(map.id, front, 'down') : player.moveTo(map.id, at, player.facing);
    } else player = this.overworld.arriveAtWarp(player.moveTo(map.id, player.position, player.facing), map, warpId ?? 0);
    // DoDoorWarp: antes de irse, el jugador entra por la puerta que tiene delante.
    if (door) {
      const { x: left, y: top } = this.session.requirePlayer().position.step('up');
      await this.doors.enter(this.session.requireMap(), left, top, () => this.presenter.moveObject('player', [{ kind: 'walk', direction: 'up', speed: 'normal' }]));
    }
    this.session.player = player;
    const sounds = teleport ? this.config?.field.teleportWarp : undefined;
    if (teleport) this.session.keepObjectsFor = map.id;
    if (sounds) this.audio.playSound(sounds.enterSound);
    if (effect) await this.presenter.playWarpEffect?.(effect, 'out');
    this.leaveMusic(map, player);
    await this.presenter.fadeOut(250, white);
    const effective = await this.prepareMap(map);
    if (sounds) this.audio.playSound(sounds.exitSound);
    // Por una puerta que se abre, sale de dentro cuando ya se ve el mapa.
    const out = effect ? null : this.doors.arrival(map, this.session.requirePlayer());
    await this.presenter.showMap(effective, out?.inside ?? this.session.requirePlayer());
    // El jugador se vuelve a crear al llegar (InitPlayerAvatar): visible aunque un script lo ocultara antes del warp
    // (set_invisible al entrar en el ascensor de la Torre).
    this.session.playerInvisible = false;
    await this.presenter.moveObject('player', [{ kind: 'visibility', visible: !effect || !this.presenter.playWarpEffect }]);
    await out?.hide();
    // ON_WARP_INTO_MAP_TABLE del mapa nuevo antes de verlo (p. ej. girar al jugador hacia el profesor).
    // El mapa ya está dibujado (aún en negro), así que los giros y movimientos se le pasan a la escena.
    const scripts = (await this.load()).mapScripts[map.id];
    const entry = scripts ? this.firstMatching(scripts.onWarpInto) : null;
    if (entry) await this.execute(entry.script, null, { silent: false });
    // warpwhitefade: el mapa nuevo aparece desde blanco (FieldCB_WarpExitFadeFromWhite).
    if (!(await this.scenes.preview(map, fromSection))) await this.presenter.fadeIn(250, white);
    if (effect) await this.presenter.playWarpEffect?.(effect, 'in');
    await out?.comeOut();
    this.events.publish({ type: 'map.changed', from, to: map.id, position: player.position.toJSON(), facing: this.session.requirePlayer().facing, via: 'warp' });
  }

  /** El pipeline ya traduce MAP_* a ids de mapa; si el mapa no está exportado, getMap falla. */
  private async resolveMapId(id: string): Promise<MapId | null> {
    return this.repository.getMap(id as MapId).then((m) => m.id).catch(() => null);
  }
}

