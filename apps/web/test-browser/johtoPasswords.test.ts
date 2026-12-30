import { afterEach, describe, expect, it } from 'vitest';
import type { PadButton } from '@pokejs/pokeengine';
import { pick } from './kanto';
import { at, orders } from './play';
import { startStage, type Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const data = () => s.app.session.requirePlayer().data;
/** Pulsa y espera a que la pantalla se quede quieta. */
const tap = async (...buttons: PadButton[]): Promise<void> => { for (const b of buttons) { await s.press(b); await s.run(20); } };
const has = (text: string): boolean => s.texts().some((t) => t.includes(text));

describe('las contraseñas de Primo', () => {
  it('EVENTS dice cada una con sus palabras y dónde se escribe', async () => {
    s = await at('johto/29-red', { heartgold: true });
    await s.finish('guardar', s.app.commands.dispatch({ type: 'game.save', slot: 'ranura-1' }));
    const list = (await s.app.queries.passwords('ranura-1'))!;
    s.destroy();
    s = await startStage({ heartgold: true });
    for (let i = 0; i < 1500 && !has('CONTINUE'); i++) { await s.press('start'); await s.run(12); }
    await s.run(60);
    await tap('down', 'down', 'a');
    await s.run(60);
    // Detrás de los seis eventos, en la otra página.
    await tap('r');
    expect(has("PRIMO'S PASSWORDS")).toBe(true);
    await tap('a');
    await s.run(60);
    await tap('a');
    await s.run(120);
    expect(has('VIOLET CITY')).toBe(true);
    await tap('a');
    await s.run(120);
    expect(has(`${list[0]!.words[0]} ${list[0]!.words[1]}`)).toBe(true);
    expect(s.errors).toEqual([]);
  });

  it('los fondos que se tienen salen en su grupo y se ponen', async () => {
    s = await at('johto/29-red', { heartgold: true, player: (p) => ({ ...p, currentBox: 0, bonusWallpapers: [6, 0] }) });
    void orders(s, ['special', 'ShowPokemonStorageSystemPC']).catch((e: unknown) => s.errors.push(String(e)));
    await s.until('el menú del PC', () => has('MOVE POKéMON'), 600);
    await tap('a');
    await s.until('las cajas', () => s.phaser.scene.isActive('MenuScene') && has('BOX1'), 600);
    await s.run(60);
    await tap('start');
    await tap('a');
    await pick(s, 'WALLPAPER');
    await s.run(40);
    await pick(s, 'BONUS');
    await s.run(40);
    expect(has('KIMONO GIRL')).toBe(true);
    await pick(s, 'KIMONO GIRL');
    await s.run(80);
    // Tras los dieciséis de siempre y el de Walda.
    expect(data().boxWallpapers?.[0]).toBe(23);
    expect(s.errors).toEqual([]);
  });
});
