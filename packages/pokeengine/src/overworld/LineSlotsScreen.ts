import type Phaser from 'phaser';
import { text as tr, type GameCornerView, type LineSlotsGame, type LineSlotsResult } from '@pokejs/core';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { enterHelp } from '../help/enterHelp';
import { GbaWindow } from '../gba/GbaWindow';
import type { PadButton } from '../input/VirtualPad';
import { Layer, sine } from '../menus/frameScreen';
import { everyFrame } from '../menus/screenFx';
import { DialogMenu } from './DialogMenu';
import type { GameCornerHost } from './GameCorner';

/** Las capas, de atrás adelante: lo que hay detrás de los rodillos, los símbolos, la sombra del cristal, la máquina, lo encendido y los avisos. */
const BACK = DEPTH.ui - 20;
const [SYMBOLS, GLASS, MACHINE, LIT, TOP, MESSAGE, CURTAIN] = [BACK + 1, BACK + 2, BACK + 3, BACK + 4, BACK + 6, BACK + 8, BACK + 14] as const;

/** El color de detrás y el de la franja de arriba (el 15 de su paleta). */
const COLORS = { back: 0xf6f6ff, bar: 0x007bc5 };
/** Los símbolos: el centro del que asoma por arriba, cuánto hay entre ellos y cuántos se dibujan por rodillo. */
const REEL = { x: 80, y: 44, columns: 40, rows: 24, shown: 5 };
/** Lo que se ve por el cristal: por arriba y por abajo se oscurece y los símbolos se encogen, como si el rodillo fuera redondo. */
const WINDOW = { top: 44, height: 84, tabled: 96, edge: 24, bend: 32 };
/** Los rodillos bajan ocho píxeles por fotograma: tres fotogramas por casilla. */
const [STEP, STEPS] = [8, 3] as const;
const BUTTON = { x: 72, y: 136, columns: 40 };
const DIGITS = { y: 30, coins: 85, payout: 133, width: 7, count: 4 };
const MASCOTS = { x: [16, SCREEN_WIDTH - 16], y: 136 };
/** Los dibujos de los que animan la partida y cuánto dura cada uno (sAnimTable_Clefairy). */
const MOODS = { still: { frames: [0], each: 1 }, spin: { frames: [0, 1], each: 24 }, win: { frames: [2, 3], each: 28 }, lose: { frames: [4, 5], each: 12 } } as const;
/** Fotogramas: la espera al perder, la de antes de cobrar y entre ficha y ficha (con A pulsado, más deprisa). */
const TIME = { lose: 61, win: 113, coin: 8, fast: 2, curtain: 16 };
const HELP_SPEED = 16;
const [NOTICE, ANSWERS] = [{ left: 5, top: 15, width: 20, height: 4 }, { left: 19, top: 9, width: 6, height: 4 }];

const IMAGES = ['machine', 'button', 'combos', ...[0, 1, 2, 3, 4].flatMap((i) => [`line_${i}`, `line_${i}_shade`]), 'lights_0', 'lights_1', 'lights_2'];
const SHEETS = { symbols: [32, 32], digits: [8, 16], mascot: [32, 32] } as const;

/** Cuánto se oscurece una línea del cristal, de 0 a 1 (sReelIconBldY). */
export const glassShade = (line: number): number => {
  // Por arriba, los 24 primeros van de negro del todo a nada, tres pasos cada cuatro líneas.
  if (line < WINDOW.edge) return Math.min(16, Math.ceil(17.5 - line * 0.75)) / 16;
  // Por abajo, los 24 últimos de los 96 de la tabla, al revés y sin llegar al negro; el cristal se acaba antes que la tabla.
  const last = line - (WINDOW.tabled - WINDOW.edge) + 1;
  return last > 0 ? Math.min(15, Math.ceil(last * 0.75)) / 16 : 0;
};

/** Lo que mide de alto un símbolo según por dónde va su centro (sReelIconAffineParams). */
export const symbolSquash = (y: number): number => {
  // La línea del cristal en la que está; por fuera, la más cercana.
  const line = Math.max(0, Math.min(WINDOW.tabled - 1, y - WINDOW.top));
  // En el centro no se deforma; en los 32 de cada extremo, un poco más cuanto más cerca del borde.
  const bend = Math.max(0, WINDOW.bend - line, line - (WINDOW.tabled - 1 - WINDOW.bend));
  return 256 / (256 + bend);
};

/** La tragaperras de tres rodillos y cinco líneas (slot_machine.c de pokefirered), fotograma a fotograma. */
class LineSlots {
  private readonly layer: Layer;
  private readonly symbols: Phaser.GameObjects.Image[][];
  private readonly buttons: Phaser.GameObjects.Image[];
  private readonly lines: { readonly lit: Phaser.GameObjects.Image; readonly shade: Phaser.GameObjects.Image }[];
  private readonly lights: Phaser.GameObjects.Image[];
  private readonly digits: { readonly coins: Phaser.GameObjects.Image[]; readonly payout: Phaser.GameObjects.Image[] };
  private readonly mascots: Phaser.GameObjects.Image[];
  private readonly combos: Phaser.GameObjects.Image;
  private readonly curtain: Phaser.GameObjects.Rectangle;
  /** Por dónde va cada rodillo: su casilla, los fotogramas de más y dónde tiene que pararse. */
  private readonly reels: { at: number; step: number; spinning: boolean; stop: number | null }[];
  private readonly queue: PadButton[] = [];
  private mood: { name: keyof typeof MOODS; age: number } = { name: 'still', age: 0 };
  /** El parpadeo de lo ganado. */
  private flash: { readonly lines: readonly number[]; age: number } | null = null;

  /** Monta la pantalla entera, tapada en negro, y se queda con los botones. */
  constructor(private readonly host: GameCornerHost, private readonly game: LineSlotsGame, private readonly view: GameCornerView) {
    const { scene } = host;
    this.layer = new Layer(scene, 'line_slots', TOP);
    const rectangle = (y: number, height: number, color: number, depth: number, alpha = 1): Phaser.GameObjects.Rectangle =>
      this.layer.keep(scene.add.rectangle(0, y, SCREEN_WIDTH, height, color, alpha).setOrigin(0).setScrollFactor(0).setDepth(depth));
    // Detrás de todo, el blanco de los rodillos.
    rectangle(0, SCREEN_HEIGHT, COLORS.back, BACK);
    // Los rodillos, parados donde los dejó la partida.
    this.reels = game.positions.map((at) => ({ at, step: 0, spinning: false, stop: null }));
    // El de más arriba va encima de los demás.
    this.symbols = this.reels.map((_, reel) => Array.from({ length: REEL.shown }, (__, row) =>
      this.layer.image('symbols', REEL.x + reel * REEL.columns, REEL.y, SYMBOLS + (REEL.shown - row) / 10)));
    // El cristal: una raya negra por línea, más o menos transparente.
    for (let line = 0; line < WINDOW.height; line++) if (glassShade(line) > 0) rectangle(WINDOW.top + line, 1, 0, GLASS, glassShade(line));
    // La máquina, con huecos por los que se ven los rodillos, y encima lo que se enciende.
    this.layer.image('machine', 0, 0, MACHINE, 0);
    this.lines = game.rules.lines.map((_, i) => ({ lit: this.layer.image(`line_${i}`, 0, 0, LIT, 0).setVisible(false), shade: this.layer.image(`line_${i}_shade`, 0, 0, LIT + 1, 0).setVisible(false) }));
    this.lights = [0, 1, 2].map((i) => this.layer.image(`lights_${i}`, 0, 0, LIT, 0).setVisible(false));
    this.buttons = this.reels.map((_, reel) => this.layer.image('button', BUTTON.x + reel * BUTTON.columns, BUTTON.y, LIT, 0).setVisible(false));
    // Las cifras de las fichas y del premio, los de los lados y la tabla de combinaciones, que espera fuera por la izquierda.
    const number = (x: number): Phaser.GameObjects.Image[] => Array.from({ length: DIGITS.count }, (_, i) => this.layer.image('digits', x + i * DIGITS.width, DIGITS.y, TOP));
    this.digits = { coins: number(DIGITS.coins), payout: number(DIGITS.payout) };
    this.mascots = MASCOTS.x.map((x, i) => this.layer.image('mascot', x, MASCOTS.y, TOP).setFlipX(i === 1));
    this.combos = this.layer.image('combos', -256, 0, TOP + 1, 0);
    // La franja de arriba, con los controles pegados a la derecha.
    rectangle(0, 16, COLORS.bar, TOP);
    const controls = this.layer.text(tr('gString_SlotMachineControls'), 0, 0, { font: 'small', colors: TEXT_COLORS.white });
    controls.setX(SCREEN_WIDTH - 4 - controls.width);
    // El telón negro de entrar y salir, y los botones, que se van guardando hasta que toque leerlos.
    this.curtain = rectangle(0, SCREEN_HEIGHT, 0, CURTAIN);
    host.setCapture((button) => {
      this.queue.push(button);
      return true;
    });
    this.drawReels();
    this.drawAmounts();
  }

  /** Quita la pantalla y devuelve los botones. */
  destroy(): void {
    this.host.setCapture(null);
    this.layer.destroy();
  }

  /** La partida entera, hasta que se levanta. */
  async play(): Promise<void> {
    await this.fade(true);
    // Cada vuelta es una tirada: apostar, girar, y cobrar o perder.
    while (await this.bet()) {
      const result = await this.spin();
      await (result.prize === 0 ? this.lose() : this.win(result));
      // Se suelta todo para la siguiente.
      this.pressButtons(0);
      this.lightLines();
      this.setMood('still');
    }
    await this.fade(false);
  }

  /** Mete fichas (MainTask_SlotsGameLoop, pasos 0 y 1). Devuelve `false` si se levanta. */
  private async bet(): Promise<boolean> {
    const { game } = this;
    for (;;) {
      // Sin nada que meter ni metido, se acabó.
      if (game.coins === 0 && game.bet === 0) {
        await this.outOfCoins();
        return false;
      }
      const button = await this.nextButton(['down', 'r', 'a', 'b', 'right']);
      // ABAJO mete una ficha y R, todas las que quepan; con el máximo se empieza sin esperar.
      if (button === 'down' || button === 'r') {
        if (button === 'r') game.betMax();
        else game.addCoin();
        this.sound('bet');
        this.drawAmounts();
        this.lightLines();
        if (game.ready) return true;
      }
      // Lo demás: empezar con lo apostado, mirar la tabla o levantarse.
      else if (button === 'a' && game.bet > 0) return true;
      else if (button === 'right') await this.showCombos();
      else if (button === 'b' && (await this.askQuit())) return false;
    }
  }

  /** La tirada: con A se para cada rodillo, por orden. */
  private async spin(): Promise<LineSlotsResult> {
    // La máquina decide qué busca y se ponen los tres en marcha.
    this.game.startSpin();
    for (const reel of this.reels) reel.spinning = true;
    this.setMood('spin');
    for (const [index, reel] of this.reels.entries()) {
      await this.nextButton(['a']);
      this.sound('stop');
      // GetNextReelPosition: la casilla que ya está entrando.
      reel.stop = this.game.stopReel(index, reel.at - (reel.step > 0 ? 1 : 0));
      // Se queda pulsado su botón y se espera a que llegue a su casilla.
      this.pressButtons(index + 1);
      await this.frames(() => !reel.spinning);
    }
    return this.game.settle();
  }

  /** Nada: los de los lados se caen un segundo. */
  private async lose(): Promise<void> {
    this.setMood('lose');
    await this.frames((age) => age >= TIME.lose);
  }

  /** Premio: la sintonía, las líneas y las luces parpadean y las fichas suben una a una; START las cobra de golpe. */
  private async win({ prize, lines }: LineSlotsResult): Promise<void> {
    const { game } = this;
    // La sintonía suena mientras tanto: `playing` dice si sigue.
    let playing = true;
    void this.fanfare(prize >= game.rules.bigFrom ? 'jackpot' : 'win').finally(() => { playing = false; });
    this.drawAmounts();
    this.setMood('win');
    this.flash = { lines, age: 0 };
    // Se deja ver el premio antes de empezar a pagar.
    await this.frames((age) => age >= TIME.win);
    const pace = (): number => (this.host.held?.('a') ? TIME.fast : TIME.coin);
    let wait = pace();
    this.queue.length = 0;
    await this.frames(() => {
      // START, cuando ya no suena la sintonía, lo paga todo; si no, una ficha cada tantos fotogramas.
      if (!playing && this.queue.shift() === 'start') game.collect();
      else if (--wait <= 0) {
        if (!playing) this.sound('coin');
        game.collect(1);
        wait = pace();
      }
      this.drawAmounts();
      return game.payout === 0;
    });
    // Se espera a que acabe la sintonía y se apaga el parpadeo.
    await this.frames(() => !playing);
    this.flash = null;
    for (const light of this.lights) light.setVisible(false);
    for (const line of this.lines) line.shade.setVisible(false);
  }

  /** La tabla de combinaciones entra por la izquierda; con IZQUIERDA se va. */
  private async showCombos(): Promise<void> {
    // Entra y sale con el mismo paso, y con su sonido.
    const slide = async (to: number, by: number): Promise<void> => {
      this.sound('open');
      await this.frames(() => {
        this.combos.x += by;
        return this.combos.x === to;
      });
    };
    await slide(0, HELP_SPEED);
    await this.nextButton(['left']);
    await slide(-256, -HELP_SPEED);
  }

  /** «¿Dejar de jugar?»: al decir que sí se recupera lo apostado. */
  private async askQuit(): Promise<boolean> {
    // La pregunta abajo y Sí / No al lado, con el cursor en Sí.
    const close = this.notice(tr('gString_QuitPlaying'));
    const menu = new DialogMenu(this.host.scene, [tr('gText_Yes'), tr('gText_No')], ANSWERS, MESSAGE + 2, true, 0, () => this.sound('select'));
    // La respuesta llega sola cuando se elige; hasta entonces, los botones son del menú.
    let answer: number | null = null;
    void menu.done.then((index) => { answer = index; });
    this.queue.length = 0;
    await this.frames(() => {
      const button = this.queue.shift();
      if (button && answer === null) menu.handle(button);
      return answer !== null;
    });
    close();
    if (answer !== 0) return false;
    // Sí: vuelve lo que se hubiera apostado.
    this.game.quit();
    this.drawAmounts();
    return true;
  }

  /** Sin fichas se acaba la partida. */
  private async outOfCoins(): Promise<void> {
    const close = this.notice(tr('gString_OutOfCoins'));
    await this.nextButton(['a', 'b', 'up', 'down', 'left', 'right']);
    close();
  }

  /** Un aviso en su ventana, abajo; devuelve cómo quitarlo. */
  private notice(value: string): () => void {
    const { scene } = this.host;
    const parts = [new GbaWindow(scene, NOTICE, { depth: MESSAGE }), new GbaText(scene, NOTICE.left * 8 + 1, NOTICE.top * 8 + 2, value, { colors: TEXT_COLORS.dark, lineSpacing: 1 }).setDepth(MESSAGE + 1).setScrollFactor(0)];
    for (const part of parts) this.layer.keep(part);
    return () => { for (const part of parts) part.setVisible(false); };
  }

  /** Fotogramas hasta que se cumpla: giran los rodillos, se mueven los de los lados y parpadea lo ganado. */
  private frames(until: (age: number) => boolean): Promise<void> {
    return everyFrame(this.host.scene, (age) => {
      this.turnReels();
      this.animate();
      return until(age + 1);
    }).done;
  }

  /** Espera a uno de esos botones. */
  private async nextButton(accept: readonly PadButton[]): Promise<PadButton> {
    // Lo pulsado antes no cuenta.
    this.queue.length = 0;
    let found: PadButton | undefined;
    await this.frames(() => {
      const button = this.queue.shift();
      if (button && accept.includes(button)) found = button;
      return found !== undefined;
    });
    return found as PadButton;
  }

  /** Task_SpinReels: un fotograma de los rodillos. */
  private turnReels(): void {
    const length = this.game.rules.reels[0]?.length ?? 1;
    for (const reel of this.reels) {
      if (!reel.spinning) continue;
      // Avanza un tercio de casilla, salvo que esté justo en la que tiene que pararse; al completarla, pasa a la anterior de la tira.
      if (reel.step !== 0 || reel.at !== reel.stop) {
        reel.step = (reel.step + 1) % STEPS;
        if (reel.step === 0) reel.at = (reel.at - 1 + length) % length;
      }
      // Encajado en su sitio: se para.
      if (reel.step === 0 && reel.at === reel.stop) {
        reel.spinning = false;
        reel.stop = null;
      }
    }
    this.drawReels();
  }

  /** Coloca los símbolos de los tres rodillos. */
  private drawReels(): void {
    this.reels.forEach((reel, index) => this.symbols[index]?.forEach((image, row) => {
      // Más abajo cuanto más ha entrado la casilla, y encogido según por dónde va del cristal.
      const y = REEL.y + row * REEL.rows + reel.step * STEP;
      image.setFrame(this.game.symbolAt(index, row - 1, reel.at)).setY(y).setScale(1, symbolSquash(y));
    }));
  }

  /** Un fotograma de los de los lados y del parpadeo. */
  private animate(): void {
    const { frames, each } = MOODS[this.mood.name];
    // Los de los lados: el dibujo que toca según lo que llevan así.
    const frame = frames[Math.floor(this.mood.age++ / each) % frames.length] ?? 0;
    for (const mascot of this.mascots) mascot.setFrame(frame);
    if (!this.flash) return;
    const { lines, age } = this.flash;
    this.flash.age++;
    // Las luces cambian cada nueve fotogramas; las líneas laten entre su color y la mitad de oscuras.
    const light = sine((Math.floor(age / 9) * 32) % 128) >> 7;
    this.lights.forEach((image, i) => image.setVisible(i === light));
    const dark = (sine(((age + 1) * 8) % 128) >> 5) / 16;
    this.lines.forEach(({ lit, shade }, i) => {
      if (!lines.includes(i)) return;
      lit.setVisible(true);
      shade.setVisible(true).setAlpha(dark);
    });
  }

  /** Enciende las líneas a las que llega la apuesta. */
  private lightLines(): void {
    this.lines.forEach(({ lit }, i) => lit.setVisible(this.game.bet >= (this.game.rules.lines[i]?.minBet ?? Infinity)));
  }

  /** Deja pulsados los primeros botones. */
  private pressButtons(count: number): void {
    this.buttons.forEach((button, i) => button.setVisible(i < count));
  }

  /** Las fichas y el premio, con sus cuatro cifras. */
  private drawAmounts(): void {
    for (const [images, amount] of [[this.digits.coins, this.game.coins], [this.digits.payout, this.game.payout]] as const) {
      // Siempre cuatro cifras, con ceros delante.
      const text = String(amount).padStart(DIGITS.count, '0');
      images.forEach((image, i) => image.setFrame(Number(text[i])));
    }
  }

  /** Cambia lo que hacen los de los lados. */
  private setMood(name: keyof typeof MOODS): void {
    this.mood = { name, age: 0 };
  }

  /** Desde negro, o hacia él. */
  private fade(open: boolean): Promise<void> {
    return this.frames((age) => {
      this.curtain.setAlpha(open ? 1 - age / TIME.curtain : age / TIME.curtain);
      return age >= TIME.curtain;
    });
  }

  /** Un sonido de la partida. */
  private sound(id: 'bet' | 'stop' | 'coin' | 'select' | 'open'): void {
    const sound = id === 'open' ? 'se_win_open' : this.view.sounds[id];
    if (sound) this.host.audio()?.playSound(sound);
  }

  /** Una sintonía, hasta que acaba. */
  private async fanfare(id: 'jackpot' | 'win'): Promise<void> {
    const sound = this.view.sounds[id];
    if (sound) await this.host.audio()?.playFanfare(sound)?.catch(() => undefined);
  }
}

/** Juega a la tragaperras de líneas hasta que el jugador se levanta. */
export const playLineSlots = async (host: GameCornerHost, game: LineSlotsGame, view: GameCornerView): Promise<void> => {
  const { scene } = host;
  // Los dibujos se cargan la primera vez que alguien se sienta.
  await host.loadOnce(() => {
    const path = (name: string): string => `${host.assetsBase}line_slots/${name}.png`;
    for (const name of IMAGES) if (!scene.textures.exists(`line_slots:${name}`)) scene.load.image(`line_slots:${name}`, path(name));
    for (const [name, [frameWidth, frameHeight]] of Object.entries(SHEETS)) if (!scene.textures.exists(`line_slots:${name}`)) scene.load.spritesheet(`line_slots:${name}`, path(name), { frameWidth, frameHeight });
  });
  // R apuesta el máximo: aquí no abre la ayuda.
  const leaveHelp = enterHelp(scene, { owns: (button) => button === 'r' });
  const screen = new LineSlots(host, game, view);
  try {
    await screen.play();
  } finally {
    leaveHelp();
    screen.destroy();
  }
};
