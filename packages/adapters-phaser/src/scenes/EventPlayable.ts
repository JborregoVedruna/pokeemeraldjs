import type { DomainEvent } from '@pokejs/core';

/** Escena capaz de reproducir eventos de dominio como animaciones. */
export interface EventPlayable {
  playEvent(event: DomainEvent): Promise<void>;
}

export const isEventPlayable = (value: unknown): value is EventPlayable =>
  typeof value === 'object' && value !== null && typeof (value as Partial<EventPlayable>).playEvent === 'function';
