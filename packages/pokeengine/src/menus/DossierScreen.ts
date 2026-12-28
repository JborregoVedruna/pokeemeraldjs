import type Phaser from 'phaser';
import { dossierComplete, dossierEntry, dossierPeople, rivalNameOf, styledPages, text as tr } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { ScrollArrow } from '../gba/ScrollArrow';
import { TextPrinter } from '../gba/TextPrinter';
import { Layer, runFrames, type Buttons } from './frameScreen';
import { ListCursor } from './ListCursor';
import { BLACK, ScreenFade } from './screenFx';
import { MENU_DEPTH, type MenuContext } from './ui';

/** Lo que exporta `dossier`: la foto de cada persona y el dibujo de cada una de sus notas. */
interface DossierData { readonly people: Readonly<Record<string, { readonly picture: string; readonly icons: readonly string[] }>> }

const DATA_KEY = 'dossier:data';
const DEPTH = MENU_DEPTH + 40;
/** Capas: el fondo (BG3 y BG2), los textos (BG0), los dibujos de las notas, el aparato (BG1) y la foto. */
const TEXT = DEPTH + 2;
const NOTES = DEPTH + 3;
const FRONT = DEPTH + 5;
const PICTURE = DEPTH + 6;

/** La lista (sUIWindowTemplates y gFameChecker_ListMenuTemplate): cinco nombres de 14 px. */
const LIST = { x: 8, y: 28, rows: 5, rowHeight: 14 };
/** Los seis huecos de las notas (CreateAllFlavorTextIcons): dónde pisa cada dibujo y a qué altura van el «?» y el cursor. */
const slot = (i: number): { x: number; feet: number; unknown: number; cursor: number } => ({ x: 114 + 47 * (i % 3), feet: 47 + 27 * Math.floor(i / 3), unknown: 31 + 27 * Math.floor(i / 3), cursor: 34 + 27 * Math.floor(i / 3) });
/** Los no elegidos se oscurecen (BLDALPHA 7/16). */
const DIM = 0x707070;
/** El recuadro de la nota: cambiando, abierto, por dentro y cerrado (los fotogramas de box.png). */
const Box = { Moving: 0, Open: 1, Inside: 2, Closed: 3 } as const;
const BOX = { x: 112, y: 80, width: 88, textX: 120, textWidth: 84 };
/** Fotogramas de cada paso del recuadro al abrirse y al cerrarse. */
const BOX_STEP = 4;
/** El aparato y la foto entran por la derecha, 10 px por fotograma (Task_EnterPickMode). */
const SLIDE = { distance: 240, speed: 10, frames: 25 };
const PERSON = { x: 148, y: 66 };
const BALL = { x: 226, y: 66 };
/** Cuánto dura cada dibujo del cursor. */
const CURSOR_FRAMES = 15;

/**
 * El Memorín (fame_checker.c): los famosos de los que se ha oído hablar, las seis notas de cada uno —quién lo dijo y dónde— y, con START, su
 * foto. Con todas sus notas, la foto trae un mensaje suyo.
 * @param registered Se ha abierto con SELECT desde el mapa: SELECT también lo cierra.
 */
export const runDossier = async (ctx: MenuContext, registered = false): Promise<void> => {
  const { scene } = ctx;
  const gameConfig = await ctx.app.queries.gameConfig();
  const player = ctx.app.session.player;
  const config = gameConfig.dossier;
  if (!config || !player) return;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/dossier.json'));
  });
  const data = scene.cache.json.get(DATA_KEY) as DossierData;
  const people = dossierPeople(player, config);
  await ctx.load(() => {
    const image = (path: string): void => {
      if (!scene.textures.exists(`dossier:${path}`)) scene.load.image(`dossier:${path}`, ctx.asset(path));
    };
    const sheet = (name: string, frameWidth: number, frameHeight: number): void => {
      if (!scene.textures.exists(`dossier:${name}`)) scene.load.spritesheet(`dossier:${name}`, ctx.asset(`dossier/${name}.png`), { frameWidth, frameHeight });
    };
    for (const name of ['back', 'panel', 'ball', 'unknown']) image(`dossier/${name}.png`);
    sheet('box', 104, 24);
    sheet('cursor', 32, 32);
    for (const id of people) for (const path of [data.people[id]?.picture ?? '', ...(data.people[id]?.icons ?? [])]) if (path) image(path);
  });

  const se = (id: string): void => void ctx.audio?.playSound(id);
  const vars = { PLAYER: player.data.name, RIVAL: rivalNameOf(gameConfig, player.data) };
  const labels = [...people.map((id) => tr(`dossier.${id}.name`)), tr('dossier.cancel')];
  const list = new ListCursor(labels.length, LIST.rows);
  const leaveHelp = ctx.help(registered ? undefined : 'bag');
  const layer = new Layer(scene, 'dossier', TEXT);
  layer.image('dossier/back.png', 0, 0, DEPTH, 0);
  const inner = layer.image('box', BOX.x, BOX.y, DEPTH + 1, 0).setFrame(Box.Inside);
  const box = layer.image('box', BOX.x, BOX.y, FRONT, 0).setFrame(Box.Closed);
  const panel = layer.image('dossier/panel.png', SLIDE.distance, 0, FRONT, 0);
  const names = Array.from({ length: LIST.rows }, (_, i) => layer.text('', LIST.x + 8, LIST.y + i * LIST.rowHeight, {}));
  const hand = layer.text(tr('gText_SelectorArrow2'), LIST.x, LIST.y, {});
  const help = layer.text('', 0, 0, { font: 'small', colors: TEXT_COLORS.white });
  const [place, from] = [0, 10].map((y) => layer.text('', 0, BOX.y + y, { font: 'small' })) as [ReturnType<Layer['text']>, ReturnType<Layer['text']>];
  layer.keep(new GbaWindow(scene, { left: 2, top: 15, width: 26, height: 4 }, { frame: 'dialog', depth: DEPTH + 1 }));
  const message = new TextPrinter(layer.text('', 16, 121, {}), layer.keep(scene.add.image(0, 0, 'gba:down_arrow').setOrigin(0).setDepth(TEXT).setScrollFactor(0)));
  const [up, down] = [layer.keep(new ScrollArrow(scene, 40, 26, 'up', PICTURE)), layer.keep(new ScrollArrow(scene, 40, 100, 'down', PICTURE))];
  const pointer = layer.image('cursor', 0, 0, NOTES + 1).setVisible(false);
  const ball = layer.image('dossier/ball.png', 0, BALL.y, PICTURE).setVisible(false);
  const icons: Phaser.GameObjects.Image[] = [];
  let picture: Phaser.GameObjects.Image | null = null;

  /** Qué se está mirando: la lista, las notas de alguien o su foto (que entra y sale). */
  let mode: 'list' | 'notes' | 'entering' | 'picture' | 'leaving' = 'list';
  let slide = 0;
  let note = 0;
  let boxOpen = false;
  let boxStep = 0;

  /** De quién es la fila elegida; en CANCELAR, nadie. */
  const chosen = (): string | undefined => people[list.index];
  const notesOf = (id: string): number => dossierEntry(player, config, id).notes;
  const hasNote = (i: number): boolean => ((notesOf(chosen() ?? '') >> i) & 1) === 1;
  const showHelp = (key: 'list' | 'picture' | 'notes'): void => {
    const value = tr(`dossier.help.${key}`);
    help.setText(value).setX(48 + 188 - measureText('small', value));
  };
  const showArrows = (visible: boolean): void => {
    up.setVisible(visible && list.above);
    down.setVisible(visible && list.below);
  };
  const drawList = (): void => {
    names.forEach((name, i) => name.setText(i < list.shown ? labels[list.scroll + i] ?? '' : '').setColors(i === list.row ? TEXT_COLORS.green : TEXT_COLORS.dark));
    hand.setY(LIST.y + list.row * LIST.rowHeight);
    showArrows(true);
  };
  /** CreateAllFlavorTextIcons: quien contó cada nota o un «?». */
  const drawIcons = (id: string): void => {
    for (const icon of icons.splice(0)) icon.destroy();
    for (let i = 0; i < config.notes; i++) {
      const at = slot(i);
      icons.push(hasNote(i)
        ? scene.add.image(at.x, at.feet, `dossier:${data.people[id]?.icons[i] ?? ''}`).setOrigin(0.5, 1).setDepth(NOTES).setScrollFactor(0)
        : scene.add.image(at.x, at.unknown, 'dossier:dossier/unknown.png').setDepth(NOTES).setScrollFactor(0));
    }
    showHelp(notesOf(id) !== 0 && mode === 'list' ? 'list' : 'picture');
  };
  /** CreatePersonPicSprite: su foto, o su silueta si solo se ha oído hablar de esa persona. */
  const drawPicture = (id: string): void => {
    picture?.destroy();
    picture = scene.add.image(PERSON.x, PERSON.y, `dossier:${data.people[id]?.picture ?? ''}`).setDepth(PICTURE).setScrollFactor(0);
    if (dossierEntry(player, config, id).look === 'silhouette') picture.setTintFill(0);
  };
  /** GetPickModeText: quién es o, con todas sus notas, lo que dice. De una silueta no se sabe nada. */
  const introduce = (id: string): void => {
    if (dossierEntry(player, config, id).look !== 'color') message.clear();
    else message.start(styledPages(`dossier.${id}.${dossierComplete(player, config, id) ? 'quote' : 'intro'}`, vars));
  };
  /** Abre o cierra el recuadro de la nota. */
  const setBox = (open: boolean): void => {
    if (boxOpen === open) return;
    boxOpen = open;
    boxStep = 1;
  };
  const tickBox = (): void => {
    if (boxStep === 0) return;
    if (boxStep === BOX_STEP) box.setFrame(Box.Moving);
    if (boxStep === BOX_STEP * 2) box.setFrame(boxOpen ? Box.Open : Box.Closed);
    boxStep = boxStep === BOX_STEP * 2 ? 0 : boxStep + 1;
  };
  /** La nota elegida, de quién y de dónde salió; si no se tiene, nada. */
  const readNote = (): void => {
    const id = chosen() ?? '';
    icons.forEach((icon, i) => (hasNote(i) && i !== note ? icon.setTint(DIM) : icon.clearTint()));
    if (!hasNote(note)) {
      message.clear();
      setBox(false);
      return;
    }
    message.start(styledPages(`dossier.${id}.note_${note}`, vars));
    for (const [text, key] of [[place, 'place'], [from, 'from']] as const) {
      const value = tr(`dossier.${id}.${key}_${note}`, vars);
      text.setText(value).setX(BOX.textX + Math.floor((BOX.textWidth - measureText('small', value)) / 2));
    }
    setBox(true);
  };
  const movePointer = (): void => void pointer.setPosition(slot(note).x, slot(note).cursor);

  /** Otra fila de la lista (FC_MoveCursorFunc). */
  const moved = (): void => {
    se('se_select');
    note = 0;
    drawList();
    const id = chosen();
    if (!id) {
      message.start([{ text: tr('dossier.will_close'), color: null }], 0);
      if (mode === 'picture') picture?.setVisible(false);
      else for (const icon of icons) icon.setVisible(false);
      return;
    }
    drawIcons(id);
    if (mode === 'picture') {
      drawPicture(id);
      introduce(id);
    } else message.clear();
  };
  const placeSlide = (offset: number, person: number): void => {
    panel.setX(offset);
    picture?.setX(PERSON.x + person);
    ball.setX(BALL.x + person);
  };

  /** La lista de nombres, también con una foto delante (Task_TopMenuHandleInput). Devuelve `true` para cerrar. */
  const stepList = (b: Buttons): true | undefined => {
    if (boxStep !== 0) return undefined;
    message.tick(b.new('a', 'b'));
    const id = chosen();
    if (b.new('select') && mode === 'list' && registered) return true;
    if (mode === 'picture' && b.new('start', 'b')) {
      if (b.new('start')) se('se_m_lock_on');
      message.clear();
      mode = 'leaving';
      slide = 0;
    } else if (b.new('start') && id) {
      se('se_m_lock_on');
      place.setText('');
      from.setText('');
      inner.setFrame(Box.Closed);
      box.setVisible(false);
      showHelp('picture');
      drawPicture(id);
      ball.setVisible(true);
      mode = 'entering';
      slide = 0;
      placeSlide(SLIDE.distance, SLIDE.distance);
    } else if (b.new('b') || (b.new('a') && !id)) return true;
    else if (b.new('a') && id) {
      if (mode === 'picture') {
        if (!message.active && dossierComplete(player, config, id)) introduce(id);
      } else if (notesOf(id) !== 0) {
        se('se_select');
        mode = 'notes';
        pointer.setVisible(true);
        movePointer();
        hand.setColors(TEXT_COLORS.white);
        showHelp('notes');
        showArrows(false);
        readNote();
      }
    } else if ((b.repeat('up') && list.move(false)) || (b.repeat('down') && list.move(true))) moved();
    return undefined;
  };

  /** Las notas (Task_FlavorTextDisplayHandleInput): las flechas dan la vuelta y A vuelve a leer. */
  const stepNotes = (b: Buttons): void => {
    const writing = message.active;
    message.tick(b.new('a', 'b'));
    if (b.new('a') && !writing && hasNote(note)) readNote();
    else if (b.new('b')) {
      se('se_select');
      for (const icon of icons) icon.clearTint();
      message.clear();
      pointer.setVisible(false);
      setBox(false);
      hand.setColors(TEXT_COLORS.dark);
      mode = 'list';
      showHelp('list');
      showArrows(true);
    } else if (b.new('up', 'down', 'left', 'right')) {
      const column = note % 3;
      note = b.new('up', 'down') ? (note + 3) % 6 : note - column + ((column + (b.new('left') ? 2 : 1)) % 3);
      se('se_m_swagger2');
      movePointer();
      readNote();
    }
  };

  /** La foto entra o sale. */
  const stepSlide = (): void => {
    slide++;
    const run = Math.min(SLIDE.distance, slide * SLIDE.speed);
    if (mode === 'entering') {
      placeSlide(SLIDE.distance - run, Math.max(0, SLIDE.distance - run - SLIDE.speed));
      if (slide < SLIDE.frames) return;
      mode = 'picture';
      introduce(chosen() ?? '');
      return;
    }
    placeSlide(run, run + SLIDE.speed * 2);
    if (slide < SLIDE.frames) return;
    mode = 'list';
    picture?.destroy();
    picture = null;
    ball.setVisible(false);
    inner.setFrame(Box.Inside);
    box.setVisible(true).setFrame(Box.Closed);
    const id = chosen() ?? people[people.length - 1] ?? '';
    if (notesOf(id) !== 0) showHelp('list');
  };

  drawList();
  drawIcons(people[0] ?? '');
  se('se_m_swift');
  const fade = new ScreenFade(scene, BLACK, 1);
  try {
    await fade.to(BLACK, 0);
    await runFrames(ctx, (b, f) => {
      tickBox();
      // sSpinningPokeballAffineAnim0: 4/256 de vuelta por fotograma.
      ball.setRotation((-4 * f * Math.PI * 2) / 256);
      pointer.setFrame(Math.floor(f / CURSOR_FRAMES) % 2);
      if (mode === 'list' || mode === 'picture') return stepList(b);
      if (mode === 'notes') stepNotes(b);
      else stepSlide();
      return undefined;
    });
    se('se_m_swift');
    await fade.to(BLACK, 1);
  } finally {
    leaveHelp();
    for (const icon of icons) icon.destroy();
    (picture as Phaser.GameObjects.Image | null)?.destroy();
    layer.destroy();
    fade.destroy();
  }
};
