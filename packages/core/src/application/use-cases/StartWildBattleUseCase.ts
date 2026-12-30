import { fieldGen } from '../../domain/config/FieldRules';
import { activeSafari } from '../../domain/safari/SafariZones';
import { battleMusicFor } from '../../domain/services/battleMusic';
import { text } from '../../shared/Texts';
import { battleProgress } from '../../domain/mechanics/Caps';
import { enterBattle } from './enterBattle';
import { playerGimmicks } from '../../domain/battle/PlayerGimmicks';
import { updateGymLeaderRematch } from '../../domain/trainer/Rematch';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { activeContest } from '../../domain/catchContest/CatchContest';
import { feederWithinRange, safariFeederNature } from '../../domain/pokeblock/Pokeblock';
import type { Nature } from '../../domain/pokemon/Nature';
import { markSeen, opponentsSentOut } from '../../domain/pokedex/Pokedex';
import type { CaptureContext } from '../../domain/mechanics/PokeBalls';
import { timeOfDay } from '../../domain/world/TimeOfDay';
import type { IClockPort } from '../ports/driven/IClockPort';
import { EMPTY_GAME_CONFIG, type GameConfig } from '../../domain/config/GameConfig';
import { synchronizedGender, synchronizedNature, wildHeldItem, type WildOrigin } from '../../domain/world/LeadPokemon';
import { ItemId } from '../../domain/items/Item';
import { feature, featureOn } from '../../domain/config/Features';
import { doubleWild, shinyOdds } from '../../domain/world/EncounterRules';
import { letterPersonality, wildLetters } from '../../domain/world/LetterWilds';
import type { Species } from '../../domain/pokemon/Species';
import type { Trainer } from '../../domain/trainer/Trainer';
import { ok, err, domainError, type Result } from '../../shared/Result';
import { BattleId, type BattleState } from '../../domain/battle/BattleTypes';
import type { BattleEngine } from '../../domain/services/BattleEngine';
import type { PokemonFactory } from '../../domain/services/PokemonFactory';
import type { WildEncounter } from '../../domain/services/OverworldEngine';
import { hourForBattle } from './battleHour';
import { battleTerrainFor, battleWeatherFor } from '../../domain/world/OverworldWeather';
import type { GameSession } from '../session/GameSession';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';

/** Empieza un combate contra un Pokémon salvaje. */
export class StartWildBattleUseCase {
  constructor(
    private readonly session: GameSession,
    private readonly data: IDataRepositoryPort,
    private readonly factory: PokemonFactory,
    private readonly engine: BattleEngine,
    private readonly random: IRandomPort,
    private readonly events: IEventPublisherPort,
    private readonly renderer: IRendererPort,
    private readonly audio: IAudioPort,
    private readonly clock: IClockPort | null = null,
  ) {}

  /** Lo que miran las Poké Balls (ComputeBallData) y la captura crítica. */
  private async captureContext(encounter: WildEncounter, dexId: string, config: GameConfig): Promise<CaptureContext> {
    const player = this.session.requirePlayer();
    const map = this.session.currentMap?.data;
    const caught = player.data.pokedex.caught as readonly string[];
    const fishing = encounter.method.startsWith('fishing');
    const time = timeOfDay(new Date(this.clock?.now() ?? Date.now()).getHours(), config.timesOfDay);
    return {
      water: fishing || encounter.method === 'water' || map?.mapType === 'underwater',
      fishing,
      underwater: map?.mapType === 'underwater',
      dark: time === 'evening' || time === 'night' || map?.mapType === 'underground' || (map?.requiresFlash ?? false),
      owned: caught.includes(dexId),
      ...(config.flags.badges.length > 0 ? { badges: config.flags.badges.filter((f) => player.hasFlag(f)).length } : {}),
      caught: caught.length,
      dexSize: config.regionalDexSize,
      charm: player.inventory.quantityOf(ItemId('catching_charm')) > 0,
    };
  }


  /** Qué se hace si el combate ya está decidido al empezar (lo pone createGameApplication). */
  settle: ((state: BattleState) => Promise<void>) | null = null;

  /** Otro salvaje del mismo sitio, para los combates contra dos (lo pone createGameApplication). */
  secondWild: ((encounter: WildEncounter) => Promise<WildEncounter | null>) | null = null;
  /** El acompañante, si lucha también contra los salvajes (lo pone createGameApplication). */
  partner: (() => Promise<Trainer | null>) | null = null;

  /** El equipo de un compañero (FillPartnerParty): `most` como mucho. */
  private async partnerParty(partner: Trainer, most: number): Promise<PokemonData[]> {
    const moves = await this.data.getAllMoves();
    const out: PokemonData[] = [];
    for (const template of partner.party.slice(0, most)) {
      const species = await this.data.getSpecies(template.speciesId);
      out.push(this.factory.create({ species, level: template.level, moves, template, originalTrainer: { name: partner.name, id: 0 } }, this.random).toJSON());
    }
    return out;
  }

  /** El fantasma que siempre es el mismo (GetMonPersonality y CreateMonWithIVsPersonality). */
  private async fixedGhost(encounter: WildEncounter, fixed: NonNullable<GameConfig['ghosts']>['fixed']): Promise<PokemonData> {
    const [species, moves] = await Promise.all([this.data.getSpecies(encounter.slot.speciesId), this.data.getAllMoves()]);
    const ivs = Object.fromEntries(['hp', 'attack', 'defense', 'speed', 'spAttack', 'spDefense'].map((k) => [k, fixed.ivs]));
    return this.factory.create({ species, level: encounter.level, moves, template: { speciesId: species.id, level: encounter.level, gender: fixed.gender, nature: fixed.nature as Nature, ivs } }, this.random).toJSON();
  }

  /** `opponent`: el Pokémon ya hecho (el errante, con sus PS y su estado); `roamer`: BATTLE_TYPE_ROAMER. */
  async execute(encounter: WildEncounter, options: { readonly canEscape?: boolean; readonly music?: string; /** Quién lucha al lado del jugador, y si van los equipos enteros (multi_wild). */ readonly partner?: { readonly trainer: Trainer; readonly whole: boolean }; readonly opponent?: PokemonData; readonly roamer?: boolean; /** De dónde sale: al azar, de un guion o errante (Sincronía y Gran Encanto). */ readonly origin?: WildOrigin; /** Objeto que le pone el guion (setwildbattle). */ readonly heldItem?: string | null; /** El segundo salvaje de un guion (setwildbattle con species2): combate doble. */ readonly second?: { readonly encounter: WildEncounter; readonly heldItem: string | null; /** Ya hecho (createmon). */ readonly opponent?: PokemonData }; /** BATTLE_TYPE_LEGENDARY: sin objeto salvaje. */ readonly legendary?: boolean; /** Salvaje de un evento (seteventmon): MON_DATA_MODERN_FATEFUL_ENCOUNTER. */ readonly fateful?: boolean; /** Puede venir otro con él (`wild.doubleChance`…). */ readonly mayPair?: boolean; /** Salvaje de instalación (la Pirámide): sin experiencia (BATTLE_TYPE_FRONTIER). */ readonly facility?: boolean; /** El fantasma de un guion (StartMarowakBattle): con el objeto se descubre quién es. */ readonly ghost?: boolean } = {}): Promise<Result<BattleState>> {
    const player = this.session.requirePlayer();
    if (!player.firstAblePokemon()) {
      return err(domainError('battle.no_able_pokemon', 'No tienes Pokémon en condiciones de luchar'));
    }
    const moves = await this.data.getAllMoves();
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    // PickWildMonNature: en la Zona Safari, con un comedero a 5 casillas o menos, suele salir una naturaleza a la
    // que le gusta su Pokécubo.
    let nature: Nature | null = null;
    if (config.safari && player.hasFlag(config.safari.flag) && !feature(config, 'feeders.disabled')) {
      const feeders = player.data.safari?.feeders ?? [];
      const roll = this.random.nextInt(100);
      const near = roll < feature(config, 'feeders.natureChance') ? feederWithinRange(feeders, String(player.mapId), player.position.x, player.position.y) : -1;
      nature = near >= 0 ? safariFeederNature(feeders[near]!.pokeblock, { nextInt: () => 0 }, this.random) : null;
    }
    const origin = options.origin ?? 'wild';
    nature ??= synchronizedNature(player, origin, { rules: config, random: this.random });
    const gender = synchronizedGender(player, origin, this.random);
    const shiny = shinyOdds(config, player, { inPyramid: options.facility === true, ...(encounter.method.startsWith('fishing') ? { fishingChain: this.session.fishingChain } : {}) });
    /** CreateWildMon y SetWildMonHeldItem (ni los legendarios ni los de la Pirámide y el Pike llevan objeto salvaje). */
    const create = async (from: WildEncounter, ready?: PokemonData, item: string | null = options.heldItem ?? null): Promise<{ readonly mon: PokemonData; readonly own: Species }> => {
      const kind = await this.data.getSpecies(from.slot.speciesId);
      const wanted = { speciesId: kind.id, level: from.level, ...(nature ? { nature } : {}), ...(gender ? { gender } : {}) };
      const made = ready ?? this.factory.create({ species: kind, level: from.level, moves, shiny, ...(nature || gender ? { template: wanted } : {}) }, this.random).toJSON();
      const own = ready && ready.speciesId !== kind.id ? await this.data.getSpecies(ready.speciesId) : kind;
      const held = made.heldItemId ?? item ?? (options.legendary || options.facility ? null : wildHeldItem(own.wildItems, player, this.random, config));
      // La letra de los Unown sale entre las que se han soltado; con su canción en la radio, a menudo una que falta.
      const letters = config.letterWilds && String(kind.id) === 'unown' && !ready ? wildLetters(config.letterWilds, player, String(player.mapId)) : [];
      const heard = this.session.radioSong !== null && this.session.radioSong === config.letterWilds?.song;
      const lettered = letters.length > 0 ? { ...made, personality: letterPersonality(letters, heard ? player.data.unownLetters ?? [] : null, this.random) } : made;
      const marked = options.fateful ? { ...lettered, fatefulEncounter: true as const } : lettered;
      return { mon: held === made.heldItemId ? marked : { ...marked, heldItemId: held ? ItemId(held) : null }, own };
    };
    // CheckSilphScopeInPokemonTower: sin el objeto que los descubre, todos los de ese sitio son fantasmas.
    const ghosts = config.ghosts;
    const sees = !!ghosts && player.inventory.quantityOf(ItemId(ghosts.item)) > 0;
    const ghost = !ghosts || (sees && !options.ghost) || (!options.ghost && !ghosts.maps.includes(String(player.mapId))) ? undefined : sees ? 'unveiled' as const : 'unknown' as const;
    const made = await create(encounter, options.ghost && ghosts && ghost === 'unveiled' ? await this.fixedGhost(encounter, ghosts.fixed) : options.opponent);
    const own = made.own;
    const wild = ghost && ghosts ? { ...made.mon, nickname: text(ghosts.name) } : made.mon;
    // TryDoDoubleWildBattle: el que ha salido va a la derecha y el otro, a la izquierda.
    const partner = options.partner ? options.partner.trainer : options.origin === 'static' || options.roamer || options.facility ? null : await this.partner?.() ?? null;
    const other = options.mayPair && this.secondWild && doubleWild(config, player, this.random, partner !== null) ? await this.secondWild(encounter) : null;
    // BattleSetup_StartScriptedDoubleWildBattle: los dos del guion, en su orden.
    const { second } = options;
    const wilds = second ? [wild, (await create(second.encounter, second.opponent, second.heldItem)).mon] : other ? [(await create(other)).mon, wild] : [wild];
    const mine = partner ? player.data.party.filter((m) => !m.isEgg && m.currentHp > 0).slice(0, options.partner?.whole ? 6 : 3) : player.data.party;
    const theirs = partner ? await this.partnerParty(partner, options.partner?.whole ? 6 : 3) : [];
    // Zona Safari (BATTLE_TYPE_SAFARI): con el modo safari activo, combate de Safari Balls.
    const zone = activeSafari(config, player);
    const safari = config.safari && zone && !zone.ownTeam && player.data.safari
      ? { balls: player.data.safari.balls, ball: config.safari.ball, catchMultiplier: zone.catchMultiplier ?? 100, ...(zone.baitAndRocks ? { baitAndRocks: true } : {}), playerName: player.data.name }
      : undefined;

    const noRunning = featureOn(config, 'wild.noRunningFlag', player);
    // En un concurso de capturas solo se lanzan sus bolas.
    const contest = activeContest(player.data, config.catchContest);
    const place = this.session.battlePlace(config, null, String(encounter.slot.speciesId), encounter.method.startsWith('fishing') && fieldGen(config, 'fishingEnvironment') >= 4);
    // Lo que pidió el guion para este combate (setstartingstatus, settotemboost).
    const opening = this.session.nextOpening;
    this.session.nextOpening = undefined;
    const transition = this.engine.start({
      kind: 'wild',
      format: partner || wilds.length > 1 ? 'double' : 'single',
      playerParty: [...mine, ...theirs],
      ...(partner ? { playerPartner: partner, playerOwners: [...mine.map(() => 0), ...theirs.map(() => 1)] } : {}),
      opponentParty: wilds,
      opponentTrainer: null,
      // El clima del mapa sigue en el combate (lluvia, sol, tormenta de arena…).
      initialWeather: { weather: battleWeatherFor(this.session.weather, config), turnsLeft: null },
      initialTerrain: battleTerrainFor(this.session.weather, config),
      canEscape: (options.canEscape ?? true) && !noRunning,
      wild: {
        ...(noRunning ? { noRunning: true } : {}),
        ...(contest && config.catchContest ? { contest: { ball: config.catchContest.ball, balls: contest.balls } } : {}),
        ...(featureOn(config, 'wild.noCatchingFlag', player) ? { noCatching: true } : {}),
        ...(feature(config, 'wild.naturalEnemies') ? { naturalEnemies: config.naturalEnemies ?? {} } : {}),
        ...(featureOn(config, 'wild.smartFlag', player) ? { smart: true } : {}),
      },
      ...(options.facility ? { facility: true } : {}),
      ...(opening ? { opening } : {}),
      playerTrainerId: player.data.trainerId,
      playerName: player.data.name,
      gimmicks: playerGimmicks(player, config),
      progress: { ...battleProgress(config, player, 'wild'), ...hourForBattle(config, this.clock) },
      environment: place.environment,
      capture: await this.captureContext(encounter, own.baseSpecies ? String(own.baseSpecies) : String(own.id), config),
      ...(safari ? { safari } : {}),
      ...(ghost ? { ghost } : {}),
      ...(options.roamer ? { roamer: true } : {}),
    });
    // El motor asigna el id; si no lo hace (stub), generamos uno determinista.
    const state: BattleState = transition.state.id
      ? transition.state
      : { ...transition.state, id: BattleId(`wild-${this.random.nextUint32()}`) };

    this.session.battle = state;
    this.session.mode = 'battle';
    this.session.wildImmunitySteps = 0;
    this.audio.playSfx('encounter');
    this.audio.playMusic(battleMusicFor(config, player, options.music ?? config.audio.wildBattle));
    const context = { inventory: player.data.inventory, playerGender: player.data.gender, ...place };
    await enterBattle(this.renderer, this.session, config, {
      enemyLevel: wilds.reduce((n, m) => n + m.level, 0), count: wilds.length > 1 ? 2 : 1, ...(partner ? { partner } : {}), random: (n) => this.random.nextInt(n),
      legendary: options.legendary ? String(own.baseSpecies ?? own.id) : null,
      group: options.facility && String(player.mapId).includes('Pyramid') ? 'pyramid_wild' : null,
    });
    await this.renderer.setMode('battle');
    await this.renderer.showBattle(state, context);
    // Pokédex: los rivales que salen quedan vistos.
    this.session.player = markSeen(this.session.requirePlayer(), opponentsSentOut(transition.events)).incrementStat('total_battles').incrementStat('wild_battles');
    // TryUpdateGymLeaderRematchFromWild: cada `wildEvery` combates salvajes, UpdateGymLeaderRematch.
    const every = config.rematch?.gymLeaders?.wildEvery ?? 0;
    if (config.rematch && every > 0 && this.session.requirePlayer().stat('wild_battles') % every === 0) {
      this.session.player = updateGymLeaderRematch(this.session.requirePlayer(), config.rematch, (n) => this.random.nextInt(n));
    }
    this.events.publishAll(transition.events);
    await this.renderer.playSequence(transition.events);
    await this.renderer.updateBattle(state, context);
    if (state.phase === 'finished') await this.settle?.(state);
    return ok(state);
  }
}
