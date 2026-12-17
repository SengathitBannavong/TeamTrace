import type { AnalysisMode } from '../engine/flags.js';

export type AnalysisTrigger = 'SCHEDULED' | 'MANUAL';
export type RunStatus = 'RUNNING' | 'SUCCEEDED' | 'FAILED';

export type AnalysisRun = {
  id: string;
  projectId: string;
  status: RunStatus;
  mode: AnalysisMode | null;
  startedAt: Date;
  finishedAt: Date | null;
  newFlags: number;
};

export type SavedRun = { newFlags: number; dataChangedFlags: number };
