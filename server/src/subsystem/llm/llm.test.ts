import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvalidSuggestionException, LLMUnavailableException } from './ILLMService.js';
import { LLMBoundary } from './LLMBoundary.js';
import { LLMSubsystem } from './LLMSubsystem.js';
import { LLMSubsystemController, parseSuggestion } from './LLMSubsystemController.js';

describe('parseSuggestion', () => {
  it('accepts points 1, 2, 3, 5', () => {
    for (const points of [1, 2, 3, 5]) {
      const s = parseSuggestion(JSON.stringify({ points, overFive: false, reason: 'Vừa sức' }));
      expect(s).toEqual({ points, overFive: false, reason: 'Vừa sức', splitParts: [] });
    }
  });

  it('accepts overFive with a split list', () => {
    const raw = JSON.stringify({
      points: null,
      overFive: true,
      reason: 'Lớn',
      splitParts: ['A', 'B'],
    });
    expect(parseSuggestion(raw)).toEqual({
      points: null,
      overFive: true,
      reason: 'Lớn',
      splitParts: ['A', 'B'],
    });
  });

  it.each([
    ['not JSON', 'hello'],
    ['points 4', JSON.stringify({ points: 4, overFive: false, reason: 'x' })],
    ['too vague', JSON.stringify({ points: null, overFive: false, reason: 'x', splitParts: [] })],
    ['no reason', JSON.stringify({ points: 2, overFive: false })],
    ['long reason', JSON.stringify({ points: 2, overFive: false, reason: 'x'.repeat(301) })],
    ['overFive with one part', JSON.stringify({ overFive: true, reason: 'x', splitParts: ['A'] })],
    ['null', 'null'],
  ])('rejects %s', (_name, raw) => {
    expect(() => parseSuggestion(raw)).toThrow(InvalidSuggestionException);
  });
});

describe('LLMSubsystem', () => {
  it('maps an unexpected error to LLMUnavailableException', async () => {
    const subsystem = new LLMSubsystem(
      new LLMSubsystemController({
        complete: async () => {
          throw new TypeError('boom');
        },
      }),
    );
    await expect(subsystem.suggestPoints('a', 'b')).rejects.toThrow(LLMUnavailableException);
  });

  it('sends only title and description', async () => {
    const complete = vi.fn(
      async (_system: string, _user: string) => '{"points":2,"overFive":false,"reason":"ok"}',
    );
    await new LLMSubsystem(new LLMSubsystemController({ complete })).suggestPoints('T', 'D');
    expect(complete.mock.calls[0][1]).toBe('Title: T\nDescription: D');
  });
});

describe('LLMBoundary', () => {
  afterEach(() => vi.unstubAllGlobals());
  const boundary = () => new LLMBoundary('k', 'https://llm.test/v1/', 'm', 1000);

  it('posts to /chat/completions and returns the message content', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ choices: [{ message: { content: '{"a":1}' } }] }),
    );
    vi.stubGlobal('fetch', fetchMock);

    expect(await boundary().complete('s', 'u')).toBe('{"a":1}');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://llm.test/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer k');
    expect(JSON.parse(init.body as string)).toMatchObject({
      model: 'm',
      response_format: { type: 'json_object' },
    });
  });

  it.each([
    [429, 'QUOTA'],
    [500, 'OTHER'],
    [503, 'OTHER'],
  ])('HTTP %i is unavailable: %s', async (status, problem) => {
    vi.stubGlobal('fetch', async () => new Response('', { status }));
    const failure = expect(boundary().complete('s', 'u')).rejects;
    await failure.toMatchObject({ name: 'LLMUnavailableException', problem });
  });

  it('a timeout is unavailable', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new DOMException('timed out', 'TimeoutError');
    });
    await expect(boundary().complete('s', 'u')).rejects.toMatchObject({ problem: 'TIMEOUT' });
  });
});
