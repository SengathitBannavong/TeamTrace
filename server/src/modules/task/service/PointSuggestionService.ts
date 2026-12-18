import { AppError } from '../../../common/http/errors.js';
import type { ILLMService, PointSuggestion } from '../../../subsystem/llm/ILLMService.js';
import type { IGroupService } from '../../project/service/GroupService.js';

export type PointSuggestionResult =
  { suggestion: PointSuggestion } | { suggestion: null; message: string };

export interface IPointSuggestionService {
  suggest(
    groupId: string,
    actorId: string,
    input: { title: string; description: string },
  ): Promise<PointSuggestionResult>;
}

export const NO_SUGGESTION = 'Không thể gợi ý lúc này, vui lòng tự chọn điểm.';
const LIMIT = 10;
const WINDOW_MS = 60_000;

// UC28: suggestions are for reference only and are never stored (BR-28).
export class PointSuggestionService implements IPointSuggestionService {
  // ponytail: per-process; with several server instances the limit is per instance. Move to the DB if that matters.
  private readonly calls = new Map<string, number[]>();

  constructor(
    private readonly llm: ILLMService,
    private readonly groups: Pick<IGroupService, 'getGroupAccess'>,
    private readonly now: () => number = Date.now,
  ) {}

  async suggest(
    groupId: string,
    actorId: string,
    input: { title: string; description: string },
  ): Promise<PointSuggestionResult> {
    const access = await this.groups.getGroupAccess(groupId, actorId);
    if (!access) throw new AppError('NOT_FOUND', 'Group not found');
    if (access.role !== 'LEADER') {
      throw new AppError('FORBIDDEN', 'You do not have access to this resource');
    }
    if (access.projectStatus === 'CLOSED') {
      throw new AppError('CONFLICT', 'The Project is closed', { reason: 'PROJECT_CLOSED' });
    }
    this.checkRate(actorId);

    try {
      return { suggestion: await this.llm.suggestPoints(input.title, input.description) };
    } catch {
      // Any LLM failure: the form keeps working without a suggestion.
      return { suggestion: null, message: NO_SUGGESTION };
    }
  }

  private checkRate(userId: string): void {
    const now = this.now();
    const recent = (this.calls.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= LIMIT) {
      this.calls.set(userId, recent);
      throw new AppError('RATE_LIMITED', 'Too many suggestions, try again in a minute');
    }
    this.calls.set(userId, [...recent, now]);
  }
}
