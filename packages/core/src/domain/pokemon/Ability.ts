import type { Brand } from '../../shared/Brand';

export type AbilityId = Brand<string, 'AbilityId'>;
export const AbilityId = (value: string): AbilityId => value as AbilityId;

export interface Ability {
  readonly id: AbilityId;
  readonly name: string;
  readonly description: string;
}
