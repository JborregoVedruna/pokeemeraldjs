import type { BattleEnvironment } from '../../domain/battle/BattleEnvironment';
import { BattleId, type BattleAction, type BattleState } from '../../domain/battle/BattleTypes';
import { DemoStopped, withDemoBag, type DemoAction, type DemoBattleConfig, type DemoComment, type DemoMoment, type DemoMon } from '../../domain/battle/DemoBattle';
import type { GameConfig } from '../../domain/config/GameConfig';
import type { DomainEvent } from '../../domain/events/DomainEvent';
import { ItemId } from '../../domain/items/Item';
import { SpeciesId } from '../../domain/pokemon/Species';
import { MoveId } from '../../domain/pokemon/Move';
import type { Nature } from '../../domain/pokemon/Nature';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import type { BattleEngine, BattleTransition } from '../../domain/services/BattleEngine';
import type { PokemonFactory } from '../../domain/services/PokemonFactory';
import { battleTerrainFor, battleWeatherFor } from '../../domain/world/OverworldWeather';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { DemoBattleStep, IRendererPort } from '../ports/driven/IRendererPort';
import type { GameSession } from '../session/GameSession';

const ALLY = { side: 'player', slot: 0 } as const;
const FOE = { side: 'opponent', slot: 0 } as const;

/** Lo que comenta quien enseña: cada cosa a su tiempo y en su orden (HandlePokedudeVoiceoverEtc). */
class Commentary {
  private next = 0;

  constructor(private readonly comments: readonly DemoComment[]) {}

  /** Lo que toca decir en ese momento, de seguido; uno sin texto se gasta y corta ahí. */
  at(when: DemoMoment): readonly DemoComment[] {
    const first = this.next;
    while (this.comments[this.next]?.when === when && this.comments[this.next]?.text) this.next++;
    const said = this.comments.slice(first, this.next);
    if (this.comments[this.next]?.when === when) this.next++;
    return said;
  }
}

/** Un combate que se está viendo; `over`: se ha acabado o se ha dejado a medias. */
interface Run { readonly demo: DemoBattleConfig; readonly config: GameConfig; readonly talk: Commentary; over: boolean }

/** El momento que marca un suceso del combate. */
const momentOf = (event: DomainEvent): DemoMoment | null =>
  event.type === 'battle.move_used' && event.user.side === 'opponent' ? 'foe_move'
    : event.type === 'battle.message' && event.key === 'fast_asleep' ? 'asleep'
      : event.type === 'battle.exp_gained' ? 'experience' : null;

/**
 * Un combate que solo se mira (BATTLE_TYPE_CATCH_TUTORIAL y _POKEDUDE): otro personaje, con sus Pokémon y su mochila, sigue su guion. El
 * jugador cede el sitio mientras dura y lo recupera intacto al acabar.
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
  private async mon(own: DemoMon): Promise<PokemonData> {
    const [species, moves] = await Promise.all([this.data.getSpecies(SpeciesId(own.species)), this.data.getAllMoves()]);
    const { ivs } = own;
    return this.factory.create({
      species, level: own.level, moves,
      template: {
        speciesId: species.id, level: own.level, ...(own.moves ? { moves: own.moves.map((m) => MoveId(m)) } : {}), ...(own.gender ? { gender: own.gender } : {}),
        ...(own.nature ? { nature: own.nature as Nature } : {}), ...(ivs !== undefined ? { ivs: { hp: ivs, attack: ivs, defense: ivs, spAttack: ivs, spDefense: ivs, speed: ivs } } : {}),
      },
    }, this.random).toJSON();
  }

  /** Enseña el combate y vuelve al mapa sin cambiarle nada al jugador. Devuelve si se ha visto entero. */
  async execute(demo: DemoBattleConfig): Promise<boolean> {
    const own = this.session.requirePlayer();
    const config = await this.data.getGameConfig();
    const foe = await this.mon(demo.foe);
    // El que no tiene Pokémon no saca a nadie: el motor solo necesita uno para empezar.
    const party = demo.party.length > 0 ? await Promise.all(demo.party.map((m) => this.mon(m))) : [{ ...foe, uid: `${foe.uid}-demo` as PokemonData['uid'] }];
    this.session.player = withDemoBag(own.with({ name: demo.name, gender: demo.gender, party }), demo.bag);
    const run: Run = { demo, config, talk: new Commentary(demo.comments ?? []), over: false };
    try {
      const playing = this.play(run, party, foe);
      playing.catch(() => undefined);
      const stopped = demo.stoppable ? this.renderer.demoStopped?.() : undefined;
      await Promise.race([playing, ...(stopped ? [stopped.then(() => { throw new DemoStopped(); })] : [])]);
      return true;
    } catch (error) {
      if (error instanceof DemoStopped) return false;
      throw error;
    } finally {
      run.over = true;
      this.session.player = own;
      this.session.battle = null;
      this.session.mode = 'overworld';
      await this.renderer.setMode('overworld');
      await this.renderer.showMap(this.session.effectiveMap(), own);
    }
  }

  /** Espera a la pantalla; si mientras tanto se ha dejado el combate, no se sigue con él. */
  private async shown(run: Run, showing: Promise<unknown> | undefined): Promise<void> {
    await showing;
    if (run.over) throw new DemoStopped();
  }

  /** El combate, de principio a fin. */
  private async play(run: Run, playerParty: readonly PokemonData[], foe: PokemonData): Promise<void> {
    const { demo, config, talk } = run;
    const place = demo.place ? { environment: demo.place as BattleEnvironment, backdrop: demo.place as BattleEnvironment } : this.session.battlePlace(config, null, demo.foe.species);
    const started = this.engine.start({
      kind: 'wild', format: 'single', playerParty, opponentParty: [foe], opponentTrainer: null, demo: demo.exact ? 'exact' : 'watched',
      initialWeather: { weather: demo.place ? 'none' : battleWeatherFor(this.session.weather, config), turnsLeft: null },
      initialTerrain: demo.place ? null : battleTerrainFor(this.session.weather, config),
      canEscape: false, playerTrainerId: this.session.requirePlayer().data.trainerId, playerName: demo.name,
      environment: place.environment,
    });
    let state: BattleState = started.state.id ? started.state : { ...started.state, id: BattleId('demo') };
    this.session.battle = state;
    this.session.mode = 'battle';
    this.audio.playMusic(config.audio.wildBattle);
    await this.shown(run, this.renderer.battleTransition?.({ id: demo.transition, playerGender: demo.gender, opponents: [] }));
    await this.shown(run, this.renderer.setMode('battle'));
    await this.shown(run, this.renderer.showBattle(state, { inventory: this.session.requirePlayer().data.inventory, playerGender: demo.gender, playerBack: demo.back, stoppable: demo.stoppable === true, ...(demo.used ? { usedItem: demo.used } : {}), ...place }));
    const alone = demo.party.length === 0;
    await this.show(run, started.events.filter((e) => !(alone && e.type === 'battle.pokemon_sent_out' && e.at.side === 'player')), state);
    for (let n = 0; ; n++) {
      const action = demo.turns[Math.min(n, demo.turns.length - 1)]!;
      await this.shown(run, this.renderer.battleDemo?.(this.step(run, state, action)));
      if (action.kind === 'throw') break;
      const turn = this.turn(state, action, demo.foeMoves?.[n % demo.foeMoves.length], n < demo.turns.length - 1);
      if (!turn) break;
      state = this.session.battle = turn.state;
      await this.show(run, turn.events, state);
      if (state.outcome || state.phase !== 'awaiting_actions') break;
    }
    await this.say(run, talk.at('end'), state);
  }

  /** Lo que tiene que hacer la pantalla para elegir esa acción, con lo que se comenta por el camino. */
  private step({ demo, talk }: Run, state: BattleState, action: DemoAction): DemoBattleStep {
    const menus: readonly DemoMoment[] = ['action', action.kind === 'fight' ? 'move' : action.kind === 'switch' ? 'party' : 'bag'];
    const { prompt, returns, beforeThrow, caught } = demo;
    return {
      state, action, name: demo.name, comments: Object.fromEntries(menus.map((menu) => [menu, talk.at(menu)])), waits: demo.waits,
      ...(prompt ? { prompt } : {}), ...(returns ? { returns } : {}), ...(beforeThrow ? { beforeThrow } : {}), ...(caught ? { caught } : {}),
    };
  }

  /** Dice unos comentarios en el cuadro de quien enseña. */
  private async say(run: Run, comments: readonly DemoComment[], state: BattleState): Promise<void> {
    for (const { text = '', light } of comments) await this.shown(run, this.renderer.play({ type: 'battle.coach', battleId: state.id, lines: [{ key: text, ...(light ? { light: ALLY } : {}) }] }));
  }

  /** Enseña unos sucesos, con el comentario que toque antes de cada uno; al ganar, suena la victoria. */
  private async show(run: Run, events: readonly DomainEvent[], state: BattleState): Promise<void> {
    let won = false;
    for (const event of events) {
      const moment = momentOf(event);
      if (moment) await this.say(run, run.talk.at(moment), state);
      if (moment === 'experience' && !won) {
        won = true;
        this.audio.playMusic(run.config.audio.wildVictory);
      }
      await this.shown(run, this.renderer.play(event));
    }
  }

  /** Un turno; si aún queda guion por delante y el combate se acabaría, se repite (el original contaba con que no pasara). */
  private turn(state: BattleState, action: Exclude<DemoAction, { kind: 'throw' }>, foeMove: number | undefined, more: boolean): BattleTransition | null {
    const own: BattleAction = action.kind === 'fight' ? { kind: 'fight', actor: ALLY, moveSlot: action.move, target: FOE }
      : action.kind === 'switch' ? { kind: 'switch', actor: ALLY, partyIndex: action.to }
        : { kind: 'item', actor: ALLY, itemId: ItemId(action.item), targetPartyIndex: action.on };
    const actions: BattleAction[] = [own, ...(foeMove === undefined ? [] : [{ kind: 'fight', actor: FOE, moveSlot: foeMove, target: ALLY } as const])];
    for (let tries = 0; tries < 20; tries++) {
      const turn = this.engine.submitActions(state, actions);
      if (!turn.ok) return null;
      if (!more || (!turn.value.state.outcome && turn.value.state.phase === 'awaiting_actions')) return turn.value;
    }
    return null;
  }
}
