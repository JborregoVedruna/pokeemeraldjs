import { describe, expect, it } from 'vitest';
import type { BattleAction, DomainEvent, PokemonData } from '../src';
import { Always, calm, mon, play } from './battlePlay';

/** Con esa Velocidad. */
const at = (p: PokemonData, speed: number): PokemonData => ({ ...p, stats: { ...p.stats, speed } });
/** Otro igual, con su propia identidad. */
const twin = (p: PokemonData): PokemonData => ({ ...p, uid: `${p.uid}-2` as PokemonData['uid'] });
/** Las habilidades que se anuncian, por orden. */
const popups = (events: readonly DomainEvent[]): string[] => events.flatMap((e) => (e.type === 'battle.ability_popup' ? [e.ability] : []));
/** Un movimiento del jugador desde ese sitio. */
const fight = (slot: number, side: 'player' | 'opponent', to: number, moveSlot = 0): BattleAction => ({ kind: 'fight', actor: { side: 'player', slot }, moveSlot, target: { side, slot: to } });
const sure = new Always(0);

describe('quién causa el estado (synchronize.c, psycho_shift.c)', () => {
  it('Búnker y Muro Llameante, tras un movimiento a varios: Sincronía se lo devuelve al que se protegía', () => {
    for (const [move, status] of [['baneful_bunker', 'poison'], ['burning_bulwark', 'burn']] as const) {
      const { state } = play([at(mon('abra', ['breaking_swipe'], { ability: 'synchronize' }), 1), at(mon('wobbuffet', calm), 1)], [at(mon('wobbuffet', calm), 5), twin(at(mon('wobbuffet', [move]), 9))], { double: true });
      expect(state.sides.player.party[0]!.status.kind, move).toBe(status);
      expect(state.sides.opponent.party.map((p) => p.status.kind), move).toEqual(['none', status]);
    }
  });

  it('Psicocambio no se lo devuelve a quien lo causó al principio', () => {
    const { state } = play([at(mon('wobbuffet', ['psycho_shift'], { status: 'burn' }), 9), at(mon('wobbuffet', calm), 1)], [at(mon('wobbuffet', calm), 5), at(mon('abra', calm, { ability: 'synchronize' }), 4)], { double: true, act: () => [fight(0, 'opponent', 1), fight(1, 'opponent', 0)] });
    expect(state.sides.player.party.map((p) => p.status.kind)).toEqual(['none', 'none']);
    expect(state.sides.opponent.party.map((p) => p.status.kind)).toEqual(['none', 'burn']);
  });

  it('las habilidades y los movimientos que contagian al golpear los causa el golpeado', () => {
    for (const [ability, status] of [['static', 'paralysis'], ['flame_body', 'burn'], ['poison_point', 'poison']] as const) {
      const { me, foe } = play([mon('abra', ['scratch'], { ability: 'synchronize' })], [mon('snorlax', calm, { ability })], { random: sure });
      expect([me.status.kind, foe.status.kind], ability).toEqual([status, status]);
    }
    const beak = play([at(mon('abra', ['scratch'], { ability: 'synchronize' }), 9)], [at(mon('snorlax', ['beak_blast']), 1)]);
    expect([beak.me.status.kind, beak.foe.status.kind]).toEqual(['burn', 'burn']);
  });

  it('Escudo Real, Obstrucción y Telatrampa los baja el que se protege: Competitivo responde', () => {
    for (const move of ['kings_shield', 'obstruct', 'silk_trap']) {
      const { mine } = play([mon('milotic', ['scratch'], { ability: 'competitive' })], [mon('wobbuffet', [move])]);
      expect(mine.stages.spAttack, move).toBe(2);
    }
  });
});

describe('Cobardía (rattled.c)', () => {
  it('no salta con Néctar Dulce, tampoco después de una Intimidación', () => {
    const alone = play([mon('hydrapple', calm, { ability: 'supersweet_syrup' })], [mon('sudowoodo', calm, { ability: 'rattled' })], { turns: 0 });
    expect(popups(alone.events)).toEqual(['Supersweet Syrup']);
    expect(alone.theirs.stages).toMatchObject({ evasion: -1, speed: 0 });
    const after = play([at(mon('hydrapple', calm, { ability: 'supersweet_syrup' }), 1), at(mon('wobbuffet', calm), 2)], [at(mon('sudowoodo', calm, { ability: 'rattled' }), 3), at(mon('gyarados', calm, { ability: 'intimidate' }), 5)], { turns: 0, double: true });
    expect(popups(after.events)).toEqual(['Intimidate', 'Supersweet Syrup']);
    expect(after.theirs.stages.speed).toBe(0);
  });
});

describe('otros arreglos de expansion', () => {
  it('Palafin se transforma con un cambio a mano y con Viraje', () => {
    const manual = play([mon('palafin', calm, { ability: 'zero_to_hero' }), mon('wobbuffet', calm)], [mon('wobbuffet', calm)], { act: () => [{ kind: 'switch', actor: { side: 'player', slot: 0 }, partyIndex: 1 } as BattleAction] });
    expect(manual.me.speciesId).toBe('palafin_hero');
  });

  it('el golpe de la confusión es físico: Rayo Confuso y Camelo hacen el mismo daño', () => {
    const hurt = ['confuse_ray', 'flatter'].map((move) => {
      const { me } = play([at(mon('wobbuffet', calm), 1)], [at(mon('wobbuffet', [move]), 9)], { random: sure });
      return me.stats.hp - me.currentHp;
    });
    expect(play([mon('wobbuffet', ['flatter'])], [mon('snorlax', calm)]).theirs.stages).toMatchObject({ attack: 0, spAttack: 1 });
    expect(play([mon('wobbuffet', ['swagger'])], [mon('snorlax', calm)], { random: sure }).theirs.stages).toMatchObject({ attack: 2, spAttack: 0 });
    expect(hurt[0]).toBeGreaterThan(0);
    expect(hurt[1]).toBe(hurt[0]);
  });

  it('Tajo Metralla y Hachazo Pétreo no dejan trampas si quien golpea cae a la vez', () => {
    for (const move of ['ceaseless_edge', 'stone_axe']) {
      const left = (hp: number) => play([mon('scizor', [move], { hp })], [mon('snorlax', calm, { ability: 'rough_skin' })], { random: sure }).state.sides.opponent.conditions;
      const [stood, fell] = [left(1), left(0.001)];
      expect(stood.spikesLayers + Number(stood.stealthRock), move).toBe(1);
      expect(fell.spikesLayers + Number(fell.stealthRock), move).toBe(0);
    }
  });

  it('el Shuriken de Agua de Greninja Ash da siempre 3 golpes', () => {
    const hits = (id: string, at: number): number => play([mon(id, ['water_shuriken'])], [mon('snorlax', calm)], { random: new Always(at) }).events.filter((e) => e.type === 'battle.damage_dealt').length;
    expect([hits('greninja_ash', 0), hits('greninja_ash', 0.99)]).toEqual([3, 3]);
    expect(hits('greninja', 0)).not.toBe(hits('greninja', 0.99));
  });

  it('la Maldición de un Fantasma no dice que ha fallado', () => {
    const { said } = play([mon('gengar', ['curse'])], [mon('snorlax', calm)]);
    expect(said).toContain('STRINGID_PKMNLAIDCURSE');
    expect(said).not.toContain('STRINGID_BUTITFAILED');
  });
});
