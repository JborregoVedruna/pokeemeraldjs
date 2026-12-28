/** Comienzo de Pokémon Rojo Fuego (data/firered.json, lo genera el pipeline con `--version=firered`). Las rutas son de assets/. */
export interface FireRedData {
  readonly mainMenuBackground: readonly [number, number, number];
  readonly oak: {
    /** Las tres páginas de la guía de los botones y el fondo de la del aventurero. */
    readonly guide: readonly string[];
    readonly intro: string;
    readonly background: string;
    /** El color de la barra de arriba (y hacia el que se funden las páginas). */
    readonly bar: readonly [number, number, number];
    readonly pics: Readonly<Record<'male' | 'female' | 'rival' | 'oak', string>>;
    readonly platform: string;
    readonly pikachu: { readonly body: string; readonly ears: string; readonly eyes: string };
    readonly species: string;
    /** Los textos de los nombres propuestos (gNameChoice_*). */
    readonly names: Readonly<Record<'male' | 'female' | 'rival', readonly string[]>>;
    readonly music: Readonly<Record<'guide' | 'intro' | 'exit' | 'speech', string>>;
  };
  /** Los cuadros que se enseñan al mirarlos (los fósiles del museo). */
  readonly exhibits?: Readonly<Record<string, string>>;
  readonly start: { readonly mapId: string; readonly x: number; readonly y: number; readonly facing: 'up' | 'down' | 'left' | 'right' };
}
