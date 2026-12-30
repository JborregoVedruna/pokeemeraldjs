import { chooseTransition, transitionPlace } from '../../domain/battle/BattleTransition';
import type { GameConfig } from '../../domain/config/GameConfig';
import type { Trainer } from '../../domain/trainer/Trainer';
import { isSurfable } from '../../domain/world/TileBehavior';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { GameSession } from '../session/GameSession';

export interface EnterBattleOptions {
  /** La suma de los niveles de los primeros del rival (GetSumOfEnemyPartyLevel). */
  readonly enemyLevel: number;
  /** Cuántos cuentan: uno, o dos en dobles. */
  readonly count?: number;
  readonly random: (n: number) => number;
  readonly trainer?: Trainer | null;
  readonly opponents?: readonly Trainer[];
  readonly partner?: Trainer | null;
  readonly legendary?: string | null;
  readonly group?: string | null;
}

/** BattleTransition_StartOnField: elige la transición y la enseña sobre el mapa antes de pasar al combate. */
export const enterBattle = async (renderer: IRendererPort, session: GameSession, config: GameConfig, options: EnterBattleOptions): Promise<void> => {
  if (!config.battleTransitions || !renderer.battleTransition) return;
  const player = session.requirePlayer();
  const map = session.currentMap;
  const behavior = map ? map.tileAt(player.position).behavior : 'normal';
  const able = player.data.party.filter((p) => !p.isEgg && p.currentHp > 0).slice(0, options.count ?? 1);
  const id = chooseTransition(config.battleTransitions, {
    place: transitionPlace({ dark: session.flashLevel > 0, water: isSurfable(behavior) || player.data.movementMode === 'surf', mapType: map?.data.mapType }),
    playerLevel: able.reduce((n, p) => n + p.level, 0),
    enemyLevel: options.enemyLevel,
    trainer: options.trainer ?? null, legendary: options.legendary ?? null, group: options.group ?? null,
  }, options.random);
  await renderer.battleTransition({
    id, playerGender: player.data.gender,
    opponents: (options.opponents ?? []).map((t) => ({ sprite: t.sprite, ...(t.mugshot ? { mugshot: t.mugshot } : {}) })),
    ...(options.trainer?.showcase ? { showcase: { picture: options.trainer.showcase, name: options.trainer.name } } : {}),
    ...(options.partner ? { partner: options.partner.sprite } : {}),
  });
};
