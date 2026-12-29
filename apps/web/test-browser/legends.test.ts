import { afterEach, expect, it } from 'vitest';
import { leaveTrail } from '../../../packages/pokeengine/src/overworld/FilmScreen';
import { tile } from '../../../packages/pokeengine/src/overworld/MapEffects';
import { at, orders, type Order } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

/** Las bailarinas, a la vista. */
const DANCERS: Order[] = [['clearflag', 'FLAG_HIDE_BELL_TOWER_SUMMIT_KIMONO_GIRLS'], ['clearflag', 'FLAG_HIDE_WHIRL_ISLANDS_BOTTOM_KIMONO_GIRLS'], ...[1, 2, 3, 4, 5].map((id): Order => ['addobject', id])];
/** Los lienzos de los efectos que se ven ahora. */
const shown = (): string[] => s.phaser.scene.getScene('OverworldScene').children.list.flatMap((o) => (o as { texture?: { key: string } }).texture?.key ?? []).filter((key) => key.startsWith('mapeffect:'));

it.each([['BellTowerRoof', 10, 13, 'Script_D17R0110_006'], ['WhirlIslandsB3FLugiaCave', 13, 30, 'Script_D40R0107_005']] as const)('la llegada en %s se juega entera y no deja nada puesto', async (map, x, y, script) => {
  s = await at('johto/18-ho-oh', { heartgold: true, at: [map, x, y, 'up'] });
  let [over, most] = [false, 0];
  const done = orders(s, ...DANCERS, ['call', script]).then(() => { over = true; }, (e: unknown) => { s.errors.push(String(e)); over = true; });
  // Se van pasando los mensajes hasta que acaba, contando cuánto se ve a la vez.
  for (let used = 0; !over && used < 12_000; used += 40) {
    await s.run(36);
    await s.press('a');
    // La música se apaga con el reloj de verdad: se le deja un poco.
    await new Promise((resolve) => { setTimeout(resolve, 15); });
    most = Math.max(most, shown().length);
  }
  await done;
  expect(over).toBe(true);
  // La campana, las de las esquinas y lo que pasa por delante.
  expect(most).toBeGreaterThanOrEqual(3);
  expect([shown(), s.errors]).toEqual([[], []]);
}, 300_000);

it('los demás efectos: se ven en su sitio y se quitan solos o cuando toca', async () => {
  s = await at('johto/14-rocket-hideout', { heartgold: true });
  const { effects } = (await s.app.queries.gameConfig()).mapStage!;
  for (const name of ['trap_electric', 'trap_poison', 'trap_rock', 'wing_rainbow_open', 'wing_rainbow', 'wing_silver_close', 'lighthouse']) {
    const index = effects.findIndex((e) => e.scene === `map_${name}`);
    const done = orders(s, ['setvar', 'VAR_0x8005', 1], ['setvar', 'VAR_0x8004', index], ['special', 'ShowMapEffect'], ['waitstate']);
    await s.until(name, () => shown().length > 0, 300);
    await s.run(20);
    await s.finish(name, done, 900);
    // El que se repite se queda hasta que lo quitan.
    expect(shown()).toHaveLength(effects[index]!.loop ? 1 : 0);
    await s.finish('quitarlo', orders(s, ['setvar', 'VAR_0x8004', index], ['special', 'HideMapEffect'], ['waitstate']));
    expect(shown()).toEqual([]);
  }
  // Uno que no existe no hace nada.
  await s.finish('ninguno', orders(s, ['setvar', 'VAR_0x8004', 200], ['special', 'ShowMapEffect'], ['waitstate'], ['setvar', 'VAR_0x8004', 200], ['special', 'DescendObject'], ['waitstate']));
  expect([shown(), s.errors]).toEqual([[], []]);
}, 120_000);

it('el rastro mezcla cada fotograma con lo que quedaba del anterior', () => {
  const [screen, before] = [Uint8ClampedArray.of(100, 0), Uint8ClampedArray.of(200, 80)];
  leaveTrail(screen, before, 0.25);
  // Un cuarto de lo de antes; y el resultado es lo de antes para el siguiente.
  expect([[...screen], [...before]]).toEqual([[125, 20], [125, 20]]);
});

it('un dibujo repetido tapa toda la pantalla, se corra lo que se corra', () => {
  const corners: number[][] = [];
  tile({ drawImage: ((...args: unknown[]) => { corners.push(args.slice(5, 7) as number[]); }) as never }, new Image(), { x: 0, y: 0, size: 256 }, 10, -300);
  // Corrido diez puntos a la derecha y trescientos hacia arriba, que es lo mismo que cuarenta y cuatro.
  expect(corners).toEqual([[-246, -44], [10, -44]]);
});
