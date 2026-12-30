import type { Trainer } from '../trainer/Trainer';

/** De dónde sale la transición: normal, en una cueva, a oscuras o en el agua (TransitionType). */
export type TransitionPlace = 'normal' | 'cave' | 'flash' | 'water';
/** La primera, si el rival tiene menos nivel que el jugador; la segunda, si no. */
export type TransitionPair = readonly [string, string];

/** Las transiciones de entrada al combate (battle_setup.c). */
export interface BattleTransitionConfig {
  readonly wild: Readonly<Record<TransitionPlace, TransitionPair>>;
  readonly trainer: Readonly<Record<TransitionPlace, TransitionPair>>;
  /** Por la clase del entrenador (los equipos malvados). */
  readonly classes: Readonly<Record<string, string>>;
  /** Combates legendarios, por especie. */
  readonly species: Readonly<Record<string, string>>;
  /** GetSpecialBattleTransition: una al azar en cada instalación, o el par de siempre. */
  readonly groups: Readonly<Record<string, { readonly random: readonly string[] } | { readonly pair: TransitionPair }>>;
}

/** La transición elegida y lo que necesita para dibujarse. */
export interface BattleTransitionView {
  readonly id: string;
  readonly playerGender: 'male' | 'female';
  /** Fotos de los rivales y del compañero (la de los combates con retrato). */
  readonly opponents: readonly Pick<Trainer, 'sprite' | 'mugshot'>[];
  readonly partner?: string;
  /** La presentación propia del rival: sus dibujos y el nombre que sale. */
  readonly showcase?: { readonly picture: string; readonly name: string };
}

export interface TransitionInput {
  readonly place: TransitionPlace;
  readonly playerLevel: number;
  readonly enemyLevel: number;
  readonly trainer?: Pick<Trainer, 'trainerClass' | 'mugshot' | 'showcase'> | null;
  readonly legendary?: string | null;
  readonly group?: string | null;
}

/** GetBattleTransitionTypeByMap. */
export const transitionPlace = (input: { readonly dark: boolean; readonly water: boolean; readonly mapType?: string | undefined }): TransitionPlace =>
  input.dark ? 'flash' : input.water || input.mapType === 'underwater' ? 'water' : input.mapType === 'underground' ? 'cave' : 'normal';

/** GetWildBattleTransition, GetTrainerBattleTransition y GetSpecialBattleTransition. */
export const chooseTransition = (config: BattleTransitionConfig, input: TransitionInput, random: (n: number) => number): string => {
  // Quien tiene su propia presentación entra siempre con ella.
  if (input.trainer?.showcase) return 'showcase';
  const which = input.enemyLevel < input.playerLevel ? 0 : 1;
  const group = input.group ? config.groups[input.group] : undefined;
  if (group) return 'pair' in group ? group.pair[which] : group.random[random(group.random.length)] ?? 'blur';
  if (input.trainer) {
    if (input.trainer.mugshot) return 'mugshot';
    return config.classes[input.trainer.trainerClass] ?? config.trainer[input.place][which];
  }
  return (input.legendary ? config.species[input.legendary] : undefined) ?? config.wild[input.place][which];
};
