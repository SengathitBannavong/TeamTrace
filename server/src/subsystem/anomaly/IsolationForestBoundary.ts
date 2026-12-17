import { IsolationForest } from 'isolation-forest';
import type { IIsolationForestBoundary } from './AnomalyDetectionController.js';

// spec/08: 100 trees, sample 256.
const TREES = 100;
const SAMPLE_SIZE = 256;

export class IsolationForestBoundary implements IIsolationForestBoundary {
  score(rows: ReadonlyArray<Readonly<Record<string, number>>>): number[] {
    const forest = new IsolationForest(TREES, SAMPLE_SIZE);
    forest.fit(rows.map((row) => ({ ...row })));
    return forest.scores();
  }
}
