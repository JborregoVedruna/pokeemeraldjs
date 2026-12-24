import type { Brand } from '../../shared/Brand';
import type { Described } from '../config/Described';

export type AbilityId = Brand<string, 'AbilityId'>;
/** Marca un texto como identificador de habilidad. */
export const AbilityId = (value: string): AbilityId => value as AbilityId;

export type AbilityFlag = 'cantBeCopied' | 'cantBeSwapped' | 'cantBeTraced' | 'cantBeSuppressed' | 'cantBeOverwritten' | 'breakable' | 'failsOnImposter';

export interface Ability extends Described {
  readonly id: AbilityId;
  readonly name: string;
  readonly description: string;
  /** Marcas de gAbilitiesInfo (solo las que valen TRUE): quién la puede copiar, cambiar, anular o ignorar. */
  readonly flags?: readonly AbilityFlag[];
  /** Lo buena que es para la IA (gAbilitiesInfo[].aiRating); sin poner, 0. */
  readonly aiRating?: number;
}
