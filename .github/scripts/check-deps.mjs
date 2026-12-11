// AGENTS.md: "Do not add a dependency … that the spec does not name."
// A new package must be added here first; .github/ is code-owned, so a human approves it.
import { readFileSync } from 'node:fs';

const ALLOWED = {
  '.': [
    '@eslint/js', 'eslint', 'eslint-plugin-react-hooks', 'globals', 'prettier', 'typescript',
    'typescript-eslint',
  ],
  server: [
    // spec/04-architecture.md stack
    'express', 'zod', '@prisma/client', '@prisma/adapter-pg', 'prisma', 'bcrypt', 'jsonwebtoken',
    'cookie-parser', 'octokit', 'node-cron', 'isolation-forest',
    // types and tests
    '@types/express', '@types/node', '@types/bcrypt', '@types/jsonwebtoken', '@types/cookie-parser',
    '@types/node-cron', '@types/supertest', 'supertest', 'tsx', 'vitest',
  ],
  web: [
    'react', 'react-dom', 'react-router',
    // shadcn/ui and what its components install
    'radix-ui', 'cn', 'class-variance-authority', 'lucide-react', 'tw-animate-css', 'sonner',
    'recharts', 'date-fns', 'react-day-picker',
    '@types/react', '@types/react-dom', '@vitejs/plugin-react', '@tailwindcss/vite', 'tailwindcss',
    'vite', 'vitest',
  ],
  // docs/ is a separate package: the developer site, never shipped with the app
  docs: ['vitepress'],
};

let bad = 0;
for (const [dir, allowed] of Object.entries(ALLOWED)) {
  const pkg = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
  const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  for (const name of names.filter((n) => !allowed.includes(n))) {
    console.error(`✗ ${dir}/package.json: "${name}" is not in the allowed stack.`);
    bad++;
  }
}
if (bad) {
  console.error(
    '\nThe stack is fixed (spec/04-architecture.md). If this package is really needed, add it to\n' +
      '.github/scripts/check-deps.mjs in the same PR and explain why; the code owner reviews it.',
  );
  process.exit(1);
}
console.log('check-deps: OK');
