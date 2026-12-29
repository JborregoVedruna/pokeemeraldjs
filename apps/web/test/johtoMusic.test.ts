import { describe, expect, it } from 'vitest';
import { dataWith, hasJohto, JOHTO, startGame } from './harness';

const SAVE = 'johto/05-gym-bugsy';

describe.skipIf(!hasJohto)('la música de combate de Kanto en HeartGold', () => {
  /** Con qué tema empieza el primer combate salvaje al ir y venir por la hierba de ese mapa. */
  const themeAt = async (mapId: string, ...flags: string[]): Promise<string | undefined> => {
    const { width, tiles } = (await dataWith({}, JOHTO).getMap(mapId as never)).data;
    const i = tiles.findIndex((t, n) => t.behavior === 'tall_grass' && tiles[n + 1]?.behavior === 'tall_grass' && t.collision === 0 && tiles[n + 1]?.collision === 0);
    const g = await startGame(SAVE, {}, 7, {}, JOHTO);
    await g.moveTo(SAVE, { mapId, position: { x: i % width, y: Math.floor(i / width) }, facing: 'right' }, { flags: [...g.app.session.requirePlayer().data.flags, ...flags] });
    // El primer toque de cada lado solo gira.
    for (let n = 0; n < 200 && !g.events.some((e) => e.type === 'battle.started'); n++) await g.walk(...(n % 2 ? ['left', 'left'] as const : ['right', 'right'] as const));
    return g.songs.find((s) => s.startsWith('seq_gs_vs'));
  };

  it('cambia en Kanto al haber llegado a Ciudad Carmín', async () => {
    expect(await themeAt('Route6', 'FLAG_VISITED_VERMILION')).toBe('seq_gs_vs_norapoke_kanto');
    expect(await themeAt('Route6')).toBe('seq_gs_vs_norapoke');
    expect(await themeAt('Route29', 'FLAG_VISITED_VERMILION')).toBe('seq_gs_vs_norapoke');
  });
});
