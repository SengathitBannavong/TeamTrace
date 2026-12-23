import { useEffect, useState } from 'react';
import { projectApi } from '@/api/projects';

// BR-27: pages outside the Project layout hide write actions of a closed Project.
export function useProjectClosed(projectId: string): boolean {
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    let active = true;
    projectApi
      .get(projectId)
      .then(({ project }) => active && setClosed(project.status === 'CLOSED'))
      .catch(() => {}); // the server still refuses every write to a closed Project
    return () => {
      active = false;
    };
  }, [projectId]);
  return closed;
}
