import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { errorMessage } from './errorMessage';

const FALLBACK = errorMessage('INTERNAL');

describe('errorMessage', () => {
  it('prefers the reason, then the field, then the code', () => {
    expect(errorMessage('CONFLICT', { reason: 'GROUP_FULL' })).toBe('Group đã đủ thành viên.');
    expect(errorMessage('VALIDATION_ERROR', { fields: [{ path: ['closesAt'] }] })).toContain(
      'Hạn nộp',
    );
    expect(errorMessage('VALIDATION_ERROR', { fields: [{ path: ['other'] }] })).toContain(
      'chưa hợp lệ',
    );
    expect(errorMessage('CONFLICT', { reason: 'NEW_REASON' })).toBe(errorMessage('CONFLICT'));
    expect(errorMessage('whatever')).toBe(FALLBACK);
  });

  it('has a text for every error code of the server', () => {
    const source = readFileSync(
      join(import.meta.dirname, '../../../server/src/common/http/errors.ts'),
      'utf8',
    );
    const codes = [...source.matchAll(/^ {2}\| '([A-Z_]+)'/gm)].map((m) => m[1]!);
    expect(codes.length).toBeGreaterThan(10);
    for (const code of codes.filter((c) => c !== 'INTERNAL'))
      expect(errorMessage(code), code).not.toBe(FALLBACK);
  });

  it('has a text for every conflict reason of the server', () => {
    const root = join(import.meta.dirname, '../../../server/src/modules');
    const reasons = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .flatMap((f) => [
        ...readFileSync(join(root, f), 'utf8').matchAll(
          /'CONFLICT',\s*'[^']+',\s*\{\s*reason: '([A-Z_]+)'/g,
        ),
      ])
      .map((m) => m[1]!);
    expect(reasons.length).toBeGreaterThan(10);
    for (const reason of reasons)
      expect(errorMessage('CONFLICT', { reason }), reason).not.toBe(errorMessage('CONFLICT'));
  });
});
