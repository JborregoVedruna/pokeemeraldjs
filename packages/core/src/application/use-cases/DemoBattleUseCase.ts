import { BattleId, type BattleState } from '../../domain/battle/BattleTypes';
import type { DomainEvent } from '../../domain/events/DomainEvent';
import type { DemoBattleConfig } from '../../domain/config/GameConfig';
import { ItemId } from '../../domain/items/Item';
import { SpeciesId } from '../../domain/pokemon/Species';
import { MoveId } from '../../domain/pokemon/Move';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import type { BattleEngine } from '../../domain/services/BattleEngine';
import type { PokemonFactory } from '../../domain/services/PokemonFactory';
import { battleTerrainFor, battleWeatherFor } from '../../domain/world/OverworldWeather';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { GameSession } from '../session/GameSession';

/**
 * Un combate que solo se mira (BATTLE_TYPE_CATCH_TUTORIAL): otro personaje, con su Pokémon y su mochila, ataca unas veces
 * y captura al salvaje. El jugador cede el sitio mientras dura y lo recupera intacto al acabar.
 */
export class DemoBattleUseCase {
  constructor(
    private readonly session: GameSession,
    private readonly data: IDataRepositoryPort,
    private readonly factory: PokemonFactory,
    private readonly engine: BattleEngine,
    private readonly random: IRandomPort,
    private readonly renderer: IRendererPort,
    private readonly audio: IAudioPort,
  ) {}

  /** Crea uno de los Pokémon del combate que se mira. */
  private async mon(own: DemoBattleConfig['foe']): Promise<PokemonData> {
    const [species, moves] = await Promise.all([this.data.getSpecies(SpeciesId(own.species)), this.data.getAllMoves()]);
    return this.factory.create({
      species, level: own.level, moves,
      template: { speciesId: species.id, level: own.level, ...(own.moves ? { moves: own.moves.map((m) => MoveId(m)) } : {}), ...(own.gender ? { gender: own.gender } : {}) },
    }, this.random).toJSON();
  }

  /** Enseña el combate de principio a fin y vuelve al mapa sin cambiarle nada al jugador. */
  async execute(demo: DemoBattleConfig): Promise<void> {
    const own = this.session.requirePlayer();
    const config = await this.data.getGameConfig();
    const foe = await this.mon(demo.foe);
    // El que no tiene Pokémon no saca a nadie: el motor solo necesita uno para empezar.
    const ally = demo.ally ? await this.mon(demo.ally) : { ...foe, uid: `${foe.uid}-demo` as PokemonData['uid'] };
    this.session.player = own.with({
      name: demo.name, gender: demo.gender, party: [ally],
      inventory: { items: demo.items.map((i) => ({ itemId: ItemId(i), quantity: 1 })), poke_balls: [{ itemId: ItemId(demo.ball), quantity: 1 }], tm_hm: [], berries: [], key_items: [] },
    });
    try {
      const started = this.engine.start({
        kind: 'wild', format: 'single', playerParty: [ally], opponentParty: [foe], opponentTrainer: null,
        initialWeather: { weather: battleWeatherFor(this.session.weather, config), turnsLeft: null },
        initialTerrain: battleTerrainFor(this.session.weather, config),
        canEscape: false, playerTrainerId: own.data.trainerId, playerName: demo.name,
        environment: this.session.battleEnvironment(config, null, demo.foe.species),
      });
      let state: BattleState = started.state.id ? started.state : { ...started.state, id: BattleId('demo') };
      this.session.battle = state;
      this.session.mode = 'battle';
      this.audio.playMusic(config.audio.wildBattle);
      await this.renderer.battleTransition?.({ id: demo.transition, playerGender: demo.gender, opponents: [] });
      await this.renderer.setMode('battle');
      const environment = this.session.battleEnvironment(config, null, demo.foe.species);
      await this.renderer.showBattle(state, { inventory: this.session.requirePlayer().data.inventory, playerGender: demo.gender, playerBack: demo.back, environment });
      await this.renderer.playSequence(demo.ally ? started.events : started.events.filter((e) => !(e.type === 'battle.pokemon_sent_out' && e.at.side === 'player')));
      for (let n = 0; n < demo.attacks; n++) {
        await this.renderer.battleDemo?.({ kind: 'attack', state, ...(demo.prompt ? { prompt: demo.prompt } : {}) });
        const next = this.attack(state);
        if (!next) break;
        state = this.session.battle = next.state;
        await this.renderer.playSequence(next.events);
      }
      await this.renderer.battleDemo?.({ kind: 'catch', state, ball: demo.ball, name: demo.name, ...(demo.prompt ? { prompt: demo.prompt } : {}), ...(demo.caught ? { caught: demo.caught } : {}), ...(demo.beforeThrow !== undefined ? { beforeThrow: demo.beforeThrow } : {}), ...(demo.ally ? {} : { alone: true }) });
    } finally {
      this.session.player = own;
      this.session.battle = null;
      this.session.mode = 'overworld';
      await this.renderer.setMode('overworld');
      await this.renderer.showMap(this.session.effectiveMap(), own);
    }
  }

  /** Un turno de ataque sin que nadie se debilite: si pasa, se repite (el original contaba con que no pasara). */
  private attack(state: BattleState): { readonly state: BattleState; readonly events: readonly DomainEvent[] } | null {
    for (let n = 0; n < 20; n++) {
      const turn = this.engine.submitActions(state, [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: 0, target: { side: 'opponent', slot: 0 } }]);
      if (!turn.ok) return null;
      if (!turn.value.state.outcome && turn.value.state.phase === 'awaiting_actions') return turn.value;
    }
    return null;
  }
}
