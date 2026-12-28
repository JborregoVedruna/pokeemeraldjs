import type Phaser from 'phaser';
import { availableLessons, styledPages, text as tr, withDemoBag, type Lesson, type LessonsConfig, type StyledPage } from '@pokejs/core';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { ScrollArrow } from '../gba/ScrollArrow';
import { TextPrinter } from '../gba/TextPrinter';
import { runDemoBag } from './BagScreen';
import { Layer, runFrames } from './frameScreen';
import { ListCursor } from './ListCursor';
import { BLACK, Curtain } from './screenFx';
import { MENU_DEPTH, type MenuContext } from './ui';

/** Lo que exporta `lessons`: qué casillas del trozo de mapa son de hierba alta (`1`), fila a fila. */
interface LessonsData { readonly grass: readonly string[] }

const DATA_KEY = 'lessons:data';
/** Las capas, de atrás adelante: el mapa (BG3), la nieve y el cartel (BG2), la hierba que queda detrás del presentador, él, la hierba, la lista (BG0), el televisor (BG1) y los textos. */
const MAP = MENU_DEPTH + 40;
const [SCREEN, BEHIND, HOST, GRASS, LIST, FRAME, TEXT] = [MAP + 1, MAP + 2, MAP + 3, MAP + 4, MAP + 5, MAP + 6, MAP + 7] as const;

/** La lista (sWindowTemplates[1] y sListMenuTemplate): si no hay más filas de las que caben, empieza media fila más abajo. */
const ROWS = { x: 40, y: 14, few: 22, height: 14, shown: 6 };
const ARROWS = { x: 120, up: 12, down: 100 };
/** Detrás de la lista se oscurece (WIN0 y BLDY 5/16). */
const SHADE = { x: 28, y: 12, width: 184, height: 88, alpha: 5 / 16 };
/** La nieve: casillas de 8 (TeachyTvBg2AnimController). */
const SNOW = { x: 16, y: 8, columns: 26, rows: 12 };
/** Dónde está el trozo de mapa antes y después de que el presentador se meta en la hierba. */
const FIELD = { x: 16, y: -40 };
const DEEP = { x: FIELD.x - 48, y: FIELD.y + 48 };
/** El presentador: a qué altura anda, de dónde sale y dónde se para. */
const STAGE = { y: 56, from: 8, to: 120 };
/** El cuadro de texto y el cartel del final. */
const MESSAGE = { x: 16, y: 121 };
const END = { x: 160, y: 80 };
/** Cuántos fotogramas duran la nieve, el cartel, la espera de después y el cartel del final. */
const TIME = { snow: 64, title: 134, pause: 35, end: 127, stretch: 48 };

/** Los fotogramas del presentador (sAnimTable_Standard), ocho cada uno; hacia la derecha, los de la izquierda del revés. */
const POSES = { down: { frames: [0] }, right: { frames: [2], flip: true }, walk_up: { frames: [5, 1, 6, 1] }, walk_left: { frames: [7, 2, 8, 2] }, walk_right: { frames: [7, 2, 8, 2], flip: true } } as const satisfies Record<string, { readonly frames: readonly number[]; readonly flip?: boolean }>;
/** La hierba al pisarla (gFieldEffectObjectTemplate_TallGrass): diez fotogramas cada dibujo; al acabar se queda como estaba. */
const RUSTLE = { frames: [1, 2, 3, 4, 0], each: 10 };

/** Una mata pisada: sus dos mitades, porque al principio la de arriba queda detrás de quien la pisa. */
interface Blade { readonly halves: readonly [Phaser.GameObjects.Image, Phaser.GameObjects.Image]; age: number }

/** El televisor (teachy_tv.c): la nieve, la lista de lecciones y el presentador por su trozo de mapa. */
class Television {
  private readonly layer: Layer;
  private readonly field: Phaser.GameObjects.Image;
  private readonly snow: Phaser.GameObjects.Blitter;
  private readonly title: Phaser.GameObjects.Image;
  private readonly host: Phaser.GameObjects.Image;
  private readonly end: Phaser.GameObjects.Image;
  private readonly message: TextPrinter;
  /** Lo que solo se ve con la lista. */
  private readonly shade: Phaser.GameObjects.Rectangle;
  private readonly hand: GbaText;
  private readonly names: readonly GbaText[];
  private readonly arrows: readonly [ScrollArrow, ScrollArrow];
  private blades: Blade[] = [];
  /** Lo que se mueve la hierba con el mapa en cada fotograma. */
  private drift = { x: 0, y: 0 };
  private pose: keyof typeof POSES = 'down';
  private posed = 0;

  constructor(private readonly ctx: MenuContext, private readonly config: LessonsConfig, private readonly data: LessonsData, private readonly labels: readonly string[], private readonly cursor: ListCursor) {
    const { scene } = ctx;
    this.layer = new Layer(scene, 'lessons', TEXT);
    this.layer.keep(scene.add.rectangle(0, 0, 240, 160, BLACK).setOrigin(0).setScrollFactor(0).setDepth(MAP - 1));
    this.field = this.layer.image('field', FIELD.x, FIELD.y, MAP, 0);
    this.snow = this.layer.keep(scene.add.blitter(SNOW.x, SNOW.y, 'lessons:snow').setDepth(SCREEN).setScrollFactor(0));
    for (let i = 0; i < SNOW.columns * SNOW.rows; i++) this.snow.create((i % SNOW.columns) * 8, Math.floor(i / SNOW.columns) * 8);
    this.title = this.layer.image('title', 0, 0, SCREEN, 0).setVisible(false);
    this.shade = this.layer.keep(scene.add.rectangle(SHADE.x, SHADE.y, SHADE.width, SHADE.height, BLACK, SHADE.alpha).setOrigin(0).setScrollFactor(0).setDepth(LIST - 1));
    this.host = this.layer.image('host', 0, STAGE.y, HOST).setVisible(false);
    this.layer.image('frame', 0, 0, FRAME, 0);
    this.end = this.layer.image('end', END.x, END.y, FRAME, 0).setVisible(false);
    const y = labels.length > ROWS.shown ? ROWS.y : ROWS.few;
    this.names = Array.from({ length: cursor.shown }, (_, i) => this.layer.text('', ROWS.x, y + i * ROWS.height, { colors: TEXT_COLORS.white }, LIST));
    this.hand = this.layer.text(tr('gText_SelectorArrow2'), ROWS.x - 8, y, { colors: TEXT_COLORS.white }, LIST);
    this.arrows = [this.layer.keep(new ScrollArrow(scene, ARROWS.x, ARROWS.up, 'up', TEXT)), this.layer.keep(new ScrollArrow(scene, ARROWS.x, ARROWS.down, 'down', TEXT))];
    this.message = new TextPrinter(this.layer.text('', MESSAGE.x, MESSAGE.y, {}), this.layer.keep(scene.add.image(0, 0, 'gba:down_arrow').setOrigin(0).setDepth(TEXT).setScrollFactor(0)), TEXT_COLORS.whiteLight);
    this.showList(false);
  }

  /** Quita el televisor. */
  destroy(): void {
    this.uproot();
    this.layer.destroy();
  }

  /** La lista, con la nieve detrás. Devuelve la fila elegida; con B, la última (CANCELAR), y con SELECT, si puede cerrar, también. */
  async choose(ready: () => boolean, selectCloses: boolean): Promise<number> {
    this.showList(true);
    const { cursor } = this;
    const row = await runFrames(this.ctx, (b): number | undefined => {
      this.flicker();
      if (!ready()) return undefined;
      if (b.new('b') || (selectCloses && b.new('select'))) return this.labels.length - 1;
      if (b.new('a')) return cursor.index;
      if ((b.repeat('up') && cursor.move(false)) || (b.repeat('down') && cursor.move(true))) {
        this.ctx.sound('select');
        this.drawList();
      }
      return undefined;
    });
    this.ctx.sound('select');
    return row;
  }

  /** Empieza la lección, hasta que toque enseñar algo. Devuelve `false` si se deja con B. */
  open(lesson: Lesson): Promise<boolean> {
    this.showList(false);
    return this.play(this.opening(lesson));
  }

  /** El presentador, donde lo dejó la demostración (TeachyTvSetupPostBattleWindowAndObj). */
  comeBack(lesson: Lesson): void {
    if (lesson.demo.kind === 'battle') this.field.setPosition(DEEP.x, DEEP.y);
    this.snow.setVisible(false);
    this.enter(STAGE.to, 'down');
    this.sprout(STAGE.to, true);
  }

  /** Acaba la lección, hasta el cartel del final; con B, antes. */
  close(lesson: Lesson): Promise<boolean> {
    return this.play(this.closing(lesson));
  }

  /** Se acabó la lección (TTVcmd_End): vuelve la nieve y, con ella, la lista. */
  async rest(): Promise<void> {
    this.uproot();
    this.message.clear();
    for (const o of [this.host, this.title, this.end]) o.setVisible(false);
    this.snow.setVisible(true);
    this.ctx.audio?.playMusic(this.config.music.list);
    await runFrames(this.ctx, (_, f) => {
      this.flicker();
      return f + 1 >= TIME.snow ? true : undefined;
    });
    this.field.setPosition(FIELD.x, FIELD.y);
  }

  /** Va dando los pasos de la lección, uno por fotograma, hasta que se acaben o se pulse B. */
  private async play(steps: Generator<void, void, boolean>): Promise<boolean> {
    return runFrames(this.ctx, (b) => {
      if (b.new('b')) return false;
      const { done } = steps.next(b.new('a'));
      this.animate();
      return done ? true : undefined;
    });
  }

  /** La nieve, el cartel, el presentador que entra y saluda y, si hay combate, se mete en la hierba (sBattleScript y las demás). */
  private *opening(lesson: Lesson): Generator<void, void, boolean> {
    for (let i = 0; i < TIME.snow; i++) {
      this.flicker();
      yield;
    }
    this.snow.setVisible(false);
    this.title.setVisible(true);
    this.enter(STAGE.from, 'walk_right');
    this.ctx.audio?.playMusic(this.config.music.lesson);
    for (let i = 0; i < TIME.title; i++) yield;
    this.title.setVisible(false);
    for (let i = 0; i < TIME.pause; i++) yield;
    for (; this.host.x < STAGE.to; this.host.x++) yield;
    this.strike('down');
    yield* this.speak([...styledPages(this.config.greeting), ...styledPages(lesson.before)]);
    if (lesson.demo.kind === 'battle') yield* this.enterGrass();
  }

  /** Lo que dice al volver, cómo se va y el cartel del final. */
  private *closing(lesson: Lesson): Generator<void, void, boolean> {
    yield* this.speak(styledPages(lesson.after));
    this.strike('walk_left');
    this.sprout(this.host.x);
    yield;
    for (; ; this.host.x--) {
      if (this.host.x % 16 === 0) this.sprout(this.host.x - 8);
      if (this.host.x === STAGE.from) break;
      yield;
    }
    this.end.setVisible(true);
    for (let i = 0; i < TIME.end; i++) yield;
  }

  /** Dice algo y espera a que se pulse A. */
  private *speak(pages: readonly StyledPage[]): Generator<void, void, boolean> {
    this.message.start(pages);
    let pressed = yield;
    for (; this.message.active; pressed = yield) this.message.tick(pressed);
    while (!pressed) pressed = yield;
    this.message.clear();
    yield;
  }

  /** Sube y se va a la derecha entre la hierba: el que se mueve es el mapa. */
  private *enterGrass(): Generator<void, void, boolean> {
    this.strike('walk_up');
    this.drift = { x: 0, y: 1 };
    yield;
    for (let i = 1; i <= TIME.stretch; i++) {
      this.field.y++;
      if (i % 16 === 0) this.sprout(this.host.x);
      if (i < TIME.stretch) yield;
    }
    this.strike('walk_right');
    this.drift = { x: -1, y: 0 };
    yield;
    for (let i = 1; i <= TIME.stretch; i++) {
      this.field.x--;
      if (i % 16 === 8) this.sprout(this.host.x + 8);
      if (i < TIME.stretch) yield;
    }
    this.strike('right');
    this.drift = { x: 0, y: 0 };
    yield;
  }

  /** Pone al presentador en su sitio. */
  private enter(x: number, pose: keyof typeof POSES): void {
    this.host.setX(x).setVisible(true);
    this.strike(pose);
  }

  /** Cambia de postura. */
  private strike(pose: keyof typeof POSES): void {
    this.pose = pose;
    this.posed = 0;
    this.host.setFrame(POSES[pose].frames[0]).setFlipX('flip' in POSES[pose]);
  }

  /** Un fotograma del presentador y de la hierba. */
  private animate(): void {
    const { frames } = POSES[this.pose];
    this.host.setFrame(frames[Math.floor(this.posed++ / 8) % frames.length] ?? 0);
    this.blades = this.blades.filter((blade) => this.sway(blade));
  }

  /** Un fotograma de una mata. Devuelve `false` cuando ya se ha quedado atrás. */
  private sway(blade: Blade): boolean {
    const { halves } = blade;
    const step = Math.floor(blade.age++ / RUSTLE.each);
    for (const half of halves) half.setFrame(RUSTLE.frames[Math.min(step, RUSTLE.frames.length - 1)] ?? 0).setPosition(half.x + this.drift.x, half.y + this.drift.y);
    halves[0].setDepth(step === 0 ? BEHIND : GRASS);
    const [dx, dy] = [halves[0].x - this.host.x, halves[0].y - this.host.y];
    if (step < RUSTLE.frames.length || (Math.abs(dx) < 16 && dy > -16 && dy < 24)) return true;
    for (const half of halves) half.destroy();
    return false;
  }

  /** Si lo que pisa en `x` es hierba alta, la mueve (TeachyTvGrassAnimationMain). `still`: ya se ha acabado de mover. */
  private sprout(x: number, still = false): void {
    const { y } = this.host;
    if (x < 16 || this.data.grass[(y - this.field.y) >> 4]?.[(x - this.field.x) >> 4] !== '1') return;
    const half = (top: number): Phaser.GameObjects.Image => this.ctx.scene.add.image(x, y + 8, 'lessons:grass', RUSTLE.frames[0]).setCrop(0, top, 16, 8).setDepth(GRASS).setScrollFactor(0);
    this.blades.push({ halves: [half(0), half(8)], age: still ? RUSTLE.each * (RUSTLE.frames.length - 1) : 0 });
  }

  /** Quita toda la hierba. */
  private uproot(): void {
    for (const blade of this.blades.splice(0)) for (const half of blade.halves) half.destroy();
    this.drift = { x: 0, y: 0 };
  }

  /** La nieve: cada casilla se da la vuelta como quiere. */
  private flicker(): void {
    for (const bob of this.snow.children.list) bob.setFlip(Math.random() < 0.5, Math.random() < 0.5);
  }

  /** Pone o quita la lista. */
  private showList(visible: boolean): void {
    for (const o of [this.shade, this.hand, ...this.names]) o.setVisible(visible);
    if (visible) this.drawList();
    else for (const arrow of this.arrows) arrow.setVisible(false);
  }

  /** Dibuja las filas que se ven y el cursor. */
  private drawList(): void {
    const { cursor } = this;
    this.names.forEach((name, i) => name.setText(this.labels[cursor.scroll + i] ?? ''));
    this.hand.setY((this.names[cursor.row] ?? this.hand).y);
    this.arrows[0].setVisible(cursor.above);
    this.arrows[1].setVisible(cursor.below);
  }
}

/** Carga los dibujos y el mapa de hierba. */
const load = async (ctx: MenuContext): Promise<LessonsData> => {
  const { scene } = ctx;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/lessons.json'));
    for (const name of ['frame', 'title', 'snow', 'end', 'field']) if (!scene.textures.exists(`lessons:${name}`)) scene.load.image(`lessons:${name}`, ctx.asset(`lessons/${name}.png`));
    for (const [name, frameHeight] of [['host', 32], ['grass', 16]] as const) if (!scene.textures.exists(`lessons:${name}`)) scene.load.spritesheet(`lessons:${name}`, ctx.asset(`lessons/${name}.png`), { frameWidth: 16, frameHeight });
  });
  return scene.cache.json.get(DATA_KEY) as LessonsData;
};

/**
 * El Poké Tele (teachy_tv.c): una lista de lecciones; en cada una, el presentador entra, cuenta algo, lo enseña —un combate o la mochila en
 * sus manos— y se despide. Con B se deja en cualquier momento.
 * @param registered Se ha abierto con SELECT desde el mapa: SELECT también lo apaga.
 */
export const runLessons = async (ctx: MenuContext, registered = false): Promise<void> => {
  const config = (await ctx.app.queries.gameConfig()).lessons;
  const { session } = ctx.app;
  if (!config || !session.player) return;
  const data = await load(ctx);
  const lessons = availableLessons(session.player, config);
  const labels = [...lessons.map((lesson) => tr(lesson.title)), tr(config.cancel)];
  const cursor = new ListCursor(labels.length, ROWS.shown);
  const turnOn = (): Television => new Television(ctx, config, data, labels, cursor);

  let curtain = new Curtain(ctx, true);
  let tv = turnOn();
  let open = false;
  /** Se abre el telón. */
  const reveal = async (): Promise<void> => {
    await curtain.open();
    open = true;
  };
  /** El televisor se apaga detrás del telón mientras se ve otra cosa. */
  const hide = (): void => {
    tv.destroy();
    open = false;
  };
  /** Enseña lo de esa lección. Devuelve si se ha visto entero. */
  const show = async ({ demo }: Lesson): Promise<boolean> => {
    if (demo.kind === 'battle') {
      return ctx.inWorld(async () => (await ctx.app.scripts.demoBattle?.(demo.battle)) ?? false, () => {
        curtain = new Curtain(ctx, true);
        hide();
      });
    }
    curtain = new Curtain(ctx);
    await curtain.close();
    hide();
    curtain.back();
    const own = session.player;
    try {
      session.player = own && withDemoBag(own, demo.bag);
      return await ctx.demo({ ...demo.script, stoppable: true }, runDemoBag);
    } finally {
      session.player = own;
      curtain.front();
    }
  };

  const leaveHelp = ctx.help(registered ? undefined : 'bag');
  ctx.audio?.playMusic(config.music.list);
  void reveal();
  try {
    for (;;) {
      const lesson = lessons[await tv.choose(() => open, registered)];
      if (!lesson) break;
      if (await tv.open(lesson)) {
        const seen = await show(lesson);
        tv = turnOn();
        if (!seen) {
          ctx.audio?.playMusic(config.music.list);
          void reveal();
          continue;
        }
        if (lesson.demo.kind === 'battle') ctx.audio?.playMusic(config.music.lesson);
        tv.comeBack(lesson);
        await reveal();
        await tv.close(lesson);
      }
      await tv.rest();
    }
    curtain = new Curtain(ctx);
    await curtain.close();
    ctx.app.scripts.playMapMusic();
  } finally {
    leaveHelp();
    tv.destroy();
    curtain.destroy();
  }
};
