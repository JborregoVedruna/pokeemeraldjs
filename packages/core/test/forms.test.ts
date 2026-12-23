import { describe, expect, it } from 'vitest';
import {
  AbilityId,
  DefaultDamageCalculator,
  TurnBasedBattleEngine,
  appearanceSpeciesId,
  battleWeatherForm,
  revertedForm,
  tryFormChange,
  unownLetter,
  weatherMatches,
  withForm,
  type BattleAction,
  type BattleSetup,
  type BattleState,
  type BattlerRef,
  type PokemonData,
} from '../src';
import { CATALOG, MidRandom, makePokemon, species } from './helpers';

const PLAYER: BattlerRef = { side: 'player', slot: 0 };
const OPPONENT: BattlerRef = { side: 'opponent', slot: 0 };

const wildSetup = (player: PokemonData[], wild: PokemonData[], weather: BattleSetup['initialWeather'] = { weather: 'none', turnsLeft: null }): BattleSetup => ({
  kind: 'wild', format: 'single', playerParty: player, opponentParty: wild, opponentTrainer: null, initialWeather: weather,
});

const submit = (engine: TurnBasedBattleEngine, state: BattleState, action: BattleAction) => {
  const r = engine.submitActions(state, [action]);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};

describe('Formas: reglas de las tablas del original', () => {
  it('las máscaras de clima admiten uniones y negaciones', () => {
    expect(weatherMatches('B_WEATHER_SUN', 'harsh_sun')).toBe(true);
    expect(weatherMatches('B_WEATHER_ICY_ANY', 'snow')).toBe(true);
    expect(weatherMatches('~(B_WEATHER_SUN | B_WEATHER_RAIN | B_WEATHER_ICY_ANY)', 'sandstorm')).toBe(true);
    expect(weatherMatches('~(B_WEATHER_SUN | B_WEATHER_RAIN | B_WEATHER_ICY_ANY)', 'rain')).toBe(false);
  });

  it('Castform con Predicción toma la forma del clima; sin la habilidad no cambia', () => {
    const castform = species('castform');
    expect(battleWeatherForm(castform, 'sun', AbilityId('forecast'))).toBe('castform_sunny');
    expect(battleWeatherForm(castform, 'rain', AbilityId('forecast'))).toBe('castform_rainy');
    expect(battleWeatherForm(castform, 'hail', AbilityId('forecast'))).toBe('castform_snowy');
    expect(battleWeatherForm(species('castform_rainy'), 'none', AbilityId('forecast'))).toBe('castform');
    expect(battleWeatherForm(castform, 'rain', AbilityId('cloud_nine'))).toBeNull();
    expect(revertedForm(species('castform_sunny'), 'end_battle')).toBe('castform');
  });

  it('el Meteorito cambia a Deoxys de forma en ciclo, con las estadísticas de la forma nueva', () => {
    const use = (id: string) => String(tryFormChange(makePokemon(id, 30), 'item_use', species as never, { itemUsed: 'meteorite' }).speciesId);
    expect(use('deoxys')).toBe('deoxys_attack');
    expect(use('deoxys_speed')).toBe('deoxys');
    expect(use('castform')).toBe('castform');
    const deoxys = makePokemon('deoxys', 30);
    const attack = withForm(deoxys, species('deoxys'), species('deoxys_attack'));
    expect(attack.speciesId).toBe('deoxys_attack');
    expect(attack.stats.attack).toBeGreaterThan(deoxys.stats.attack);
    expect(attack.stats.hp - attack.currentHp).toBe(deoxys.stats.hp - deoxys.currentHp);
  });

  it('la letra de Unown sale de su personalidad (GET_UNOWN_LETTER)', () => {
    expect(unownLetter(0)).toBe(0);
    expect(unownLetter(1)).toBe(1);
    expect(unownLetter(0x03030303)).toBe(255 % 28);
    const unown = species('unown');
    expect(appearanceSpeciesId(unown, 'unown', 0)).toBe('unown');
    expect(appearanceSpeciesId(unown, 'unown', 1)).toBe('unown_b');
    // Letra 27 (?) = 0b011011: 0b11 del primer byte, 0b10 del segundo y 0b01 del tercero.
    expect(unownLetter(0x10203)).toBe(27);
    expect(appearanceSpeciesId(unown, 'unown', 0x10203)).toBe('unown_question');
    expect(appearanceSpeciesId(species('castform'), 'castform', 1)).toBe('castform');
  });
});

describe('Formas en combate: Castform', () => {
  it('Danza Lluvia lo vuelve Castform Lluvia (tipo Agua) y al acabar el combate vuelve a su forma', () => {
    const engine = new TurnBasedBattleEngine(CATALOG, new DefaultDamageCalculator(), new MidRandom());
    const castform = makePokemon('castform', 25, ['rain_dance'], { abilityId: AbilityId('forecast') });
    let { state } = engine.start(wildSetup([castform], [makePokemon('zigzagoon', 3, ['growl'])]));
    const turn = submit(engine, state, { kind: 'fight', actor: PLAYER, moveSlot: 0, target: OPPONENT });
    state = turn.state;
    const changed = turn.events.find((e) => e.type === 'battle.form_changed');
    expect(changed && changed.type === 'battle.form_changed' ? changed.pokemon.speciesId : null).toBe('castform_rainy');
    expect(state.sides.player.party[0]?.speciesId).toBe('castform_rainy');
    const fled = submit(engine, state, { kind: 'run', actor: PLAYER });
    expect(fled.state.phase).toBe('finished');
    expect(fled.state.sides.player.party[0]?.speciesId).toBe('castform');
  });

  it('con sol desde el principio sale ya en su forma soleada', () => {
    const engine = new TurnBasedBattleEngine(CATALOG, new DefaultDamageCalculator(), new MidRandom());
    const castform = makePokemon('castform', 25, ['tackle'], { abilityId: AbilityId('forecast') });
    const { state, events } = engine.start(wildSetup([castform], [makePokemon('zigzagoon', 3)], { weather: 'sun', turnsLeft: null }));
    expect(events.some((e) => e.type === 'battle.form_changed')).toBe(true);
    expect(state.sides.player.party[0]?.speciesId).toBe('castform_sunny');
  });
});
