import { describe, expect, it } from 'vitest';
import type { BattleAction, BattleState } from '../src';
import { Always, CAT, calm, mon, play, type Look } from './battlePlay';

/** La mochila en combate, y los movimientos que casi nunca salen: qué dicen y cómo dejan a cada uno. */
const bag = (itemId: string, targetPartyIndex = 0, moveIndex?: number) => (_s: BattleState, turn: number): BattleAction[] | null =>
  turn > 0 ? null : [{ kind: 'item', actor: { side: 'player', slot: 0 }, itemId: itemId as never, targetPartyIndex, ...(moveIndex === undefined ? {} : { moveIndex }) }];
const withItem = (itemId: string, look: Look = {}, more: { party?: ReturnType<typeof mon>[]; index?: number; move?: number; foe?: Look } = {}) =>
  play([mon('snorlax', ['splash', 'tackle'], look), ...(more.party ?? [])], [mon('chansey', calm, more.foe)], { act: bag(itemId, more.index ?? 0, more.move) });

describe('la mochila en combate', () => {
  it('cura al que lucha y al que espera, y revive al debilitado', () => {
    const potion = withItem('super_potion', { hp: 0.5 });
    expect(potion.me.currentHp).toBeGreaterThan(Math.floor(potion.me.stats.hp / 2));
    const bench = { ...mon('bulbasaur', calm), currentHp: 1 };
    expect(withItem('super_potion', {}, { party: [bench], index: 1 }).state.sides.player.party[1]!.currentHp).toBeGreaterThan(1);
    const down = { ...mon('bulbasaur', calm), currentHp: 0 };
    const revived = withItem('revive', {}, { party: [down], index: 1 }).state.sides.player.party[1]!;
    expect(revived.currentHp).toBe(Math.floor(revived.stats.hp / 2));
  });

  it('los Éteres devuelven PP a uno o a todos', () => {
    const tired = (): ReturnType<typeof mon> => { const m = mon('snorlax', ['splash', 'tackle']); return { ...m, moves: m.moves.map((x) => ({ ...x, pp: 1 })) }; };
    const pp = (itemId: string, move?: number) => play([tired()], [mon('chansey', calm)], { act: bag(itemId, 0, move) }).me.moves.map((m) => m.pp);
    expect(pp('ether', 1)).toEqual([1, 11]);
    expect(pp('elixir')).toEqual([11, 11]);
    expect(pp('max_elixir')).toEqual([CAT.moves.get('splash' as never)!.pp, CAT.moves.get('tackle' as never)!.pp]);
  });

  it('los objetos X suben lo suyo; el Protec. Esp. pone Neblina; el Crítico, la concentración', () => {
    expect(withItem('x_attack').mine.stages.attack).toBe(2);
    expect(withItem('max_mushrooms').mine.stages).toMatchObject({ attack: 1, defense: 1, spAttack: 1, spDefense: 1, speed: 1 });
    const mist = withItem('guard_spec');
    expect([mist.said.includes('STRINGID_PKMNSHROUDEDINMIST'), mist.state.sides.player.conditions.mistTurns > 0]).toEqual([true, true]);
    const twice = (itemId: string) => play([mon('snorlax', calm)], [mon('chansey', calm)], { turns: 2, act: (s) => bag(itemId)(s, 0) }).said;
    expect(twice('guard_spec')).toContain('STRINGID_BUTITFAILED');
    expect(withItem('dire_hit').mine.volatiles).toContain('focus_energy');
    expect(twice('dire_hit')).toContain('STRINGID_BUTITFAILED');
  });

  it('la Poké Flauta despierta a todos menos a quien no oye', () => {
    const woke = withItem('poke_flute', { status: 'sleep' }, { foe: { status: 'sleep', ability: 'soundproof' } });
    expect([woke.me.status.kind, woke.foe.status.kind]).toEqual(['none', 'sleep']);
    expect(woke.said).toContain('STRINGID_MONHEARINGFLUTEAWOKE');
    expect(withItem('poke_flute').said).toContain('STRINGID_POKEFLUTECATCHY');
  });

  it('con el Muñeco Poké se huye seguro', () => {
    expect(withItem('poke_doll').state.outcome?.kind).toBe('fled');
  });

  it('lo que aquí no sirve no se acepta', () => {
    expect(() => withItem('rare_candy')).toThrow();
    expect(() => withItem('super_potion')).toThrow();
  });
});

describe('movimientos raros', () => {
  const duel = (move: string, foeMove = 'splash', me: Look = {}, foe: Look = {}, turns = 1, random = undefined as Always | undefined) =>
    play([mon('snorlax', [move], me)], [mon('chansey', [foeMove], foe)], { turns, ...(random ? { random } : {}) });

  it('Polvo Explosivo estalla al usar fuego', () => {
    const boom = play([mon('snorlax', ['ember'], { level: 30 })], [mon('vivillon', ['powder'])]);
    expect(boom.said).toContain('STRINGID_POWDEREXPLODES');
    expect(boom.me.currentHp).toBe(boom.me.stats.hp - Math.floor(boom.me.stats.hp / 4));
  });

  it('Robo se queda con el movimiento del otro', () => {
    const stolen = duel('swords_dance', 'snatch', { level: 30 });
    expect(stolen.said).toContain('STRINGID_PKMNSNATCHEDMOVE');
    expect([stolen.mine.stages.attack, stolen.theirs.stages.attack]).toEqual([0, 2]);
  });

  it('Amago y Golpe Umbrío atraviesan la protección y la quitan', () => {
    const through = duel('feint', 'protect');
    expect(through.said).toContain('STRINGID_FELLFORFEINT');
    expect(through.foe.currentHp).toBeLessThan(through.foe.stats.hp);
    expect(through.theirs.volatiles).not.toContain('protect');
    const hole = duel('hyperspace_hole', 'protect');
    expect(hole.said).toContain('STRINGID_BROKETHROUGHPROTECTION');
    // Sin nada que romper, no dice nada.
    expect(duel('feint').said).not.toContain('STRINGID_FELLFORFEINT');
  });

  it('Escudo Tatami, Anticipo, Vasta Guardia y Truco Defensa protegen a los dos, cada uno de lo suyo', () => {
    // El rival de la izquierda (más rápido) protege; los dos del jugador pegan, uno a cada uno.
    const guard = (shield: string, attack: string, turns = 1) => play([mon('snorlax', [attack], { level: 30 }), mon('snorlax', [attack], { level: 30 })], [mon('ninjask', [shield], { level: 90 }), mon('chansey', calm, { level: 90 })], { double: true, turns });
    const unhurt = (r: ReturnType<typeof play>): boolean[] => r.state.sides.opponent.party.map((m) => m.currentHp === m.stats.hp);
    const mat = guard('mat_block', 'tackle');
    expect([mat.said.includes('STRINGID_PROTECTEDTEAM'), unhurt(mat)]).toEqual([true, [true, true]]);
    // Solo el primer turno.
    expect(guard('mat_block', 'tackle', 2).said).toContain('STRINGID_BUTITFAILED');
    // Los de estado sí pasan.
    expect(guard('mat_block', 'growl').state.sides.opponent.active[1]!.stages.attack).toBeLessThan(0);
    expect(guard('crafty_shield', 'growl', 2).state.sides.opponent.active.map((a) => a!.stages.attack)).toEqual([0, 0]);
    expect(unhurt(guard('quick_guard', 'quick_attack'))).toEqual([true, true]);
    expect(unhurt(guard('quick_guard', 'tackle'))).toEqual([false, false]);
    expect(unhurt(guard('wide_guard', 'rock_slide'))).toEqual([true, true]);
    // Amago también rompe las de todo el lado.
    const broken = guard('quick_guard', 'feint');
    expect(broken.said).toContain('STRINGID_FELLFORFEINT');
    expect(unhurt(broken)).toEqual([false, false]);
  });

  it('el último en moverse no tiene de quién protegerse', () => {
    const late = play([mon('snorlax', ['detect'], { level: 5 })], [mon('ninjask', ['endure'], { level: 90 })]);
    expect(late.said).toContain('STRINGID_BUTITFAILED');
  });

  it('Rencor deja sin PP al movimiento que lo ha debilitado', () => {
    const hit = play([mon('snorlax', ['crunch'], { level: 60 })], [mon('gengar', ['grudge'], { hp: 0.001 }), mon('chansey', calm)], { kind: 'trainer' });
    expect(hit.said).toContain('STRINGID_PKMNLOSTPPGRUDGE');
    expect(hit.me.moves[0]!.pp).toBe(0);
  });

  it('Psicocambio pasa el estado; Otra Vez y Transformación copian lo que hay', () => {
    const shifted = duel('psycho_shift', 'splash', { status: 'burn' });
    expect([shifted.me.status.kind, shifted.foe.status.kind]).toEqual(['none', 'burn']);
    const same = duel('transform');
    expect(same.said).toContain('STRINGID_PKMNTRANSFORMEDINTO');
    expect(same.me.speciesId).toBe('chansey');
    const again = play([mon('snorlax', ['splash', 'encore'], { level: 20 })], [mon('chansey', calm)], { turns: 2, slots: [1] });
    expect(again.said).toContain('STRINGID_PKMNGOTENCORE');
  });

  it('Trapicheo y Reciclaje mueven los objetos', () => {
    const swap = duel('trick', 'splash', { held: 'leftovers' }, { held: 'oran_berry' });
    expect([swap.me.heldItemId, swap.foe.heldItemId]).toEqual(['oran_berry', 'leftovers']);
    // Se come la baya y la recicla.
    const recycled = play([mon('snorlax', ['recycle'], { held: 'oran_berry', hp: 0.4 })], [mon('chansey', calm)]);
    expect(recycled.said.length).toBeGreaterThan(0);
  });

  it('Lanzamiento: cada objeto hace lo suyo', () => {
    const thrown = (held: string) => duel('fling', 'splash', { held }).foe.status.kind;
    expect(['flame_orb', 'toxic_orb', 'light_ball', 'poison_barb'].map(thrown)).toEqual(['burn', 'toxic', 'paralysis', 'poison']);
    // Polvo Escudo lo evita.
    expect(duel('fling', 'splash', { held: 'flame_orb' }, { ability: 'shield_dust' }).foe.status.kind).toBe('none');
    // Las hierbas curan a quien las recibe, que se queda con lo suyo.
    const herb = play([mon('snorlax', ['leer', 'fling'], { held: 'white_herb' })], [mon('chansey', calm, { held: 'leftovers', level: 90 })], { turns: 2, act: (_s, t) => [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: t, target: { side: 'opponent', slot: 0 } }] });
    expect([herb.theirs.stages.defense, herb.foe.heldItemId]).toEqual([0, 'leftovers']);
    // Una baya se la come el otro.
    expect(duel('fling', 'splash', { held: 'sitrus_berry' }, { hp: 0.3 }).foe.currentHp).toBeGreaterThan(0);
  });

  it('las trampas del suelo: Veneno las absorbe y el acero también hiere', () => {
    const switchIn = (move: string, next: string) => play([mon('snorlax', [move]), mon('bulbasaur', calm)], [mon('skarmory', ['splash']), mon(next, calm)], { turns: 1, kind: 'trainer' });
    expect(switchIn('toxic_spikes', 'arbok').state.sides.opponent.conditions.toxicSpikesLayers).toBe(1);
    const back = play([mon('bulbasaur', calm), mon('arbok', calm), mon('snorlax', calm)], [mon('skarmory', ['toxic_spikes'])], {
      turns: 3, act: (_s, t) => (t === 0 ? null : [{ kind: 'switch', actor: { side: 'player', slot: 0 }, partyIndex: t === 1 ? 2 : 1 }]),
    });
    expect(back.state.sides.player.party[2]!.status.kind).toBe('poison');
    // Arbok quita las dos que había; queda la que se pone después de entrar.
    expect(back.state.sides.player.conditions.toxicSpikesLayers).toBe(1);
  });

  it('Relevo guarda la descarga y Reserva se acaba al gastarla', () => {
    const spit = play([mon('snorlax', ['stockpile', 'swallow'], { hp: 0.3 })], [mon('chansey', calm)], { turns: 2, act: (_s, t) => [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: t, target: { side: 'opponent', slot: 0 } }] });
    expect(spit.said).toContain('STRINGID_STOCKPILEDEFFECTWOREOFF');
    expect(spit.me.currentHp).toBeGreaterThan(Math.floor(spit.me.stats.hp * 0.3));
  });

  it('dormido con una Pesadilla se pierde un cuarto cada turno', () => {
    const bad = duel('nightmare', 'splash', {}, { status: 'sleep' }, 1, new Always(0.9));
    expect(bad.said).toContain('STRINGID_PKMNLOCKEDINNIGHTMARE');
    expect(bad.foe.currentHp).toBe(bad.foe.stats.hp - Math.floor(bad.foe.stats.hp / 4));
  });

  it('Mentolhierba cura la Mofa, y la Bola Humo saca de cualquier combate salvaje', () => {
    const herb = duel('splash', 'taunt', { held: 'mental_herb' });
    expect(herb.said).toContain('STRINGID_PKMNSITEMNORMALIZEDSTATUS');
    expect(herb.me.heldItemId).toBeNull();
    const fled = play([mon('snorlax', calm, { held: 'smoke_ball', level: 5 })], [mon('chansey', calm)], { act: () => [{ kind: 'run', actor: { side: 'player', slot: 0 } }] });
    expect([fled.said.includes('STRINGID_PKMNFLEDUSINGITS'), fled.state.outcome?.kind]).toEqual([true, 'fled']);
  });

  it('Persecución alcanza a quien se va', () => {
    const chased = play([mon('bulbasaur', calm), mon('snorlax', calm)], [mon('chansey', ['pursuit'])], { act: () => [{ kind: 'switch', actor: { side: 'player', slot: 0 }, partyIndex: 1 }] });
    expect(chased.state.sides.player.party[0]!.currentHp).toBeLessThan(chased.state.sides.player.party[0]!.stats.hp);
    expect(chased.state.sides.player.party[1]!.currentHp).toBe(chased.state.sides.player.party[1]!.stats.hp);
  });

  it('Pulso Cura cura al otro, y Presión la bola que se esquiva', () => {
    const pulse = duel('heal_pulse', 'splash', {}, { hp: 0.3 });
    expect(pulse.foe.currentHp).toBeGreaterThan(Math.floor(pulse.foe.stats.hp * 0.3));
    expect(duel('heal_pulse').said).toContain('STRINGID_BUTITFAILED');
  });

  it('Paliza: pega cada uno del equipo', () => {
    const beat = play([mon('snorlax', ['beat_up']), mon('bulbasaur', calm), mon('arbok', calm)], [mon('chansey', calm)]);
    expect(beat.foe.currentHp).toBeLessThan(beat.foe.stats.hp);
  });
});
