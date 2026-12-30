import { describe, expect, it } from 'vitest';
import { disguisedAs, illusionOf, shownPokemon, shownTypes, text, type BattleAction, type BattleState, type DomainEvent, type PokemonData, type PokemonUid } from '../src';
import { BattleDraft } from '../src/domain/services/impl/battle/BattleDraft';
import { AiMind } from '../src/domain/services/impl/battle/AiMind';
import { Always, CAT, calm, MidRandom, mon, play, SPECIES } from './battlePlay';

/** Zoroark con su habilidad y esos movimientos. */
const fox = (moves = calm, more: Parameters<typeof mon>[2] = {}): PokemonData => mon('zoroark', moves, { ability: 'illusion', ...more });
/** Los sucesos en los que se deshace una Ilusión, por sitio. */
const drops = (events: readonly DomainEvent[]): string[] => events.flatMap((e) => (e.type === 'battle.form_changed' && e.anim === 'illusion_off' ? [`${e.at.side}:${e.at.slot}`] : []));
const mine = { side: 'player', slot: 0 } as const;
/** Cambiar al compañero de ese lugar del equipo. */
const swap = (partyIndex: number): BattleAction => ({ kind: 'switch', actor: mine, partyIndex }) as BattleAction;

describe('Ilusión', () => {
  it('sale con el aspecto, el nombre y los tipos del último del equipo, y la Pokédex ve al de verdad', () => {
    const { state, events } = play([mon('wobbuffet', calm)], [fox(), mon('wynaut', calm)], { turns: 0 });
    const foe = { side: 'opponent', slot: 0 } as const;
    expect(illusionOf(state, foe)?.speciesId).toBe('wynaut');
    expect(shownPokemon(state, foe)).toMatchObject({ speciesId: 'wynaut', uid: state.sides.opponent.party[0]!.uid, abilityId: 'illusion' });
    expect(shownTypes(state, foe, SPECIES as never)).toEqual(['psychic']);
    const sent = events.find((e) => e.type === 'battle.pokemon_sent_out' && e.at.side === 'opponent');
    expect(sent).toMatchObject({ pokemon: { speciesId: 'zoroark' }, shown: { speciesId: 'wynaut' } });
  });

  it('con los tipos cambiados se ven los nuevos, y sin Ilusión, los suyos', () => {
    const { state } = play([fox(), mon('wynaut', calm)], [mon('wobbuffet', calm)], { turns: 0 });
    const active = state.sides.player.active[0]!;
    const soaked = { ...state, sides: { ...state.sides, player: { ...state.sides.player, active: [{ ...active, vol: { ...active.vol, types: 'water' } }] } } } as BattleState;
    expect(shownTypes(soaked, mine, SPECIES as never)).toEqual(['water']);
    expect(shownTypes(state, { side: 'opponent', slot: 0 }, SPECIES as never)).toEqual(['psychic']);
    expect(shownTypes(state, { side: 'opponent', slot: 1 }, SPECIES as never)).toEqual([]);
    expect(shownPokemon(state, { side: 'opponent', slot: 1 })).toBeNull();
  });

  it('se disfraza con todo lo que se ve, y conserva lo demás', () => {
    const other = { ...mon('wynaut', calm), nickname: 'BLUE', shiny: true, caughtBall: 'net_ball' } as PokemonData;
    const me = fox();
    expect(disguisedAs(me, other)).toMatchObject({ nickname: 'BLUE', shiny: true, caughtBall: 'net_ball', moves: me.moves, stats: me.stats });
    const { caughtBall: _none, ...plain } = other;
    expect(disguisedAs({ ...me, caughtBall: 'poke_ball' } as PokemonData, plain as PokemonData).caughtBall).toBe('poke_ball');
  });

  it('no imita a nadie si es el último, si el último está a su lado, ni a los debilitados, los huevos o las formas teracristalizadas', () => {
    const looks = (party: PokemonData[], double = false) => illusionOf(play(party, [mon('wobbuffet', calm), mon('wobbuffet', calm)], { turns: 0, double }).state, mine)?.speciesId ?? null;
    expect(looks([fox()])).toBeNull();
    expect(looks([fox(), mon('wynaut', calm)], true)).toBeNull();
    expect(looks([fox(), mon('pikachu', calm), { ...mon('wynaut', calm), currentHp: 0 }])).toBe('pikachu');
    expect(looks([fox(), mon('pikachu', calm), { ...mon('wynaut', calm), isEgg: true }])).toBe('pikachu');
    expect(looks([fox(), mon('pikachu', calm), mon('ogerpon_teal_tera', calm), mon('terapagos_stellar', calm)])).toBe('pikachu');
  });

  it('se deshace si le golpean, aunque lo tumben, y el texto dice ya su nombre', () => {
    for (const hp of [1, 0.001]) {
      const { events, state } = play([fox(calm, { hp }), mon('wynaut', calm)], [mon('wobbuffet', ['scratch'])]);
      expect(drops(events)).toEqual(['player:0']);
      expect(events.find((e) => e.type === 'battle.message' && e.key === 'STRINGID_ILLUSIONWOREOFF')).toMatchObject({ params: { scr: 'Zoroark' } });
      if (hp === 1) expect(illusionOf(state, mine)).toBeNull();
    }
    expect(text('STRINGID_ILLUSIONWOREOFF')).toBeDefined();
  });

  it('no se deshace por daño indirecto ni cayendo por lo que hace él mismo', () => {
    expect(drops(play([fox(calm, { hp: 0.001, status: 'poison' }), mon('wynaut', calm)], [mon('wobbuffet', calm)]).events)).toEqual([]);
    expect(drops(play([fox(['final_gambit'], { hp: 0.01 }), mon('wynaut', calm)], [mon('wobbuffet', calm)]).events)).toEqual([]);
  });

  it('se deshace al perder la habilidad (Bilis, Abatidoras) y con Gas Reactivo, por orden de Velocidad', () => {
    for (const move of ['gastro_acid', 'worry_seed']) expect(drops(play([fox(), mon('wynaut', calm)], [mon('wobbuffet', [move], { ability: 'shadow_tag' })], { random: new Always(0) }).events), move).toEqual(['player:0']);
    // Con Intercambio no se puede cambiar.
    expect(drops(play([fox(), mon('wynaut', calm)], [mon('wobbuffet', ['skill_swap'], { ability: 'shadow_tag' })]).events)).toEqual([]);
    expect(drops(play([fox(), mon('wynaut', calm)], [mon('weezing', calm, { ability: 'neutralizing_gas' })], { turns: 0 }).events)).toEqual(['player:0']);
    const speed = (p: PokemonData, value: number): PokemonData => ({ ...p, stats: { ...p.stats, speed: value } });
    const twin = { ...fox(), uid: 'twin' as PokemonUid };
    const { events } = play([speed(fox(), 1), speed(twin, 3), mon('wynaut', calm)], [speed({ ...fox(), uid: 'foe' as PokemonUid }, 2), speed(mon('weezing', calm, { ability: 'neutralizing_gas' }), 5), mon('wynaut', calm)], { turns: 0, double: true });
    expect(drops(events)).toEqual(['player:1', 'opponent:0', 'player:0']);
  });

  it('en los textos se le llama como a quien imita, también antes de salir', () => {
    const { events } = play([mon('wobbuffet', ['roar']), mon('pikachu', calm)], [mon('pikachu', calm), fox(), mon('wynaut', calm)], { kind: 'trainer', act: () => [swap(1)] } as never);
    expect(events.length).toBeGreaterThan(0);
    const used = play([fox(['bulk_up']), mon('wynaut', calm)], [mon('wobbuffet', ['taunt'])]);
    expect(used.events.some((e) => e.type === 'battle.message' && Object.values(e.params ?? {}).includes('Wynaut'))).toBe(true);
    // El rival anuncia y saca a su Zoroark disfrazado cuando cae el primero.
    const next = play([mon('mewtwo', ['psychic'], { level: 100 })], [mon('caterpie', calm, { level: 5 }), fox(), mon('wynaut', calm)], { kind: 'trainer' });
    expect(next.events.find((e) => e.type === 'battle.message' && e.key === 'trainer_sent_out')).toMatchObject({ params: { pokemon: expect.stringMatching(/Wynaut/) } });
  });

  it('Transformación e Impostor no pueden con quien lleva una', () => {
    expect(play([fox(), mon('wynaut', calm)], [mon('ditto', ['transform'])]).said).toContain('STRINGID_BUTITFAILED');
    expect(play([fox(), mon('wynaut', calm)], [mon('ditto', ['transform'], { ability: 'imposter' })], { turns: 0 }).foe.speciesId).toBe('ditto');
    expect(play([fox()], [mon('ditto', ['transform'])]).foe.speciesId).toBe('zoroark');
  });

  it('cambia de sitio con Cambio Banda y se pierde al retirarse', () => {
    const { state, said } = play([fox(['ally_switch']), mon('pikachu', calm), mon('wynaut', calm)], [mon('wobbuffet', calm), mon('wobbuffet', calm)], { double: true });
    // Solo una vez: el turno de su compañero le sigue a su sitio nuevo.
    expect(said.filter((key) => key === 'STRINGID_ALLYSWITCHPOSITION')).toHaveLength(1);
    expect(illusionOf(state, { side: 'player', slot: 1 })?.speciesId).toBe('wynaut');
    const back = play([fox(), mon('pikachu', calm), mon('wynaut', calm)], [mon('wobbuffet', calm)], { act: () => [swap(1)] });
    expect(illusionOf(back.state, mine)).toBeNull();
  });
});

describe('la IA y la Ilusión', () => {
  /** Lo que cree un rival de quien tiene delante, con lo que haya visto. */
  const mind = (seen: Record<string, string> = {}): AiMind => {
    const { state, engine } = play([fox(['night_slash']), mon('wynaut', calm)], [mon('wobbuffet', calm)], { turns: 0 });
    const uid = state.sides.player.party[0]!.uid;
    const draft = new BattleDraft({ ...state, field: { ...state.field, ...Object.fromEntries(Object.entries(seen).map(([k, v]) => [`${k}:${uid}`, v])) } });
    return new AiMind({ catalog: CAT, moves: (engine as unknown as { moves: never }).moves, random: new MidRandom(), speed: () => 1 }, draft, { side: 'opponent', slot: 0 }, new Set());
  };

  it('pica: piensa con los tipos y las habilidades de quien imita', () => {
    const fooled = mind();
    expect(fooled.types(mine)).toEqual(['psychic']);
    expect(['shadow_tag', 'telepathy']).toContain(String(fooled.view.pokemon(mine)!.abilityId));
  });

  it('no pica si ya ha visto la habilidad o un movimiento que el otro no puede aprender', () => {
    expect(mind({ seenAbility: 'illusion' }).types(mine)).toEqual(['dark']);
    expect(mind({ seenMoves: 'night_slash' }).types(mine)).toEqual(['dark']);
    expect(mind({ seenMoves: 'splash' }).types(mine)).toEqual(['psychic']);
  });

  it('cae en la cuenta si un golpe no hace lo que debería', () => {
    // Un Zoroark que aparenta ser Psíquico tras un sustituto: Psíquico no le hace nada.
    const { state } = play([fox(['substitute']), mon('wynaut', calm)], [mon('wobbuffet', ['psychic'])]);
    expect(state.field?.[`seenAbility:${state.sides.player.party[0]!.uid}`]).toBe('illusion');
  });
});
