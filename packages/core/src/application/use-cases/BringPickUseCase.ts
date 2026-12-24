import { bringPickErrors, canBring, problemList, teamSheet, type BringPickRequest } from '../../domain/battle/BringPick';
import type { BattlerRef } from '../../domain/battle/BattleTypes';
import { ALWAYS, feature } from '../../domain/config/Features';
import { EMPTY_GAME_CONFIG } from '../../domain/config/GameConfig';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import type { BattleEngine, BattleSetup } from '../../domain/services/BattleEngine';
import type { Trainer } from '../../domain/trainer/Trainer';
import { battleTerrainFor, battleWeatherFor } from '../../domain/world/OverworldWeather';
import { textPages } from '../../shared/Texts';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { GameSession } from '../session/GameSession';
import type { StartTrainerBattleUseCase } from './StartTrainerBattleUseCase';

/** Elegir equipo antes de combatir (bringxpicky, bxpy.c): comprueba el equipo, enseña los dos, elige la IA y empieza el combate. */
export class BringPickUseCase {
  constructor(
    private readonly session: GameSession,
    private readonly data: IDataRepositoryPort,
    private readonly engine: BattleEngine,
    private readonly renderer: IRendererPort,
    private readonly audio: IAudioPort,
    private readonly battle: StartTrainerBattleUseCase,
  ) {}

  /** BXPY_Script_CheckErrors: dice todo lo que no cumple el equipo; true si hay algo. */
  async blocked(request: BringPickRequest): Promise<boolean> {
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const [species, items] = await Promise.all([this.data.getAllSpecies(), this.data.getAllItems()]);
    const errors = bringPickErrors(config, this.session.requirePlayer().data.party, request, { species, items });
    for (const e of errors) {
      await this.renderer.showMessage(textPages(`bring_pick.${e.key}`, 'count' in e ? { count: e.count } : { names: problemList(e.names) }), { ask: 'none' });
      await this.renderer.closeMessage();
    }
    return errors.length > 0;
  }

  /**
   * Elige equipo contra ese rival y empieza el combate. `other`: segundo rival; `ally`: compañero. Devuelve si se ha
   * empezado.
   */
  async start(request: BringPickRequest, first: Trainer, other: Trainer | null, ally: Trainer | null): Promise<boolean> {
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const own = this.session.requirePlayer().data.party.filter(canBring);
    const { trainer, second, partner, partyA, partyB, partnerParty } = await this.battle.teams({ ...first, doubleBattle: request.double }, other, ally);
    if (own.length === 0 || partyA.length === 0) return false;
    if (config.bringPick?.music) this.audio.playMusic(config.bringPick.music);
    const chosen = await this.renderer.bringPick?.({
      bring: request.bring, pick: request.pick, player: own, partner: partner ? partnerParty : null, sheet: teamSheet(config),
      opponents: [{ name: trainer.name, party: partyA }, ...(second ? [{ name: second.name, party: partyB }] : [])],
    }) ?? own.slice(0, request.pick).map((_, i) => i);

    // Task_WaitFadeAndExitGracefully: los demás eligen viendo los equipos enteros.
    const setup: BattleSetup = {
      kind: 'trainer', format: request.double ? 'double' : 'single',
      playerParty: [...own, ...partnerParty], opponentParty: [...partyA, ...partyB], opponentTrainer: trainer,
      ...(partner ? { playerPartner: partner, playerOwners: [...own.map(() => 0), ...partnerParty.map(() => 1)] } : {}),
      ...(second ? { opponentTrainerB: second, opponentOwners: [...partyA.map(() => 0), ...partyB.map(() => 1)] } : {}),
      initialWeather: { weather: battleWeatherFor(this.session.weather, config), turnsLeft: null },
      initialTerrain: battleTerrainFor(this.session.weather, config),
    };
    const team = (ref: BattlerRef, party: readonly PokemonData[]): PokemonData[] => this.engine.pickTeam(setup, ref, request.pick).flatMap((i) => party[i] ?? []);
    const picked = {
      own: chosen.flatMap((i) => own[i] ?? []),
      double: request.double,
      partyA: team({ side: 'opponent', slot: 0 }, setup.opponentParty),
      partyB: second ? team({ side: 'opponent', slot: 1 }, setup.opponentParty) : [],
      partnerParty: partner ? team({ side: 'player', slot: 1 }, setup.playerParty) : [],
    };
    const flag = feature(config, 'bringPick.flag');
    if (flag && flag !== ALWAYS) this.session.player = this.session.requirePlayer().setFlag(flag);
    return (await this.battle.execute(trainer, second, partner, picked)).ok;
  }
}
