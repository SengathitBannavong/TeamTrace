import { randomUUID } from 'node:crypto';
import { createApp } from '../../../app.js';
import { EventBus } from '../../../common/event/EventBus.js';
import type { DomainEvent } from '../../../common/event/DomainEvent.js';
import { SESSION_COOKIE } from '../../../common/http/AuthMiddleware.js';
import { HealthService } from '../../health/service/HealthService.js';
import { AuthService, type Role } from '../../identity/service/AuthService.js';
import { JwtTokenService } from '../../identity/service/TokenService.js';
import { UserService } from '../../identity/service/UserService.js';
import { FakeHasher, InMemoryUserRepository } from '../../identity/testing/fakes.js';
import { GroupService } from '../../project/service/GroupService.js';
import { InMemoryGroupRepository } from '../../project/testing/groupFakes.js';
import type { TaskStatus } from '../domain/Task.js';
import { FakeLLMService } from '../../../subsystem/llm/FakeLLMService.js';
import type { ILLMService } from '../../../subsystem/llm/ILLMService.js';
import { PointSuggestionService } from '../service/PointSuggestionService.js';
import { TaskService } from '../service/TaskService.js';
import { InMemoryTaskRepository } from './fakes.js';

export type Account = { id: string; memberId: string; name: string; cookie: string };

export const PERIOD = {
  startDate: new Date('2026-09-01T00:00:00Z'),
  endDate: new Date('2026-12-31T00:00:00Z'),
};

export const NOW = new Date('2026-10-12T03:00:00Z');

export class RecordingEvents extends EventBus {
  readonly published: DomainEvent[] = [];

  override publish<E extends DomainEvent>(event: E): void {
    this.published.push(event);
    super.publish(event);
  }

  override async publishAsync<E extends DomainEvent>(event: E): Promise<void> {
    this.published.push(event);
    await super.publishAsync(event);
  }
}

// One Project with one Group: a Leader, two members, an Instructor and an outsider.
// llm: null switches the LLM feature off (UC28 answers 404).
export function buildTaskApp(llm: ILLMService | null = new FakeLLMService()) {
  const users = new InMemoryUserRepository();
  const tokens = new JwtTokenService('test-secret-that-is-at-least-32-characters', 8);
  const groups = new InMemoryGroupRepository();
  const events = new RecordingEvents();
  const projectId = randomUUID();
  const groupId = randomUUID();

  const account = (role: Role, name: string): Account => {
    const row = users.seed(`${randomUUID()}@uni.edu`, 'secret-pass', role);
    row.id = randomUUID();
    row.name = name;
    return {
      id: row.id,
      memberId: randomUUID(),
      name,
      cookie: `${SESSION_COOKIE}=${tokens.issue(row.id).token}`,
    };
  };
  const leader = account('STUDENT', 'Lê Leader');
  const member = account('STUDENT', 'Mai Member');
  const member2 = account('STUDENT', 'Nam Member');
  const instructor = account('INSTRUCTOR', 'Instructor');
  const outsider = account('STUDENT', 'Outsider');

  groups.addProject(projectId, [leader.id, member.id, member2.id], {
    instructorIds: [instructor.id],
    period: PERIOD,
  });
  groups.groups.push({ id: groupId, projectId, name: 'Alpha' });
  for (const [a, isLeader] of [
    [leader, true],
    [member, false],
    [member2, false],
  ] as const) {
    groups.members.push({
      groupId,
      userId: a.id,
      isLeader,
      active: true,
      id: a.memberId,
      name: a.name,
    });
  }

  const tasks = new InMemoryTaskRepository(
    (memberId) => {
      const m = groups.members.find((row) => row.id === memberId);
      return m ? { memberId, userId: m.userId, name: m.name ?? m.userId } : null;
    },
    (id) => groups.groups.find((g) => g.id === id)?.projectId ?? '',
    (userId) => users.rows.find((u) => u.id === userId)?.name ?? userId,
  );
  const addTask = async (assignee: Account, status: TaskStatus = 'TODO') => {
    const task = await tasks.create({
      groupId,
      title: 'Viết API đăng nhập',
      description: null,
      deadline: new Date('2026-10-15T16:59:59Z'),
      complexityPoints: 3,
      assigneeMemberId: assignee.memberId,
    });
    const row = tasks.rows.find((r) => r.id === task.id)!;
    row.status = status;
    row.doneAt = status === 'DONE' ? new Date('2026-10-10T00:00:00Z') : null;
    return task.id;
  };

  const hasher = new FakeHasher();
  const app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(users, hasher, tokens),
    users: new UserService(users, hasher),
    tasks: new TaskService(tasks, new GroupService(groups), events, () => NOW),
    pointSuggestions: llm
      ? new PointSuggestionService(llm, new GroupService(groups), () => NOW.getTime())
      : undefined,
  });

  return {
    app,
    groups,
    tasks,
    events,
    addTask,
    projectId,
    groupId,
    leader,
    member,
    member2,
    instructor,
    outsider,
  };
}
