// Runs every 5 minutes on Netlify. Read-only checks; results go to Netlify Blobs.
import { runChecks } from '../../lib/checks.mjs';
import { runMigrationTests } from '../../lib/migrations.mjs';
import { storeEnabled, saveRun, saveMigrations, lastMigrationRun } from '../../lib/store.mjs';

export default async () => {
  if (!storeEnabled()) return new Response('store not configured', { status: 500 });
  try {
    const run = await runChecks();
    await saveRun(run);
    // About hourly, or right away if nothing has been tested yet (fresh deploy).
    const last = await lastMigrationRun();
    if (!last || Date.now() - Date.parse(last.tested_at) > 55 * 60e3) {
      await saveMigrations(await runMigrationTests('testnet'));
    }
    return new Response('ok');
  } catch (e) {
    console.error('check run failed:', e?.message || e); // shows up in Netlify function logs
    throw e;
  }
};

export const config = { schedule: '*/5 * * * *' };
