import { describe, expect, it } from 'vitest';
import { withSlides, type BattleSetup, type Trainer, type TrainerSlide, type TrainerSlides } from '../src';
import { calm, mon, play } from './battlePlay';

/** Las frases de los entrenadores en mitad del combate (trainer_slide.c). Cada una dice el nombre de su momento. */
const trainer = (slides?: TrainerSlides, over: Partial<Trainer> = {}): Trainer => ({
  id: 'T', trainerClass: 'LASS', name: 'ANA', gender: 'female', party: [], items: [], aiFlags: [], doubleBattle: false, baseReward: 0, sprite: '', introText: null, defeatText: null,
  encounterMusic: null, battleMusic: '', ...(slides ? { slides } : {}), ...over,
} as unknown as Trainer);
/** Lo que se dice en un combate, en orden. */
const said = (player: ReturnType<typeof mon>[], opponent: ReturnType<typeof mon>[], slides: TrainerSlides, options: Parameters<typeof play>[2] = {}, setup: Partial<BattleSetup> = {}): string[] =>
  play(player, opponent, { kind: 'trainer', ...options, setup: { opponentTrainer: trainer(slides), ...setup } }).events.flatMap((e) => (e.type === 'battle.trainer_slide' ? [e.text] : []));
/** Solo esos momentos. */
const only = (...names: TrainerSlide[]): TrainerSlides => Object.fromEntries(names.map((n) => [n, n]));

describe('las frases de los entrenadores', () => {
  it('antes del primer turno, una sola vez; en un salvaje, nadie', () => {
    const slides = only('before_first_turn');
    expect(said([mon('snorlax', calm)], [mon('snorlax', calm)], slides, { turns: 3 })).toEqual(['before_first_turn']);
    expect(said([mon('snorlax', calm)], [mon('snorlax', calm)], slides, { kind: 'wild' })).toEqual([]);
  });

  it('al acabar el turno, una cosa por turno: lo supereficaz y lo del mismo tipo', () => {
    const slides = only('defender_takes_first_super_effective_hit', 'defender_takes_first_stab_move', 'attacker_lands_first_stab_move', 'defender_takes_first_critical_hit');
    expect(said([mon('squirtle', ['water_gun'], { level: 20 })], [mon('onix', calm, { level: 100 }), mon('onix', calm, { level: 100 })], slides, { turns: 4 })).toEqual(['defender_takes_first_super_effective_hit', 'defender_takes_first_stab_move']);
    // El suyo también: Avalancha contra un Volador.
    expect(said([mon('snorlax', calm, { level: 100 })], [mon('onix', ['rock_throw'], { level: 20 })], slides, { turns: 2 })).toEqual(['attacker_lands_first_stab_move']);
  });

  it('un golpe crítico, dado o recibido', () => {
    const slides = only('defender_takes_first_critical_hit', 'attacker_lands_first_critical_hit');
    expect(said([mon('snorlax', ['frost_breath'], { level: 20 })], [mon('snorlax', calm, { level: 100 })], slides)).toEqual(['defender_takes_first_critical_hit']);
    expect(said([mon('snorlax', calm, { level: 100 })], [mon('snorlax', ['frost_breath'], { level: 20 })], slides)).toEqual(['attacker_lands_first_critical_hit']);
  });

  it('un movimiento que no afecta, si no ha caído ninguno de los suyos', () => {
    const slides = only('defender_takes_first_ineffective', 'attacker_lands_first_ineffective');
    expect(said([mon('snorlax', ['tackle'])], [mon('gastly', calm)], slides)).toEqual(['defender_takes_first_ineffective']);
    expect(said([mon('gastly', calm)], [mon('snorlax', ['tackle'])], slides)).toEqual(['attacker_lands_first_ineffective']);
    expect(said([mon('snorlax', ['tackle'])], [mon('gastly', calm), mon('onix', calm, { hp: 0 })].map((p, i) => (i ? { ...p, currentHp: 0 } : p)), slides)).toEqual([]);
  });

  it('al caer el primero y al salir el último', () => {
    const slides = only('defender_loses_first_mon', 'self_last_switchin', 'attacker_faints_first_mon');
    expect(said([mon('mewtwo', ['psychic'], { level: 100 })], [mon('zubat', calm, { level: 5 }), mon('snorlax', calm, { level: 100 })], slides, { turns: 2 })).toEqual(['defender_loses_first_mon', 'self_last_switchin']);
  });

  it('cuando es el jugador quien pierde a uno y saca al último', () => {
    const slides = only('attacker_faints_first_mon', 'opponent_last_switchin');
    const { engine, state, events } = play([mon('zubat', calm, { level: 5 }), mon('snorlax', calm)], [mon('mewtwo', ['psychic'], { level: 100 })], { kind: 'trainer', setup: { opponentTrainer: trainer(slides) } });
    expect(events.flatMap((e) => (e.type === 'battle.trainer_slide' ? [e.text] : []))).toEqual(['attacker_faints_first_mon']);
    expect(state.phase).toBe('awaiting_replacement');
    const next = engine.submitReplacement(state, 1);
    if (!next.ok) throw new Error(next.error.message);
    expect(next.value.events.flatMap((e) => (e.type === 'battle.trainer_slide' ? [e.text] : []))).toEqual(['opponent_last_switchin']);
  });

  it('al último le queda la mitad, o menos de un cuarto; el de cada lado', () => {
    const slides = only('self_last_half_hp', 'self_last_low_hp', 'opponent_last_half_hp', 'opponent_last_low_hp');
    const full = mon('snorlax', calm);
    expect(said([full], [mon('snorlax', calm, { hp: 0.4 })], slides, { turns: 2 })).toEqual(['self_last_half_hp']);
    expect(said([full], [mon('snorlax', calm, { hp: 0.2 })], slides, { turns: 2 })).toEqual(['self_last_low_hp']);
    expect(said([mon('snorlax', calm, { hp: 0.4 })], [full], slides)).toEqual(['opponent_last_half_hp']);
    expect(said([mon('snorlax', calm, { hp: 0.2 })], [full], slides)).toEqual(['opponent_last_low_hp']);
    // Con otro en el banquillo no es el último.
    expect(said([full], [mon('snorlax', calm, { hp: 0.4 }), full], slides)).toEqual([]);
  });

  it('la misma frase en dos momentos se dice una vez', () => {
    const slides = { self_last_half_hp: '¡No!', self_last_low_hp: '¡No!' };
    expect(said([mon('snorlax', ['dragon_rage'], { level: 100 })], [mon('snorlax', calm, { hp: 0.45, level: 40 })], slides, { turns: 3 })).toEqual(['¡No!']);
  });

  it('con dos rivales y un compañero habla cada uno; un rival solo en dobles, una vez', () => {
    const four = [mon('snorlax', calm), mon('snorlax', calm)];
    const slides = (who: string): TrainerSlides => ({ before_first_turn: who });
    expect(said(four, four, {}, { double: true }, { opponentTrainer: trainer(slides('A')), opponentTrainerB: trainer(slides('B'), { id: 'U' as never }), playerPartner: trainer(slides('C'), { id: 'V' as never }), opponentOwners: [0, 1], playerOwners: [0, 1] } as Partial<BattleSetup>)).toEqual(['A', 'B', 'C']);
    expect(said(four, four, slides('A'), { double: true })).toEqual(['A']);
  });

  it('al usar una mecánica especial, su entrenador o el rival', () => {
    const slides = only('opponent_mega_evolution', 'opponent_tera', 'opponent_z_move', 'opponent_dynamax', 'self_mega_evolution');
    const venusaur = mon('venusaur', ['tackle'], { held: 'venusaurite' });
    expect(said([venusaur], [mon('snorlax', calm)], slides, { gimmick: 'mega' })).toEqual(['opponent_mega_evolution']);
    expect(said([mon('snorlax', ['tackle'], { held: 'normalium_z' })], [mon('snorlax', calm)], slides, { gimmick: 'z_move' })).toEqual(['opponent_z_move']);
  });
});

describe('withSlides', () => {
  it('le pone las suyas y las de cada dificultad, con las normales debajo', () => {
    const t = trainer(undefined, { difficulties: { hard: { items: [] } } });
    expect(withSlides(t, {})).toBe(t);
    expect(withSlides(t, { T: { self_tera: 'a', self_dynamax: 'b' }, 'T@hard': { self_tera: 'c' } })).toMatchObject({ slides: { self_tera: 'a' }, difficulties: { hard: { items: [], slides: { self_tera: 'c', self_dynamax: 'b' } } } });
    expect(withSlides(trainer(), { 'T@easy': { self_tera: 'c' } }).difficulties).toEqual({ easy: { slides: { self_tera: 'c' } } });
  });
});
