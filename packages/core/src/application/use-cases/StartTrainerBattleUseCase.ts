import { markSeen, opponentsSentOut } from '../../domain/pokedex/Pokedex';
import { ok, err, domainError, type Result } from '../../shared/Result';
import type { BattleState } from '../../domain/battle/BattleTypes';
import type { BattleEngine } from '../../domain/services/BattleEngine';
import type { PokemonFactory } from '../../domain/services/PokemonFactory';
import type { Trainer } from '../../domain/trainer/Trainer';
import { battleWeatherFor } from '../../domain/world/OverworldWeather';
import type { GameSession } from '../session/GameSession';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import { pokedexIds } from '../pokemon/pokedexIds';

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
  ) {}

  /**
   * `trainer` ya lleva el texto de derrota del script (defeatText). Con `second`, combate doble contra los dos
   * entrenadores que vieron al jugador a la vez (BATTLE_TYPE_TWO_OPPONENTS): cada uno con su equipo.
   */
  async execute(trainer: Trainer, second: Trainer | null = null): Promise<Result<BattleState>> {
    const player = this.session.requirePlayer();
    if (!player.firstAblePokemon()) {
      return err(domainError('battle.no_able_pokemon', 'No tienes Pokémon en condiciones de luchar'));
    }
    if (trainer.party.length === 0) return err(domainError('battle.empty_trainer', `${trainer.name} no tiene Pokémon`));
    const moves = await this.data.getAllMoves();
    const partyOf = async (t: Trainer) => {
      const out = [];
      for (const template of t.party) {
        const species = await this.data.getSpecies(template.speciesId);
        out.push(this.factory.create({ species, level: template.level, moves, template, originalTrainer: { name: t.name, id: 0 } }, this.random).toJSON());
      }
      return out;
    };
    const partyA = await partyOf(trainer);
    const partyB = second ? await partyOf(second) : [];
    const party = [...partyA, ...partyB];

    // Entrenadores de combate doble (Double Battle: Yes en trainers.party, o trainerbattle_double), si el jugador
    // tiene dos Pokémon que puedan luchar.
    const double = (second !== null || trainer.doubleBattle) && player.data.party.filter((m) => !m.isEgg && m.currentHp > 0).length >= 2 && party.length >= 2;
    const transition = this.engine.start({
      kind: 'trainer',
      format: double ? 'double' : 'single',
      playerParty: player.data.party,
      opponentParty: party,
      opponentTrainer: trainer,
      ...(second && double ? { opponentTrainerB: second, opponentOwners: [...partyA.map(() => 0), ...partyB.map(() => 1)] } : {}),
      // El clima del mapa sigue en el combate (lluvia, sol, tormenta de arena…).
      initialWeather: { weather: battleWeatherFor(this.session.weather), turnsLeft: null },
      canEscape: false,
      playerTrainerId: player.data.trainerId,
    });
    const state = transition.state;
    this.session.battle = state;
    this.session.mode = 'battle';
    this.audio.playMusic(trainer.battleMusic);
    const context = { inventory: player.data.inventory, environment: this.session.battleEnvironment(trainer.trainerClass) };
    await this.renderer.setMode('battle');
    await this.renderer.showBattle(state, context);
    // Pokédex: los rivales que salen quedan vistos.
    this.session.player = markSeen(this.session.requirePlayer(), await pokedexIds(this.data, opponentsSentOut(transition.events))).incrementStat('total_battles').incrementStat('trainer_battles');
    this.events.publishAll(transition.events);
    await this.renderer.playSequence(transition.events);
    await this.renderer.updateBattle(state, context);
    return ok(state);
  }
}
