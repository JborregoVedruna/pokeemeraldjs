import { GbaMachine, type HostFunction, type MachineSounds } from './GbaMachine';
import type { PadButton } from '../input/VirtualPad';

/** Los botones que miran las pantallas (A_BUTTON… de include/gba/io_reg.h). */
export const KEYS: Readonly<Partial<Record<PadButton, number>>> = { a: 1, b: 2, select: 4, start: 8, right: 16, left: 32, up: 64, down: 128, r: 256, l: 512 };

/** Lo que suena en una pantalla, además de los efectos. */
export interface ScreenSounds extends MachineSounds {
  music(song: string): void;
  /** FadeOutBGM: se va apagando en tantos fotogramas. */
  fadeMusic(frames: number): void;
  musicStopped(): boolean;
}

interface Screens {
  HostScreen(screen: number, seed: number): void;
  HostFrame(newKeys: number, heldKeys: number): number;
  Alloc_(size: number, location: number): number;
  reset(): void;
}

/** Cómo acaba una pantalla: con A, sola (sin pulsar nada) o porque sigue otra (o se reinicia la consola). */
export const PRESSED = 1;
export const TIMEOUT = 2;
export const RESET = 3;

/** Un texto que ha pedido la pantalla: el número del suyo, dónde va y su color (índice de la ventana). */
export interface ScreenText { readonly text: number; readonly x: number; readonly y: number; readonly color: number }

/** Una pantalla entera del original (portada, película…) compilada por el pipeline: sus fotogramas, sus botones y cómo acaba. */
export class ScreenMachine extends GbaMachine<Screens> {
  private reset = false;
  private audio: ScreenSounds | null = null;
  /** Los textos que hay escritos: los pinta quien la enseña, en el idioma del juego. */
  texts: readonly ScreenText[] = [];

  /** Empieza la pantalla número `screen` (el orden lo dice su pegamento). */
  open(screen: number, sounds: ScreenSounds | null, seed: number): void {
    this.audio = sounds;
    this.texts = [];
    this.reset = false;
    this.restart(sounds);
    this.game.HostScreen(screen, seed);
  }

  /** Un fotograma. Devuelve cómo ha acabado, o 0 si sigue. */
  frame(newKeys: number, heldKeys: number): number {
    const result = this.game.HostFrame(newKeys, heldKeys);
    return this.reset ? RESET : result;
  }

  /** Cuánto se ve el texto (0…1): lo que queda de la paleta 15 al fundirse. */
  get textLight(): number {
    return ((this.u16[(this.meta.memory.palette + (15 * 16 + 1) * 2) >> 1] ?? 0) & 31) / 31;
  }

  /** Lo que el código original pide a JavaScript en estas pantallas: escribir, sonar y cambiar de música. */
  protected override ownFunctions(): Record<string, HostFunction> {
    return {
      JsText: (text = 0, x = 0, y = 0, color = 0) => { this.texts = [...this.texts, { text, x, y, color }]; return 0; },
      JsClearText: () => { this.texts = []; return 0; },
      SoftReset: () => { this.reset = true; return 0; },
      m4aSongNumStart: (id = 0) => { const name = this.song(id); if (name) this.audio?.music(name); return 0; },
      FadeOutBGM: (speed = 0) => { this.audio?.fadeMusic(speed * 16); return 0; },
      FadeOutMapMusic: (speed = 0) => { this.audio?.fadeMusic(speed * 16); return 0; },
      IsNotWaitingForBGMStop: () => (this.audio?.musicStopped() ?? true ? 1 : 0),
    };
  }
}
