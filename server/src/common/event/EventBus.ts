import { EventEmitter } from 'node:events';
import type { DomainEvent, DomainEventListener } from './DomainEvent.js';

export class EventBus {
  private readonly emitter = new EventEmitter();

  publish<E extends DomainEvent>(event: E): void {
    this.emitter.emit(event.type, event);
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
}
