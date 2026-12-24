import { BerryBlenderGame, blenderRanking, calculatePokeblock, opponentBerryIds, type BlenderBerry } from '../../domain/blender/BerryBlender';
import type { BerryInfo } from '../../domain/berries/BerryTree';
import { ItemId } from '../../domain/items/Item';
import { addPokeblock, POKEBLOCKS_COUNT, type Pokeblock } from '../../domain/pokeblock/Pokeblock';
import { text } from '../../shared/Texts';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';

/** Lo que sale de una partida de la licuadora (PrintBlendingRanking y PrintBlendingResults). */
export interface BerryBlenderResult {
  readonly pokeblock: Pokeblock;
  /** Jugadores por puesto (0 = el jugador). */
  readonly places: readonly number[];
  readonly scores: readonly (readonly number[])[];
  /** RPM × 100 y fotogramas que duró. */
  readonly maxRpm: number;
  readonly frames: number;
  /** El Pokécubo no cupo (no debería pasar: el script lo comprueba antes). */
  readonly caseFull: boolean;
}

/** Lo que necesita la pantalla de la licuadora (berry_blender.c). */
export interface BerryBlenderController {
  readonly numPlayers: number;
  /** El jugador y los rivales (MISTER/MASTER, DUDE, LASSIE…). */
  readonly names: readonly string[];
  /** Con la baya elegida en la mochila: las de todos (la del jugador la primera) y el juego listo para empezar. */
  start(item: string): Promise<{ readonly berries: readonly BlenderBerry[]; readonly game: BerryBlenderGame } | null>;
  /** Al pararse: el Pokécubo (se gasta la baya y se guarda), la clasificación y el récord. */
  finish(game: BerryBlenderGame, berries: readonly BlenderBerry[]): BerryBlenderResult;
  /** "¿Otra baya?": se puede, no quedan bayas o el estuche está lleno. */
  playAgain(): 'yes' | 'no_berries' | 'case_full';
}

/** Licuadora de bayas con rivales del ordenador (DoBerryBlending con VAR_0x8004 = rivales). */
export class BerryBlenderService {
  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly random: IRandomPort,
  ) {}

  /** Prepara la licuadora con ese número de rivales para que la use su pantalla; `null` si el juego no la tiene. */
  async controller(opponents: number): Promise<BerryBlenderController | null> {
    const config = (await this.repository.getGameConfig()).blender;
    if (!config) return null;
    const berries = (await this.repository.getBerries()).berries;
    const player = this.session.requirePlayer();
    const numPlayers = opponents + 1;
    // InitLocalPlayers: con un rival, el Maestro de la licuadora si está en el salón.
    const berryMaster = opponents === 1 && !player.hasFlag(config.masterHideFlag);
    const opponentNames = opponents === 1 ? [berryMaster ? config.names.master : config.names.mister] : (config.names.groups[String(opponents)] ?? []);
    const names = [player.data.name, ...opponentNames.map((key) => text(key))];
    const toBlender = (info: BerryInfo): BlenderBerry => {
      const f = info.flavors ?? { spicy: 0, dry: 0, sweet: 0, bitter: 0, sour: 0, smoothness: 0 };
      return { item: info.item, name: info.name, id: info.id ?? 0, flavors: [f.spicy, f.dry, f.sweet, f.bitter, f.sour, f.smoothness] };
    };
    const session = this.session;
    const random = this.random;
    return {
      numPlayers,
      names,
      start: async (item) => {
        const own = berries.find((b) => b.item === item);
        if (!own) return null;
        const mine = toBlender(own);
        const rivals = opponentBerryIds(mine.id, numPlayers, berryMaster).map((id) => berries.find((b) => b.id === id)).filter((b): b is BerryInfo => !!b).map(toBlender);
        return { berries: [mine, ...rivals], game: new BerryBlenderGame(numPlayers, berryMaster, random) };
      },
      finish: (game, used) => {
        const pokeblock = calculatePokeblock(used, game.maxRpm, random);
        let p = session.requirePlayer();
        // RemoveBagItem de la baya, AddPokeblock, IncrementDailyBerryBlender, GAME_STAT_POKEBLOCKS y el récord.
        const removed = p.inventory.remove('berries', ItemId(used[0]?.item ?? ''), 1);
        if (removed.ok) p = p.withInventory(removed.value);
        const blocks = addPokeblock(p.data.pokeblocks ?? [], pokeblock);
        if (blocks) p = p.with({ pokeblocks: blocks });
        p = p.setVar(config.dailyVar, p.getVar(config.dailyVar) + 1).incrementStat('pokeblocks');
        const records = [...(p.data.blenderRecords ?? [0, 0, 0])];
        if ((records[numPlayers - 2] ?? 0) < game.maxRpm) records[numPlayers - 2] = game.maxRpm;
        session.player = p.with({ blenderRecords: records });
        return { pokeblock, places: blenderRanking(game.scores, numPlayers), scores: game.scores.slice(0, numPlayers), maxRpm: game.maxRpm, frames: game.frames, caseFull: !blocks };
      },
      playAgain: () => {
        const p = session.requirePlayer();
        if (!(p.data.inventory.berries ?? []).some((s) => s.quantity > 0)) return 'no_berries';
        if ((p.data.pokeblocks ?? []).length >= POKEBLOCKS_COUNT) return 'case_full';
        return 'yes';
      },
    };
  }
}
