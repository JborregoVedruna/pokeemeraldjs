import type { Direction } from './Direction';
import { directionToHiddenItem, type HiddenItemDistance } from './HiddenItems';

/** Cómo se mueve la antena: cuanto más cerca, más deprisa (ORASD_WIGGLE_*). */
export type DowsingState = 'none' | 'slow' | 'normal' | 'fast' | 'faster';

/** Lo fuerte que suena el Buscaobjetos según lo cerca que está el objeto. */
const byDistance = (distance: number, straight: boolean): DowsingState =>
  distance === 1 && straight ? 'faster' : distance <= 2 ? 'fast' : distance <= 4 ? 'normal' : distance <= 7 ? 'slow' : 'none';

/**
 * UpdateDowseState (oras_dowse.c): solo se mueve si el jugador mira hacia el objeto escondido más cercano; si está en
 * diagonal justa, vale mirar hacia cualquiera de los dos lados.
 */
export const dowsingState = (found: HiddenItemDistance | null, facing: Direction): DowsingState => {
  if (!found || (found.dx === 0 && found.dy === 0)) return 'none';
  const { dx, dy } = found;
  const toItem = directionToHiddenItem(found);
  const diagonal = Math.abs(dx) === Math.abs(dy) && (facing === 'right' ? dx > 0 : facing === 'left' && dx < 0);
  if (toItem !== facing && !diagonal) return 'none';
  const distance = Math.abs(facing === 'up' || facing === 'down' ? dy : dx);
  return byDistance(distance, dx === 0 || dy === 0);
};

/** El sonido al cambiar de ritmo (PlayDowseSound). */
export const DOWSING_SOUNDS: Readonly<Record<DowsingState, string | null>> = {
  none: null, slow: 'se_contest_icon_clear', normal: 'se_pin', fast: 'se_success', faster: 'se_itemfinder',
};
