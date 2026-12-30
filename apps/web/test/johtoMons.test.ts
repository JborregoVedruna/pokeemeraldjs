import { describe, expect, it } from 'vitest';
import type { PokemonData } from '@pokejs/core';
import { JOHTO, badTexts, hasJohto, startGame, type Answers, type Spot } from './harness';

const SAVE = 'johto/29-red';
/** El primer dibujo de Pokémon en el mapa (OBJ_EVENT_MON): detrás va el número de la especie. */
const MON_GRAPHICS = 1 << 14;

/** Una partida en ese mapa, con ese equipo (sobre el primero de la partida), esas banderas y esas respuestas. */
const start = async (mapId: string, party: readonly Partial<PokemonData>[], answers: Answers = {}, { flags = [] as string[], items = {} as Record<string, number> } = {}) => {
  const game = await startGame(SAVE, answers, 5, {}, JOHTO);
  await game.moveTo(SAVE, { mapId, position: { x: 5, y: 6 }, facing: 'up' } as unknown as Spot);
  const player = () => game.app.session.requirePlayer();
  const [first] = player().data.party;
  let now = player().with({ party: party.map((mon, i) => ({ ...first!, uid: `m${i}`, nickname: null, heldItemId: null, ...mon }) as PokemonData), money: 50_000 });
  for (const flag of flags) now = now.setFlag(flag);
  for (const [item, n] of Object.entries(items)) {
    const added = now.inventory.add('items', item as never, n);
    if (added.ok) now = now.withInventory(added.value);
  }
  game.app.session.player = now;
  game.said.length = 0;
  return { ...game, player, party: () => player().data.party, say: () => game.said.join(' '), run: (label: string) => game.app.scripts.run(label, null) };
};
/** Lo que sabe uno del equipo. */
const moves = (...ids: string[]): Pick<PokemonData, 'moves'> => ({ moves: ids.map((moveId) => ({ moveId, pp: 5, ppUps: 0 })) as never });

describe.skipIf(!hasJohto)('lo que la gente de Johto hace con los Pokémon', () => {
  it('la guardería: se dejan dos, dice cómo se llevan, da el huevo y se recogen pagando', async () => {
    let chosen = 1;
    const game = await start('Route34Daycare', [{ speciesId: 'typhlosion' }, { speciesId: 'marill', gender: 'male', personality: 255, level: 10 }, { speciesId: 'marill', gender: 'female', personality: 0, level: 10 }, { speciesId: 'snorlax' }] as never, { choosePartyMon: async () => chosen, showMessage: async () => true, choose: async () => 0 } as never);
    /** Los que se ven en el jardín al entrar en la casa con esa guardería. */
    const garden = async (): Promise<unknown[]> => {
      const { daycare } = game.player().data;
      const inside = game.player();
      await game.moveTo(SAVE, { mapId: 'Route34', position: { x: 16, y: 27 }, facing: 'up' } as unknown as Spot, daycare ? { daycare } : {});
      await game.walk('up');
      await game.send({ type: 'world.tick' });
      expect(game.player().data.location.mapId).toBe('Route34Daycare');
      const seen = [...game.app.session.objects.values()].filter((o) => o.event.localIdName?.startsWith('daycare_mon') && o.visible).map((o) => (o.event as { gfxValue?: number }).gfxValue);
      // Se deja todo como estaba.
      game.app.session.player = inside;
      return seen;
    };
    expect(await garden()).toEqual([]);
    // La señora se queda con los dos: tras el primero ofrece dejar otro.
    await game.run('Script_0265_001');
    expect(game.party().map((mon) => mon.speciesId)).toEqual(['typhlosion', 'snorlax']);
    expect(game.player().data.daycare?.slots.map((slot) => slot.mon.gender)).toEqual(['male', 'female']);
    expect(game.say()).toContain('MARILL');
    expect(await garden()).toEqual([MON_GRAPHICS + 183, MON_GRAPHICS + 183]);
    // El señor dice cómo se llevan.
    game.said.length = 0;
    await game.run('Script_0265_000');
    expect(game.say()).toMatch(/Your MARILL and MARILL/);
    expect(game.say()).toContain('The two seem to get along.');
    // Con un huevo esperando, lo da.
    game.app.session.player = game.player().setFlag('FLAG_PENDING_DAYCARE_EGG');
    await game.run('Script_0265_000');
    expect(game.party().map((mon) => [mon.speciesId, !!mon.isEgg])).toEqual([['typhlosion', false], ['snorlax', false], [expect.stringMatching(/marill|azurill/), true]]);
    // Y al volver, se elige a cuál se recoge y se paga.
    chosen = 0;
    game.said.length = 0;
    const { money } = game.player().data;
    await game.run('Script_0265_001');
    expect(game.party().filter((mon) => mon.speciesId === 'marill' && !mon.isEgg).length).toBeGreaterThan(0);
    expect(game.player().data.money).toBeLessThan(money);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('el borrador de movimientos quita el elegido, y el que solo sabe uno no puede', async () => {
    const answers = { choosePartyMon: async () => 0, showMessage: async () => true, choose: async () => 0, chooseMoveToForget: async () => 1 } as never;
    const game = await start('BlackthornMoveTutorHouse', [{ speciesId: 'dragonite', ...moves('tackle', 'surf', 'fly') }] as never, answers);
    await game.run('Script_T30R0601_000');
    expect(game.party()[0]!.moves.map((move) => move.moveId)).toEqual(['tackle', 'fly']);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('el maestro del Dragón enseña Cometa Draco si está contento del todo', async () => {
    const answers = { choosePartyMon: async () => 0, showMessage: async () => true, choose: async () => 0, chooseMoveToForget: async () => 0 } as never;
    const game = await start('BlackthornMoveTutorHouse', [{ speciesId: 'dragonite', friendship: 255, ...moves('tackle', 'surf') }] as never, answers, { flags: ['FLAG_UNK_186'] });
    await game.run('Script_T30R0601_002');
    expect(game.said.length).toBeGreaterThan(0);
    // Desde el principio de su lista: a quién se lo enseña.
    await game.run('Script_T30R0601_At02EC');
    expect(game.party()[0]!.moves.map((move) => move.moveId)).toContain('draco_meteor');
    expect(badTexts(game.said)).toEqual([]);
  });

  it('el Spearow con carta: se recibe en la caseta y se entrega en la Ruta 31', async () => {
    const answers = { choosePartyMon: async () => 1, showMessage: async () => true, choose: async () => 0 } as never;
    const game = await start('Route35GoldenrodGatehouse', [{ speciesId: 'typhlosion' }] as never, answers);
    await game.run('Script_R35R0101_000');
    expect(game.party()[1]).toMatchObject({ speciesId: 'spearow', originalTrainer: { name: expect.any(String) } });
    expect(game.party()[1]!.mail).toBeTruthy();
    // Quien duerme en la Ruta 31 se queda con el Pokémon y con su carta, y da a cambio una MT.
    await game.moveTo(SAVE, { mapId: 'Route31', position: { x: 5, y: 6 }, facing: 'up' } as unknown as Spot, { party: game.party() } as never);
    game.app.session.player = game.player().setVar('VAR_LOAN_SPEAROW', 1);
    await game.run('Script_R31_001');
    expect(game.party().map((mon) => mon.speciesId)).toEqual(['typhlosion']);
    expect(game.player().getVar('VAR_LOAN_SPEAROW')).toBe(3);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('el Shuckle prestado se devuelve si no está demasiado encariñado', async () => {
    const answers = { choosePartyMon: async () => 1, showMessage: async () => true, choose: async () => 0 } as never;
    const game = await start('CianwoodKirksHouse', [{ speciesId: 'typhlosion' }] as never, answers);
    await game.run('Script_T24R0201_000');
    expect(game.party()[1]).toMatchObject({ speciesId: 'shuckle', nickname: 'SHUCKIE', heldItemId: 'berry_juice' });
    // Con su objeto no se lo queda; sin él, sí.
    game.app.session.player = game.player().clearFlag('FLAG_DAILY_GOT_LOAN_SHUCKLE_TODAY');
    await game.run('Script_T24R0201_000');
    expect(game.party()).toHaveLength(2);
    game.app.session.player = game.player().with({ party: game.party().map((mon) => ({ ...mon, heldItemId: null })) });
    await game.run('Script_T24R0201_000');
    expect(game.party().map((mon) => mon.speciesId)).toEqual(['typhlosion']);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('una consulta que no existe avisa y el guion sigue', async () => {
    const game = await start('Route31', [{ speciesId: 'typhlosion' }] as never);
    (await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> }).load()).labels['Prueba'] = { kind: 'script', commands: [{ op: 'mon', args: ['no_existe', 'VAR_RESULT', 0] }, { op: 'setvar', args: ['VAR_LOAN_SPEAROW', 9] }, { op: 'end', args: [] }] };
    await game.run('Prueba');
    expect(game.events).toContainEqual({ type: 'script.unsupported', op: 'mon', detail: 'no_existe' });
    expect(game.player().getVar('VAR_LOAN_SPEAROW')).toBe(9);
  });

  it('los fósiles del museo: con varios, se elige cuál y sale su Pokémon', async () => {
    const menus: string[][] = [];
    const answers = { showMessage: async () => true, choose: async (_: unknown, options: readonly string[]) => (menus.push([...options]), 1) } as never;
    const game = await start('PewterMuseumOfScience', [{ speciesId: 'typhlosion' }] as never, answers, { items: { helix_fossil: 1, claw_fossil: 1 } });
    await game.run('Script_T03R0101_001');
    expect(menus[0]?.slice(0, 2)).toEqual(['HELIX FOSSIL', 'CLAW FOSSIL']);
    expect(game.player().inventory.quantityOf('claw_fossil' as never)).toBe(0);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('Rotom entra en el horno y aprende Sofoco', async () => {
    const answers = { choosePartyMon: async () => 0, showMessage: async () => true, choose: async () => 0 } as never;
    const game = await start('SaffronSilphCoRotomRoom', [{ speciesId: 'rotom', ...moves('thunder_shock') }] as never, answers);
    await game.run('Script_T11R0702_001');
    expect([game.party()[0]!.speciesId, game.party()[0]!.moves.map((move) => move.moveId)]).toEqual(['rotom_heat', ['thunder_shock', 'overheat']]);
    expect(badTexts(game.said)).toEqual([]);
  });
});
