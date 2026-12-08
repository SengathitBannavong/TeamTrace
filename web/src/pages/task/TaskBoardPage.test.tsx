import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ApiError } from '@/api/client';
import type { GroupDetail, Task } from '@/api/tasks';
import { TaskBoardView } from './TaskBoardPage';
import { formatTaskCreateError, TaskFormSheet, validateTaskFormInput } from './TaskFormSheet';

const baseGroup: GroupDetail = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Group 01',
  project: {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'IT4490 Project 01',
    startDate: '2026-12-01T00:00:00.000Z',
    endDate: '2026-12-31T00:00:00.000Z',
    status: 'ACTIVE',
  },
  members: [
    {
      id: 'm-1',
      groupId: '22222222-2222-4222-8222-222222222222',
      userId: 'u-1',
      name: 'Leader An',
      email: 'an@student.edu.vn',
      isLeader: true,
      status: 'ACTIVE',
    },
    {
      id: 'm-2',
      groupId: '22222222-2222-4222-8222-222222222222',
      userId: 'u-2',
      name: 'Member Binh',
      email: 'binh@student.edu.vn',
      isLeader: false,
      status: 'ACTIVE',
    },
    {
      id: 'm-3',
      groupId: '22222222-2222-4222-8222-222222222222',
      userId: 'u-3',
      name: 'Left Cuong',
      email: 'cuong@student.edu.vn',
      isLeader: false,
      status: 'LEFT',
    },
  ],
  currentUserIsLeader: true,
};

const sampleTask: Task = {
  id: 't-1',
  groupId: baseGroup.id,
  assigneeMemberId: 'm-2',
  assigneeName: 'Member Binh',
  title: 'Build Kanban UI',
  description: 'Create board columns',
  deadline: '2026-12-20T23:59:59.000Z',
  complexityPoints: 3,
  status: 'TODO',
  doneAt: null,
  createdAt: '2026-12-08T00:00:00.000Z',
};

describe('TaskBoardView', () => {
  it('shows the Create Task button to Group Leaders', () => {
    const html = renderToStaticMarkup(
      <TaskBoardView
        group={{ ...baseGroup, currentUserIsLeader: true }}
        tasks={[]}
        onTaskCreated={() => {}}
        successMessage={null}
      />,
    );

    expect(html).toContain('Tạo nhiệm vụ');
  });

  it('hides the Create Task button for regular group members', () => {
    const html = renderToStaticMarkup(
      <TaskBoardView
        group={{ ...baseGroup, currentUserIsLeader: false }}
        tasks={[]}
        onTaskCreated={() => {}}
        successMessage={null}
      />,
    );

    expect(html).not.toContain('Tạo nhiệm vụ');
  });

  it('displays newly created tasks in the To Do column with success message', () => {
    const html = renderToStaticMarkup(
      <TaskBoardView
        group={baseGroup}
        tasks={[sampleTask]}
        onTaskCreated={() => {}}
        successMessage='Đã tạo nhiệm vụ "Build Kanban UI" trong cột To Do.'
      />,
    );

    expect(html).toContain('To Do');
    expect(html).toContain('Build Kanban UI');
    expect(html).toContain('3 điểm');
    expect(html).toContain('Member Binh');
    expect(html).toContain('Đã tạo nhiệm vụ &quot;Build Kanban UI&quot; trong cột To Do.');
  });
});

describe('TaskFormSheet', () => {
  it('populates assignee options with active group members only', () => {
    const html = renderToStaticMarkup(
      <TaskFormSheet
        groupId={baseGroup.id}
        project={baseGroup.project}
        members={baseGroup.members}
        onClose={() => {}}
        onCreated={() => {}}
      />,
    );

    expect(html).toContain('Leader An');
    expect(html).toContain('Member Binh');
    expect(html).not.toContain('Left Cuong');
  });

  it('renders Complexity Points options 1, 2, 3, and 5', () => {
    const html = renderToStaticMarkup(
      <TaskFormSheet
        groupId={baseGroup.id}
        project={baseGroup.project}
        members={baseGroup.members}
        onClose={() => {}}
        onCreated={() => {}}
      />,
    );

    expect(html).toContain('1 điểm');
    expect(html).toContain('2 điểm');
    expect(html).toContain('3 điểm');
    expect(html).toContain('5 điểm');
    expect(html).not.toContain('4 điểm');
  });
});

describe('Task form validation & error formatting', () => {
  it('validates deadline against project start and end dates', () => {
    const base = {
      title: 'Valid Task',
      assigneeMemberId: 'm-2',
      complexityPoints: 3,
      projectStartDate: '2026-12-01T00:00:00.000Z',
      projectEndDate: '2026-12-31T00:00:00.000Z',
    };

    expect(validateTaskFormInput({ ...base, deadline: '2026-11-30' })).toContain('2026-12-01');
    expect(validateTaskFormInput({ ...base, deadline: '2027-01-01' })).toContain('2026-12-31');
    expect(validateTaskFormInput({ ...base, deadline: '2026-12-15' })).toBeNull();
  });

  it('validates complexity points are in {1, 2, 3, 5}', () => {
    const base = {
      title: 'Valid Task',
      assigneeMemberId: 'm-2',
      deadline: '2026-12-15',
      projectStartDate: '2026-12-01T00:00:00.000Z',
      projectEndDate: '2026-12-31T00:00:00.000Z',
    };

    expect(validateTaskFormInput({ ...base, complexityPoints: 4 })).toContain('1, 2, 3 hoặc 5');
    expect(validateTaskFormInput({ ...base, complexityPoints: 5 })).toBeNull();
  });

  it('formats backend ApiError codes into clear messages', () => {
    expect(formatTaskCreateError(new ApiError(403, 'FORBIDDEN', 'Denied'))).toContain('Nhóm trưởng');
    expect(
      formatTaskCreateError(
        new ApiError(400, 'VALIDATION_ERROR', 'Bad', {
          fields: [{ path: ['deadline'] }],
        }),
      ),
    ).toContain('Hạn hoàn thành');
    expect(
      formatTaskCreateError(
        new ApiError(409, 'CONFLICT', 'Closed', { reason: 'PROJECT_CLOSED' }),
      ),
    ).toContain('đã đóng');
  });
});
