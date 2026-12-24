import { describe, expect, it } from 'vitest';
import speciesAll from '../../../packages/pokeengine/public/data/species.json';
import movesAll from '../../../packages/pokeengine/public/data/moves.json';
import configData from '../../../packages/pokeemerald/public/data/game_config.json';
import { DefaultPokemonFactory, SeededRandom, formDaysPassed, fuse, fusionRole, startsFusion, tryFormChange, unfuse, type GameConfig, type Move, type PokemonData, type Species } from '../src';
import { settleForms } from '../src/domain/storage/PokemonStorage';
import { makePlayer } from './helpers';

// FASE 24, tanda 6: fusiones y cambios de forma fuera del combate.

const SPECIES = new Map((speciesAll as unknown as Species[]).map((s) => [s.id as string, s]));
const MOVES = new Map((movesAll as unknown as Move[]).map((m) => [m.id, m]));
const RULES = (configData as unknown as GameConfig).formItems!;
const of = (id: string) => SPECIES.get(id);
const factory = new DefaultPokemonFactory();
const mon = (id: string, moves: string[] = ['tackle'], patch: Partial<Record<keyof PokemonData, unknown>> = {}): PokemonData => ({
  ...factory.create({ species: of(id)!, level: 50, moves: MOVES, template: { speciesId: of(id)!.id, level: 50, moves: moves as never } }, new SeededRandom(id.length)).toJSON(),
  uid: id as never, ...(patch as Partial<PokemonData>),
});
const form = (m: PokemonData) => String(m.speciesId);
const moveIds = (m: PokemonData) => m.moves.map((x) => String(x.moveId));

describe('formas fuera del combate', () => {
  it('por el objeto equipado, y vuelta al quitarlo', () => {
    const giratina = tryFormChange(mon('giratina', ['tackle'], { heldItemId: 'griseous_core' }), 'item_hold', of);
    expect(form(giratina)).toBe('giratina_origin');
    expect(form(tryFormChange({ ...giratina, heldItemId: null }, 'item_hold', of))).toBe('giratina');
  });

  it('la Gracídea solo de día y sin estar congelado; de noche, Shaymin vuelve a Tierra', () => {
    const use = (extra: object, patch = {}) => form(tryFormChange(mon('shaymin', ['tackle'], patch), 'item_use', of, { itemUsed: 'gracidea', ...extra }));
    expect(use({ night: false })).toBe('shaymin_sky');
    expect(use({ night: true })).toBe('shaymin');
    expect(use({ night: false }, { status: { kind: 'freeze' } })).toBe('shaymin');
    expect(form(tryFormChange(mon('shaymin_sky'), 'time_of_day', of, { night: true }))).toBe('shaymin');
    expect(form(tryFormChange(mon('shaymin_sky'), 'time_of_day', of, { night: false }))).toBe('shaymin_sky');
  });

  it('Hoopa Desatado dura tres días', () => {
    const unbound = tryFormChange(mon('hoopa'), 'item_use', of, { itemUsed: 'prison_bottle' });
    expect(form(unbound)).toBe('hoopa_unbound');
    expect(unbound.formChangeDays).toBe(3);
    const [two] = formDaysPassed([unbound], 2, of);
    expect(form(two!)).toBe('hoopa_unbound');
    expect(form(formDaysPassed([two!], 1, of)[0]!)).toBe('hoopa');
  });

  it('en el PC: al dejarlo en una caja o sacarlo, y al darle un objeto', () => {
    const before = makePlayer({ x: 0, y: 0 }, 'down', [mon('pikachu'), mon('shaymin_sky')], { boxes: [[mon('arceus')]] });
    const after = before.with({ party: [before.data.party[0]!], boxes: [[{ ...mon('arceus'), heldItemId: 'flame_plate' }, before.data.party[1]!]] });
    const settled = settleForms(before, after, of);
    expect(settled.data.boxes[0]!.map((m) => form(m!))).toEqual(['arceus_fire', 'shaymin_sky']);
    const out = settled.with({ party: [...settled.data.party, settled.data.boxes[0]![1]!], boxes: [[settled.data.boxes[0]![0]!]] });
    expect(form(settleForms(settled, out, of).data.party[1]!)).toBe('shaymin');
  });
});

describe('fusiones', () => {
  it('Kyurem y Reshiram: cambian sus movimientos y vuelven al separarse', () => {
    expect(startsFusion('kyurem', 'dna_splicers', RULES.fusions)).toBe(true);
    expect(fusionRole('zekrom', RULES.fusions)).toBe('second');
    const party = [mon('reshiram'), mon('kyurem', ['glaciate', 'scary_face', 'slash'])];
    const done = fuse(party, {}, 1, 0, 'dna_splicers', RULES.fusions, of, MOVES);
    if (!done.ok) throw new Error(done.error.message);
    expect(done.value.party.map(form)).toEqual(['kyurem_white']);
    expect(moveIds(done.value.party[0]!)).toEqual(['ice_burn', 'fusion_flare', 'slash']);
    expect(form(done.value.fusions['0']!)).toBe('reshiram');
    const back = unfuse(done.value.party, done.value.fusions, 0, 'dna_splicers', 6, RULES.fusions, of, MOVES, 'confusion');
    if (!back.ok) throw new Error(back.error.message);
    expect(back.value.party.map(form)).toEqual(['kyurem', 'reshiram']);
    expect(moveIds(back.value.party[0]!)).toEqual(['glaciate', 'scary_face', 'slash']);
    expect(back.value.fusions).toEqual({});
  });

  it('Necrozma aprende su movimiento, lo olvida al separarse y, si se queda sin ninguno, Confusión', () => {
    const done = fuse([mon('necrozma'), mon('lunala')], {}, 0, 1, 'n_lunarizer', RULES.fusions, of, MOVES);
    if (!done.ok) throw new Error(done.error.message);
    expect(done.value.learns).toBe('moongeist_beam');
    const fused = { ...done.value.party[0]!, moves: [{ moveId: 'moongeist_beam' as never, pp: 5, ppUps: 0 }] };
    const back = unfuse([fused], done.value.fusions, 0, 'n_lunarizer', 6, RULES.fusions, of, MOVES, 'confusion');
    expect(back.ok && back.value.learns).toBe('confusion');
    // Con el equipo lleno, o con el objeto que no es, no se separan.
    expect(unfuse([fused], done.value.fusions, 0, 'n_lunarizer', 1, RULES.fusions, of, MOVES, null).ok).toBe(false);
    expect(unfuse([fused], done.value.fusions, 0, 'n_solarizer', 6, RULES.fusions, of, MOVES, null).ok).toBe(false);
  });

  it('el Catálogo Rotom y el Cubo Zygarde', () => {
    expect(RULES.menus['rotom_catalog']!.options.map((o) => o.move)).toEqual(['thunder_shock', 'overheat', 'hydro_pump', 'blizzard', 'air_slash', 'leaf_storm']);
    expect(form(tryFormChange(mon('rotom'), 'item_use_multichoice', of, { itemUsed: 'rotom_catalog', multichoice: 2 }))).toBe('rotom_wash');
    expect(form(tryFormChange(mon('zygarde'), 'item_use_multichoice', of, { itemUsed: 'zygarde_cube', multichoice: 1 }))).toBe('zygarde_50_power_construct');
  });
});
