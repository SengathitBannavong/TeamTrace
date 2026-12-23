import type { ReactNode } from 'react';
import type { StudentProject } from '@/api/projects';
import { sectionProjects, termLabel, type TermGroup } from '@/lib/project';

type Props = {
  projects: StudentProject[];
  /** One part only; both when omitted. */
  only?: 'active' | 'archived';
  renderItem: (project: StudentProject) => ReactNode;
};

// FR46: active Projects above the archive, each grouped by Term.
export function ProjectSectionList({ projects, only, renderItem }: Props) {
  const { active, archived } = sectionProjects(projects);
  return (
    <div className="space-y-6">
      {only !== 'archived' && (
        <Section
          title="Đang diễn ra"
          empty="Không có Project nào đang diễn ra."
          groups={active}
          renderItem={renderItem}
        />
      )}
      {only !== 'active' && (archived.length > 0 || only) && (
        <Section
          title={only ? 'Đã kết thúc' : 'Lưu trữ'}
          empty="Chưa có Project nào được lưu trữ."
          groups={archived}
          renderItem={renderItem}
        />
      )}
    </div>
  );
}

function Section({
  title,
  empty,
  groups,
  renderItem,
}: {
  title: string;
  empty: string;
  groups: TermGroup[];
  renderItem: Props['renderItem'];
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {groups.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{empty}</p>
      ) : (
        groups.map((group) => (
          <div key={group.term} className="space-y-2">
            <h3 className="text-sm font-medium text-muted-foreground">{termLabel(group.term)}</h3>
            <ul className="space-y-3">{group.projects.map(renderItem)}</ul>
          </div>
        ))
      )}
    </section>
  );
}
