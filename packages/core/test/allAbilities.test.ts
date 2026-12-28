import { describe, expect, it } from 'vitest';
import speciesAll from '../../../packages/pokeengine/public/data/species.json';
import movesAll from '../../../packages/pokeengine/public/data/moves.json';
import itemsAll from '../../../packages/pokeengine/public/data/items.json';
import abilitiesAll from '../../../packages/pokeengine/public/data/abilities.json';
import stringsAll from '../../../packages/pokeengine/public/data/strings-en.json';
import battleTexts from '../../pokeengine/src/text/battle-en.json';
import {
  DefaultDamageCalculator, DefaultPokemonFactory, SeededRandom, TurnBasedBattleEngine,
  type BattleAction, type BattleCatalog, type BattleState, type DomainEvent, type Item, type Move, type PokemonData, type RandomSource, type Species,
} from '../src';
import { MidRandom, TYPE_CHART } from './helpers';

/** Todas las habilidades del juego: en todas las situaciones en las que alguna hace algo, ninguna rompe el combate. Y lo que hace cada familia. */
const SPECIES = new Map((speciesAll as unknown as Species[]).map((s) => [s.id as string, s]));
const MOVES = new Map((movesAll as unknown as Move[]).map((m) => [m.id as string, m]));
const ITEMS = new Map((itemsAll as unknown as Item[]).map((i) => [i.id as string, i]));
const ABILITIES = new Map((abilitiesAll as unknown as { id: string }[]).map((a) => [a.id, a]));
const CAT = { species: SPECIES, moves: MOVES, items: ITEMS, typeChart: TYPE_CHART, abilities: ABILITIES } as unknown as BattleCatalog;
const factory = new DefaultPokemonFactory();
const mon = (id: string, moves: string[], abilityId = 'none', patch: Partial<Record<keyof PokemonData, unknown>> = {}): PokemonData => {
  const sp = SPECIES.get(id)!;
  return { ...factory.create({ species: sp, level: 60, moves: MOVES, template: { speciesId: sp.id, level: 60, nature: 'hardy', moves: moves as never } }, new SeededRandom(60 + id.length)).toJSON(), abilityId, ...patch } as PokemonData;
};
const start = (player: PokemonData[], opponent: PokemonData[], format: 'single' | 'double' = 'single', random: RandomSource = new MidRandom()) => {
  const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), random);
  const first = engine.start({ kind: 'wild', format, playerParty: player, opponentParty: opponent, opponentTrainer: null, initialWeather: { weather: 'none', turnsLeft: null } });
  return { engine, ...first };
};
const fight = (moveSlot = 0, slot: 0 | 1 = 0): BattleAction => ({ kind: 'fight', actor: { side: 'player', slot }, moveSlot, target: { side: 'opponent', slot: 0 } });
const keys = (events: readonly DomainEvent[]): string[] => events.flatMap((e) => (e.type === 'battle.message' ? [e.key] : []));
/** Un turno: lo que pasa y cómo queda. */
const turn = (player: PokemonData[], opponent: PokemonData[], moveSlot = 0, random?: RandomSource) => {
  const { engine, state, events } = start(player, opponent, 'single', random);
  const r = engine.submitActions(state, [fight(moveSlot)]);
  if (!r.ok) throw new Error(r.error.message);
  const { state: after } = r.value;
  const [me, foe] = [after.sides.player, after.sides.opponent];
  return { state: after, said: keys([...events, ...r.value.events]), me: me.party[0]!, foe: foe.party[0]!, mine: me.active[0]!, theirs: foe.active[0]!, lost: foe.party[0]!.stats.hp - foe.party[0]!.currentHp, hurt: me.party[0]!.stats.hp - me.party[0]!.currentHp };
};

/** Lo que hace el rival y lo que hace el jugador en cada situación: entre todas despiertan a casi todas las habilidades. */
const SITUATIONS: readonly { readonly name: string; readonly mine: string[]; readonly theirs: string[]; readonly held?: string; readonly hp?: number; readonly status?: string }[] = [
  { name: 'golpes de contacto', mine: ['tackle', 'crunch'], theirs: ['quick_attack', 'fury_swipes'] },
  { name: 'fuego y agua', mine: ['flamethrower', 'surf'], theirs: ['ember', 'water_gun'] },
  { name: 'eléctrico y planta', mine: ['thunderbolt', 'razor_leaf'], theirs: ['thunder_shock', 'vine_whip'] },
  { name: 'tierra y viento', mine: ['earthquake', 'tailwind'], theirs: ['mud_slap', 'gust'] },
  { name: 'bajar y subir', mine: ['growl', 'swords_dance'], theirs: ['leer', 'sand_attack'] },
  { name: 'estados', mine: ['toxic', 'thunder_wave'], theirs: ['will_o_wisp', 'hypnosis'] },
  { name: 'ya con un estado', mine: ['tackle', 'splash'], theirs: ['splash'], status: 'burn' },
  { name: 'sonido y baile', mine: ['hyper_voice', 'dragon_dance'], theirs: ['screech', 'quiver_dance'] },
  { name: 'climas', mine: ['rain_dance', 'solar_beam'], theirs: ['sunny_day', 'sandstorm'] },
  { name: 'campos', mine: ['electric_terrain', 'tackle'], theirs: ['grassy_terrain', 'misty_terrain'] },
  { name: 'con pocos PS', mine: ['tackle', 'ember'], theirs: ['tackle'], hp: 60, held: 'sitrus_berry' },
  { name: 'para caer', mine: ['explosion', 'tackle'], theirs: ['earthquake', 'tackle'], hp: 1 },
  { name: 'objetos', mine: ['knock_off', 'thief'], theirs: ['covet', 'fling'], held: 'leftovers' },
  { name: 'cambiar', mine: ['u_turn', 'roar'], theirs: ['mean_look', 'whirlwind'] },
  { name: 'habilidades', mine: ['skill_swap', 'gastro_acid'], theirs: ['worry_seed', 'role_play'] },
  { name: 'balas, puños y cortes', mine: ['shadow_ball', 'mach_punch'], theirs: ['x_scissor', 'aura_sphere'] },
  { name: 'psíquicos y provocación', mine: ['psychic', 'attract'], theirs: ['taunt', 'encore'] },
];

describe('todas las habilidades', () => {
  const known = new Set([...Object.keys(stringsAll), ...Object.keys(battleTexts)]);
  it.each(SITUATIONS)('$name: ninguna falla ni se queda sin texto, y nadie queda con unos PS imposibles', async ({ mine, theirs, held, hp, status }) => {
    const problems = new Set<string>();
    let n = 0;
    for (const ability of ABILITIES.keys()) {
      // Que Vitest no dé la tanda por colgada.
      await new Promise((resolve) => setImmediate(resolve));
      for (const [who, format] of [['mine', 'single'], ['theirs', 'single'], ['both', 'double']] as const) {
        const patch = { ...(held ? { heldItemId: held } : {}), ...(hp ? { currentHp: hp } : {}), ...(status ? { status: { kind: status } } : {}) };
        const [a, b] = [who === 'theirs' ? 'none' : ability, who === 'mine' ? 'none' : ability];
        const mates = (own: string): PokemonData[] => [mon('gardevoir', ['splash', 'tackle'], own), mon('snorlax', ['tackle', 'splash'])];
        try {
          const { engine, state: first } = start([mon('swampert', mine, a, patch), ...mates('none')], [mon('machamp', theirs, b, patch), ...mates('none')], format, new SeededRandom(++n));
          let state: BattleState = first;
          for (let t = 0; t < 4 && state.phase !== 'finished'; t++) {
            if (state.phase === 'awaiting_switch' || state.phase === 'awaiting_replacement') {
              const next = state.sides.player.party.findIndex((p) => p.currentHp > 0 && !state.sides.player.active.some((x) => x?.pokemonUid === p.uid));
              const r = next < 0 ? null : engine.submitReplacement(state, next);
              if (!r?.ok) break;
              state = r.value.state;
              continue;
            }
            const alive = (format === 'double' ? ([0, 1] as const) : ([0] as const)).filter((s) => state.sides.player.party.some((p) => p.uid === state.sides.player.active[s]?.pokemonUid && p.currentHp > 0));
            const r = engine.submitActions(state, alive.map((s) => fight(t % 2, s)));
            if (!r.ok) break;
            for (const key of keys(r.value.events)) if (!known.has(key) && !known.has(`battle.${key}`)) problems.add(`${ability}: ${key}`);
            state = r.value.state;
            for (const side of Object.values(state.sides)) for (const p of side.party) if (!(p.currentHp >= 0 && p.currentHp <= p.stats.hp)) problems.add(`${ability}: ${p.currentHp}/${p.stats.hp} PS`);
          }
        } catch (error) {
          problems.add(`${ability} (${who}): ${(error as Error).message}`);
        }
      }
    }
    expect([...problems]).toEqual([]);
  }, 120_000);
});

describe('lo que hace cada familia', () => {
  it.each([
    ['volt_absorb', 'thunderbolt'], ['water_absorb', 'surf'], ['dry_skin', 'surf'], ['earth_eater', 'earthquake'],
  ])('%s: su tipo no le hace daño y le cura la cuarta parte', (ability, move) => {
    const hurt = mon('snorlax', ['splash'], ability, { currentHp: 50 });
    const { foe } = turn([mon('swampert', [move])], [hurt]);
    expect(foe.currentHp).toBe(50 + Math.floor(foe.stats.hp / 4));
  });

  it.each([
    ['motor_drive', 'thunderbolt', 'speed', 1], ['lightning_rod', 'thunderbolt', 'spAttack', 1], ['storm_drain', 'surf', 'spAttack', 1], ['sap_sipper', 'razor_leaf', 'attack', 1], ['well_baked_body', 'flamethrower', 'defense', 2],
  ] as const)('%s: su tipo no le hace daño y le sube una característica', (ability, move, stat, amount) => {
    const { lost, theirs } = turn([mon('swampert', [move])], [mon('snorlax', ['splash'], ability)]);
    expect([lost, theirs.stages[stat]]).toEqual([0, amount]);
  });

  it.each([['limber', 'thunder_wave'], ['insomnia', 'hypnosis'], ['vital_spirit', 'hypnosis'], ['sweet_veil', 'hypnosis'], ['immunity', 'toxic'], ['pastel_veil', 'toxic'], ['water_veil', 'will_o_wisp'], ['water_bubble', 'will_o_wisp'], ['thermal_exchange', 'will_o_wisp'], ['purifying_salt', 'toxic'], ['comatose', 'toxic']])('%s impide el estado de %s', (ability, move) => {
    expect(turn([mon('swampert', [move])], [mon('snorlax', ['splash'], ability)]).foe.status.kind).toBe('none');
    expect(turn([mon('swampert', [move])], [mon('snorlax', ['splash'])]).foe.status.kind).not.toBe('none');
  });

  it.each([['swift_swim', 'rain_dance'], ['chlorophyll', 'sunny_day'], ['sand_rush', 'sandstorm']])('%s: con su clima ataca antes que uno más rápido', (ability, weather) => {
    const order = (own: string): boolean => {
      const { engine, state } = start([mon('snorlax', [weather, 'tackle'], own)], [mon('swampert', ['tackle'])]);
      const first = engine.submitActions(state, [fight()]);
      const second = first.ok ? engine.submitActions(first.value.state, [fight(1)]) : first;
      if (!second.ok) throw new Error(second.error.message);
      return second.value.events.flatMap((e) => (e.type === 'battle.move_used' ? [e.user.side] : []))[0] === 'player';
    };
    expect([order(ability), order('none')]).toEqual([true, false]);
  });

  it.each([['thick_fat', 'flamethrower'], ['heatproof', 'flamethrower'], ['multiscale', 'surf'], ['fur_coat', 'crunch'], ['ice_scales', 'surf'], ['fluffy', 'crunch'], ['punk_rock', 'hyper_voice'], ['purifying_salt', 'shadow_ball']])('%s: %s le hace la mitad', (ability, move) => {
    const species = ability === 'purifying_salt' ? 'machamp' : 'snorlax';
    const normal = turn([mon('swampert', [move])], [mon(species, ['splash'])]).lost;
    const less = turn([mon('swampert', [move])], [mon(species, ['splash'], ability)]).lost;
    expect(Math.abs(less - normal / 2)).toBeLessThanOrEqual(2);
  });

  it.each([['huge_power', 'crunch', 2], ['pure_power', 'crunch', 2], ['technician', 'pound', 1.5], ['iron_fist', 'mach_punch', 1.2], ['strong_jaw', 'crunch', 1.5], ['tough_claws', 'crunch', 1.3], ['mega_launcher', 'water_pulse', 1.5], ['sharpness', 'x_scissor', 1.5], ['steelworker', 'iron_tail', 1.5], ['punk_rock', 'hyper_voice', 1.3], ['dragons_maw', 'dragon_claw', 1.5], ['transistor', 'thunderbolt', 1.3], ['rocky_payload', 'rock_slide', 1.5]] as const)('%s: %s pega más', (ability, move, times) => {
    const base = turn([mon('gardevoir', [move])], [mon('snorlax', ['splash'])]).lost;
    const more = turn([mon('gardevoir', [move], ability)], [mon('snorlax', ['splash'])]).lost;
    expect(more / base).toBeGreaterThan(times - 0.12);
    expect(more / base).toBeLessThan(times + 0.12);
  });

  it.each([['blaze', 'flamethrower'], ['torrent', 'surf'], ['overgrow', 'razor_leaf'], ['swarm', 'x_scissor']])('%s: con un tercio de los PS su tipo pega la mitad más', (ability, move) => {
    const hit = (own: string, hp: number): number => turn([mon('gardevoir', [move], own, { currentHp: hp })], [mon('snorlax', ['splash'])]).lost;
    expect(hit(ability, 20) / hit('none', 20)).toBeGreaterThan(1.4);
    expect(hit(ability, 150)).toBe(hit('none', 150));
  });

  it('los cambios de tipo de Piel Helada, Feérica, Celeste y Eléctrica', () => {
    // Contra un Gengar, Placaje no hace nada; con otro tipo, sí.
    const hit = (ability: string): number => turn([mon('swampert', ['tackle'], ability)], [mon('gengar', ['splash'])]).lost;
    expect(hit('none')).toBe(0);
    for (const ability of ['refrigerate', 'pixilate', 'aerilate', 'galvanize']) expect(hit(ability)).toBeGreaterThan(0);
    expect(hit('scrappy')).toBeGreaterThan(0);
    expect(turn([mon('swampert', ['crunch'], 'normalize')], [mon('gengar', ['splash'])]).lost).toBe(0);
  });

  it.each([['rough_skin', 8], ['iron_barbs', 8]] as const)('%s: a quien le toca le quita un octavo', (ability, part) => {
    const { hurt, me } = turn([mon('swampert', ['tackle'])], [mon('snorlax', ['splash'], ability)]);
    expect(hurt).toBe(Math.floor(me.stats.hp / part));
    expect(turn([mon('swampert', ['surf'])], [mon('snorlax', ['splash'], ability)]).hurt).toBe(0);
  });

  it('Detonación solo si le debilitan tocándole, y Humedad la impide', () => {
    const weak = (): PokemonData[] => [mon('snorlax', ['splash'], 'aftermath', { currentHp: 1 }), mon('snorlax', ['splash'])];
    expect(turn([mon('swampert', ['tackle'])], weak()).hurt).toBeGreaterThan(0);
    expect(turn([mon('swampert', ['surf'])], weak()).hurt).toBe(0);
    expect(turn([mon('swampert', ['tackle'], 'damp')], weak()).hurt).toBe(0);
  });

  it.each([['moxie', 'attack'], ['chilling_neigh', 'attack'], ['grim_neigh', 'spAttack']] as const)('%s: al debilitar a otro sube', (ability, stat) => {
    expect(turn([mon('swampert', ['surf'], ability)], [mon('machamp', ['splash'], 'none', { currentHp: 1 }), mon('snorlax', ['splash'])]).mine.stages[stat]).toBe(1);
  });

  it('las que cambian lo que le pasa a las características', () => {
    const after = (ability: string, move: string, stat: 'attack' | 'defense' | 'spAttack'): number => turn([mon('swampert', [move])], [mon('snorlax', ['splash'], ability)]).theirs.stages[stat];
    expect(after('none', 'growl', 'attack')).toBe(-1);
    for (const ability of ['clear_body', 'white_smoke', 'full_metal_body', 'hyper_cutter']) expect(after(ability, 'growl', 'attack')).toBe(0);
    expect(after('contrary', 'growl', 'attack')).toBe(1);
    expect(after('simple', 'growl', 'attack')).toBe(-2);
    expect(after('defiant', 'growl', 'attack')).toBe(1);
    expect(after('competitive', 'growl', 'spAttack')).toBe(2);
    expect(turn([mon('swampert', ['growl'])], [mon('snorlax', ['splash'], 'mirror_armor')]).mine.stages.attack).toBe(-1);
  });

  it('Robustez aguanta con 1 PS estando entero; Superguarda solo deja pasar lo muy eficaz', () => {
    const strong = mon('swampert', ['surf'], 'none', { stats: { ...mon('swampert', ['surf']).stats, spAttack: 9999 } });
    expect(turn([strong], [mon('snorlax', ['splash'], 'sturdy')]).foe.currentHp).toBe(1);
    expect(turn([strong], [mon('snorlax', ['splash']), mon('snorlax', ['splash'])]).foe.currentHp).toBe(0);
    expect(turn([mon('swampert', ['surf'])], [mon('snorlax', ['splash'], 'wonder_guard')]).lost).toBe(0);
    expect(turn([mon('swampert', ['mach_punch'])], [mon('snorlax', ['splash'], 'wonder_guard')]).lost).toBeGreaterThan(0);
  });

  it('Rompemoldes pasa por encima de las que protegen', () => {
    for (const ability of ['mold_breaker', 'teravolt', 'turboblaze']) expect(turn([mon('swampert', ['earthquake'], ability)], [mon('snorlax', ['splash'], 'levitate')]).lost).toBeGreaterThan(0);
    expect(turn([mon('swampert', ['earthquake'])], [mon('snorlax', ['splash'], 'levitate')]).lost).toBe(0);
  });

  it('Impulso sube la velocidad cada turno y Cura Natural quita el estado al cambiar', () => {
    const { engine, state } = start([mon('swampert', ['splash'], 'speed_boost')], [mon('snorlax', ['splash'])]);
    const one = engine.submitActions(state, [fight()]);
    const two = one.ok ? engine.submitActions(one.value.state, [fight()]) : one;
    expect(two.ok && two.value.state.sides.player.active[0]!.stages.speed).toBeGreaterThanOrEqual(1);
    const cure = start([mon('swampert', ['splash'], 'natural_cure', { status: { kind: 'burn' } }), mon('snorlax', ['splash'])], [mon('snorlax', ['splash'])]);
    const out = cure.engine.submitActions(cure.state, [{ kind: 'switch', actor: { side: 'player', slot: 0 }, partyIndex: 1 }]);
    expect(out.ok && out.value.state.sides.player.party.find((p) => p.speciesId === 'swampert')!.status.kind).toBe('none');
  });
});
