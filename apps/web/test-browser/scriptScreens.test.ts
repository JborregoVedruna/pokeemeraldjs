import { afterEach, describe, expect, it } from 'vitest';
import type { PadButton } from '@pokejs/pokeengine';
import { at, orders, playThrough, type Order } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const data = () => s.app.session.requirePlayer().data;
/** ¿Está el cursor en esa fila? */
const cursorOn = (row: string): boolean => Math.abs((s.labels().findLast((l) => l.text === row)?.y ?? NaN) - (s.labels().findLast((l) => l.text === '▶')?.y ?? NaN)) < 6;
const ALL: readonly PadButton[] = ['a', 'a', 'a', 'b', 'up', 'down', 'left', 'right'];
const play = (what: string, buttons: readonly PadButton[], ...list: Order[]): Promise<ReadonlySet<string>> => playThrough(s, what, orders(s, ...list), buttons);
const BERRIES = [{ itemId: 'oran_berry', quantity: 30 }, { itemId: 'pecha_berry', quantity: 30 }, { itemId: 'liechi_berry', quantity: 5 }];
const withBerries = (player: Record<string, unknown>): Record<string, unknown> => ({ ...player, inventory: { ...(player.inventory as object), berries: BERRIES } });

describe('los concursos', () => {
  it.each([0, 1, 2, 3, 4])('categoría %i: las cinco rondas, los resultados y el cuadro', async (category) => {
    s = await at('20-contest-lobby');
    s.app.session.player = s.app.session.requirePlayer().setVar('VAR_CONTEST_CATEGORY', category).setVar('VAR_CONTEST_RANK', 0);
    await play('el concurso', ['a', 'a', 'a', 'down', 'up', 'b'], ['setvar', 'VAR_0x8004', 0], ['special', 'TryEnterContestMon'], ['startcontest'], ['showcontestresults']);
    const { entry } = s.app.scripts.contest;
    expect([...entry!.standings!.place].sort()).toEqual([0, 1, 2, 3]);
    // Los cuatro quedan vistos en la Pokédex.
    expect(entry!.speciesIds.every((id) => data().pokedex.seen.includes(id as never))).toBe(true);
    await play('el cuadro del ganador', ['a'], ['showcontestpainting', 1 + category]);
  });
});

describe('la licuadora', () => {
  it.each([1, 2, 3])('con %i rivales: sale un Pokécubo y se gasta la baya', async (rivals) => {
    // Lejos del mostrador: si no, la primera A habla con quien atiende.
    s = await at('01-littleroot', { player: withBerries });
    const count = (): readonly number[] => [data().inventory.berries.reduce((n, b) => n + b.quantity, 0), data().pokeblocks?.filter(Boolean).length ?? 0];
    const [berries, blocks] = count();
    // Al preguntar si se hace otro, que no.
    await playThrough(s, 'la licuadora', orders(s, ['setvar', 'VAR_0x8004', rivals], ['special', 'DoBerryBlending']), (texts) => (count()[1]! > blocks! && texts.includes('NO') ? 'b' : 'a'));
    expect(count()).toEqual([berries! - 1, blocks! + 1]);
  });
});

describe('el Casino', () => {
  it.each([0, 3, 5])('la tragaperras %i', async (machine) => {
    s = await at('09-mauville', { player: (p) => ({ ...p, coins: 60 }) });
    let turns = 0;
    // Se juega un rato y se deja: B pregunta y se dice que sí.
    await playThrough(s, 'la tragaperras', orders(s, ['playslotmachine', machine]), (texts) => {
      turns++;
      if (texts.includes('Quit the game?')) return turns > 250 ? (cursorOn('YES') ? 'a' : 'up') : 'b';
      return turns > 250 ? (turns % 2 ? 'b' : 'a') : (['down', 'a', 'a', 'a'] as const)[turns % 4]!;
    });
    expect(data().coins).toBeGreaterThanOrEqual(0);
  });

  it('la ruleta', async () => {
    s = await at('09-mauville', { player: (p) => ({ ...p, coins: 30 }) });
    let turns = 0;
    await playThrough(s, 'la ruleta', orders(s, ['setvar', 'VAR_0x8004', 1], ['special', 'PlayRoulette']), (texts) => {
      turns++;
      if (texts.some((t) => t.includes('Keep playing?'))) return turns > 250 ? 'b' : 'a';
      return (['a', 'right', 'a', 'down', 'a'] as const)[turns % 5]!;
    });
    // Cada bola cuesta o da fichas.
    expect(data().coins).not.toBe(30);
  });
});

describe('pantallas que abre un guion', () => {
  it('un intercambio con alguien del juego: llega el suyo y se va el nuestro', async () => {
    s = await at('26f-trade');
    const before = data().party[0]!.uid;
    const read = await play('el intercambio', ['a'], ['setvar', 'VAR_0x8005', 0], ['special', 'GetInGameTradeSpeciesInfo'], ['setvar', 'VAR_0x8004', 0], ['special', 'CreateInGameTradePokemon'], ['special', 'DoInGameTradeScene']);
    expect(data().party.some((m) => m.uid === before)).toBe(false);
    expect([...read].some((t) => /sent over|bye-bye/i.test(t))).toBe(true);
  });

  it('el recordador de movimientos', async () => {
    s = await at('16-fallarbor');
    const known = data().party[0]!.moves.map((m) => m.moveId);
    await play('el recordador', ['a', 'a', 'a', 'down', 'right'], ['setmoverelearnerstate', 'MOVE_RELEARNER_LEVEL_UP_MOVES'], ['setvar', 'VAR_0x8004', 0], ['special', 'TeachMoveRelearnerMove']);
    expect(data().party[0]!.moves).toHaveLength(known.length);
  });

  it.each([[0, 'perfil'], [1, 'principio del combate'], [5, 'entrevista'], [9, 'frase de moda']])('las frases, tipo %i (%s)', async (type) => {
    s = await at('09-mauville');
    await playThrough(s, 'las frases', orders(s, ['setvar', 'VAR_0x8004', type], ['special', 'ShowEasyChatScreen']), [...ALL, 'start', 'select', 'l', 'r'], { limit: 60_000 });
  });

  it('el diploma de Hoenn y el nacional', async () => {
    s = await at('22j-diploma');
    await play('el diploma', ['a'], ['special', 'Special_ShowDiploma']);
  });

  it('el Salón de la Fama del PC', async () => {
    s = await at('22d-hall-of-fame-pc');
    await play('el PC del Salón', ['a', 'left', 'right', 'b'], ['special', 'AccessHallOfFamePC']);
  });

  it('los adornos: se colocan, se guardan y se tiran', async () => {
    s = await at('17b-secret-base');
    await play('los adornos', ALL, ['special', 'ShowSecretBaseDecorationMenu']);
  });

  it('los tiempos de la Colina Entrenador', async () => {
    s = await at('22q-trainer-hill-1f');
    await play('el tablón', ['a'], ['setvar', 'VAR_0x8004', 10], ['special', 'CallTrainerHillFunction']);
  });

  it('un adorno en la tienda', async () => {
    s = await at('18d-lilycove', { player: (p) => ({ ...p, money: 90_000 }) });
    await play('la tienda de adornos', ALL, ['pokemartdecoration', 'FortreeCity_DecorationShop_PokemartDecor_Desks']);
    expect(data().money).toBeLessThanOrEqual(90_000);
  });

  it('el teleférico, de ida y de vuelta', async () => {
    s = await at('22v-cable-car', { at: ['Route112_CableCarStation', 3, 6, 'up'] });
    for (const down of [0, 1]) {
      await play('el teleférico', ['b'], ['setvar', 'VAR_0x8004', down], ['special', 'CableCar']);
      await s.backToMap();
      expect(data().location.mapId).toBe(down ? 'Route112_CableCarStation' : 'MtChimney_CableCarStation');
    }
  });
});
