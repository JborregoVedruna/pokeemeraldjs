import type { SpecialAction } from '../../domain/scripting/SpecialActions';
import { monAt, type StorageLoc } from '../../domain/storage/PokemonStorage';
import { EMPTY_GAME_CONFIG, genderedValue, type GameConfig } from '../../domain/config/GameConfig';
import type { PlayerState } from '../../domain/player/PlayerState';
import { activeShowIndex, addTvShow, tvShowPages, type TvShow } from '../../domain/tv/TvShow';
import { formatScriptText } from '../../domain/scripting/ScriptText';
import type { MetatileChange } from '../../domain/world/WorldMap';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';

/** Lo que devuelve un special de la televisión al script. */
export interface TvOutcome {
  readonly temps: Readonly<Record<string, number>>;
  readonly strVars: Readonly<Record<number, string>>;
  readonly messageOpen: boolean;
}

/**
 * Televisión (tv.c): pantallas encendidas o apagadas, las noticias de casa, el
 * mensaje de "a mamá o papá le gustaría este programa" y los programas guardados.
 * Qué programas se emiten lo decide cada fase que los produce (entrevistas,
 * concursos…); sin programas en antena se ve el mensaje de siempre.
 */
export class TvService {
  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly presenter: IRendererPort,
    private readonly random: IRandomPort,
  ) {}

  private config: GameConfig | null = null;

  private async gameConfig(): Promise<GameConfig> {
    this.config ??= await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    return this.config;
  }

  private shows(player: PlayerState): readonly TvShow[] {
    return player.data.tv?.shows ?? [];
  }

  /** CheckForPlayersHouseNews: en la casa del jugador, la película o el aviso de Latios/Latias. */
  private playersHouseNews(player: PlayerState, config: GameConfig): number {
    const tv = config.tv;
    if (player.mapId !== genderedValue(tv.playersHouse, player.data.gender)) return tv.houseNews.none;
    if (tv.latiFlag && player.hasFlag(tv.latiFlag)) return tv.houseNews.lati;
    if (tv.movieFlag && player.hasFlag(tv.movieFlag)) return tv.houseNews.movie;
    return tv.houseNews.lati;
  }

  /** Casillas de televisión del mapa con el metatile dado (SetTVMetatilesOnMap). */
  private screens(metatile: number): MetatileChange[] {
    const map = this.session.requireMap();
    const changes: MetatileChange[] = [];
    map.data.tiles.forEach((t, i) => {
      if (t.behavior === 'television') changes.push({ x: i % map.data.width, y: Math.floor(i / map.data.width), metatile, impassable: true });
    });
    return changes;
  }

  private async setScreens(metatile: number, draw: boolean): Promise<void> {
    if (metatile < 0) return;
    const changes = this.screens(metatile);
    if (changes.length === 0) return;
    for (const c of changes) this.session.tileOverrides.set(`${c.x},${c.y}`, c);
    if (!draw) return;
    const map = this.session.requireMap();
    await this.presenter.setMetatiles(changes.map((c) => ({ ...c, above: map.data.metatiles?.[String(c.metatile)]?.above ?? false })));
  }

  /** UpdateTVScreensOnMap: al cargar un mapa, las teles se encienden si hay algo que ver. */
  async onMapLoaded(): Promise<void> {
    const config = await this.gameConfig();
    const tv = config.tv;
    let player = this.session.requirePlayer();
    if (tv.watchFlag) player = player.setFlag(tv.watchFlag);
    const news = this.playersHouseNews(player, config);
    if (news === tv.houseNews.lati && player.mapId === genderedValue(tv.playersHouse, player.data.gender)) {
      await this.setScreens(tv.screenOn, false);
    } else if (news !== tv.houseNews.movie && tv.startFlag && player.hasFlag(tv.startFlag) && activeShowIndex(this.shows(player), () => 0) !== null) {
      if (tv.watchFlag) player = player.clearFlag(tv.watchFlag);
      await this.setScreens(tv.screenOn, false);
    }
    this.session.player = player;
  }

  /** Avance diario de los programas (UpdateTVShowsPerDay). */
  daily(player: PlayerState, _days: number): PlayerState {
    return player;
  }

  /** Páginas de un programa con sus textos del juego (grupos sTV*TextGroup de scripts.json). */
  private async pages(show: TvShow, player: PlayerState): Promise<string[]> {
    const scripts = await this.repository.getScripts().catch(() => null);
    if (!scripts) return [];
    const config = await this.gameConfig();
    const species = await this.repository.getAllSpecies().catch(() => new Map());
    const ctx = {
      groups: scripts.textGroups ?? {},
      speciesName: (id: string) => (species.get(id as never) as { name?: string } | undefined)?.name ?? id.toUpperCase(),
    };
    return tvShowPages(show, player, ctx).flatMap((page) => {
      const entry = scripts.labels[page.label];
      if (entry?.kind !== 'text') return [];
      return formatScriptText(entry.text, { playerName: player.data.name, rivalName: genderedValue(config.rivalName, player.data.gender), strVars: page.strVars });
    });
  }

  /**
   * TryPutNameRaterShowOnTheAir: si el mote ha cambiado, el Evaluanombres lo comenta en la
   * tele (PutNameRaterShowOnTheAir). VAR_RESULT = TRUE si cambió.
   */
  nameRaterShow(previousNickname: string, loc: StorageLoc): number {
    let player = this.session.requirePlayer();
    const mon = monAt(player, loc);
    if (!mon) return 0;
    const nickname = mon.nickname ?? '';
    if (!nickname || nickname === previousNickname) return 0;
    const show: TvShow = {
      kind: 'name_rater_show',
      active: true,
      data: { trainerName: player.data.name, species: mon.speciesId, nickname, random: this.random.nextInt(3), random2: this.random.nextInt(2) },
    };
    if (player.data.name.length > 1 && nickname.length > 1) {
      const shows = this.shows(player).filter((s) => s.kind !== 'name_rater_show');
      player = player.with({ tv: { ...player.data.tv, shows: addTvShow(shows, show) } });
      this.session.player = player;
    }
    return 1;
  }

  async run(special: SpecialAction, temps: Readonly<Record<string, number>>, resultVar: string | null): Promise<TvOutcome> {
    const config = await this.gameConfig();
    const tv = config.tv;
    let player = this.session.requirePlayer();
    const none: TvOutcome = { temps: {}, strVars: {}, messageOpen: false };
    const result = (value: number): TvOutcome => ({ ...none, temps: { [resultVar ?? 'VAR_RESULT']: value } });
    switch (special) {
      case 'tv.player_house_news':
        return result(this.playersHouseNews(player, config));
      case 'tv.parent_string': {
        // En casa siempre es mamá; fuera, se elige al azar y se recuerda en una variable temporal.
        const atHome = player.mapId === genderedValue(tv.playersHouse, player.data.gender);
        let which = atHome ? 1 : temps[tv.momOrDadVar] ?? 0;
        if (which === 0) which = this.random.nextInt(2) === 0 ? 2 : 1;
        else if (which > 2) which = which % 2 === 0 ? 1 : 2;
        return { temps: { [tv.momOrDadVar]: which }, strVars: { 0: which === 1 ? tv.mom : tv.dad }, messageOpen: false };
      }
      case 'tv.screen_off':
        await this.setScreens(tv.screenOff, true);
        return none;
      case 'tv.screen_on':
        await this.setScreens(tv.screenOn, true);
        return none;
      case 'tv.random_show':
        return result(activeShowIndex(this.shows(player), (n) => this.random.nextInt(n)) ?? 0xff);
      case 'tv.show': {
        // Un programa sale página a página; VAR_RESULT = 1 en la última (DoTVShow + TVShowDone).
        const index = temps['VAR_0x8004'] ?? 0;
        const show = this.shows(player)[index];
        const pages = show ? await this.pages(show, player) : [];
        if (show && pages.length > 0) {
          await this.presenter.showMessage(pages, { ask: 'none', waitForButton: false });
          const shows = this.shows(player).map((s, i) => (i === index ? { ...s, active: false } : s));
          player = player.with({ tv: { ...player.data.tv, shows } });
          this.session.player = player;
          return { temps: { VAR_RESULT: 1 }, strVars: {}, messageOpen: true };
        }
        return { temps: { VAR_RESULT: 1 }, strVars: {}, messageOpen: false };
      }
      // Noticias Pokémon (después de la Liga) y "En busca de entrenadores" (Gabby y Ty): sin emisión aún.
      case 'tv.news':
        return { ...none, temps: { VAR_RESULT: 0 } };
      case 'tv.trainer_search_show':
        return { ...none, temps: { VAR_RESULT: 1 } };
      case 'tv.reporters_on_air':
        return result(player.data.interviewers?.onAir ? 1 : 0);
      default:
        return none;
    }
  }
}
