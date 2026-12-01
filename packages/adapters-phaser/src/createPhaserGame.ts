import Phaser from 'phaser';
import type { BattleCatalog, IGameCommandBus } from '@pokejs/core';
import { REGISTRY_KEYS, SCENE_KEYS, SCREEN_HEIGHT, SCREEN_WIDTH } from './constants';
import { PhaserAudio } from './adapters/PhaserAudio';
import { PhaserRenderer } from './adapters/PhaserRenderer';
import { BattleScene } from './scenes/BattleScene';
import type { VirtualPad } from './input/VirtualPad';
import { BootScene, type BootSceneData } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { OverworldScene } from './scenes/OverworldScene';

export interface PhaserGameHandle {
  readonly game: Phaser.Game;
  readonly renderer: PhaserRenderer;
  readonly audio: PhaserAudio;
  destroy(): void;
}

export interface CreatePhaserGameOptions {
  readonly parent: HTMLElement;
  readonly assetsBaseUrl: string;
  /** Bus de comandos del núcleo; las escenas lo leen del registry. */
  readonly commandBus?: IGameCommandBus;
  /** Especies, movimientos y objetos (nombres, tipos, sprites) para la escena de combate. */
  readonly catalog?: BattleCatalog;
  /** Mando virtual que pulsan los controles táctiles de la web. */
  readonly pad?: VirtualPad;
}

/** Arranca Phaser y resuelve cuando BootScene ha terminado su precarga. */
export const createPhaserGame = (options: CreatePhaserGameOptions): Promise<PhaserGameHandle> =>
  new Promise((resolve) => {
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: options.parent,
      width: SCREEN_WIDTH,
      height: SCREEN_HEIGHT,
      backgroundColor: '#000000',
      pixelArt: true,
      roundPixels: true,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      // Las escenas se registran en READY para que ninguna arranque sin sus datos.
      scene: [],
      autoFocus: true,
    });
    const handle: PhaserGameHandle = {
      game,
      renderer: new PhaserRenderer(game),
      audio: new PhaserAudio(game, options.assetsBaseUrl),
      destroy: () => game.destroy(true),
    };
    game.events.once(Phaser.Core.Events.READY, () => {
      if (options.commandBus) game.registry.set(REGISTRY_KEYS.commandBus, options.commandBus);
      game.registry.set(REGISTRY_KEYS.assetsBaseUrl, options.assetsBaseUrl);
      if (options.catalog) game.registry.set(REGISTRY_KEYS.catalog, options.catalog);
      if (options.pad) game.registry.set(REGISTRY_KEYS.pad, options.pad);
      game.registry.set(REGISTRY_KEYS.audio, handle.audio);
      game.scene.add(SCENE_KEYS.overworld, OverworldScene, false);
      game.scene.add(SCENE_KEYS.battle, BattleScene, false);
      game.scene.add(SCENE_KEYS.menu, MenuScene, false);
      const data: BootSceneData = { assetsBaseUrl: options.assetsBaseUrl, onReady: () => resolve(handle) };
      game.scene.add(SCENE_KEYS.boot, BootScene, true, data);
    });
  });
