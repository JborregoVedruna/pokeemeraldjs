import { synchronizedNature } from '../../domain/world/LeadPokemon';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { PokemonFactory } from '../../domain/services/PokemonFactory';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import type { BattleOutcome, BattleState } from '../../domain/battle/BattleTypes';
import type { PlayerState } from '../../domain/player/PlayerState';
import { roamerAllowed, roamerMove, roamerToOtherSet, type Roamer, type RoamerData } from '../../domain/world/Roamer';

/**
 * Los errantes (roamer.c): soltarlos (TryAddRoamer), moverlos al cambiar de mapa (MoveAllRoamers por conexión,
 * MoveAllRoamersToOtherLocationSets por warp o al cargar), encontrarlos en la hierba de su ruta
 * (TryStartRoamerEncounter) y, tras el combate, guardar sus PS y su estado (UpdateRoamerHPStatus) o dejarlos ir
 * si se debilitan o se capturan (SetRoamerInactive).
 */
export class RoamerService {
  constructor(
    private readonly session: GameSession,
    private readonly data: IDataRepositoryPort,
    private readonly random: IRandomPort,
    private readonly factory: PokemonFactory,
  ) {}

  /** Los errantes que tiene el juego. */
  private async config() {
    return (await this.data.getGameConfig()).roamers;
  }

  /** InitRoamer: suelta los errantes del juego a los que les toque. `value` lee una variable. */
  async init(value: (variable: string) => number): Promise<void> {
    for (const candidate of (await this.config())?.candidates ?? []) await this.release(candidate, () => roamerAllowed(candidate, value));
  }

  /**
   * TryAddRoamer: pone a un Pokémon a vagar, en el primer hueco libre y en una ruta al azar.
   * @param filter Decide si sale, mirando la partida; sin él, sale siempre.
   * @returns Si ha salido: no, si el filtro no lo deja o no queda sitio.
   */
  async release({ species: speciesId, level }: Roamer, filter?: (player: PlayerState) => boolean): Promise<boolean> {
    const config = await this.config();
    const player = this.session.requirePlayer();
    if (!config || (filter && !filter(player))) return false;
    const roamers = [...(player.data.roamers ?? [])];
    const index = roamers.findIndex((r) => !r.active);
    const slot = index >= 0 ? index : roamers.length;
    if (slot >= config.max) return false;
    const [species, moves] = await Promise.all([this.data.getSpecies(speciesId as never), this.data.getAllMoves()]);
    const nature = synchronizedNature(player, 'roamer', { rules: await this.data.getGameConfig(), random: this.random });
    const mon = this.factory.create({ species, level, moves, ...(nature ? { template: { speciesId: species.id, level, nature } } : {}) }, this.random).toJSON();
    roamers[slot] = { mon, active: true };
    this.session.player = player.with({ roamers });
    const firsts = config.locationSets.map((s) => s[0]).filter((m): m is string => !!m);
    this.session.roamerLocations[slot] = firsts[this.random.nextInt(firsts.length)] ?? null;
    return true;
  }

  /** UpdateLocationHistoryForRoamer + MoveAllRoamers (conexión) o MoveAllRoamersToOtherLocationSets (warp, carga). */
  async onMapChanged(mapId: string, via: 'warp' | 'connection' | 'load'): Promise<void> {
    const config = await this.config();
    const roamers = this.session.player?.data.roamers ?? [];
    if (!config || roamers.length === 0) return;
    this.session.roamerHistory = [mapId, ...this.session.roamerHistory].slice(0, 3);
    roamers.forEach((r, i) => {
      if (!r.active) return;
      const current = this.session.roamerLocations[i] ?? null;
      this.session.roamerLocations[i] = via === 'connection'
        ? roamerMove(current, config, this.session.roamerHistory[2] ?? null, this.random)
        : roamerToOtherSet(current, config, this.random);
    });
  }

  /** TryStartRoamerEncounter: con un encuentro en marcha en su ruta, 1/4 de que sea el errante. */
  async tryEncounter(mapId: string, repelLevel: number | null): Promise<PokemonData | null> {
    const config = await this.config();
    const roamers = this.session.player?.data.roamers ?? [];
    if (!config) return null;
    for (let i = 0; i < roamers.length; i++) {
      const r = roamers[i]!;
      if (!r.active || this.session.roamerLocations[i] !== mapId) continue;
      if (this.random.nextInt(config.encounterOdds) !== 0) continue;
      // IsWildLevelAllowedByRepel: con Repelente, si su nivel es menor que el del primero, no sale nada.
      if (repelLevel !== null && r.mon.level < repelLevel) return null;
      this.session.roamerBattle = i;
      return r.mon;
    }
    return null;
  }

  /** El errante que anda por este mapa, si toca, para verlo en él (`visibleWild`): aún sin combate. */
  async nearby(mapId: string): Promise<{ readonly index: number; readonly mon: PokemonData } | null> {
    const config = await this.config();
    const roamers = this.session.player?.data.roamers ?? [];
    if (!config) return null;
    const index = roamers.findIndex((r, i) => r.active && this.session.roamerLocations[i] === mapId && this.random.nextInt(config.encounterOdds) === 0);
    return index < 0 ? null : { index, mon: roamers[index]!.mon };
  }

  /** Tras el combate con el errante: sus PS y su estado, a otra ruta; fuera si se debilitó o se capturó. */
  afterBattle(state: BattleState, outcome: BattleOutcome | null): void {
    const index = this.session.roamerBattle;
    this.session.roamerBattle = null;
    if (index === null) return;
    const player = this.session.requirePlayer();
    const roamers = [...(player.data.roamers ?? [])];
    const current = roamers[index];
    if (!current) return;
    const after = state.sides.opponent.party[0] ?? current.mon;
    const gone = outcome?.kind === 'win' || outcome?.kind === 'caught';
    roamers[index] = { mon: { ...current.mon, currentHp: after.currentHp, status: after.status }, active: current.active && !gone } satisfies RoamerData;
    this.session.player = player.with({ roamers });
    void this.config().then((config) => {
      if (config) this.session.roamerLocations[index] = roamerToOtherSet(this.session.roamerLocations[index] ?? null, config, this.random);
    });
  }
}
