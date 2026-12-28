import { afterEach, describe, expect, it } from 'vitest';
import type { FeatureConfig, PadButton } from '@pokejs/pokeengine';
import { openMenu, pick, pocket, sees } from './kanto';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const inMenu = (): boolean => s.phaser.scene.isActive('MenuScene');
const flags = (...more: string[]) => (player: Record<string, unknown>): Record<string, unknown> => ({ ...player, flags: [...(player.flags as string[]), ...more] });
const MOVES: readonly PadButton[] = ['a', 'a', 'a', 'right', 'right', 'left', 'down', 'down', 'up', 'b', 'select', 'start', 'l', 'r'];

/** Abre una fila del menú START y se pasea por ella al azar, volviendo a entrar si se sale. Devuelve todo lo leído. */
const wander = async (row: string, { rounds = 6, frames = 700, buttons = MOVES } = {}): Promise<ReadonlySet<string>> => {
  const read = new Set<string>();
  for (let round = 0; round < rounds; round++) {
    await openMenu(s, row);
    await s.run(60);
    for (let i = 0; i < 6 && inMenu(); i++) {
      await s.explore(frames / 6, round * 10 + i + 1, buttons);
      for (const t of s.texts()) read.add(t);
    }
    await s.backToMap();
    // SELECT en el mapa deja un aviso a la vista.
    for (let i = 0; i < 4; i++) { await s.press('b'); await s.run(20); }
    expect(s.errors).toEqual([]);
    // Pasear no gasta ni pierde a nadie.
    expect(s.app.session.requirePlayer().data.party.length).toBeGreaterThan(0);
  }
  return read;
};

describe('la Pokédex', () => {
  const HGSS: FeatureConfig = { 'pokedex.hgss': true };
  it.each([
    ['la de Esmeralda', {}],
    ['la de HGSS', HGSS],
    ['la de HGSS, oscura y en minúsculas', { ...HGSS, 'pokedex.hgssDark': true, 'pokedex.hgssLowercase': true, 'pokedex.machinesByNumber': true, 'pokedex.hideUnseenEvolutions': true, 'pokedex.hideUnownedMethods': true, 'encounters.byTime': true }],
  ] as const)('%s: lista, fichas, zonas, gritos, tamaño y búsqueda', async (_, features) => {
    s = await at('26i-pokedex', { features: features as FeatureConfig });
    const read = await wander('POKéDEX', { rounds: 8, frames: 900 });
    expect(read.size).toBeGreaterThan(30);
  });
});

describe('el POKéNAV', () => {
  it('mapa, estado, cintas y llamadas', async () => {
    s = await at('26j-pokenav');
    expect((await wander('POKéNAV', { rounds: 8, frames: 900 })).size).toBeGreaterThan(20);
  });

  it('una llamada a alguien de la lista', async () => {
    s = await at('26j-pokenav');
    await openMenu(s, 'POKéNAV');
    await s.run(120);
    await s.press('down', 'down');
    await s.run(30);
    await s.press('a');
    await s.run(200);
    const list = s.texts();
    await s.press('a');
    await s.run(30);
    await s.press('a');
    await s.run(400);
    expect(s.texts()).not.toEqual(list);
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });
});

describe('otras pantallas del menú', () => {
  it('el Pase del Frente, con símbolos y sin ellos', async () => {
    s = await at('23-battle-frontier', { player: flags('FLAG_SYS_FRONTIER_PASS', 'FLAG_SYS_TOWER_SILVER', 'FLAG_SYS_TOWER_GOLD', 'FLAG_SYS_DOME_SILVER') });
    const { name } = s.app.session.requirePlayer().data;
    const read = await wander(name, { rounds: 6, buttons: ['a', 'a', 'left', 'right', 'up', 'down', 'up', 'left', 'b'] });
    expect([...read].some((t) => /SYMBOL/i.test(t))).toBe(true);
    // El cursor se mueve libre: manteniendo la cruceta.
    await openMenu(s, name);
    await s.run(60);
    for (const [button, frames] of [['left', 60], ['up', 40], ['a', 10], ['b', 10], ['right', 90], ['a', 60], ['right', 40], ['a', 40], ['b', 30], ['down', 60], ['a', 60]] as const) {
      s.pad.press(button);
      await s.run(frames);
      s.pad.release(button);
      await s.run(30);
    }
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });

  it('la ficha de entrenador, por las dos caras', async () => {
    s = await at('22-ever-grande');
    await wander(s.app.session.requirePlayer().data.name, { rounds: 2, buttons: ['a', 'left', 'a', 'b'] });
  });

  it('el DexNav: se elige, se registra y se busca', async () => {
    s = await at('15c-route117-grass', { features: { 'dexnav.enabled': true, 'dexnav.menuFlag': 'FLAG_SYS_POKEDEX_GET', 'dexnav.detectorFlag': 'FLAG_SYS_POKEDEX_GET', 'dexnav.searchLevels': true } });
    expect((await wander('DEXNAV', { rounds: 6, frames: 500 })).size).toBeGreaterThan(3);
  });

  it('el equipo y la ficha con todas sus páginas', async () => {
    s = await at('27h-evolutions');
    expect((await wander('POKéMON', { rounds: 10, frames: 800 })).size).toBeGreaterThan(30);
  });

  it('la mochila', async () => {
    s = await at('26k-bag');
    expect((await wander('BAG', { rounds: 10, frames: 800 })).size).toBeGreaterThan(30);
  });

  it('las opciones, con las teclas y las reglas de combate', async () => {
    s = await at('01-littleroot');
    // Sin elegir ni importar nada: solo mirar y cambiar.
    const read = await wander('OPTION', { rounds: 6, buttons: ['r', 'down', 'down', 'right', 'left', 'l', 'a', 'b'] });
    expect([...read]).toEqual(expect.arrayContaining(['TEXT SPEED']));
  });
});

describe('los Pokécubos', () => {
  it('se dan a comer desde el estuche: suben una cualidad y se gastan', async () => {
    s = await at('20-contest-lobby', { at: ['LilycoveCity', 20, 20, 'down'] });
    const before = s.app.session.requirePlayer().data;
    const count = (): number => s.app.session.requirePlayer().data.pokeblocks?.filter(Boolean).length ?? 0;
    const blocks = count();
    expect(blocks).toBeGreaterThan(0);
    await openMenu(s, 'BAG', 'CLOSE BAG');
    await pocket(s, 'KEY ITEMS');
    await pick(s, '{POKEBLOCK} Case', 'USE');
    await pick(s, 'USE');
    await s.run(90);
    await s.press('a');
    await sees(s, 'USE');
    await pick(s, 'USE');
    await s.run(120);
    for (let i = 0; i < 12 && count() === blocks; i++) { await s.press('a'); await s.run(90); }
    expect(count()).toBe(blocks - 1);
    const after = s.app.session.requirePlayer().data;
    expect(after.party[0]!.condition).not.toEqual(before.party[0]!.condition);
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });
});
