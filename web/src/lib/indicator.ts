export const INDICATOR_MAX = 2;
export const FAIR_SHARE = 1;

export const barPercent = (value: number): number =>
  (Math.min(Math.max(value, 0), INDICATOR_MAX) / INDICATOR_MAX) * 100;

export const isClipped = (value: number): boolean => value > INDICATOR_MAX;

// Blue at or above the threshold k, amber below it (DS-01).
export const meetsThreshold = (value: number, k: number): boolean => value >= k;

export const formatIndicator = (value: number): string =>
  isClipped(value) ? '≥2.0' : value.toFixed(2);
