import { describe, expect, it } from 'vitest';
import type { Direction } from '@pokejs/core';
import { dataWith, hasKanto, KANTO, kantoSaveNames, startGame, type Game, type Spot } from './harness';

/** Lo que pasa al dar un paso en las casillas raras: baldosas de teletransporte, puertas giratorias, agujeros y carteles. */
const player = (g: Game) => g.app.session.requirePlayer();
const spot = (mapId: string, x: number, y: number, facing: Spot['facing'] = 'up'): Spot => ({ mapId, position: { x, y }, facing });

it('la baldosa del gimnasio de Mossdeep teletransporta y deja a la gente como estaba', async () => {
  const game = await startGame('21c-gym-tate-liza');
  await game.moveTo('21c-gym-tate-liza', spot('MossdeepCity_Gym', 1, 22, 'down'));
  const people = [...game.app.session.objects.values()].map((o) => [o.x, o.y]);
  await game.walk('down');
  const now = player(game).position;
  expect(String(player(game).mapId)).toBe('MossdeepCity_Gym');
  // No está donde ha pisado, sino en la otra baldosa.
  expect(Math.abs(now.x - 1) + Math.abs(now.y - 23)).toBeGreaterThan(1);
  expect([...game.app.session.objects.values()].map((o) => [o.x, o.y])).toEqual(people);
});

it('una puerta giratoria gira al empujar un brazo y deja pasar', async () => {
  const game = await startGame('18c-gym-winona');
  const seen: Direction[] = [];
  // Alrededor de la primera puerta: desde las casillas que se puedan pisar, hacia ella.
  for (const [dx, dy, facing] of [[-1, 0, 'right'], [0, -1, 'down'], [-2, 0, 'right'], [1, 0, 'left'], [0, 1, 'up'], [-1, -1, 'right'], [-1, -1, 'down'], [0, -2, 'down']] as const) {
    await game.moveTo('18c-gym-winona', spot('FortreeCity_Gym', 6 + dx, 7 + dy, facing));
    const before = game.calls.filter((c) => c === 'rotateGate').length;
    const from = game.at();
    await game.walk(facing);
    if (game.calls.filter((c) => c === 'rotateGate').length === before) continue;
    seen.push(facing);
    // Si gira, se pasa.
    expect(game.at()).not.toBe(from);
  }
  expect(seen.length).toBeGreaterThan(0);
});

describe.skipIf(!hasKanto)('en Kanto', () => {
  it('andar hacia arriba contra un cartel lo lee', async () => {
    const game = await startGame(kantoSaveNames[8]!, {}, 7, {}, KANTO);
    await game.moveTo(kantoSaveNames[8]!, spot('CeladonCity_Condominiums_1F_Frlg', 8, 13));
    await game.walk('up');
    expect([game.said.length > 0, game.at()]).toEqual([true, 'CeladonCity_Condominiums_1F_Frlg 8,13']);
  });

  /** Con Fuerza activa y esas flags quitadas, delante de una roca que se ha llevado hasta ahí. */
  const pushing = async (at: Spot, without: string[], rock?: { id: number; x: number; y: number }): Promise<Game> => {
    const game = await startGame(kantoSaveNames.at(-1)!, {}, 7, {}, KANTO);
    const strength = (await dataWith({}, KANTO).getGameConfig()).field.strengthFlag;
    const flags = player(game).data.flags.filter((f) => !without.includes(f));
    await game.moveTo(kantoSaveNames.at(-1)!, at, { flags });
    game.app.session.player = player(game).setFlag(strength);
    if (rock) Object.assign(game.app.session.objects.get(rock.id)!, { x: rock.x, y: rock.y });
    game.app.session.player = player(game).setVar('VAR_MAP_SCENE_VICTORY_ROAD_1F', 0);
    await game.walk(at.facing);
    return game;
  };

  it('la roca que cae por un agujero aparece en el piso de abajo', async () => {
    const flag = 'FLAG_HIDE_SEAFOAM_B2F_BOULDER_1';
    const game = await pushing(spot('SeafoamIslands_B1F_Frlg', 21, 8, 'right'), ['FLAG_HIDE_SEAFOAM_B1F_BOULDER_1']);
    expect([player(game).hasFlag(flag), game.app.session.objects.get(1)!.visible]).toEqual([false, false]);
  });

  it('la roca sobre el botón de la Calle Victoria abre el paso', async () => {
    const game = await pushing(spot('VictoryRoad_1F_Frlg', 18, 16, 'right'), [], { id: 5, x: 19, y: 16 });
    expect(game.app.session.objects.get(5)).toMatchObject({ x: 20, y: 16 });
    // El guion de la casilla abre la pared y lo apunta.
    expect(player(game).getVar('VAR_MAP_SCENE_VICTORY_ROAD_1F')).toBe(100);
  });
});
