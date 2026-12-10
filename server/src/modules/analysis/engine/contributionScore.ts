import type { GroupIndicators, IndicatorCode } from './types.js';

export type IndicatorWeights = Record<IndicatorCode, number>;

// BR-20, in percent.
export const DEFAULT_WEIGHTS: IndicatorWeights = { I1: 25, I2: 15, I3: 15, I4: 15, I5: 10, I6: 20 };

// BR-16
export const MIN_INDICATORS_FOR_SCORE = 3;

export type GroupScores = {
  groupId: string;
  insufficientData: boolean;
  dropped: IndicatorCode[];
  effectiveWeights: Partial<IndicatorWeights>;
  scores: Map<string, number | null>;
};

export function redistributeWeights(
  weights: IndicatorWeights,
  available: readonly IndicatorCode[],
): Partial<IndicatorWeights> {
  const total = available.reduce((sum, code) => sum + weights[code], 0);
  if (total === 0) return {};
  return Object.fromEntries(available.map((code) => [code, (weights[code] / total) * 100]));
}

export function scoreGroup(
  indicators: GroupIndicators,
  weights: IndicatorWeights = DEFAULT_WEIGHTS,
): GroupScores {
  const effectiveWeights = redistributeWeights(weights, indicators.available);
  const insufficientData =
    indicators.available.length < MIN_INDICATORS_FOR_SCORE ||
    Object.keys(effectiveWeights).length === 0;

  const scores = new Map<string, number | null>(
    [...indicators.members].map(([memberId, values]) => {
      if (insufficientData) return [memberId, null];
      const weighted = indicators.available.reduce(
        (sum, code) => sum + (values[code] ?? 0) * (effectiveWeights[code] ?? 0),
        0,
      );
      return [memberId, weighted / 100];
    }),
  );

  return {
    groupId: indicators.groupId,
    insufficientData,
    dropped: indicators.dropped,
    effectiveWeights: insufficientData ? {} : effectiveWeights,
    scores,
  };
}
