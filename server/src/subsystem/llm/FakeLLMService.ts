import type { ILLMService, PointSuggestion } from './ILLMService.js';

// Deterministic by text length so tests and seed data do not need a key.
export class FakeLLMService implements ILLMService {
  async suggestPoints(title: string, description: string): Promise<PointSuggestion> {
    const length = title.length + description.length;
    if (length > 600) {
      return {
        points: null,
        overFive: true,
        reason: 'Công việc quá lớn cho một Task.',
        splitParts: ['Phần giao diện', 'Phần API', 'Phần kiểm thử'],
      };
    }
    const points = length <= 40 ? 1 : length <= 120 ? 2 : length <= 300 ? 3 : 5;
    return { points, overFive: false, reason: 'Ước lượng theo độ dài mô tả.', splitParts: [] };
  }
}
