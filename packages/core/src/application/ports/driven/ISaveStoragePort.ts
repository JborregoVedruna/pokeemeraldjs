import type { PlayerStateData } from '../../../domain/player/PlayerState';

export const SAVE_FORMAT_VERSION = 1;

export interface SaveData {
  readonly version: number;
  readonly savedAt: string;
  readonly player: PlayerStateData;
}

export interface SaveSlotSummary {
  readonly slot: string;
  readonly savedAt: string;
  readonly playerName: string;
  readonly playTimeMs: number;
  readonly badges: number;
  readonly mapId: string;
  /** Para el menú principal: color del texto y POKéDEX (capturados; null sin POKéDEX). */
  readonly gender?: 'male' | 'female';
  readonly pokedex?: number | null;
}

/** Driven port de persistencia (LocalStorage / IndexedDB en el navegador, memoria en tests). */
export interface ISaveStoragePort {
  save(slot: string, data: SaveData): Promise<void>;
  load(slot: string): Promise<SaveData | null>;
  list(): Promise<readonly SaveSlotSummary[]>;
  delete(slot: string): Promise<void>;
}
