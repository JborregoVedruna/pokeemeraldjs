import { afterEach, describe, expect, it } from 'vitest';
import { helpTopics, type HelpData } from '@pokejs/core';
import { go, kantoStage, openMenu, pick, sees } from './kanto';
import { startStage, type Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const SEEN = { flags: ['FLAG_SYS_SAW_HELP_SYSTEM_INTRO', 'FLAG_SYS_POKEMON_GET', 'FLAG_SYS_POKEDEX_GET'] };
const isOpen = (): boolean => s.phaser.scene.isActive('HelpScene');

describe('la ayuda con L y R', () => {
  it('la primera vez saluda; luego temas, preguntas y respuesta, y L la cierra sin reabrirla', async () => {
    s = await kantoStage({}, { flags: [] });
    await go(s, ['l'], 'NEXT');
    expect(s.app.session.requirePlayer().hasFlag('FLAG_SYS_SAW_HELP_SYSTEM_INTRO')).toBe(true);
    // El juego está parado: las flechas no mueven al jugador.
    const before = s.app.session.requirePlayer().data.location;
    await go(s, ['down', 'a'], 'EXIT');
    await go(s, ['a'], 'CANCEL');
    await go(s, ['a', 'b'], 'CANCEL');
    await go(s, ['l']);
    expect(isOpen()).toBe(false);
    await s.run(30);
    expect(isOpen()).toBe(false);
    expect(s.app.session.requirePlayer().data.location).toEqual(before);
    // Ya no saluda otra vez.
    await go(s, ['r'], 'EXIT');
    await go(s, ['b']);
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });

  it('en cada pantalla, la suya; el menú START explica cada opción', async () => {
    s = await kantoStage({}, SEEN);
    await go(s, ['start'], 'EXIT');
    const note = (): string => s.labels().filter((l) => l.y === 125).map((l) => l.text).join('');
    const first = note();
    expect(first.length).toBeGreaterThan(10);
    await go(s, ['down']);
    expect(note()).not.toBe(first);
    await pick(s, 'BAG', 'CLOSE BAG');
    await go(s, ['r'], 'EXIT');
    await go(s, ['r', 'b']);
    await s.until('se cierra la mochila', () => !s.texts().includes('CLOSE BAG'));
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });

  it('en OPCIONES, L y R pasan de página y no abren la ayuda', async () => {
    s = await kantoStage({}, SEEN);
    await openMenu(s, 'OPTION', 'TEXT SPEED');
    await go(s, ['r']);
    await s.run(20);
    expect(isOpen()).toBe(false);
    expect(s.texts()).not.toContain('TEXT SPEED');
    await go(s, ['l'], 'TEXT SPEED');
    await s.backToMap();
  });

  it('en combate se abre la del combate; en la transición, no', async () => {
    s = await kantoStage({}, SEEN);
    void (s.app.scripts as unknown as { startBattle(o: unknown): Promise<unknown> }).startBattle({ slot: { speciesId: 'pidgey', minLevel: 5, maxLevel: 5, rate: 20 }, level: 5, method: 'land' });
    await s.run(5);
    await go(s, ['r']);
    expect(isOpen()).toBe(false);
    await sees(s, 'What will');
    await go(s, ['r'], 'EXIT');
    const data = s.phaser.cache.json.get('help') as HelpData;
    expect(s.labels().filter((l) => l.x === 24)).toHaveLength(helpTopics(data, 'battle.wild').length + 1);
    await go(s, ['r'], 'What will');
    expect(isOpen()).toBe(false);
    expect(s.errors).toEqual([]);
  });

  it('todos sus textos caben en la pantalla', async () => {
    s = await kantoStage({}, SEEN);
    await go(s, ['l'], 'EXIT');
    const { GbaText, text } = await import('@pokejs/pokeengine');
    const scene = s.phaser.scene.getScene('HelpScene');
    const data = s.phaser.cache.json.get('help') as HelpData;
    const size = (key: string): { width: number; height: number } => {
      const t = new GbaText(scene, 0, 0, text(key, { PLAYER: 'WWWWWWW', STR_VAR_1: 'SOMEONE' }), { font: 'short', lineSpacing: 1 });
      const { width, height } = t;
      t.destroy();
      return { width, height };
    };
    const keys = [...new Set(Object.values(data.places).flatMap((place) => Object.entries(place).flatMap(([topic, ids]) => ids.map((id) => `help.${topic}.${id}`))))];
    expect(keys.length).toBeGreaterThan(100);
    expect(keys.filter((k) => size(k).width > 208 || size(`${k}.answer`).width > 210 || size(`${k}.answer`).height > 112)).toEqual([]);
  });

  it('Esmeralda no tiene ayuda: L y R no hacen nada', async () => {
    s = await startStage({ save: '05-gym-roxanne' });
    await s.run(60);
    await go(s, ['l', 'r', 'start'], 'EXIT');
    expect(isOpen()).toBe(false);
    expect(s.labels().filter((l) => l.y === 125)).toEqual([]);
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });
});
