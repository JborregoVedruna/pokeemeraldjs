import { text as tr, type RadioSegment, type RadioTuning } from '@pokejs/core';
import { wrapText } from '../gba/GbaFonts';
import { TEXT_COLORS } from '../gba/GbaText';
import { Layer, runFrames } from './frameScreen';
import { RadioReel } from './radioReel';
import { MENU_DEPTH, frame, type MenuContext } from './ui';

/** El fondo y las cajas del dial, del programa y de lo que se oye, en píxeles. */
const BACK = 0x5a8bd5;
const DIAL = { x: 0, y: 16, width: 240, height: 48 } as const;
const SHOW = { x: 0, y: 64, width: 240, height: 48 } as const;
const SPEECH = { x: 0, y: 112, width: 240, height: 48 } as const;
/** La escala del dial: dónde empieza, lo que ocupa y a qué altura va; cada cuántas marcas hay una larga. */
const SCALE = { x: 20, width: 200, y: 48, long: 4 } as const;
const COLOR = { mark: 0x606060, needle: 0xe03030 } as const;
const ROW = 16;
/** Lo que cabe en un renglón. */
const LINE_WIDTH = 224;
/** Cada marca del dial es medio punto. */
const HALF = 2;

/** La radio dibujada. */
class RadioView {
  private readonly layer: Layer;
  private readonly needle: Phaser.GameObjects.Rectangle;
  private readonly number: ReturnType<Layer['text']>;
  private readonly title: ReturnType<Layer['text']>;
  private readonly host: ReturnType<Layer['text']>;
  private readonly rows: readonly ReturnType<Layer['text']>[];

  constructor(ctx: MenuContext, private readonly length: number) {
    const { scene } = ctx;
    const layer = (this.layer = new Layer(scene, 'radio', MENU_DEPTH + 3));
    // El fondo liso y las tres cajas, con el marco elegido en OPCIONES.
    layer.keep(scene.add.rectangle(0, 0, 240, 160, BACK).setOrigin(0).setDepth(MENU_DEPTH).setScrollFactor(0));
    for (const { x, y, width, height } of [DIAL, SHOW, SPEECH]) layer.keep(frame(scene, x, y, width, height, MENU_DEPTH + 1));
    layer.text(tr('radio.title'), 8, 0, { colors: TEXT_COLORS.white });
    // Las marcas del dial, una larga cada cuatro.
    for (let i = 0; i <= length; i++) {
      const tall = i % SCALE.long === 0 ? 8 : 4;
      layer.keep(scene.add.rectangle(this.at(i), SCALE.y - tall, 1, tall, COLOR.mark).setOrigin(0).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
    }
    this.needle = layer.keep(scene.add.rectangle(0, SCALE.y - 12, 2, 16, COLOR.needle).setOrigin(0).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
    this.number = layer.text('', 104, DIAL.y + 4, {});
    this.title = layer.text('', 8, SHOW.y + 8, {});
    this.host = layer.text('', 8, SHOW.y + 24, { font: 'narrow' });
    // Los renglones se recortan con la caja al subir.
    this.rows = [0, 1].map(() => layer.text('', 8, SPEECH.y + 8, {}));
  }

  /** Dónde va una marca del dial. */
  private at(position: number): number {
    return SCALE.x + Math.round((position * SCALE.width) / Math.max(1, this.length));
  }

  /** Lleva la aguja a su sitio. */
  point(position: number): void {
    this.needle.setX(this.at(position));
    this.number.setText((position / HALF).toFixed(1));
  }

  /** El programa que se oye, o lo que se dice sin él. */
  announce(title: string, host: string): void {
    this.title.setText(title);
    this.host.setText(host);
  }

  /** Los renglones, subidos `offset` píxeles; el que se sale de la caja no se ve. */
  speak(rows: readonly string[], offset: number): void {
    this.rows.forEach((row, i) => {
      const y = i * ROW - offset;
      row.setText(rows[i] ?? '').setY(SPEECH.y + 8 + y).setVisible(y > -ROW / 2);
    });
  }

  /** Lo quita todo. */
  destroy(): void {
    this.layer.destroy();
  }
}

/** Lo que se está oyendo: pide los programas y los va pasando. */
class Listener {
  tuning: RadioTuning | null = null;
  segment: RadioSegment | null = null;
  reel: RadioReel | null = null;
  /** Lo que haya fallado al pedir algo. */
  failure: unknown = null;
  /** Cuántas veces se ha movido la aguja: lo pedido antes ya no vale. */
  private turn = 0;
  private asking = false;

  constructor(private readonly ctx: MenuContext) {}

  /** Pide algo sin parar la pantalla. */
  private ask(what: () => Promise<void>): void {
    this.asking = true;
    what().catch((error: unknown) => {
      this.failure = error;
    }).finally(() => {
      this.asking = false;
    });
  }

  /** Mueve la aguja. Si se sigue cogiendo la misma emisora, su programa sigue. */
  tune(position: number): void {
    const turn = ++this.turn;
    const { radio } = this.ctx.app;
    this.ask(async () => {
      const tuning = await radio.tune(position);
      if (turn !== this.turn) return;
      const same = tuning !== null && tuning.station === this.tuning?.station;
      this.tuning = tuning;
      if (same) return;
      this.segment = null;
      this.reel = null;
      if (tuning) await this.load(tuning.station, turn);
      else radio.silence();
    });
  }

  /** Trae lo siguiente de una emisora. */
  private async load(station: string, turn: number): Promise<void> {
    const segment = await this.ctx.app.radio.next(station);
    if (turn !== this.turn) return;
    this.segment = segment;
    // El ruido se mira al salir cada renglón: la aguja se puede haber movido.
    this.reel = segment && new RadioReel(
      segment, (value) => wrapText('normal', value, LINE_WIDTH).split('\n'),
      (line) => (this.tuning?.signal === 'weak' ? this.ctx.app.radio.noise(line) : line),
    );
  }

  /** Un fotograma de programa. */
  tick(): void {
    if (this.asking || !this.reel || !this.tuning) return;
    const { heard, jingle, over } = this.reel.tick();
    const { radio } = this.ctx.app;
    if (heard) radio.heard(heard);
    if (jingle) this.ask(() => radio.jingle());
    if (over) {
      const { station } = this.tuning;
      this.ask(() => this.load(station, this.turn));
    }
  }
}

/** La radio (radio_app de pokegear): la aguja se mueve con izquierda y derecha, y B la guarda con la música puesta. */
export const runRadio = async (ctx: MenuContext): Promise<void> => {
  const { radio } = ctx.app;
  const length = await radio.length();
  const view = new RadioView(ctx, length);
  const listener = new Listener(ctx);
  let { position } = radio;
  view.point(position);
  // La del mapa se calla al encenderla.
  radio.silence();
  listener.tune(position);
  try {
    await runFrames(ctx, (b) => {
      if (listener.failure) throw listener.failure;
      if (b.new('b')) return true;
      for (const [button, step] of [['left', -1], ['right', 1]] as const) {
        const next = position + step;
        if (!b.repeat(button, 20, 4) || next < 0 || next > length) continue;
        position = next;
        view.point(position);
        ctx.sound('select');
        listener.tune(position);
      }
      listener.tick();
      const { segment, reel, tuning } = listener;
      view.announce(segment?.title ?? (tuning ? '' : tr('radio.nothing')), segment?.host ?? '');
      view.speak(reel?.rows ?? [], reel?.offset ?? 0);
      return undefined;
    });
  } finally {
    view.destroy();
    await radio.close();
  }
  ctx.sound('select');
};
