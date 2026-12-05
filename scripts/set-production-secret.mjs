import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

// The Vercel CLI receives the value through stdin. No secret is placed in argv.
const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const [releasePath, expectedProject, cliPath] = process.argv.slice(2);
if (!releasePath || !expectedProject?.startsWith('prj_') || !cliPath) {
  throw new Error('Usage: node scripts/set-production-secret.mjs <staged-directory> <verified-project-id> <vercel-cli-js>');
}
const stage = realpathSync(releasePath);
if (dirname(stage) !== join(root, '.local')) throw new Error('Select a staged project in .local.');
const linked = JSON.parse(readFileSync(join(stage, '.vercel', 'project.json'), 'utf8'));
if (linked.projectId !== expectedProject) throw new Error('Linked project ID did not match.');
const cli = resolve(cliPath);
const key = parseEnv(readFileSync(join(root, '.env'), 'utf8')).ZHIHU_ACCESS_SECRET?.trim();
if (!key) throw new Error('ZHIHU_ACCESS_SECRET is missing.');

const child = spawnSync(process.execPath, [
  cli, 'env', 'add', 'ZHIHU_ACCESS_SECRET', '--environment', 'production',
  '--type', 'secret', '--project', linked.projectId, '--yes', '--non-interactive',
], { cwd: stage, input: key, stdio: ['pipe', 'pipe', 'pipe'], timeout: 60_000 });
if (child.status !== 0) {
  // CLI output can depend on user configuration. Do not echo any part of it.
  throw new Error('Secret creation did not finish. Check project access, network or whether the production variable already exists.');
}
console.log('Production Secret created.');
