import Phaser from 'phaser';
import { REGISTRY_KEYS } from '../constants';
import type { HelpDesk, HelpStay } from './HelpDesk';

/** ¿Está la ayuda encima del juego? */
export const helpIsOpen = (scene: Phaser.Scene): boolean => (scene.registry.get(REGISTRY_KEYS.help) as HelpDesk | undefined)?.isOpen ?? false;

/** Apunta para la ayuda una pantalla de esa escena, hasta que se quite o se apague la escena. Devuelve cómo quitarla. */
export const enterHelp = (scene: Phaser.Scene, stay: HelpStay): (() => void) => {
  const desk = scene.registry.get(REGISTRY_KEYS.help) as HelpDesk | undefined;
  if (!desk) return () => undefined;
  const leave = desk.enter(stay);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, leave);
  return () => {
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, leave);
    leave();
  };
};
