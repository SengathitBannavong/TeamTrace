import { EventEmitter } from 'node:events';
import type { AsyncDomainEventListener, DomainEvent, DomainEventListener } from './DomainEvent.js';

export class EventBus {
  private readonly emitter = new EventEmitter();
  private readonly asyncListeners = new Map<string, AsyncDomainEventListener<DomainEvent>[]>();

  // Async listeners still run, without waiting: a caller using publish must not miss them (#173).
  publish<E extends DomainEvent>(event: E): void {
    this.emitter.emit(event.type, event);
    for (const listener of this.asyncListeners.get(event.type) ?? []) {
      void Promise.resolve()
        .then(() => listener(event))
        .catch((error: unknown) => console.error(error));
    }
  }

  async publishAsync<E extends DomainEvent>(event: E): Promise<void> {
    this.emitter.emit(event.type, event);
    // The change is already saved: a failing listener must not turn it into an error the caller retries.
    for (const listener of this.asyncListeners.get(event.type) ?? []) {
      try {
        await listener(event);
      } catch (error) {
        console.error(error);
      }
    }
  }

  subscribe<E extends DomainEvent>(type: E['type'], listener: DomainEventListener<E>): void {
    this.emitter.on(type, (event: E) => {
      try {
        listener(event);
      } catch (error) {
        console.error(error);
      }
    });
  }

  subscribeAsync<E extends DomainEvent>(
    type: E['type'],
    listener: AsyncDomainEventListener<E>,
  ): void {
    const listeners = this.asyncListeners.get(type) ?? [];
    listeners.push(listener as AsyncDomainEventListener<DomainEvent>);
    this.asyncListeners.set(type, listeners);
  }
}
