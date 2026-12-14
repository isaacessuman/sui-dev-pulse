// Local preview: runs the checks + migration tests and writes public/data/latest.json.
import { writeFileSync } from 'node:fs';
import { runChecks } from '../lib/checks.mjs';
import { runMigrationTests } from '../lib/migrations.mjs';
import { buildPayload } from '../lib/payload.mjs';

const migOnly = process.argv.includes('--migrations-only');
const mig = await runMigrationTests('testnet');
for (const r of mig.results) console.log(r.pass ? 'PASS' : 'FAIL', r.id, r.error || '');
if (!migOnly) {
  const run = await runChecks();
  for (const c of run.results) console.log(c.status.padEnd(9), c.name, '|', c.detail);
  const recent = run.results.map((c) => ({ run_at: run.startedAt, check_id: c.id, status: c.status, latency_ms: c.latencyMs }));
  writeFileSync(new URL('../public/data/latest.json', import.meta.url), JSON.stringify(buildPayload({ latestRun: run, recent, migrationRun: mig, source: 'local' }), null, 1));
  console.log('wrote public/data/latest.json');
}
if (mig.results.some((r) => !r.pass)) process.exitCode = 1;
