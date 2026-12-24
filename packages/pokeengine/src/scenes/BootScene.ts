import Phaser from 'phaser';
import { MON_ANIMATIONS_KEY } from '../battle/MonAnimation';
import { SCENE_KEYS } from '../constants';
import { installGbaUi, preloadGbaUi } from '../gba/GbaFonts';

export interface BootSceneData {
  /** URL base de los assets generados por el data-pipeline (p. ej. "/assets"). */
  readonly assetsBaseUrl: string;
  readonly onReady: () => void;
}

/** Precarga mínima común; los tilesets y sprites concretos se cargan bajo demanda. */
export class BootScene extends Phaser.Scene {
  private data_: BootSceneData | null = null;

  constructor() {
    super({ key: SCENE_KEYS.boot });
  }

  /** Guarda de dónde se cargan los gráficos y a quién avisar. */
  init(data: BootSceneData): void {
    this.data_ = data;
  }

  /** Carga las fuentes y los marcos de las ventanas. */
  preload(): void {
    if (this.data_) this.load.setBaseURL(this.data_.assetsBaseUrl);
    // Fuentes, marcos y colores de las ventanas del original.
    preloadGbaUi(this.load);
    // Las animaciones de los Pokémon (combate, ficha, eclosión, Salón de la Fama…).
    this.load.json(MON_ANIMATIONS_KEY, '../data/mon_animations.json');
    const { width, height } = this.scale;
    const bar = this.add.rectangle(width / 2, height / 2, 0, 6, 0xffffff);
    this.load.on(Phaser.Loader.Events.PROGRESS, (value: number) => {
      bar.width = (width - 40) * value;
    });
  }

  /** Los prepara y avisa de que ya se puede empezar. */
  create(): void {
    installGbaUi(this.game);
    this.data_?.onReady();
  }
}
