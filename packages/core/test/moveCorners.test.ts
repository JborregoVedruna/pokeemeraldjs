import { describe, expect, it } from 'vitest';
import type { BattleCatalog, PokemonData } from '../src';
import { Always, CAT, calm, mon, play, type Look } from './battlePlay';

/** Rincones de los movimientos que solo salen con un estado, una habilidad o unas reglas concretas, jugando el turno de verdad. */
type Options = NonNullable<Parameters<typeof play>[2]>;
type Side = Look & { readonly id?: string; readonly more?: Partial<PokemonData> };
const one = (moves: string[], { id = 'snorlax', more, ...look }: Side): PokemonData => ({ ...mon(id, moves, look), ...more });
/** Uno contra uno: el de cada lado con ese movimiento. */
const duel = (mine: string, theirs = 'splash', me: Side = {}, foe: Side = {}, options: Options = {}) =>
  play([one([mine], me)], [one([theirs], { id: 'chansey', level: 90, ...foe })], options);
/** Con las reglas de una generación. */
const rules = (changes: Record<string, number>): BattleCatalog => ({ ...CAT, features: Object.fromEntries(Object.entries(changes).map(([k, v]) => [`rules.${k}`, v])) }) as unknown as BattleCatalog;
const CHAMPIONS = 10;

describe('congelado', () => {
  it('Llama Embrujada descongela a quien la usa, y los de fuego a quien los recibe', () => {
    const wheel = duel('flame_wheel', 'splash', { status: 'freeze' });
    expect([wheel.me.status.kind, wheel.said.includes('thawed'), wheel.foe.currentHp < wheel.foe.stats.hp]).toEqual(['none', true, true]);
    const hit = duel('ember', 'splash', {}, { status: 'freeze' }, { random: new Always(0.5) });
    expect([hit.foe.status.kind, hit.said.includes('thawed')]).toEqual(['none', true]);
    // Uno de agua corriente, no.
    expect(duel('water_gun', 'splash', {}, { status: 'freeze' }, { random: new Always(0.5) }).foe.status.kind).toBe('freeze');
  });

  it('en las reglas de Champions se descongela como mucho al tercer turno', () => {
    const frozen = (turns: number, catalog = CAT) => duel('splash', 'splash', { status: 'freeze' }, {}, { turns, catalog, random: new Always(0.6) }).me.status.kind;
    const champions = rules({ freezeTurns: CHAMPIONS });
    expect([frozen(2, champions), frozen(3, champions), frozen(3)]).toEqual(['freeze', 'none', 'freeze']);
  });
});

describe('al recibir', () => {
  it('Impasible: más Velocidad al retroceder', () => {
    const r = duel('splash', 'fake_out', { ability: 'steadfast' });
    expect([r.said.includes('flinched'), r.mine.stages.speed]).toEqual([true, 1]);
    expect(duel('splash', 'fake_out').mine.stages.speed).toBe(0);
  });

  it('Lodo Líquido: el que absorbe pierde esos PS', () => {
    const r = duel('giga_drain', 'splash', { hp: 0.5 }, { ability: 'liquid_ooze' });
    expect(r.me.currentHp).toBeLessThan(Math.floor(r.me.stats.hp * 0.5));
    const plain = duel('giga_drain', 'splash', { hp: 0.5 });
    expect(plain.me.currentHp).toBeGreaterThan(Math.floor(plain.me.stats.hp * 0.5));
  });

  it('el afecto aguanta un golpe mortal con 1 PS, solo con el del jugador', () => {
    const loved = (friendship: number, at: number) => duel('splash', 'double_edge', { level: 5, hp: 0.5, more: { friendship } }, { id: 'snorlax' }, { random: new Always(at), catalog: { ...CAT, features: { 'stats.friendshipBoost': true } } as never });
    const saved = loved(255, 0.1);
    expect([saved.me.currentHp, saved.said.includes('STRINGID_BATTLERTOUGHEDITOUT')]).toEqual([1, true]);
    expect(loved(255, 0.5).me.currentHp).toBe(0);
    expect(loved(0, 0.1).me.currentHp).toBe(0);
  });

  it('Velo Sagrado para los movimientos de estado', () => {
    const r = play([one(['safeguard', 'splash'], { level: 90 })], [one(['thunder_wave'], { level: 40 })], {});
    expect([r.me.status.kind, r.said.includes('STRINGID_PKMNUSEDSAFEGUARD')]).toEqual(['none', true]);
  });

  it('Mochila Escape: al bajarle algo se retira', () => {
    const r = play([one(calm, { held: 'eject_pack' }), one(calm, { id: 'chansey' })], [one(['growl'], { level: 90 })], {});
    expect([r.me.heldItemId, r.said.includes('STRINGID_EJECTBUTTONACTIVATE')]).toEqual([null, true]);
  });

  it('Venganza devuelve el doble, y a un fantasma no le hace nada', () => {
    const bide = (id: string) => duel('bide', 'swift', { level: 90 }, { id, level: 40 }, { turns: 4 });
    const plain = bide('chansey');
    expect(plain.said).toContain('STRINGID_PKMNUNLEASHEDENERGY');
    expect(plain.foe.currentHp).toBeLessThan(plain.foe.stats.hp);
    const ghost = bide('gengar');
    expect(ghost.said).toContain('STRINGID_PKMNUNLEASHEDENERGY');
    expect(ghost.foe.currentHp).toBe(ghost.foe.stats.hp);
  });
});

describe('con el objeto del otro', () => {
  it('Picadura se come su baya y le hace efecto al que pica', () => {
    const r = duel('bug_bite', 'splash', { hp: 0.3 }, { held: 'sitrus_berry' });
    expect([r.foe.heldItemId, r.said.includes('STRINGID_BUGBITE')]).toEqual([null, true]);
    expect(r.me.currentHp).toBeGreaterThan(Math.floor(r.me.stats.hp * 0.3));
    expect(r.me.heldItemId ?? null).toBeNull();
    // Lo que no es una baya se queda.
    expect(duel('bug_bite', 'splash', {}, { held: 'leftovers' }).foe.heldItemId).toBe('leftovers');
  });

  it('Gas Corrosivo derrite el objeto, salvo con Viscosidad', () => {
    expect(duel('corrosive_gas', 'splash', {}, { held: 'leftovers' }).foe.heldItemId).toBeNull();
    const sticky = duel('corrosive_gas', 'splash', {}, { held: 'leftovers', ability: 'sticky_hold' });
    expect([sticky.foe.heldItemId, sticky.said.includes('STRINGID_NOEFFECTONTARGET')]).toEqual(['leftovers', true]);
  });

  it('el Escudo Habilidad no deja que se la cambien', () => {
    const r = duel('gastro_acid', 'splash', {}, { ability: 'sturdy', held: 'ability_shield' });
    expect(r.said).toContain('STRINGID_ABILITYSHIELDPROTECTS');
    expect(duel('gastro_acid', 'splash', {}, { ability: 'sturdy' }).said).not.toContain('STRINGID_ABILITYSHIELDPROTECTS');
  });
});

describe('del que lo usa', () => {
  it('Brecha Negra solo le sale a Darkrai; en las reglas antiguas, a cualquiera', () => {
    const slept = (id: string, catalog = CAT) => duel('dark_void', 'splash', { id }, {}, { catalog, random: new Always(0.1) }).foe.status.kind;
    expect([slept('darkrai'), slept('snorlax'), slept('snorlax', rules({ darkVoidFail: 6 }))]).toEqual(['sleep', 'none', 'sleep']);
  });

  it('Limpieza General quita trampas y sustitutos de los dos lados', () => {
    const r = play([one(['stealth_rock', 'tidy_up'], { level: 40 })], [one(['substitute', 'splash'], { id: 'chansey', level: 90 })], { turns: 2, slots: [0], act: (_, t) => [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: t, target: { side: 'opponent', slot: 0 } }] as never });
    expect(r.said).toContain('STRINGID_TIDYINGUPCOMPLETE');
    expect([r.state.sides.opponent.conditions.stealthRock ?? false, r.theirs.vol?.['substitute'] ?? 0]).toEqual([false, 0]);
    expect([r.mine.stages.attack, r.mine.stages.speed]).toEqual([1, 1]);
  });

  it('Furia, en las reglas de la 3.ª, vale aunque falle', () => {
    const raging = (rageBuilds: number) => duel('rage', 'splash', {}, { id: 'gengar' }, { catalog: rules({ rageBuilds }) }).mine.vol?.['rage'] ?? 0;
    expect([raging(3), raging(4)]).toEqual([1, 0]);
  });

  it('Paliza, hasta la 4.ª, dice quién pega y no mira los tipos', () => {
    const beat = (beatUp: number) => play([one(['beat_up'], {}), one(calm, { id: 'machamp' }), one(calm, { id: 'gengar', status: 'burn' })], [one(calm, { id: 'chansey', level: 90 })], { catalog: rules({ beatUp }) });
    const old = beat(4);
    // El quemado no pega.
    expect(old.said.filter((k) => k === 'STRINGID_PKMNATTACK')).toHaveLength(2);
    expect(old.foe.currentHp).toBeLessThan(old.foe.stats.hp);
    expect(beat(5).said).not.toContain('STRINGID_PKMNATTACK');
  });

  it('Demolición rompe las pantallas; las de un fantasma, inmune, solo hasta la 4.ª', () => {
    const left = (brickBreak: number, id: string) => play([one(['brick_break'], { level: 40 })], [one(['reflect'], { id, level: 90 })], { catalog: rules({ brickBreak }) }).state.sides.opponent.conditions.reflectTurns;
    expect([left(9, 'chansey'), left(4, 'gengar')]).toEqual([0, 0]);
    expect(left(9, 'gengar')).toBeGreaterThan(0);
  });
});

describe('en dobles', () => {
  const four = (mine: PokemonData[], moves: [string, string] = ['splash', 'splash'], options: Options = {}) =>
    play(mine, [one([moves[0]], { id: 'chansey', level: 20 }), one([moves[1]], { id: 'blissey', level: 20 })], { double: true, ...options });
  const at = (slot: 0 | 1, side: 'player' | 'opponent', target: 0 | 1) => ({ kind: 'fight', actor: { side: 'player', slot }, moveSlot: 0, target: { side, slot: target } });

  it('Bola de Polen cura al compañero la mitad; entero, falla', () => {
    const cure = (hp: number) => four([one(['pollen_puff'], {}), one(calm, { id: 'machamp', hp })], undefined, { act: () => [at(0, 'player', 1), at(1, 'opponent', 0)] as never });
    const healed = cure(0.2);
    const ally = healed.state.sides.player.party[1]!;
    expect(ally.currentHp).toBeGreaterThanOrEqual(Math.floor(ally.stats.hp * 0.2) + Math.floor(ally.stats.hp / 2));
    expect(cure(1).said).toContain('STRINGID_BUTITFAILED');
  });

  it('Aumento Magnético solo a los que tienen Más o Menos; sin ninguno, falla', () => {
    const flux = (a: string, b: string) => four([one(['magnetic_flux'], { ability: a }), one(calm, { id: 'machamp', ability: b })]);
    const both = flux('plus', 'minus');
    expect(both.state.sides.player.active.map((x) => [x?.stages.defense, x?.stages.spDefense])).toEqual([[1, 1], [1, 1]]);
    expect(flux('plus', 'none').state.sides.player.active[1]!.stages.defense).toBe(0);
    expect(flux('none', 'none').said).toContain('STRINGID_BUTITFAILED');
  });

  it('Plegaria Vital del rival levanta al primero que cayó', () => {
    const r = play([one(calm, {})], [one(['revival_blessing'], { id: 'chansey', level: 90 }), one(calm, { id: 'blissey', more: { currentHp: 0 } })], { kind: 'trainer' });
    const back = r.state.sides.opponent.party[1]!;
    expect([back.currentHp, r.said.includes('STRINGID_PKMNREVIVEDREADYTOFIGHT')]).toEqual([Math.floor(back.stats.hp / 2), true]);
  });
});

describe('lo que lanza Lanzamiento', () => {
  it('Roca del Rey hace retroceder; la Hierba Mental y la Blanca le sirven a quien las recibe', () => {
    const flinch = duel('fling', 'tackle', { held: 'kings_rock', level: 90 }, { level: 40 });
    expect([flinch.said.includes('flinched'), flinch.me.currentHp]).toEqual([true, flinch.me.stats.hp]);
    const herb = play([one(['taunt', 'fling'], { held: 'mental_herb', level: 90 })], [one(['tackle'], { id: 'chansey', level: 40 })], { turns: 2, act: (_, t) => [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: t, target: { side: 'opponent', slot: 0 } }] as never });
    expect([herb.me.heldItemId, Number(herb.theirs.vol?.['taunt'] ?? 0)]).toEqual([null, 0]);
  });
});
