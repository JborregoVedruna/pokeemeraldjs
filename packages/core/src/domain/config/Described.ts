import { feature, type FeatureConfig, type FeatureId } from './Features';

/** Algo con una descripción que cambia al encender una función opcional. */
export interface Described {
  readonly description: string;
  readonly descriptionWith?: readonly { readonly feature: FeatureId; readonly description: string }[];
}

/** Lo mismo con la descripción que toca según las funciones encendidas. */
export const describedWith = <T extends Described>(what: T, features: FeatureConfig | undefined): T => {
  const variant = what.descriptionWith?.find((v) => feature(features ? { features } : {}, v.feature) === true);
  return variant ? { ...what, description: variant.description } : what;
};
