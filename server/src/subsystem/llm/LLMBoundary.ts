import type { ILLMBoundary } from './LLMSubsystemController.js';
import { LLMUnavailableException } from './ILLMService.js';

// The only file that talks to the provider: any OpenAI-compatible Chat Completions endpoint (ADR 0006).
export class LLMBoundary implements ILLMBoundary {
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string,
    private readonly model: string,
    private readonly timeoutMs: number,
  ) {}

  async complete(system: string, user: string): Promise<string> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      throw new LLMUnavailableException(
        'LLM request failed or timed out',
        { cause: error },
        timedOut ? 'TIMEOUT' : 'OTHER',
      );
    }
    // Quota (429), auth and 5xx all mean "no suggestion now".
    if (!res.ok) {
      throw new LLMUnavailableException(
        `LLM answered HTTP ${res.status}`,
        {},
        res.status === 429 ? 'QUOTA' : 'OTHER',
      );
    }

    try {
      const body = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
      const content = body.choices?.[0]?.message?.content;
      if (typeof content === 'string') return content;
    } catch {
      // fall through
    }
    throw new LLMUnavailableException('LLM answered an unreadable body');
  }
}
