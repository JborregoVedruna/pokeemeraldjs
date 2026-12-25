import { afterEach, describe, expect, it } from 'vitest';
import { go, kantoStage, openMenu, pick, pocket, sees } from './kanto';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const KEY = { key_items: [{ itemId: 'fame_checker', quantity: 1 }] };
const known = (): unknown => s.app.session.requirePlayer().data.dossier;
const closed = (): Promise<void> => s.until('se cierra', () => !s.phaser.scene.isActive('MenuScene'));

describe('el Memorín', () => {
  it('se abre desde la mochila: al empezar solo está Oak, sin notas', async () => {
    s = await kantoStage(KEY);
    await openMenu(s, 'BAG', 'CLOSE BAG');
    await pocket(s, 'KEY ITEMS');
    await pick(s, 'Fame Checker', 'is selected');
    await pick(s, 'USE', 'OAK');
    // Sin notas no hay nada que mirar: A no hace nada y CANCELAR lo cierra.
    await go(s, ['a']);
    await go(s, ['down'], 'will be');
    await go(s, ['a'], 'CLOSE BAG');
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });

  it('las notas se leen, se recorren con las flechas y START enseña la foto', async () => {
    s = await kantoStage(KEY, { registeredItem: 'fame_checker', dossier: { oak: { look: 'color', notes: 63 }, daisy: { look: 'silhouette', notes: 0b000101 }, brock: { look: 'color', notes: 0 } } });
    await go(s, ['select'], 'DAISY');
    await go(s, ['a']);
    await s.run(300);
    const first = s.texts().join('|');
    // Con todo escrito, A vuelve a leer la nota.
    await go(s, ['a', 'right']);
    await s.run(300);
    expect(s.texts().join('|')).not.toBe(first);
    await go(s, ['left', 'left', 'down', 'up', 'b']);
    // La foto de Oak, con todas sus notas, trae un mensaje suyo; A lo repite.
    await go(s, ['start']);
    await s.run(200);
    const quote = s.texts().join('|');
    await go(s, ['a', 'a']);
    await s.run(200);
    // La silueta no dice nada.
    await go(s, ['down']);
    await s.run(120);
    expect(s.texts().join('|')).not.toBe(quote);
    // Y con la foto delante también se llega a CANCELAR.
    await go(s, ['down', 'down'], 'will be');
    await go(s, ['up', 'up', 'b']);
    await s.run(60);
    // En una nota que no se tiene no hay nada que leer.
    await go(s, ['a', 'right']);
    await s.run(40);
    await go(s, ['a', 'b']);
    await go(s, ['start']);
    await s.run(60);
    await go(s, ['start']);
    await s.run(60);
    await go(s, ['select']);
    await closed();
    expect(s.errors).toEqual([]);
  });

  it('las notas las da la gente: el cartel de un gimnasio y una revista', async () => {
    s = await kantoStage(KEY);
    void s.app.scripts.run('VermilionCity_EventScript_GymSign');
    await sees(s, 'LT. SURGE');
    await s.backToMap();
    void s.app.scripts.run('ViridianCity_School_EventScript_PokemonJournal');
    await s.run(120);
    await s.backToMap();
    expect(known()).toMatchObject({ ltsurge: { look: 'silhouette', notes: 1 }, oak: { look: 'color', notes: 8 }, daisy: { look: 'silhouette', notes: 8 } });
    expect(s.errors).toEqual([]);
  });
});
