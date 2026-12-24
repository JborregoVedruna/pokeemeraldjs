import { ok, err, domainError, type Result } from '../../shared/Result';
import { Inventory } from '../../domain/items/Inventory';
import { ItemId } from '../../domain/items/Item';
import { berryRules } from '../../domain/berries/BerryRules';
import { berryFor, plantTree, type BerryTreeState } from '../../domain/berries/BerryTree';
import { EMPTY_GAME_CONFIG } from '../../domain/config/GameConfig';
import { PlayerState } from '../../domain/player/PlayerState';
import type { PokemonFactory } from '../../domain/services/PokemonFactory';
import type { SpeciesId } from '../../domain/pokemon/Species';
import type { Direction } from '../../domain/world/Direction';
import { TilePosition } from '../../domain/world/TilePosition';
import type { MapId } from '../../domain/world/WorldMap';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { IClockPort } from '../ports/driven/IClockPort';
import { NO_MAP_SCRIPTS, type MapLifecycle } from '../scripting/MapLifecycle';

export interface NewGameInput {
  readonly playerName: string;
  readonly gender: 'male' | 'female';
  /** El nombre del rival, si lo ha puesto el jugador. */
  readonly rivalName?: string;
  readonly mapId: MapId;
  readonly position: { readonly x: number; readonly y: number };
  readonly facing: Direction;
  /** Pokémon inicial (hasta implementar la escena del laboratorio). */
  readonly starter: { readonly speciesId: SpeciesId; readonly level: number } | null;
  readonly money?: number;
  /** Flags adicionales (p. ej. para saltarse escenas que aún no existen). */
  readonly extraFlags?: readonly string[];
  /** Variables de partida iniciales (p. ej. para empezar en un punto concreto de la historia). */
  readonly vars?: Readonly<Record<string, number>>;
  /** Objetos iniciales de la mochila. */
  readonly items?: readonly { readonly itemId: ItemId; readonly quantity: number }[];
}

/** Crea una partida nueva y coloca al jugador en el mapa inicial. */
export class NewGameUseCase {
  constructor(
    private readonly session: GameSession,
    private readonly data: IDataRepositoryPort,
    private readonly factory: PokemonFactory,
    private readonly random: IRandomPort,
    private readonly events: IEventPublisherPort,
    private readonly renderer: IRendererPort,
    private readonly clock: IClockPort,
    private readonly lifecycle: MapLifecycle = NO_MAP_SCRIPTS,
  ) {}

  /** Empieza una partida nueva donde diga el juego. Falla si el mapa no existe. */
  async execute(input: NewGameInput): Promise<Result<PlayerState>> {
    const map = await this.data.getMap(input.mapId).catch(() => null);
    if (!map) return err(domainError('new_game.map_missing', `No existe el mapa ${input.mapId}`));
    const position = TilePosition.of(input.position.x, input.position.y);
    if (!map.contains(position)) return err(domainError('new_game.bad_position', `Posición fuera del mapa ${position}`));

    const trainerId = this.random.nextUint32();
    const initialFlags = await this.data.getNewGameFlags().catch(() => [] as readonly string[]);
    let party: PlayerState['data']['party'] = [];
    if (input.starter) {
      const [species, moves] = await Promise.all([this.data.getSpecies(input.starter.speciesId), this.data.getAllMoves()]);
      const starter = this.factory.create(
        { species, level: input.starter.level, moves, originalTrainer: { name: input.playerName, id: trainerId } },
        this.random,
      );
      party = [{ ...starter.toJSON(), caughtBall: 'poke_ball' }];
    }

    let inventory = Inventory.empty();
    for (const { itemId, quantity } of input.items ?? []) {
      const item = await this.data.getItem(itemId).catch(() => null);
      if (!item) continue;
      const added = inventory.add(item.pocket, item.id, quantity);
      if (added.ok) inventory = added.value;
    }

    // Árboles de bayas iniciales (EventScript_ResetAllBerries): con bayas, sin crecer hasta que se vean.
    const berryData = await this.data.getBerries().catch(() => null);
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const rules = berryRules(config);
    const berryTrees: Record<string, BerryTreeState> = {};
    for (const t of berryData?.initialTrees ?? []) {
      const berry = berryData?.berries.find((b) => b.item === t.item);
      if (berry) berryTrees[String(t.tree)] = plantTree(berryFor(berry, rules), t.stage, false, this.random, rules);
    }

    const player = PlayerState.fromJSON({
      name: input.playerName,
      gender: input.gender,
      ...(input.rivalName ? { rivalName: input.rivalName } : {}),
      trainerId,
      location: { mapId: map.id, position: position.toJSON(), facing: input.facing },
      movementMode: 'walk',
      party,
      boxes: [],
      // sNewGamePCItems (player_pc.c): el PC del jugador empieza con una Poción.
      pcItems: config.newGamePcItems.map((i) => ({ itemId: ItemId(i.item), quantity: i.quantity })),
      berryTrees,
      berryClockMs: this.clock.now(),
      inventory: inventory.toJSON(),
      money: input.money ?? 3000,
      flags: [...new Set([...initialFlags, ...(input.extraFlags ?? [])])],
      vars: { ...(input.vars ?? {}) },
      pokedex: { seen: party.map((p) => p.speciesId), caught: party.map((p) => p.speciesId) },
      badges: [],
      repelStepsLeft: 0,
      playTimeMs: 0,
    });

    this.session.player = player;
    this.session.currentMap = map;
    this.session.battle = null;
    this.session.mode = 'overworld';
    this.session.openMenu = null;
    this.session.playClockStartedAt = this.clock.now();
    await this.renderer.setMode('overworld');
    const effective = await this.lifecycle.prepareMap(map);
    await this.renderer.showMap(effective, this.session.requirePlayer());
    this.events.publishAll([
      { type: 'game.new_game', player: player.toJSON() },
      { type: 'party.changed', party: player.data.party },
    ]);
    await this.lifecycle.afterEnter();
    return ok(this.session.requirePlayer());
  }
}
