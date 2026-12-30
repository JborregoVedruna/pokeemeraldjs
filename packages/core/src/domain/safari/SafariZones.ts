import type { GameConfig } from '../config/GameConfig';
import { PlayerState } from '../player/PlayerState';

/** Las reglas de una zona Safari (struct SafariData, src/data/safaris.h). */
export interface SafariRules {
  /** SAFARI_EVENT_*: el número con el que la conocen los guiones. */
  readonly number?: number;
  readonly balls: number;
  readonly steps: number;
  /** Multiplicador de captura de la zona, en tanto por ciento. */
  readonly catchMultiplier?: number;
  /** SAFARI_ACTIONS_FRLG: cebo y rocas. */
  readonly baitAndRocks?: boolean;
  /** Se combate como con cualquier salvaje, con el equipo del jugador (DoesSafariUsePlayerPokemon). */
  readonly ownTeam?: boolean;
  /** Ni Cuerda Huida, ni Excavar, ni Vuelo, ni Teletransporte (noEscape). */
  readonly noEscape?: boolean;
  /** Si caen todos, se vuelve a la entrada de la zona y no al último Centro (exitWarpOnWhiteout). */
  readonly leavesOnWhiteout?: boolean;
  /** Adónde se sale. */
  readonly exit?: { readonly map: string; readonly warp: number };
}
type SafariConfig = NonNullable<GameConfig['safari']>;

/** Las reglas de la zona con ese número; las del juego si no la hay. */
export const safariRules = (config: SafariConfig, number: number | undefined): SafariRules => config.zones?.find((zone) => zone.number === number) ?? config;

/** Las reglas de la zona en la que está el jugador; `null` si no está en ninguna. */
export const activeSafari = (config: Pick<GameConfig, 'safari'>, player: PlayerState): SafariRules | null =>
  config.safari && player.hasFlag(config.safari.flag) ? safariRules(config.safari, player.data.safari?.zone) : null;

/** EnterSafariMode: las bolas y los pasos de esa zona (los comederos se vacían). Sin decir cuál, la del juego. */
export const enterSafari = (player: PlayerState, config: SafariConfig, zone?: number): PlayerState => {
  const { balls, steps } = safariRules(config, zone);
  return player.setFlag(config.flag).incrementStat('entered_safari_zone').with({ safari: { ...(zone === undefined ? {} : { zone }), balls, steps, caught: 0, pokeblocksUsed: 0 } });
};

/** ExitSafariMode: deja listo el programa de TV (TryPutSafariFanClubOnAir; no sale en antena hasta pasar por mezcla de registros) y se acaba. */
export const leaveSafari = (player: PlayerState, config: SafariConfig): PlayerState => {
  const { safari, ...rest } = player.data;
  const shows = player.data.tv?.shows ?? [];
  const show = safari && !shows.some((x) => x.kind === 'safari_fan_club')
    ? { kind: 'safari_fan_club', active: false, data: { playerName: player.data.name, monsCaught: safari.caught, pokeblocksUsed: safari.pokeblocksUsed } } : null;
  return PlayerState.fromJSON({ ...rest, ...(show ? { tv: { ...player.data.tv, shows: [...shows, show] } } : {}) }).clearFlag(config.flag);
};
