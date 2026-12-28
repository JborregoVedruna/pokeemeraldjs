import { afterEach, describe, expect, it } from 'vitest';
import { startStage, type Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const playing = (): boolean => s.app.session.currentMap !== null && s.app.session.mode === 'overworld' && s.phaser.scene.isActive('OverworldScene') && !s.phaser.scene.isActive('MenuScene');
/** Pulsa un botón cada poco hasta que pase algo. */
const keep = async (what: string, button: 'a' | 'start', test: () => boolean, max = 1500): Promise<void> => {
  for (let i = 0; i < max && !test(); i++) { await s.press(button); await s.run(12); }
  await s.until(what, test, 1);
};
const has = (text: string): boolean => s.texts().some((t) => t.includes(text));

describe.each([['Esmeralda', {}], ['Rojo Fuego', { firered: true }], ['HeartGold', { heartgold: true }]] as const)('el principio de %s', (_, game) => {
  it('la película entera, la portada y otra vez la película si nadie pulsa nada', async () => {
    s = await startStage(game);
    await s.run(14_000);
    expect(s.errors).toEqual([]);
    expect(s.phaser.scene.isActive('MenuScene')).toBe(true);
    expect(has('NEW GAME')).toBe(false);
    // Midiendo la cobertura, la de Rojo Fuego (compilada) va mucho más despacio.
  }, 1_200_000);

  it('partida nueva: la presentación, el nombre y al mapa; guardada, sale CONTINUE y se puede seguir', async () => {
    s = await startStage(game);
    await keep('el menú principal', 'start', () => has('NEW GAME'));
    // Las opciones también se abren desde aquí.
    await s.run(60);
    await s.press('down', 'down', 'a');
    await s.until('las opciones', () => has('TEXT SPEED'));
    await s.press('b');
    await s.until('vuelve el menú', () => has('NEW GAME') && !has('TEXT SPEED'));
    await s.run(60);
    await s.press('up', 'up', 'a');
    await keep('empieza la partida', 'a', playing);
    const { data } = s.app.session.requirePlayer();
    expect(data.name.length).toBeGreaterThan(0);
    expect(data.party).toEqual([]);
    expect(s.errors).toEqual([]);
    await s.finish('guardar', s.app.commands.dispatch({ type: 'game.save', slot: 'slot2' }));
    s.destroy();

    s = await startStage(game);
    await keep('el menú principal', 'start', () => has('CONTINUE'));
    expect(s.texts()).toContain(data.name);
    await s.run(60);
    await s.press('a');
    await keep('sigue la partida', 'a', playing);
    expect(s.app.session.requirePlayer().data).toMatchObject({ name: data.name, gender: data.gender, location: { mapId: data.location.mapId } });
    expect(s.errors).toEqual([]);
  });
});
