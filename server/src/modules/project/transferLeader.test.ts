import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../common/http/errors.js';
import { GroupService } from './service/GroupService.js';
import { InMemoryGroupRepository } from './testing/groupFakes.js';

function setup() {
  const repository = new InMemoryGroupRepository();
  const service = new GroupService(repository);
  const projectId = randomUUID();
  const groupId = randomUUID();
  const leaderId = randomUUID();
  const memberId = randomUUID();
  const instructorId = randomUUID();
  repository.addProject(projectId, [leaderId, memberId], { instructorIds: [instructorId] });
  repository.groups.push({ id: groupId, projectId, name: 'Team Alpha' });
  repository.members.push(
    { groupId, userId: leaderId, isLeader: true, active: true },
    { groupId, userId: memberId, isLeader: false, active: true },
  );
  return { repository, service, groupId, leaderId, memberId, instructorId };
}

describe('GroupService.transferLeader (US-12)', () => {
  it('transfers the leader role while preserving exactly one Group Leader', async () => {
    const { repository, service, groupId, leaderId, memberId } = setup();

    await service.transferLeader(groupId, leaderId, memberId);

    const leaders = repository.members.filter(
      (member) => member.groupId === groupId && member.isLeader,
    );
    expect(leaders).toHaveLength(1);
    expect(leaders[0]?.userId).toBe(memberId);
  });

  it.each([
    ['a regular member', 'member'],
    ['an Instructor', 'instructor'],
  ])('forbids %s from transferring leadership', async (_label, actorType) => {
    const { service, groupId, memberId, instructorId } = setup();
    const actorId = actorType === 'member' ? memberId : instructorId;

    await expect(service.transferLeader(groupId, actorId, randomUUID())).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('forbids a Group Leader who belongs to another Group', async () => {
    const { repository, service, groupId, memberId } = setup();
    const otherGroupId = randomUUID();
    const otherLeaderId = randomUUID();
    repository.groups.push({ id: otherGroupId, projectId: randomUUID(), name: 'Team Beta' });
    repository.members.push({
      groupId: otherGroupId,
      userId: otherLeaderId,
      isLeader: true,
      active: true,
    });

    await expect(service.transferLeader(groupId, otherLeaderId, memberId)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('rejects transferring leadership to oneself', async () => {
    const { service, groupId, leaderId } = setup();

    await expect(service.transferLeader(groupId, leaderId, leaderId)).rejects.toMatchObject({
      code: 'CONFLICT',
      details: { reason: 'SAME_LEADER' },
    });
  });

  it('rejects a non-member target without changing the existing leader', async () => {
    const { repository, service, groupId, leaderId } = setup();

    await expect(service.transferLeader(groupId, leaderId, randomUUID())).rejects.toBeInstanceOf(
      AppError,
    );
    expect(repository.members.find((member) => member.groupId === groupId)?.isLeader).toBe(true);
  });
});
