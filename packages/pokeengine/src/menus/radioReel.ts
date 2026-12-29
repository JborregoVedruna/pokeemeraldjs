import type { RadioSegment, RadioSpeech } from '@pokejs/core';

/** Fotogramas que se deja leer cada renglón, y los que tarda en subir (`RadioShow_DelayAndScrollLine`: 8 de 2 píxeles). */
export const READ_FRAMES = 90;
export const SCROLL_FRAMES = 8;
const STEP = 2;
/** Lo que espera la pantalla vacía entre un programa y lo siguiente. */
const PAUSE_FRAMES = 15;

/** Un renglón, con lo que se oye al llegar a él. */
interface Line {
  readonly text: string;
  readonly speech: RadioSpeech | null;
  /** Empieza la despedida. */
  readonly jingle: boolean;
}

/** Lo que pasa en un fotograma. */
export interface ReelEvents {
  readonly heard?: RadioSpeech;
  readonly jingle?: boolean;
  /** Se ha acabado: hace falta lo siguiente. */
  readonly over?: boolean;
}

/** El texto de la radio: dos renglones que van subiendo. No sabe dibujar, solo dice qué se ve. */
export class RadioReel {
  /** Los renglones a la vista y lo que han subido, en píxeles. */
  rows: readonly string[] = [];
  offset = 0;
  private readonly lines: readonly Line[];
  /** El renglón desde el que se repite, si no se acaba nunca. */
  private readonly loop: number | null;
  private index = 0;
  private wait = 0;
  private scroll = 0;
  private leaving = false;

  /** `wrap`: parte un texto en renglones; `noise`: lo que le pasa a cada uno al recibirse. */
  constructor(segment: RadioSegment, wrap: (text: string) => readonly string[], private readonly noise: (line: string) => string) {
    const lines: Line[] = [];
    let loop: number | null = null;
    segment.speech.forEach((speech, i) => {
      if (i === segment.loop) loop = lines.length;
      // Lo que se dice cuenta como oído al salir su primer renglón.
      wrap(speech.text).forEach((text, n) => lines.push({ text, speech: n === 0 ? speech : null, jingle: false }));
    });
    if (segment.closing !== null) wrap(segment.closing).forEach((text, n) => lines.push({ text, speech: null, jingle: n === 0 }));
    this.lines = lines;
    this.loop = loop;
  }

  /** Un fotograma. */
  tick(): ReelEvents {
    // Un programa sin palabras solo tiene música.
    if (this.lines.length === 0) return {};
    if (this.wait > 0) {
      this.wait--;
      return {};
    }
    if (this.leaving) return this.leave();
    if (this.index >= this.lines.length) {
      if (this.loop === null) {
        this.leaving = true;
        return {};
      }
      this.index = this.loop;
    }
    // Con los dos renglones ocupados, antes de escribir el siguiente suben.
    if (this.rows.length === 2) {
      this.scroll++;
      this.offset = this.scroll * STEP;
      if (this.scroll < SCROLL_FRAMES) return {};
      this.rows = this.rows.slice(1);
      this.scroll = 0;
      this.offset = 0;
    }
    return this.write();
  }

  /** Escribe el siguiente renglón y lo deja leer. */
  private write(): ReelEvents {
    const line = this.lines[this.index++] as Line;
    this.rows = [...this.rows, this.noise(line.text)];
    this.wait = READ_FRAMES;
    return { ...(line.speech ? { heard: line.speech } : {}), ...(line.jingle ? { jingle: true } : {}) };
  }

  /** Lo que queda sube hasta irse; tras una pausa, se acaba. */
  private leave(): ReelEvents {
    if (this.rows.length === 0) return { over: true };
    this.scroll++;
    this.offset = this.scroll * STEP;
    if (this.scroll >= SCROLL_FRAMES * 2) {
      this.rows = [];
      this.offset = 0;
      this.wait = PAUSE_FRAMES;
    }
    return {};
  }
}
