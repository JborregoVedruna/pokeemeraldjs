import { friendshipContext } from './friendshipContext';
import { fieldGen } from '../../domain/config/FieldRules';
import { monStats } from '../../domain/pokemon/MonStats';
import { feature } from '../../domain/config/Features';
import { levelCap } from '../../domain/mechanics/Caps';
import * as Storage from '../../domain/storage/PokemonStorage';
import { EMPTY_GAME_CONFIG, type GameConfig } from '../../domain/config/GameConfig';
import { textPages } from '../../shared/Texts';
import { expForLevel, levelForExp } from '../../domain/mechanics/Experience';
import { adjustFriendship } from '../../domain/pokemon/Friendship';
import { maxPp, type MoveId } from '../../domain/pokemon/Move';
import { MAX_MOVES, PokemonInstance, type PokemonData, type PokemonUid } from '../../domain/pokemon/PokemonInstance';
import type { Species, SpeciesId } from '../../domain/pokemon/Species';
import { evolutionCost, evolutionTarget, splitEvolution, type EvolutionContext, type EvolutionTrigger } from '../../domain/pokemon/Evolution';
import { markCaught } from '../../domain/pokedex/Pokedex';
import { timeOfDay } from '../../domain/world/TimeOfDay';
import { ItemId } from '../../domain/items/Item';
import type { PlayerState } from '../../domain/player/PlayerState';
import type { GameSession } from '../session/GameSession';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IClockPort } from '../ports/driven/IClockPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import { pokedexId } from './pokedexIds';
import { chooseMoveToReplace, learnedMoveText, type MoveLearnDialog, type MoveLearnStyle, forgetRules } from './MoveLearnFlow';

/**
 * Evolución fuera de combate (evolution_scene.c): tras un combate en el que subió de
 * nivel, con el Caramelo Raro o con una piedra. La escena se puede cancelar con B
 * (salvo con piedras); después aprende los movimientos de su nueva forma.
 */
export class EvolutionService {
  constructor(
    private readonly session: GameSession,
    private readonly data: IDataRepositoryPort,
    private readonly presenter: IRendererPort,
    private readonly events: IEventPublisherPort,
    private readonly audio: IAudioPort,
    private readonly clock: IClockPort | null = null,
  ) {}

  private config: GameConfig | null = null;

  /** Los datos del juego, leídos una sola vez. */
  private async gameConfig(): Promise<GameConfig> {
    this.config ??= await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    return this.config;
  }

  /** Contexto de las condiciones (hora, zona, equipo, mochila…). */
  async context(criticalHits?: (uid: string) => number): Promise<EvolutionContext> {
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    const types = new Map(await Promise.all(player.data.party.map(async (p) => [String(p.speciesId), (await this.data.getSpecies(p.speciesId).catch(() => null))?.types ?? []] as const)));
    const [moves, items] = await Promise.all([this.data.getAllMoves(), this.data.getAllItems().catch(() => new Map())]);
    const hour = new Date(this.clock?.now() ?? Date.now()).getHours();
    return {
      timeOfDay: timeOfDay(hour, config.timesOfDay),
      region: config.region,
      mapSection: this.session.currentMap?.data.regionMapSection ?? null,
      mapId: this.session.currentMap?.id ?? null,
      party: player.data.party,
      speciesTypes: (id) => types.get(id) ?? [],
      weather: this.session.weather,
      leaderSteps: this.session.leaderSteps.count,
      ...(criticalHits ? { criticalHits } : {}),
      ignoresEverstone: (id) => id === 'kadabra' && fieldGen(config, 'everstoneExceptions') >= 4,
      bagCount: (itemId) => player.inventory.quantityOf(ItemId(itemId)),
      moveType: (moveId) => moves.get(moveId as MoveId)?.type,
      holdEffect: (itemId) => (items.get(itemId as never) as { holdEffect?: string } | undefined)?.holdEffect,
    };
  }

  /** ¿Puede evolucionar con este desencadenante? (sin animar nada) */
  async target(mon: PokemonData, trigger: EvolutionTrigger, criticalHits?: (uid: string) => number): Promise<SpeciesId | null> {
    const species = await this.data.getSpecies(mon.speciesId).catch(() => null);
    return species ? evolutionTarget(mon, species, trigger, await this.context(criticalHits)) : null;
  }

  /** TryEvolvePokemon: tras un combate, los que han subido de nivel y los que evolucionan por lo que han hecho en él. */
  async afterBattle(leveled: readonly PokemonUid[], criticalHits: (uid: string) => number): Promise<void> {
    for (const { uid } of this.session.requirePlayer().data.party) {
      const mon = this.session.requirePlayer().data.party.find((p) => p.uid === uid);
      if (!mon || mon.isEgg || mon.currentHp <= 0) continue;
      const up = leveled.includes(uid) ? await this.target(mon, { kind: 'level_up', inBattle: true }) : null;
      const into = up ?? (await this.target(mon, { kind: 'battle_end' }, criticalHits));
      if (into) await this.evolve(uid, into, true);
    }
  }

  /** Tras el Caramelo Raro: evolucionan los que lo cumplen, uno tras otro. */
  async afterLevelUp(uids: readonly PokemonUid[]): Promise<void> {
    for (const uid of uids) {
      const mon = this.session.requirePlayer().data.party.find((p) => p.uid === uid);
      if (!mon || mon.currentHp <= 0) continue;
      const into = await this.target(mon, { kind: 'level_up' });
      if (into) await this.evolve(uid, into, true);
    }
  }

  /**
   * Caramelo Raro (un nivel) o Caramelo Exp. (`exp` puntos, que pueden subir varios): sube las estadísticas, aprende los
   * movimientos de los niveles que pasa y evoluciona si toca. Con el Caramelo Raro al máximo nivel, solo evoluciona.
   */
  async rareCandy(uid: PokemonUid, exp?: number): Promise<boolean> {
    const player = this.session.requirePlayer();
    const index = player.data.party.findIndex((p) => p.uid === uid);
    const mon = player.data.party[index];
    if (!mon) return false;
    const rules = await this.gameConfig();
    const cap = levelCap(rules, player);
    const capped = feature(rules, 'caps.rareCandy');
    if (mon.level >= 100 || (capped && mon.level >= cap)) {
      const into = exp === undefined ? await this.target(mon, { kind: 'level_up' }) : null;
      return into ? this.evolve(uid, into, true) : false;
    }
    const species = await this.data.getSpecies(mon.speciesId);
    const max = expForLevel(species.growthRate, capped && feature(rules, 'caps.expGain') === 'none' ? cap : 100);
    const experience = exp === undefined ? Math.max(mon.experience, expForLevel(species.growthRate, mon.level + 1)) : Math.min(max, mon.experience + exp);
    const level = exp === undefined ? mon.level + 1 : Math.max(mon.level, levelForExp(species.growthRate, experience));
    const stats = monStats(species, { ...mon, level });
    const next = { ...mon, level, experience, stats, currentHp: mon.currentHp === 0 ? 0 : Math.min(stats.hp, mon.currentHp + (stats.hp - mon.stats.hp)) };
    const raised = adjustFriendship(next, 'grow_level', await friendshipContext(this.session, this.data));
    const updated = player.withParty(player.data.party.map((p, i) => PokemonInstance.create(i === index ? raised : p)));
    if (!updated.ok) return false;
    this.session.player = updated.value;
    const config = await this.gameConfig();
    const name = mon.nickname ?? species.name;
    const grew = level > mon.level;
    if (grew && config.audio.levelUp) void this.audio.playFanfare(config.audio.levelUp);
    const message = exp === undefined
      ? textPages('gText_PkmnElevatedToLvVar2', { STR_VAR_1: name, STR_VAR_2: level })
      : textPages(grew ? 'gText_PkmnGainedExpAndElevatedToLvVar3' : 'gText_PkmnGainedExp', { STR_VAR_1: name, STR_VAR_2: exp, STR_VAR_3: level });
    await this.presenter.showMessage(message, { ask: 'none' });
    await this.presenter.closeMessage();
    if (grew) {
      for (const learn of species.levelUpMoves.filter((m) => m.level > mon.level && m.level <= level)) await this.learnMove(uid, learn.moveId);
      await this.afterLevelUp([uid]);
    }
    this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party });
    return true;
  }

  /** Piedras evolutivas: devuelve si ha evolucionado. */
  async withItem(uid: PokemonUid, itemId: string): Promise<boolean> {
    const mon = this.session.requirePlayer().data.party.find((p) => p.uid === uid);
    if (!mon) return false;
    const into = await this.target(mon, { kind: 'item', itemId });
    if (!into) return false;
    return this.evolve(uid, into, false);
  }

  /** Escena de evolución y cambio de especie; devuelve false si se cancela. */
  async evolve(uid: PokemonUid, into: SpeciesId, canStop: boolean): Promise<boolean> {
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    const index = player.data.party.findIndex((p) => p.uid === uid);
    const mon = player.data.party[index];
    if (!mon) return false;
    const [from, to] = await Promise.all([this.data.getSpecies(mon.speciesId), this.data.getSpecies(into)]);
    const name = mon.nickname ?? from.name;
    const { evolutionIntro: intro, evolution: loop } = config.audio;
    const done = await this.presenter.playEvolution({
      mon, into: to.id, canStop, text: textPages('gText_PkmnIsEvolving', { STR_VAR_1: name }),
      music: { ...(intro ? { intro } : {}), ...(loop ? { loop } : {}) },
    });
    if (!done) {
      await this.presenter.showMessage(textPages('gText_PkmnStoppedEvolving', { STR_VAR_1: name }), { ask: 'none', waitForButton: true });
      await this.presenter.closeMessage();
      await this.leave();
      return false;
    }
    // El objeto que pide (Revestimiento Metálico, los Confites…) y los de la mochila se gastan.
    const cost = evolutionCost(mon, from, to.id, await this.context());
    const evolved = { ...this.evolvedData(mon, from, to), ...(cost.held ? { heldItemId: null } : {}) };
    const party = player.data.party.map((p, i) => (i === index ? evolved : p));
    const updated = (await this.spend(player, cost.bag)).withParty(party.map((p) => PokemonInstance.create(p)));
    if (!updated.ok) return false;
    this.session.player = markCaught(updated.value, await pokedexId(this.data, to.id));
    const ctx = await this.context();
    if (config.audio.evolved) void this.audio.playFanfare(config.audio.evolved);
    await this.presenter.showMessage(textPages('gText_CongratsPkmnEvolved', { STR_VAR_1: name, STR_VAR_2: to.name }), { ask: 'none', waitForButton: true });
    await this.presenter.closeMessage();
    // Movimientos de evolución (nivel 0) y los de su nivel actual en la nueva forma.
    // P_EVOLUTION_LEVEL_1_LEARN: desde la 8.ª generación, los de nivel 1 no se aprenden al evolucionar.
    const skipsFirst = fieldGen(config, 'evolutionLevelOneMoves') >= 8;
    for (const learn of to.levelUpMoves.filter((m) => m.level === 0 || (m.level === evolved.level && !(skipsFirst && m.level === 1)))) {
      await this.learnMove(uid, learn.moveId, 'battle');
    }
    await this.leave();
    // Nincada: si hay hueco y una Poké Ball, aparece también Shedinja.
    const split = splitEvolution(mon, from, to.id, ctx);
    if (split) {
      // La condición de la mochila (IF_BAG_ITEM_COUNT, una Poké Ball) es la Ball que se gasta.
      const ball = split.conditions?.find((c) => c.kind === 'bag_item_count');
      await this.addSplit(evolved, split.into, ball?.kind === 'bag_item_count' ? ball.itemId : null);
    }
    this.events.publish({ type: 'party.changed', party: this.session.requirePlayer().data.party });
    this.events.publish({ type: 'player.updated', player: this.session.requirePlayer().toJSON() });
    return true;
  }

  /** Quita de la mochila lo que gasta una evolución. */
  private async spend(player: PlayerState, cost: { readonly itemId: string; readonly count: number } | null): Promise<PlayerState> {
    const item = cost ? await this.data.getItem(ItemId(cost.itemId)).catch(() => null) : null;
    const removed = cost && item ? player.inventory.remove(item.pocket, item.id, cost.count) : null;
    return removed?.ok ? player.withInventory(removed.value) : player;
  }

  /**
   * TrySpecialOverworldEvo y Script_TriggerMultipleEvolutions: evolucionan, uno tras otro, los del equipo a los que les
   * vale (`only`: solo el primero). Devuelve cuántos lo han hecho.
   */
  async special(trigger: Extract<EvolutionTrigger, { kind: 'spin' | 'script' }>, canStop: boolean, only = false): Promise<number> {
    let evolved = 0;
    for (const { uid } of this.session.requirePlayer().data.party) {
      const mon = this.session.requirePlayer().data.party.find((p) => p.uid === uid);
      const into = mon && !mon.isEgg ? await this.target(mon, trigger) : null;
      if (!into) continue;
      if (await this.evolve(uid, into, canStop)) evolved++;
      if (only) break;
    }
    return evolved;
  }

  /** ¿Evolucionaría con eso? (GetEvolutionTargetSpecies con CHECK_EVO: sin hacerlo). */
  async wouldEvolve(mon: PokemonData, trigger: EvolutionTrigger): Promise<boolean> {
    return !mon.isEgg && (await this.target(mon, trigger)) !== null;
  }

  /** Al salir de la escena vuelve la música del mapa (Overworld_PlaySpecialMapMusic); la pone la aplicación. */
  onSceneClosed: (() => void) | null = null;

  /** Cierra la escena de la evolución y avisa a quien la abrió. */
  private async leave(): Promise<void> {
    await this.presenter.closeEvolution?.();
    this.onSceneClosed?.();
  }

  /** Nueva especie: estadísticas recalculadas, misma habilidad por posición, PS perdidos conservados. */
  private evolvedData(mon: PokemonData, from: Species, to: Species): PokemonData {
    const stats = monStats(to, mon);
    const slot = Math.max(0, from.abilities.indexOf(mon.abilityId));
    const abilityId = mon.abilityId === from.hiddenAbility && to.hiddenAbility ? to.hiddenAbility : to.abilities[slot] ?? to.abilities[0] ?? mon.abilityId;
    const lost = mon.stats.hp - mon.currentHp;
    return { ...mon, speciesId: to.id, stats, abilityId, currentHp: Math.max(mon.currentHp > 0 ? 1 : 0, stats.hp - lost) };
  }

  /** Añade al que sale de más al evolucionar, como Shedinja (CreateShedinja). */
  private async addSplit(parent: PokemonData, speciesId: SpeciesId, ball: string | null): Promise<void> {
    const player = this.session.requirePlayer();
    if (player.data.party.length >= 6 || (ball && player.inventory.quantityOf(ItemId(ball)) < 1)) return;
    const species = await this.data.getSpecies(speciesId);
    const stats = monStats(species, parent);
    // CreateShedinja: copia del Pokémon sin mote ni objeto ni hojas brillantes, con su Poké Ball.
    const { tokens: _tokens, crown: _crown, ...kept } = parent;
    const copy: PokemonData = {
      ...kept,
      uid: `${parent.uid}-split` as PokemonUid,
      speciesId,
      nickname: null,
      heldItemId: null,
      stats,
      currentHp: stats.hp,
      status: { kind: 'none' },
      abilityId: species.abilities[0] ?? parent.abilityId,
      caughtBall: ball ?? parent.caughtBall,
    };
    let base = player;
    if (ball) {
      const item = await this.data.getItem(ItemId(ball)).catch(() => null);
      const removed = item ? player.inventory.remove(item.pocket, item.id) : null;
      if (!removed?.ok) return;
      base = player.withInventory(removed.value);
    }
    const updated = base.withParty([...base.party, PokemonInstance.create(copy)]);
    if (updated.ok) this.session.player = markCaught(updated.value, await pokedexId(this.data, speciesId));
  }

  /**
   * Aprender un movimiento fuera de combate (MoveLearnFlow): con hueco se aprende sin más; con cuatro se
   * pregunta cuál olvidar en la ficha del original. `style` = 'battle' en la evolución (evolution_scene.c usa los
   * textos de combate) y 'party' en el equipo (MT/MO, tutores, Caramelo Raro). Devuelve si lo ha aprendido.
   */
  /**
   * `ui`: la pantalla que pregunta (el Recordador usa su ventana de mensajes); sin ella, el cuadro de diálogo. Sin `fullPp`,
   * el nuevo no tiene más PP que los que le quedaban al olvidado.
   */
  async learnMove(uid: PokemonUid, moveId: MoveId, style: MoveLearnStyle = 'party', ui?: MoveLearnDialog, fullPp = true): Promise<boolean> {
    const player = this.session.requirePlayer();
    // Puede ser un Pokémon del PC (tutor con chooseboxmon: LearnMove_GetBoxMonFromTaskData).
    const loc = Storage.findMon(player, uid);
    const mon = loc ? Storage.monAt(player, loc) : null;
    if (!loc || !mon || mon.moves.some((m) => m.moveId === moveId)) return false;
    const move = await this.data.getMove(moveId).catch(() => null);
    if (!move) return false;
    const config = await this.gameConfig();
    const name = mon.nickname ?? (await this.data.getSpecies(mon.speciesId)).name;
    const slot = { moveId, pp: maxPp(move, 0), ppUps: 0 };
    let moves = mon.moves;
    if (moves.length < MAX_MOVES) moves = [...moves, slot];
    else {
      const known = await Promise.all(moves.map((m) => this.data.getMove(m.moveId).then((x) => x.name).catch(() => String(m.moveId))));
      const dialog: MoveLearnDialog = ui ?? {
        message: async (pages) => {
          await this.presenter.showMessage(pages, { ask: 'none' });
        },
        ask: (pages) => this.presenter.showMessage(pages, { ask: 'yesno' }),
        chooseMoveToForget: async (request) => {
          await this.presenter.closeMessage();
          return this.presenter.chooseMoveToForget(request);
        },
        playSe: (id) => this.audio.playSound(id.toLowerCase()),
      };
      const replaced = await chooseMoveToReplace(
        dialog,
        { mon, moveId, unforgettable: forgetRules(config).unforgettable },
        { mon: name, move: move.name, known },
        { style, ...forgetRules(config) },
      );
      if (replaced === null) {
        if (!ui) await this.presenter.closeMessage();
        return false;
      }
      // RemoveMonPPBonus + SetMonMoveSlot: el nuevo con todos sus PP y sin Más PP.
      moves = moves.map((m, i) => (i === replaced ? { ...slot, pp: fullPp ? slot.pp : Math.min(slot.pp, m.pp) } : m));
    }
    this.session.player = Storage.replaceMonAt(this.session.requirePlayer(), loc, { ...mon, moves });
    if (config.audio.levelUp) void this.audio.playFanfare(config.audio.levelUp);
    if (ui) {
      await ui.message(learnedMoveText(style, name, move.name));
      return true;
    }
    await this.presenter.showMessage(learnedMoveText(style, name, move.name), { ask: 'none' });
    await this.presenter.closeMessage();
    return true;
  }
}
