import { text as tr, type PhoneListing, type PhoneSort } from '@pokejs/core';
import { TEXT_COLORS } from '../gba/GbaText';
import { ScrollArrow } from '../gba/ScrollArrow';
import { Layer, runFrames } from './frameScreen';
import { runGbaMenu } from './GbaMenu';
import { ListCursor } from './ListCursor';
import { runRadio } from './RadioScreen';
import { MENU_DEPTH, frame, type MenuContext } from './ui';

/** El fondo, y las cajas de la lista y del pie, en píxeles. */
const BACK = 0x5a8bd5;
const LIST = { x: 0, y: 16, width: 240, height: 112 } as const;
const FOOT = { x: 0, y: 128, width: 240, height: 32 } as const;
/** Filas a la vista, alto de cada una y dónde empieza la primera. */
const ROWS = 6;
const ROW = 16;
const FIRST = LIST.y + 8;
/** Columnas: el cursor, el nombre y el sitio donde está. */
const COLUMN = { cursor: 8, name: 16, place: 124 } as const;
/** Por dónde se ordena: por clase, por nombre o por sitio. */
const SORTS: readonly { readonly by: PhoneSort; readonly label: string }[] = [{ by: 0, label: 'phone.sort_job' }, { by: 1, label: 'phone.sort_name' }, { by: 2, label: 'phone.sort_place' }];

/** La agenda dibujada: la lista con el cursor y, debajo, a qué se dedica el elegido o lo que se está haciendo. */
class PhoneBookView {
  private readonly layer: Layer;
  private readonly rows: { name: ReturnType<Layer['text']>; place: ReturnType<Layer['text']> }[];
  private readonly hand: ReturnType<Layer['text']>;
  private readonly foot: ReturnType<Layer['text']>;
  private readonly arrows: readonly [ScrollArrow, ScrollArrow];

  constructor(ctx: MenuContext, private readonly contacts: readonly PhoneListing[], readonly list: ListCursor) {
    const { scene } = ctx;
    const layer = (this.layer = new Layer(scene, 'phone', MENU_DEPTH + 2));
    // El fondo liso y las dos cajas, con el marco elegido en OPCIONES.
    layer.keep(scene.add.rectangle(0, 0, 240, 160, BACK).setOrigin(0).setDepth(MENU_DEPTH).setScrollFactor(0));
    layer.keep(frame(scene, LIST.x, LIST.y, LIST.width, LIST.height, MENU_DEPTH + 1));
    layer.keep(frame(scene, FOOT.x, FOOT.y, FOOT.width, FOOT.height, MENU_DEPTH + 1));
    layer.text(tr('phone.title'), 8, 0, { colors: TEXT_COLORS.white });
    this.rows = Array.from({ length: ROWS }, (_, i) => ({
      name: layer.text('', COLUMN.name, FIRST + i * ROW, { font: 'narrow' }), place: layer.text('', COLUMN.place, FIRST + i * ROW, { font: 'narrow' }),
    }));
    this.hand = layer.text(tr('gText_SelectorArrow2'), COLUMN.cursor, FIRST, {});
    this.foot = layer.text('', 8, FOOT.y + 8, {});
    this.arrows = [layer.keep(new ScrollArrow(scene, 120, LIST.y + 4, 'up', MENU_DEPTH + 3)), layer.keep(new ScrollArrow(scene, 120, LIST.y + LIST.height - 4, 'down', MENU_DEPTH + 3))];
    this.draw();
  }

  /** Vuelve a escribir lo que se ve. `note`: lo que dice el pie en vez del oficio. */
  draw(note?: string): void {
    const { list } = this;
    this.rows.forEach(({ name, place }, i) => {
      const contact = this.contacts[list.scroll + i];
      name.setText(contact?.name ?? '');
      place.setText(contact?.place ?? '');
    });
    this.hand.setY(FIRST + list.row * ROW).setVisible(this.contacts.length > 0);
    this.foot.setText(note ?? this.contacts[list.index]?.job ?? tr('phone.empty'));
    this.arrows[0].setVisible(list.above);
    this.arrows[1].setVisible(list.below);
  }

  /** Lo quita todo. */
  destroy(): void {
    this.layer.destroy();
  }
}

/** Deja elegir una fila de la agenda; -1 con B. `note`: lo que se pide mientras tanto. */
const pickRow = async (ctx: MenuContext, view: PhoneBookView, note?: string): Promise<number> => {
  view.draw(note);
  const picked = await runFrames(ctx, (b) => {
    if (b.new('b')) return -1;
    if (b.new('a')) return view.list.size > 0 ? view.list.index : -1;
    // Arriba y abajo, de una en una; a los lados, por páginas.
    for (const button of ['up', 'down', 'left', 'right'] as const) {
      if (!b.repeat(button)) continue;
      const down = button === 'down' || button === 'right';
      if (button === 'up' || button === 'down' ? !view.list.move(down) : !view.list.page(down)) continue;
      ctx.sound('select');
      view.draw(note);
    }
    return undefined;
  });
  ctx.sound('select');
  return picked;
};

/** El teléfono (phone_app de pokegear): la agenda con LLAMAR, ORDENAR y MOVER. */
export const runPhoneBook = async (ctx: MenuContext): Promise<void> => {
  const { phone } = ctx.app;
  const place = { top: 0, line: 0 };
  for (;;) {
    // Tras llamar, ordenar o mover, la agenda puede haber cambiado: se vuelve a leer.
    const contacts = await phone.list();
    const view = new PhoneBookView(ctx, contacts, new ListCursor(contacts.length, ROWS, place.top, place.line));
    try {
      const index = await pickRow(ctx, view);
      Object.assign(place, { top: view.list.scroll, line: view.list.row });
      const contact = contacts[index];
      if (!contact) return;
      const choice = await runGbaMenu(ctx, ['phone.call', 'phone.sort', 'phone.move', 'phone.quit'].map((k) => tr(k)), { left: 21, top: 6, width: 8, depth: MENU_DEPTH + 10 });
      if (choice === 0) {
        // La llamada es un guion: se oye en el mapa, y al colgar se vuelve a la agenda.
        const refused = await ctx.inWorld(() => phone.call(contact.id));
        if (refused) await ctx.say(refused);
      } else if (choice === 1) {
        const by = SORTS[await runGbaMenu(ctx, SORTS.map((s) => tr(s.label)), { left: 18, top: 6, width: 11, depth: MENU_DEPTH + 10 })];
        if (by) await phone.sort(by.by);
      } else if (choice === 2) {
        const to = await pickRow(ctx, view, tr('phone.move_where'));
        if (to >= 0) await phone.move(index, to);
      }
    } finally {
      view.destroy();
    }
  }
};

/** El aparato: el mapa, la radio y el teléfono, cada uno con su fila. Devuelve cuando se cierra. */
export const runPhoneDevice = async (ctx: MenuContext): Promise<void> => {
  const mapScript = (await ctx.app.queries.gameConfig()).phone?.mapScript;
  const radio = await ctx.app.radio.available();
  // El mapa, solo si el juego tiene uno; la radio, cuando se consigue.
  const entries = [...(mapScript ? ['map' as const] : []), ...(radio ? ['radio' as const] : []), 'phone' as const, 'quit' as const];
  let initial = 0;
  for (;;) {
    const back = ctx.scene.add.rectangle(0, 0, 240, 160, BACK).setOrigin(0).setDepth(MENU_DEPTH).setScrollFactor(0);
    const picked = await runGbaMenu(ctx, entries.map((e) => tr(`phone.${e}`)), { left: 9, top: 6, width: 12, wrap: true, initial, depth: MENU_DEPTH + 10 });
    back.destroy();
    const entry = entries[picked];
    if (!entry || entry === 'quit') return;
    initial = picked;
    if (entry === 'phone') await runPhoneBook(ctx);
    else if (entry === 'radio') await runRadio(ctx);
    else await ctx.inWorld(() => ctx.app.scripts.run(mapScript ?? '', null));
  }
};
