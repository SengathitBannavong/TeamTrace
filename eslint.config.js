import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

// Architecture rules from AGENTS.md, enforced on every PR. ESLint does not merge options of the
// same rule across blocks, so each layer gets the full list: shared rules + its own.
const R = (group, message) => ({ group, message });

const CROSS_MODULE = R(
  ['../../*/controller/**', '../../*/repository/**', '../../*/domain/**'],
  'Use another module only through the interface its service exports (AGENTS.md).',
);
const PRISMA = R(
  ['**/generated/prisma/**', '**/common/persistence/prisma.js'],
  'Only the repository layer calls Prisma (AGENTS.md).',
);
const EXTERNAL = R(
  ['octokit', '@octokit/*', 'isolation-forest', '@anthropic-ai/*', 'openai', '@google/*'],
  'External systems are reached only through a subsystem boundary: subsystem/<name>/*Boundary.ts (AGENTS.md).',
);
const NOTIFY = R(
  ['../../identity/service/*Notification*'],
  'Publish a domain event; the notification module listens. Do not call it directly (AGENTS.md).',
);
const EXPRESS = R(['express'], 'HTTP belongs in controller/ only (AGENTS.md).');
const ENGINE = R(
  [
    '**/repository/**',
    '**/common/persistence/**',
    '**/common/event/**',
    'express',
    'node:fs',
    'node:http',
    'pg',
  ],
  'analysis/engine is pure functions: no database, HTTP, files or event bus (AGENTS.md).',
);

const restrict = (...patterns) => ({
  'no-restricted-imports': ['error', { patterns: patterns.filter(Boolean) }],
});
const SHARED = [CROSS_MODULE, PRISMA, EXTERNAL, NOTIFY];
const layer = (name, ...extra) => ({
  files: [`server/src/modules/*/${name}/**/*.ts`],
  rules: restrict(...SHARED, ...extra),
});

export default tseslint.config(
  { ignores: ['**/dist/', '**/coverage/', 'server/src/generated/', 'docs/.vitepress/cache/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },

  { files: ['*.js', '{.github/,}scripts/*.mjs'], languageOptions: { globals: globals.node } },

  // ---------- server ----------
  {
    files: ['server/**/*.ts'],
    languageOptions: { globals: globals.node },
    linterOptions: { noInlineConfig: true }, // no eslint-disable comments to get around the rules
    rules: restrict(...SHARED),
  },
  layer('controller', R(['../repository/**'], 'Controllers call their own service only.')),
  layer('service', EXPRESS, R(['../controller/**'], 'A service never imports a controller.')),
  layer(
    'domain',
    EXPRESS,
    R(['../service/**', '../repository/**', '../controller/**'], 'Domain depends on nothing else.'),
  ),
  // repository, persistence and the composition root may use Prisma
  {
    files: ['server/src/modules/*/repository/**/*.ts'],
    rules: restrict(
      CROSS_MODULE,
      EXTERNAL,
      NOTIFY,
      EXPRESS,
      R(['../service/**', '../controller/**'], 'A repository depends only on domain.'),
    ),
  },
  {
    files: ['server/src/common/persistence/**/*.ts', 'server/src/main.ts'],
    rules: restrict(CROSS_MODULE, EXTERNAL),
  },
  // only boundaries talk to external systems
  {
    files: ['server/src/subsystem/*/*Boundary.ts'],
    rules: restrict(CROSS_MODULE, PRISMA, NOTIFY),
  },
  {
    files: ['server/src/modules/analysis/engine/**/*.ts'],
    rules: restrict(CROSS_MODULE, PRISMA, EXTERNAL, ENGINE),
  },
  {
    // tests build the app with fakes; they may import anything inside their own module
    files: ['server/**/*.test.ts'],
    rules: restrict(CROSS_MODULE, EXTERNAL),
  },

  // ---------- web ----------
  {
    files: ['web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'Call the API through api() in src/api/client.ts.' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'fetch', message: 'Use api() in src/api/client.ts.' },
        {
          object: 'localStorage',
          message: 'The JWT lives in an httpOnly cookie; never store tokens (NFR-09).',
        },
      ],
    },
  },
  {
    files: ['web/src/api/client.ts'],
    rules: { 'no-restricted-globals': 'off' },
  },
);
