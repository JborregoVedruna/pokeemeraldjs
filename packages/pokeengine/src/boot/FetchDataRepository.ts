import {
  type ContestJson,
  DataNotFoundError,
  RuledData,
  itemWith,
  speciesWith,
  taughtHere,
  scriptsWith,
  WorldMap,
  type Ability,
  type AbilityId,
  type IDataRepositoryPort,
  type Item,
  type ItemId,
  type MapId,
  type HealLocation,
  type Move,
  type ScriptData,
  type RegionMapData,
  type MatchCallData,
  type EasyChatData,
  type TrainerHillData,
  type TrainerTowerData,
  type AthleticsData, type FollowerTalkData, type FrontierData, type ChallengeData, type WardrobeData,
  type DecorationData,
  type BerryData,
  type FeatureConfig,
  type GameConfig,
  type MoveId,
  type Species,
  type SpeciesId,
  type Trainer,
  type TrainerSlideData,
  withSlides,
  type TrainerId,
  type TypeChart,
  type TypeChartData,
  type GenerationData,
  type RuleChoice,
  type WorldMapData,
} from '@pokejs/core';

/** IDataRepositoryPort que lee los JSON generados por el data-pipeline (servidos en /data). */
export class FetchDataRepository implements IDataRepositoryPort {
  private readonly cache = new Map<string, Promise<unknown>>();
  private scripts: Promise<ScriptData> | null = null;
  private species: Promise<ReadonlyMap<SpeciesId, Species>> | null = null;
  private items: Promise<ReadonlyMap<ItemId, Item>> | null = null;
  private ruled: Promise<RuledData> | null = null;
  private config: Promise<GameConfig> | null = null;

  /** `features`: funciones opcionales que se cambian sobre las del juego (en desarrollo y en las pruebas). */
  constructor(private readonly baseUrl: string, private readonly features: FeatureConfig = {}) {}

  /** Lo que cambia con las reglas de combate: una sola vez y siempre las mismas instancias. */
  private rules(): Promise<RuledData> {
    return (this.ruled ??= (async () => {
      const [moves, abilities, typeChart, config, generations] = await Promise.all([
        this.indexed<MoveId, Move>('moves.json').catch(() => new Map<MoveId, Move>()),
        this.indexed<AbilityId, Ability>('abilities.json').catch(() => new Map<AbilityId, Ability>()),
        this.json<TypeChartData>('type_chart.json').catch(() => ({})),
        this.json<GameConfig>('game_config.json').catch(() => null),
        this.json<GenerationData>('battle_generations.json').catch(() => undefined),
      ]);
      const own = config?.features ?? {};
      return new RuledData({ moves, abilities, typeChart, own, features: { ...own, ...this.features }, ...(generations ? { generations } : {}) });
    })());
  }

  /** Cambia las reglas de combate elegidas en OPCIONES. */
  async chooseRules(choice: RuleChoice): Promise<void> {
    (await this.rules()).choose(choice);
  }

  /** Un fichero de datos con lo que cambian las funciones opcionales encendidas. */
  private async changed<K extends string, T extends { readonly id: K }>(file: string, change: (value: T, features: FeatureConfig | undefined) => T): Promise<ReadonlyMap<K, T>> {
    const [all, config] = await Promise.all([this.indexed<K, T>(file), this.getGameConfig().catch(() => null)]);
    return new Map([...all].map(([id, value]) => [id, change(value, config?.features)]));
  }

  /** Una especie. Falla si no existe. */
  async getSpecies(id: SpeciesId): Promise<Species> {
    return this.pick('species', await this.getAllSpecies(), id);
  }
  /** Lo que se puede enseñar en este juego: los movimientos de sus MT y MO, y los de sus tutores. */
  private async taughtMoves(): Promise<ReadonlySet<string>> {
    const [items, config] = await Promise.all([this.getAllItems(), this.getGameConfig().catch(() => null)]);
    // Cada objeto que enseña un movimiento es una máquina.
    const machines = [...items.values()].flatMap(({ effect }) => (effect.kind === 'teach_move' ? [String(effect.moveId)] : []));
    return new Set([...machines, ...(config?.tutorMoves ?? [])]);
  }

  /**
   * Todas las especies: las del catálogo, con el número que tienen en la Pokédex regional del juego (`regional_dex.json`), si la hay,
   * y con lo que se les puede enseñar en él.
   */
  async getAllSpecies(): Promise<ReadonlyMap<SpeciesId, Species>> {
    this.species ??= Promise.all([
      this.changed<SpeciesId, Species>('species.json', speciesWith),
      this.json<Readonly<Record<string, number>>>('regional_dex.json').catch(() => ({}) as Readonly<Record<string, number>>),
      this.taughtMoves(),
    ]).then(([all, regional, taught]) => new Map([...all].map(([id, s]) => {
      // De la lista entera del catálogo, solo lo que enseña este juego.
      const own = taughtHere(s, taught);
      return [id, regional[id] === undefined ? own : { ...own, regionalDex: regional[id] }];
    })));
    return this.species;
  }
  /** Un movimiento. Falla si no existe. */
  async getMove(id: MoveId): Promise<Move> {
    return this.pick('move', await this.getAllMoves(), id);
  }
  /** Todos los movimientos, con las reglas elegidas. */
  async getAllMoves(): Promise<ReadonlyMap<MoveId, Move>> {
    return (await this.rules()).moves;
  }
  /** Una habilidad. Falla si no existe. */
  async getAbility(id: AbilityId): Promise<Ability> {
    return this.pick('ability', await this.getAllAbilities(), id);
  }
  /** Todas las habilidades, con las reglas elegidas. */
  async getAllAbilities(): Promise<ReadonlyMap<AbilityId, Ability>> {
    return (await this.rules()).abilities;
  }
  /** Un objeto. Falla si no existe. */
  async getItem(id: ItemId): Promise<Item> {
    return this.pick('item', await this.getAllItems(), id);
  }
  /** Todos los objetos. */
  async getAllItems(): Promise<ReadonlyMap<ItemId, Item>> {
    this.items ??= this.changed<ItemId, Item>('items.json', itemWith);
    return this.items;
  }
  /** Lo que dicen los entrenadores en mitad del combate; un juego sin ese fichero no tiene ninguna. */
  private slides(): Promise<TrainerSlideData> {
    return this.json<TrainerSlideData>('trainer_slides-en.json').catch(() => ({}));
  }
  /** Un entrenador. Falla si no existe. */
  async getTrainer(id: TrainerId): Promise<Trainer> {
    return withSlides(this.pick('trainer', await this.indexed<TrainerId, Trainer>('trainers.json'), id), await this.slides());
  }
  /** Compañeros de los combates con pareja (battle_partners.party). */
  async getBattlePartner(id: TrainerId): Promise<Trainer> {
    return withSlides(this.pick('trainer', await this.indexed<TrainerId, Trainer>('battle_partners.json'), id), await this.slides());
  }
  /** La tabla de tipos, con las reglas elegidas. */
  async getTypeChart(): Promise<TypeChart> {
    return (await this.rules()).typeChart;
  }
  /** Las flags con las que empieza una partida. */
  async getNewGameFlags(): Promise<readonly string[]> {
    return (await this.json<{ flags: readonly string[] }>('new_game.json')).flags;
  }
  /** Los sitios donde se despierta tras perder. */
  getHealLocations(): Promise<readonly HealLocation[]> {
    return this.json<readonly HealLocation[]>('heal_locations.json');
  }
  /** El mapa de la región. */
  getRegionMap(): Promise<RegionMapData> {
    return this.json<RegionMapData>('region_map.json');
  }
  /** Los datos propios del juego. */
  getGameConfig(): Promise<GameConfig> {
    // Las funciones son siempre el mismo objeto: al elegir otras reglas cambia por dentro.
    return (this.config ??= Promise.all([this.json<GameConfig>('game_config.json'), this.rules()]).then(([config, ruled]) => ({ ...config, features: ruled.features })));
  }
  /** Textos del original en el idioma del juego (strings-en.json; strings-sp.json cuando exista). */
  getStrings(): Promise<Readonly<Record<string, string>>> {
    return this.json<Record<string, string>>('strings-en.json');
  }
  /** El teclado de nombres. */
  async getNamingScreen(): Promise<{ readonly layout: unknown; readonly texts: Readonly<Record<string, string>> }> {
    const [layout, texts] = await Promise.all([this.json<unknown>('naming_screen.json'), this.json<Record<string, string>>('naming_screen-en.json')]);
    return { layout, texts };
  }
  /** Los concursos. */
  getContest(): Promise<ContestJson> {
    return this.json<ContestJson>('contest.json');
  }
  /** Las bayas. */
  getBerries(): Promise<BerryData> {
    return this.json<BerryData>('berries.json');
  }
  /** Los retos de combates seguidos (challenges.json). */
  getChallenges(): Promise<ChallengeData> {
    return this.json<ChallengeData>('challenges.json');
  }
  /** Las escenas del Pokémon que sigue al jugador (follower_talk.json). */
  getFollowerTalk(): Promise<FollowerTalkData> {
    return this.json<FollowerTalkData>('follower_talk.json');
  }
  /** Los accesorios y los fondos para vestir a los Pokémon (wardrobe.json). */
  getWardrobe(): Promise<WardrobeData> {
    return this.json<WardrobeData>('wardrobe.json');
  }
  /** Las competiciones de Pokémon (athletics.json). */
  getAthletics(): Promise<AthleticsData> {
    return this.json<AthleticsData>('athletics.json');
  }
  /** La Colina Entrenador (trainer_hill.json). */
  getTrainerTower(): Promise<TrainerTowerData> {
    return this.json<TrainerTowerData>('trainer_tower.json');
  }

  /** La Colina Entrenador. */
  getTrainerHill(): Promise<TrainerHillData> {
    return this.json<TrainerHillData>('trainer_hill.json');
  }
  /** El Frente Batalla y las Carpas (frontier.json). */
  async getFrontier(): Promise<FrontierData> {
    const [frontier, slides] = await Promise.all([this.json<FrontierData>('frontier.json'), this.slides()]);
    if (Object.keys(slides).length === 0) return frontier;
    // Cada rival de las instalaciones, con sus frases.
    return { ...frontier, rosters: Object.fromEntries(Object.entries(frontier.rosters).map(([name, r]) => [name, { ...r, trainers: r.trainers.map((t) => withSlides(t, slides)) }])) };
  }
  /** Las palabras del chat fácil. */
  getEasyChat(): Promise<EasyChatData> {
    return this.json<EasyChatData>('easy_chat.json');
  }
  /** Los adornos. */
  getDecorations(): Promise<DecorationData> {
    return this.json<DecorationData>('decorations.json');
  }

  /** La agenda del PokéNav. */
  getMatchCall(): Promise<MatchCallData> {
    return this.json<MatchCallData>('match_call.json');
  }
  /** Los scripts, con los textos que cambian según las funciones encendidas. */
  getScripts(): Promise<ScriptData> {
    return (this.scripts ??= Promise.all([this.json<ScriptData>('scripts.json'), this.getGameConfig()]).then(([data, config]) => scriptsWith(data, config.features)));
  }
  /** Un mapa. Falla si no existe. */
  async getMap(id: MapId): Promise<WorldMap> {
    return new WorldMap(await this.json<WorldMapData>(`maps/${id}.json`));
  }

  /** Uno de la tabla. Falla si no está. */
  private pick<K, V>(kind: string, map: ReadonlyMap<K, V>, id: K): V {
    const value = map.get(id);
    if (value === undefined) throw new DataNotFoundError(kind, String(id));
    return value;
  }

  /** Una lista de los datos, como tabla por su identificador. */
  private async indexed<K, V extends { readonly id: K }>(file: string): Promise<ReadonlyMap<K, V>> {
    const list = await this.json<readonly V[]>(file);
    return new Map(list.map((v) => [v.id, v]));
  }

  /** Lee un fichero de datos una sola vez. */
  private json<T>(file: string): Promise<T> {
    const url = `${this.baseUrl}${file}`;
    let pending = this.cache.get(url);
    if (!pending) {
      pending = fetch(url).then((r) => {
        if (!r.ok) throw new DataNotFoundError('file', url);
        return r.json() as Promise<unknown>;
      });
      this.cache.set(url, pending);
    }
    return pending as Promise<T>;
  }
}
