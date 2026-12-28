import { afterEach, describe, expect, it } from 'vitest';
import type { IRendererPort, PokemonData } from '@pokejs/pokeengine';
import { at, orders, playThrough } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

/** Lo que el juego le pide a la pantalla. */
const screen = (): Required<IRendererPort> => (s.app.scripts as unknown as { presenter: Required<IRendererPort> }).presenter;
const party = (): readonly PokemonData[] => s.app.session.requirePlayer().data.party;
const EFFECTS = ['hole', 'spin', 'fall', 'ash', 'geyser', 'escape_rope', 'teleport', 'fly', 'stairs_up_right', 'stairs_up_left', 'stairs_down_right', 'stairs_down_left', 'escalator_up', 'escalator_down'] as const;
/** Lo que devuelve algo mientras se pulsan botones. */
const answer = async <T>(what: string, work: Promise<T>, buttons?: Parameters<typeof playThrough>[3]): Promise<T> => {
  await playThrough(s, what, work, buttons);
  return work;
};

describe('irse y llegar', () => {
  it.each([['Esmeralda', false], ['Rojo Fuego', true]] as const)('todas las formas, en %s: el jugador acaba a la vista y en su sitio (el géiser lo echa a la derecha)', async (_, firered) => {
    s = firered ? await (await import('./kanto')).kantoStage() : await at('04-rustboro');
    const player = (s.phaser.scene.getScene('OverworldScene') as unknown as { player: Phaser.GameObjects.Sprite }).player;
    const { x, y } = player;
    for (const effect of EFFECTS) {
      await s.finish(`irse: ${effect}`, screen().playWarpEffect(effect, 'out'));
      // Al cambiar de mapa se le pone en su sitio.
      await screen().setObjectPosition('player', s.app.session.requirePlayer().position, 'down');
      await s.finish(`llegar: ${effect}`, screen().playWarpEffect(effect, 'in'));
      await s.run(30);
      expect([effect, player.visible, player.x, player.y]).toEqual([effect, true, x + (effect === 'geyser' ? 16 : 0), y]);
    }
    expect(s.errors).toEqual([]);
  });
});

describe('las escenas de los Pokémon', () => {
  const view = (canStop: boolean) => ({ mon: { ...party()[0]!, speciesId: 'mudkip' as never }, into: 'marshtomp', canStop, text: ['What? MUDKIP is evolving!'], music: {} });

  it('evolucionar: sin tocar nada acaba, y con B se para si se puede', async () => {
    s = await at('04-rustboro');
    const done = screen().playEvolution(view(false));
    await s.finish('evoluciona', done, 6000);
    expect(await done).toBe(true);
    await s.finish('se cierra', screen().closeEvolution());
    expect(await answer('se para', screen().playEvolution(view(true)), ['b'])).toBe(false);
    await s.finish('se cierra', screen().closeEvolution());
    expect(s.errors).toEqual([]);
  });

  it('la eclosión de un huevo', async () => {
    s = await at('04-rustboro');
    await playThrough(s, 'eclosiona', screen().playEggHatch('wynaut', false, 1, 'male'));
  });

  it('la pesca: a tiempo se engancha, y antes de tiempo o tarde se escapa', async () => {
    s = await at('06-dewford');
    const plan = { rounds: 1, dots: [3], bite: true, reelFrames: 60 } as never;
    const fish = (buttons: Parameters<typeof playThrough>[3]) => answer('pescar', screen().playFishing(plan, { bite: 'Oh! A bite!' }), buttons);
    expect(await fish((texts) => (texts.some((t) => t.includes('bite')) ? 'a' : 'l'))).toBe('hooked');
    expect(await fish(['a'])).not.toBe('hooked');
    const late = screen().playFishing(plan, { bite: 'Oh! A bite!' });
    await s.finish('se escapa', late);
    expect(await late).toBe('got_away');
    expect(s.errors).toEqual([]);
  });
});

describe('el Frente Batalla', () => {
  it('la Fábrica: se eligen tres distintos y luego se cambia uno', async () => {
    s = await at('23h-battle-factory');
    const six = [...party(), ...party()].slice(0, 6);
    const picked = await answer('el alquiler', screen().factorySelect(six), ['a', 'a', 'a', 'right', 'down', 'left']);
    expect(new Set(picked).size).toBe(3);
    const swap = await answer('el cambio', screen().factorySwap(six.slice(0, 3), six.slice(3)), ['a', 'a', 'a', 'right', 'down', 'left', 'b']);
    if (swap) expect([swap.player, swap.enemy].every((i) => i >= 0 && i < 3)).toBe(true);
  });

  it('elegir equipo antes de combatir', async () => {
    s = await at('23-battle-frontier');
    const picked = await answer('elegir', screen().bringPick({ bring: 6, pick: 3, player: party(), partner: null, opponents: [{ name: 'ANABEL', party: party() }], sheet: 'full' as never }), ['a', 'a', 'down', 'up', 'right', 'left', 'start']);
    expect(new Set(picked).size).toBe(picked.length);
    expect(picked).toHaveLength(3);
  });

  it('el confeti y el punto de luz de la Pirámide', async () => {
    s = await at('23j-battle-dome');
    await s.finish('el confeti', screen().playDomeConfetti());
    await s.run(400);
    await s.finish('la luz', screen().setLightRadius(32));
    await s.finish('el destello', screen().blendFlash(0x808080, 3, 2));
    expect(s.errors).toEqual([]);
  });
});

describe('la minería', () => {
  it('se excava hasta que se cae la pared o se saca todo', async () => {
    s = await at('16-fallarbor');
    await playThrough(s, 'la minería', orders(s, ['special', 'StartMining']), ['a', 'a', 'a', 'left', 'right', 'up', 'down', 'r', 'l']);
  });
});

describe('el final de la historia', () => {
  it('el Salón de la Fama y los créditos', async () => {
    s = await at('22c-hall-of-fame');
    let saved = 0;
    const team = party().map((m) => ({ speciesId: m.speciesId, level: m.level, nickname: m.nickname ?? 'X', personality: m.personality, shiny: m.shiny, gender: 'male', otId: 1 }));
    await playThrough(s, 'el Salón', screen().showHallOfFame({ team, playerName: 'Leo', gender: 'male', trainerId: 12345, playTimeMs: 3_600_000, caught: 5, seen: 9, entries: 1 } as never, { save: async () => void saved++ }), ['a']);
    expect(saved).toBe(1);
  });
});
