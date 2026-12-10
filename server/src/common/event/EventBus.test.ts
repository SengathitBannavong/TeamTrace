import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from './EventBus.js';

type TestEvent = { type: 'test.event'; value: string };

describe('EventBus', () => {
  afterEach(() => vi.restoreAllMocks());

  it('publishes synchronously and continues after a listener throws', () => {
    const bus = new EventBus();
    const received: string[] = [];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    bus.subscribe<TestEvent>('test.event', () => {
      throw new Error('listener failure');
    });
    bus.subscribe<TestEvent>('test.event', (event) => received.push(event.value));

    bus.publish<TestEvent>({ type: 'test.event', value: 'published' });

    expect(received).toEqual(['published']);
    expect(console.error).toHaveBeenCalledOnce();
  });
});
