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

  it('runs async listeners for publish without waiting, logging their errors (#173)', async () => {
    const bus = new EventBus();
    const received: string[] = [];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    bus.subscribeAsync<TestEvent>('test.event', async () => {
      throw new Error('async failure');
    });
    bus.subscribeAsync<TestEvent>('test.event', async (event) => {
      received.push(event.value);
    });

    bus.publish<TestEvent>({ type: 'test.event', value: 'synced' });
    expect(received).toEqual([]);
    await new Promise((resolve) => setImmediate(resolve));

    expect(received).toEqual(['synced']);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it('calls each async listener once for publishAsync', async () => {
    const bus = new EventBus();
    let calls = 0;
    bus.subscribeAsync<TestEvent>('test.event', async () => {
      calls += 1;
    });
    await bus.publishAsync<TestEvent>({ type: 'test.event', value: 'x' });
    await new Promise((resolve) => setImmediate(resolve));
    expect(calls).toBe(1);
  });
});
