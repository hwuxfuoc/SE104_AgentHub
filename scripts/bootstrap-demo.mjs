import { execFileSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

if (process.env.DEMO_BOOTSTRAP !== '1') throw new Error('This bootstrap is only for the disposable demo environment');
const run = args => execFileSync(process.execPath, args, { stdio: 'inherit' });
run(['node_modules/prisma/build/index.js', 'migrate', 'deploy']);
const db = new PrismaClient();
try {
  // Never overwrite rules, passwords, or financial data on subsequent starts.
  if (await db.user.count() === 0) {
    run(['node_modules/tsx/dist/cli.mjs', 'src/database/seed.ts']);
  } else {
    console.log('Demo already contains users; preserving existing data (seed skipped).');
  }
} finally {
  await db.$disconnect();
}
