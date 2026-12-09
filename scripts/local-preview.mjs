import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const configFile = '.local-preview/config.json';
if (process.argv.includes('--init')) {
  if (existsSync(configFile)) throw new Error('Sandbox already initialized; run npm run preview:local');
  const url = new URL(process.env.DATABASE_URL || '');
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('PostgreSQL DATABASE_URL required');
  const db = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  try {
    const [version] = await db.$queryRawUnsafe('SHOW server_version_num');
    if (Number(version.server_version_num) < 180000 || Number(version.server_version_num) >= 190000) {
      throw new Error('Local sandbox requires PostgreSQL 18');
    }
    const schema = `agenthub_preview_${randomBytes(8).toString('hex')}`;
    await db.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    url.searchParams.set('schema', schema);
    const config = { DATABASE_URL: url.toString(), JWT_SECRET: randomBytes(48).toString('hex'), HOST: '127.0.0.1', PORT: process.env.PORT || '4000', NODE_ENV: 'production' };
    const env = { ...process.env, ...config };
    execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { env, stdio: 'inherit' });
    execFileSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'src/database/seed.ts'], { env, stdio: 'inherit' });
    mkdirSync('.local-preview', { recursive: true });
    writeFileSync(configFile, JSON.stringify(config, null, 2), { mode: 0o600 });
    console.log('Sandbox initialized. Start with npm run preview:local');
  } finally { await db.$disconnect(); }
} else {
  if (!existsSync(configFile)) throw new Error('Set DATABASE_URL and run npm run preview:local -- --init first');
  const config = JSON.parse(readFileSync(configFile, 'utf8'));
  const child = spawn(process.execPath, ['dist/server.js'], { env: { ...process.env, ...config }, stdio: 'inherit' });
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
  child.on('exit', code => process.exit(code ?? 1));
}
