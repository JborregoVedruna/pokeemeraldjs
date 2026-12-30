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

/** Los estados por su bit (STATUS1_*): los tres primeros cuentan los turnos dormido. */
const STATUS_BITS = { poison: 1 << 3, burn: 1 << 4, freeze: 1 << 5, paralysis: 1 << 6, toxic: 1 << 7, frostbite: 1 << 12 } as const;
/** Los mismos, por el nombre de su constante. */
const STATUS_NAMES: Readonly<Record<string, number>> = {
  STATUS1_NONE: 0, STATUS1_SLEEP: 7, STATUS1_POISON: STATUS_BITS.poison, STATUS1_BURN: STATUS_BITS.burn, STATUS1_FREEZE: STATUS_BITS.freeze,
  STATUS1_PARALYSIS: STATUS_BITS.paralysis, STATUS1_TOXIC_POISON: STATUS_BITS.toxic, STATUS1_FROSTBITE: STATUS_BITS.frostbite,
};

/** El estado que pide un guion, por su número o por el nombre de su constante (`STATUS1_BURN`, `STATUS1_SLEEP_TURN(3)`). */
export const statusFromBits = (arg: number | string): MajorStatus => {
  const turns = /^STATUS1_SLEEP_TURN\((\d+)\)$/.exec(String(arg))?.[1];
  const bits = typeof arg === 'number' ? arg : turns ? Number(turns) & 7 : STATUS_NAMES[arg] ?? 0;
  if (bits & 7) return { kind: 'sleep', turnsLeft: bits & 7 };
  // El envenenamiento grave lleva la cuenta de turnos en los cuatro bits de detrás.
  if (bits & STATUS_BITS.toxic) return { kind: 'toxic', counter: (bits >> 8) & 15 };
  const kind = (['poison', 'burn', 'freeze', 'paralysis', 'frostbite'] as const).find((name) => bits & STATUS_BITS[name]);
  return kind ? { kind } : NO_STATUS;
};
