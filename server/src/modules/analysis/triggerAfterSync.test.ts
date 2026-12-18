import { describe, expect, it } from 'vitest';
import { EventBus } from '../../common/event/EventBus.js';
import { GitSyncCompletedEvent } from '../../common/event/GitSyncCompletedEvent.js';
import type { AnalysisTrigger } from './domain/AnalysisRun.js';
import { AnalysisTriggerListener } from './service/AnalysisTriggerListener.js';

describe('analysis after a GitHub sync (UC16, #173)', () => {
  it('starts a SCHEDULED analysis when the sync publishes with publish()', async () => {
    const calls: [string, AnalysisTrigger][] = [];
    const bus = new EventBus();
    new AnalysisTriggerListener({
      runAnalysis: async (projectId, trigger) => {
        calls.push([projectId, trigger]);
        return undefined as never;
      },
    }).subscribe(bus);

    bus.publish(new GitSyncCompletedEvent('project-1', 'repo-1', 'run-1'));
    await new Promise((resolve) => setImmediate(resolve));

    expect(calls).toEqual([['project-1', 'SCHEDULED']]);
  });
});
