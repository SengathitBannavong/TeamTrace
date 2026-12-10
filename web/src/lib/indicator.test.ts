import { describe, expect, it } from 'vitest';
import { barPercent, formatIndicator, isClipped, meetsThreshold } from './indicator';

describe('indicator bar logic', () => {
  it('maps the 0-2.0 scale to a percentage and clips outside it', () => {
    expect(barPercent(0)).toBe(0);
    expect(barPercent(1)).toBe(50);
    expect(barPercent(2)).toBe(100);
    expect(barPercent(3.4)).toBe(100);
    expect(barPercent(-0.2)).toBe(0);
  });

  it('labels values above 2.0 as "≥2.0"', () => {
    expect(isClipped(2.01)).toBe(true);
    expect(isClipped(2)).toBe(false);
    expect(formatIndicator(3.4)).toBe('≥2.0');
    expect(formatIndicator(0.4)).toBe('0.40');
  });

  it('is blue at k and above, amber below', () => {
    expect(meetsThreshold(0.5, 0.5)).toBe(true);
    expect(meetsThreshold(0.49, 0.5)).toBe(false);
  });
});
