import Phaser from 'phaser';
import { SCENE_KEYS } from '../constants';

/** Menús dentro del canvas (los paneles ricos viven en la UI de Astro). */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super({ key: SCENE_KEYS.menu });
  }

  create(): void {
    this.add.text(8, 8, 'MENÚ', { fontFamily: 'monospace', fontSize: '10px', color: '#ffffff' });
  }
}
