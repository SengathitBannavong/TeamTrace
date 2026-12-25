// npm run test:db: runs the PostgreSQL tests on a new, empty database in the local container, then drops it.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
// Never DATABASE_URL: it may point to the deployed database.
const {
  POSTGRES_USER: user = 'postgres',
  POSTGRES_PASSWORD: password = 'postgres',
  POSTGRES_PORT: port = '5432',
} = process.env;
const name = `teamtrace_test_${process.pid}`;
const url = new URL(`postgresql://localhost:${port}/${name}`);
url.username = user;
url.password = password;

const pg = (args, input) =>
  execFileSync('docker', ['compose', 'exec', '-T', 'db', ...args], {
    cwd: root,
    input,
    stdio: [input ? 'pipe' : 'ignore', 'ignore', 'inherit'],
  });

pg(['createdb', '-U', user, name]);
try {
  const ddl = readFileSync(resolve(root, 'db/ddl.sql'));
  pg(['psql', '-U', user, '-d', name, '-q', '-v', 'ON_ERROR_STOP=1'], ddl);
  const run = spawnSync('npm', ['run', 'test:db', '-w', 'server'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, TEST_DATABASE_URL: url.href },
  });
  process.exitCode = run.status ?? 1;
} finally {
  pg(['dropdb', '-U', user, '--force', name]);
}
