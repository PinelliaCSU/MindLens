import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';

const windows = process.platform === 'win32';
const env = { ...process.env, VERCEL_TELEMETRY_DISABLED: '1' };
if (windows && !env.HTTPS_PROXY) {
  // Mirror an already enabled loopback proxy for this CLI process only.
  const command = [
    "$s = Get-ItemProperty -LiteralPath 'HKCU:/Software/Microsoft/Windows/CurrentVersion/Internet Settings'",
    "if ($s.ProxyEnable -and $s.ProxyServer -match '^(127\\.0\\.0\\.1|localhost):[0-9]+$') { 'http://' + $s.ProxyServer }",
  ].join('\n');
  const proxy = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8', windowsHide: true }).stdout?.trim();
  if (proxy && /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(proxy)) {
    env.HTTPS_PROXY = proxy;
    env.HTTP_PROXY = proxy;
    env.NODE_USE_ENV_PROXY = '1';
  }
}

const cli = windows ? 'npx.cmd' : 'npx';
const prefix = ['--yes', 'vercel@68.3.0'];
const options = { env, shell: windows, windowsHide: true };
console.log('正在检查本机 Vercel 登录状态。首次运行可能需要下载官方 CLI。');
const status = spawnSync(cli, [...prefix, 'whoami', '--non-interactive'], { ...options, timeout: 90_000 });
if (status.status === 0) {
  console.log('当前已有 Vercel 授权，可返回项目继续部署。');
  process.exit(0);
}
console.log('请在 Vercel 官方页面核对设备码并授权。新账号请选择免费 Hobby。完成后保留本窗口，等待登录成功提示。');
const child = spawn(cli, [...prefix, 'login', '--no-color'], { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
let opened = false;
for (const stream of [child.stdout, child.stderr]) {
  const lines = createInterface({ input: stream });
  lines.on('line', (line) => {
    const url = line.match(/https:\/\/vercel\.com\/oauth\/device\?user_code=[A-Z0-9-]+/)?.[0];
    if (url && !opened) {
      opened = true;
      console.log('本次授权链接（仅限本人使用）：', url);
      if (windows) {
        const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true });
        browser.on('error', () => console.log('请在浏览器中打开上方链接。'));
        browser.unref();
      }
    }
  });
}
child.on('error', () => { console.error('无法启动 CLI，请检查 Node.js 与 npm 是否可用。'); process.exitCode = 1; });
child.on('close', (code) => {
  console.log(code === 0 ? '登录成功，可返回项目继续部署。' : '本次设备登录未完成。再次打开启动文件即可取得新的授权链接。');
  process.exitCode = code === 0 ? 0 : 1;
});
