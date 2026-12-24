import type { DomainEvent, DomainEventOf, DomainEventType } from '../../domain/events/DomainEvent';
import type { EventListener, IEventPublisherPort, Unsubscribe } from '../../application/ports/driven/IEventPublisherPort';

/** Bus de eventos síncrono en memoria (sin dependencias de plataforma). */
export class InMemoryEventPublisher implements IEventPublisherPort {
  private readonly byType = new Map<DomainEventType, Set<EventListener>>();
  private readonly wildcard = new Set<EventListener>();

  /** onError permite al adaptador decidir cómo registrar fallos (el núcleo no conoce console). */
  constructor(private readonly onError: (event: DomainEvent, error: unknown) => void = () => {}) {}

  /** Avisa de un suceso a los que escuchan esa clase y a los que escuchan todas. */
  publish(event: DomainEvent): void {
    for (const l of this.byType.get(event.type) ?? []) this.safeCall(l, event);
    for (const l of this.wildcard) this.safeCall(l, event);
  }

  /** Avisa de varios sucesos, en orden. */
  publishAll(events: readonly DomainEvent[]): void {
    for (const e of events) this.publish(e);
  }

  /** Escucha una clase de suceso. Devuelve cómo dejar de hacerlo. */
  subscribe<T extends DomainEventType>(type: T, listener: EventListener<DomainEventOf<T>>): Unsubscribe {
    const set = this.byType.get(type) ?? new Set<EventListener>();
    const wrapped = listener as EventListener;
    set.add(wrapped);
    this.byType.set(type, set);
    return () => set.delete(wrapped);
  }

  /** Escucha todos los sucesos. Devuelve cómo dejar de hacerlo. */
  subscribeAll(listener: EventListener): Unsubscribe {
    this.wildcard.add(listener);
    return () => this.wildcard.delete(listener);
  }

  /** Llama a quien escucha sin que un fallo suyo pare a los demás. */
  private safeCall(listener: EventListener, event: DomainEvent): void {
    try {
      listener(event);
    } catch (error: unknown) {
      // Un suscriptor defectuoso no debe romper el resto ni el dominio.
      this.onError(event, error);
    }
  }
}
