/** Un hueco del tileset que se mueve solo: con qué contador va (0 el del juego de casillas primario, 1 el del secundario) y [hueco, fotogramas, hueco, fotogramas…], una y otra vez. */
export interface TileAnimation { readonly slot: number; readonly clock: 0 | 1; readonly frames: readonly number[] }

/** Los huecos que cambian por pasos cuando lo pide un script: cuánto dura cada paso y qué enseña cada uno en cada paso (el último, al acabar). */
export interface TileCycle { readonly steps: readonly number[]; readonly slots: readonly { readonly slot: number; readonly frames: readonly number[] }[] }

/** Lo que se mueve en un tileset: el fichero que hay junto a su imagen (lo escribe el pipeline). */
export interface TilesetMotion { readonly animations: readonly TileAnimation[]; readonly cycles?: Readonly<Record<string, TileCycle>> }

/** De un tileset de Phaser, lo que hace falta: en qué sitio de la imagen está cada hueco. */
export interface MovableTileset { texCoordinates: object[] }

/** Cómo va un ciclo: avanza, espera, o se queda con su último dibujo. */
export type CycleState = 'run' | 'wait' | 'settle';

/** Un segundo son 60 fotogramas, como en la consola. */
const FRAME_MS = 1000 / 60;

/** Una casilla que se mueve, lista para saber qué enseña en cada momento. */
interface Track { readonly slot: number; readonly clock: 0 | 1; readonly total: number; readonly frames: readonly number[]; shown: number }

/** Un tileset en pantalla, con los sitios de sus huecos sin mover. */
interface Target { readonly tileset: MovableTileset; readonly home: readonly object[]; readonly tracks: readonly Track[]; readonly motion: TilesetMotion }

/** El ciclo en marcha y de qué mapa es. */
interface Cycle { readonly name: string; readonly map: string; readonly state: () => CycleState; step: number; left: number; readonly started: boolean }

/** Qué hueco toca en ese fotograma. */
export const slotAt = (frames: readonly number[], frame: number): number => {
  let left = frame;
  for (let i = 0; i < frames.length; i += 2) {
    left -= frames[i + 1] ?? 0;
    if (left < 0) return frames[i] ?? 0;
  }
  return frames[0] ?? 0;
};

/**
 * Las casillas del mapa que se mueven (tileset_anims.c): el mar, las flores, las cascadas, las banderas… No cambia las casillas del
 * mapa, sino en qué sitio de la imagen está el dibujo de cada una: así cuesta lo mismo en un mapa grande que en uno pequeño, y vale también
 * para las que pone un script. Lleva dos contadores, como el original: el del juego de casillas primario sigue al pasar andando a otro mapa.
 */
export class TileAnimator {
  private targets: Target[] = [];
  private readonly clocks: [number, number] = [0, 0];
  private pending = 0;
  private cycle: Cycle | null = null;
  private map = '';

  /** Empieza de cero: se ha entrado en ese mapa. Al pasar andando (InitSecondaryTilesetAnimation), solo el contador del secundario. */
  restart(map: string, walked = false): void {
    this.targets = [];
    this.map = map;
    // El script del mapa puede haberlo pedido antes de que se dibuje.
    if (this.cycle?.map !== map) this.cycle = null;
    this.clocks[1] = 0;
    if (!walked) this.clocks[0] = 0;
  }

  /** Mueve también este tileset, que ya está en pantalla. */
  attach(tileset: MovableTileset, motion: TilesetMotion): void {
    const target: Target = {
      tileset, motion, home: [...tileset.texCoordinates],
      tracks: motion.animations.map((a) => ({ ...a, total: a.frames.reduce((sum, n, i) => sum + (i % 2 === 1 ? n : 0), 0), shown: a.slot })),
    };
    this.targets.push(target);
    this.show(target);
    if (this.cycle?.started) this.showStep(this.cycle.step);
  }

  /**
   * Pone en marcha un ciclo del tileset de ese mapa (las luces de la Liga): `state` dice en cada fotograma si avanza, espera o se queda con su último dibujo.
   * Si al empezar ya no tiene que correr (`fresh` a falso), la casilla sigue con su dibujo de siempre hasta que se quede con el último.
   */
  play(name: string, map: string, state: () => CycleState, fresh: boolean): void {
    this.cycle = { name, map, state, step: 0, left: 0, started: fresh };
    if (fresh && map === this.map) this.showStep(0);
  }

  /** Pasa el tiempo. */
  update(delta: number): void {
    this.pending += delta;
    while (this.pending >= FRAME_MS) {
      this.pending -= FRAME_MS;
      this.clocks[0]++;
      this.clocks[1]++;
      this.advanceCycle();
    }
    for (const target of this.targets) this.show(target);
  }

  /** Enseña lo que toca en este momento. */
  private show(target: Target): void {
    for (const track of target.tracks) {
      const slot = slotAt(track.frames, this.clocks[track.clock] % track.total);
      if (slot === track.shown) continue;
      track.shown = slot;
      this.move(target, track.slot, slot);
    }
  }

  /** Un fotograma del ciclo. */
  private advanceCycle(): void {
    const { cycle } = this;
    if (cycle?.map !== this.map) return;
    const state = cycle.state();
    const steps = this.targets.map((t) => t.motion.cycles?.[cycle.name]).find((c) => c)?.steps ?? [];
    if (state === 'settle') {
      this.showStep(steps.length);
      this.cycle = null;
      return;
    }
    if (state === 'wait' || !cycle.started) return;
    if (cycle.left === 0) cycle.left = steps[cycle.step] ?? 1;
    cycle.left--;
    if (cycle.left > 0) return;
    cycle.step = (cycle.step + 1) % Math.max(1, steps.length);
    this.showStep(cycle.step);
  }

  /** Pone el dibujo de ese paso en todos los huecos del ciclo. */
  private showStep(step: number): void {
    for (const target of this.targets) {
      for (const { slot, frames } of target.motion.cycles?.[this.cycle?.name ?? '']?.slots ?? []) this.move(target, slot, frames[step] ?? slot);
    }
  }

  /** El hueco `slot` enseña el dibujo del hueco `from`. */
  private move(target: Target, slot: number, from: number): void {
    const place = target.home[from];
    if (place) target.tileset.texCoordinates[slot] = place;
  }
}
