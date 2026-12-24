import type { AstroIntegration } from 'astro';
import type { ViteDevServer } from 'vite';

export declare const ENGINE_PUBLIC: string;
export declare const CATALOG: string[];
export declare const checkGame: (game: string) => void;
export declare const layeredFile: (game: string, path: string, engine?: string) => string | null;
export interface Game { path: string; dir: string; devOnly?: boolean }
export declare const serveGames: (server: ViteDevServer, games: Game[]) => void;
export declare const gameFiles: (games: Game[]) => AstroIntegration;
