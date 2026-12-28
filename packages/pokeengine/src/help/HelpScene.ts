import Phaser from 'phaser';
import { helpMapPlace, pokedexSummary, text as tr, type BattleCatalog, type GameApplication, type GameConfig, type HelpData, type HelpPlace, type HelpState } from '@pokejs/core';
import { REGISTRY_KEYS, SCENE_KEYS, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { GbaText, TEXT_COLORS, type GbaTextStyle } from '../gba/GbaText';
import { HeldRepeat } from '../input/HeldRepeat';
import { isActionHeld } from '../input/KeyMap';
import type { PadButton, VirtualPad } from '../input/VirtualPad';
import { everyFrame } from '../menus/screenFx';
import { HELP_ROWS, HelpBook, type HelpTurn } from './HelpBook';

const DATA_KEY = 'help';
/** La paleta de la pantalla (graphics/help_system/bg_tiles.png): el fondo, el de las respuestas, los bordes y las flechas. */
const COLORS = { back: 0x007bc5, answer: 0x006ab4, edge: 0x004a7b, light: 0x10acde, bar: 0x000000, tooltip: 0xffffff, arrow: 0xe60808 } as const;
/** Las barras negras de los lados. */
const SIDE = 8;
/** Dónde empieza lo escrito y cuánto baja cada fila (el alto de la letra y 1). */
const TEXT = { x: 16, y: 24 } as const;
const ROW = 15;
const FIRST_TOPIC = 4;
const FIRST_ENTRY = 21;
/** Las letras: las de 14 de alto. */
const BODY: GbaTextStyle = { font: 'short', colors: TEXT_COLORS.white, lineSpacing: 1 };
const TOOLTIP = { x: 16, y: 112, width: 208, height: 40 } as const;
const ARROWS = { x: 224, up: 24, down: 144 } as const;

/** Lo que recibe la pantalla. */
export interface HelpSceneData {
  readonly config: GameConfig;
  /** Dónde se ha abierto; `undefined`, donde digan los guiones o, si no, el mapa. */
  readonly place: HelpPlace | undefined;
  /** ¿Sale antes el saludo? */
  readonly greet: boolean;
  /** Algo se ha pulsado: para el sonido y para cerrarla. */
  readonly turned: (what: HelpTurn) => void;
}

/** La ayuda que se abre con L o R en cualquier momento (help_system.c), encima de todo y con el juego parado. */
export class HelpScene extends Phaser.Scene {
  private request!: HelpSceneData;
  private book: HelpBook | null = null;
  private page: { destroy(): void }[] = [];

  constructor() {
    super({ key: SCENE_KEYS.help });
  }

  /** Guarda lo que se pide. */
  init(data: HelpSceneData): void {
    this.request = data;
    this.book = null;
    this.page = [];
  }

  /** Los temas y las preguntas del juego. */
  preload(): void {
    this.load.setBaseURL(this.registry.get(REGISTRY_KEYS.assetsBaseUrl) as string);
    if (!this.cache.json.exists(DATA_KEY)) this.load.json(DATA_KEY, '../data/help.json');
  }

  /** Dibuja el fondo y la primera página. */
  create(): void {
    this.cameras.main.roundPixels = true;
    // El ratón tampoco llega a lo de debajo.
    this.add.zone(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT).setOrigin(0).setInteractive();
    const data = this.cache.json.get(DATA_KEY) as HelpData;
    this.book = new HelpBook(data, this.request.place ?? this.around(data), this.state(), this.request.greet);
    const pad = this.registry.get(REGISTRY_KEYS.pad) as VirtualPad | undefined;
    const repeats = new HeldRepeat((b) => isActionHeld(b) || (pad?.isDown(b) ?? false), (b) => this.press(b));
    everyFrame(this, () => repeats.tick());
    this.draw(this.book);
  }

  /** Un botón. Mientras se carga no hace nada. */
  press(button: PadButton): void {
    const { book } = this;
    if (!book) return;
    const what = book.press(button);
    if (what === 'page' || what === 'move') this.draw(book);
    if (what) this.request.turned(what);
  }

  /** El sitio que han puesto los guiones o, si no, el del mapa. */
  private around(data: HelpData): string | null {
    const { session } = this.registry.get(REGISTRY_KEYS.app) as GameApplication;
    if (session.helpPlace) return session.helpPlace;
    const map = session.currentMap;
    if (!map) return null;
    const indoors = map.data.mapType === 'indoor' || map.data.mapType === 'secret_base';
    return helpMapPlace(data, { mapId: map.id, indoors, surfing: session.player?.data.movementMode === 'surf' }, session.player);
  }

  /** Lo que miran las condiciones de las preguntas. */
  private state(): HelpState {
    const { player } = (this.registry.get(REGISTRY_KEYS.app) as GameApplication).session;
    const catalog = this.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog;
    return { player, caught: player ? pokedexSummary(player, catalog.species.values(), this.request.config.regionalDexSize ?? 0).regional.caught : 0 };
  }

  /** Un texto de la ayuda, con el nombre del jugador y el de quien sale en ella. */
  private say(key: string): string {
    const { player } = (this.registry.get(REGISTRY_KEYS.app) as GameApplication).session;
    const flag = this.request.config.help?.someoneFlag;
    const known = flag !== undefined && (player?.hasFlag(flag) ?? false);
    return tr(key, { PLAYER: player?.data.name ?? '', STR_VAR_1: tr(known ? 'help.someone.known' : 'help.someone') });
  }

  /** Dibuja la página en la que está. */
  private draw(book: HelpBook): void {
    for (const o of this.page) o.destroy();
    this.page = [];
    const answer = book.page === 'answer';
    this.backdrop(answer);
    this.write(tr('help.title'), 14, 2);
    this.write(tr(`help.controls.${book.page}`), 228, 2, { font: 'small', colors: TEXT_COLORS.white, align: 'right' }).setOrigin(1, 0);
    if (book.page === 'greeting') this.write(this.say('help.greeting'), TEXT.x, TEXT.y);
    else if (book.page === 'topics') this.drawTopics(book);
    else if (book.page === 'entries') this.drawEntries(book);
    else {
      const key = `help.${book.topic?.id ?? ''}.${book.entry ?? ''}`;
      this.write(this.say(key), TEXT.x, TEXT.y);
      this.write(this.say(`${key}.answer`), TEXT.x, TEXT.y * 2);
    }
  }

  /** Los temas, con lo que es cada uno debajo. */
  private drawTopics(book: HelpBook): void {
    const id = book.topic ? `help.${book.topic.id}` : 'help.exit';
    this.rows([...book.topics.map((t) => `help.${t.id}`), 'help.exit'], FIRST_TOPIC, book.index.index);
    const { x, y, width, height } = TOOLTIP;
    this.keep(this.add.rectangle(x, y, width, height, COLORS.tooltip).setOrigin(0));
    this.write(this.say(`${id}.about`), x + 2, y + 6, { ...BODY, colors: TEXT_COLORS.dark });
  }

  /** Las preguntas del tema que caben, y las flechas si hay más. */
  private drawEntries(book: HelpBook): void {
    const topic = `help.${book.topic?.id ?? ''}`;
    const { scroll, row, above, below } = book.list;
    this.write(this.say(topic), TEXT.x, TEXT.y);
    this.rows([...book.entries.map((e) => `${topic}.${e}`), 'help.cancel'].slice(scroll, scroll + HELP_ROWS), FIRST_ENTRY, row);
    if (above) this.arrow(ARROWS.up, false);
    if (below) this.arrow(ARROWS.down, true);
  }

  /** Una lista con su cursor. */
  private rows(keys: readonly string[], top: number, cursor: number): void {
    keys.forEach((key, i) => this.write(this.say(key), TEXT.x + 8, TEXT.y + top + i * ROW));
    this.write(tr('gText_SelectorArrow3'), TEXT.x, TEXT.y + top + cursor * ROW);
  }

  /** El fondo con sus bordes: el de las respuestas es más oscuro. */
  private backdrop(answer: boolean): void {
    const g = this.keep(this.add.graphics());
    const width = SCREEN_WIDTH - SIDE * 2;
    const band = (y: number, height: number, color: number): void => void g.fillStyle(color).fillRect(SIDE, y, width, height);
    g.fillStyle(COLORS.bar).fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    band(0, SCREEN_HEIGHT, COLORS.back);
    if (answer) band(19, SCREEN_HEIGHT - 19, COLORS.answer);
    band(16, 2, COLORS.edge);
    band(18, 1, COLORS.light);
    if (!answer) band(157, 1, COLORS.answer);
    band(158, 2, COLORS.edge);
  }

  /** Una flecha de que hay más: ocho filas de más ancha a más estrecha, o al revés. */
  private arrow(y: number, down: boolean): void {
    const g = this.keep(this.add.graphics()).fillStyle(COLORS.arrow);
    for (let i = 0; i < 4; i++) g.fillRect(ARROWS.x + i, y + (down ? i * 2 : 6 - i * 2), 8 - i * 2, 2);
  }

  /** Escribe algo. */
  private write(value: string, x: number, y: number, style: GbaTextStyle = BODY): GbaText {
    return this.keep(new GbaText(this, x, y, value, style));
  }

  /** Lo apunta para quitarlo al cambiar de página. */
  private keep<T extends { destroy(): void }>(o: T): T {
    this.page.push(o);
    return o;
  }
}
