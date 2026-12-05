import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseEnv } from 'node:util';

// Only report counts and paths. Never include matching lines or values.
const root = process.cwd();
const keys = new Set();
for (const name of readdirSync(root).filter(name => /^\.env(?:\.|$)/.test(name) && name !== '.env.example')) {
  const entries = Object.entries(parseEnv(readFileSync(name, 'utf8')));
  for (const [key, value] of entries) {
    if (/SECRET|PASSWORD|API_KEY|TOKEN/.test(key) && value.length > 5) keys.add(value);
  }
}
for (const name of ['ZHIHU_ACCESS_SECRET', 'MODEL_API_KEY', 'OPENAI_API_KEY']) {
  if (process.env[name]?.length > 5) keys.add(process.env[name]);
}
const patterns = [...keys].flatMap(key => [...new Set([key, encodeURIComponent(key), Buffer.from(key).toString('base64')])].map(value => Buffer.from(value)));
const failures = new Set();
const files = new Set();
function gitPaths(args) {
  return execFileSync('git', ['ls-files', '-z', ...args], { maxBuffer: 64 * 1024 * 1024 }).toString().split('\0').filter(Boolean);
}
const candidates = existsSync('.git') ? gitPaths(['--cached', '--others', '--exclude-standard']) : [];
for (const name of candidates) {
  if (/(^|\/)\.env(?:\.|$)/.test(name) && !name.endsWith('.env.example')) failures.add(name);
  else if (existsSync(name)) files.add(name);
}
function collect(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) collect(file);
    if (entry.isFile()) files.add(relative(root, resolve(file)).replaceAll('\\', '/'));
  }
}
for (const dir of ['app', 'lib', 'components', 'public', 'docs', 'submission', '.next/static', '.next/server', 'logs']) collect(dir);
for (const name of files) {
  const bytes = readFileSync(name);
  if (patterns.some(pattern => bytes.includes(pattern))) failures.add(name);
}
if (failures.size) {
  console.error('发现敏感配置或密钥匹配。请从发布物移除以下文件：', [...failures].join(', '));
  process.exitCode = 1;
} else {
  console.log(`已检查 ${files.size} 个候选仓库、构建和交付文件；已载入 ${keys.size} 个本地秘密用于比对。未检出匹配。`);
}
