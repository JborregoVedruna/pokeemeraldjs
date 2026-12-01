import type { DomainEvent, DomainEventOf, DomainEventType } from '../../../domain/events/DomainEvent';

export type Unsubscribe = () => void;
export type EventListener<E extends DomainEvent = DomainEvent> = (event: E) => void;

/** Driven port: difunde eventos de dominio hacia Phaser y la UI de Astro. */
export interface IEventPublisherPort {
  publish(event: DomainEvent): void;
  publishAll(events: readonly DomainEvent[]): void;
  subscribe<T extends DomainEventType>(type: T, listener: EventListener<DomainEventOf<T>>): Unsubscribe;
  subscribeAll(listener: EventListener): Unsubscribe;
}
