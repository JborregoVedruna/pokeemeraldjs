import { afterEach, describe, expect, it } from 'vitest';
import { kantoStage, sees } from './kanto';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

/** Una escena en Pueblo Paleta: unos pasos y una frase. */
const scene = (steps: readonly object[]): object => ({ stage: { map: 'PalletTown_Frlg', at: { x: 6, y: 8 }, facing: 'down', mode: 'walk', actors: [] }, steps });
const step = (y: number): object => ({ after: 16, kind: 'player', event: { type: 'player.moved', from: { x: 6, y }, to: { x: 6, y: y + 1 }, direction: 'down', running: false } });
const line = (key: string): object => ({ after: 0, kind: 'line', line: { key: `gText_QuestLog_${key}`, vars: { STR_VAR_1: { of: 'map', id: 'PalletTown_Frlg' } } } });
const isOpen = (): boolean => s.phaser.scene.isActive('RecapScene');
const effects = (): number => (s.phaser.scene.getScene('OverworldScene').cameras.main as Phaser.Cameras.Scene2D.Camera & { postPipelines?: unknown[] }).postPipelines?.length ?? 0;
/** Guarda con esas escenas y vuelve a cargar, sin esperar a que acabe. */
const again = async (recap: readonly object[]): Promise<{ readonly loading: Promise<unknown> }> => {
  s = await kantoStage();
  s.app.session.player = s.app.session.requirePlayer().with({ recap: recap as never });
  await s.finish('guardar', s.app.commands.dispatch({ type: 'game.save', slot: 'slot2' }));
  return { loading: s.app.commands.dispatch({ type: 'game.load', slot: 'slot2' }) };
};

describe('el resumen de la aventura', () => {
  it('bandas, frase y mapa en gris; al acabar vuelve el color y se puede andar', async () => {
    const { loading } = await again([scene([step(8), step(9), line('ArrivedInLocation')])]);
    await sees(s, 'Previously on your quest…1');
    expect([isOpen(), effects()]).toEqual([true, 1]);
    await sees(s, 'Arrived in PALLET TOWN.');
    // L no abre la ayuda, y las flechas no mueven a nadie.
    await s.press('l', 'down');
    expect(s.phaser.scene.isActive('HelpScene')).toBe(false);
    await sees(s, 'saved the game at this');
    expect(s.texts()).toContain('Previously on your quest…');
    await s.finish('la partida', loading, 1500);
    await s.run(2);
    expect([isOpen(), effects()]).toEqual([false, 0]);
    expect(s.app.session.requirePlayer().data.location).toMatchObject({ mapId: 'PalletTown_Frlg', position: { x: 10, y: 12 } });
    // El primer toque gira y el segundo anda.
    for (let i = 0; i < 2; i++) {
      await s.press('left');
      await s.run(40);
    }
    expect(s.app.session.requirePlayer().data.location.position.x).toBe(9);
    expect(s.errors).toEqual([]);
  });

  it('A pasa de escena; B lo deja y sale el cartel del mapa', async () => {
    const { loading } = await again([scene([line('ArrivedInLocation')]), scene([step(8), step(9), line('ArrivedInLocation')])]);
    await sees(s, 'Previously on your quest…2');
    await s.press('a');
    await sees(s, 'Previously on your quest…1');
    await s.press('b');
    await s.finish('la partida', loading, 1500);
    await s.run(30);
    expect(isOpen()).toBe(false);
    expect(s.texts()).toContain('PALLET TOWN');
    expect(s.errors).toEqual([]);
  });
});
