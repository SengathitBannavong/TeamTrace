import {
  InvalidSuggestionException,
  LLMUnavailableException,
  type ILLMService,
  type PointSuggestion,
} from './ILLMService.js';
import type { LLMSubsystemController } from './LLMSubsystemController.js';

export class LLMSubsystem implements ILLMService {
  constructor(private readonly controller: LLMSubsystemController) {}

  async suggestPoints(title: string, description: string): Promise<PointSuggestion> {
    try {
      return await this.controller.suggest(title, description);
    } catch (error) {
      if (error instanceof LLMUnavailableException || error instanceof InvalidSuggestionException) {
        throw error;
      }
      throw new LLMUnavailableException('LLM call failed', { cause: error });
    }
  }
}
