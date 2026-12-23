export type SuggestedPoints = 1 | 2 | 3 | 5;

// overFive: the estimate is above 5, so `points` is null and `splitParts` lists independent Tasks.
export type PointSuggestion = {
  points: SuggestedPoints | null;
  overFive: boolean;
  reason: string;
  splitParts: string[];
};

export interface ILLMService {
  suggestPoints(title: string, description: string): Promise<PointSuggestion>;
}

// Timeout, quota, network error or 5xx.
export class LLMUnavailableException extends Error {
  constructor(
    message: string,
    options?: { cause?: unknown },
    readonly problem: 'TIMEOUT' | 'QUOTA' | 'OTHER' = 'OTHER',
  ) {
    super(message, options);
    this.name = 'LLMUnavailableException';
  }
}

// The answer was not the JSON shape we asked for.
export class InvalidSuggestionException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidSuggestionException';
  }
}
