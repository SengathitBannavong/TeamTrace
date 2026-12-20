import type { EventBus } from '../../../common/event/EventBus.js';
import {
  EmailClaimDecidedEvent,
  EmailClaimedEvent,
} from '../../../common/event/EmailClaimEvents.js';
import { AppError } from '../../../common/http/errors.js';
import type { GroupAccess, IGroupService } from '../../project/service/GroupService.js';
import {
  EmailAlreadyAssignedError,
  type EmailClaim,
  type UnattributedEmail,
} from '../domain/EmailClaim.js';
import type { IEmailClaimRepository } from '../repository/EmailClaimRepository.js';

/** `canDecide`: the caller may approve or reject this claim (BR-12). */
export type EmailClaimView = EmailClaim & { canDecide: boolean };

export interface IGitClaimService {
  listUnattributed(groupId: string, userId: string): Promise<UnattributedEmail[]>;
  claimEmail(groupId: string, userId: string, email: string): Promise<EmailClaim>;
  /** The Group Leader and Instructors see every claim of the Group, a member only their own. */
  listClaims(groupId: string, userId: string): Promise<EmailClaimView[]>;
  approveClaim(claimId: string, userId: string): Promise<EmailClaim>;
  rejectClaim(claimId: string, userId: string): Promise<EmailClaim>;
}

const conflict = (message: string, reason: string) => new AppError('CONFLICT', message, { reason });
const forbidden = () => new AppError('FORBIDDEN', 'You do not have access to this resource');
const emailTaken = () =>
  conflict('This email is already assigned to another Student', 'EMAIL_ALREADY_ASSIGNED');

export class GitClaimService implements IGitClaimService {
  constructor(
    private readonly claims: IEmailClaimRepository,
    private readonly groups: Pick<
      IGroupService,
      'getGroupAccess' | 'listActiveMembers' | 'getRoster'
    >,
    private readonly events: Pick<EventBus, 'publishAsync'>,
  ) {}

  async listUnattributed(groupId: string, userId: string): Promise<UnattributedEmail[]> {
    await this.access(groupId, userId);
    return this.claims.listUnattributed(groupId);
  }

  async claimEmail(groupId: string, userId: string, email: string): Promise<EmailClaim> {
    const access = await this.access(groupId, userId, true);
    if (access.role === 'INSTRUCTOR') throw forbidden();
    const sameEmail = (await this.claims.listByGroup(groupId)).filter((c) => c.email === email);
    if (sameEmail.some((c) => c.status === 'APPROVED')) throw emailTaken();
    if (sameEmail.some((c) => c.status === 'PENDING' && c.userId === userId)) {
      throw conflict('You already have a pending claim for this email', 'DUPLICATE_PENDING_CLAIM');
    }
    if (!(await this.claims.listUnattributed(groupId)).some((u) => u.email === email)) {
      throw new AppError('NOT_FOUND', 'No Unattributed Commit has this email');
    }
    const claim = await this.claims.create(groupId, userId, email);
    await this.events.publishAsync(
      new EmailClaimedEvent(groupId, email, claim.userName, await this.deciders(access)),
    );
    return claim;
  }

  async listClaims(groupId: string, userId: string): Promise<EmailClaimView[]> {
    const { role } = await this.access(groupId, userId);
    const leaderId = await this.leaderId(groupId);
    return (await this.claims.listByGroup(groupId))
      .filter((c) => role !== 'MEMBER' || c.userId === userId)
      .map((c) => ({ ...c, canDecide: c.status === 'PENDING' && decides(role, c, leaderId) }));
  }

  approveClaim(claimId: string, userId: string): Promise<EmailClaim> {
    return this.decide(claimId, userId, 'APPROVED');
  }

  rejectClaim(claimId: string, userId: string): Promise<EmailClaim> {
    return this.decide(claimId, userId, 'REJECTED');
  }

  private async decide(
    claimId: string,
    userId: string,
    decision: 'APPROVED' | 'REJECTED',
  ): Promise<EmailClaim> {
    const claim = await this.claims.findById(claimId);
    const access = claim && (await this.groups.getGroupAccess(claim.groupId, userId));
    if (!claim || !access) throw new AppError('NOT_FOUND', 'Claim not found');
    if (!decides(access.role, claim, await this.leaderId(claim.groupId))) throw forbidden();
    this.assertOpen(access);
    let decided: EmailClaim[] | null;
    try {
      decided = await this.claims.decide(claimId, decision, userId);
    } catch (error) {
      if (error instanceof EmailAlreadyAssignedError) throw emailTaken();
      throw error;
    }
    if (!decided) throw new AppError('INVALID_TRANSITION', 'This claim was already decided');
    for (const c of decided) {
      await this.events.publishAsync(
        new EmailClaimDecidedEvent(
          c.groupId,
          c.email,
          c.userId,
          c.status === 'APPROVED' ? 'APPROVED' : 'REJECTED',
        ),
      );
    }
    return decided[0]!;
  }

  private async access(groupId: string, userId: string, writes = false): Promise<GroupAccess> {
    const access = await this.groups.getGroupAccess(groupId, userId);
    if (!access) throw new AppError('NOT_FOUND', 'Group not found');
    if (writes) this.assertOpen(access);
    return access;
  }

  // BR-27: a closed Project is read-only.
  private assertOpen(access: GroupAccess): void {
    if (access.projectStatus === 'CLOSED') {
      throw conflict('The Project is closed', 'PROJECT_CLOSED');
    }
  }

  private async leaderId(groupId: string): Promise<string | undefined> {
    return (await this.groups.listActiveMembers(groupId)).find((m) => m.isLeader)?.userId;
  }

  private async deciders(access: GroupAccess): Promise<string[]> {
    if (access.role === 'LEADER') {
      return (await this.groups.getRoster(access.projectId))?.instructorUserIds ?? [];
    }
    const leader = await this.leaderId(access.groupId);
    return leader ? [leader] : [];
  }
}

// BR-12: nobody approves their own claim; the Group Leader's go to the Instructor.
function decides(
  role: GroupAccess['role'],
  claim: EmailClaim,
  leaderId: string | undefined,
): boolean {
  return claim.userId === leaderId ? role === 'INSTRUCTOR' : role === 'LEADER';
}
