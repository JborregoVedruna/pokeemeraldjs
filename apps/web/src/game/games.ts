/** Un juego de los que se pueden elegir en la portada de la web. */
export interface WebGame {
  /** Cómo se pide en la dirección: ?game=<id>. */
  readonly id: 'emerald' | 'firered' | 'heartgold';
  /** Dónde están sus ficheros, desde la raíz de la web. */
  readonly path: string;
  /** El Pokémon de su tarjeta (carpeta de `assets/pokemon`). */
  readonly cover: string;
  /** El color de su tarjeta. */
  readonly color: string;
}

/** Los juegos de la portada, en su orden. Para añadir uno, se pone aquí, sus textos en `web-en.json` y su carga en `bootstrap.ts`. */
export const GAMES: readonly WebGame[] = [
  { id: 'emerald', path: '', cover: 'rayquaza', color: '#1f9d63' },
  { id: 'firered', path: 'firered/', cover: 'charizard', color: '#d9482b' },
  { id: 'heartgold', path: 'heartgold/', cover: 'ho_oh', color: '#c9962b' },
];

/** La dirección (solo la parte de la pregunta) con la que se abre un juego. */
export const gameLink = (id: WebGame['id']): string => `?game=${id}`;

/**
 * Qué juego pide la dirección; null si hay que elegirlo en la portada. En desarrollo, una partida de pruebas o unas funciones opcionales
 * sin decir el juego son de Esmeralda, como siempre.
 */
export const requestedGame = (search: string, devMode: boolean): WebGame | null => {
  const params = new URLSearchParams(search);
  const game = GAMES.find((g) => g.id === params.get('game'));
  if (game) return game;
  return devMode && !params.has('game') && (params.has('save') || params.has('features')) ? GAMES[0]! : null;
};
