import { describe, expect, it, vi } from 'vitest';
import { DefaultPokemonFactory, EMPTY_GAME_CONFIG, ScriptEngine, SeededRandom, type GameConfig, type InGameTrade, type PokemonData, type ScriptData } from '../src';
import { MonOrders, type MonOrderArg, type MonOrdersHost } from '../src/application/pokemon/MonOrders';
import type { IDataRepositoryPort } from '../src/application/ports/driven/IDataRepositoryPort';
import { GameSession } from '../src/application/session/GameSession';
import { replaceBox } from '../src/domain/storage/PokemonStorage';
import { TEST_BASE_CONFIG } from './emeraldConfig';
import { MOVES, SPECIES, makePlayer, makePokemon, move, species } from './helpers';

/** Especies que no están entre las de prueba: copias de otras con su nombre, su tipo y sus formas. */
const copy = (id: string, from: string, extra: object = {}): void => void SPECIES.set(id, { ...species(from), id, ...extra } as never);
copy('rotom', 'pikachu', { forms: ['rotom_heat', 'rotom_wash'] });
copy('rotom_heat', 'pikachu', { baseSpecies: 'rotom', baseStats: { ...species('pikachu').baseStats, defense: 107 } });
copy('rotom_wash', 'pikachu', { baseSpecies: 'rotom', baseStats: { ...species('pikachu').baseStats, defense: 107 } });
for (const id of ['shuckle', 'spearow', 'unown']) if (!SPECIES.has(id)) copy(id, 'geodude');

const IVS = { hp: 15, attack: 20, defense: 15, speed: 20, spAttack: 20, spDefense: 20 };
/** Dos préstamos: uno con objeto y otro con carta. */
const TRADES = [
  { nickname: 'SHUCKIE', species: 'shuckle', ivs: IVS, otId: 4336, otName: 'KIRK', personality: 5, heldItem: 'berry_juice' },
  { nickname: 'KENYA', species: 'spearow', ivs: IVS, otId: 1001, otName: 'WEBSTER', personality: 7, heldItem: 'wood_mail', letter: 'mail.letter' },
] as unknown as InGameTrade[];
const CONFIG: GameConfig = { ...TEST_BASE_CONFIG, inGameTrades: TRADES, mail: { ...TEST_BASE_CONFIG.mail, items: ['wood_mail'] } as NonNullable<GameConfig['mail']> };
const NUMBERS: Readonly<Record<string, number>> = { MOVE_TACKLE: 33, MOVE_HEADBUTT: 29, SPECIES_ROTOM: 479 };

/** Las órdenes listas para un equipo. */
const start = (party: readonly PokemonData[], { host = {}, config = CONFIG }: { readonly host?: Partial<MonOrdersHost>; readonly config?: GameConfig } = {}) => {
  const session = new GameSession();
  session.player = makePlayer({ x: 1, y: 1 }, 'down', party, { name: 'GOLD' });
  const repository = {
    getSpecies: async (id: string) => SPECIES.get(id) ?? Promise.reject(new Error(id)), getMove: async (id: string) => MOVES.get(id) ?? Promise.reject(new Error(id)), getAllMoves: async () => MOVES,
  } as unknown as IDataRepositoryPort;
  const full: MonOrdersHost = {
    config: async () => config, constant: (name) => NUMBERS[name], constantName: (prefix, value) => Object.keys(NUMBERS).find((name) => name.startsWith(prefix) && NUMBERS[name] === value),
    partyChanged: vi.fn(), section: () => 'MAPSEC_X', learnMove: vi.fn(async () => true), relearn: vi.fn(async () => true), relearnable: async () => 3, chooseMove: vi.fn(async () => 1), ...host,
  };
  const orders = new MonOrders(session, repository, new DefaultPokemonFactory(), new SeededRandom(3), full);
  return {
    session, host: full, run: (name: string, ...args: MonOrderArg[]) => orders.run(name, args), silent: (name: string, ...args: MonOrderArg[]) => orders.run(name, args, true),
    value: async (name: string, ...args: MonOrderArg[]) => (await orders.run(name, args))?.value, party: () => session.requirePlayer().data.party,
  };
};
const mon = (id: string, extra: Partial<PokemonData> = {}, moves = ['tackle', 'growl']): PokemonData => makePokemon(id, 20, moves, extra);

describe('lo que viene de un evento', () => {
  it('se apunta de dónde es y que es de un evento; en un hueco vacío, nada', async () => {
    const t = start([mon('pikachu', { met: { level: 5, mapSection: 'AQUÍ' } }), mon('pikachu')]);
    expect(await t.value('fateful', 0)).toBe(0);
    for (const slot of [0, 1, 5]) { await t.run('set_met', slot, 'METLOC_X'); await t.run('set_fateful', slot); }
    expect(t.party().map((one) => [one.met, one.fatefulEncounter])).toEqual([[{ level: 5, mapSection: 'METLOC_X' }, true], [{ level: 0, mapSection: 'METLOC_X' }, true]]);
    expect([await t.value('fateful', 0), await t.value('fateful', 5)]).toEqual([1, 0]);
  });
});

describe('el Pokémon de un evento', () => {
  it('se busca por su especie el primero que lo sea, sin contar huevos', async () => {
    const t = start([mon('pikachu'), mon('pikachu', { fatefulEncounter: true, isEgg: true }), mon('pikachu', { fatefulEncounter: true }), mon('squirtle')]);
    expect([await t.value('gift_slot', 'SPECIES_PIKACHU'), await t.value('gift_slot', 'SPECIES_SQUIRTLE')]).toEqual([2, 255]);
  });

  it('lo es por su especie, por dónde se consiguió y, si se pide, por ser variocolor', async () => {
    const met = { level: 5, mapSection: 'METLOC_X' };
    const t = start([mon('pikachu', { met, shiny: true }), mon('pikachu', { met, shiny: false }), mon('squirtle', { met, shiny: true }), mon('pikachu', { shiny: true }), mon('pikachu', { met, shiny: true, isEgg: true })]);
    const all = (shiny: number) => Promise.all([0, 1, 2, 3, 4, 5].map((slot) => t.value('is_gift', slot, shiny, 'METLOC_X', 'SPECIES_BULBASAUR', 'SPECIES_PIKACHU')));
    // El huevo, el de otro sitio, el de otra especie y el hueco vacío no lo son nunca.
    expect([await all(1), await all(0)]).toEqual([[1, 0, 0, 0, 0, 0], [1, 1, 0, 0, 0, 0]]);
  });
});

describe('lo que se pregunta de un Pokémon', () => {
  it('sexo, tipos, naturaleza, amistad, esfuerzo y poder oculto', async () => {
    const t = start([mon('bulbasaur', { gender: 'male', friendship: 90, nature: 'lonely', evs: { hp: 1, attack: 2, defense: 3, speed: 4, spAttack: 5, spDefense: 6 } }), mon('pikachu', { gender: 'female' }), mon('ditto', { gender: 'genderless' as PokemonData['gender'] }), mon('squirtle', { isEgg: true })]);
    expect([await t.value('gender', 0), await t.value('gender', 1), await t.value('gender', 2), await t.value('gender', 5)]).toEqual([0, 1, 2, 0]);
    // Bulbasaur: planta y veneno; Pikachu, eléctrico las dos veces; sin nadie, normal.
    expect([await t.value('type', 0, 0), await t.value('type', 0, 1), await t.value('type', 1, 0), await t.value('type', 1, 1), await t.value('type', 5, 0)]).toEqual([12, 3, 13, 13, 0]);
    expect([await t.value('nature', 0), await t.value('friendship', 0), await t.value('ev_total', 0)]).toEqual([1, 90, 21]);
    expect(await t.value('hidden_power', 0)).toBeGreaterThan(0);
    expect(await t.value('hidden_power', 3)).toBe(0xffff);
  });

  it('cuántos pueden luchar, el tipo del primero y los que se han visto', async () => {
    const t = start([mon('pikachu', { currentHp: 0 }), mon('squirtle'), mon('geodude')]);
    t.session.player = replaceBox(t.session.requirePlayer(), 0, [mon('bulbasaur')]).with({ pokedex: { seen: ['lugia'], caught: [] } as never });
    expect([await t.value('alive_without', 1), await t.value('alive_without', 6), await t.value('alive_and_stored')]).toEqual([1, 2, 3]);
    expect([await t.value('lead_has_type', 11), await t.value('lead_has_type', 13)]).toEqual([1, 0]);
    expect([await t.value('seen', 'SPECIES_LUGIA'), await t.value('seen', 'SPECIES_HO_OH')]).toEqual([1, 0]);
    expect(await start([mon('pikachu', { currentHp: 0 })]).value('lead_has_type', 0)).toBe(0);
  });

  it('si es de otro', async () => {
    const t = start([mon('pikachu', { originalTrainer: null }), mon('pikachu', { originalTrainer: { name: 'RUDY', id: 7 } })]);
    const { trainerId } = t.session.requirePlayer().data;
    t.session.player = t.session.requirePlayer().with({ party: [...t.party(), mon('pikachu', { originalTrainer: { name: 'GOLD', id: trainerId } })] });
    expect([await t.value('from_other', 0), await t.value('from_other', 1), await t.value('from_other', 2)]).toEqual([0, 1, 0]);
  });
});

describe('lo que se le hace', () => {
  it('cintas, amistad y valores de concurso', async () => {
    const t = start([mon('pikachu', { friendship: 250 }), mon('squirtle', { isEgg: true, friendship: 9 }), mon('bulbasaur', { condition: { cool: 250, beauty: 0, cute: 0, smart: 0, tough: 0, sheen: 0 } }), mon('bulbasaur', { condition: { cool: 1, beauty: 0, cute: 0, smart: 0, tough: 0, sheen: 255 } })]);
    expect(await t.value('has_ribbon', 0, 'RIBBON_ALERT')).toBe(0);
    await t.run('give_ribbon', 0, 'RIBBON_ALERT');
    await t.run('give_ribbon', 0, 'RIBBON_ALERT');
    expect(t.party()[0]?.ribbons).toEqual(['alert']);
    expect(await t.value('has_ribbon', 0, 'RIBBON_ALERT')).toBe(1);
    // La amistad no pasa de 255 ni baja de 0, y un huevo no la gana.
    await t.run('add_friendship', 0, 10);
    await t.run('add_friendship', 1, 10);
    await t.run('add_friendship', 2, -999);
    expect(t.party().map((one) => one.friendship).slice(0, 3)).toEqual([255, 9, 0]);
    for (const slot of [0, 2, 3]) await t.run('add_condition', slot, 0, 32);
    await t.run('add_condition', 0, 9, 32);
    expect([0, 2, 3].map((slot) => t.party()[slot]?.condition?.cool)).toEqual([32, 255, 1]);
    expect(t.host.partyChanged).toHaveBeenCalled();
  });

  it('formas: cambia la especie y sus características', async () => {
    const t = start([mon('rotom'), mon('pikachu'), mon('rotom_heat')]);
    const before = t.party()[0]!.stats;
    expect([await t.value('form', 0), await t.value('form', 2), await t.value('form', 5)]).toEqual([0, 1, 0]);
    expect([await t.value('count_species', 479), await t.value('slot_species', 'SPECIES_ROTOM'), await t.value('slot_species', 'SPECIES_LUGIA'), await t.value('changed_species', 479), await t.value('changed_slot_species', 479)]).toEqual([2, 0, 255, 1, 2]);
    expect([await t.value('owned_species', 479, 1), await t.value('owned_species', 479, 2)]).toEqual([1, 0]);
    await t.run('set_form', 0, 2);
    expect(t.party()[0]?.speciesId).toBe('rotom_wash');
    expect(t.party()[0]?.stats).not.toEqual(before);
    // Todos a la normal; una forma que no existe o un hueco vacío no cambian nada.
    await t.run('change_species', 'SPECIES_ROTOM', 0);
    expect(t.party().map((one) => one.speciesId)).toEqual(['rotom', 'pikachu', 'rotom']);
    await t.run('set_form', 1, 40);
    await t.run('set_form', 5, 1);
    expect(t.party()[1]?.speciesId).toBe('pikachu');
  });

  it('movimientos: cuáles sabe, cambiarlos y olvidarlos', async () => {
    const t = start([mon('pikachu'), mon('squirtle', { isEgg: true })]);
    expect([await t.value('count_moves', 0), await t.value('count_moves', 1), await t.value('knows', 0, 'MOVE_TACKLE'), await t.value('knows', 0, 29), await t.value('knows', 1, 'MOVE_TACKLE')]).toEqual([2, 0, 1, 0, 0]);
    expect([await t.value('move_at', 0, 0), await t.value('move_at', 0, 3), await t.value('move_at', 0, 1)]).toEqual([33, 0, 0]);
    expect((await t.run('move_name', 0, 0, 2))?.strVars).toEqual({ 2: move('tackle').name });
    expect((await t.run('move_name', 5, 0, 0))?.strVars).toEqual({ 0: '' });
    // En un hueco vacío, detrás de los que ya sabe; uno que no existe, nada.
    await t.run('set_move', 0, 3, 'MOVE_HEADBUTT');
    await t.run('set_move', 0, 0, 'MOVE_NADA');
    expect(t.party()[0]?.moves.map((one) => one.moveId)).toEqual(['tackle', 'growl', 'headbutt']);
    await t.run('forget_move', 0, 1);
    await t.run('forget_move', 0, 1);
    await t.run('forget_move', 0, 0);
    expect(t.party()[0]?.moves.map((one) => one.moveId)).toEqual(['tackle']);
  });

  it('la forma y el movimiento que va con ella', async () => {
    const list = ['MOVE_TACKLE', 'MOVE_HEADBUTT', 'MOVE_GROWL'] as const;
    const known = (t: ReturnType<typeof start>) => [t.party()[0]?.speciesId, ...(t.party()[0]?.moves ?? []).map((one) => one.moveId)];
    // Sin ninguno de los de las formas: al hueco libre o, con los cuatro llenos, en el sitio elegido.
    const free = start([mon('rotom', {}, ['growl'])]);
    await free.run('set_form_move', 0, 1, 0, 'MOVE_POUND', 'MOVE_TACKLE', 'MOVE_HEADBUTT');
    expect(known(free)).toEqual(['rotom_heat', 'growl', 'tackle']);
    const full = start([mon('rotom', {}, ['growl', 'leer', 'ember', 'scratch'].filter((id) => MOVES.has(id)).concat(['growl', 'growl', 'growl', 'growl']).slice(0, 4))]);
    await full.run('set_form_move', 0, 2, 1, 'MOVE_POUND', 'MOVE_TACKLE', 'MOVE_HEADBUTT');
    expect(known(full)[2]).toBe('headbutt');
    // De una forma a otra: ocupa el sitio del que tenía; el segundo de esos se olvida.
    const change = start([mon('rotom_heat', {}, ['tackle', 'hidden_power', 'growl'])]);
    await change.run('set_form_move', 0, 2, 0, 'MOVE_POUND', ...list);
    expect(known(change)).toEqual(['rotom_wash', 'headbutt', 'hidden_power']);
    // A la normal: se olvida y, si se queda sin nada, aprende el último recurso.
    const back = start([mon('rotom_heat', {}, ['tackle'])]);
    await back.run('set_form_move', 0, 0, 0, 'MOVE_HIDDEN_POWER', ...list);
    expect(known(back)).toEqual(['rotom', 'hidden_power']);
  });

  it('si lo puede aprender de alguien que enseña', async () => {
    const t = start([mon('castform'), mon('squirtle', { isEgg: true })]);
    const [taught] = species('castform').teachableMoves ?? [];
    expect([await t.value('can_learn', 0, `MOVE_${String(taught).toUpperCase()}`), await t.value('can_learn', 0, 'MOVE_NADA'), await t.value('can_learn', 1, 'MOVE_TACKLE')]).toEqual([1, 0, 0]);
  });

  it('las que abren pantalla: elegir, recordar y enseñar', async () => {
    const t = start([mon('pikachu'), mon('squirtle', { isEgg: true })]);
    expect([await t.value('choose_move', 0), await t.value('choose_move', 0, 'MOVE_HEADBUTT', 0, 4)]).toEqual([1, 1]);
    expect(t.host.chooseMove).toHaveBeenLastCalledWith(t.party()[0], 'headbutt');
    expect([await t.value('relearnable', 0), await t.value('relearnable', 1), await t.value('relearnable', 5)]).toEqual([3, 0, 0]);
    expect([await t.value('relearn', 0), await t.value('teach', 0, 'MOVE_HEADBUTT')]).toEqual([0, 0]);
    // Al salir sin elegir, 255 o lo que pida el guion.
    const no = start([mon('pikachu')], { host: { chooseMove: async () => 4, relearn: async () => false, learnMove: async () => false } });
    expect([await no.value('choose_move', 0), await no.value('choose_move', 0, 0, 0, 4), await no.value('relearn', 0), await no.value('teach', 0, 29)]).toEqual([255, 4, 255, 255]);
    // Sin pantalla (el guion corre al cargar el mapa), nada.
    expect([(await t.silent('choose_move', 0))?.value, (await t.silent('relearn', 0))?.value, (await t.silent('teach', 0, 29))?.value]).toEqual([255, 255, 255]);
  });
});

describe('las letras de Unown', () => {
  it('se apuntan las que se tienen, aunque luego se suelten', async () => {
    /** Un Unown con esa letra: la personalidad la dan dos bits de cada byte. */
    const letter = (n: number): PokemonData => mon('unown', { personality: (((n >> 6) & 3) << 24) | (((n >> 4) & 3) << 16) | (((n >> 2) & 3) << 8) | (n & 3) }, ['hidden_power']);
    const t = start([letter(0), letter(3), letter(3), mon('pikachu')]);
    expect([await t.value('letters'), await t.value('alphabet')]).toEqual([2, 0]);
    t.session.player = t.session.requirePlayer().with({ party: [mon('pikachu')] });
    expect(await t.value('letters')).toBe(2);
    t.session.player = replaceBox(t.session.requirePlayer(), 0, Array.from({ length: 26 }, (_, n) => letter(n)));
    expect([await t.value('letters'), await t.value('alphabet')]).toEqual([26, 1]);
  });
});

describe('préstamos y cartas', () => {
  it('llega con su dueño, su mote y lo que lleva, y se puede devolver', async () => {
    const t = start([mon('pikachu')]);
    expect(await t.value('lend', 0, 20)).toBe(1);
    expect(t.party()[1]).toMatchObject({ speciesId: 'shuckle', nickname: 'SHUCKIE', level: 20, heldItemId: 'berry_juice', originalTrainer: { name: 'KIRK', id: 4336 }, met: { level: 20, mapSection: 'MAPSEC_X' } });
    expect(t.party()[1]?.mail).toBeUndefined();
    // Otro, o un hueco vacío; con objeto; con cápsula; el único en pie; y bien.
    expect([await t.value('loan_check', 0, 0), await t.value('loan_check', 9, 0), await t.value('loan_check', 1, 9), await t.value('loan_check', 1, 0)]).toEqual([1, 1, 1, 2]);
    /** Cambia a los dos del equipo. */
    const change = (first: Partial<PokemonData>, second: Partial<PokemonData>): void => void (t.session.player = t.session.requirePlayer().with({ party: [{ ...t.party()[0]!, ...first }, { ...t.party()[1]!, ...second }] }));
    change({}, { heldItemId: null });
    expect(await t.value('loan_check', 1, 0)).toBe(0);
    change({ currentHp: 0 }, {});
    expect(await t.value('loan_check', 1, 0)).toBe(4);
    change({}, { capsule: { name: '' } as never });
    expect(await t.value('loan_check', 1, 0)).toBe(3);
    await t.run('give_back', 9);
    expect(t.party()).toHaveLength(2);
    await t.run('give_back', 1);
    expect(t.party().map((one) => one.speciesId)).toEqual(['pikachu']);
  });

  it('la carta se reconoce por de quién es, en el equipo o en el buzón', async () => {
    const t = start([mon('pikachu')]);
    expect(await t.value('any_letter', 1)).toBe(0);
    await t.run('lend', 1, 20);
    expect([await t.value('has_mail', 0), await t.value('has_mail', 1), await t.value('has_letter', 1, 1), await t.value('has_letter', 1, 0), await t.value('has_letter', 0, 1), await t.value('any_letter', 1)]).toEqual([0, 1, 1, 0, 0, 1]);
    const { mail } = t.party()[1]!;
    // Con lo que dice ya escrito.
    expect(mail).toMatchObject({ itemId: 'wood_mail', letter: 'mail.letter', author: 'WEBSTER' });
    await t.run('take_mail', 1);
    await t.run('take_mail', 0);
    expect(t.party()[1]).toMatchObject({ heldItemId: null, mail: null });
    t.session.player = t.session.requirePlayer().with({ mailbox: [mail!] });
    expect(await t.value('any_letter', 1)).toBe(1);
  });

  it('con el equipo lleno, o sin ese préstamo, no llega nada', async () => {
    const full = start(Array.from({ length: 6 }, () => mon('pikachu')));
    expect([await full.value('lend', 0, 20), await start([mon('pikachu')]).value('lend', 8, 20)]).toEqual([0, 0]);
    expect(await start([mon('pikachu')], { config: EMPTY_GAME_CONFIG }).value('has_mail', 0)).toBe(0);
  });
});

it('una función que no existe no hace nada', async () => {
  const t = start([mon('pikachu')]);
  expect([await t.run('nada', 0), await t.run('nada_species', 'SPECIES_ROTOM')]).toEqual([null, null]);
  expect(species('rotom').forms).toContain('rotom_heat');
});

it('la orden `mon` pasa las constantes por su nombre y las variables por su valor', () => {
  /** Corre una orden hasta lo que pide. */
  const effect = (...args: readonly (string | number)[]) => {
    const engine = new ScriptEngine({ labels: { Main: { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_X', 2] }, { op: 'mon', args }] } }, constants: {} } as unknown as ScriptData, CONFIG);
    return engine.next(engine.start('Main'), { player: makePlayer({ x: 1, y: 1 }, 'down', []), speciesName: (id) => id, moveName: () => '', tmMoveName: () => null }).effect;
  };
  expect(effect('knows', 'VAR_RESULT', 'VAR_X', 'MOVE_TACKLE')).toEqual({ kind: 'mon_order', name: 'knows', resultVar: 'VAR_RESULT', args: [2, 'MOVE_TACKLE'] });
  expect(effect('take_mail', 0, 1)).toEqual({ kind: 'mon_order', name: 'take_mail', resultVar: null, args: [1] });
});

describe('la lotería', () => {
  const owned = (id: number, extra: Partial<PokemonData> = {}): PokemonData => mon('pikachu', { originalTrainer: { name: 'X', id }, ...extra });

  it('gana el que acierta más cifras del final; a igualdad, el del equipo', async () => {
    const t = start([owned(11111), owned(12345, { isEgg: true }), owned(9945)]);
    expect([await t.value('lottery', 12345, 0), await t.value('lottery', 12345, 1), await t.value('lottery', 12345, 2)]).toEqual([2, 0, 2]);
    // Uno de las cajas que acierta más: su sitio contando todas las cajas.
    t.session.player = replaceBox(t.session.requirePlayer(), 0, [owned(1), owned(2345, { nickname: 'SUERTE' })]);
    expect([await t.value('lottery', 12345, 0), await t.value('lottery', 12345, 1), await t.value('lottery', 12345, 2)]).toEqual([4, 1, 1]);
    expect([(await t.run('box_name', 1, 0))?.strVars, (await t.run('box_name', 0, 2))?.strVars, (await t.run('box_name', 9, 0))?.strVars]).toEqual([{ 0: 'SUERTE' }, { 2: species('pikachu').name.toUpperCase() }, { 0: '' }]);
  });

  it('sin acertar ninguna, nada; y las cinco cifras se cuentan enteras', async () => {
    const t = start([owned(11111)]);
    expect([await t.value('lottery', 22222, 0), await t.value('lottery', 11111, 0), await t.value('lottery', 11111, 9)]).toEqual([0, 5, 0]);
  });
});

describe('el récord de tamaño', () => {
  it('se compara en pulgadas con el que había, y se escribe', async () => {
    const t = start([mon('pikachu')]);
    const own = (await t.value('size', 0))!;
    expect([await t.value('compare_size', 0, 0), await t.value('compare_size', 0, own), await t.value('compare_size', 0, 65535), await t.value('compare_size', 5, 0)]).toEqual([2, 1, 0, 1]);
    const said = (await t.run('write_size', 'SPECIES_PIKACHU', 32710, 0, 1))?.strVars;
    // Con ese número mide justo lo de la Pokédex.
    expect(Number(`${said?.[0]}.${said?.[1]}`)).toBeCloseTo((species('pikachu').heightDm * 100) / 25.4, 0);
  });
});

describe('los que enseñan por Puntos de Batalla', () => {
  // Una especie a la que se le pueden enseñar dos movimientos.
  const [known, other] = ['tackle', 'growl'] as const;
  copy('smeargle', 'pikachu', { teachableMoves: [known, other] });
  const moveTutors = { 0: [{ move: known, cost: 40 }, { move: other, cost: 64 }, { move: 'nadie_lo_aprende', cost: 1 }] };
  const constant = (name: string): number | undefined => (name === `MOVE_${other.toUpperCase()}` ? 7 : undefined);

  it('se ofrece lo suyo que aprende la especie y aún no sabe, con su precio', async () => {
    const chooseRow = vi.fn(async () => 0);
    const t = start([mon('smeargle', {}, [known]), mon('smeargle', { isEgg: true })], { config: { ...CONFIG, moveTutors }, host: { chooseRow, constant } });
    expect([await t.value('tutor_teaches', 0, 0), await t.value('tutor_teaches', 0, 9), await t.value('tutor_teaches', 1, 0), await t.value('tutor_teaches', 5, 0)]).toEqual([1, 0, 0, 0]);
    expect(await t.value('tutor_choose', 0, 0)).toBe(7);
    expect(chooseRow).toHaveBeenCalledWith([{ label: MOVES.get(other)?.name ?? other, value: '64' }]);
    expect([await t.value('tutor_price', 0, `MOVE_${other.toUpperCase()}`), await t.value('tutor_price', 0, 'MOVE_NADA')]).toEqual([64, 0]);
  });

  it('al salir de la lista, sin pantalla o sin tutores, no se elige nada', async () => {
    const config = { ...CONFIG, moveTutors };
    const t = start([mon('smeargle', {}, [known])], { config, host: { chooseRow: async () => -1, constant } });
    expect([await t.value('tutor_choose', 0, 0), (await t.silent('tutor_choose', 0, 0))?.value, await start([mon('smeargle')], { config }).value('tutor_choose', 0, 0)]).toEqual([0xfffe, 0xfffe, 0xfffe]);
    // En un juego sin tutores de estos, ni se ofrecen ni cuestan.
    const none = start([mon('smeargle')]);
    expect([await none.value('tutor_teaches', 0, 0), await none.value('tutor_price', 0, 'MOVE_TACKLE')]).toEqual([0, 0]);
  });
});

describe('lo que expansion deja cambiar por guion', () => {
  const ivs = { hp: 1, attack: 2, defense: 3, speed: 4, spAttack: 5, spDefense: 6 };

  it('entrena al extremo: suben sus estadísticas y sus PS, menos si está debilitado', async () => {
    const low = { hp: 30, attack: 1, defense: 1, speed: 1, spAttack: 1, spDefense: 1 };
    const t = start([mon('pikachu', { ivs, stats: low, currentHp: 20 }), mon('pikachu', { ivs, stats: low, currentHp: 0 })]);
    const [before] = t.party();
    expect([await t.value('can_hyper_train', 0, 'STAT_HP'), await t.value('can_hyper_train', 0, 'STAT_NADA'), await t.value('can_hyper_train', 5, 0)]).toEqual([1, 0, 0]);
    for (const slot of [0, 1, 5]) await t.run('hyper_train', slot, 'STAT_HP');
    await t.run('hyper_train', 0, 9);
    const [one, fainted] = t.party();
    expect([one!.stats.hp > before!.stats.hp, one!.currentHp - before!.currentHp, fainted!.currentHp, await t.value('can_hyper_train', 0, 0)]).toEqual([true, one!.stats.hp - before!.stats.hp, 0, 0]);
  });

  it('Gigamax, teratipo, naturaleza de menta y habilidad', async () => {
    const t = start([mon('pikachu')]);
    expect([await t.value('gigantamax', 0), await t.value('toggle_gigantamax', 0), await t.value('gigantamax', 0), await t.value('toggle_gigantamax', 5)]).toEqual([0, 1, 1, 0]);
    // Eléctrico, el 14 en expansion.
    expect([await t.value('tera_type', 0), await t.value('tera_type', 5)]).toEqual([14, 0]);
    await t.run('set_tera_type', 0, 'TYPE_STELLAR');
    expect(await t.value('tera_type', 0)).toBe(20);
    await t.run('set_tera_type', 0, 11);
    expect(await t.value('tera_type', 0)).toBe(11);
    for (const none of [0, 'TYPE_NONE']) await t.run('set_tera_type', 0, none);
    await t.run('set_mint', 0, 3);
    await t.run('set_mint', 0, 99);
    await t.run('set_ability', 0, 2);
    await t.run('set_ability', 5, 0);
    expect(t.party()[0]).toMatchObject({ teraType: 'fire', mintNature: 'adamant', abilityId: species('pikachu').hiddenAbility ?? t.party()[0]!.abilityId });
  });

  it('el estado, a uno o a todos los que pueden luchar, y dejarlo sin PS', async () => {
    const t = start([mon('pikachu'), mon('squirtle', { currentHp: 0 }), mon('pikachu', { isEgg: true })]);
    await t.run('set_status', 1, 'STATUS1_BURN');
    await t.run('set_status', 6, 'STATUS1_POISON');
    expect(t.party().map((one) => one.status.kind)).toEqual(['poison', 'burn', 'none']);
    await t.run('set_ko', 0);
    expect(t.party()[0]!.currentHp).toBe(0);
  });

  it('enseña sus IV o sus EV, y dice si se lleva a uno de una especie', async () => {
    const t = start([mon('pikachu', { ivs })]);
    expect(await t.run('show_stats', 0, 'ivs', 'attack', 'spAttack', 'speed')).toEqual({ strVars: { 0: '2', 1: '5', 2: '4' } });
    expect(await t.run('show_stats', 5, 'evs', 'hp')).toEqual({ strVars: { 0: '0' } });
    expect([await t.value('in_party', 'SPECIES_PIKACHU'), await t.value('in_party', 'SPECIES_ROTOM')]).toEqual([1, 0]);
  });

  it('mira y apunta en la Pokédex: una forma cuenta como su especie', async () => {
    const t = start([mon('pikachu')]);
    expect([await t.value('dex_seen', 'SPECIES_ROTOM'), await t.value('dex_set_seen', 'SPECIES_ROTOM_HEAT'), await t.value('dex_seen', 'SPECIES_ROTOM'), await t.value('dex_caught', 'SPECIES_ROTOM')]).toEqual([0, 0, 1, 0]);
    await t.run('dex_set_caught', 'SPECIES_SQUIRTLE');
    await t.run('dex_set_caught', 'SPECIES_NADA');
    expect([await t.value('dex_seen', 'SPECIES_SQUIRTLE'), await t.value('dex_caught', 'SPECIES_SQUIRTLE'), await t.value('dex_seen', 'SPECIES_NADA')]).toEqual([1, 1, 0]);
  });
});
