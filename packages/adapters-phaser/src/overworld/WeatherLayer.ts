import Phaser from 'phaser';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';

interface Particle {
  x: number;
  y: number;
  speed: number;
  size: number;
}

interface WeatherLook {
  /** Velo de color sobre la pantalla (niebla, sombra, sequía, arena…). */
  readonly tint?: { readonly color: number; readonly alpha: number; readonly blend?: Phaser.BlendModes };
  /** Partículas: lluvia (líneas inclinadas), nieve/ceniza (puntos) o arena (rayas horizontales). */
  readonly particles?: { readonly kind: 'rain' | 'flake' | 'streak'; readonly count: number; readonly color: number; readonly speed: number };
  /** Relámpagos ocasionales (tormenta). */
  readonly lightning?: boolean;
}

/** Aspecto de cada WEATHER_* del original. */
const LOOKS: Readonly<Record<string, WeatherLook>> = {
  rain: { particles: { kind: 'rain', count: 50, color: 0x9ab8e8, speed: 5 } },
  route119_cycle: { particles: { kind: 'rain', count: 50, color: 0x9ab8e8, speed: 5 } },
  route123_cycle: { particles: { kind: 'rain', count: 50, color: 0x9ab8e8, speed: 5 } },
  rain_thunderstorm: { particles: { kind: 'rain', count: 90, color: 0x9ab8e8, speed: 6 }, tint: { color: 0x101830, alpha: 0.2 }, lightning: true },
  downpour: { particles: { kind: 'rain', count: 140, color: 0xa8c4f0, speed: 7 }, tint: { color: 0x101830, alpha: 0.3 }, lightning: true },
  abnormal: { particles: { kind: 'rain', count: 140, color: 0xa8c4f0, speed: 7 }, tint: { color: 0x101830, alpha: 0.3 }, lightning: true },
  snow: { particles: { kind: 'flake', count: 50, color: 0xffffff, speed: 0.8 } },
  volcanic_ash: { particles: { kind: 'flake', count: 70, color: 0x8a8a8a, speed: 0.6 }, tint: { color: 0x606060, alpha: 0.15 } },
  sandstorm: { particles: { kind: 'streak', count: 70, color: 0xe0b070, speed: 6 }, tint: { color: 0xc89048, alpha: 0.35 } },
  fog_horizontal: { tint: { color: 0xe8e8f0, alpha: 0.35 } },
  fog_diagonal: { tint: { color: 0xe8e8f0, alpha: 0.35 } },
  fog: { tint: { color: 0xe8e8f0, alpha: 0.35 } },
  shade: { tint: { color: 0x000020, alpha: 0.22 } },
  drought: { tint: { color: 0xffb040, alpha: 0.22, blend: Phaser.BlendModes.ADD } },
  underwater: { tint: { color: 0x2050c0, alpha: 0.3 } },
  underwater_bubbles: { tint: { color: 0x2050c0, alpha: 0.3 }, particles: { kind: 'flake', count: 20, color: 0xc0e0ff, speed: -0.7 } },
};

/**
 * Clima dibujado encima del mapa (sobre los personajes y debajo de la interfaz).
 * Sin aspecto propio (none, sunny, sunny_clouds) no dibuja nada.
 */
export class WeatherLayer {
  private readonly tint: Phaser.GameObjects.Rectangle;
  private readonly graphics: Phaser.GameObjects.Graphics;
  private look: WeatherLook = {};
  private particles: Particle[] = [];
  private flashTimer = 0;

  /** `depth`: dónde dibujarlo (por defecto, sobre la capa de arriba del mapa; el teleférico lo pone encima de su escena). */
  constructor(private readonly scene: Phaser.Scene, depth: number = DEPTH.overhead + 5) {
    this.tint = scene.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0x000000, 0).setOrigin(0).setScrollFactor(0).setDepth(depth);
    this.graphics = scene.add.graphics().setScrollFactor(0).setDepth(depth + 1);
  }

  set(weather: string): void {
    this.look = LOOKS[weather] ?? {};
    const tint = this.look.tint;
    this.tint.setFillStyle(tint?.color ?? 0, tint?.alpha ?? 0).setBlendMode(tint?.blend ?? Phaser.BlendModes.NORMAL);
    const p = this.look.particles;
    this.particles = p
      ? Array.from({ length: p.count }, () => ({
          x: Math.random() * SCREEN_WIDTH,
          y: Math.random() * SCREEN_HEIGHT,
          speed: p.speed * (0.7 + Math.random() * 0.6),
          size: 1 + Math.round(Math.random()),
        }))
      : [];
    this.graphics.clear();
  }

  /** Llamar en cada fotograma. */
  update(delta: number): void {
    const p = this.look.particles;
    const g = this.graphics;
    g.clear();
    if (p) {
      const step = delta / 16.7;
      g.lineStyle(1, p.color, 0.8);
      g.fillStyle(p.color, 0.9);
      for (const q of this.particles) {
        if (p.kind === 'rain') {
          q.x -= q.speed * 0.35 * step;
          q.y += q.speed * step;
          g.lineBetween(q.x, q.y, q.x + 2, q.y - 6);
        } else if (p.kind === 'streak') {
          q.x += q.speed * step;
          q.y += Math.sin((q.x + q.y) / 30) * 0.3 * step;
          g.lineBetween(q.x, q.y, q.x - 8, q.y);
        } else {
          q.y += q.speed * step;
          q.x += Math.sin(q.y / 20) * 0.3 * step;
          g.fillRect(q.x, q.y, q.size, q.size);
        }
        if (q.y > SCREEN_HEIGHT + 8) q.y = -8;
        if (q.y < -8) q.y = SCREEN_HEIGHT + 8;
        if (q.x < -8) q.x = SCREEN_WIDTH + 8;
        if (q.x > SCREEN_WIDTH + 8) q.x = -8;
      }
    }
    // Relámpagos: un destello breve de vez en cuando.
    if (this.look.lightning) {
      this.flashTimer -= delta;
      if (this.flashTimer <= 0) {
        this.flashTimer = 4000 + Math.random() * 6000;
        this.scene.cameras.main.flash(120, 255, 255, 255);
      }
    }
  }

  /** Muestra u oculta las partículas (la ceniza que parpadea al irse en el teleférico). */
  setVisible(visible: boolean): void {
    this.graphics.setVisible(visible);
  }

  destroy(): void {
    this.tint.destroy();
    this.graphics.destroy();
  }
}
