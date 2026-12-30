/** Los momentos del combate en los que un entrenador puede decir algo (enum TrainerSlideType). */
export const TRAINER_SLIDES = [
  'before_first_turn',
  'attacker_lands_first_critical_hit', 'attacker_lands_first_super_effective_hit', 'attacker_lands_first_stab_move', 'attacker_faints_first_mon', 'attacker_lands_first_ineffective',
  'defender_takes_first_critical_hit', 'defender_takes_first_super_effective_hit', 'defender_takes_first_stab_move', 'defender_loses_first_mon', 'defender_takes_first_ineffective',
  'self_last_switchin', 'self_last_half_hp', 'self_last_low_hp', 'self_mega_evolution', 'self_z_move', 'self_dynamax', 'self_tera',
  'opponent_last_switchin', 'opponent_last_half_hp', 'opponent_last_low_hp', 'opponent_mega_evolution', 'opponent_z_move', 'opponent_dynamax', 'opponent_tera',
] as const;
export type TrainerSlide = (typeof TRAINER_SLIDES)[number];
/** Lo que dice un entrenador en cada momento. */
export type TrainerSlides = { readonly [K in TrainerSlide]?: string };
/** Las de cada entrenador (`trainer_slides-en.json`): por su id, y por `id@hard` en otra dificultad; también las de los compañeros y las de los rivales del Frente. */
export type TrainerSlideData = Readonly<Record<string, TrainerSlides>>;

/** Le pone a un entrenador sus frases, también las de otros niveles de dificultad (las que falten allí son las normales). */
export const withSlides = <T extends { readonly id: string; readonly slides?: TrainerSlides }>(trainer: T, data: TrainerSlideData): T => {
  const slides = data[trainer.id];
  // Las de cada dificultad van encima de las normales (GetTrainerSlideArray).
  const others = Object.fromEntries((['easy', 'hard'] as const).flatMap((level) => {
    const own = data[`${trainer.id}@${level}`];
    return own ? [[level, { ...(trainer as { difficulties?: Record<string, object> }).difficulties?.[level], slides: { ...slides, ...own } }]] : [];
  }));
  if (!slides && Object.keys(others).length === 0) return trainer;
  const before = (trainer as { difficulties?: Record<string, object> }).difficulties;
  return { ...trainer, ...(slides ? { slides } : {}), ...(before || Object.keys(others).length > 0 ? { difficulties: { ...before, ...others } } : {}) };
};
