// Runs every 5 minutes on Netlify. Read-only checks; results go to Supabase.
import { runChecks } from '../../lib/checks.mjs';
import { runMigrationTests } from '../../lib/migrations.mjs';
import { storeEnabled, saveRun, saveMigrations, prune } from '../../lib/store.mjs';

export default async () => {
  if (!storeEnabled()) return new Response('store not configured', { status: 500 });
  const run = await runChecks();
  await saveRun(run);
  const d = new Date();
  if (d.getUTCMinutes() < 5) {                       // hourly
    await saveMigrations(await runMigrationTests('testnet'));
    if (d.getUTCHours() === 4) await prune();        // daily
  }
  return new Response('ok');
};

export const config = { schedule: '*/5 * * * *' };
