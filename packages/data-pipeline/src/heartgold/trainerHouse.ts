/** La Casa del Entrenador de Ciudad Verde: cada día se puede luchar con quien espera en el sótano (los demás solo llegan de otras consolas). */
import type { ItemId, MoveId, SpeciesId } from '@pokejs/core';
import type { HeartGoldSource } from './source';
import type { TrainerEntry } from './trainers';

/** El guion, su banco de textos, quien espera (el último de los once) y a qué nivel se baja a los que lo pasan. */
export const TRAINER_HOUSE = { code: '0952', bank: '0726', trainer: 'TRAINER_HOUSE_CAL', count: 11, level: 50, defeat: 'Text_Defeat_HOUSE_CAL', intro: 'Text_Intro_HOUSE_CAL' } as const;
/** Lo que dice (las plantillas de `TrainerHouse_Default*Message`): el texto y la palabra con la que se rellena. */
const LINES = { [TRAINER_HOUSE.intro]: ['0294', 3, '0285', 13], [TRAINER_HOUSE.defeat]: ['0292', 0, '0287', 10] } as const;
/** El nombre de quien espera, dentro de su banco. */
const NAME = 3;
/** Los números del guion: 653 y los siguientes esconden a cada uno, y desde 2730 dicen si ya se ha luchado hoy. */
export const HOUSE_FLAGS: readonly { readonly number: number; readonly flag: string }[] = [
  ...Array.from({ length: TRAINER_HOUSE.count - 1 }, (_, i) => ({ number: 653 + i, flag: `FLAG_HIDE_TRAINER_HOUSE_CAL_${i}` })),
  ...Array.from({ length: TRAINER_HOUSE.count }, (_, i) => ({ number: 2730 + i, flag: `FLAG_DAILY_TRAINER_HOUSE_${i}` })),
];
/** Los puntos de esfuerzo y el dato al que van. */
const EVS = { hpEv: 'hp', atkEv: 'attack', defEv: 'defense', spdEv: 'speed', spAtkEv: 'spAttack', spDefEv: 'spDefense' } as const;

/** Lo que dice, con su palabra puesta. */
export const trainerHouseTexts = (bank: (n: string) => readonly string[], fit: (raw: string) => string): Record<string, { readonly kind: 'text'; readonly text: string }> =>
  Object.fromEntries(Object.entries(LINES).map(([name, [texts, line, words, word]]) => [name, { kind: 'text', text: fit((bank(texts)[line] ?? '').replace(/\{STRVAR_1 28, 0, 0\}/, bank(words)[word] ?? '')) }]));

/** Quien espera en el sótano (`sTrainerHouseDefaultSet`), con sus tres Pokémon. `like`: uno de su clase, del que salen el dibujo y la música. */
export const trainerHouseTrainer = (source: HeartGoldSource, name: string, like: TrainerEntry | undefined): TrainerEntry | null => {
  if (!like || !source.exists('src/overlay_25.c')) return null;
  const set = /sTrainerHouseDefaultSet = \{([\s\S]*?)\n\};/.exec(source.text('src/overlay_25.c'))?.[1] ?? '';
  const plain = (constant: string | undefined, prefix: string): string => (constant ?? '').replace(prefix, '').toLowerCase();
  // Cada Pokémon va de su especie a la del siguiente.
  const party = set.split(/(?=\.species = )/).slice(1).map((text) => {
    const field = (key: string): string | undefined => new RegExp(`\\.${key} = (\\w+)`).exec(text)?.[1];
    const evs = Object.fromEntries(Object.entries(EVS).map(([key, stat]) => [stat, Number(field(key) ?? 0)]));
    const iv = Number(field('hpIv') ?? 0);
    return {
      speciesId: plain(field('species'), 'SPECIES_') as SpeciesId, level: Number(field('level')), heldItemId: plain(field('item'), 'ITEM_') as ItemId, abilityId: plain(field('ability'), 'ABILITY_'),
      moves: [...(/\.moves = \{([^}]*)\}/.exec(text)?.[1] ?? '').matchAll(/MOVE_\w+/g)].map((m) => plain(m[0], 'MOVE_') as MoveId),
      ivs: { hp: iv, attack: iv, defense: iv, speed: iv, spAttack: iv, spDefense: iv }, evs: evs as unknown as NonNullable<TrainerEntry['party'][number]['evs']>,
    };
  });
  return party.length === 0 ? null : { ...like, id: TRAINER_HOUSE.trainer, name: name.toUpperCase(), party, items: [], doubleBattle: false };
};

/** El nombre de quien espera. */
export const trainerHouseName = (bank: readonly string[]): string => bank[NAME] ?? '';
