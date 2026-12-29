import type { SpeechInk } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { hasKanto, KANTO, startGame } from './harness';

const BLUE = 0x3152cd;
const RED = 0xe60808;

/** Habla con lo que haya en ese sitio y apunta de qué color sale cada mensaje. */
const talk = async (save: string, game?: string, spot?: Parameters<Awaited<ReturnType<typeof startGame>>['moveTo']>[1]) => {
  let ink: SpeechInk | null = null;
  const lines: (number | null)[] = [];
  const played = await startGame(spot ? null : save, {
    setSpeechInk: (next) => { ink = next; },
    showMessage: async () => { lines.push(ink?.fg ?? null); return true; },
  }, 7, {}, game);
  if (spot) await played.moveTo(save, spot);
  await played.send({ type: 'player.interact' });
  return { lines, after: ink as SpeechInk | null };
};

describe.skipIf(!hasKanto)('el color del texto según quién habla, en Rojo Fuego', () => {
  const at = (mapId: string, x: number, y: number, facing: 'up' | 'down' | 'left' | 'right') => ({ mapId, position: { x, y }, facing });

  it('una mujer, en rojo; un cartel, en el de siempre; al acabar, el de siempre', async () => {
    const mom = await talk('kanto/01-pallet', KANTO, at('PalletTown_PlayersHouse_1F_Frlg', 7, 4, 'right'));
    expect(mom.lines.length).toBeGreaterThan(0);
    expect(new Set(mom.lines)).toEqual(new Set([RED]));
    expect(mom.after).toBeNull();
  });

  it('un hombre, en azul; un cartel, en el de siempre', async () => {
    expect((await talk('kanto/01-pallet', KANTO, at('PalletTown_Frlg', 13, 18, 'up'))).lines).toEqual([BLUE]);
    expect(new Set((await talk('kanto/01-pallet', KANTO, at('PalletTown_Frlg', 9, 12, 'up'))).lines)).toEqual(new Set([null]));
  });

  it('el que da un objeto habla en azul y el aviso del objeto sale en el de siempre', async () => {
    const { lines } = await talk('kanto/01-pallet', KANTO, at('Route1_Frlg', 6, 27, 'down'));
    expect(lines[0]).toBe(BLUE);
    expect(lines.length).toBeGreaterThan(1);
    expect(new Set(lines.slice(1))).toEqual(new Set([null]));
  });

  it('un entrenador reta en azul', async () => {
    const { lines } = await talk('kanto/01-pallet', KANTO, at('PewterCity_Gym_Frlg', 6, 6, 'up'));
    expect(lines[0]).toBe(BLUE);
  });

  it('los otros juegos no cambian nada', async () => {
    let asked = 0;
    const game = await startGame('01-littleroot', { setSpeechInk: () => { asked++; } });
    await game.app.scripts.run('LittlerootTown_EventScript_Twin');
    expect(game.said.length).toBeGreaterThan(0);
    expect(asked).toBe(0);
  });
});
