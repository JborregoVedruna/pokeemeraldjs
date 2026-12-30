import { describe, expect, it } from 'vitest';
import { canHyperTrain, hyperTrain, moreOrder, moreSpecial, monStats, statusFromBits, trainedIvs, type ScriptArg } from '../src';
import { makePokemon, species } from './helpers';

const IVS = { hp: 31, attack: 0, defense: 10, speed: 5, spAttack: 6, spDefense: 7 };
const mon = makePokemon('pikachu', 50, ['tackle'], { ivs: IVS });

describe('el entrenamiento extremo', () => {
  it('se puede con lo que no está al máximo, una vez; cuenta como 31 sin cambiar los IV', () => {
    expect([canHyperTrain(mon, 'hp'), canHyperTrain(mon, 'attack')]).toEqual([false, true]);
    const trained = hyperTrain(hyperTrain(mon, 'attack'), 'attack');
    expect([trained.hyperTrained, trained.ivs, canHyperTrain(trained, 'attack')]).toEqual([['attack'], IVS, false]);
    expect(trainedIvs(trained)).toEqual({ ...IVS, attack: 31 });
    const [before, after] = [monStats(species('pikachu'), mon), monStats(species('pikachu'), trained)];
    expect([after.attack > before.attack, after.defense === before.defense]).toEqual([true, true]);
  });
});

describe('el estado que pide un guion', () => {
  it('por su nombre o por su número', () => {
    expect(['STATUS1_NONE', 'STATUS1_SLEEP_TURN(3)', 'STATUS1_SLEEP', 'STATUS1_BURN', 'OTRO'].map(statusFromBits)).toEqual([{ kind: 'none' }, { kind: 'sleep', turnsLeft: 3 }, { kind: 'sleep', turnsLeft: 7 }, { kind: 'burn' }, { kind: 'none' }]);
    expect([8, 32, 64, 4096, 0x280].map(statusFromBits)).toEqual([{ kind: 'poison' }, { kind: 'freeze' }, { kind: 'paralysis' }, { kind: 'frostbite' }, { kind: 'toxic', counter: 2 }]);
  });
});

describe('las órdenes de guion sobre un Pokémon', () => {
  const ctx = { value: (arg: ScriptArg | undefined) => (arg === 'VAR_X' ? 3 : Number(arg ?? 0)), named: (prefix: string, arg: ScriptArg | undefined) => (arg === 'VAR_X' ? `${prefix}THREE` : arg) };
  const order = (op: string, ...args: ScriptArg[]) => moreOrder(op, args, ctx);

  it('cada una con su hueco delante y lo que contesta', () => {
    expect(order('canhypertrain', 'STAT_ATK', 'VAR_X')).toEqual({ kind: 'mon_order', name: 'can_hyper_train', resultVar: 'VAR_RESULT', args: [3, 'STAT_ATK'] });
    expect(order('hypertrain', 1, 0)).toEqual({ kind: 'mon_order', name: 'hyper_train', resultVar: null, args: [0, 1] });
    const names = (['hasgigantamaxfactor', 'togglegigantamaxfactor', 'checkteratype', 'setteratype', 'setstatus1', 'setko', 'getseenmon', 'getcaughtmon', 'setseenmon', 'setcaughtmon', 'checkspecies'] as const).map((op) => order(op, 1, ...(op === 'checkspecies' ? [] : [2])));
    expect(names.map((effect) => (effect?.kind === 'mon_order' ? `${effect.name}:${effect.args.join(',')}` : null))).toEqual([
      'gigantamax:1', 'toggle_gigantamax:1', 'tera_type:1', 'set_tera_type:2,1', 'set_status:2,1', 'set_ko:1', 'dex_seen:1', 'dex_caught:1', 'dex_set_seen:1', 'dex_set_caught:1', 'in_party:1',
    ]);
  });

  it('createmon lleva lo mismo que givemon detrás; lo demás se dice solo', () => {
    expect(order('createmon', 1, 0, 'VAR_X', 20, 'ITEM_ORAN_BERRY', 'move1 = MOVE_SURF')).toEqual({ kind: 'create_mon', foe: true, slot: 0, species: 'SPECIES_THREE', level: 20, details: { item: 'ITEM_ORAN_BERRY', move1: 'MOVE_SURF' } });
    expect(order('createmon', 'B_SIDE_PLAYER', 2, 'SPECIES_ABRA', 5)).toEqual({ kind: 'create_mon', foe: false, slot: 2, species: 'SPECIES_ABRA', level: 5, details: {} });
    const choose = { kind: 'choose_party_mon', mode: 'party', move: null, species: 'SPECIES_ABRA' };
    expect([order('checkspecies_choose', 'SPECIES_ABRA'), order('checkspecies', 'SPECIES_ABRA', 'OPEN_PARTY_SCREEN'), order('checkspecies', 'SPECIES_ABRA', 1)]).toEqual([choose, choose, choose]);
    expect([order('setwilddoubleflag'), order('pickpartymon', 4)]).toEqual([{ kind: 'wild_double' }, { kind: 'pick_party_mon', mode: 4 }]);
  });

  it('los special pasan sus variables', () => {
    const value = (arg: ScriptArg | undefined) => (arg === 'VAR_0x8004' ? 2 : 9);
    expect(moreSpecial('mon.offensive_evs', value)).toEqual({ kind: 'mon_order', name: 'show_stats', resultVar: null, args: [2, 'evs', 'attack', 'spAttack', 'speed'] });
    expect(moreSpecial('mon.defensive_ivs', value)).toMatchObject({ args: [2, 'ivs', 'hp', 'defense', 'spDefense'] });
    expect([moreSpecial('mon.set_mint', value), moreSpecial('mon.set_ability', value)]).toMatchObject([{ name: 'set_mint', args: [2, 9] }, { name: 'set_ability', args: [2, 9] }]);
    expect([moreSpecial('code.enter', value), moreSpecial('code.check', value), moreSpecial('clock.view', value)]).toEqual([{ kind: 'enter_code' }, { kind: 'check_code', code: '' }, null]);
  });
});
