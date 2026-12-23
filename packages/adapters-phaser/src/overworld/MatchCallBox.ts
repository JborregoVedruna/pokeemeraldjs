import Phaser from 'phaser';
import { DEPTH } from '../constants';
import { measureText, wrapText } from '../gba/GbaFonts';
import { GbaText } from '../gba/GbaText';
import type { PadButton } from '../input/VirtualPad';
import { FRAMES_PER_CHAR, getOptions } from '../menus/settings';

const FRAME_MS = 1000 / 60;
/** sMatchCallTextWindow: 1,15 de 28×4 casillas; el texto empieza en 32,1 (a su izquierda, el icono). */
const WINDOW = { left: 1, top: 15, width: 28, height: 4 } as const;
const TEXT_X = 32;
/** La paleta de nav_icon.png: TEXT_DYNAMIC_COLOR_1 y _5. */
const COLORS = { fg: 0x000000, shadow: 0xcdcdd5 } as const;
const DOWN_ARROW_Y = [0, 1, 2, 1] as const;

const BORDER = 'matchcall:window';
const ICON = 'matchcall:icon';

export interface MatchCallHost {
  readonly scene: Phaser.Scene;
  load(enqueue: () => void): Promise<void>;
  playSound(id: string): void;
  /** Se queda con los botones mientras dura la llamada. */
  capture(handler: ((button: PadButton) => boolean) | null): void;
}

/**
 * La ventana de las llamadas (ExecuteMatchCall, match_call.c): sube desde abajo con el icono del POKéNAV girando, escribe
 * "………………", luego el mensaje y, al colgar, baja otra vez.
 */
export const runMatchCall = async (host: MatchCallHost, pages: readonly string[]): Promise<void> => {
  const { scene } = host;
  if (!scene.textures.exists(BORDER)) {
    await host.load(() => {
      scene.load.spritesheet(BORDER, 'pokenav/match_call_window.png', { frameWidth: 8, frameHeight: 8 });
      scene.load.spritesheet(ICON, 'pokenav/match_call_icon.png', { frameWidth: 32, frameHeight: 32 });
    });
  }
  const { left, top, width, height } = WINDOW;
  const depth = DEPTH.ui + 5;
  const tile = (frame: number, x: number, y: number, w = 1, h = 1): Phaser.GameObjects.TileSprite =>
    scene.add.tileSprite(x * 8, y * 8, w * 8, h * 8, BORDER, frame).setOrigin(0).setScrollFactor(0).setDepth(depth);
  const right = left + width;
  const bottom = top + height;
  const text = new GbaText(scene, left * 8 + TEXT_X, top * 8 + 1, '', { font: 'normal', colors: COLORS }).setScrollFactor(0).setDepth(depth + 1);
  const icon = scene.add.sprite(left * 8, top * 8, ICON, 0).setOrigin(0).setScrollFactor(0).setDepth(depth + 1);
  const arrow = scene.add.image(0, 0, 'gba:down_arrow').setOrigin(0).setScrollFactor(0).setDepth(depth + 1).setVisible(false);
  const parts: (Phaser.GameObjects.GameObject & { y: number })[] = [
    scene.add.rectangle(left * 8, top * 8, width * 8, height * 8, 0xffffff).setOrigin(0).setScrollFactor(0).setDepth(depth),
    // DrawMatchCallTextBoxBorder_Internal.
    tile(0, left - 1, top - 1), tile(1, left, top - 1, width), tile(2, right, top - 1),
    tile(3, left - 1, top, 1, height), tile(4, right, top, 1, height),
    tile(5, left - 1, bottom), tile(6, left, bottom, width), tile(7, right, bottom),
    icon, text,
  ];
  const home = parts.map((p) => p.y);
  const shift = (dy: number): void => parts.forEach((p, i) => (p.y = (home[i] ?? 0) + dy));
  const frames = (n: number): Promise<void> => new Promise((done) => scene.time.delayedCall(n * FRAME_MS, done));

  let pressed: (() => void) | null = null;
  let hurry = false;
  host.capture((button) => {
    if (button === 'a' || button === 'b') {
      if (pressed) pressed();
      else hurry = true;
    }
    return true;
  });
  // Task_SpinPokenavIcon: un dibujo nuevo cada 9 fotogramas, ocho en total. La flecha de "sigue" sube y baja cada 8.
  let count = 0;
  const spin = scene.time.addEvent({
    delay: FRAME_MS, loop: true,
    callback: () => {
      count++;
      icon.setFrame(Math.floor(count / 9) % 8);
      const dy = DOWN_ARROW_Y[Math.floor(count / 8) % 4] ?? 0;
      arrow.setCrop(0, dy, 8, 16).setDisplayOrigin(0, dy);
    },
  });
  const type = async (full: string, from = 0): Promise<void> => {
    hurry = false;
    arrow.setVisible(false);
    for (let n = from + 1; n <= full.length; n++) {
      text.setText(full.slice(0, hurry ? full.length : n));
      if (hurry) break;
      await frames(FRAMES_PER_CHAR[getOptions().textSpeed] ?? 1);
    }
  };
  const button = async (showArrow: boolean): Promise<void> => {
    if (showArrow) {
      const lines = text.text.split('\n');
      arrow.setPosition(left * 8 + TEXT_X + measureText('normal', lines[lines.length - 1] ?? ''), top * 8 + 1 + (lines.length - 1) * 16).setVisible(true);
    }
    await new Promise<void>((done) => (pressed = done));
    pressed = null;
    arrow.setVisible(false);
  };
  try {
    for (let dy = 32; dy > 0; dy -= 6) {
      shift(dy);
      await frames(1);
    }
    shift(0);
    // sText_PokenavCallEllipsis: "………………" y una pulsación.
    await type('………………');
    await button(true);
    for (const [i, page] of pages.entries()) {
      const lines = wrapText('normal', page, width * 8 - TEXT_X).split('\n');
      const screens = Math.max(1, lines.length - 1);
      for (let k = 0; k < screens; k++) {
        await type(lines.slice(k, k + 2).join('\n'), k === 0 ? 0 : (lines[k] ?? '').length + 1);
        await button(i < pages.length - 1 || k < screens - 1);
      }
    }
    text.setText('');
    host.playSound('se_pokenav_hang_up');
    for (let dy = 6; dy < 64; dy += 6) {
      shift(dy);
      await frames(1);
    }
  } finally {
    host.capture(null);
    spin.remove();
    for (const p of [...parts, arrow]) p.destroy();
  }
};
