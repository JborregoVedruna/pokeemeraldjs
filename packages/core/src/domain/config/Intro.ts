/**
 * Comienzo del juego (data/intro.json): copyright, pantalla de título, menú principal,
 * presentación del profesor y el camión de la mudanza. Las rutas son de assets/.
 */
export interface IntroData {
  readonly copyright: string;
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
  readonly truck: {
    readonly map: string;
    readonly sounds: Readonly<Record<'move' | 'stop' | 'unload' | 'door', string>>;
    /** Local ids de las cajas que botan. */
    readonly boxes: readonly number[];
    readonly door: { readonly x: number; readonly ys: readonly number[]; readonly closed: readonly number[]; readonly open: readonly number[] };
  };
}
