export const GENERATED_FILE_PATTERNS = [
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  '*.lock',
  '*.min.js',
  '*.min.css',
  '**/dist/**',
  '**/build/**',
  '**/out/**',
  '**/node_modules/**',
  '**/generated/**',
  '**/coverage/**',
] as const;

export type CommitFile = { filename: string; additions: number; deletions: number };
export type CommitParent = { sha: string };
export type FilteredCommit = { isMerge: boolean; linesChanged: number };

export function filterCommit(
  files: readonly CommitFile[],
  parents: readonly CommitParent[],
): FilteredCommit {
  const isMerge = parents.length >= 2;
  if (isMerge) return { isMerge, linesChanged: 0 };

  const linesChanged = files.reduce(
    (total, file) =>
      isGeneratedFile(file.filename) ? total : total + file.additions + file.deletions,
    0,
  );
  return { isMerge, linesChanged: Math.min(1000, linesChanged) };
}

function isGeneratedFile(filename: string): boolean {
  const normalized = filename.toLowerCase();
  const fileName = normalized.split('/').at(-1);
  return GENERATED_FILE_PATTERNS.some((pattern) => {
    if (pattern.startsWith('**/')) {
      return normalized.split('/').includes(pattern.slice(3, -3));
    }
    if (pattern.startsWith('*.')) return normalized.endsWith(pattern.slice(1));
    return fileName === pattern;
  });
}
