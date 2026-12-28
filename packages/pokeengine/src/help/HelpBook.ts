import { helpEntries, helpTopics, type HelpData, type HelpState, type HelpTopic } from '@pokejs/core';
import type { PadButton } from '../input/VirtualPad';
import { ListCursor } from '../menus/ListCursor';

/** Cuántas preguntas caben. */
export const HELP_ROWS = 7;

/** Lo que pasa al pulsar un botón: se cierra, se pasa a otra página, se mueve el cursor o nada. */
export type HelpTurn = 'close' | 'page' | 'move' | null;

/** Las páginas de la ayuda y qué hace en ellas cada botón (RunHelpMenuSubroutine de help_system.c): el saludo, los temas, las preguntas de uno y su respuesta. */
export class HelpBook {
  page: 'greeting' | 'topics' | 'entries' | 'answer';
  readonly topics: readonly HelpTopic[];
  /** El cursor de los temas; detrás del último, SALIR. */
  readonly index: ListCursor;
  /** Las preguntas del tema elegido. */
  entries: readonly string[] = [];
  /** El cursor de las preguntas; detrás de la última, VOLVER. */
  list = new ListCursor(1, HELP_ROWS);

  /**
   * @param place Dónde se ha abierto; `null` si no hay nada para ese sitio.
   * @param greet Empieza por el saludo (la primera vez).
   */
  constructor(private readonly data: HelpData, private readonly place: string | null, private readonly state: HelpState, greet: boolean) {
    this.page = greet ? 'greeting' : 'topics';
    this.topics = helpTopics(data, place);
    this.index = new ListCursor(this.topics.length + 1, this.topics.length + 1);
  }

  /** El tema en el que está el cursor; `null`, en SALIR. */
  get topic(): HelpTopic | null {
    return this.topics[this.index.index] ?? null;
  }

  /** La pregunta en la que está el cursor; `null`, en VOLVER. */
  get entry(): string | null {
    return this.entries[this.list.index] ?? null;
  }

  /** Un botón. */
  press(button: PadButton): HelpTurn {
    if (this.page === 'greeting') return button === 'a' ? this.turn('topics') : null;
    if (button === 'l' || button === 'r') return 'close';
    if (this.page === 'answer') return button === 'a' || button === 'b' ? this.turn('entries') : null;
    const topics = this.page === 'topics';
    if (button === 'a') return topics ? this.openTopic() : this.turn(this.entry === null ? 'topics' : 'answer');
    if (button === 'b') return topics ? 'close' : this.turn('topics');
    const cursor = topics ? this.index : this.list;
    if (button === 'up' || button === 'down') return cursor.move(button === 'down') ? 'move' : null;
    if (button === 'left' || button === 'right') return cursor.page(button === 'right') ? 'move' : null;
    return null;
  }

  /** Abre el tema elegido, o cierra la ayuda en SALIR. */
  private openTopic(): HelpTurn {
    const { topic, place } = this;
    if (!topic || place === null) return 'close';
    this.entries = helpEntries(this.data, place, topic, this.state);
    this.list = new ListCursor(this.entries.length + 1, HELP_ROWS);
    return this.turn('entries');
  }

  /** Pasa a esa página. */
  private turn(page: HelpBook['page']): 'page' {
    this.page = page;
    return 'page';
  }
}
