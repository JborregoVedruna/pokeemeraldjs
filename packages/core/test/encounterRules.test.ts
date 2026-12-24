import { describe, expect, it } from 'vitest';
import { calmMood, doubleWild, encounterTime, fishingBonus, seesPlayer, shinyOdds, tablesAt, visibleWildTurn, type EncounterTable, type GameConfig, type PlayerState, type WildBehavior, type WildSurroundings } from '../src';

const config = (features: GameConfig['features'], extra: Partial<GameConfig> = {}): GameConfig => ({ flags: { pokedex: 'DEX' }, features, ...extra }) as GameConfig;
const player = (flags: string[] = [], extra: Record<string, unknown> = {}): PlayerState => ({
  hasFlag: (f: string) => flags.includes(f), getVar: () => 0,
  inventory: { pocket: () => [], quantityOf: (id: string) => (id === 'shiny_charm' ? 1 : 0) },
  data: { party: [], repelStepsLeft: 0, ...extra },
}) as unknown as PlayerState;
const roll = (...values: number[]) => ({ nextInt: (n: number) => (values.shift() ?? 0) % n }) as never;

describe('tablas de encuentros por hora', () => {
  const table = (time?: 'morning' | 'night', rate = 1): EncounterTable => ({ method: 'land', rate, slots: [], ...(time ? { time } : {}) });
  it('apagadas, la de siempre', () => {
    expect(encounterTime(config({}), 'night')).toBeNull();
    expect(tablesAt([table(undefined, 5), table('night', 9)], null)).toEqual([table(undefined, 5)]);
  });
  it('encendidas, la de la hora; si no hay, la de respaldo, y con `strict`, ninguna', () => {
    const on = config({ 'encounters.byTime': true });
    const tables = [table('morning', 5), table('night', 9)];
    expect(tablesAt(tables, encounterTime(on, 'night'))[0]?.rate).toBe(9);
    expect(tablesAt(tables, encounterTime(on, 'evening'))[0]?.rate).toBe(5);
    expect(tablesAt(tables, encounterTime(config({ 'encounters.byTime': true, 'encounters.byTimeStrict': true }), 'evening'))).toEqual([]);
  });
});

describe('dos salvajes a la vez', () => {
  it('por defecto, nunca; con probabilidad, con su flag o con el acompañante', () => {
    expect(doubleWild(config({}), player(), roll(0), false)).toBe(false);
    expect(doubleWild(config({ 'wild.doubleChance': 30 }), player(), roll(29), false)).toBe(true);
    expect(doubleWild(config({ 'wild.doubleChance': 30 }), player(), roll(30), false)).toBe(false);
    expect(doubleWild(config({ 'wild.forceDoubleFlag': 'DOS' }), player(['DOS']), roll(0), false)).toBe(true);
    expect(doubleWild(config({}), player(), roll(0), true)).toBe(true);
    expect(doubleWild(config({ 'wild.doubleNeedsTwo': true, 'wild.forceDoubleFlag': '*' }), player(), roll(0), false)).toBe(false);
  });
});

describe('variocolor', () => {
  const charm = { shinyCharm: { item: 'shiny_charm', rolls: 2 } };
  it('el Amuleto Iris, el cebo y la cadena de pesca tiran más veces', () => {
    expect(shinyOdds(config({}), player())).toEqual({ rerolls: 0 });
    expect(shinyOdds(config({}, charm), player([], { repelStepsLeft: 5, lastSpray: 'lure' }), { fishingChain: 30 })).toEqual({ rerolls: 3 });
    expect(shinyOdds(config({ 'fishing.chain': true }, charm), player(), { fishingChain: 30 })).toEqual({ rerolls: 42 });
  });
  it('lo que lo obliga o lo impide', () => {
    expect(shinyOdds(config({ 'shiny.alwaysFlag': '*' }), player())).toEqual({ forced: true });
    expect(shinyOdds(config({ 'shiny.alwaysFlag': '*', 'shiny.neverFlag': '*' }), player())).toEqual({ forced: false });
    expect(shinyOdds(config({ 'shiny.onlyObtainable': true }), player(), { inPyramid: true })).toEqual({ forced: false });
    expect(shinyOdds(config({ 'shiny.needsPokeballs': true }), player(['DEX']))).toEqual({ forced: false });
    expect(shinyOdds(config({ 'shiny.needsPokeballs': true }), player())).toEqual({ rerolls: 0 });
  });
});

it('la pesca: apagada no suma nada; por la hora, veinte', () => {
  const lead = player([], { party: [{ isEgg: false, currentHp: 1, friendship: 210 }] });
  expect(fishingBonus(config({}), lead, {} as never, 'morning')).toBe(0);
  expect(fishingBonus(config({ 'fishing.timeOfDayBoost': true, 'fishing.followerBoost': true }), lead, {} as never, 'morning')).toBe(60);
});

describe('salvajes a la vista', () => {
  const behavior = (reaction: WildBehavior['reaction']): WildBehavior => ({ reaction, viewDistance: 4, viewWidth: 3, activeDistance: 5, idleSpeed: 'normal', activeSpeed: 'slow', calms: 'far' });
  const around = (x: number, y: number, free = true): WildSurroundings => ({ player: { x, y }, playerRushes: false, sameElevation: true, free: () => free, facesPlayer: () => false });
  const settings = { delays: [64], fleeTries: 2, despawnFrames: 30 };
  const options = { fleeDespawn: true, stays: false };
  const at = { x: 5, y: 5 };

  it('ven de frente, no de espaldas, y oyen correr', () => {
    expect(seesPlayer(at, 'down', behavior('chase'), around(6, 8))).toBe(true);
    expect(seesPlayer(at, 'up', behavior('chase'), around(6, 8))).toBe(false);
    expect(seesPlayer(at, 'up', { ...behavior('chase') }, { ...around(6, 8), playerRushes: true })).toBe(true);
    expect(seesPlayer(at, 'down', behavior('wander'), around(5, 6))).toBe(false);
  });
  it('el que persigue avisa y va a por el jugador; el que huye se aleja y, acorralado, se va', () => {
    const mood = calmMood();
    expect(visibleWildTurn(at, 'down', behavior('chase'), mood, around(5, 8), settings, options, roll())).toMatchObject({ sound: 'notice', steps: [{ kind: 'face', direction: 'down' }, { emote: 'exclamation' }] });
    expect(visibleWildTurn(at, 'down', behavior('chase'), mood, around(5, 8), settings, options, roll())).toMatchObject({ steps: [{ kind: 'walk', direction: 'down', speed: 'slow' }] });
    const scared = { ...calmMood(), aware: true };
    expect(visibleWildTurn(at, 'up', behavior('flee'), scared, around(5, 8), settings, options, roll())).toMatchObject({ steps: [{ kind: 'walk', direction: 'up' }] });
    for (let i = 0; i < 2; i++) visibleWildTurn(at, 'up', behavior('flee'), scared, around(5, 8, false), settings, options, roll());
    expect(visibleWildTurn(at, 'up', behavior('flee'), scared, around(5, 8, false), settings, options, roll())).toEqual({ kind: 'despawn' });
    expect(visibleWildTurn(at, 'up', behavior('flee'), scared, around(5, 8, false), settings, { ...options, stays: true }, roll()).kind).toBe('steps');
  });
  it('vuelve a lo suyo cuando el jugador se aleja', () => {
    const mood = { ...calmMood(), aware: true };
    visibleWildTurn(at, 'down', behavior('chase'), mood, around(5, 20), settings, options, roll());
    expect(mood.aware).toBe(false);
  });
});
