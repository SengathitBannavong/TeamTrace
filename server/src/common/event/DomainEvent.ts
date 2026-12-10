export interface DomainEvent {
  readonly type: string;
}

export type DomainEventListener<E extends DomainEvent> = (event: E) => void;
