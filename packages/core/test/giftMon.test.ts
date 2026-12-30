import { describe, expect, it } from 'vitest';
import { EMPTY_GAME_CONFIG, giftBall, giftShiny, giftTemplate, MapId, readGift, ScriptEngine, type GiftDetails, type ScriptArg, type ScriptData } from '../src/index';
import { species } from './helpers';
import { playerAt } from './playerAt';

/** Lee los datos tal cual, sin variables ni constantes. */
const read = (...args: ScriptArg[]): GiftDetails => readGift(args, (arg) => arg);
/** Una especie con sus tres huecos de habilidad, y otra con el segundo vacío. */
const full = { ...species('pikachu'), abilities: ['static', 'surge_surfer'], hiddenAbility: 'lightning_rod' } as never;
const single = { ...species('pikachu'), abilities: ['static'], hiddenAbility: null } as never;

describe('lo que va detrás de la especie y el nivel', () => {
  it('por orden, por su nombre o mezclado; en blanco es no ponerlo', () => {
    expect(read('ITEM_ORAN_BERRY', 'ITEM_LUXURY_BALL', 3)).toEqual({ item: 'ITEM_ORAN_BERRY', ball: 'ITEM_LUXURY_BALL', nature: 3 });
    expect(read('', 'ITEM_LUXURY_BALL')).toEqual({ ball: 'ITEM_LUXURY_BALL' });
    expect(read('ITEM_X', 'move2 = MOVE_SURF', 'hpIv=31', 'ITEM_Y')).toEqual({ item: 'ITEM_X', move2: 'MOVE_SURF', hpIv: 31, ball: 'ITEM_Y' });
    // Un nombre que no existe se salta.
    expect(read('peso = 3')).toEqual({});
  });
});

describe('lo que se pide a la fábrica', () => {
  it('sin decir nada, solo la especie y el nivel', () => {
    expect(giftTemplate(full, 5, {})).toEqual({ speciesId: 'pikachu', level: 5, evs: {}, ivs: {} });
    expect(giftTemplate(full, 5, { item: 'ITEM_NONE', move1: 'MOVE_NONE', gender: 255, nature: 25 })).toEqual({ speciesId: 'pikachu', level: 5, evs: {}, ivs: {} });
  });

  it('el objeto, los movimientos, el sexo, la naturaleza y lo de Dinamax y Teracristal', () => {
    const made = giftTemplate(full, 5, { item: 'ITEM_ORAN_BERRY', move1: 'MOVE_SURF', move3: 'MOVE_FLY', gender: 254, nature: 1, gmaxFactor: 1, dmaxLevel: 4, teraType: 'TYPE_FIRE' });
    expect(made).toMatchObject({ heldItemId: 'oran_berry', moves: ['surf', 'fly'], gender: 'female', nature: 'lonely', gigantamaxFactor: true, dynamaxLevel: 4, teraType: 'fire' });
    expect(giftTemplate(full, 5, { gender: 'MON_MALE', nature: 'NATURE_NAUGHTY', gmaxFactor: 'TRUE' })).toMatchObject({ gender: 'male', nature: 'naughty', gigantamaxFactor: true });
  });

  it('la habilidad va por su hueco, y uno vacío es el primero', () => {
    expect([0, 1, 2].map((abilityNum) => giftTemplate(full, 5, { abilityNum }).abilityId)).toEqual(['static', 'surge_surfer', 'lightning_rod']);
    expect([1, 2].map((abilityNum) => giftTemplate(single, 5, { abilityNum }).abilityId)).toEqual(['static', 'static']);
  });

  it('un IV por encima del tope es al azar, y el esfuerzo no pasa de 252 ni de 510 en total', () => {
    expect(giftTemplate(full, 5, { hpIv: 31, atkIv: 32, speedIv: 0 }).ivs).toEqual({ hp: 31, speed: 0 });
    expect(giftTemplate(full, 5, { hpEv: 300, atkEv: 252, defEv: 100, speedEv: 4 }).evs).toEqual({ hp: 252, attack: 252, defense: 6, speed: 0 });
  });

  it('el color y la bola', () => {
    expect([{}, { shinyMode: 0 }, { shinyMode: 1 }, { shinyMode: 2 }, { shinyMode: 'SHINY_MODE_ALWAYS' }].map((one) => giftShiny(one))).toEqual([undefined, false, true, undefined, true]);
    expect([giftBall({}), giftBall({ ball: 'ITEM_LUXURY_BALL' })]).toEqual(['poke_ball', 'luxury_ball']);
  });
});

describe('la orden givemon', () => {
  const data = {
    labels: {
      Sencillo: { kind: 'script', commands: [{ op: 'givemon', args: ['SPECIES_PIKACHU', 5] }, { op: 'end', args: [] }] },
      Completo: { kind: 'script', commands: [{ op: 'givemon', args: ['SPECIES_PIKACHU', 5, 'VAR_OBJETO', 'move1 = MOVE_SURF', 'isEgg = 1'] }, { op: 'end', args: [] }] },
    },
    mapScripts: {}, multichoices: {}, constants: { ITEM_ORAN_BERRY: 7 }, stdScripts: {}, textGroups: {},
  } as unknown as ScriptData;
  const engine = new ScriptEngine(data, EMPTY_GAME_CONFIG);

  it('pasa todo lo que dice el guion; una variable con el número de un objeto, por su nombre', () => {
    const effect = (label: string) => engine.next(engine.start(label), { player: playerAt(MapId('Pueblo')).setVar('VAR_OBJETO', 7), speciesName: String }).effect;
    expect(effect('Sencillo')).toEqual({ kind: 'give_mon', species: 'SPECIES_PIKACHU', level: 5 });
    expect(effect('Completo')).toEqual({ kind: 'give_mon', species: 'SPECIES_PIKACHU', level: 5, egg: true, details: { item: 'ITEM_ORAN_BERRY', move1: 'MOVE_SURF', isEgg: 1 } });
  });
});
