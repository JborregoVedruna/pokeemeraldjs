import { adjustFriendship } from '../../domain/pokemon/Friendship';
import { LEAGUE_CLASSES } from '../../domain/battle/BattleEnvironment';
import { friendshipContext } from '../pokemon/friendshipContext';
import { battleMusicFor } from '../../domain/services/battleMusic';
import { gen } from '../../domain/config/BattleRules';
import { feature, featureNumber } from '../../domain/config/Features';
import { battleProgress, canSkyBattle } from '../../domain/mechanics/Caps';
import { pickParty, trainerAt } from '../../domain/trainer/TrainerPool';
import { enterBattle } from './enterBattle';
import { ItemId } from '../../domain/items/Item';
import { playerGimmicks } from '../../domain/battle/PlayerGimmicks';
import { EMPTY_GAME_CONFIG, type GameConfig } from '../../domain/config/GameConfig';
import { updateGymLeaderRematch } from '../../domain/trainer/Rematch';
import { markSeen, opponentsSentOut } from '../../domain/pokedex/Pokedex';
import { ok, err, domainError, type Result } from '../../shared/Result';
import { joinOpenings } from '../../domain/battle/BattleOpening';
import type { BattleState } from '../../domain/battle/BattleTypes';
import type { BattleEngine, BattleSetup } from '../../domain/services/BattleEngine';
import type { PokemonFactory } from '../../domain/services/PokemonFactory';
import type { Weather } from '../../domain/battle/Weather';
import type { Trainer, TrainerPokemonTemplate } from '../../domain/trainer/Trainer';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { hourForBattle } from './battleHour';
import type { IClockPort } from '../ports/driven/IClockPort';
import { battleTerrainFor, battleWeatherFor } from '../../domain/world/OverworldWeather';
import type { GameSession } from '../session/GameSession';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import { pokedexIds } from '../pokemon/pokedexIds';

/** Los equipos de los demás entrenadores de un combate. */
export interface TrainerParties {
  readonly partyA: readonly PokemonData[];
  readonly partyB: readonly PokemonData[];
  readonly partnerParty: readonly PokemonData[];
}

/** Equipos ya elegidos (bringxpicky): los entrenadores vienen preparados y el jugador lucha solo con `own`. */
export interface PickedTeams extends TrainerParties {
  readonly own: readonly PokemonData[];
  readonly double: boolean;
}

/** Los turnos que dura Espacio Raro. */
const TRICK_ROOM_TURNS = 5;

/** El Pokémon con lo que su plantilla dice que trae ya encima: problema de estado y PS de menos. */
const withCondition = (mon: PokemonData, { status, hpPercent }: TrainerPokemonTemplate): PokemonData => ({
  ...mon, ...(status ? { status } : {}), ...(hpPercent !== undefined ? { currentHp: Math.max(1, Math.floor((mon.stats.hp * hpPercent) / 100)) } : {}),
});

/**
 * Empieza un combate contra un entrenador: crea su equipo a partir de las
 * plantillas de trainers.party (CreateNPCTrainerParty) y abre la escena.
 */
export class StartTrainerBattleUseCase {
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

  /** El acompañante que lucha a su lado, si lo hay (lo pone createGameApplication). */
  followerPartner: (() => Promise<string | null>) | null = null;

  /**
   * `trainer` ya lleva el texto de derrota del script (defeatText). Con `second`, combate doble contra los dos
   * entrenadores que vieron al jugador a la vez (BATTLE_TYPE_TWO_OPPONENTS): cada uno con su equipo.
   */
  async execute(first: Trainer, other: Trainer | null = null, ally: Trainer | null = null, picked: PickedTeams | null = null): Promise<Result<BattleState>> {
    const [trainer, second, partner] = picked ? [first, other, ally] : await this.prepare(first, other, ally);
    await this.cheerUp(trainer);
    const player = this.session.requirePlayer();
    if (!player.firstAblePokemon()) {
      return err(domainError('battle.no_able_pokemon', 'No tienes Pokémon en condiciones de luchar'));
    }
    if (trainer.party.length === 0) return err(domainError('battle.empty_trainer', `${trainer.name} no tiene Pokémon`));
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const { partyA, partyB, partnerParty } = picked ?? (await this.parties(trainer, second, partner));
    const party = [...partyA, ...partyB];
    if (partner) return this.startMulti(trainer, second, partner, partyA, partyB, partnerParty, picked?.own ?? null);

    // PreparePartyForSkyBattle: solo van los que pueden volar.
    const early = this.session.pendingTrainerBattle?.earlyRival;
    const progress: ReturnType<typeof battleProgress> = { ...battleProgress(config, player, 'trainer'), ...hourForBattle(config, this.clock), ...(early?.heals ? { noWhiteout: 1 } : {}) };
    const species = progress['skyBattle'] ? await this.data.getAllSpecies() : null;
    const own = picked ? picked.own : species ? player.data.party.filter((m) => canSkyBattle(config, m, species.get(m.speciesId))) : player.data.party;
    if (!own.some((m) => m.currentHp > 0)) return err(domainError('battle.no_able_pokemon', 'Ninguno de tus Pokémon puede luchar en el aire'));

    // Entrenadores de combate doble (Double Battle: Yes en trainers.party, o trainerbattle_double), si el jugador
    // tiene dos Pokémon que puedan luchar.
    const double = (picked ? picked.double : second !== null || trainer.doubleBattle) && own.filter((m) => !m.isEgg && m.currentHp > 0).length >= 2 && party.length >= 2;
    const transition = this.engine.start({
      kind: 'trainer',
      format: double ? 'double' : 'single',
      playerParty: own,
      opponentParty: party,
      opponentTrainer: trainer,
      ...(second && double ? { opponentTrainerB: second, opponentOwners: [...partyA.map(() => 0), ...partyB.map(() => 1)] } : {}),
      ...this.sky(config),
      initialTerrain: battleTerrainFor(this.session.weather, config),
      ...this.opening(trainer, second),
      canEscape: false,
      playerTrainerId: player.data.trainerId,
      playerName: player.data.name,
      gimmicks: playerGimmicks(player, config),
      progress,
      environment: this.session.battlePlace(config, trainer.trainerClass).environment,
      // BattleScript_FaintedMonTryChoose: en los combates del Frente (BATTLE_TYPE_FRONTIER) no se pregunta si cambiar.
      shiftStyle: this.session.battleStyle === 'shift' && !this.session.pendingTrainerBattle?.frontier,
      ...(this.session.pendingTrainerBattle?.facility ? { facility: true } : {}),
      ...(this.session.pendingTrainerBattle?.palace ? { palace: this.session.pendingTrainerBattle.palace } : {}),
      ...(this.session.pendingTrainerBattle?.arena ? { arena: true } : {}),
      ...(early?.coached && config.coach ? { coach: config.coach } : {}),
    });
    const state = transition.state;
    this.session.battle = state;
    this.session.mode = 'battle';
    this.audio.playMusic(battleMusicFor(config, player, trainer.battleMusic));
    const context = { inventory: player.data.inventory, playerGender: player.data.gender, ...this.session.battlePlace(config, trainer.trainerClass) };
    await this.enter(trainer, second && double ? second : null, null, double);
    await this.renderer.setMode('battle');
    await this.renderer.showBattle(state, context);
    // Pokédex: los rivales que salen quedan vistos.
    this.session.player = markSeen(this.session.requirePlayer(), await pokedexIds(this.data, opponentsSentOut(transition.events))).incrementStat('total_battles').incrementStat('trainer_battles');
    await this.tryGymLeaderRematch();
    this.events.publishAll(transition.events);
    await this.renderer.playSequence(transition.events);
    await this.renderer.updateBattle(state, context);
    if (state.phase === 'finished') await this.settle?.(state);
    return ok(state);
  }

  /**
   * Los entrenadores ya preparados y sus equipos, sin empezar el combate: para enseñarlos antes (bringxpicky).
   */
  async teams(first: Trainer, other: Trainer | null, ally: Trainer | null): Promise<{ readonly trainer: Trainer; readonly second: Trainer | null; readonly partner: Trainer | null } & TrainerParties> {
    const [trainer, second, partner] = await this.prepare(first, other, ally);
    return { trainer, second, partner, ...(await this.parties(trainer, second, partner)) };
  }

  /** Los combates contra líderes, el Alto Mando y el Campeón unen al equipo (FRIENDSHIP_EVENT_LEAGUE_BATTLE), nada más empezar. */
  private async cheerUp(trainer: Trainer): Promise<void> {
    // En el Frente y las demás instalaciones la amistad no cambia (ShouldSkipFriendshipChange).
    if (!LEAGUE_CLASSES.has(trainer.trainerClass) || this.session.pendingTrainerBattle?.frontier || this.session.pendingTrainerBattle?.facility) return;
    const where = await friendshipContext(this.session, this.data);
    const player = this.session.requirePlayer();
    this.session.player = player.with({ party: player.data.party.map((mon) => adjustFriendship(mon, 'league_battle', where)) });
  }

  /** El equipo con el que lucharía un entrenador (CreateTrainerPartyForPlayer). */
  async partyFor(first: Trainer): Promise<readonly PokemonData[]> {
    return (await this.teams(first, null, null)).partyA;
  }

  /** El tiempo con el que empieza: el del combate, si trae el suyo, o el que haga en el mapa (lluvia, sol, tormenta de arena…). */
  private sky(config: GameConfig): Pick<BattleSetup, 'initialWeather' | 'trickRoom'> {
    const own = this.session.pendingTrainerBattle?.weather;
    // Espacio Raro no es un tiempo, pero viene igual.
    if (own === 'trick_room') return { initialWeather: { weather: 'none', turnsLeft: null }, trickRoom: TRICK_ROOM_TURNS };
    return { initialWeather: { weather: own ? own as Weather : battleWeatherFor(this.session.weather, config), turnsLeft: null } };
  }

  /** Qué se hace si el combate ya está decidido al empezar (lo pone createGameApplication). */
  settle: ((state: BattleState) => Promise<void>) | null = null;

  /** InitializeStartingStatus: lo que pidió el guion y lo que trae cada entrenador. Lo del guion vale para un solo combate. */
  private opening(...trainers: readonly (Trainer | null)[]): Pick<BattleSetup, 'opening'> {
    const asked = this.session.nextOpening;
    this.session.nextOpening = undefined;
    const opening = joinOpenings(asked, ...trainers.map((t) => (t?.startingStatuses ? { statuses: t.startingStatuses } : null)));
    return opening ? { opening } : {};
  }

  /** CreateNPCTrainerParty: el equipo de cada entrenador, a partir de sus plantillas. */
  private async parties(trainer: Trainer, second: Trainer | null, partner: Trainer | null): Promise<TrainerParties> {
    const moves = await this.data.getAllMoves();
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const partyOf = async (t: Trainer): Promise<PokemonData[]> => {
      const out: PokemonData[] = [];
      for (const template of t.party) {
        const species = await this.data.getSpecies(template.speciesId);
        const mon = this.factory.create({ species, level: template.level, moves, template, ability: feature(config, 'trainers.randomAbility'), originalTrainer: { name: t.name, id: 0 } }, this.random).toJSON();
        const ready = withCondition(mon, template);
        out.push(t.ball && gen(config, 'trainerClassPokeBalls') >= 7 ? { ...ready, caughtBall: ItemId(t.ball) } : ready);
      }
      return out;
    };
    // "Multi Party: Half": con dos entrenadores en un lado, cada uno saca solo sus tres primeros (MULTI_PARTY_SIZE).
    const half = (t: Trainer, list: PokemonData[]): PokemonData[] => ((partner || second) && (t.multiHalfParty || feature(config, 'battle.halfTeams')) ? list.slice(0, 3) : list);
    return {
      partyA: half(trainer, await partyOf(trainer)),
      partyB: second ? half(second, await partyOf(second)) : [],
      partnerParty: partner ? await partyOf(partner) : [],
    };
  }

  /** Los equipos para esta dificultad (GetTrainerDifficultyLevel) y, de los que tienen un grupo, los que salen (DoTrainerPartyPool). */
  private async prepare(first: Trainer, second: Trainer | null, partner: Trainer | null): Promise<[Trainer, Trainer | null, Trainer | null]> {
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const player = this.session.requirePlayer();
    const ready = async (t: Trainer): Promise<Trainer> => {
      const own = trainerAt(t, featureNumber(config, 'difficulty.variable', player), feature(config, 'difficulty.variable') !== null);
      if (!own.pool && !own.aiFlags.includes('randomize_party_indices')) return own;
      const [species, items] = await Promise.all([this.data.getAllSpecies(), this.data.getAllItems()]);
      return { ...own, party: pickParty(own, { config, playerId: player.data.trainerId, species, items, double: second !== null || own.doubleBattle, random: this.random }) };
    };
    return [await ready(first), second && (await ready(second)), partner && (await ready(partner))];
  }

  /** La transición de entrada (GetTrainerBattleTransition; en las instalaciones, GetSpecialBattleTransition). */
  private async enter(trainer: Trainer, second: Trainer | null, partner: Trainer | null, double: boolean): Promise<void> {
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const group = this.session.pendingTrainerBattle?.transition ?? null;
    const count = double && !group ? 2 : 1;
    await enterBattle(this.renderer, this.session, config, {
      enemyLevel: trainer.party.slice(0, count).reduce((n, m) => n + m.level, 0), count, random: (n) => this.random.nextInt(n), group,
      trainer, opponents: second ? [trainer, second] : [trainer], partner,
    });
  }

  /**
   * Combate con pareja (BattleSetup_StartMultiBattle: BATTLE_TYPE_MULTI | BATTLE_TYPE_INGAME_PARTNER): la mitad del
   * equipo elegida (ChooseHalfPartyForBattle; si no se eligió, los tres primeros que pueden luchar) y los tres del
   * compañero, que maneja la IA, contra uno o dos entrenadores.
   */
  private async startMulti(
    trainer: Trainer, second: Trainer | null, partner: Trainer,
    partyA: readonly PokemonData[], partyB: readonly PokemonData[], partnerParty: readonly PokemonData[],
    picked: readonly PokemonData[] | null = null,
  ): Promise<Result<BattleState>> {
    const player = this.session.requirePlayer();
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const own = player.data.party;
    const chosen = picked ?? this.session.halfParty?.map((i) => own[i]).filter((p): p is PokemonData => !!p)
      ?? own.filter((p) => !p.isEgg && p.currentHp > 0).slice(0, 3);
    // multi_fixed_*: cada uno con todo su equipo.
    const whole = this.session.pendingTrainerBattle?.whole === true;
    const mine = whole ? own.filter((p) => !p.isEgg) : picked ? chosen : chosen.slice(0, 3);
    const theirs = whole || picked ? partnerParty : partnerParty.slice(0, 3);
    const transition = this.engine.start({
      kind: 'trainer',
      format: 'double',
      playerParty: [...mine, ...theirs],
      playerPartner: partner,
      playerOwners: [...mine.map(() => 0), ...theirs.map(() => 1)],
      opponentParty: [...partyA, ...partyB],
      opponentTrainer: trainer,
      ...(second ? { opponentTrainerB: second, opponentOwners: [...partyA.map(() => 0), ...partyB.map(() => 1)] } : {}),
      ...this.sky(config),
      initialTerrain: battleTerrainFor(this.session.weather, config),
      ...this.opening(trainer, second),
      canEscape: false,
      playerTrainerId: player.data.trainerId,
      playerName: player.data.name,
      gimmicks: playerGimmicks(player, config),
      progress: { ...battleProgress(config, player, 'trainer'), ...hourForBattle(config, this.clock) },
      environment: this.session.battlePlace(config, trainer.trainerClass).environment,
    });
    const state = transition.state;
    this.session.battle = state;
    this.session.mode = 'battle';
    this.audio.playMusic(battleMusicFor(config, player, trainer.battleMusic));
    const context = { inventory: player.data.inventory, playerGender: player.data.gender, ...this.session.battlePlace(config, trainer.trainerClass) };
    await this.enter(trainer, second, partner, true);
    // CB2_PreInitIngamePlayerPartnerBattle: los dos equipos (con el acompañante, menos rato y solo con `followerNpc.partyPreview`).
    const follower = (await this.followerPartner?.()) === String(partner.id);
    if (!picked && (!follower || feature(config, 'followerNpc.partyPreview'))) await this.renderer.showMultiParties?.(mine, theirs, follower ? 128 : 256);
    await this.renderer.setMode('battle');
    await this.renderer.showBattle(state, context);
    this.session.player = markSeen(this.session.requirePlayer(), await pokedexIds(this.data, opponentsSentOut(transition.events, feature(config, 'battle.partnerMonsSeen')))).incrementStat('total_battles').incrementStat('trainer_battles');
    await this.tryGymLeaderRematch();
    this.events.publishAll(transition.events);
    await this.renderer.playSequence(transition.events);
    await this.renderer.updateBattle(state, context);
    if (state.phase === 'finished') await this.settle?.(state);
    return ok(state);
  }

  /** TryUpdateGymLeaderRematchFromTrainer: cada `trainerEvery` combates de entrenador, UpdateGymLeaderRematch. */
  private async tryGymLeaderRematch(): Promise<void> {
    const rematch = (await this.data.getGameConfig().catch(() => null))?.rematch;
    const player = this.session.requirePlayer();
    const every = rematch?.gymLeaders?.trainerEvery ?? 0;
    if (!rematch || every <= 0 || player.stat('trainer_battles') % every !== 0) return;
    this.session.player = updateGymLeaderRematch(player, rematch, (n) => this.random.nextInt(n));
  }
}
