// Joins spec/07-api.md with the routers in server/src at build time, so this page shows what the
// code really serves and which spec endpoints are still missing.
import { globSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(import.meta.url), '../../..');

export type Endpoint = {
  module: string;
  uc: string;
  method: string;
  path: string;
  access: string;
  file: string | null;
  serviceCall: string | null;
  inSpec: boolean;
};

type Route = { method: string; path: string; file: string; serviceCall: string | null };

// "/groups/:groupId/x" and "/groups/:id/x" are the same route.
const key = (method: string, path: string) =>
  `${method} ${path.split('?')[0].replace(/:[A-Za-z]+/g, ':')}`;

function codeRoutes(): Route[] {
  const files = globSync('server/src/**/controller/*.ts', { cwd: root }).filter(
    (f) => !f.endsWith('.test.ts'),
  );
  const routes: Route[] = [];
  for (const file of files) {
    const text = readFileSync(resolve(root, file), 'utf8');
    const consts = Object.fromEntries(
      [...text.matchAll(/const (\w+) = '([^']+)'/g)].map((m) => [m[1], m[2]]),
    );
    // First argument: a literal path, a template using constants, or a constant (`router.get(path, …)`).
    const calls = [
      ...text.matchAll(/router\.(get|post|put|patch|delete)\(\s*(?:(['`])(.+?)\2|(\w+)\s*,)/gs),
    ];
    calls.forEach((m, i) => {
      const body = text.slice(m.index, calls[i + 1]?.index ?? text.length);
      routes.push({
        method: m[1].toUpperCase(),
        path: (m[3] ?? `\${${m[4]}}`).replace(/\$\{(\w+)\}/g, (_, name: string) => consts[name] ?? name),
        file,
        serviceCall: body.match(/service\.(\w+)\(/)?.[1] ?? null,
      });
    });
  }
  return routes;
}

function specRoutes() {
  const rows: Omit<Endpoint, 'file' | 'serviceCall' | 'inSpec'>[] = [];
  let module = '';
  for (const line of readFileSync(resolve(root, 'spec/07-api.md'), 'utf8').split('\n')) {
    const heading = line.match(/^### (.+)/);
    if (heading) module = heading[1];
    const row = line.match(
      /^\| (\w+) \| (GET|POST|PUT|PATCH|DELETE) \| `([^`]+)` \|[^|]*\|[^|]*\| ([^|]+) \|/,
    );
    if (row) rows.push({ module, uc: row[1], method: row[2], path: row[3], access: row[4].trim() });
  }
  return rows;
}

export default {
  watch: ['../../spec/07-api.md', '../../server/src/**/controller/*.ts'],
  load(): Endpoint[] {
    const code = new Map(codeRoutes().map((r) => [key(r.method, r.path), r]));
    const rows: Endpoint[] = specRoutes().map((s) => {
      const route = code.get(key(s.method, s.path));
      code.delete(key(s.method, s.path));
      return { ...s, file: route?.file ?? null, serviceCall: route?.serviceCall ?? null, inSpec: true };
    });
    for (const r of code.values()) {
      rows.push({ module: 'Not in spec', uc: '', access: '', inSpec: false, ...r });
    }
    return rows.map((r) => ({ ...r, file: r.file && relative(root, resolve(root, r.file)) }));
  },
};
