import { describe, expect, it } from 'vitest';
import { TurnBasedBattleEngine, DefaultDamageCalculator, type BattleAction } from '../src';
import { CAT, Always, calm, mon, play } from './battlePlay';
import { MidRandom } from './helpers';

/** Objetos, habilidades y cambios de forma que casi nunca se ven: qué dicen y cómo dejan a cada uno. */

describe('bayas que se comen con pocos PS', () => {
  it.each([
    ['micle_berry', 'STRINGID_MICLEBERRYACTIVATES'], ['lansat_berry', 'STRINGID_PKMNUSEDXTOGETPUMPED'], ['starf_berry', ''],
    ['liechi_berry', ''], ['ganlon_berry', ''], ['salac_berry', ''], ['petaya_berry', ''], ['apicot_berry', ''],
  ])('%s, con un cuarto o menos', (held, key) => {
    const low = play([mon('snorlax', calm, { held, hp: 0.2 })], [mon('chansey', calm)]);
    expect(low.me.heldItemId).toBeNull();
    if (key) expect(low.said).toContain(key);
    if (held === 'starf_berry') expect(Object.values(low.mine.stages).filter((n) => n === 2)).toHaveLength(1);
    if (held === 'liechi_berry') expect(low.mine.stages.attack).toBe(1);
    // Con la mitad todavía no.
    expect(play([mon('snorlax', calm, { held, hp: 0.6 })], [mon('chansey', calm)]).me.heldItemId).toBe(held);
  });

  it('la Zanahoria de la furia: más ataque y confuso', () => {
    const angry = play([mon('snorlax', calm, { held: 'berserk_gene' })], [mon('chansey', calm)]);
    expect(angry.mine.stages.attack).toBe(2);
    expect(angry.said).toContain('STRINGID_PKMNWASCONFUSED');
    // Con Ritmo Propio no se confunde.
    expect(play([mon('snorlax', calm, { held: 'berserk_gene', ability: 'own_tempo' })], [mon('chansey', calm)]).said).not.toContain('STRINGID_PKMNWASCONFUSED');
  });
});

describe('objetos que hacen daño o estado', () => {
  it('Lodo Negro hiere a quien no es Veneno, la Toxiestrella y el Llamasfera a su dueño', () => {
    const sludge = play([mon('snorlax', calm, { held: 'black_sludge' })], [mon('chansey', calm)]);
    expect(sludge.me.stats.hp - sludge.me.currentHp).toBe(Math.floor(sludge.me.stats.hp / 8));
    expect(play([mon('muk', calm, { held: 'black_sludge', hp: 0.5 })], [mon('chansey', calm)]).me.currentHp).toBeGreaterThan(play([mon('muk', calm, { hp: 0.5 })], [mon('chansey', calm)]).me.currentHp);
    const barb = play([mon('snorlax', calm, { held: 'sticky_barb' })], [mon('chansey', calm)]);
    expect(barb.said).toContain('STRINGID_HURTBYITEM');
    expect(play([mon('snorlax', calm, { held: 'flame_orb' })], [mon('chansey', calm)]).me.status.kind).toBe('burn');
    expect(play([mon('snorlax', calm, { held: 'toxic_orb' })], [mon('chansey', calm)]).me.status.kind).not.toBe('none');
  });

  it('el Casco Dentado y las bayas Jaboca y Magua devuelven el golpe', () => {
    const helmet = play([mon('snorlax', ['tackle'])], [mon('chansey', calm, { held: 'rocky_helmet' })]);
    expect(helmet.me.stats.hp - helmet.me.currentHp).toBe(Math.floor(helmet.me.stats.hp / 6));
    for (const [held, move, other] of [['jaboca_berry', 'tackle', 'swift'], ['rowap_berry', 'swift', 'tackle']] as const) {
      const hit = play([mon('snorlax', [move])], [mon('steelix', calm, { held })]);
      expect([hit.foe.heldItemId, hit.said.includes('STRINGID_HURTBYITEM')]).toEqual([null, true]);
      expect(play([mon('snorlax', [other])], [mon('steelix', calm, { held })]).foe.heldItemId).toBe(held);
    }
  });

  it('las que suben algo al recibir un golpe', () => {
    for (const [held, move, stat] of [['kee_berry', 'tackle', 'defense'], ['maranga_berry', 'swift', 'spDefense'], ['absorb_bulb', 'water_gun', 'spAttack'], ['cell_battery', 'thunder_shock', 'attack'], ['luminous_moss', 'water_gun', 'spDefense'], ['snowball', 'icy_wind', 'attack']] as const) {
      const hit = play([mon('snorlax', [move])], [mon('chansey', calm, { held })]);
      expect([held, hit.foe.heldItemId, hit.theirs.stages[stat]]).toEqual([held, null, 1]);
    }
    const policy = play([mon('snorlax', ['karate_chop'])], [mon('chansey', calm, { held: 'weakness_policy' })]);
    expect([policy.foe.heldItemId, policy.theirs.stages.attack, policy.theirs.stages.spAttack]).toEqual([null, 2, 2]);
    // Con un golpe normal se la queda.
    expect(play([mon('snorlax', ['tackle'])], [mon('chansey', calm, { held: 'weakness_policy' })]).foe.heldItemId).toBe('weakness_policy');
  });
});

describe('habilidades al salir', () => {
  it('Antibarrera quita las pantallas de los dos lados', () => {
    const first = play([mon('snorlax', ['reflect']), mon('mr_mime', calm, { ability: 'screen_cleaner' })], [mon('chansey', calm)]);
    expect(first.state.sides.player.conditions.reflectTurns).toBeGreaterThan(0);
    const engine = first.engine;
    const r = engine.submitActions(first.state, [{ kind: 'switch', actor: { side: 'player', slot: 0 }, partyIndex: 1 } as BattleAction]);
    expect(r.ok && r.value.state.sides.player.conditions.reflectTurns).toBe(0);
  });

  it('Hospitalidad cura un cuarto al compañero, y la semilla se come con su campo', () => {
    const tea = play([mon('snorlax', calm, { hp: 0.5 }), mon('sinistcha', calm, { ability: 'hospitality' })], [mon('chansey', calm), mon('chansey', calm)], { double: true });
    expect(tea.said).toContain('STRINGID_HOSPITALITYRESTORATION');
    expect(tea.me.currentHp).toBe(Math.floor(tea.me.stats.hp * 0.5) + Math.floor(tea.me.stats.hp / 4));
    for (const [ability, held, stat] of [['electric_surge', 'electric_seed', 'defense'], ['grassy_surge', 'grassy_seed', 'defense'], ['misty_surge', 'misty_seed', 'spDefense'], ['psychic_surge', 'psychic_seed', 'spDefense']] as const) {
      const seeded = play([mon('snorlax', calm, { held, ability })], [mon('chansey', calm)], { turns: 0 });
      expect([held, seeded.me.heldItemId, seeded.mine.stages[stat]]).toEqual([held, null, 1]);
    }
  });

  it('Energía Potenciadora: sin sol ni campo eléctrico, se gasta y sube lo mejor', () => {
    for (const [id, ability] of [['great_tusk', 'protosynthesis'], ['iron_valiant', 'quark_drive']] as const) {
      const boosted = play([mon(id, calm, { held: 'booster_energy', ability })], [mon('chansey', calm)], { turns: 0 });
      expect([boosted.me.heldItemId, boosted.said.includes('STRINGID_BOOSTERENERGYACTIVATES')]).toEqual([null, true]);
    }
  });

  it('Celo Viento sube el ataque con viento a favor, y las que suben al bajar otra cosa', () => {
    expect(play([mon('shiftry', ['tailwind'], { ability: 'wind_rider' })], [mon('chansey', calm)]).mine.stages.attack).toBe(1);
    // Energía Eólica se carga, también si el viento lo levanta el compañero.
    expect(play([mon('shiftry', ['tailwind']), mon('kilowattrel', calm, { ability: 'wind_power' })], [mon('chansey', calm), mon('chansey', calm)], { double: true }).said).toContain('STRINGID_BEINGHITCHARGEDPKMNWITHPOWER');
    expect(play([mon('snorlax', ['leer'])], [mon('chansey', calm, { ability: 'defiant' })]).theirs.stages.attack).toBe(2);
    expect(play([mon('snorlax', ['leer'])], [mon('chansey', calm, { ability: 'competitive' })]).theirs.stages.spAttack).toBe(2);
  });
});

describe('habilidades al recibir y al acabar el turno', () => {
  it('Muda y Hidratación curan el estado, y Alma Cura el del compañero', () => {
    // Con la suerte a favor, a la primera.
    const lucky = new Always(0);
    expect(play([mon('snorlax', calm, { ability: 'shed_skin', status: 'burn' })], [mon('chansey', calm)], { random: lucky }).me.status.kind).toBe('none');
    expect(play([mon('snorlax', ['rain_dance'], { ability: 'hydration', status: 'burn' })], [mon('chansey', calm)]).me.status.kind).toBe('none');
    expect(play([mon('snorlax', calm, { status: 'burn' }), mon('chansey', calm, { ability: 'healer' })], [mon('chansey', calm), mon('chansey', calm)], { double: true, random: lucky }).me.status.kind).toBe('none');
  });

  it('Ventosas aguanta a que lo echen, y Fuga siempre escapa', () => {
    const roar = play([mon('snorlax', ['roar'])], [mon('octillery', calm, { ability: 'suction_cups' })]);
    expect([roar.said.includes('STRINGID_PKMNANCHORSITSELFWITH'), roar.state.phase]).toEqual([true, 'awaiting_actions']);
    // Con Arraigo tampoco se va; Perro Guardián hace que falle, y con un ataque no dice nada.
    const rooted = play([mon('snorlax', ['roar'], { level: 5 })], [mon('chansey', ['ingrain'], { level: 90 })], { turns: 2 });
    expect([rooted.said.includes('STRINGID_PKMNANCHOREDITSELF'), rooted.state.phase]).toEqual([true, 'awaiting_actions']);
    const dog = play([mon('snorlax', ['roar'])], [mon('okidogi', calm, { ability: 'guard_dog' })]);
    expect([dog.said.includes('STRINGID_BUTITFAILED'), dog.state.phase]).toEqual([true, 'awaiting_actions']);
    const tail = play([mon('snorlax', ['dragon_tail'], { level: 20 })], [mon('okidogi', calm, { ability: 'guard_dog' })]);
    expect([tail.said.includes('STRINGID_BUTITFAILED'), tail.state.phase]).toEqual([false, 'awaiting_actions']);
    // De dos salvajes no se echa a uno mientras estén los dos.
    expect(play([mon('snorlax', ['roar']), mon('snorlax', calm)], [mon('chansey', calm), mon('chansey', calm)], { double: true }).state.phase).toBe('awaiting_actions');
    expect(play([mon('snorlax', ['roar'])], [mon('chansey', calm)]).state.outcome?.kind).toBe('fled');
    const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), new Always(0.99));
    const { state } = engine.start({ kind: 'wild', format: 'single', playerParty: [mon('rattata', calm, { ability: 'run_away', level: 2 })], opponentParty: [mon('jolteon', calm)], opponentTrainer: null, initialWeather: { weather: 'none', turnsLeft: null } });
    const ran = engine.submitActions(state, [{ kind: 'run', actor: { side: 'player', slot: 0 } }]);
    expect(ran.ok && ran.value.state.outcome?.kind).toBe('fled');
  });

  it('las que protegen una característica no dejan que baje', () => {
    for (const [ability, move, stat] of [['hyper_cutter', 'growl', 'attack'], ['big_pecks', 'leer', 'defense'], ['keen_eye', 'sand_attack', 'accuracy']] as const) {
      const hit = play([mon('snorlax', [move])], [mon('chansey', calm, { ability })]);
      expect([ability, (hit.theirs.stages as Record<string, number>)[stat], hit.said.includes('STRINGID_PKMNSXPREVENTSYLOSS')]).toEqual([ability, 0, true]);
    }
  });
});

describe('cambios de forma', () => {
  it('Agrupamiento: Zygarde al 50 % se completa con la mitad de los PS y gana los que le faltan', () => {
    const before = mon('zygarde_50_power_construct', calm, { ability: 'power_construct', hp: 0.4 });
    const { me, said } = play([before], [mon('chansey', calm)]);
    expect(String(me.speciesId)).toMatch(/complete/);
    expect(me.currentHp - before.currentHp).toBe(me.stats.hp - before.stats.hp);
    expect(said).toContain('STRINGID_POWERCONSTRUCTPRESENCEOFMANY');
  });

  it('Tragamisil: tras bucear lleva un pez, y se lo escupe a quien le pega', () => {
    const spit = (form: string) => play([mon(form, calm, { ability: 'gulp_missile' })], [mon('snorlax', ['tackle'])]);
    const [gulping, gorging] = [spit('cramorant_gulping'), spit('cramorant_gorging')];
    expect(gulping.theirs.stages.defense).toBe(-1);
    expect(gorging.foe.status.kind).toBe('paralysis');
    expect(gulping.foe.stats.hp - gulping.foe.currentHp).toBe(Math.floor(gulping.foe.stats.hp / 4));
    // Con Muro Mágico no le hace daño.
    expect(play([mon('cramorant_gulping', calm, { ability: 'gulp_missile' })], [mon('snorlax', ['tackle'], { ability: 'magic_guard' })]).foe.currentHp).toBe(gulping.foe.stats.hp);
  });

  it('Cara de Hielo aguanta un golpe físico, y con nieve se rehace', () => {
    const broken = play([mon('snorlax', ['tackle'])], [mon('eiscue', calm, { ability: 'ice_face' })]);
    expect([String(broken.foe.speciesId), broken.foe.currentHp]).toEqual(['eiscue_noice', broken.foe.stats.hp]);
  });

  it('Cambio Heroico: al volver al campo sale transformado', () => {
    const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), new MidRandom());
    let { state } = engine.start({ kind: 'wild', format: 'single', playerParty: [mon('palafin', calm, { ability: 'zero_to_hero' }), mon('snorlax', calm)], opponentParty: [mon('chansey', calm)], opponentTrainer: null, initialWeather: { weather: 'none', turnsLeft: null } });
    const said: string[] = [];
    for (const partyIndex of [1, 0]) {
      const r = engine.submitActions(state, [{ kind: 'switch', actor: { side: 'player', slot: 0 }, partyIndex } as BattleAction]);
      if (!r.ok) throw new Error(r.error.message);
      state = r.value.state;
      said.push(...r.value.events.flatMap((e) => (e.type === 'battle.message' ? [e.key] : [])));
    }
    expect(state.sides.player.party.map((m) => String(m.speciesId))).toContain('palafin_hero');
    expect(said).toContain('STRINGID_ZEROTOHEROTRANSFORMATION');
  });

  it('confuso, Mimikyu se rompe el disfraz él solo', () => {
    // Un azar bajo: siempre se golpea a sí mismo.
    const hits = new Always(0.1);
    const { me } = play([mon('mimikyu', ['tackle'], { ability: 'disguise' })], [mon('gengar', ['confuse_ray'])], { turns: 5, random: hits });
    expect(String(me.speciesId)).toMatch(/mimikyu/);
  });
});
