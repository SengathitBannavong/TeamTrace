import { describe, expect, it } from 'vitest';
import { filterCommit } from './filterCommit.js';

describe('filterCommit', () => {
  it('counts merge commits as zero without depending on their files', () => {
    expect(
      filterCommit(
        [{ filename: 'src/app.ts', additions: 20, deletions: 5 }],
        [{ sha: 'parent-1' }, { sha: 'parent-2' }],
      ),
    ).toEqual({ isMerge: true, linesChanged: 0 });
  });

  it('excludes lock files and generated directory segments', () => {
    expect(
      filterCommit(
        [
          { filename: 'packages/app/package-lock.json', additions: 30, deletions: 10 },
          { filename: 'vendor/dist/app.js', additions: 8, deletions: 2 },
        ],
        [{ sha: 'parent' }],
      ),
    ).toEqual({ isMerge: false, linesChanged: 0 });
  });

  it('caps the changed lines at 1,000', () => {
    expect(
      filterCommit(
        [{ filename: 'src/app.ts', additions: 900, deletions: 250 }],
        [{ sha: 'parent' }],
      ),
    ).toEqual({ isMerge: false, linesChanged: 1000 });
  });

  it('sums only non-generated files', () => {
    expect(
      filterCommit(
        [
          { filename: 'src/app.ts', additions: 12, deletions: 4 },
          { filename: 'src/app.min.js', additions: 100, deletions: 20 },
          { filename: 'build/output.css', additions: 80, deletions: 10 },
          { filename: 'docs/guide.md', additions: 2, deletions: 1 },
        ],
        [{ sha: 'parent' }],
      ),
    ).toEqual({ isMerge: false, linesChanged: 19 });
  });
});
