import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

for (const [folder, route] of [['admin-web', 'admin'], ['dealer-portal', 'dealer']]) {
  const cwd = path.join(root, 'apps', folder);
  const options = { cwd, stdio: 'inherit', shell: process.platform === 'win32' };
  execFileSync(npm, ['ci', '--include=dev'], options);
  execFileSync(npm, ['run', 'build'], {
    ...options,
    env: {
      ...process.env,
      VITE_API_MODE: 'real',
      VITE_API_BASE_URL: '/api/v1',
      VITE_BASE_PATH: `/${route}/`,
    },
  });
  const target = path.join(root, 'dist', 'public', route);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(path.join(cwd, 'dist'), target, { recursive: true });
}
