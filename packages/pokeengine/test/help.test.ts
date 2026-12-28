import type { HelpConfig, HelpData } from '@pokejs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HelpBook } from '../src/help/HelpBook';
import { HelpDesk, type HelpHost } from '../src/help/HelpDesk';
import { VirtualPad, type PadButton } from '../src/input/VirtualPad';

const config: HelpConfig = { seenFlag: 'FLAG', sounds: { open: 'o', close: 'c', error: 'e' }, scriptPlaces: [], keptInBattle: ['bag', 'party'] };

/** Un mostrador que apunta lo que manda. */
const deskWith = (having: Partial<HelpHost> = {}) => {
  const log: string[] = [];
  let open = false;
  const desk = new HelpDesk({
    config: () => config, playing: () => true, isOpen: () => open,
    open: (place) => { open = true; log.push(`open ${String(place)}`); },
    turn: (button) => { log.push(button); if (button === 'l') open = false; },
    refuse: () => void log.push('refuse'),
    ...having,
  });
  return { desk, log };
};

describe('qué hacen L y R (HelpDesk)', () => {
  it('abren la ayuda y, con ella abierta, se queda todos los botones; al cerrarla con L no se reabre', () => {
    const { desk, log } = deskWith();
    expect([desk.press('a'), desk.press('r'), desk.isOpen, desk.press('a'), desk.press('l'), desk.isOpen]).toEqual([false, true, true, true, true, false]);
    expect(log).toEqual(['open undefined', 'a', 'l']);
    expect(desk.press('a')).toBe(false);
  });

  it('si el juego no tiene ayuda, los botones siguen siendo suyos', () => {
    const { desk, log } = deskWith({ config: () => null });
    expect(desk.press('l')).toBe(false);
    expect(log).toEqual([]);
  });

  it('sin partida solo se abre donde lo diga una pantalla', () => {
    const { desk, log } = deskWith({ playing: () => false });
    expect(desk.press('l')).toBe(true);
    desk.enter({ place: () => 'title' });
    desk.press('l');
    expect(log).toEqual(['refuse', 'open title']);
  });

  it('vale la pantalla de más arriba que diga algo; null manda sobre todas', () => {
    const { desk, log } = deskWith();
    const first = desk.enter({ place: () => 'bag' });
    desk.enter({});
    expect(desk.place()).toBe('bag');
    const second = desk.enter({ place: () => 'party' });
    expect(desk.place()).toBe('party');
    second();
    // Quitarla dos veces no quita otra.
    second();
    expect(desk.place()).toBe('bag');
    const off = desk.enter({ place: () => null });
    desk.enter({ place: () => 'save' });
    expect(desk.place()).toBeNull();
    expect(desk.press('r')).toBe(true);
    expect(log).toEqual(['refuse']);
    off();
    first();
    expect(desk.place()).toBe('save');
  });

  it('la mochila y el equipo, desde un combate, siguen con la ayuda del combate', () => {
    const { desk } = deskWith();
    desk.enter({ place: () => 'battle.wild' });
    desk.enter({ place: () => 'bag' });
    expect(desk.place()).toBe('battle.wild');
    desk.enter({ place: () => 'summary.info' });
    expect(desk.place()).toBe('summary.info');
    // La mochila de debajo de un combate no cuenta para él.
    const other = deskWith().desk;
    other.enter({ place: () => 'bag' });
    expect(other.place()).toBe('bag');
  });

  it('el botón que usa la pantalla de encima es suyo; las apartadas no cuentan', () => {
    const { desk, log } = deskWith();
    let aside = false;
    desk.enter({ owns: (b) => b === 'r' });
    expect(desk.press('r')).toBe(false);
    desk.enter({ place: () => 'bag', aside: () => aside });
    expect(desk.press('r')).toBe(true);
    aside = true;
    desk.press('l');
    expect([desk.press('r'), desk.place()]).toEqual([false, undefined]);
    expect(log).toEqual(['open bag', 'l']);
  });
});

const entries = Array.from({ length: 9 }, (_, i) => `q${i}`);
const data: HelpData = { topics: [{ id: 'how', entries: {} }, { id: 'terms', entries: {} }], places: { bag: { how: entries, terms: ['hp'] } }, maps: [] };
const bookAt = (place: string | null, greet = false): HelpBook => new HelpBook(data, place, { player: null, caught: 0 }, greet);
const press = (book: HelpBook, ...buttons: PadButton[]) => buttons.map((b) => book.press(b));

describe('las páginas de la ayuda (HelpBook)', () => {
  it('el saludo solo se pasa con A', () => {
    const book = bookAt('bag', true);
    expect(press(book, 'b', 'l', 'down')).toEqual([null, null, null]);
    expect([book.page, ...press(book, 'a'), book.page]).toEqual(['greeting', 'page', 'topics']);
  });

  it('tema, pregunta, respuesta y vuelta; el tema recuerda por dónde iba', () => {
    const book = bookAt('bag');
    expect(press(book, 'up', 'left', 'start')).toEqual([null, null, null]);
    expect(press(book, 'a', 'down', 'a')).toEqual(['page', 'move', 'page']);
    expect([book.page, book.topic?.id, book.entry]).toEqual(['answer', 'how', 'q1']);
    expect(press(book, 'down', 'b')).toEqual([null, 'page']);
    expect([book.page, book.entry]).toEqual(['entries', 'q1']);
    expect(press(book, 'a', 'a', 'b')).toEqual(['page', 'page', 'page']);
    expect(book.page).toBe('topics');
  });

  it('con más preguntas de las que caben, la lista corre; al final está VOLVER', () => {
    const book = bookAt('bag');
    press(book, 'a', 'right', 'right');
    expect([book.list.index, book.list.above, book.list.below, book.entry]).toEqual([9, true, false, null]);
    expect(press(book, 'a')).toEqual(['page']);
    expect(book.page).toBe('topics');
  });

  it('se cierra con B en los temas, con SALIR y con L o R en cualquier página', () => {
    expect(press(bookAt('bag'), 'b')).toEqual(['close']);
    expect(press(bookAt('bag'), 'right', 'a')).toEqual(['move', 'close']);
    expect(press(bookAt('bag'), 'a', 'a', 'r')).toEqual(['page', 'page', 'close']);
    // Donde no hay nada que contar, solo queda SALIR.
    const empty = bookAt(null);
    expect([empty.topics, empty.topic, ...press(empty, 'a')]).toEqual([[], null, 'close']);
  });
});

describe('quien mira los botones antes que el juego', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  it('en el mando táctil', () => {
    const pad = new VirtualPad();
    const seen: PadButton[] = [];
    pad.onPress((b) => seen.push(b));
    pad.guard = (b) => b === 'l';
    pad.press('l');
    pad.press('a');
    pad.guard = null;
    pad.release('l');
    pad.press('l');
    expect(seen).toEqual(['a', 'l']);
  });

  it('en el teclado', async () => {
    const heard = new Map<string, (e: unknown) => void>();
    vi.stubGlobal('window', { addEventListener: (type: string, fn: (e: unknown) => void) => heard.set(type, fn) });
    vi.stubGlobal('HTMLInputElement', class {});
    vi.stubGlobal('HTMLTextAreaElement', class {});
    vi.resetModules();
    vi.doMock('phaser', () => ({ default: { Scenes: { Events: { SHUTDOWN: 'shutdown' } } } }));
    const { bindKeys, setKeyGuard } = await import('../src/input/KeyMap');
    const seen: string[] = [];
    bindKeys({ sys: { isActive: () => true }, events: { once: () => undefined } } as never, (b) => seen.push(b));
    const asked: string[] = [];
    const release = setKeyGuard((b) => { asked.push(b); return b === 'l'; });
    const type = (code: string): void => { for (const event of ['keydown', 'keyup']) heard.get(event)?.({ code, preventDefault: () => undefined }); };
    type('KeyQ');
    type('KeyE');
    release();
    type('KeyQ');
    // Quitar uno que ya no está no quita al de ahora.
    const last = setKeyGuard(() => true);
    release();
    type('KeyE');
    last();
    expect(asked).toEqual(['l', 'r']);
    expect(seen).toEqual(['r', 'l']);
  });
});
