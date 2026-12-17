import type { AnomalyDetectionController } from './AnomalyDetectionController.js';
import {
  InsufficientDataException,
  MIN_STUDENTS_FOR_MODEL,
  type AnomalyScore,
  type IAnomalyDetector,
  type IndicatorMatrix,
} from './IAnomalyDetector.js';

export class AnomalyDetectionSubsystem implements IAnomalyDetector {
  constructor(private readonly controller: AnomalyDetectionController) {}

  detect(matrix: IndicatorMatrix): AnomalyScore[] {
    if (matrix.length < MIN_STUDENTS_FOR_MODEL) {
      throw new InsufficientDataException(matrix.length);
    }
    return this.controller.detect(matrix);
  }
}
