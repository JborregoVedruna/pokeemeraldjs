import type { AstroIntegration } from 'astro';

export declare const ENGINE_PUBLIC: string;
export declare const CATALOG: string[];
export declare const checkGame: (game: string) => void;
export declare const layeredFile: (game: string, path: string, engine?: string) => string | null;
export declare const gameFiles: (games: { path: string; dir: string; devOnly?: boolean }[]) => AstroIntegration;
