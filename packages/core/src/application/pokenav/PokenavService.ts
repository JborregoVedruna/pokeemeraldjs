import { matchCallEntries, matchCallMessage, type MatchCallEntry } from '../../domain/pokenav/MatchCall';
import { battledRematchTeams, requestRematch, shouldRequestBattle, wantsRematch } from '../../domain/trainer/Rematch';
import { pokedexSummary } from '../../domain/pokedex/Pokedex';
import { formatScriptText } from '../../domain/scripting/ScriptText';
import { regionMapFor, regionMapPosition, regionMaps } from '../../domain/world/RegionMap';
import { EMPTY_GAME_CONFIG, rivalNameOf, type GameConfig } from '../../domain/config/GameConfig';
import type { ConditionStat } from '../../domain/pokeblock/Pokeblock';
import { conditionRanking, ribbonRanking, type RankedMon } from '../../domain/pokenav/MonRanking';
import { boxName, setMarkingsAt, type StorageLoc } from '../../domain/storage/PokemonStorage';
import type { TrainerId } from '../../domain/trainer/Trainer';
import { text } from '../../shared/Texts';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { RegionMapView } from '../ports/driven/IScriptPresenterPort';


export interface PokenavContact extends MatchCallEntry {
  /** Nombre de la zona donde está (o null si no se sabe). */
  readonly location: string | null;
  /** Quiere revancha: la bola que parpadea en la lista. */
  readonly ready: boolean;
  /** Está en esta misma zona: en vez de llamarle, se le habla. */
  readonly nearby: boolean;
  /** Retrato de su página de datos. */
  readonly sprite: string | null;
}

/** Lo que pasa al llamar: el mensaje por páginas y si con él pide revancha. */
export interface PokenavCall {
  readonly pages: readonly string[];
  readonly newRematch: boolean;
}

export interface PokenavView {
  readonly map: RegionMapView;
  readonly contacts: readonly PokenavContact[];
  /** GAME_STAT_TRAINER_BATTLES */
  readonly trainerBattles: number;
  /** Qué opciones tiene el menú (FLAG_ADDED_MATCH_CALL_TO_POKENAV, FLAG_SYS_RIBBON_GET). */
  readonly matchCall: boolean;
  readonly ribbons: boolean;
  /** Los que tienen cintas, del equipo y de las cajas. */
  readonly ribbonMons: readonly RankedMon[];
  /** Un registrado de esta zona quiere revancha. */
  readonly rematchNearby: boolean;
}

/**
 * POKéNAV: mapa de la región con la posición del jugador y MATCH CALL (contactos y
 * llamadas). Las condiciones y cintas llegan con los concursos (FASE 20).
 */
export class PokenavService {
  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly random: IRandomPort,
    private readonly events: IEventPublisherPort,
  ) {}

  /** ¿Tiene el jugador el POKéNAV? (la flag la decide la configuración del juego) */
  async available(): Promise<boolean> {
    const flag = (await this.config()).flags.pokenav;
    return !!flag && (this.session.player?.hasFlag(flag) ?? false);
  }

  /** Los datos del juego. */
  private config(): Promise<GameConfig> {
    return this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
  }

  /** El mapa de la región, con el sitio donde está el jugador. */
  async regionMap(): Promise<RegionMapView> {
    const where = this.session.outdoorLocation();
    const data = regionMapFor(await this.repository.getRegionMap(), where?.regionMapSection ?? null);
    return {
      data,
      position: where ? regionMapPosition(data, where) : null,
      gender: this.session.requirePlayer().data.gender,
    };
  }

  /** Todos los mapas de la región, y dónde está el jugador en cada uno (`null` si no está en ese). */
  async regionMaps(): Promise<RegionMapView[]> {
    const where = this.session.outdoorLocation();
    return regionMaps(await this.repository.getRegionMap()).map((data) => ({
      data, position: where ? regionMapPosition(data, where) : null, gender: this.session.requirePlayer().data.gender,
    }));
  }

  /** Lo que necesita el PokéNav para abrirse; `null` si aún no se tiene. */
  async view(): Promise<PokenavView | null> {
    if (!(await this.available())) return null;
    const [map, data] = await Promise.all([this.regionMap(), this.repository.getMatchCall()]);
    const player = this.session.requirePlayer();
    const { flags, rematch } = await this.config();
    const here = this.session.currentMap?.data.regionMapSection ?? null;
    const contacts = await Promise.all(matchCallEntries(data, player).map(async (c): Promise<PokenavContact> => {
      const ready = !!c.rematch && wantsRematch(player, c.rematch);
      const special = data.special.find((s) => s.id === c.id);
      const isHere = !!c.mapSec && c.mapSec === here;
      const picture = c.page?.trainer ? await this.repository.getTrainer(c.page.trainer as TrainerId).catch(() => null) : null;
      return {
        ...c,
        location: c.mapSec ? (map.data.sections[c.mapSec]?.name ?? null) : null,
        ready,
        nearby: isHere && (special ? !!special.nearby && player.hasFlag(special.nearby.has) && !player.hasFlag(special.nearby.lacks) : !ready),
        sprite: c.page?.sprite ?? picture?.sprite ?? null,
      };
    }));
    return {
      map,
      contacts,
      trainerBattles: player.stat('trainer_battles'),
      matchCall: !flags.matchCall || player.hasFlag(flags.matchCall),
      ribbons: !flags.ribbonGet || player.hasFlag(flags.ribbonGet),
      ribbonMons: ribbonRanking(player),
      // AreAnyTrainerRematchesNearby
      rematchNearby: !!here && contacts.some((c) => c.mapSec === here && !!rematch && c.ready),
    };
  }

  /** CONDICIÓN > BUSCAR: todos los Pokémon según una condición, con el nombre de su caja (null: van en el equipo). */
  searchCondition(stat: ConditionStat): readonly (RankedMon & { readonly box: string | null })[] {
    const player = this.session.requirePlayer();
    return conditionRanking(player, stat).map((e) => ({ ...e, box: e.loc.area === 'box' ? boxName(player, e.loc.box) : null }));
  }

  /** Las marcas de un Pokémon. */
  setMarkings(loc: StorageLoc, markings: number): void {
    this.session.player = setMarkingsAt(this.session.requirePlayer(), loc, markings);
  }

  /** Llama a un contacto: devuelve las páginas del mensaje ya formateadas. */
  async call(contactId: string): Promise<PokenavCall> {
    const [data, config] = await Promise.all([this.repository.getMatchCall(), this.config()]);
    let player = this.session.requirePlayer();
    // Overworld_MapTypeAllowsTeleportAndFly: solo al aire libre.
    const types = config.field.flyMapTypes;
    if (types.length > 0 && !types.includes(this.session.currentMap?.data.mapType ?? '')) return { pages: [text('pokenav.cant_be_made')], newRematch: false };
    // El profesor valora la Pokédex regional (sin contar los singulares).
    const dex = pokedexSummary(player, (await this.repository.getAllSpecies().catch(() => new Map())).values(), config.regionalDexSize);
    // SelectMatchCallMessage: un entrenador que quiere revancha y está en esta zona la pide; desde otra ruta puede
    // pedirla (ShouldTrainerRequestBattle) y entonces la quiere.
    let request: 'same' | 'different' | null = null;
    const rematch = config.rematch;
    const caller = contactId.startsWith('trainer:') ? contactId.slice('trainer:'.length) : null;
    if (rematch && caller) {
      const entry = rematch.entries.find((e) => e.trainers[0] === caller);
      const here = this.session.currentMap?.data.regionMapSection ?? null;
      if (entry?.mapSec && entry.mapSec === here && wantsRematch(player, caller)) request = 'same';
      else {
        const seed = { dayCount: Math.floor(Date.now() / 86_400_000), trendRand: player.data.trendyPhrases?.[0]?.rand ?? 0, trainerBattles: player.stat('trainer_battles') };
        if (shouldRequestBattle(player, rematch, config.flags.badges, caller, seed)) {
          request = 'different';
          player = requestRematch(player, rematch, caller);
        }
      }
    }
    const leader = data.special.find((c) => c.id === contactId)?.rematch;
    const messages = matchCallMessage(data, player, contactId, () => this.random.nextInt(65_536) / 65_536, {
      seen: dex.regional.seen,
      caught: dex.ratingCaught,
      total: config.regionalDexSize,
    }, config.flags.gameClear, request, leader && rematch ? { ready: wantsRematch(player, leader), battled: battledRematchTeams(player, rematch, leader) } : undefined);
    const pages: string[] = [];
    for (const m of messages) {
      const raw = data.texts[m.text] ?? '';
      pages.push(
        ...formatScriptText(raw, {
          playerName: player.data.name,
          rivalName: rivalNameOf(config, player.data),
          strVars: m.strVars,
        }),
      );
      if (m.sets) player = player.setFlag(m.sets);
    }
    if (player !== this.session.player) {
      this.session.player = player;
      this.events.publish({ type: 'player.updated', player: player.toJSON() });
    }
    return { pages, newRematch: request === 'different' };
  }
}
