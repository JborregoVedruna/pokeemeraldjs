import type { StarterScreenData, Storyboard } from '@pokejs/pokeengine';

/** Comienzo de Pokémon HeartGold (data/heartgold.json, lo genera el pipeline con `npm run data:extract:heartgold`). Las rutas son de assets/. */
export interface HeartGoldData {
  readonly title: {
    readonly logo: string;
    /** El resplandor del fondo. */
    readonly glow: string;
    /** El Pokémon de la portada, por su dibujo de frente. */
    readonly mon: string;
    readonly music: string;
    readonly texts: { readonly version: string; readonly pressStart: string };
  };
  readonly mainMenuBackground: readonly [number, number, number];
  /** La película de antes de la portada; sin ella, se empieza por la portada. */
  readonly movie?: Storyboard;
  /** La bienvenida del profesor Oak. */
  readonly oak: {
    readonly music: string;
    readonly background: string;
    readonly platform: string;
    readonly portrait: string;
    readonly species: string;
    readonly characters: Readonly<Record<'male' | 'female', string>>;
    readonly names: Readonly<Record<'male' | 'female', readonly string[]>>;
    readonly texts: Readonly<Record<'welcome' | 'thisIsAPokemon' | 'mainSpeech' | 'andYouAre' | 'chooseCharacter' | 'whatsYourName' | 'soItsPlayer' | 'yourePlayer' | 'areYouReady', string>>;
  };
  /** La mesa del profesor Elm con las tres Poké Balls. */
  readonly starter: StarterScreenData;
  readonly start: { readonly mapId: string; readonly x: number; readonly y: number; readonly facing: 'up' | 'down' | 'left' | 'right' };
}
