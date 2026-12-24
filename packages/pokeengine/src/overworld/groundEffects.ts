import { isShallowWater, isSurfable, isTallGrass, type Direction, type TileBehavior } from '@pokejs/core';

/** Las huellas que deja un gráfico (TRACKS_*): sin nada, pisadas. */
export type Tracks = 'none' | 'bike' | 'slither' | 'spot' | 'bug';

/** GROUND_EFFECT_FLAG_*: lo que pasa en el suelo cuando alguien aparece, empieza un paso o lo acaba. */
export type GroundEffect =
  | 'tall_grass' | 'long_grass' | 'ice_reflection' | 'water_reflection' | 'flowing_water' | 'sand' | 'deep_sand' | 'ripple' | 'puddle' | 'sand_pile'
  | 'short_grass' | 'hot_springs' | 'seaweed'
  | 'land_tall_grass' | 'land_long_grass' | 'land_shallow_water' | 'land_deep_water' | 'land_ground';

/** Lo que dura mientras se siga en el mismo suelo (hasReflection, inShortGrass, inSandPile, inShallowFlowingWater, inHotSprings). */
export interface GroundState {
  reflection: boolean;
  shortGrass: boolean;
  sandPile: boolean;
  flowingWater: boolean;
  hotSprings: boolean;
}
/** El estado del suelo de quien no pisa nada especial. */
export const groundState = (): GroundState => ({ reflection: false, shortGrass: false, sandPile: false, flowingWater: false, hotSprings: false });

export interface GroundStep {
  readonly moment: 'spawn' | 'begin' | 'finish';
  readonly previous: TileBehavior;
  readonly current: TileBehavior;
  /** Lo que se refleja cerca de sus pies (ObjectEventGetNearbyReflectionType); al acabar un paso no se mira. */
  readonly reflection?: 'ice' | 'water' | null;
  readonly tracks?: Tracks | undefined;
  /** Dando un salto (disableCoveringGroundEffects) o cayendo de él (landingJump). */
  readonly jumping?: boolean;
}

/** ¿Es un tronco de los que se hunden? */
const isLog = (b: TileBehavior): boolean => b === 'log_top' || b === 'log_bottom' || b === 'log_left' || b === 'log_right';
/** Lo que sale también para quien no pisa el suelo (TRACKS_NONE, FilterOutFloorGroundEffects). */
const FLOATING: ReadonlySet<GroundEffect> = new Set<GroundEffect>(['long_grass', 'hot_springs', 'seaweed']);
/** Lo que no sale al empezar un salto (filters_out_some_ground_effects). */
const COVERING: ReadonlySet<GroundEffect> = new Set<GroundEffect>(['hot_springs', 'short_grass', 'sand_pile', 'flowing_water', 'tall_grass']);

/** GetReflectionTypeByMetatileBehavior. */
export const reflectionOf = (b: TileBehavior): 'ice' | 'water' | null =>
  b === 'ice' ? 'ice' : b === 'pond_water' || b === 'puddle' || b === 'calm_dive_water' || b === 'reflection_under_bridge' ? 'water' : null;

/** GetAllGroundEffectFlags_OnSpawn / _OnBeginStep / _OnFinishStep con sus filtros; cambia `state`. */
export const groundEffects = (state: GroundState, step: GroundStep): readonly GroundEffect[] => {
  const { previous, current, moment } = step;
  const out: GroundEffect[] = [];
  const both = (test: (b: TileBehavior) => boolean): boolean => test(current) && test(previous);
  /** Los que salen al entrar y siguen hasta que se deja ese suelo. */
  const lasting = (key: keyof GroundState, inside: boolean, effect: GroundEffect): void => {
    if (inside && !state[key]) out.push(effect);
    state[key] = inside;
  };
  if (moment !== 'finish') {
    if (step.reflection && !state.reflection) out.push(step.reflection === 'ice' ? 'ice_reflection' : 'water_reflection');
    state.reflection = !!step.reflection;
    if (isTallGrass(current)) out.push('tall_grass');
    if (current === 'long_grass') out.push('long_grass');
  }
  if (moment === 'begin') {
    if (previous === 'deep_sand') out.push('deep_sand');
    else if (previous === 'sand' || previous === 'footprints') out.push('sand');
  }
  lasting('sandPile', both((b) => b === 'deep_sand'), 'sand_pile');
  lasting('flowingWater', both(isShallowWater) || both(isLog), 'flowing_water');
  lasting('shortGrass', both((b) => b === 'short_grass'), 'short_grass');
  lasting('hotSprings', both((b) => b === 'hot_springs'), 'hot_springs');
  if (moment !== 'spawn' && both((b) => b === 'puddle') && !(moment === 'finish' && step.jumping)) out.push('puddle');
  if (moment === 'finish') {
    if (current === 'pond_water' || current === 'puddle' || current === 'calm_dive_water') out.push('ripple');
    if (current === 'seaweed' || current === 'seaweed_no_surfacing') out.push('seaweed');
    if (step.jumping) {
      out.push(
        isTallGrass(current) ? 'land_tall_grass'
        : current === 'long_grass' ? 'land_long_grass'
        : current === 'puddle' || isShallowWater(current) ? 'land_shallow_water'
        : isSurfable(current) ? 'land_deep_water' : 'land_ground',
      );
    }
  }
  if (moment === 'begin' && step.jumping) Object.assign(state, { shortGrass: false, sandPile: false, flowingWater: false, hotSprings: false });
  if (step.tracks === 'none') Object.assign(state, { shortGrass: false, sandPile: false, flowingWater: false });
  return out.filter((e) => !(step.jumping && moment === 'begin' && COVERING.has(e)) && (step.tracks !== 'none' || FLOATING.has(e)));
};

/** bikeTireTracks_Transitions: la marca de la rueda según por dónde se venía y adónde se gira (fotograma y espejo). */
export const wheelTrack = (from: Direction, to: Direction): { readonly frame: number; readonly flipX: boolean } => {
  const vertical = { frame: 2, flipX: false };
  const horizontal = { frame: 1, flipX: false };
  const southEast = { frame: 0, flipX: false };
  const southWest = { frame: 0, flipX: true };
  const northWest = { frame: 3, flipX: true };
  const northEast = { frame: 3, flipX: false };
  const table = {
    down: { down: vertical, up: vertical, left: northWest, right: northEast },
    up: { down: vertical, up: vertical, left: southWest, right: southEast },
    left: { down: southEast, up: northEast, left: horizontal, right: horizontal },
    right: { down: southWest, up: northWest, left: horizontal, right: horizontal },
  } as const;
  return table[from][to];
};

/** sAnimTable_SandFootprints: la pisada según hacia dónde se mira. */
export const footprint = (facing: Direction): { readonly frame: number; readonly flipX: boolean; readonly flipY: boolean } => ({
  frame: facing === 'left' || facing === 'right' ? 1 : 0,
  flipX: facing === 'right',
  flipY: facing === 'down',
});

/** Cuánto más abajo cae el reflejo desde un puente (bridgeReflectionVerticalOffsets); null si no es un puente alto. */
export const bridgeOffset = (b: TileBehavior): number | null => (b === 'bridge_pond_low' ? 12 : b === 'bridge_pond_med' ? 28 : b === 'bridge_pond_high' ? 44 : null);

/**
 * sAffineAnim_ReflectionDistortion: el ancho del reflejo en el agua tiembla (la escala inversa va de 256 a 252, vuelve, pasa a
 * 260 y vuelve; de un fotograma a otro, 1/256).
 */
export const waterWobble = (frame: number): number => {
  const f = frame % 48;
  const ramp = (start: number): number => Math.min(4, Math.max(0, f - start + 1));
  // +4 en 4 fotogramas, 8 quieto, −4, 8 quieto, −4, 8 quieto, +4 y 8 quieto.
  return 256 / (256 - ramp(0) + ramp(12) + ramp(24) - ramp(36));
};
