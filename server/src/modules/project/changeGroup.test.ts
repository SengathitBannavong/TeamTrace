import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupService } from './service/GroupService.js';
import { InMemoryGroupRepository } from './testing/groupFakes.js';

const reason = (r: string) => ({ code: 'CONFLICT', details: { reason: r } });

let groups: InMemoryGroupRepository;
let service: GroupService;
const publishAsync = vi.fn(async () => undefined);

beforeEach(() => {
  publishAsync.mockClear();
  groups = new InMemoryGroupRepository();
  groups.addProject('p', ['lan', 'minh', 'hoa'], { instructorIds: ['teacher'] });
  groups.groups.push({ id: 'a', projectId: 'p', name: 'Alpha' });
  groups.groups.push({ id: 'b', projectId: 'p', name: 'Beta' });
  groups.members.push({ groupId: 'a', userId: 'lan', isLeader: true, active: true });
  groups.members.push({ groupId: 'a', userId: 'minh', isLeader: false, active: true });
  service = new GroupService(groups, { publishAsync });
});

describe('remove a Student from a Group (UC23)', () => {
  it('keeps the history, works after the lock and tells the Leader about the Tasks (BR-05, BR-32)', async () => {
    groups.projects[0]!.groupingLocked = true;
    groups.unfinishedTasks.set('minh', 2);
    await service.removeStudent('p', 'teacher', 'minh');

    expect(groups.members[1]).toMatchObject({ active: false, status: 'LEFT' });
    expect(await service.listUngroupedStudents('p', 'teacher')).toContainEqual({
      userId: 'minh',
      name: 'minh',
    });
    expect(publishAsync).toHaveBeenCalledWith(
      expect.objectContaining({ leaderUserId: 'lan', studentName: 'minh', taskCount: 2 }),
    );
  });

  it('needs another Leader first, whom the Instructor can appoint', async () => {
    await expect(service.removeStudent('p', 'teacher', 'lan')).rejects.toMatchObject(
      reason('LEADER_TRANSFER_REQUIRED'),
    );
    await service.transferLeader('a', 'teacher', 'minh');
    await service.removeStudent('p', 'teacher', 'lan');
    expect(await service.listActiveMembers('a')).toMatchObject([
      { userId: 'minh', isLeader: true },
    ]);
  });

  it('is only for an Instructor of an open Project', async () => {
    await expect(service.removeStudent('p', 'lan', 'minh')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(service.removeStudent('p', 'teacher', 'hoa')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    groups.projects[0]!.status = 'CLOSED';
    await expect(service.removeStudent('p', 'teacher', 'minh')).rejects.toMatchObject(
      reason('PROJECT_CLOSED'),
    );
    await expect(service.transferLeader('a', 'teacher', 'minh')).rejects.toMatchObject(
      reason('PROJECT_CLOSED'),
    );
  });
});

describe('rename and delete a Group (UC06)', () => {
  it('lets the Leader rename it to a free name', async () => {
    await service.updateGroup('a', 'lan', { name: 'Gamma' });
    expect(groups.groups[0]!.name).toBe('Gamma');
    await expect(service.updateGroup('a', 'lan', { name: 'Beta' })).rejects.toMatchObject(
      reason('GROUP_NAME_TAKEN'),
    );
    await expect(service.updateGroup('a', 'minh', { name: 'X' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('lets the Leader and the Instructor describe the topic, also after the lock', async () => {
    groups.projects[0]!.groupingLocked = true;
    await service.updateGroup('a', 'lan', { topic: 'Kanban', documentUrl: 'https://x.vn/doc' });
    await service.updateGroup('a', 'teacher', { description: 'Task board', documentUrl: null });

    expect((await service.listProjectGroups('p', 'hoa'))![0]).toMatchObject({
      name: 'Alpha',
      topic: 'Kanban',
      description: 'Task board',
      documentUrl: null,
    });
    groups.projects[0]!.status = 'CLOSED';
    await expect(service.updateGroup('a', 'teacher', { topic: 'X' })).rejects.toMatchObject(
      reason('PROJECT_CLOSED'),
    );
  });

  it('deletes it only when the Leader is alone and grouping is open', async () => {
    await expect(service.deleteGroup('a', 'lan')).rejects.toMatchObject(reason('GROUP_NOT_EMPTY'));
    await service.leaveGroup('a', 'minh');
    groups.projects[0]!.groupingLocked = true;
    await expect(service.deleteGroup('a', 'lan')).rejects.toMatchObject(reason('GROUPING_LOCKED'));
    groups.projects[0]!.groupingLocked = false;
    await service.deleteGroup('a', 'lan');
    expect(groups.groups.map((g) => g.id)).toEqual(['b']);
  });
});
