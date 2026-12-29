import { describe, expect, it } from 'vitest';
import type { RadioSegment } from '@pokejs/core';
import { RadioReel, READ_FRAMES, SCROLL_FRAMES } from '../src/menus/radioReel';

const segmentOf = (extra: Partial<RadioSegment> = {}): RadioSegment => ({ title: 'T', host: '', speech: [{ text: 'a/b', sets: 'F' }, { text: 'c' }], closing: null, loop: null, ...extra });
const reelOf = (segment: RadioSegment): RadioReel => new RadioReel(segment, (t) => t.split('/'), (l) => `<${l}>`);

describe('el texto de la radio', () => {
  /** Pasa fotogramas hasta que cambien los renglones o se acabe. */
  const change = (reel: RadioReel) => {
    const before = reel.rows;
    for (let i = 0; i < 500; i++) {
      const events = reel.tick();
      if (reel.rows !== before || events.over) return events;
    }
    throw new Error('no cambia');
  };

  it('sale un renglón, luego otro y después van subiendo', () => {
    const reel = reelOf(segmentOf());
    expect([change(reel), reel.rows]).toEqual([{ heard: { text: 'a/b', sets: 'F' } }, ['<a>']]);
    // Se deja leer antes de seguir.
    for (let i = 0; i < READ_FRAMES; i++) reel.tick();
    expect(reel.rows).toEqual(['<a>']);
    expect([change(reel), reel.rows]).toEqual([{}, ['<a>', '<b>']]);
    for (let i = 0; i < READ_FRAMES + SCROLL_FRAMES - 1; i++) reel.tick();
    expect([reel.offset, reel.rows.length]).toEqual([14, 2]);
    expect([change(reel), reel.rows, reel.offset]).toEqual([{ heard: { text: 'c' } }, ['<b>', '<c>'], 0]);
  });

  it('al acabar, sube hasta irse y pide lo siguiente', () => {
    const reel = reelOf(segmentOf({ speech: [{ text: 'a' }], closing: 'x/y' }));
    change(reel);
    expect(change(reel)).toEqual({ jingle: true });
    expect(change(reel)).toEqual({});
    expect([change(reel), reel.rows]).toEqual([{}, []]);
    expect(change(reel)).toEqual({ over: true });
  });

  it('lo que se repite vuelve a su sitio y no se acaba', () => {
    const reel = reelOf(segmentOf({ loop: 1 }));
    const heard = Array.from({ length: 6 }, () => (change(reel), reel.rows.at(-1)));
    expect(heard).toEqual(['<a>', '<b>', '<c>', '<c>', '<c>', '<c>']);
  });

  it('un programa sin palabras solo tiene música', () => {
    const reel = reelOf(segmentOf({ speech: [] }));
    expect([reel.tick(), reel.rows]).toEqual([{}, []]);
  });
});
