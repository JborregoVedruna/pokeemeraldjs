import { feature, featureOn } from '../../domain/config/Features';
import type { GameConfig } from '../../domain/config/GameConfig';
import {
  NO_DEXNAV, dexNavFind, dexNavLevel, dexNavRunsAt, dexNavShinyRolls, dexNavTiles, pickDexNavTile, speciesOf,
  type DexNavArea, type DexNavConfig, type DexNavData, type DexNavFind,
} from '../../domain/dexnav/DexNav';
import { eggSpeciesOf } from '../../domain/breeding/Daycare';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { pokedexSpeciesId, type Species, type SpeciesId } from '../../domain/pokemon/Species';
import type { PokemonFactory } from '../../domain/services/PokemonFactory';
import type { WildEncounter } from '../../domain/services/OverworldEngine';
import { shinyOdds } from '../../domain/world/EncounterRules';
import { Collision, isSurfable, isTallGrass, wildEncounterMethod, type TileBehavior } from '../../domain/world/TileBehavior';
import { TilePosition, type TilePositionData } from '../../domain/world/TilePosition';
import type { EncounterTable } from '../../domain/world/WorldMap';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { DexNavSearchView } from '../ports/driven/IScriptPresenterPort';
import type { GameSession } from '../session/GameSession';

/** Una fila de la pantalla: qué especies hay y si están todas capturadas. */
export interface DexNavRow {
  readonly species: readonly string[];
  readonly complete: boolean;
}
/** Lo que enseña la pantalla del DexNav (DexNavLoadEncounterData). */
export interface DexNavView {
  readonly land: DexNavRow;
  readonly water: DexNavRow;
  readonly hidden: DexNavRow;
  /** Los que solo salen buscándolos se ven con el modo detector. */
  readonly detector: boolean;
  readonly seen: ReadonlySet<string>;
  readonly caught: ReadonlySet<string>;
  readonly chain: number;
  readonly searchLevels: Readonly<Record<string, number>>;
  readonly registered: string | null;
}

interface Search {
  readonly species: Species;
  /** Dónde está de verdad: los que solo salen buscándolos están en tierra o en el agua según el mapa. */
  readonly area: 'land' | 'water';
  readonly find: DexNavFind;
  readonly searchLevel: number;
  readonly rare: boolean;
  /** Lo ha encontrado el modo detector y aún no se sabe qué es. */
  concealed: boolean;
  at: TilePositionData;
  moved: number;
  startedAt: number;
  /** El último paso ha sido despacio. */
  creeping: boolean;
}

/** El DexNav (dexnav.c): lo que sale en el mapa, buscar a uno y acercarse a él sin espantarlo. */
export class DexNavService {
  private search: Search | null = null;

  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly factory: PokemonFactory,
    private readonly presenter: IRendererPort,
    private readonly audio: IAudioPort,
    private readonly random: IRandomPort,
    private readonly gameConfig: () => Promise<GameConfig>,
    private readonly now: () => number,
    /** Lanza uno de sus scripts (los avisos y el combate). */
    private readonly run: (script: string) => Promise<void>,
  ) {}

  /** Hay una búsqueda en marcha: con A pulsado se anda despacio (DN_FLAG_SEARCHING). */
  get searching(): boolean {
    return this.search !== null;
  }

  /** Lo que la partida guarda del DexNav: racha y niveles de búsqueda. */
  private data(): DexNavData {
    return this.session.requirePlayer().data.dexNav ?? NO_DEXNAV;
  }
  /** Guarda esos cambios del DexNav. */
  private save(patch: Partial<DexNavData>): void {
    this.session.player = this.session.requirePlayer().with({ dexNav: { ...this.data(), ...patch } });
  }

  /** Los datos del juego con las reglas del DexNav, o `null` si está apagado. */
  private async settings(): Promise<{ readonly config: GameConfig; readonly rules: DexNavConfig } | null> {
    const config = await this.gameConfig();
    return config.dexNav && feature(config, 'dexnav.enabled') ? { config, rules: config.dexNav } : null;
  }

  /** Los encuentros de este mapa en esa clase de terreno. */
  private table(area: DexNavArea): EncounterTable | undefined {
    return this.session.currentMap?.encounterTable(area, this.session.encounterTime);
  }
  /** Tierra o agua: los de `hidden` lo dicen con su tasa (0 tierra, 1 agua). */
  private areaOf(area: DexNavArea): 'land' | 'water' {
    return area === 'hidden' ? (this.table('hidden')?.rate === 1 ? 'water' : 'land') : area;
  }

  // ------------------------------------------------------------------ la pantalla

  /** ¿Sale en el menú START? Y si aquí no hay nada que buscar, no se abre (MapHasNoEncounterData). */
  async available(): Promise<{ readonly inMenu: boolean; readonly opens: boolean }> {
    const settings = await this.settings();
    const inMenu = !!settings && featureOn(settings.config, 'dexnav.menuFlag', this.session.requirePlayer());
    return { inMenu, opens: inMenu && (this.session.currentMap?.data.encounters.length ?? 0) > 0 };
  }

  /** Lo que enseña la pantalla del DexNav: especies de cada terreno, racha y nivel de búsqueda. */
  async view(): Promise<DexNavView> {
    const config = await this.gameConfig();
    const player = this.session.requirePlayer();
    const all = await this.repository.getAllSpecies();
    const dex = (list: readonly SpeciesId[]): Set<string> => {
      const ids = new Set(list.map(String));
      return new Set([...all.values()].filter((s) => ids.has(String(pokedexSpeciesId(s)))).map((s) => String(s.id)));
    };
    const caught = dex(player.data.pokedex.caught);
    const row = (area: DexNavArea): DexNavRow => {
      const species = speciesOf(this.table(area));
      // Un mapa sin nada de ese tipo cuenta como completo.
      return { species, complete: species.every((s) => caught.has(s)) };
    };
    const data = this.data();
    return {
      land: row('land'), water: row('water'), hidden: row('hidden'), detector: featureOn(config, 'dexnav.detectorFlag', player),
      seen: dex(player.data.pokedex.seen), caught, chain: data.chain, searchLevels: data.searchLevels, registered: data.registered?.species ?? null,
    };
  }

  /** R en la pantalla: el que se buscará con R en el mapa. */
  register(species: string, area: DexNavArea): void {
    this.save({ registered: { species, area } });
  }

  // ------------------------------------------------------------------ buscar

  /** R en el mapa (TryStartDexNavSearch): descubre al que ha encontrado el detector o busca al registrado. */
  async pressR(): Promise<boolean> {
    if (this.search?.concealed) {
      await this.reveal();
      return true;
    }
    const registered = this.data().registered;
    if (this.search || !registered || !(await this.settings())) return false;
    await this.start(registered.species, registered.area);
    return true;
  }

  /** InitDexNavSearch: busca a uno por los alrededores. */
  async start(speciesId: string, area: DexNavArea): Promise<void> {
    const settings = await this.settings();
    if (!settings || this.search) return;
    this.audio.playSound('se_dex_search');
    if (this.session.flashLevel > 0) return this.run(settings.rules.scripts.tooDark);
    if (!(await this.begin(settings, speciesId, area, 12, false))) return this.run(settings.rules.scripts.notFound);
  }

  /** Empieza a buscar esa especie: le busca una casilla cerca y saca la ventana. */
  private async begin(settings: { readonly config: GameConfig; readonly rules: DexNavConfig }, speciesId: string, area: DexNavArea, size: number, concealed: boolean): Promise<boolean> {
    const level = dexNavLevel(this.table(area), speciesId, this.data().chain, this.random);
    const where = this.areaOf(area);
    const at = level === null ? null : this.hideout(settings.rules, where, size, concealed);
    if (level === null || !at) return false;
    const species = await this.repository.getSpecies(speciesId as SpeciesId);
    const all = await this.repository.getAllSpecies();
    const caught = this.session.requirePlayer().data.pokedex.caught.includes(pokedexSpeciesId(species));
    const searchLevel = feature(settings.config, 'dexnav.searchLevels') ? this.data().searchLevels[speciesId] ?? 0 : 0;
    const baby = all.get(eggSpeciesOf(species.id, { species: all } as never) as SpeciesId) ?? species;
    this.search = {
      species, area: where, at, searchLevel, rare: area === 'hidden', concealed, moved: 0, startedAt: this.now(), creeping: true,
      find: dexNavFind(settings.rules, species, searchLevel, level, caught, (baby.eggMoves ?? []).map(String), this.random),
    };
    this.session.player = this.session.requirePlayer().incrementStat('dexnav_scanned');
    await this.show();
    return true;
  }

  /** TryStartHiddenMonFieldEffect: dónde se esconde. */
  private hideout(rules: DexNavConfig, area: 'land' | 'water', size: number, small: boolean): TilePositionData | null {
    const map = this.session.effectiveMap();
    const player = this.session.requirePlayer();
    const cave = map.data.mapType === 'underground';
    const elevation = map.tileAt(player.position).elevation;
    const taken = new Set([...this.session.objects.values()].filter((o) => o.visible).map((o) => `${o.x},${o.y}`));
    const mode = player.data.movementMode;
    const buffer = /bike/.test(mode) ? rules.sneaking + 3 : this.session.playerRuns ? rules.sneaking + 1 : 2;
    const tiles = dexNavTiles(player.position.toJSON(), { area, size, small, buffer, cave }, (x, y) => {
      const at = TilePosition.of(x, y);
      if (!map.contains(at) || taken.has(`${x},${y}`)) return false;
      const tile = map.tileAt(at);
      if (tile.collision !== Collision.Passable) return false;
      if (area === 'water') return isSurfable(tile.behavior) && (tile.elevation === elevation || elevation === 0 || tile.elevation === 0);
      return wildEncounterMethod(tile.behavior, 'land') !== null && (!cave || tile.elevation === elevation || elevation === 0 || tile.elevation === 0);
    });
    return pickDexNavTile(tiles, this.random);
  }

  /** Lo que se mueve donde se esconde (FLDEFF_*). */
  private effectAt(at: TilePositionData, area: 'land' | 'water'): DexNavSearchView['effect'] {
    if (area === 'water') return 'water_surfacing';
    const map = this.session.requireMap();
    const behavior: TileBehavior = map.tileAt(TilePosition.of(at.x, at.y)).behavior;
    if (map.data.mapType === 'underground') return 'cave_dust';
    if (isTallGrass(behavior) || behavior === 'ash_grass') return 'shaking_grass';
    if (behavior === 'long_grass') return 'shaking_long_grass';
    if (behavior === 'sand' || behavior === 'deep_sand') return 'sand_hole';
    return map.data.mapType === 'indoor' || behavior === 'mountain_top' ? 'cave_dust' : 'sparkle';
  }

  /** A cuántos pasos está lo que se busca. */
  private distance(): number {
    const p = this.session.requirePlayer().position;
    return this.search ? Math.abs(this.search.at.x - p.x) + Math.abs(this.search.at.y - p.y) : 0;
  }

  /** DexNavUpdateSearchWindow: la ventana con lo que ya se sabe de él según lo cerca que se está. */
  private async show(): Promise<void> {
    const s = this.search;
    if (!s) return this.presenter.showDexNavSearch?.(null);
    const settings = await this.settings();
    const player = this.session.requirePlayer();
    const dexId = pokedexSpeciesId(s.species);
    const close = this.distance() <= (settings?.rules.sneaking ?? 0);
    const seen = player.data.pokedex.seen.includes(dexId);
    const items = close && s.find.heldItem && s.searchLevel > 2 ? await this.repository.getItem(s.find.heldItem as never).catch(() => null) : null;
    const move = close && s.searchLevel > 1 ? s.find.eggMove ?? this.lastMove(s) : null;
    const abilityId = s.find.ability === 2 ? s.species.hiddenAbility : s.species.abilities[s.find.ability];
    const ability = close && s.searchLevel > 2 && abilityId ? await this.repository.getAbility(abilityId).catch(() => null) : null;
    const dx = s.at.x - player.position.x;
    const dy = s.at.y - player.position.y;
    await this.presenter.showDexNavSearch?.({
      species: String(s.species.id), at: s.at, effect: this.effectAt(s.at, s.area), concealed: s.concealed, rare: s.rare,
      hideName: !seen, caught: player.data.pokedex.caught.includes(dexId),
      level: s.find.level, searchLevel: s.searchLevel, chain: this.data().chain,
      move: move ? (await this.repository.getMove(move as never)).name : null, ability: ability?.name ?? null, item: items?.name ?? null,
      stars: close && s.searchLevel > 4 ? s.find.stars : 0,
      arrow: Math.abs(dx) <= 1 && Math.abs(dy) <= 1 ? null : Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down',
    });
    if (close && !s.concealed) this.audio.playSound('se_pokenav_on');
  }

  /** El primero de los movimientos con los que saldrá. */
  private lastMove(s: Search): string | null {
    const learned = s.species.levelUpMoves.filter((m) => m.level <= s.find.level).map((m) => String(m.moveId));
    return [...new Set(learned.reverse())].slice(0, 4).pop() ?? null;
  }

  /** RevealHiddenSearch: con R o acercándose, se ve lo que ha encontrado el detector. */
  private async reveal(): Promise<void> {
    if (!this.search) return;
    this.audio.playSound('se_dex_search');
    this.search.concealed = false;
    this.search.startedAt = this.now();
    await this.show();
  }

  /** EndDexNavSearch. */
  async end(): Promise<void> {
    if (!this.search) return;
    this.search = null;
    await this.presenter.showDexNavSearch?.(null);
  }
  /** Se ha escapado: rompe la racha, cierra la búsqueda y lo cuenta con ese script. */
  private async fail(script: string): Promise<true> {
    this.save({ chain: 0 });
    await this.end();
    await this.run(script);
    return true;
  }

  // ------------------------------------------------------------------ cada paso

  /** OnStep_DexNavSearch y TryFindHiddenPokemon. True: ha empezado un script (o el combate) y el paso acaba ahí. */
  async afterStep(step: { readonly rushes: boolean; readonly creeps: boolean }): Promise<boolean> {
    const settings = await this.settings();
    if (!settings) return false;
    const s = this.search;
    if (!s) {
      await this.detect(settings);
      return false;
    }
    const { rules } = settings;
    const distance = this.distance();
    const elapsed = (this.now() - s.startedAt) / 1000;
    s.creeping = step.creeps;
    if (!s.concealed) await this.show();
    /** Sin haberlo descubierto, se va sin más. */
    const lose = async (script: string): Promise<boolean> => {
      if (!s.concealed) return this.fail(script);
      await this.end();
      return false;
    };
    if (distance > rules.maxProximity) return lose(rules.scripts.lostSignal);
    if (distance <= rules.creeping && !s.creeping && elapsed > 1) return lose(rules.scripts.tooFast);
    if (distance <= rules.sneaking && step.rushes) return this.fail(rules.scripts.tooFast);
    if (elapsed > rules.timeoutSeconds) return lose(rules.scripts.gotAway);
    if (distance < 1) {
      await this.run(rules.scripts.battle);
      return true;
    }
    if (s.concealed && distance < rules.creeping) {
      await this.reveal();
      return false;
    }
    // En las cuevas y en el agua se mueve al acercarse, dos veces como mucho.
    if ((s.area === 'water' || this.session.requireMap().data.mapType === 'underground') && distance < dexNavRunsAt(s.searchLevel) && s.moved < 2 && !s.concealed) {
      const next = this.hideout(rules, s.area, 10, true);
      if (!next) return this.fail(rules.scripts.gotAway);
      s.at = next;
      s.moved += 1;
      await this.show();
    }
    return false;
  }

  /** El modo detector: cada tantos pasos puede aparecer uno. */
  private async detect(settings: { readonly config: GameConfig; readonly rules: DexNavConfig }): Promise<void> {
    const { detector } = settings.rules;
    const player = this.session.requirePlayer();
    if (!featureOn(settings.config, 'dexnav.detectorFlag', player) || this.session.flashLevel > 0) return;
    const steps = (this.data().steps + 1) % detector.steps;
    this.save({ steps });
    const hidden = this.table('hidden');
    if (steps !== 0 || this.random.nextInt(100) >= detector.rate || !hidden) return;
    const where = this.areaOf('hidden');
    if (where === 'water' && player.data.movementMode !== 'surf') return;
    const area: DexNavArea = this.random.nextInt(100) < detector.hiddenOdds ? 'hidden' : where;
    const table = this.table(area);
    const total = table?.slots.reduce((n, slot) => n + slot.weight, 0) ?? 0;
    if (!table || total === 0) return;
    let roll = this.random.nextInt(total);
    const slot = table.slots.find((x) => (roll -= x.weight) < 0) ?? table.slots[0]!;
    if (!(await this.begin(settings, String(slot.speciesId), area, 8, true))) return;
    void this.presenter.moveObject('player', [{ kind: 'emote', emote: 'exclamation' }]);
    void this.audio.playCry(String(slot.speciesId));
  }

  /** Moverse a otro mapa acaba la búsqueda y la cadena (ResetDexNavSearch). */
  async onMapLoaded(): Promise<void> {
    if (!this.session.player?.data.dexNav) return;
    this.save({ chain: 0, steps: 0 });
    await this.end();
  }

  // ------------------------------------------------------------------ el combate

  /** Especie del combate en curso, si viene del DexNav (gDexNavSpecies). */
  private battling: string | null = null;

  /** CreateDexNavWildMon: el que se ha encontrado, listo para luchar. */
  async take(): Promise<{ readonly encounter: WildEncounter; readonly mon: PokemonData } | null> {
    const s = this.search;
    if (!s) return null;
    const config = await this.gameConfig();
    const moves = await this.repository.getAllMoves();
    const { species, find } = s;
    const player = this.session.requirePlayer();
    const ability = find.ability === 2 ? species.hiddenAbility : species.abilities[find.ability];
    const shiny = shinyOdds(config, player, { extraRolls: dexNavShinyRolls(this.data().chain, this.random) });
    // SetBoxMonPerfectIVs: tantos IV al máximo como estrellas, en características al azar.
    const stats = ['hp', 'attack', 'defense', 'speed', 'spAttack', 'spDefense'] as const;
    const pool = [...stats];
    const perfect = Array.from({ length: Math.min(3, find.stars) }, () => pool.splice(this.random.nextInt(pool.length), 1)[0]!);
    const base = { speciesId: species.id, level: find.level, ivs: Object.fromEntries(perfect.map((x) => [x, 31])), ...(ability ? { abilityId: String(ability) } : {}) };
    const made = this.factory.create({ species, level: find.level, moves, shiny, template: base as never }, this.random).toJSON();
    const egg = find.eggMove ? moves.get(find.eggMove as never) : undefined;
    const mon = { ...made, ...(find.heldItem ? { heldItemId: find.heldItem } : {}), ...(egg ? { moves: made.moves.map((m, i) => (i === 0 ? { moveId: egg.id, pp: egg.pp, ppUps: 0 } : m)) } : {}) } as PokemonData;
    this.battling = String(species.id);
    await this.end();
    return { encounter: { method: s.area, slot: { speciesId: species.id, minLevel: find.level, maxLevel: find.level, weight: 100 }, level: find.level }, mon };
  }

  /** Al acabar cualquier combate: ganar o capturar al del DexNav alarga la cadena; todo lo demás la corta. */
  async afterBattle(outcome: string | null): Promise<void> {
    const species = this.battling;
    this.battling = null;
    if (!this.session.requirePlayer().data.dexNav && !species) return;
    const settings = await this.settings();
    if (!settings || !species || (outcome !== 'win' && outcome !== 'caught')) return this.save({ chain: 0 });
    const { chain, searchLevels } = this.data();
    this.save({
      chain: Math.min(settings.rules.chainMax, chain + 1),
      ...(feature(settings.config, 'dexnav.searchLevels') ? { searchLevels: { ...searchLevels, [species]: Math.min(255, (searchLevels[species] ?? 0) + 1) } } : {}),
    });
  }
}
