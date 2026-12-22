import { fileURLToPath } from 'node:url';
import { posix } from 'node:path';
import { defineConfig } from 'vitepress';

const local = (file: string) => fileURLToPath(new URL(`../node_modules/${file}`, import.meta.url));

const REPO = 'https://github.com/SengathitBannavong/TeamTrace';

// Markdown pages that are part of the site; any other relative link points at source code.
const isSitePage = (path: string) =>
  path.endsWith('.md') &&
  (path.startsWith('spec/') ||
    path.startsWith('docs/') ||
    ['README.md', 'AGENTS.md', 'CONTRIBUTING.md'].includes(path));

export default defineConfig({
  title: 'TeamTrace Docs',
  description: 'Developer documentation for TeamTrace, mapped to the codebase',
  base: '/TeamTrace/',
  // The site reads the spec, ADRs, README, AGENTS and CONTRIBUTING where they already live.
  srcDir: '..',
  srcExclude: [
    '**/node_modules/**',
    'server/**',
    'web/**',
    'db/**',
    '.github/**',
    '.claude/**',
    'CLAUDE.md',
  ],
  // Only the home page moves; every other page keeps its repository path, so relative links
  // between Markdown files work the same here and on GitHub.
  rewrites: { 'docs/index.md': 'index.md' },
  // Pages outside docs/ (spec/, README.md) must still find Vue in docs/node_modules.
  vite: {
    resolve: {
      alias: {
        'vue/server-renderer': local('@vue/server-renderer/dist/server-renderer.esm-bundler.js'),
        vue: local('vue/dist/vue.runtime.esm-bundler.js'),
      },
    },
  },
  cleanUrls: true,
  lastUpdated: true,
  markdown: {
    config(md) {
      // A relative link to a source file (../server/src/app.ts) opens it on GitHub, so the
      // same Markdown works on GitHub and on this site.
      md.core.ruler.push('code-links', (state) => {
        const from = posix.dirname(String(state.env.relativePath ?? ''));
        for (const block of state.tokens) {
          for (const token of block.children ?? []) {
            if (token.type !== 'link_open') continue;
            const href = token.attrGet('href');
            if (!href || /^([a-z]+:|#|\/)/i.test(href)) continue;
            const [path, hash] = href.split('#');
            const target = posix.normalize(posix.join(from, path));
            if (isSitePage(target)) continue;
            token.attrSet('href', `${REPO}/blob/main/${target}${hash ? `#${hash}` : ''}`);
          }
        }
      });
    },
  },
  themeConfig: {
    nav: [
      { text: 'Guide', link: '/docs/guide/codebase' },
      { text: 'Spec', link: '/spec/README' },
      { text: 'ADR', link: '/docs/adr/README' },
    ],
    sidebar: [
      {
        text: 'Start here',
        items: [
          { text: 'Getting started', link: '/README' },
          { text: 'Rules for contributors', link: '/AGENTS' },
          { text: 'Demo and sample data', link: '/docs/guide/demo' },
          { text: 'Setup options', link: '/docs/guide/setup' },
          { text: 'Contributing', link: '/CONTRIBUTING' },
        ],
      },
      {
        text: 'Codebase guide',
        items: [
          { text: 'Codebase map', link: '/docs/guide/codebase' },
          { text: 'Backend modules', link: '/docs/guide/backend' },
          { text: 'Frontend', link: '/docs/guide/frontend' },
          { text: 'API endpoints', link: '/docs/guide/endpoints' },
        ],
      },
      {
        text: 'Spec',
        collapsed: true,
        items: [
          { text: 'Overview', link: '/spec/README' },
          { text: '00 Context', link: '/spec/00-context' },
          { text: '01 Scope', link: '/spec/01-scope' },
          { text: '02 Requirements', link: '/spec/02-requirements' },
          { text: '03 Use cases', link: '/spec/03-use-cases' },
          { text: '04 Architecture', link: '/spec/04-architecture' },
          { text: '05 Design', link: '/spec/05-design' },
          { text: '06 Database', link: '/spec/06-database' },
          { text: '07 API', link: '/spec/07-api' },
          { text: '08 AI feature', link: '/spec/08-ai-feature' },
        ],
      },
      {
        text: 'Decisions (ADR)',
        collapsed: true,
        items: [
          { text: 'Index', link: '/docs/adr/README' },
          { text: '0001 Hybrid flagging', link: '/docs/adr/0001-hybrid-contribution-flagging' },
          { text: '0002 Synthetic dataset', link: '/docs/adr/0002-synthetic-evaluation-dataset' },
          { text: '0003 Flags hidden from Leader', link: '/docs/adr/0003-flags-hidden-from-group-leader' },
          { text: '0004 TypeScript monolith', link: '/docs/adr/0004-typescript-monolith-with-in-process-model' },
          { text: '0005 node-cron + worker', link: '/docs/adr/0005-node-cron-and-worker-thread-without-redis' },
          { text: '0006 LLM behind subsystem', link: '/docs/adr/0006-llm-point-suggestion-behind-subsystem' },
          { text: '0007 Close 30 days after end', link: '/docs/adr/0007-close-projects-30-days-after-end-date' },
        ],
      },
    ],
    search: { provider: 'local' },
    editLink: { pattern: `${REPO}/edit/main/:path`, text: 'Edit this page on GitHub' },
    socialLinks: [{ icon: 'github', link: REPO }],
  },
});
