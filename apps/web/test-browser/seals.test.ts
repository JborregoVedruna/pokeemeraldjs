import { afterEach, describe, expect, it } from 'vitest';
import { moveCapsule, sealAt } from '../../../packages/pokeengine/src/overworld/SealCaseScreen';
import { go, sees } from './kanto';
import { at, orders } from './play';
import type Phaser from 'phaser';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

describe('los sellos de las Poké Balls', () => {
  it('el cursor va por las cápsulas y la mano coge el sello de más arriba', () => {
    expect([moveCapsule(0, 'left', 12), moveCapsule(11, 'right', 12), moveCapsule(1, 'up', 12), moveCapsule(9, 'down', 12), moveCapsule(3, 'a', 12)]).toEqual([11, 0, 9, 1, 3]);
    const seals = [{ id: 1, x: 0, y: 0 }, { id: 2, x: 4, y: 0 }, { id: 3, x: 40, y: 0 }];
    expect([sealAt(seals, 2, 0), sealAt(seals, -9, 0), sealAt(seals, 20, 20)]).toEqual([1, 0, -1]);
  });

  it('se pegan, se prueban, se guardan y se le ponen a un Pokémon', async () => {
    s = await at('johto/06-goldenrod', { heartgold: true });
    const { seals } = s.app.scripts;
    for (const [id, count] of [[1, 3], [8, 2], [50, 1], [43, 2], [29, 3], [33, 4], [37, 1], [60, 1], [80, 2]] as const) await seals.give(id, count);
    let open = true;
    const box = seals.open().then(() => { open = false; });
    await s.run(120);
    await go(s, ['a']);
    await sees(s, 'EDIT');
    await go(s, ['a']);
    await s.run(60);
    await sees(s, 'Heart Seal A');
    // El corazón, en medio; la estrella, a la derecha; y la letra se coge y se devuelve.
    await go(s, ['a', 'up', 'up', 'up', 'up', 'a', 'left']);
    // Vuelta a la caja por la izquierda, y otros dos.
    for (let i = 0; i < 20; i++) await s.press('left');
    await go(s, ['up', 'up', 'left', 'left']);
    await go(s, ['start']);
    await sees(s, 'PREVIEW');
    await go(s, ['a']);
    await s.run(200);
    await go(s, ['start', 'down', 'a']);
    await sees(s, 'Finished');
    await go(s, ['a']);
    await s.run(60);
    const player = () => s.app.session.requirePlayer().data;
    expect(player().sealCase?.capsules[0]).toEqual([{ id: 1, x: 0, y: -32 }]);
    // Ya tiene sellos: se le pone al segundo del equipo.
    await go(s, ['a']);
    await sees(s, 'SET');
    await go(s, ['a']);
    await s.run(120);
    await go(s, ['down', 'a']);
    await s.run(160);
    expect(player().party.map((mon) => mon.capsule?.id)).toEqual([undefined, 0, undefined]);
    await go(s, ['b']);
    await s.finish('las cápsulas', box);
    expect(open).toBe(false);
  });

  it('se quitan, se cambian de sitio, se avisa si no quedan y se puede salir sin guardar', async () => {
    s = await at('johto/06-goldenrod', { heartgold: true });
    const { seals } = s.app.scripts;
    const player = () => s.app.session.requirePlayer().data;
    await seals.give(1, 9);
    // La primera cápsula, llena y puesta; el noveno sello ya no cabe.
    const full = Array.from({ length: 8 }, (_, i) => ({ id: 1, x: i * 10 - 35, y: 0 }));
    s.app.session.player = s.app.session.requirePlayer().with({ sealCase: { ...seals.box, capsules: [full] }, party: player().party.map((mon, i) => (i === 0 ? { ...mon, capsule: { id: 0, seals: full } } : mon)) });
    const box = seals.open();
    await s.run(120);
    await go(s, ['a', 'down', 'a']);
    await s.run(60);
    await go(s, ['a']);
    await sees(s, 'no more room');
    // Se va a la cápsula, se despega uno, se suelta fuera, y se sale sin guardar.
    await go(s, ['right', 'right', 'a', 'b', 'l', 'r', 'down', 'left', 'b']);
    await sees(s, 'YES');
    await go(s, ['b', 'b', 'a']);
    await s.run(60);
    expect(player().sealCase?.capsules[0]).toHaveLength(8);
    // SHIFT: la primera pasa a la segunda, y su Pokémon con ella. Luego se la quita.
    await go(s, ['a', 'down', 'down', 'a']);
    await sees(s, 'Switch with');
    await go(s, ['right', 'a']);
    await sees(s, 'switched');
    expect([player().sealCase?.capsules.map((c) => c.length), player().party[0]?.capsule?.id]).toEqual([[0, 8], 1]);
    await go(s, ['a', 'a', 'a']);
    await sees(s, 'removed');
    expect(player().party[0]?.capsule).toBeUndefined();
    await go(s, ['a', 'b']);
    await s.finish('las cápsulas', box);
    expect(s.errors).toEqual([]);
  });

  it('en el combate, la bola suelta los sellos en vez de sus partículas', async () => {
    s = await at('johto/06-goldenrod', { heartgold: true });
    const seals = [{ id: 1, x: 0, y: -40 }, { id: 50, x: -20, y: 0 }, { id: 80, x: 0, y: 58 }];
    const { player } = s.app.session;
    s.app.session.player = player?.with({ party: player.data.party.map((mon, i) => (i === 0 ? { ...mon, capsule: { id: 0, seals } } : mon)) }) ?? null;
    void orders(s, ['trainerbattle_no_intro', 'TRAINER_BEAUTY_CHARLOTTE', 'Common_EventScript_Done']);
    /** Las láminas de los sellos que se están viendo. */
    const seen = new Set<string>();
    await s.until('empieza el combate', () => s.phaser.scene.isActive('BattleScene'));
    for (let i = 0; i < 300 && !s.texts().some((t) => t.includes('What will')); i++) {
      await s.press('a');
      await s.run(4);
      if (s.phaser.scene.isActive('BattleScene')) for (const o of s.phaser.scene.getScene('BattleScene').children.list) if ('texture' in o && String((o as Phaser.GameObjects.Sprite).texture.key).startsWith('seals/')) seen.add((o as Phaser.GameObjects.Sprite).texture.key);
    }
    // Los de Charlotte (pétalos) y los tres del jugador.
    expect(seen.size).toBeGreaterThanOrEqual(4);
    expect(s.errors).toEqual([]);
  });
});
