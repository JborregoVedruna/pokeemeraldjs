import { describe, expect, it } from 'vitest';
import { Always, calm, MidRandom, mon, play, type Look } from './battlePlay';

/** Lo que hace cada objeto equipado, cada habilidad poco común y cada poder Z, jugando el turno de verdad. */
const duel = (move: string, theirs = 'splash', mine: Look & { id?: string } = {}, foe: Look & { id?: string } = {}, options: Parameters<typeof play>[2] = {}) =>
  play([mon(mine.id ?? 'snorlax', [move, 'splash'], mine)], [mon(foe.id ?? 'chansey', [theirs], { level: 90, ...foe })], options);
/** Pareja contra pareja: cada uno con un movimiento. */
const pair = (a: ReturnType<typeof mon>, b: ReturnType<typeof mon>, moves: [string, string] = ['splash', 'splash'], options: Parameters<typeof play>[2] = {}) =>
  play([a, b], [mon('chansey', [moves[0]], { level: 40 }), mon('blissey', [moves[1]], { level: 40 })], { double: true, ...options });
/** Los PS que pierde el rival. */
const hurt = (r: ReturnType<typeof play>): number => r.foe.stats.hp - r.foe.currentHp;

describe('objetos equipados', () => {
  it('las bayas de cuando queda poca vida', () => {
    const low = (held: string) => duel('splash', 'splash', { held, hp: 0.2 });
    const micle = low('micle_berry');
    expect([micle.said.includes('STRINGID_MICLEBERRYACTIVATES'), micle.me.heldItemId]).toEqual([true, null]);
    const lansat = low('lansat_berry');
    expect([lansat.said.includes('STRINGID_PKMNUSEDXTOGETPUMPED'), lansat.mine.volatiles.includes('focus_energy')]).toEqual([true, true]);
    const starf = low('starf_berry');
    expect(Object.values(starf.mine.stages).filter((n) => n === 2)).toHaveLength(1);
    // Con la vida entera, ninguna se gasta.
    for (const held of ['micle_berry', 'lansat_berry', 'starf_berry']) expect(duel('splash', 'splash', { held }).me.heldItemId).toBe(held);
  });

  it('Gen Berserker: +2 al Ataque y confusión, que Ritmo Propio evita', () => {
    const gene = duel('splash', 'splash', { held: 'berserk_gene' });
    expect([gene.mine.stages.attack, gene.mine.volatiles.includes('confusion'), gene.me.heldItemId]).toEqual([2, true, null]);
    expect(duel('splash', 'splash', { held: 'berserk_gene', ability: 'own_tempo' }).mine.volatiles).not.toContain('confusion');
  });

  it('Baya Zanama: diez puntos al movimiento que se queda sin ninguno', () => {
    const tired = mon('snorlax', ['tackle'], { held: 'leppa_berry' });
    const r = play([{ ...tired, moves: tired.moves.map((m) => ({ ...m, pp: 1 })) }], [mon('chansey', calm, { level: 90 })]);
    expect([r.said.includes('STRINGID_PKMNSITEMRESTOREDPP'), r.me.moves[0]!.pp, r.me.heldItemId]).toEqual([true, 10, null]);
  });

  it('los que hieren o cambian el estado al acabar el turno', () => {
    for (const held of ['black_sludge', 'sticky_barb']) {
      const r = duel('splash', 'splash', { held });
      expect([held, r.me.stats.hp - r.me.currentHp]).toEqual([held, Math.floor(r.me.stats.hp / 8)]);
    }
    // El Lodo Negro cura a los de tipo Veneno.
    const muk = duel('splash', 'splash', { id: 'muk', held: 'black_sludge', hp: 0.5 });
    expect(muk.me.currentHp).toBe(Math.floor(muk.me.stats.hp * 0.5) + Math.floor(muk.me.stats.hp / 16));
    expect(duel('splash', 'splash', { held: 'flame_orb' }).me.status.kind).toBe('burn');
  });

  it('los que responden al que golpea', () => {
    const lost = (move: string, held: string): number => { const r = duel(move, 'splash', {}, { held }); return Math.round((10 * r.me.stats.hp) / Math.max(1, r.me.stats.hp - r.me.currentHp)); };
    expect(Math.round(lost('tackle', 'rocky_helmet') / 10)).toBe(6);
    expect(duel('swift', 'splash', {}, { held: 'rocky_helmet' }).me.currentHp).toBe(duel('splash').me.stats.hp);
    expect([Math.round(lost('tackle', 'jaboca_berry') / 10), Math.round(lost('swift', 'rowap_berry') / 10)]).toEqual([8, 8]);
    // Cada una, solo con los de su clase.
    expect(duel('swift', 'splash', {}, { held: 'jaboca_berry' }).foe.heldItemId).toBe('jaboca_berry');
  });

  it('los que suben una característica al recibir el golpe', () => {
    const raised = (move: string, held: string, foe: Look & { id?: string } = {}) => { const r = duel(move, 'splash', {}, { held, ...foe }); return [r.foe.heldItemId, Object.entries(r.theirs.stages).filter(([, n]) => n > 0)]; };
    expect(raised('tackle', 'kee_berry')).toEqual([null, [['defense', 1]]]);
    expect(raised('swift', 'maranga_berry')).toEqual([null, [['spDefense', 1]]]);
    expect(raised('tackle', 'maranga_berry')).toEqual(['maranga_berry', []]);
    expect(raised('water_gun', 'absorb_bulb')).toEqual([null, [['spAttack', 1]]]);
    expect(raised('thunder_shock', 'cell_battery')).toEqual([null, [['attack', 1]]]);
    expect(raised('water_gun', 'luminous_moss')).toEqual([null, [['spDefense', 1]]]);
    expect(raised('powder_snow', 'snowball')).toEqual([null, [['attack', 1]]]);
    expect(raised('tackle', 'snowball')).toEqual(['snowball', []]);
    // Seguro Debilidad: solo si el golpe es muy eficaz.
    expect(raised('karate_chop', 'weakness_policy')).toEqual([null, [['attack', 2], ['spAttack', 2]]]);
    expect(raised('tackle', 'weakness_policy')).toEqual(['weakness_policy', []]);
  });

  it('los que dan más fuerza a los golpes', () => {
    const stronger = (move: string, held: string, id?: string): boolean => hurt(duel(move, 'splash', { held, ...(id ? { id } : {}) })) > hurt(duel(move, 'splash', id ? { id } : {}));
    expect([stronger('body_slam', 'muscle_band'), stronger('surf', 'muscle_band')]).toEqual([true, false]);
    expect([stronger('surf', 'wise_glasses'), stronger('body_slam', 'wise_glasses')]).toEqual([true, false]);
    expect([stronger('mega_punch', 'punching_glove'), stronger('body_slam', 'punching_glove')]).toEqual([true, false]);
    // Las joyas de los legendarios, solo con el suyo y sus tipos.
    expect([stronger('psychic', 'soul_dew', 'latias'), stronger('surf', 'soul_dew', 'latias'), stronger('psychic', 'soul_dew')]).toEqual([true, false, false]);
    expect([stronger('dragon_claw', 'adamant_orb', 'dialga'), stronger('dragon_claw', 'adamant_orb')]).toEqual([true, false]);
    expect([stronger('surf', 'lustrous_orb', 'palkia'), stronger('surf', 'lustrous_orb')]).toEqual([true, false]);
    expect([stronger('dragon_claw', 'griseous_orb', 'giratina'), stronger('dragon_claw', 'griseous_orb')]).toEqual([true, false]);
  });

  it('las bayas que resisten un tipo se gastan al parar la mitad', () => {
    const plain = duel('fire_blast', 'splash', { level: 40 }, { id: 'venusaur' });
    const berry = duel('fire_blast', 'splash', { level: 40 }, { id: 'venusaur', held: 'occa_berry' });
    expect(berry.foe.heldItemId).toBeNull();
    expect(Math.abs(hurt(berry) * 2 - hurt(plain))).toBeLessThanOrEqual(2);
  });

  it('Polvo Veloz: Ditto va antes que uno más rápido', () => {
    const first = (held?: string): string => {
      const r = play([mon('ditto', ['tackle'], held ? { held } : {})], [mon('snorlax', ['tackle'], { ability: 'none' })], { random: new MidRandom() });
      const hits = r.events.filter((e) => e.type === 'battle.move_used') as unknown as { user?: { side: string }; by?: { side: string }; actor?: { side: string } }[];
      return (hits[0]!.user ?? hits[0]!.actor ?? hits[0]!.by)!.side;
    };
    expect(first('quick_powder')).toBe('player');
  });

  it('las semillas de campo se gastan con su campo', () => {
    const grown = (move: string, held: string) => { const r = duel(move, 'splash', { held }); return [r.me.heldItemId, r.mine.stages.defense, r.mine.stages.spDefense]; };
    expect(grown('grassy_terrain', 'grassy_seed')).toEqual([null, 1, 0]);
    expect(grown('psychic_terrain', 'psychic_seed')).toEqual([null, 0, 1]);
    // Quien tiene Mimetismo toma el tipo del campo.
    expect(duel('misty_terrain', 'splash', { ability: 'mimicry' }).mine.vol?.['types']).toBe('fairy');
    expect(grown('misty_terrain', 'grassy_seed')).toEqual(['grassy_seed', 0, 0]);
  });
});

describe('habilidades poco comunes', () => {
  it('al salir', () => {
    // Antibarrera: el rival pone Reflejo y, al salir quien la tiene, se acaba.
    const swap = (_s: unknown, t: number) => (t === 1 ? [{ kind: 'switch' as const, actor: { side: 'player' as const, slot: 0 as const }, partyIndex: 1 }] : null);
    const screens = play([mon('snorlax', calm), mon('mr_mime_galar', calm, { ability: 'screen_cleaner' })], [mon('chansey', ['reflect'], { level: 90 })], { turns: 2, act: swap });
    expect(screens.said).toContain('STRINGID_SCREENCLEANERENTERS');
    // Teraformación 0: fuera el clima.
    const zero = play([mon('snorlax', calm), mon('terapagos_stellar', calm, { ability: 'teraform_zero' })], [mon('chansey', ['rain_dance'], { level: 90 })], { turns: 2, act: swap });
    expect(zero.events.some((e) => e.type === 'battle.weather_changed' && e.weather === 'none')).toBe(true);
    // Hospitalidad cura a quien va al lado, y Surcavientos con el viento ya puesto sube el Ataque.
    const kind = pair(mon('snorlax', calm, { hp: 0.5 }), mon('sinistcha', calm, { ability: 'hospitality' }));
    expect([kind.said.includes('STRINGID_HOSPITALITYRESTORATION'), kind.me.currentHp > kind.me.stats.hp / 2]).toEqual([true, true]);
    const wind = play([mon('snorlax', ['tailwind']), mon('bombirdier', calm, { ability: 'wind_rider' })], [mon('chansey', calm, { level: 90 })], { turns: 2, act: swap });
    expect(wind.mine.stages.attack).toBe(1);
  });

  it('Intimidación: Perro Guardián sube, Cobardía corre más', () => {
    const scared = (ability: string) => duel('splash', 'splash', { ability: 'intimidate' }, { ability }).theirs.stages;
    expect(scared('guard_dog').attack).toBe(1);
    expect([scared('rattled').attack, scared('rattled').speed]).toEqual([-1, 1]);
    expect(scared('inner_focus').attack).toBe(0);
  });

  it('Energía Potenciadora despierta a las paradojas', () => {
    const boosted = duel('splash', 'splash', { id: 'flutter_mane', ability: 'protosynthesis', held: 'booster_energy' });
    expect([boosted.said.includes('STRINGID_BOOSTERENERGYACTIVATES'), boosted.me.heldItemId]).toEqual([true, null]);
  });

  it('al acabar el turno se curan ellos o el compañero', () => {
    expect(duel('splash', 'splash', { ability: 'shed_skin', status: 'burn' }, {}, { random: new Always(0) }).me.status.kind).toBe('none');
    expect(duel('rain_dance', 'splash', { ability: 'hydration', status: 'burn' }).me.status.kind).toBe('none');
    expect(pair(mon('snorlax', calm, { status: 'burn' }), mon('chansey', calm, { ability: 'healer' }), ['splash', 'splash'], { random: new Always(0) }).me.status.kind).toBe('none');
  });

  it('al recibir un golpe', () => {
    const hit = (ability: string, move = 'tackle', more: Look & { id?: string } = {}) => duel(move, 'splash', {}, { ability, ...more });
    expect(hit('sand_spit').state.weather.weather).toBe('sandstorm');
    expect(hit('seed_sower').state.field?.['terrain']).toBe('grassy');
    expect(hit('cotton_down').mine.stages.speed).toBe(-1);
    expect(hit('toxic_debris').state.sides.player.conditions.toxicSpikesLayers).toBe(1);
    expect(hit('toxic_debris', 'swift').state.sides.player.conditions.toxicSpikesLayers).toBe(0);
    const chameleon = hit('color_change', 'surf');
    expect([chameleon.said.includes('STRINGID_PKMNCHANGEDTYPEWITH'), chameleon.theirs.vol?.['types']]).toEqual([true, 'water']);
    // Detonación: el que lo debilita tocándolo pierde un cuarto.
    const boom = duel('tackle', 'splash', { level: 100 }, { ability: 'aftermath', level: 2 });
    expect(boom.me.stats.hp - boom.me.currentHp).toBe(Math.floor(boom.me.stats.hp / 4));
    // Hurto: se queda con el objeto de quien lo toca.
    const thief = duel('tackle', 'splash', { held: 'leftovers' }, { ability: 'pickpocket' });
    expect([thief.me.heldItemId, thief.foe.heldItemId]).toEqual([null, 'leftovers']);
  });

  it('Velo Aroma protege también al compañero, y Bromista no puede con los siniestros', () => {
    const veil = pair(mon('snorlax', ['taunt']), mon('chansey', calm));
    expect(veil.said).not.toContain('STRINGID_AROMAVEILPROTECTED');
    const safe = play([mon('snorlax', ['taunt']), mon('snorlax', calm)], [mon('chansey', calm), mon('aromatisse', calm, { ability: 'aroma_veil' })], { double: true });
    expect(safe.said).toContain('STRINGID_AROMAVEILPROTECTED');
    const prank = duel('thunder_wave', 'splash', { ability: 'prankster' }, { id: 'umbreon' });
    expect([prank.said.includes('STRINGID_ITDOESNTAFFECT'), prank.foe.status.kind]).toEqual([true, 'none']);
  });

  it('al debilitar: Ultraimpulso sube lo mejor y Fuerte Afecto, tres cosas y una sola vez', () => {
    const beast = duel('tackle', 'splash', { id: 'pheromosa', ability: 'beast_boost', level: 100 }, { level: 2 });
    expect(beast.said.length).toBeGreaterThan(0);
    const won = play([mon('greninja_battle_bond', ['tackle'], { ability: 'battle_bond', level: 100 })], [mon('chansey', calm, { level: 2 }), mon('blissey', calm, { level: 90 })], { kind: 'trainer' });
    expect([won.mine.stages.attack, won.mine.stages.spAttack, won.mine.stages.speed]).toEqual([1, 1, 1]);
    const best = play([mon('pheromosa', ['tackle'], { ability: 'beast_boost', level: 100 })], [mon('chansey', calm, { level: 2 }), mon('blissey', calm, { level: 90 })], { kind: 'trainer' });
    expect(Object.values(best.mine.stages).filter((n) => n === 1)).toHaveLength(1);
  });
});

describe('cambios de forma en combate', () => {
  it('Agrupamiento, Escudo Limitado y Modo Daruma', () => {
    const cube = duel('splash', 'splash', { id: 'zygarde_50_power_construct', ability: 'power_construct', hp: 0.4 });
    expect([cube.said.includes('STRINGID_POWERCONSTRUCTTRANSFORM'), String(cube.me.speciesId)]).toEqual([true, 'zygarde_complete']);
    expect(String(duel('splash', 'splash', { id: 'minior_meteor_orange', ability: 'shields_down', hp: 0.4 }).me.speciesId)).toContain('minior_core');
  });

  it('Cara de Hielo para un golpe físico, y el disfraz cae también por la confusión', () => {
    const ice = duel('tackle', 'splash', {}, { id: 'eiscue', ability: 'ice_face' });
    expect([hurt(ice), String(ice.foe.speciesId), ice.said.includes('STRINGID_PKMNTRANSFORMED')]).toEqual([0, 'eiscue_noice', true]);
    const dizzy = play([mon('mimikyu', ['tackle'], { ability: 'disguise' })], [mon('chansey', ['confuse_ray'], { level: 90 })], { turns: 2, random: new Always(0) });
    expect(dizzy.said).toContain('STRINGID_PKMNDISGUISEWASBUSTED');
  });

  it('Tragamisil escupe la presa a quien le golpea', () => {
    const spat = (id: string) => duel('tackle', 'splash', {}, { id, ability: 'gulp_missile' });
    const pike = spat('cramorant_gulping');
    expect([pike.mine.stages.defense, pike.me.stats.hp - pike.me.currentHp]).toEqual([-1, Math.floor(pike.me.stats.hp / 4)]);
    expect(spat('cramorant_gorging').me.status.kind).toBe('paralysis');
  });
});

describe('poderes Z de los movimientos de estado', () => {
  const z = (move: string, held: string, mine: Look = {}, theirs = 'splash') => duel(move, theirs, { held, ...mine }, {}, { gimmick: 'z_move' });

  it('cada uno hace lo suyo antes del movimiento', () => {
    expect(z('agility', 'psychium_z').said).toContain('STRINGID_ZMOVERESETSSTATS');
    const all = z('celebrate', 'normalium_z');
    expect([all.said.includes('STRINGID_ZMOVEALLSTATSUP'), all.mine.stages.attack, all.mine.stages.speed]).toEqual([true, 1, 1]);
    const crits = z('tailwind', 'flyinium_z');
    expect([crits.said.includes('STRINGID_ZMOVEZBOOSTCRIT'), crits.mine.volatiles.includes('focus_energy')]).toEqual([true, true]);
    expect(z('grudge', 'ghostium_z').said).toContain('STRINGID_PKMNCENTERATTENTION');
    const healed = z('haze', 'icium_z', { hp: 0.3 });
    expect([healed.said.includes('STRINGID_ZMOVERESTOREHP'), healed.me.currentHp]).toEqual([true, healed.me.stats.hp]);
    expect(z('memento', 'darkinium_z').said).toContain('STRINGID_ZMOVEHPTRAP');
    expect(z('splash', 'normalium_z').mine.stages.attack).toBe(3);
  });
});
