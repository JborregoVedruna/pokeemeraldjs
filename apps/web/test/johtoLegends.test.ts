import { describe, expect, it } from 'vitest';
import { TilePosition, type CameraSpot, type Film, type MapDescent, type MapStage } from '@pokejs/core';
import { JOHTO, badTexts, hasJohto, startGame } from './harness';

/** Juega un guion en un mapa y dice, en orden, lo que se ve encima de él. */
const watch = async (map: string, x: number, y: number, ...scripts: readonly string[]) => {
  const seen: string[] = [];
  const game = await startGame('johto/18-ho-oh', {
    playFilm: async (film: Film) => { seen.push(`película ${film.shots.map((s) => s.scene.replace(/_(day|evening|night)$/, '')).join('+')}`); },
    showMapEffect: async (stage: MapStage, index: number, object?: number) => { seen.push(`+${stage.effects[index]?.scene}${stage.effects[index]?.onObject ? `@${object}` : ''}`); },
    hideMapEffect: async (stage: MapStage, index: number) => { seen.push(`-${stage.effects[index]?.scene ?? 'todo'}`); },
    panCamera: async (spot: CameraSpot | null) => { seen.push(spot ? `cámara ${spot.x},${spot.y}` : 'cámara al jugador'); },
    flyDown: async (descent: MapDescent) => { seen.push(`baja ${descent.object}`); },
  } as never, 1, {}, JOHTO);
  game.app.session.player = game.app.session.requirePlayer().moveTo(map as never, TilePosition.of(x, y), 'up');
  for (const script of scripts) await game.app.scripts.run(script, null);
  expect(badTexts(game.said)).toEqual([]);
  return seen;
};

describe.runIf(hasJohto)('lo que se ve encima del mapa', () => {
  it('la llegada de Ho-Oh: la campana, las hojas, la película y él bajando', async () => {
    const seen = await watch('BellTowerRoof', 10, 13, 'Script_D17R0110_006');
    expect(seen[0]).toBe('+map_bell_rise');
    expect(seen).toEqual(expect.arrayContaining(['+map_leaves', '+map_bells_tower', '-todo', 'película ho_oh0+ho_oh1', 'baja 6', '+map_arrival_tower']));
    expect(seen.indexOf('película ho_oh0+ho_oh1')).toBeLessThan(seen.indexOf('baja 6'));
    // Y al final la cámara vuelve con el jugador.
    expect(seen.filter((s) => s.startsWith('cámara')).at(-1)).toBe('cámara al jugador');
  });

  it('la de Lugia: las olas, el brillo del ojo y la película de la cascada', async () => {
    const seen = await watch('WhirlIslandsB3FLugiaCave', 13, 30, 'Script_D40R0107_005');
    expect(seen).toEqual(expect.arrayContaining(['+map_waves', '+map_bells_cave', '+map_eye', 'película lugia', 'baja 6', '+map_arrival_cave']));
    expect(seen.filter((s) => s.startsWith('cámara')).at(-1)).toBe('cámara al jugador');
  });
});
