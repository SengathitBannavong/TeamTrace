export type DomainEvent = {
  type: string;
  [key: string]: unknown;
};

export type DomainEventHandler<T extends DomainEvent = DomainEvent> = (
  event: T,
) => Promise<void> | void;

export class EventBus {
  private readonly handlers = new Map<string, DomainEventHandler[]>();

  subscribe<T extends DomainEvent>(eventType: string, handler: DomainEventHandler<T>): void {
    const list = this.handlers.get(eventType) ?? [];
    list.push(handler as DomainEventHandler);
    this.handlers.set(eventType, list);
  }

  async publish(event: DomainEvent): Promise<void> {
    const list = this.handlers.get(event.type) ?? [];
    for (const handler of list) {
      await handler(event);
    }
  }
}
