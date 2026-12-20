import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupService } from '../project/service/GroupService.js';
import { InMemoryGroupRepository } from '../project/testing/groupFakes.js';
import { EmailAlreadyAssignedError, type EmailClaim } from './domain/EmailClaim.js';
import type { IEmailClaimRepository } from './repository/EmailClaimRepository.js';
import { GitClaimService } from './service/GitClaimService.js';

const EMAIL = 'old-laptop@example.com';

class InMemoryClaims implements IEmailClaimRepository {
  rows: EmailClaim[] = [];
  raced = false;

  async listUnattributed() {
    if (this.rows.some((c) => c.status === 'APPROVED')) return [];
    return [
      { email: EMAIL, commits: 3, linesChanged: 40, firstDay: '2026-10-01', lastDay: '2026-10-09' },
    ];
  }
  async listByGroup(groupId: string) {
    return this.rows.filter((c) => c.groupId === groupId);
  }
  async findById(claimId: string) {
    return this.rows.find((c) => c.id === claimId) ?? null;
  }
  async create(groupId: string, userId: string, email: string) {
    const claim: EmailClaim = {
      id: randomUUID(),
      groupId,
      userId,
      userName: userId,
      email,
      status: 'PENDING',
      createdAt: new Date(),
      decidedAt: null,
    };
    this.rows.push(claim);
    return claim;
  }
  async decide(claimId: string, decision: 'APPROVED' | 'REJECTED') {
    if (this.raced) throw new EmailAlreadyAssignedError();
    const claim = this.rows.find((c) => c.id === claimId && c.status === 'PENDING');
    if (!claim) return null;
    claim.status = decision;
    const others = this.rows.filter((c) => decision === 'APPROVED' && c.status === 'PENDING');
    for (const other of others) other.status = 'REJECTED';
    return [claim, ...others];
  }
}

let groups: InMemoryGroupRepository;
let claims: InMemoryClaims;
let service: GitClaimService;
const publishAsync = vi.fn(async () => undefined);

beforeEach(() => {
  publishAsync.mockClear();
  groups = new InMemoryGroupRepository();
  groups.addProject('p', ['lan', 'minh', 'hoa'], { instructorIds: ['teacher'] });
  groups.groups.push({ id: 'a', projectId: 'p', name: 'Alpha' });
  groups.members.push({ groupId: 'a', userId: 'lan', isLeader: true, active: true });
  groups.members.push({ groupId: 'a', userId: 'minh', isLeader: false, active: true });
  groups.members.push({ groupId: 'a', userId: 'hoa', isLeader: false, active: true });
  claims = new InMemoryClaims();
  service = new GitClaimService(claims, new GroupService(groups), { publishAsync });
});

describe('claim and decide Unattributed Commits (UC12, UC33, BR-12)', () => {
  it('lets the Group Leader approve; the other claims of that email are rejected', async () => {
    const mine = await service.claimEmail('a', 'minh', EMAIL);
    const other = await service.claimEmail('a', 'hoa', EMAIL);
    expect(publishAsync).toHaveBeenCalledWith(expect.objectContaining({ deciderUserIds: ['lan'] }));

    await expect(service.approveClaim(mine.id, 'minh')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(service.approveClaim(mine.id, 'teacher')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(service.approveClaim(mine.id, 'lan')).resolves.toMatchObject({
      status: 'APPROVED',
    });
    expect((await claims.findById(other.id))?.status).toBe('REJECTED');
    expect(publishAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({ claimantUserId: 'hoa', decision: 'REJECTED' }),
    );
    await expect(service.rejectClaim(mine.id, 'lan')).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
    });
    await expect(service.claimEmail('a', 'hoa', EMAIL)).rejects.toMatchObject({
      details: { reason: 'EMAIL_ALREADY_ASSIGNED' },
    });
  });

  it("sends the Group Leader's own claim to the Instructor", async () => {
    const claim = await service.claimEmail('a', 'lan', EMAIL);
    expect(publishAsync).toHaveBeenCalledWith(
      expect.objectContaining({ deciderUserIds: ['teacher'] }),
    );
    await expect(service.approveClaim(claim.id, 'lan')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(await service.listClaims('a', 'teacher')).toMatchObject([{ canDecide: true }]);
    expect(await service.listClaims('a', 'lan')).toMatchObject([{ canDecide: false }]);
    await expect(service.approveClaim(claim.id, 'teacher')).resolves.toMatchObject({
      status: 'APPROVED',
    });
  });

  it('shows a member only their own claims and hides the Group from outsiders', async () => {
    await service.claimEmail('a', 'minh', EMAIL);
    expect(await service.listClaims('a', 'hoa')).toEqual([]);
    expect(await service.listClaims('a', 'minh')).toHaveLength(1);
    await expect(service.listUnattributed('a', 'stranger')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('refuses a second pending claim, an unknown email, a race and a closed Project', async () => {
    const claim = await service.claimEmail('a', 'minh', EMAIL);
    await expect(service.claimEmail('a', 'minh', EMAIL)).rejects.toMatchObject({
      details: { reason: 'DUPLICATE_PENDING_CLAIM' },
    });
    await expect(service.claimEmail('a', 'minh', 'x@y.z')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    claims.raced = true;
    await expect(service.approveClaim(claim.id, 'lan')).rejects.toMatchObject({
      details: { reason: 'EMAIL_ALREADY_ASSIGNED' },
    });
    groups.projects[0]!.status = 'CLOSED';
    await expect(service.approveClaim(claim.id, 'lan')).rejects.toMatchObject({
      details: { reason: 'PROJECT_CLOSED' },
    });
  });
});
