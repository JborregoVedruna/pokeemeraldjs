import { enterBattle } from './enterBattle';
import { playerGimmicks } from '../../domain/battle/PlayerGimmicks';
import { updateGymLeaderRematch } from '../../domain/trainer/Rematch';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { feederWithinRange, safariFeederNature } from '../../domain/pokeblock/Pokeblock';
import type { Nature } from '../../domain/pokemon/Nature';
import { markSeen, opponentsSentOut } from '../../domain/pokedex/Pokedex';
import type { CaptureContext } from '../../domain/mechanics/PokeBalls';
import { timeOfDay } from '../../domain/world/TimeOfDay';
import type { IClockPort } from '../ports/driven/IClockPort';
import { EMPTY_GAME_CONFIG, type GameConfig } from '../../domain/config/GameConfig';
import { synchronizedGender, synchronizedNature, wildHeldItem, type WildOrigin } from '../../domain/world/LeadPokemon';
import { ItemId } from '../../domain/items/Item';
import { ok, err, domainError, type Result } from '../../shared/Result';
import { BattleId, type BattleState } from '../../domain/battle/BattleTypes';
import type { BattleEngine } from '../../domain/services/BattleEngine';
import type { PokemonFactory } from '../../domain/services/PokemonFactory';
import type { WildEncounter } from '../../domain/services/OverworldEngine';
import { battleTerrainFor, battleWeatherFor } from '../../domain/world/OverworldWeather';
import type { GameSession } from '../session/GameSession';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';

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
      dark: time === 'evening' || time === 'night' || map?.mapType === 'underground' || (map?.requiresFlash ?? false),
      owned: caught.includes(dexId),
      ...(config.flags.badges.length > 0 ? { badges: config.flags.badges.filter((f) => player.hasFlag(f)).length } : {}),
      caught: caught.length,
      dexSize: config.regionalDexSize,
      charm: player.inventory.quantityOf(ItemId('catching_charm')) > 0,
    };
  }


  /** `opponent`: el Pokémon ya hecho (el errante, con sus PS y su estado); `roamer`: BATTLE_TYPE_ROAMER. */
  async execute(encounter: WildEncounter, options: { readonly canEscape?: boolean; readonly music?: string; readonly opponent?: PokemonData; readonly roamer?: boolean; /** De dónde sale: al azar, de un guion o errante (Sincronía y Gran Encanto). */ readonly origin?: WildOrigin; /** Objeto que le pone el guion (setwildbattle). */ readonly heldItem?: string | null; /** BATTLE_TYPE_LEGENDARY: sin objeto salvaje. */ readonly legendary?: boolean; /** Salvaje de un evento (seteventmon): MON_DATA_MODERN_FATEFUL_ENCOUNTER. */ readonly fateful?: boolean; /** Salvaje de instalación (la Pirámide): sin experiencia (BATTLE_TYPE_FRONTIER). */ readonly facility?: boolean } = {}): Promise<Result<BattleState>> {
    const player = this.session.requirePlayer();
    if (!player.firstAblePokemon()) {
      return err(domainError('battle.no_able_pokemon', 'No tienes Pokémon en condiciones de luchar'));
    }
    const [species, moves] = await Promise.all([
      this.data.getSpecies(encounter.slot.speciesId),
      this.data.getAllMoves(),
    ]);
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    // PickWildMonNature: en la Zona Safari, con un comedero a 5 casillas o menos, suele salir una naturaleza a la
    // que le gusta su Pokécubo.
    let nature: Nature | null = null;
    if (config.safari && player.hasFlag(config.safari.flag)) {
      const feeders = player.data.safari?.feeders ?? [];
      const roll = this.random.nextInt(100);
      const near = roll < 80 ? feederWithinRange(feeders, String(player.mapId), player.position.x, player.position.y) : -1;
      nature = near >= 0 ? safariFeederNature(feeders[near]!.pokeblock, { nextInt: () => 0 }, this.random) : null;
    }
    const origin = options.origin ?? 'wild';
    nature ??= synchronizedNature(player, origin);
    const gender = synchronizedGender(player, origin, this.random);
    const template = { speciesId: species.id, level: encounter.level, ...(nature ? { nature } : {}), ...(gender ? { gender } : {}) };
    const made = options.opponent ?? this.factory.create({ species, level: encounter.level, moves, ...(nature || gender ? { template } : {}) }, this.random).toJSON();
    // SetWildMonHeldItem: ni los legendarios ni los de la Pirámide y el Pike.
    const own = options.opponent && options.opponent.speciesId !== species.id ? await this.data.getSpecies(options.opponent.speciesId) : species;
    const held = made.heldItemId ?? options.heldItem ?? (options.legendary || options.facility ? null : wildHeldItem(own.wildItems, player, this.random));
    const marked = options.fateful ? { ...made, fatefulEncounter: true as const } : made;
    const wild = held === made.heldItemId ? marked : { ...marked, heldItemId: held ? ItemId(held) : null };
    // Zona Safari (BATTLE_TYPE_SAFARI): con el modo safari activo, combate de Safari Balls.
    const safari = config.safari && player.hasFlag(config.safari.flag) && player.data.safari
      ? { balls: player.data.safari.balls, ball: config.safari.ball, catchMultiplier: config.safari.catchMultiplier ?? 100, playerName: player.data.name }
      : undefined;

    const transition = this.engine.start({
      kind: 'wild',
      format: 'single',
      playerParty: player.data.party,
      opponentParty: [wild],
      opponentTrainer: null,
      // El clima del mapa sigue en el combate (lluvia, sol, tormenta de arena…).
      initialWeather: { weather: battleWeatherFor(this.session.weather), turnsLeft: null },
      initialTerrain: battleTerrainFor(this.session.weather),
      canEscape: options.canEscape ?? true,
      ...(options.facility ? { facility: true } : {}),
      playerTrainerId: player.data.trainerId,
      playerName: player.data.name,
      gimmicks: playerGimmicks(player, config),
      environment: this.session.battleEnvironment(null, String(encounter.slot.speciesId)),
      capture: await this.captureContext(encounter, own.baseSpecies ? String(own.baseSpecies) : String(own.id), config),
      ...(safari ? { safari } : {}),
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
    this.audio.playMusic(options.music ?? config.audio.wildBattle);
    const context = { inventory: player.data.inventory, playerGender: player.data.gender, environment: this.session.battleEnvironment(null, String(encounter.slot.speciesId)) };
    await enterBattle(this.renderer, this.session, config, {
      enemyLevel: wild.level, random: (n) => this.random.nextInt(n),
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
    return ok(state);
  }
}
