import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { GameObjects: { Container: class {} } } }));
const { TextPrinter } = await import('../src/gba/TextPrinter');
const { TEXT_COLORS } = await import('../src/gba/GbaText');

/** Un texto y una flecha de mentira que apuntan lo que se les dice. */
const setup = () => {
  const seen = { text: '', colors: null as unknown, arrow: false, at: [0, 0], crop: 0 };
  const text = { x: 16, y: 121, setText(v: string) { seen.text = v; return this; }, setColors(c: unknown) { seen.colors = c; return this; } };
  const arrow = {
    setVisible(v: boolean) { seen.arrow = v; return this; },
    setPosition(x: number, y: number) { seen.at = [x, y]; return this; },
    setCrop(_x: number, y: number) { seen.crop = y; return this; },
    setDisplayOrigin() { return this; },
  };
  return { seen, printer: new TextPrinter(text as never, arrow as never) };
};

describe('escribir letra a letra', () => {
  it('una letra cada tantos fotogramas y, al acabar, deja de estar activo', () => {
    const { seen, printer } = setup();
    printer.start([{ text: 'ABC', color: null }], 2);
    expect(printer.active).toBe(true);
    const shown: string[] = [];
    for (let i = 0; i < 6; i++) {
      printer.tick(false);
      shown.push(seen.text);
    }
    expect(shown).toEqual(['', 'A', 'A', 'AB', 'AB', 'ABC']);
    expect(printer.active).toBe(false);
    expect(seen.colors).toBe(TEXT_COLORS.dark);
    printer.tick(true);
    expect(seen.text).toBe('ABC');
  });

  it('A o B lo completa; con más páginas espera con la flecha detrás de la última letra', () => {
    const { seen, printer } = setup();
    printer.start([{ text: 'Hi\nyou', color: 'BLUE' }, { text: 'Bye', color: 'DARK_GRAY' }], 1);
    expect(seen.colors).toBe(TEXT_COLORS.blue);
    printer.tick(true);
    // Sin fuentes cargadas cada letra mide 6 px.
    expect([seen.text, seen.arrow, seen.at]).toEqual(['Hi\nyou', true, [16 + 18, 121 + 16]]);
    for (let i = 0; i < 16; i++) printer.tick(false);
    expect(seen.crop).toBe(2);
    printer.tick(true);
    expect([seen.text, seen.arrow, seen.colors]).toEqual(['', false, TEXT_COLORS.dark]);
    printer.tick(false);
    expect(seen.text).toBe('B');
  });

  it('lo que no cabe en dos líneas sube de una en una sin reescribir la de arriba', () => {
    const { seen, printer } = setup();
    printer.start([{ text: 'AA\nBB\nCC', color: null }], 1);
    printer.tick(true);
    expect(seen.text).toBe('AA\nBB');
    printer.tick(true);
    expect(seen.text).toBe('BB\n');
    printer.tick(false);
    expect(seen.text).toBe('BB\nC');
  });

  it('a velocidad cero sale de golpe, y borrar lo deja vacío', () => {
    const { seen, printer } = setup();
    printer.start([{ text: 'Now', color: 'NOT_A_COLOR' }], 0);
    printer.tick(false);
    expect([seen.text, printer.active, seen.colors]).toEqual(['Now', false, TEXT_COLORS.dark]);
    printer.clear();
    expect([seen.text, printer.active]).toEqual(['', false]);
  });
});
