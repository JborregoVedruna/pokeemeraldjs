import { afterEach, describe, expect, it } from 'vitest';
import { go, kantoStage, sees } from './kanto';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

describe('la mochila en combate', () => {
  it('lo que no haría nada se avisa, se vuelve a la mochila y no se gasta', async () => {
    s = await kantoStage({ items: [{ itemId: 'potion', quantity: 2 }] });
    const scripts = s.app.scripts as unknown as { startBattle(wild: object, how: object): Promise<void> };
    void scripts.startBattle({ slot: { speciesId: 'pidgey', minLevel: 2, maxLevel: 2, rate: 1 }, level: 2, method: 'land' }, { canEscape: true });
    await s.until('se puede elegir', () => s.texts().includes('Bag'), 3000);
    await s.run(30);
    await go(s, ['right', 'a'], 'CLOSE BAG');
    // La Poción, USAR y el primero del equipo, que está entero.
    await go(s, ['a', 'a']);
    await s.run(60);
    await go(s, ['a']);
    await sees(s, "It won't have any effect.");
    await go(s, ['a'], 'CLOSE BAG');
    expect(s.app.session.requirePlayer().data.inventory.items).toEqual([{ itemId: 'potion', quantity: 2 }]);
    await go(s, ['b']);
    await s.until('se vuelve a elegir', () => s.texts().includes('Run') && !s.texts().includes('CLOSE BAG'));
    expect(s.app.session.battle?.turn ?? 0).toBeLessThanOrEqual(1);
    expect(s.errors).toEqual([]);
  });
});

describe('el museo', () => {
  it('el fósil se ve en su marco y se quita', async () => {
    s = await kantoStage({}, {}, { at: ['PewterCity_Museum_1F_Frlg', 5, 5, 'up'] });
    const shown = (): boolean => s.phaser.textures.exists('asset:exhibits/kabutops.png') && s.phaser.scene.getScene('OverworldScene').children.list.some((o) => (o as Phaser.GameObjects.Image).texture?.key === 'asset:exhibits/kabutops.png');
    const done = s.app.scripts.run('PewterCity_Museum_1F_EventScript_KabutopsFossil');
    await s.until('se ve el fósil', shown);
    await s.until('hay texto', () => s.texts().length > 0);
    for (let i = 0; i < 12 && shown(); i++) await go(s, ['a']);
    expect(shown()).toBe(false);
    await s.finish('el guion', done);
    expect(s.errors).toEqual([]);
  });
});

describe('el laboratorio de Oak', () => {
  it('el inicial sale en su ventana mientras se pregunta, y se quita', async () => {
    s = await kantoStage({}, { party: [], vars: { VAR_MAP_SCENE_PALLET_TOWN_PROFESSOR_OAKS_LAB: 2 } }, { at: ['PalletTown_ProfessorOaksLab_Frlg', 9, 5, 'up'] });
    const pictures = (): number => s.phaser.scene.getScene('OverworldScene').children.list.filter((o) => /front/.test((o as Phaser.GameObjects.Image).texture?.key ?? '')).length;
    await go(s, ['a']);
    await s.until('sale el Pokémon', () => pictures() === 1);
    for (let i = 0; i < 40 && s.app.session.requirePlayer().data.party.length === 0; i++) await go(s, ['a']);
    expect(s.app.session.requirePlayer().data.party.map((m) => String(m.speciesId))).toEqual(['squirtle']);
    expect(pictures()).toBe(0);
    expect(s.errors).toEqual([]);
  });
});
