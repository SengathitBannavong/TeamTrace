import type { MyReport } from '@/api/report';

/** Sub-pages of a Project for a Student: the rest needs a Group, the last one its Leader (BR-29). */
export function studentTabs(projectId: string, group?: MyReport) {
  const tabs = [{ to: `/student/projects/${projectId}/groups`, label: 'Group' }];
  if (group) {
    tabs.push(
      { to: `/groups/${group.groupId}/tasks`, label: 'Bảng Task' },
      { to: `/groups/${group.groupId}/repository`, label: 'Repository' },
    );
    if (group.isLeader) {
      tabs.push({
        to: `/student/groups/${group.groupId}/indicators`,
        label: 'Indicator của Group',
      });
    }
  }
  return tabs;
}
