/** Estado alterado persistente (STATUS1_*). */
export type MajorStatus =
  | { readonly kind: 'none' }
  | { readonly kind: 'sleep'; readonly turnsLeft: number }
  | { readonly kind: 'poison' }
  | { readonly kind: 'toxic'; readonly counter: number }
  | { readonly kind: 'burn' }
  | { readonly kind: 'freeze' }
  | { readonly kind: 'frostbite' }
  | { readonly kind: 'paralysis' };

export type MajorStatusKind = MajorStatus['kind'];

export const NO_STATUS: MajorStatus = { kind: 'none' };

/** Estados volátiles (STATUS2_* / STATUS3_*) que solo existen durante el combate. */
export type VolatileStatus =
  | 'confusion'
  | 'flinch'
  | 'leech_seed'
  | 'substitute'
  | 'protect'
  | 'focus_energy'
  | 'taunt'
  | 'encore'
  | 'infatuation'
  | 'trapped'
  | 'charging'
  | 'recharging';
