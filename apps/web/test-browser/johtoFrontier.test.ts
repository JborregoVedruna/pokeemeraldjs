import { afterEach, describe, expect, it } from 'vitest';
import { at, orders } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

/** Los dibujos con esa textura que se ven en el mapa. */
const drawn = (key: string): Phaser.GameObjects.Sprite[] =>
  s.phaser.scene.getScenes(true).flatMap((scene) => scene.children.list).filter((o) => (o as Phaser.GameObjects.Sprite).texture?.key === key) as Phaser.GameObjects.Sprite[];

type Presenter = { battleTransition(view: object): Promise<void>; playParticles(g: string, e: string, m: boolean): Promise<void>; waitParticles(): Promise<void>; clearParticles(g: string): Promise<void> };
const presenter = (): Presenter => (s.app.scripts as unknown as { presenter: Presenter }).presenter;

describe('el Frente Batalla de HeartGold', () => {
  it('los récords salen en su ventana, y se cierran con un botón', { timeout: 120_000 }, async () => {
    s = await at('johto/29-red', { heartgold: true, at: ['PokeathlonDomeInterior1F', 8, 9, 'up'] });
    const { flow } = (s.app.scripts as unknown as { challenges: { flow: { run(name: string, args: readonly number[], silent: boolean): Promise<unknown> } } }).challenges;
    for (const [i, title] of ['BATTLE TOWER', 'BATTLE FACTORY', 'BATTLE HALL', 'BATTLE CASTLE', 'BATTLE ARCADE'].entries()) {
      const shown = flow.run('records', [i, 0], false);
      await s.until('sale', () => s.texts().includes(title), 300);
      await s.press('a');
      await s.finish('se cierra', shown, 300);
      expect(s.texts()).not.toContain(title);
    }
    expect(s.errors).toEqual([]);
  });

  it('las partículas de una sala: unas acaban solas y otras siguen hasta que se quitan', { timeout: 120_000 }, async () => {
    s = await at('johto/29-red', { heartgold: true, at: ['PokeathlonDomeInterior1F', 8, 9, 'up'] });
    // La entrada del jefe de la Fábrica: un estallido, humo y chispas.
    await s.finish('salen', Promise.all(['0', '1', '2'].map((n) => presenter().playParticles('5', n, false))), 600);
    await s.finish('acaban', presenter().waitParticles(), 300);
    void Promise.all(['0', '1', '2'].map((n) => presenter().playParticles('5', n, false)));
    await s.finish('acaban', presenter().waitParticles(), 300);
    expect(drawn('particles/5_1.png')).toEqual([]);
    // Las del Castillo no paran, y por ellas no se espera; en espejo, al revés.
    await s.finish('salen', orders(s, ['particles', 'play', 6, 0, 1]), 600);
    await s.finish('no se espera', orders(s, ['particles', 'wait']), 60);
    await s.run(400);
    expect(drawn('particles/6_0.png').some(({ visible, flipX }) => visible && flipX)).toBe(true);
    await s.finish('se quitan', orders(s, ['particles', 'clear', 6]), 60);
    expect(drawn('particles/6_0.png')).toEqual([]);
    // Las que no existen no hacen nada.
    await s.finish('nada', presenter().playParticles('99', '0', false), 60);
    expect(s.errors).toEqual([]);
  });

  it('el jefe se presenta con su franja, el «VS», su retrato y su nombre', { timeout: 180_000 }, async () => {
    for (const [picture, name] of [['tower', 'PALMER'], ['castle', 'DARACH'], ['hall', 'ARGENTA'], ['arcade', 'DAHLIA'], ['factory', 'THORTON']] as const) {
      // Cada uno desde un mapa recién abierto: al acabar, la pantalla se queda en negro para el combate.
      s = await at('johto/29-red', { heartgold: true, at: ['PokeathlonDomeInterior1F', 8, 9, 'up'] });
      const shown = presenter().battleTransition({ id: 'showcase', showcase: { picture, name } });
      let seen = false;
      let done = false;
      void shown.then(() => { done = true; });
      for (let n = 0; n < 20 && !done; n++) {
        await s.run(10);
        if (!seen && s.phaser.scene.getScenes(true).some((scene) => scene.children.list.some((o) => (o as { alpha?: number; text?: string }).alpha === 1 && JSON.stringify((o as { text?: string }).text ?? '').includes(name)))) seen = true;
      }
      await s.finish('acaba', shown, 600);
      expect(seen).toBe(true);
      expect(s.errors).toEqual([]);
      s.destroy();
    }
  });
});
