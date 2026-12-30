import { describe, expect, it } from 'vitest';
import {
  DefaultDamageCalculator, TurnBasedBattleEngine, battlerAtPosition, joinOpenings, moreOrder, openingStatus, openingStatusOf, positionNumber,
  type BattleOpening, type BattleState, type PokemonData, type ScriptArg,
} from '../src';
import { CAT, MidRandom, calm, mon } from './battlePlay';

/** Empieza un combate con eso puesto y, si se pide, deja pasar unos turnos sin que nadie haga nada. */
const open = (opening: BattleOpening, { me = [mon('wobbuffet', calm)], foe = [mon('wobbuffet', calm)], turns = 0, double = false }: { me?: PokemonData[]; foe?: PokemonData[]; turns?: number; double?: boolean } = {}) => {
  const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), new MidRandom());
  const first = engine.start({ kind: 'wild', format: double ? 'double' : 'single', playerParty: me, opponentParty: foe, opponentTrainer: null, initialWeather: { weather: 'none', turnsLeft: null }, opening });
  let state: BattleState = first.state;
  const events = [...first.events];
  for (let i = 0; i < turns; i++) {
    const r = engine.submitActions(state, state.sides.player.active.map((_, slot) => ({ kind: 'fight', actor: { side: 'player', slot }, moveSlot: 0, target: { side: 'opponent', slot: 0 } })));
    if (!r.ok) throw new Error(r.error.message);
    state = r.value.state;
    events.push(...r.value.events);
  }
  return { engine, state, events, field: state.field ?? {}, said: events.flatMap((e) => (e.type === 'battle.message' ? [e.key] : [])), anims: events.flatMap((e) => (e.type === 'battle.general_anim' ? [e.anim] : [])) };
};
const only = (...statuses: string[]): BattleOpening => ({ statuses });

describe('cómo se pide', () => {
  it('por la constante, por la ficha del entrenador y por la posición', () => {
    expect([openingStatus('STARTING_STATUS_TRICK_ROOM'), openingStatusOf(' Spikes Player L2 '), openingStatusOf('Electric Terrain Temporary')]).toEqual(['trick_room', 'spikes_player_l2', 'electric_terrain_temporary']);
    expect([0, 1, 2, 3].map(battlerAtPosition)).toEqual([{ side: 'player', slot: 0 }, { side: 'opponent', slot: 0 }, { side: 'player', slot: 1 }, { side: 'opponent', slot: 1 }]);
    expect([positionNumber('B_POSITION_OPPONENT_RIGHT'), positionNumber(2), positionNumber('OTRA'), positionNumber(undefined)]).toEqual([3, 2, 0, 0]);
  });

  it('lo que piden varios se junta, sin repetir; sin nada, nada', () => {
    const boosts = [{ at: battlerAtPosition(1), stats: { attack: 1 } }];
    expect(joinOpenings(only('swamp_player'), null, { boosts }, only('swamp_player', 'trick_room'))).toEqual({ statuses: ['swamp_player', 'trick_room'], boosts });
    expect([joinOpenings(undefined, {}), joinOpenings({ boosts })]).toEqual([undefined, { boosts }]);
  });

  it('las órdenes de guion', () => {
    const order = (op: string, ...args: ScriptArg[]) => moreOrder(op, args, { value: (arg) => (arg === 'VAR_X' ? 3 : Number(arg ?? 0)), named: (_, arg) => arg });
    expect(order('setstartingstatus', 'STARTING_STATUS_WEATHER_RAIN')).toEqual({ kind: 'battle_opening', opening: only('weather_rain') });
    expect(order('settotemboost', 'B_POSITION_OPPONENT_LEFT', 1, 0, -2)).toEqual({ kind: 'battle_opening', opening: { boosts: [{ at: { side: 'opponent', slot: 0 }, stats: { attack: 1, speed: -2 } }] } });
    expect(order('totemboost_spatk2', 'VAR_X')).toEqual({ kind: 'battle_opening', opening: { boosts: [{ at: { side: 'opponent', slot: 1 }, stats: { spAttack: 2 } }] } });
    expect([order('totemboost_nada1', 1), order('otra')]).toEqual([null, null]);
  });
});

describe('lo que ya está puesto al empezar', () => {
  it('un campo o una zona, cinco turnos o para siempre', () => {
    const short = open(only('grassy_terrain_temporary', 'magic_room_temporary'));
    expect([short.field['terrain'], short.field['terrainTurns'], short.field['magicRoom']]).toEqual(['grassy', 5, 5]);
    expect(short.said).toEqual(expect.arrayContaining(['STRINGID_TERRAINBECOMESGRASSY', 'STRINGID_BIZARREARENACREATED']));
    expect(short.anims).toContain('magic_room');
    const long = open(only('trick_room', 'psychic_terrain'), { turns: 7 });
    expect([long.field['trickRoom'], long.field['terrain']]).toEqual([9999, 'psychic']);
    // Acaba a su hora.
    const over = open(only('trick_room_temporary'), { turns: 5 });
    expect([over.field['trickRoom'], over.said.includes('STRINGID_TRICKROOMENDS')]).toEqual([undefined, true]);
  });

  it('el viento y lo de los Votos, cada uno en su lado', () => {
    const { state, field, said, anims } = open(only('tailwind_opponent_temporary', 'rainbow_player_temporary', 'swamp_opponent'), { turns: 1, foe: [mon('wobbuffet', calm, { ability: 'wind_rider' })] });
    expect([state.sides.opponent.conditions.tailwindTurns, state.sides.player.conditions.tailwindTurns, field['rainbow:player'], field['swamp:opponent']]).toEqual([3, 0, 3, 9999]);
    // Surcavientos se aprovecha también de este.
    expect(state.sides.opponent.active[0]!.stages.attack).toBeGreaterThan(0);
    expect(said).toEqual(expect.arrayContaining(['STRINGID_TAILWINDBLEW', 'STRINGID_ARAINBOWAPPEAREDONSIDE', 'STRINGID_SWAMPENVELOPEDSIDE']));
    expect(anims).toEqual(expect.arrayContaining(['tailwind', 'rainbow', 'swamp']));
    expect(open(only('tailwind_player'), { turns: 6 }).state.sides.player.conditions.tailwindTurns).toBe(9999);
  });

  it('las trampas hieren ya a los primeros', () => {
    const { state, said } = open(only('spikes_player_l2', 'stealth_rock_opponent', 'toxic_spikes_opponent_l1', 'sharp_steel_player', 'sticky_web_opponent'));
    expect(state.sides.player.conditions).toMatchObject({ spikesLayers: 2, steelsurge: true });
    expect(state.sides.opponent.conditions).toMatchObject({ stealthRock: true, toxicSpikesLayers: 1, stickyWeb: true });
    const [me, foe] = [state.sides.player.party[0]!, state.sides.opponent.party[0]!];
    expect([me.currentHp < me.stats.hp, foe.currentHp < foe.stats.hp, foe.status.kind, state.sides.opponent.active[0]!.stages.speed]).toEqual([true, true, 'poison', -1]);
    expect(said).toEqual(expect.arrayContaining(['STRINGID_SPIKESSCATTERED', 'STRINGID_POINTEDSTONESFLOAT', 'STRINGID_PKMNHURTBYSPIKES']));
  });

  it('si con ellas cae alguno, se pide otro antes de elegir nada; sin más, se acaba', () => {
    const weak = mon('charizard', calm, { hp: 0.01 });
    const asked = open(only('stealth_rock_player'), { me: [weak, mon('wobbuffet', calm)] });
    expect([asked.state.phase, asked.state.turn]).toEqual(['awaiting_replacement', 1]);
    const next = asked.engine.submitReplacement(asked.state, 1);
    expect(next.ok && [next.value.state.phase, next.value.state.turn]).toEqual(['awaiting_actions', 1]);
    expect(open(only('stealth_rock_player'), { me: [weak] }).state.outcome).toEqual({ kind: 'lose' });
  });

  it('el tiempo, cinco turnos o para siempre; lo repetido y lo que no existe no hacen nada', () => {
    expect(open(only('weather_rain_temporary')).state.weather).toEqual({ weather: 'rain', turnsLeft: 5 });
    expect(open(only('weather_sun'), { turns: 7 }).state.weather).toEqual({ weather: 'sun', turnsLeft: null });
    const twice = open(only('weather_sun', 'weather_sun_temporary', 'misty_terrain', 'misty_terrain_temporary', 'wonder_room', 'wonder_room_temporary', 'tailwind_player', 'tailwind_player_temporary', 'swamp_player', 'swamp_player_temporary', 'sticky_web_player', 'sticky_web_player', 'nada', 'nada_player'));
    expect(twice.said.filter((key) => /TERRAINBECOMES|BIZARRE|TAILWINDBLEW|SWAMPENV|STICKYWEBUSED/.test(key))).toHaveLength(5);
    expect(twice.state.weather).toEqual({ weather: 'sun', turnsLeft: null });
  });

  it('los dominantes, con sus niveles, sin pasarse de seis', () => {
    const { state, said, anims } = open({ boosts: [{ at: { side: 'opponent', slot: 0 }, stats: { attack: 2, speed: -9, defense: 9 } }, { at: { side: 'opponent', slot: 1 }, stats: { attack: 1 } }] });
    expect(state.sides.opponent.active[0]!.stages).toMatchObject({ attack: 2, speed: -6, defense: 6, spAttack: 0 });
    // El otro hueco está vacío: solo se anuncia uno.
    expect([said.filter((key) => key === 'STRINGID_AURAFLAREDTOLIFE').length, anims]).toEqual([1, ['totem_flare']]);
  });
});
