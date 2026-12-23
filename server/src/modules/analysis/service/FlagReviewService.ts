import { AppError } from '../../../common/http/errors.js';
import { ExplanationRequestedEvent } from '../../../common/event/ExplanationRequestedEvent.js';
import { ExplanationSubmittedEvent } from '../../../common/event/ExplanationSubmittedEvent.js';
import { FlagDecidedEvent } from '../../../common/event/FlagDecidedEvent.js';
import type { IGroupService, ProjectRoster } from '../../project/service/GroupService.js';
import type {
  ExplanationRecord,
  FlagEventRecord,
  FlagRecord,
  FlagStatus,
  MemberIndicators,
} from '../domain/Flag.js';
import type { IFlagRepository } from '../repository/FlagRepository.js';
import type { IAnalysisEventPublisher } from './ContributionAnalysisService.js';

export type FlagDetail = {
  flag: FlagRecord;
  events: FlagEventRecord[];
  explanations: ExplanationRecord[];
};

/** ADR 0001, NFR-16: the explanation is built from the Indicators, never from a model. */
export type FlagExplanation = {
  explanation: string;
  contributionScore: number | null;
  indicators: MemberIndicators['values'];
};

export interface IFlagReviewService {
  listFlags(projectId: string, instructorId: string, status?: FlagStatus): Promise<FlagRecord[]>;
  listForStudent(studentId: string): Promise<FlagRecord[]>;
  getFlag(flagId: string, viewerId: string): Promise<FlagDetail>;
  getExplanation(flagId: string, viewerId: string): Promise<FlagExplanation>;
  confirmFlag(
    flagId: string,
    instructorId: string,
    reason: string,
    version: number,
  ): Promise<FlagRecord>;
  rejectFlag(
    flagId: string,
    instructorId: string,
    reason: string,
    version: number,
  ): Promise<FlagRecord>;
  reopenFlag(
    flagId: string,
    instructorId: string,
    reason: string,
    version: number,
  ): Promise<FlagRecord>;
  requestExplanation(
    flagId: string,
    instructorId: string,
    content: string,
    version: number,
  ): Promise<FlagRecord>;
  submitExplanation(
    flagId: string,
    studentId: string,
    content: string,
    evidenceLink?: string,
  ): Promise<ExplanationRecord>;
}

// spec/05-design.md → ContributionFlag: from status → allowed target statuses.
const ALLOWED: Record<FlagStatus, FlagStatus[]> = {
  OPEN: ['AWAITING_EXPLANATION', 'CONFIRMED', 'REJECTED'],
  AWAITING_EXPLANATION: ['CONFIRMED', 'REJECTED'],
  CONFIRMED: ['OPEN'],
  REJECTED: ['OPEN'],
  AUTO_CLOSED: [],
};

export class FlagReviewService implements IFlagReviewService {
  constructor(
    private readonly flags: IFlagRepository,
    private readonly groups: Pick<IGroupService, 'getRoster' | 'setFreeRider'>,
    private readonly events: IAnalysisEventPublisher,
  ) {}

  async listFlags(projectId: string, instructorId: string, status?: FlagStatus) {
    const roster = await this.groups.getRoster(projectId);
    if (!roster?.instructorUserIds.includes(instructorId)) {
      throw new AppError('NOT_FOUND', 'Project not found');
    }
    return this.flags.listByProject(projectId, status);
  }

  listForStudent(studentId: string) {
    return this.flags.listByUser(studentId);
  }

  async getFlag(flagId: string, viewerId: string): Promise<FlagDetail> {
    const { flag, isInstructor } = await this.load(flagId, viewerId);
    const [events, explanations] = await Promise.all([
      this.flags.listEvents(flagId),
      this.flags.listExplanations(flagId),
    ]);
    // Decision reasons are the Instructor's own notes; only the request is written to the Student.
    const visible = isInstructor
      ? events
      : events.map((e) => (e.toStatus === 'AWAITING_EXPLANATION' ? e : { ...e, reason: null }));
    return { flag, events: visible, explanations };
  }

  async getExplanation(flagId: string, viewerId: string): Promise<FlagExplanation> {
    const { flag } = await this.load(flagId, viewerId);
    const latest = await this.flags.latestIndicators(flag.memberId);
    return {
      explanation: flag.explanation,
      contributionScore: latest.score ?? flag.contributionScore,
      indicators: latest.values,
    };
  }

  async confirmFlag(flagId: string, instructorId: string, reason: string, version: number) {
    const flag = await this.decide(flagId, instructorId, 'CONFIRMED', reason, version, true);
    await this.events.publishAsync(new FlagDecidedEvent(flag.id, 'CONFIRMED', flag.userId));
    return flag;
  }

  async rejectFlag(flagId: string, instructorId: string, reason: string, version: number) {
    const flag = await this.decide(flagId, instructorId, 'REJECTED', reason, version, true);
    await this.events.publishAsync(new FlagDecidedEvent(flag.id, 'REJECTED', flag.userId));
    return flag;
  }

  reopenFlag(flagId: string, instructorId: string, reason: string, version: number) {
    return this.decide(flagId, instructorId, 'OPEN', reason, version, true);
  }

  async requestExplanation(flagId: string, instructorId: string, content: string, version: number) {
    const flag = await this.decide(
      flagId,
      instructorId,
      'AWAITING_EXPLANATION',
      content,
      version,
      false,
    );
    await this.events.publishAsync(new ExplanationRequestedEvent(flag.id, flag.userId));
    return flag;
  }

  async submitExplanation(
    flagId: string,
    studentId: string,
    content: string,
    evidenceLink?: string,
  ): Promise<ExplanationRecord> {
    const { flag, roster, isInstructor } = await this.load(flagId, studentId);
    if (isInstructor) throw new AppError('FORBIDDEN', 'Only the flagged Student may explain');
    this.assertOpen(roster);
    if (flag.status !== 'AWAITING_EXPLANATION') {
      throw new AppError('INVALID_TRANSITION', 'No explanation was requested for this flag');
    }
    const explanation = await this.flags.addExplanation(flagId, content, evidenceLink ?? null);
    await this.events.publishAsync(
      new ExplanationSubmittedEvent(
        flagId,
        flag.projectId,
        flag.studentName,
        roster.instructorUserIds,
      ),
    );
    return explanation;
  }

  // BR-29: only the Project's Instructors and the flagged Student may know the flag exists.
  private async load(flagId: string, userId: string) {
    const flag = await this.flags.findById(flagId);
    const roster = flag && (await this.groups.getRoster(flag.projectId));
    if (!flag || !roster) throw new AppError('NOT_FOUND', 'Flag not found');
    const isInstructor = roster.instructorUserIds.includes(userId);
    if (!isInstructor && flag.userId !== userId) throw new AppError('NOT_FOUND', 'Flag not found');
    return { flag, roster, isInstructor };
  }

  private assertOpen(roster: ProjectRoster): void {
    if (roster.status === 'CLOSED') {
      throw new AppError('CONFLICT', 'The Project is closed', { reason: 'PROJECT_CLOSED' });
    }
  }

  private async decide(
    flagId: string,
    instructorId: string,
    to: FlagStatus,
    reason: string,
    version: number,
    snapshot: boolean,
  ): Promise<FlagRecord> {
    const { flag, roster, isInstructor } = await this.load(flagId, instructorId);
    if (!isInstructor) throw new AppError('FORBIDDEN', 'Only a Project Instructor may do this');
    this.assertOpen(roster);
    if (flag.version !== version) throw versionConflict();
    if (!ALLOWED[flag.status].includes(to)) {
      throw new AppError('INVALID_TRANSITION', `A ${flag.status} flag cannot become ${to}`);
    }

    // Scores are read, never changed (rule #4): the snapshot records what the Instructor saw.
    const latest = await this.flags.latestIndicators(flag.memberId);
    const done = await this.flags.transition({
      flagId,
      version,
      from: flag.status,
      to,
      actorId: instructorId,
      reason,
      score: latest.score ?? flag.contributionScore,
      indicators: snapshot ? latest.values : [],
    });
    if (!done) throw versionConflict();

    // ponytail: a second write after the decision; a crash between them leaves the flag decided but unmarked.
    if (to === 'CONFIRMED') await this.groups.setFreeRider(flag.memberId, true);
    else if (flag.status === 'CONFIRMED') await this.groups.setFreeRider(flag.memberId, false);

    return (await this.flags.findById(flagId)) ?? flag;
  }
}

const versionConflict = () =>
  new AppError('VERSION_CONFLICT', 'Another Instructor decided this flag first. Reload it.');
