import Phaser from 'phaser';
import type { GameDefinition } from './game/GameDefinition';
import type { BattleCatalog, GameApplication, IGameCommandBus } from '@pokejs/core';
import { REGISTRY_KEYS, SCENE_KEYS, SCREEN_HEIGHT, SCREEN_WIDTH } from './constants';
import { PhaserAudio } from './adapters/PhaserAudio';
import { PhaserRenderer } from './adapters/PhaserRenderer';
import { BattleScene } from './scenes/BattleScene';
import type { VirtualPad } from './input/VirtualPad';
import { BootScene, type BootSceneData } from './scenes/BootScene';
import { EvolutionScene } from './scenes/EvolutionScene';
import { MenuScene, openMenu } from './scenes/MenuScene';
import { getOptions, loadOptions, onOptionsChange, type GameOptions, channelVolumes } from './menus/settings';
import { isFastForwardActive } from './input/KeyMap';
import { installHelp } from './help/installHelp';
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
  /** Aplicación del núcleo: con ella los menús del juego (START, mochila…) van dentro del canvas. */
  readonly app?: GameApplication;
  /** Lo propio del juego (título, presentación del profesor, inicial…). Ejemplo: `emeraldGame` de `/emerald`. */
  readonly game?: GameDefinition;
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
      audio: new PhaserAudio(game, options.assetsBaseUrl, () => options.app?.session.player?.data.voiceCry),
      destroy: () => game.destroy(true),
    };
    game.events.once(Phaser.Core.Events.READY, () => {
      if (options.commandBus) game.registry.set(REGISTRY_KEYS.commandBus, options.commandBus);
      game.registry.set(REGISTRY_KEYS.assetsBaseUrl, options.assetsBaseUrl);
      if (options.game) game.registry.set(REGISTRY_KEYS.game, options.game);
      if (options.catalog) game.registry.set(REGISTRY_KEYS.catalog, options.catalog);
      if (options.pad) game.registry.set(REGISTRY_KEYS.pad, options.pad);
      game.registry.set(REGISTRY_KEYS.audio, handle.audio);
      if (options.app) {
        game.registry.set(REGISTRY_KEYS.app, options.app);
        // START en el mapa abre el menú del juego.
        options.app.events.subscribe('menu.opened', (e) => {
          if (e.menu === 'start') void openMenu(game, { kind: 'start' });
        });
      }
      // Opciones guardadas: volumen de la música y de los efectos.
      let appliedRules = '';
      const applyOptions = (o: GameOptions): void => {
        // AUDIO apaga los dos canales; si no, cada uno según MÚSICA y EFECTOS.
        const volumes = channelVolumes(o);
        handle.audio.setVolume('music', volumes.music);
        handle.audio.setVolume('sfx', volumes.sfx);
        handle.audio.setStereo?.(o.sound === 'stereo');
        // ESTILO DE COMBATE: el motor pregunta si cambiar cuando el rival va a sacar a otro (CAMBIO).
        if (options.app) options.app.session.battleStyle = o.battleStyle;
        // REGLAS DE COMBATE: solo si han cambiado (rehace los datos de los movimientos).
        const rules = JSON.stringify(o.battleRules);
        if (rules !== appliedRules) {
          appliedRules = rules;
          void options.app?.rules.choose(o.battleRules);
        }
      };
      applyOptions(loadOptions());
      onOptionsChange(applyOptions);
      // Avance rápido: manteniendo Mayús izq. (o la tecla asignada) o con Bloq Mayús activado,
      // cada fotograma avanza el juego N veces (N elegido en OPCIONES); los tweens se aceleran igual.
      const baseStep = game.step.bind(game);
      game.step = (time: number, delta: number): void => {
        const speed = isFastForwardActive() ? Math.max(1, getOptions().fastForward) : 1;
        for (const scene of game.scene.getScenes(false)) if (scene.tweens.timeScale !== speed) scene.tweens.timeScale = speed;
        // Los pasos extra no se dibujan (headlessStep): solo se pinta una vez por fotograma,
        // así x20 no multiplica el coste de render.
        for (let i = 1; i < speed; i++) game.headlessStep(time, delta);
        baseStep(time, delta);
      };
      game.scene.add(SCENE_KEYS.overworld, OverworldScene, false);
      game.scene.add(SCENE_KEYS.battle, BattleScene, false);
      game.scene.add(SCENE_KEYS.menu, MenuScene, false);
      game.scene.add(SCENE_KEYS.evolution, EvolutionScene, false);
      if (options.app) installHelp(game, { app: options.app, pad: options.pad, audio: handle.audio });
      const data: BootSceneData = { assetsBaseUrl: options.assetsBaseUrl, onReady: () => resolve(handle) };
      game.scene.add(SCENE_KEYS.boot, BootScene, true, data);
    });
  });
