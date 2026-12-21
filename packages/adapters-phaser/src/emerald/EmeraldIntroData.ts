/**
 * Comienzo de Pokémon Esmeralda (data/intro.json, lo genera el pipeline): copyright, pantalla de título,
 * menú principal, presentación de Birch, la mochila de elegir inicial y el camión de la mudanza. Las rutas
 * son de assets/. Es solo presentación: core no la conoce; `emeraldGame` la traduce a lo que pide el motor.
 */
export interface EmeraldIntroData {
  readonly copyright: string;
  /** Intro de RHH tras el copyright (expansion_intro.c, EXPANSION_INTRO). */
  readonly expansionIntro?: {
    readonly poweredBy: string;
    readonly credits: string;
    readonly dizzy: string;
    readonly porygon: string;
    readonly porygonShiny: string;
    readonly sounds: { readonly hop: string; readonly slap: string };
    /** El grito del choque (especie y volumen). */
    readonly cry?: { readonly species: string; readonly volume: number };
  };
  readonly title: {
    readonly rayquaza: string;
    /** Píxeles de las marcas de Rayquaza en blanco (se tintan con el color que late). */
    readonly markings: string;
    readonly clouds: string;
    readonly logo: string;
    readonly version: string;
    readonly pressStart: string;
    readonly copyright: string;
    readonly music: string;
  };
  readonly mainMenu: { readonly background: readonly [number, number, number]; readonly window: readonly [number, number, number] };
  readonly birch: {
    readonly background: string;
    readonly platform: string;
    readonly birch: string;
    readonly players: { readonly male: string; readonly female: string };
    /** Especie que enseña el profesor (SPECIES_*). */
    readonly lotad: string;
    readonly music: string;
    readonly texts: Readonly<Record<'welcome' | 'thisIsAPokemon' | 'mainSpeech' | 'andYouAre' | 'boyOrGirl' | 'whatsYourName' | 'soItsPlayer' | 'yourePlayer' | 'areYouReady', string>>;
    readonly presetNames: { readonly male: readonly string[]; readonly female: readonly string[] };
  };
  /** Película de introducción (intro.c): imágenes (fondos y hojas de una columna), tiempos y destellos. */
  readonly movie?: {
    readonly music: { readonly intro: string; readonly battle: string };
    readonly sounds: { readonly blast: string };
    readonly images: Readonly<Record<string, string>>;
    readonly frames: Readonly<Record<string, { readonly width: number; readonly height: number }>>;
    /** TIMER_* de intro.c (fotogramas desde el comienzo de la escena). */
    readonly timers: Readonly<Record<string, number>>;
    readonly sparkleCoords: readonly (readonly [number, number])[];
  };
  /** Elección del inicial (la mochila de Birch). Coordenadas en píxeles salvo labelCoords (casillas). */
  readonly starter?: {
    readonly background: string;
    /** 32×128: bola quieta, inclinada a la derecha, a la izquierda y la mano. */
    readonly balls: string;
    readonly circle: string;
    readonly texts: { readonly inTrouble: string; readonly confirm: string };
    readonly ballCoords: readonly (readonly [number, number])[];
    readonly cursorCoords: readonly (readonly [number, number])[];
    readonly labelCoords: readonly (readonly [number, number])[];
    readonly monPosition: readonly [number, number];
  };
  readonly truck: {
    readonly map: string;
    readonly sounds: Readonly<Record<'move' | 'stop' | 'unload' | 'door', string>>;
    /** Local ids de las cajas que botan. */
    readonly boxes: readonly number[];
    readonly door: { readonly x: number; readonly ys: readonly number[]; readonly closed: readonly number[]; readonly open: readonly number[] };
  };
}
