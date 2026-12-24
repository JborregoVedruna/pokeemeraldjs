import type { SpecialAction } from '../../domain/scripting/SpecialActions';
import { monAt, type StorageLoc } from '../../domain/storage/PokemonStorage';
import { EMPTY_GAME_CONFIG, genderedValue, rivalNameOf, type GameConfig } from '../../domain/config/GameConfig';
import type { PlayerState } from '../../domain/player/PlayerState';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { activeShowIndex, addTvShow, tvShowPages, type TvShow } from '../../domain/tv/TvShow';
import {
  isPokeNewsActive, newsOnTheAir, outbreakShowReady, POKENEWS_STATE, randomOutbreakShow, tryAddPokeNews, updateOutbreak,
  updateOutbreakShows, updatePokeNews, type ActiveOutbreak, type PokeNews,
} from '../../domain/tv/TvNews';
import type { MapId } from '../../domain/world/WorldMap';
import { formatScriptText } from '../../domain/scripting/ScriptText';
import { rawText, text } from '../../shared/Texts';
import { wordText } from '../../domain/easychat/EasyChat';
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

  /** Los datos del juego, leídos una sola vez. */
  private async gameConfig(): Promise<GameConfig> {
    this.config ??= await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    return this.config;
  }

  /** Los programas que tiene guardados la partida. */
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

  /** Enciende o apaga todas las teles del mapa. */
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
    } else if (
      news !== tv.houseNews.movie && tv.startFlag && player.hasFlag(tv.startFlag)
      // Algún programa, o el de los reporteros (IsGabbyAndTyShowOnTheAir).
      && (activeShowIndex(this.shows(player), () => 0, (s) => this.ready(s, player)) !== null || player.data.interviewers?.onAir === true
        // FindAnyPokeNewsOnTheAir.
        || newsOnTheAir(this.news(player), config.tv.pokeNews?.countdown ?? 4) >= 0)
    ) {
      if (tv.watchFlag) player = player.clearFlag(tv.watchFlag);
      await this.setScreens(tv.screenOn, false);
    }
    this.session.player = player;
  }

  /** Si un programa puede salir ya (el del brote, cuando le toca y no hay otro en curso). */
  private ready(show: TvShow, player: PlayerState): boolean {
    return show.kind !== 'mass_outbreak' || outbreakShowReady(show, (player.data.tv?.outbreak?.daysLeft ?? 0) > 0);
  }

  /** Las noticias que tiene guardadas la partida. */
  private news(player: PlayerState): readonly PokeNews[] {
    return player.data.tv?.pokeNews ?? [];
  }

  /**
   * UpdateTVShowsPerDay (UpdateTimeBeforeMassOutbreak, UpdatePokeNewsCountdown) y UpdateMassOutbreakDaysLeft (clock.c):
   * los días que le faltan al programa del brote, a las noticias y al brote en curso.
   */
  daily(player: PlayerState, days: number): PlayerState {
    if (days <= 0) return player;
    const tv = player.data.tv ?? {};
    const outbreak = updateOutbreak(tv.outbreak, days);
    const gameClear = !!this.config?.tv.pokeNews && player.hasFlag(this.config.tv.pokeNews.gameClearFlag);
    return player.with({
      tv: {
        ...tv,
        shows: updateOutbreakShows(tv.shows ?? [], days, (tv.outbreak?.daysLeft ?? 0) > 0),
        pokeNews: updatePokeNews(tv.pokeNews ?? [], days, gameClear),
        outbreak: outbreak && outbreak.daysLeft > 0 ? outbreak : null,
      },
    });
  }

  /**
   * TryPutPokemonTodayOnAir (tras un combate salvaje): TryPutRandomPokeNewsOnAir y TryStartRandomMassOutbreak, que
   * solo se tiran tras terminar el juego.
   */
  async afterWildBattle(): Promise<void> {
    const config = await this.gameConfig();
    const news = config.tv.pokeNews;
    let player = this.session.requirePlayer();
    if (!news || !player.hasFlag(news.gameClearFlag)) return;
    const roll = (n: number): number => this.random.nextInt(Math.max(1, n));
    const added = tryAddPokeNews(this.news(player), news.kinds, news.countdown, roll);
    if (added) player = player.with({ tv: { ...player.data.tv, pokeNews: added } });
    const show = randomOutbreakShow(this.shows(player), config.tv.outbreaks ?? [], roll);
    if (show) {
      // El nombre de la ruta (GetMapName) se guarda con el programa.
      const map = await this.repository.getMap(String(show.data['mapId']) as MapId).catch(() => null);
      const withName: TvShow = { ...show, data: { ...show.data, mapName: map?.data.regionName ?? '' } };
      player = player.with({ tv: { ...player.data.tv, shows: addTvShow(this.shows(player), withName) } });
    }
    this.session.player = player;
  }

  /** IsPokeNewsActive con ShouldApplyPokeNewsEffect: la de Slateport solo con el gurú, la de Lilycove en la azotea. */
  pokeNewsActive(kind: number, lastTalkedName: string | null): boolean {
    const player = this.session.requirePlayer();
    const news = this.config?.tv.pokeNews;
    if (!isPokeNewsActive(this.news(player), kind)) return false;
    const place = news?.places.find((p) => p.kind === kind);
    return !place || (String(player.mapId) === place.mapId && (!place.localIdName || lastTalkedName === place.localIdName));
  }

  /** DoMassOutbreakEncounterTest: el brote en curso (para el encuentro), o null. */
  outbreak(): ActiveOutbreak | null {
    const o = this.session.requirePlayer().data.tv?.outbreak;
    return o && o.daysLeft > 0 ? o : null;
  }

  /**
   * DoPokeNews: la primera noticia que se avisa; en su día dice que está pasando (o que acaba, desde las 20:00) y la
   * marca activa; antes, cuántos días faltan (y deja de avisarse hasta el día siguiente). VAR_RESULT = TRUE si hay.
   */
  private async pokeNews(player: PlayerState, hour: number): Promise<TvOutcome> {
    const config = await this.gameConfig();
    const news = this.news(player);
    const i = newsOnTheAir(news, config.tv.pokeNews?.countdown ?? 4);
    const item = news[i];
    if (!item) return { temps: { VAR_RESULT: 0 }, strVars: {}, messageOpen: false };
    const scripts = await this.repository.getScripts().catch(() => null);
    const groups = scripts?.textGroups ?? {};
    const today = item.dayCountdown === 0;
    const group = today ? (hour < 20 ? 'sPokeNewsTextGroup_Ongoing' : 'sPokeNewsTextGroup_Ending') : 'sPokeNewsTextGroup_Upcoming';
    const label = groups[group]?.[item.kind] ?? '';
    const entry = label ? scripts?.labels[label] : undefined;
    const pages = entry?.kind === 'text' ? formatScriptText(entry.text, { playerName: player.data.name, rivalName: rivalNameOf(config, player.data), strVars: [String(item.dayCountdown), '', ''] }) : [];
    const updated = news.map((n, k) => (k === i ? { ...n, state: today ? POKENEWS_STATE.active : POKENEWS_STATE.inactive } : n));
    this.session.player = player.with({ tv: { ...player.data.tv, pokeNews: updated } });
    if (pages.length > 0) await this.presenter.showMessage(pages, { ask: 'none', waitForButton: false });
    return { temps: { VAR_RESULT: 1 }, strVars: {}, messageOpen: pages.length > 0 };
  }

  /** Páginas de un programa con sus textos del juego (grupos sTV*TextGroup de scripts.json). */
  /**
   * "En busca de entrenadores" (DoTVShowInSearchOfTrainers): dónde fue la entrevista (y si no es la primera), cómo fue
   * el combate (de un turno, con Balls, con curas, perdiendo a uno o el resumen con los dos Pokémon y el último
   * movimiento) y la frase; después el programa sale de antena. VAR_RESULT = 1 al acabar.
   */
  private async reportersShow(player: PlayerState): Promise<TvOutcome> {
    const state = player.data.interviewers;
    if (!state?.onAir) return { temps: { VAR_RESULT: 1 }, strVars: {}, messageOpen: false };
    const config = await this.gameConfig();
    const [region, easyChat] = await Promise.all([this.repository.getRegionMap().catch(() => null), this.repository.getEasyChat?.().catch(() => null)]);
    const species = async (id: string | null): Promise<string> => (id ? (await this.repository.getSpecies(id as never).catch(() => null))?.name ?? id.toUpperCase() : '');
    const move = async (id: string | null): Promise<string> => (id ? (await this.repository.getMove(id as never).catch(() => null))?.name ?? id.toUpperCase() : '');
    const section = state.mapSec ? region?.sections[region.aliases[state.mapSec] ?? state.mapSec]?.name ?? '' : '';
    const states = [0, ...(state.battleNum > 1 ? [1] : []), 2];
    // Lo que se emite: la copia que hizo GabbyAndTyAfterInterview (no lo del combate siguiente).
    const c = state.aired;
    states.push(!c.damaged ? 4 : c.threwBall ? 5 : c.healed ? 6 : c.fainted ? 7 : 3, 8);
    const pages: string[] = [];
    for (const s of states) {
      const strVars = s === 0 ? [section, '', ''] : s === 3 ? [await species(state.mon1), await move(state.lastMove), await species(state.mon2)]
        : s === 8 ? [easyChat && state.quote !== 0xffff ? wordText(easyChat, state.quote) : '', await species(state.mon1), await species(state.mon2)] : ['', '', ''];
      pages.push(...formatScriptText(rawText(`gTVInSearchOfTrainersText0${s}`) ?? '', { playerName: player.data.name, rivalName: rivalNameOf(config, player.data), strVars }));
    }
    await this.presenter.showMessage(pages, { ask: 'none', waitForButton: false });
    // TakeGabbyAndTyOffTheAir.
    this.session.player = player.with({ interviewers: { ...state, onAir: false } });
    return { temps: { VAR_RESULT: 1 }, strVars: {}, messageOpen: true };
  }

  /** Lo que dice un programa, por páginas. */
  private async pages(show: TvShow, player: PlayerState): Promise<string[]> {
    const scripts = await this.repository.getScripts().catch(() => null);
    if (!scripts) return [];
    const config = await this.gameConfig();
    const species = await this.repository.getAllSpecies().catch(() => new Map());
    const easyChat = await this.repository.getEasyChat().catch(() => null);
    const moves = await this.repository.getAllMoves().catch(() => new Map());
    const ctx = {
      groups: scripts.textGroups ?? {},
      speciesName: (id: string) => (species.get(id as never) as { name?: string } | undefined)?.name ?? id.toUpperCase(),
      random: (n: number) => this.random.nextInt(Math.max(1, n)),
      word: (w: number) => (easyChat ? wordText(easyChat, w) : ''),
      stdString: (n: number) => text(`gStdStrings_${n}`),
      moveName: (id: string) => moves.get(id as never)?.name ?? id.toUpperCase(),
    };
    return tvShowPages(show, player, ctx).flatMap((page) => {
      if (page.text !== undefined) return [page.text];
      const entry = scripts.labels[page.label];
      if (entry?.kind !== 'text') return [];
      return formatScriptText(entry.text, { playerName: player.data.name, rivalName: rivalNameOf(config, player.data), strVars: page.strVars });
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

  /** GetLeadMonIndex: el primer Pokémon del equipo que no es un huevo. */
  private leadMon(player: PlayerState): PokemonData | undefined {
    return player.data.party.find((p) => !p.isEgg) ?? player.data.party[0];
  }

  /**
   * InterviewBefore: si ya hay un programa de ese tipo en antena, VAR_RESULT = TRUE (ya entrevistado); si no, se
   * prepara uno nuevo (el inactivo de ese tipo se sustituye) con sus palabras vacías y los nombres del Pokémon.
   */
  private async interviewBefore(player: PlayerState, config: GameConfig, temps: Readonly<Record<string, number>>): Promise<TvOutcome> {
    const kind = config.tv.showKinds?.[String(temps['VAR_0x8005'] ?? 0)] ?? '';
    const words: Record<string, number> = { fan_club_letter: 6, recent_happenings: 6, pkmn_fan_club_opinions: 2, fan_club_special: 1, bravo_trainer_pokemon_profile: 2, bravo_trainer_battle_tower_profile: 1 };
    if (!kind || words[kind] === undefined) return { temps: { VAR_RESULT: 1 }, strVars: {}, messageOpen: false };
    if (this.shows(player).some((s) => s.kind === kind && s.active)) return { temps: { VAR_RESULT: 1 }, strVars: {}, messageOpen: false };
    this.session.player = player.with({ tv: { ...player.data.tv, shows: this.shows(player).filter((s) => s.kind !== kind) } });
    this.session.interviewDraft = { kind, words: Array.from({ length: words[kind] ?? 1 }, () => 0xffff) };
    const strVars: Record<number, string> = {};
    const lead = this.leadMon(player);
    if (lead && (kind === 'fan_club_letter' || kind === 'pkmn_fan_club_opinions')) {
      const species = (await this.repository.getSpecies(lead.speciesId).catch(() => null))?.name ?? String(lead.speciesId).toUpperCase();
      strVars[0] = species;
      if (kind === 'pkmn_fan_club_opinions') strVars[1] = lead.nickname ?? species;
    }
    // VAR_0x8006 = el hueco del programa (las pantallas de frases escriben en el borrador).
    return { temps: { VAR_RESULT: 0, VAR_0x8006: 0 }, strVars, messageOpen: false };
  }

  /** InterviewAfter: el programa grabado sale en antena con el nombre del jugador y su Pokémon. */
  private interviewAfter(player: PlayerState, config: GameConfig, temps: Readonly<Record<string, number>>): void {
    const draft = this.session.interviewDraft;
    const kind = config.tv.showKinds?.[String(temps['VAR_0x8005'] ?? 0)] ?? '';
    if (!draft || draft.kind !== kind) return;
    const lead = this.leadMon(player);
    const data: Record<string, string | number> = { playerName: player.data.name, words: draft.words.join(',') };
    if (kind === 'fan_club_letter' || kind === 'pkmn_fan_club_opinions') data['species'] = String(lead?.speciesId ?? '');
    if (kind === 'bravo_trainer_pokemon_profile') {
      // InterviewAfter_BravoTrainerPokemonProfile: lo que dejó el concurso.
      const c = this.session.contestInterview;
      if (!c) return;
      Object.assign(data, { species: c.species, nickname: c.nickname, category: c.category, rank: c.rank, move: c.move ?? '', place: c.place });
    }
    if (kind === 'bravo_trainer_battle_tower_profile') {
      // InterviewAfter_BravoTrainerBattleTowerProfile: el rival, las especies del combate, la racha en individuales,
      // si ganó el reto, el nivel y la respuesta (VAR_0x8004: 0 satisfecho).
      const f = player.data.frontier;
      const interview = (f?.extra?.['towerInterview'] ?? {}) as Record<string, string | number>;
      const lvl = Number(interview['lvlMode'] ?? f?.lvlMode ?? 0);
      Object.assign(data, {
        opponentName: String(interview['opponentName'] ?? ''),
        species: String(interview['playerSpecies'] ?? ''),
        defeatedSpecies: String(interview['opponentSpecies'] ?? ''),
        numFights: Number(f?.streaks[`tower:0:${lvl}`] ?? 0),
        won: Number(interview['outcome'] ?? 0) === 1 ? 1 : 0,
        levelText: text(lvl === 0 ? 'gText_Lv50' : 'gText_OpenLevel'),
        response: temps['VAR_0x8004'] ?? 0,
      });
    }
    if (kind === 'pkmn_fan_club_opinions') {
      data['nickname'] = lead?.nickname ?? '';
      data['questionAsked'] = temps['VAR_0x8007'] ?? 0;
      data['friendshipHighNybble'] = (lead?.friendship ?? 0) >> 4;
    }
    this.session.interviewDraft = null;
    this.session.player = player.with({ tv: { ...player.data.tv, shows: addTvShow(this.shows(player), { kind, active: true, data }) } });
  }

  /** Hace un `special` de la televisión. `hour`: la hora, para los programas que dependen de ella. */
  async run(special: SpecialAction, temps: Readonly<Record<string, number>>, resultVar: string | null, hour = 12): Promise<TvOutcome> {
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
        return result(activeShowIndex(this.shows(player), (n) => this.random.nextInt(n), (s) => this.ready(s, player)) ?? 0xff);
      case 'tv.show': {
        // Un programa sale página a página; VAR_RESULT = 1 en la última (DoTVShow + TVShowDone).
        const index = temps['VAR_0x8004'] ?? 0;
        const show = this.shows(player)[index];
        const pages = show ? await this.pages(show, player) : [];
        if (show && pages.length > 0) {
          await this.presenter.showMessage(pages, { ask: 'none', waitForButton: false });
          const shows = this.shows(player).map((s, i) => (i === index ? { ...s, active: false } : s));
          player = player.with({ tv: { ...player.data.tv, shows } });
          // StartMassOutbreakFromShow: al verlo empieza el brote.
          const outbreak = show.kind === 'mass_outbreak' ? config.tv.outbreaks?.[Number(show.data['outbreakIndex'] ?? 0) - 1] : undefined;
          if (outbreak) player = player.with({ tv: { ...player.data.tv, outbreak: { ...outbreak, daysLeft: outbreak.duration } } });
          this.session.player = player;
          return { temps: { VAR_RESULT: 1 }, strVars: {}, messageOpen: true };
        }
        return { temps: { VAR_RESULT: 1 }, strVars: {}, messageOpen: false };
      }
      // Noticias Pokémon (después de la Liga) y "En busca de entrenadores" (Gabby y Ty): sin emisión aún.
      case 'tv.news':
        return this.pokeNews(player, hour);
      case 'tv.trainer_search_show':
        return this.reportersShow(player);
      case 'tv.interview_before':
        return this.interviewBefore(player, config, temps);
      case 'tv.interview_after':
        this.interviewAfter(player, config, temps);
        return none;
      case 'tv.contest_category_string':
        // SetContestCategoryStringVarForInterview: la categoría del concurso de la entrevista en STR_VAR_2.
        return { ...none, strVars: { 1: text(`gStdStrings_${this.session.contestInterview?.category ?? 0}`) } };
      case 'tv.hide_fan_club_interviewer':
        // ShouldHideFanClubInterviewer: sin hueco, con el especial aún en antena o sin registros de combates por cable
        // (llegan con la FASE MULTIJUGADOR), el entrevistador no está.
        return result(1);
      case 'tv.fan_club_special_on_air': {
        // PutFanClubSpecialOnTheAir: la nota (VAR_0x8005 × 10) y el ídolo (STR_VAR_1) en el programa grabado.
        const draft = this.session.interviewDraft;
        if (!draft) return none;
        const show: TvShow = { kind: draft.kind, active: true, data: { playerName: player.data.name, score: (temps['VAR_0x8005'] ?? 0) * 10, words: draft.words.join(',') } };
        this.session.interviewDraft = null;
        this.session.player = player.with({ tv: { ...player.data.tv, shows: addTvShow(this.shows(player).filter((s) => s.kind !== draft.kind), show) } });
        return none;
      }
      case 'tv.trainer_fan_club_on_air': {
        // TryPutTrainerFanClubOnAir: el programa del club con las dos primeras palabras del perfil; no se activa hasta
        // pasarlo por mezcla de registros (FASE MULTIJUGADOR).
        if (this.shows(player).some((s) => s.kind === 'trainer_fan_club')) return none;
        const profile = player.data.easyChat?.profile ?? [];
        const show: TvShow = { kind: 'trainer_fan_club', active: false, data: { playerName: player.data.name, words: [profile[0] ?? 0xffff, profile[1] ?? 0xffff].join(',') } };
        this.session.player = player.with({ tv: { ...player.data.tv, shows: addTvShow(this.shows(player), show) } });
        return none;
      }
      case 'tv.reporters_on_air':
        return result(player.data.interviewers?.onAir ? 1 : 0);
      case 'tv.lotto_winner': {
        // TryPutLotteryWinnerReportOnAir: el premio (4 - VAR_0x8004: 0 el gordo…) y el objeto (VAR_0x8005). Como en el
        // original, no sale en antena hasta pasar por la mezcla de registros (FASE MULTIJUGADOR).
        if (this.shows(player).some((s) => s.kind === 'lotto_winner')) return none;
        const scripts = await this.repository.getScripts().catch(() => null);
        const itemNumber = temps['VAR_0x8005'] ?? 0;
        const item = Object.entries(scripts?.constants ?? {}).find(([k, v]) => k.startsWith('ITEM_') && v === itemNumber)?.[0] ?? '';
        const show: TvShow = { kind: 'lotto_winner', active: false, data: { playerName: player.data.name, whichPrize: 4 - (temps['VAR_0x8004'] ?? 0), item: item.replace(/^ITEM_/, '').toLowerCase() } };
        this.session.player = player.with({ tv: { ...player.data.tv, shows: addTvShow(this.shows(player), show) } });
        return none;
      }
      default:
        return none;
    }
  }
}
