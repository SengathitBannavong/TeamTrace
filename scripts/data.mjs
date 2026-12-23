// Switches the local database between demo data and real data (docs/guide/demo.md → Demo data and real data).
//   npm run real              go to the real data; the first time: an empty system with the Admin and Instructor accounts
//   npm run real -- --new     go to an empty system again
//   npm run backup            go back to the demo data
//   npm run backup -- --save  keep the current data as the one to go back to
//   npm run backup -- <file>  restore a chosen file of backups/
// Every command saves the current data first.
import { execFileSync } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readdirSync, renameSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const { NODE_ENV, POSTGRES_USER: user = 'postgres', POSTGRES_DB: db = 'teamtrace' } = process.env;
const DIR = resolve(import.meta.dirname, '../backups');
const [mode, arg] = process.argv.slice(2);

function fail(message) {
  console.error(message);
  process.exit(1);
}

const pg = (args, stdio = ['ignore', 'pipe', 'inherit']) =>
  execFileSync('docker', ['compose', 'exec', '-T', 'db', ...args], { stdio });
const sql = (query) =>
  pg(['psql', '-U', user, '-d', db, '-v', 'ON_ERROR_STOP=1', '-qAt', '-1', '-c', query])
    .toString()
    .trim();
const summary = () =>
  sql(`SELECT (SELECT count(*) FROM project) || ' Projects, '
    || (SELECT count(*) FROM app_user WHERE role = 'STUDENT') || ' Students, '
    || (SELECT count(*) FROM git_commit) || ' commits'`);

// Reads the whole file back, so a cut-off dump is never trusted.
function check(file) {
  const fd = openSync(file, 'r');
  try {
    pg(['pg_restore', '-f', '/dev/null'], [fd, 'ignore', 'inherit']);
  } finally {
    closeSync(fd);
  }
}

const isDemo = () =>
  sql(`SELECT count(*) FROM app_user WHERE email = 'student01@seed.teamtrace.test'`) === '1';
const newest = (kind) =>
  (statSync(DIR, { throwIfNoEntry: false }) ? readdirSync(DIR).sort() : [])
    .filter((f) => f.startsWith(`${kind}-`) && f.endsWith('.dump'))
    .map((f) => join(DIR, f))
    .at(-1);

// demo-…: the demo data to go back to. real-…: anything without the seed's Students.
// undo-…: demo data somebody already played with; never restored unless its file is named.
function save(keep = false) {
  const kind = !isDemo() ? 'real' : keep || !newest('demo') ? 'demo' : 'undo';
  const time = new Date().toISOString().replace(/\D/g, '').slice(0, 17);
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const file = join(DIR, `${kind}-${time}.dump`);
  const fd = openSync(`${file}.part`, 'wx', 0o600);
  try {
    pg(['pg_dump', '-U', user, '-Fc', db], ['ignore', fd, 'inherit']);
  } finally {
    closeSync(fd);
  }
  check(`${file}.part`);
  renameSync(`${file}.part`, file);
  console.log(`Saved   ${summary()} → ${file}`);
}

function restore(file) {
  if (!statSync(file, { throwIfNoEntry: false })) fail(`No such file: ${file}`);
  check(file);
  save();
  const fd = openSync(file, 'r');
  try {
    // One transaction: when it fails, the current data stays.
    const options = ['--clean', '--if-exists', '--single-transaction', '--no-owner'];
    pg(['pg_restore', '-U', user, '-d', db, ...options], [fd, 'inherit', 'inherit']);
  } finally {
    closeSync(fd);
  }
  console.log(`Now     ${summary()} ← ${file}`);
}

function empty() {
  const staff = sql(`SELECT count(DISTINCT role) FROM app_user WHERE role <> 'STUDENT'`);
  if (staff !== '2') fail('No Admin and Instructor accounts to keep. Run `npm run seed` first.');
  save();
  // Everything else belongs to a Project; `indicator` holds fixed rows and stays.
  sql(`SET client_min_messages = warning; TRUNCATE project, linked_github_account, notification CASCADE;
    DELETE FROM app_user WHERE role = 'STUDENT'`);
  console.log(`Now     ${summary()}. Admin and Instructor accounts stay; Students register again.`);
}

// The failed command already said why; the stack adds nothing.
process.on('uncaughtException', (error) => fail(`Stopped: ${error.message}`));
if (NODE_ENV === 'production') fail('Refusing to run: NODE_ENV is production.');

const file = arg && !arg.startsWith('--') ? resolve(process.env.INIT_CWD ?? '.', arg) : undefined;
if (mode === 'real' && arg === '--new') {
  empty();
} else if (mode === 'real' && !arg) {
  if (!isDemo()) fail('This is the real data already. To start empty: npm run real -- --new');
  if (newest('real')) restore(newest('real'));
  else empty();
} else if (mode === 'backup' && arg === '--save') {
  save(true);
} else if (mode === 'backup' && (file || !arg)) {
  const from = file ?? newest('demo');
  if (!from) fail('No demo data saved yet: `npm run real` or `npm run backup -- --save` saves it.');
  restore(from);
} else {
  fail('Usage: npm run real [-- --new] | npm run backup [-- --save | -- <file>]');
}
