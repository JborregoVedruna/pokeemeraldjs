import Phaser from 'phaser';
import type { GameApplication, GameConfig } from '@pokejs/core';
import type { PhaserAudio } from '../adapters/PhaserAudio';
import { REGISTRY_KEYS, SCENE_KEYS } from '../constants';
import { setKeyGuard } from '../input/KeyMap';
import type { VirtualPad } from '../input/VirtualPad';
import { HelpDesk } from './HelpDesk';
import { HelpScene, type HelpSceneData } from './HelpScene';
import type { HelpTurn } from './HelpBook';

/**
 * Pone la ayuda que se abre con L o R (`GameConfig.help`): L y R pasan antes por ella y, mientras está abierta, el juego se queda
 * parado tal como estaba, sin botones, y con la música a la mitad (RunHelpSystemCallback).
 */
export const installHelp = (game: Phaser.Game, { app, pad, audio }: { readonly app: GameApplication; readonly pad: VirtualPad | undefined; readonly audio: PhaserAudio }): void => {
  let config: GameConfig | null = null;
  let open = false;
  /** El saludo ya ha salido, haya partida o no (sSeenHelpSystemIntro). */
  let greeted = false;
  const scene = game.scene.add(SCENE_KEYS.help, HelpScene, false) as HelpScene;
  const help = () => config?.help ?? null;

  /** ¿Sale el saludo? Solo la primera vez, y queda apuntado. */
  const greet = (flag: string): boolean => {
    const { player } = app.session;
    if (greeted || player?.hasFlag(flag)) return false;
    greeted = true;
    if (player) app.session.player = player.setFlag(flag);
    return true;
  };

  /** Lo que suena con cada botón; al cerrarla, el juego sigue por donde iba. */
  const turned = (what: HelpTurn): void => {
    if (what !== 'close') return audio.playSound('se_select');
    open = false;
    game.scene.stop(SCENE_KEYS.help);
    audio.quietMusic(false);
    audio.playSound(help()?.sounds.close ?? '');
  };

  const desk = new HelpDesk({
    config: help,
    playing: () => app.session.player !== null,
    isOpen: () => open,
    turn: (button) => scene.press(button),
    refuse: () => audio.playSound(help()?.sounds.error ?? ''),
    open: (place) => {
      if (!config?.help) return;
      open = true;
      audio.stopSound();
      audio.playSound(config.help.sounds.open);
      audio.quietMusic(true);
      const data: HelpSceneData = { config, place, greet: greet(config.help.seenFlag), turned };
      game.scene.start(SCENE_KEYS.help, data);
    },
  });
  game.registry.set(REGISTRY_KEYS.help, desk);

  const press = desk.press.bind(desk);
  if (pad) pad.guard = press;
  const release = setKeyGuard(press);
  game.events.once(Phaser.Core.Events.DESTROY, () => {
    if (pad) pad.guard = null;
    release();
  });

  const update = game.scene.update.bind(game.scene);
  game.scene.update = (time: number, delta: number): void => {
    if (!open) return update(time, delta);
    // Lo que se espera (una descarga) puede haber abierto otra escena mientras tanto.
    if (game.scene.scenes.at(-1) !== scene) game.scene.bringToTop(SCENE_KEYS.help);
    scene.sys.step(time, delta);
  };

  void app.queries.gameConfig().then((c) => (config = c));
};
