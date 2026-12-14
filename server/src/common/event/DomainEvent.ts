export interface DomainEvent {
  readonly type: string;
}

export type DomainEventListener<E extends DomainEvent> = (event: E) => void;
export type AsyncDomainEventListener<E extends DomainEvent> = (event: E) => Promise<void>;
