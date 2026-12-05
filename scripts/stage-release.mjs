import { execFileSync } from 'node:child_process';
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Return only the new directory on stdout, so deployment commands can capture it.
const root = fileURLToPath(new URL('../', import.meta.url));
execFileSync(process.execPath, [join(root, 'scripts/check-secrets.mjs')], {
  cwd: root,
  stdio: ['ignore', 2, 2],
});

const base = join(root, '.local');
mkdirSync(base, { recursive: true });
const stage = mkdtempSync(join(base, 'release-'));

function copy(name) {
  const source = join(root, name);
  if (!lstatSync(source).isFile()) throw new Error(`Expected a regular file: ${name}`);
  const destination = join(stage, name);
  mkdirSync(dirname(destination), { recursive: true });
  copyFileSync(source, destination);
}

function copyTree(folder, permitted) {
  if (!lstatSync(join(root, folder)).isDirectory()) throw new Error(`Expected a directory: ${folder}`);
  for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
    const file = join(folder, entry.name);
    if (entry.isDirectory()) {
      copyTree(file, permitted);
    } else if (entry.isFile() && permitted.test(file.replaceAll('\\', '/'))) {
      copy(file);
    }
  }
}

for (const file of ['package.json', 'package-lock.json', 'next.config.ts', 'tsconfig.json', 'vercel.json', '.vercelignore']) copy(file);
copyTree('app', /\.(tsx?|css)$/);
copyTree('components', /\.tsx?$/);
copyTree('lib', /(?:\.ts$|^lib\/cases\/[\w-]+\.json$)/);
copyTree('public', /\.(ico|png|svg|webp|woff2)$/);

console.log(resolve(stage));
