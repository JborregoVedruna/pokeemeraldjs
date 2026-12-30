import type { BattleState } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { startGame, type Game } from './harness';
import { orders, type Order } from './orders';

/** Las órdenes de expansion para guiones propios: crear Pokémon, elegir a uno que valga y los códigos que se escriben. */
const player = (g: Game) => g.app.session.requirePlayer();
/** Ejecuta las órdenes y deja esas variables temporales donde se puedan leer. */
const read = async (g: Game, from: readonly string[], ...list: Order[]): Promise<number[]> => {
  await orders(g, ...list, ...from.map((name, i): Order => ['copyvar', `VAR_ROUTE10${i + 1}_STATE`, name]));
  return from.map((_, i) => player(g).getVar(`VAR_ROUTE10${i + 1}_STATE`));
};

describe('createmon', () => {
  it('en un hueco del equipo, con lo que se diga; fuera de él, donde quepa', async () => {
    const game = await startGame('23-battle-frontier');
    const before = player(game).data.party.length;
    expect(await read(game, ['VAR_RESULT'], ['createmon', 0, 0, 'SPECIES_ABRA', 12, 'ITEM_ORAN_BERRY', 'hpIv = 31'])).toEqual([0]);
    expect(player(game).data.party.length).toBe(before);
    expect(player(game).data.party[0]).toMatchObject({ speciesId: 'abra', level: 12, heldItemId: 'oran_berry', ivs: { hp: 31 } });
  });

  it('para el rival: el salvaje es ese, y con setwilddoubleflag salen los dos', async () => {
    const met: string[] = [];
    const game = await startGame('23-battle-frontier', { showBattle: async (state: BattleState) => void met.push(state.format, ...state.sides.opponent.party.map((m) => `${String(m.speciesId)} ${m.level} ${m.moves.map((x) => String(x.moveId)).join()}`)) });
    await orders(game, ['createmon', 1, 0, 'SPECIES_ABRA', 12, 'move1 = MOVE_SURF'], ['createmon', 1, 1, 'SPECIES_DITTO', 9], ['createmon', 1, 9, 'SPECIES_DITTO', 9], ['setwilddoubleflag'], ['dowildbattle']);
    expect(met).toEqual(['double', 'abra 12 surf', 'ditto 9 transform']);
  });

  it('el segundo vale también con uno de setwildbattle', async () => {
    const met: string[] = [];
    const game = await startGame('23-battle-frontier', { showBattle: async (state: BattleState) => void met.push(state.format, ...state.sides.opponent.party.map((m) => String(m.speciesId))) });
    await orders(game, ['setwildbattle', 'SPECIES_MAGIKARP', 5], ['createmon', 1, 1, 'SPECIES_DITTO', 9], ['setwilddoubleflag'], ['dowildbattle']);
    expect(met).toEqual(['double', 'magikarp', 'ditto']);
  });
});

describe('elegir solo (pickpartymon)', () => {
  it('el primero que vale para cada cosa; si no hay, ninguno', async () => {
    const game = await startGame('23-battle-frontier');
    const [first] = player(game).data.party;
    const egg = { ...first!, uid: 'huevo', isEgg: true };
    const plain = { ...first!, uid: 'uno', speciesId: 'magikarp', moves: first!.moves.slice(0, 1) };
    const two = { ...first!, uid: 'dos', speciesId: 'abra', moves: first!.moves.slice(0, 2) };
    game.app.session.player = player(game).with({ party: [egg, plain, two] as never });
    const pick = async (mode: number, ...before: Order[]): Promise<number | undefined> => (await read(game, ['VAR_0x8004'], ...before, ['pickpartymon', mode]))[0];
    // Cualquiera, para la guardería (sin huevos), para olvidar (sabe dos) y para recordar.
    expect([await pick(0), await pick(2), await pick(4), await pick(5)]).toEqual([0, 1, 2, 1]);
    // Para un intercambio, el que se pide.
    const abra = (game.app.scripts as unknown as { speciesNumbers: Map<string, number> }).speciesNumbers.get('abra')!;
    expect(await pick(1, ['setvar', 'VAR_0x8009', abra])).toBe(2);
    // Nadie evoluciona con eso.
    expect(await pick(6, ['setvar', 'VAR_0x8005', 0])).toBeGreaterThanOrEqual(6);
  });
});

describe('checkspecies_choose', () => {
  it('se elige uno y se dice si es de esa especie', async () => {
    let index = 0;
    const game = await startGame('23-battle-frontier', { choosePartyMon: async () => index } as never);
    const lead = `SPECIES_${String(player(game).data.party[0]!.speciesId).toUpperCase()}`;
    const check = async (species: string) => (await read(game, ['VAR_RESULT'], ['checkspecies_choose', species]))[0];
    expect([await check(lead), await check('SPECIES_DITTO')]).toEqual([1, 0]);
    index = -1;
    expect(await check(lead)).toBe(0);
  });
});

describe('los códigos que escribe el jugador', () => {
  it('se escribe con su teclado y se mira qué da', async () => {
    const asked: unknown[] = [];
    let typed = 'SampleCode';
    const game = await startGame('23-battle-frontier', { askText: async (_label: string, options: unknown) => { asked.push(options); return typed; } } as never);
    const enter: Order[] = [['special', 'EnterCode'], ['special', 'GetCodeFeedback']];
    expect(await read(game, ['VAR_RESULT'], ...enter)).toEqual([1]);
    typed = 'OTRO';
    expect(await read(game, ['VAR_RESULT'], ...enter)).toEqual([0]);
    expect(asked[0]).toMatchObject({ maxLength: 11, naming: { kind: 'code' } });
  });
});
