import type Phaser from 'phaser';
import { text as tr, type PokenavContact, type PokenavView } from '@pokejs/core';
import { GbaText } from '../../gba/GbaText';
import { PagedText } from '../../gba/PagedText';
import { Layer, runFrames, sine } from '../frameScreen';
import { everyFrame } from '../screenFx';
import { frame, textureKey } from '../ui';
import { LIST_IMAGES, PokenavList } from './list';
import { DEPTH, type PokenavShell } from './shell';

const IMAGES = [...LIST_IMAGES, 'call_ui', 'call_cursor', 'call_ball_0', 'call_ball_1'];
const BORDER = 'matchcall:window';
/** La lista (MatchCallListTemplate): 16 casillas desde la 13, ocho filas. */
const LIST = { left: 13, top: 1, width: 16, rows: 8 } as const;
/** Columna de la bola, y ancho de la clase antes del nombre. */
const BALL_X = 29 * 8;
const CLASS_WIDTH = 69;
/** La ventana de la llamada: 28×4 casillas desde (1, 12); el texto, tras el icono. */
const BOX = { x: 8, y: 96, width: 224, height: 32, textX: 32 } as const;

type Option = 'call' | 'check' | 'cancel';

/** MATCH CALL (pokenav_match_call_list.c y …_gfx.c). Devuelve si se llamó a alguien. `mustCall`: el tutorial no deja salir sin llamar. */
export const runMatchCallPage = async (shell: PokenavShell, view: PokenavView, mustCall: boolean): Promise<boolean> => {
  const { ctx, data: { call: colors } } = shell;
  const { scene } = ctx;
  const se = (id: string): void => ctx.audio?.playSound(id);
  const contacts = [...view.contacts];
  await ctx.load(() => {
    for (const n of IMAGES) if (!scene.textures.exists(`pokenav:${n}`)) scene.load.image(`pokenav:${n}`, ctx.asset(`pokenav/${n}.png`));
    if (!scene.textures.exists(BORDER)) scene.load.spritesheet(BORDER, ctx.asset('pokenav/match_call_window.png'), { frameWidth: 8, frameHeight: 8 });
  });
  const layer = new Layer(scene, 'pokenav', DEPTH.text);
  layer.keep(scene.add.rectangle(0, 0, 240, 160, colors.list.fill).setOrigin(0).setDepth(DEPTH.back).setScrollFactor(0));

  // ---- la lista, con la bola de quien quiere revancha, que parpadea
  const balls = new Set<Phaser.GameObjects.Image>();
  const nameTexts = (c: PokenavContact, x: number, y: number, style: GbaTextColors): GbaText[] => [
    new GbaText(scene, x + 8, y + 1, c.desc, { font: 'narrow', colors: style }),
    new GbaText(scene, x + 8 + CLASS_WIDTH, y + 1, c.name, { font: 'narrow', colors: style }),
  ];
  const ballAt = (x: number, y: number): Phaser.GameObjects.Image[] => [0, 1].map((i) => {
    const ball = scene.add.image(x, y, `pokenav:call_ball_${i}`).setOrigin(0).setAlpha(i === 0 ? 1 : 0);
    if (i === 1) {
      balls.add(ball);
      ball.once('destroy', () => balls.delete(ball));
    }
    return ball;
  });
  const list = new PokenavList(layer, {
    ...LIST, count: contacts.length,
    row: (i) => {
      const c = contacts[i];
      return c ? [...nameTexts(c, 0, 0, colors.list), ...(c.ready ? ballAt(BALL_X - LIST.left * 8, 0) : [])] : [];
    },
  });
  layer.image('call_ui', 0, 0, DEPTH.sprites - 1, 0).setDepth(DEPTH.device + 0.5);
  const flash = everyFrame(scene, (f) => balls.forEach((b) => b.setAlpha((sine((f * 4) & 0x7f) >> 4) / 16)));

  // ---- la columna de la izquierda: dónde está, y cuántos hay o qué se puede hacer
  const narrow = (value: string, x: number, y: number): GbaText => layer.text(value, x, y, { font: 'narrow', colors: colors.info });
  layer.keep(scene.add.rectangle(0, 40, 88, 16, colors.info.fill).setOrigin(0).setDepth(DEPTH.sprites).setScrollFactor(0));
  layer.keep(scene.add.rectangle(0, 72, 88, 64, colors.info.fill).setOrigin(0).setDepth(DEPTH.sprites).setScrollFactor(0));
  const place = narrow('', 0, 41);
  const lines = [0, 1, 2, 3].map((i) => narrow('', 2, 73 + 16 * i));
  const showPlace = (index = list.index): void => {
    place.setText(contacts[index]?.location ?? tr('pokenav.unknown'));
    place.setX(Math.floor((88 - place.width) / 2));
  };
  const showLines = (values: readonly { readonly text: string; readonly right?: boolean; readonly x?: number }[]): void => lines.forEach((l, i) => {
    const v = values[i];
    l.setText(v?.text ?? '');
    l.setX(v?.right ? 86 - l.width : v?.x ?? 2);
  });
  const showInfo = (): void => showLines([
    { text: tr('pokenav.number_registered') }, { text: String(contacts.length), right: true },
    { text: tr('pokenav.number_of_battles') }, { text: String(Math.min(99999, view.trainerBattles)), right: true },
  ]);
  showInfo();
  showPlace();

  const cursor = layer.image('call_cursor', 4, 80, DEPTH.icons).setVisible(false);
  const picture = layer.keep(scene.add.image(44, 104, '__DEFAULT').setDepth(DEPTH.icons).setScrollFactor(0).setVisible(false));
  let called = false;

  // ---- las opciones: LLAMAR, DATOS y CANCELAR
  const chooseOption = async (contact: PokenavContact): Promise<Option> => {
    const options: Option[] = contact.page ? ['call', 'check', 'cancel'] : ['call', 'cancel'];
    showLines(options.map((o) => ({ text: tr(`pokenav.call_option.${o}`), x: 16 })));
    shell.setHelp('mc_call_menu');
    let at = 0;
    const picked = await runFrames<Option>(ctx, (b, f) => {
      cursor.setVisible(true).setPosition(4 + (Math.floor(f / 4) & 7), 80 + 16 * at);
      if (b.new('b')) return 'cancel';
      if (b.new('a')) return options[at] ?? 'cancel';
      const to = at + (b.new('up') ? -1 : b.new('down') ? 1 : 0);
      if (to !== at && options[to]) {
        at = to;
        se('se_select');
      }
      return undefined;
    });
    if (picked !== 'call') cursor.setVisible(false);
    return picked;
  };

  /** La ventana de abajo: el marco de las llamadas o, para "está aquí al lado", el del jugador. */
  const talk = async (contact: PokenavContact): Promise<void> => {
    const box = new Layer(scene, 'pokenav', DEPTH.icons + 2);
    const depth = DEPTH.icons + 1;
    const fill = { colors: colors.message };
    const arrow = box.keep(scene.add.image(0, 0, 'gba:down_arrow').setOrigin(0).setDepth(DEPTH.icons + 2).setScrollFactor(0).setVisible(false));
    const say = async (x: number, run: (writer: PagedText) => Promise<void>): Promise<void> => {
      const text = box.text('', BOX.x + x, BOX.y + 1, fill, DEPTH.icons + 2);
      const writer = new PagedText(scene, text, arrow, BOX.width - x);
      let over = false;
      const done = run(writer).then(() => (over = true));
      await runFrames(ctx, (b) => {
        if (b.new('a', 'b')) writer.press();
        return over || undefined;
      });
      await done;
      writer.destroy();
    };
    list.showArrows('cursor');
    if (contact.nearby) {
      se('se_select');
      box.keep(frame(scene, BOX.x - 8, BOX.y - 8, BOX.width + 16, BOX.height + 16, depth, colors.message.fill));
      await say(0, async (w) => {
        await w.type(tr('pokenav.close_by'), 0, 1);
        await w.button(false);
      });
    } else {
      const { x, y, width, height } = BOX;
      box.keep(scene.add.rectangle(x, y, width, height, colors.message.fill).setOrigin(0).setDepth(depth).setScrollFactor(0));
      const edges = [[0, x - 8, y - 8, 8, 8], [1, x, y - 8, width, 8], [2, x + width, y - 8, 8, 8], [3, x - 8, y, 8, height], [4, x + width, y, 8, height], [5, x - 8, y + height, 8, 8], [6, x, y + height, width, 8], [7, x + width, y + height, 8, 8]] as const;
      for (const [tile, ex, ey, w, h] of edges) box.keep(scene.add.tileSprite(ex, ey, w, h, BORDER, tile).setOrigin(0).setDepth(depth).setScrollFactor(0));
      shell.spinner.setPosition(24, 112).setDepth(DEPTH.icons + 2);
      se('se_pokenav_call');
      called = true;
      await say(BOX.textX, async (w) => {
        // Cinco puntos con una pausa de 4 fotogramas entre ellos.
        await w.type(tr('pokenav.calling_dots'), 0, 5);
        await w.button(true);
        const result = await ctx.app.pokenav.call(contact.id);
        if (result.newRematch) contacts[list.index] = { ...contact, ready: true };
        await w.pages(result.pages);
      });
      se('se_pokenav_hang_up');
      shell.resetSpinner();
    }
    se('se_select');
    box.destroy();
    cursor.setVisible(false);
    list.draw(list.index);
    list.showArrows('all');
  };

  /** La página de datos (ShowCheckPage): la elegida arriba, en rojo, sus apartados y su retrato, que entra por la izquierda. */
  const checkPage = async (): Promise<void> => {
    showLines([]);
    await list.keepOnlySelected();
    shell.setHelp('mc_check_page');
    const page = new Layer(scene, 'pokenav', DEPTH.device + 0.2);
    const x = LIST.left * 8;
    const y = LIST.top * 8;
    let content = new Layer(scene, 'pokenav', DEPTH.device + 0.2);
    page.keep(scene.add.rectangle(x - 8, y, LIST.width * 8 + 8, 16, colors.name.fill).setOrigin(0).setDepth(DEPTH.device + 0.1).setScrollFactor(0));
    const slidePicture = async (to: 'in' | 'out'): Promise<void> => {
      await everyFrame(scene, (f) => {
        picture.setX(to === 'in' ? Math.min(44, -36 + 8 * (f + 1)) : 44 - 8 * (f + 1)).setVisible(true);
        return f >= 9;
      }).done;
      if (to === 'out') picture.setVisible(false);
    };
    const show = async (): Promise<void> => {
      list.clear();
      content.destroy();
      content = new Layer(scene, 'pokenav', DEPTH.device + 0.2);
      const contact = contacts[list.top];
      if (!contact) return;
      const add = (o: GbaText): void => void content.keep(o.setDepth(DEPTH.device + 0.2).setScrollFactor(0));
      const key = contact.sprite ? textureKey(contact.sprite) : null;
      await ctx.load(() => {
        if (key && contact.sprite && !scene.textures.exists(key)) scene.load.image(key, ctx.asset(contact.sprite));
      });
      if (key) picture.setTexture(key);
      nameTexts(contact, x, y, colors.name).forEach(add);
      if (contact.ready) ballAt(BALL_X, y).forEach((b) => content.keep(b.setDepth(DEPTH.device + 0.2).setScrollFactor(0)));
      // Los apartados se escriben de uno en uno, uno por fotograma.
      const texts = (contact.page?.texts ?? []).map((t) => tr(t));
      const steps = [[1, tr('pokenav.strategy')], [2, texts[0]], [3, tr('pokenav.trainer_pokemon')], [4, texts[1]], [5, tr('pokenav.self_introduction')], [6, texts[2]], [7, texts[3]]] as const;
      const writing = everyFrame(scene, (f) => {
        const [row, value] = steps[f] ?? [0, ''];
        add(new GbaText(scene, x + 2, y + row * 16 + 1, value ?? '', { font: 'narrow', colors: row % 2 === 1 && row < 7 ? colors.field : colors.list }));
        return f >= steps.length - 1;
      }).done;
      await Promise.all([writing, slidePicture('in')]);
    };
    await show();
    for (;;) {
      const button = await runFrames(ctx, (b) => (b.new('b') ? 'b' : b.repeat('up') ? 'up' : b.repeat('down') ? 'down' : undefined));
      if (button === 'b') break;
      // GetIndexDeltaOfNextCheckPage*: el siguiente que tenga página.
      const step = button === 'up' ? -1 : 1;
      let to = list.top + step;
      while (contacts[to] && !contacts[to]?.page) to += step;
      if (!contacts[to]) continue;
      se('se_select');
      await slidePicture('out');
      list.top = to;
      showPlace(to);
      await show();
    }
    se('se_select');
    content.destroy();
    page.destroy();
    await Promise.all([slidePicture('out'), list.restore()]);
  };

  await Promise.all([shell.showMain('match_call', { top: 16 }), shell.fade('in')]);
  for (;;) {
    const action = await runFrames(ctx, (b) => {
      if (list.moving) return undefined;
      for (const d of ['up', 'down', 'left', 'right'] as const) {
        if (!b.repeat(d)) continue;
        const moved = list.move(d);
        if (moved === false) return undefined;
        se('se_select');
        void moved.then(() => showPlace());
        return undefined;
      }
      if (b.new('a') && contacts.length > 0) return 'a';
      if (b.new('b')) {
        if (!mustCall || called) return 'b';
        se('se_failure');
      }
      return undefined;
    });
    if (action === 'b') break;
    const contact = contacts[list.index];
    if (!contact) continue;
    se('se_select');
    const option = await chooseOption(contact);
    if (option === 'call') await talk(contact);
    else {
      se('se_select');
      if (option === 'check') await checkPage();
    }
    showInfo();
    showPlace();
    shell.setHelp('mc_trainer_list');
  }

  se('se_select');
  await Promise.all([shell.fade('out'), shell.slideHeader('down')]);
  shell.clearLeft();
  flash.stop();
  list.destroy();
  layer.destroy();
  return called;
};

type GbaTextColors = { readonly fg: number; readonly shadow: number };
