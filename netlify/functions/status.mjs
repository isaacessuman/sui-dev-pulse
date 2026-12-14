// GET /api/status: what the page shows. Reads stored history; falls back to a live run.
import { runChecks } from '../../lib/checks.mjs';
import { runMigrationTests } from '../../lib/migrations.mjs';
import { storeEnabled, recentResults, dailyUptime, lastMigrationRun, lastPassPerMigration } from '../../lib/store.mjs';
import { buildPayload } from '../../lib/payload.mjs';

const json = (body, maxAge = 60) => new Response(JSON.stringify(body), {
  headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${maxAge}`, 'access-control-allow-origin': '*' },
});

export default async () => {
  try {
    if (!storeEnabled()) throw new Error('no store');
    const [recent, daily, migrationRun, lastPass] = await Promise.all([recentResults(24), dailyUptime(90), lastMigrationRun(), lastPassPerMigration()]);
    if (!recent?.length) throw new Error('no data yet');
    const lastAt = recent[recent.length - 1].run_at;
    const latest = recent.filter((r) => r.run_at === lastAt);
    const { results: names } = await import('../../lib/names.mjs').then((m) => ({ results: m.NAMES }));
    const latestRun = {
      startedAt: lastAt,
      results: latest.map((r) => ({ id: r.check_id, ...(names[r.check_id] || { name: r.check_id, group: 'Other' }), status: r.status, latencyMs: r.latency_ms, detail: r.detail, ...(r.meta || {}) })),
    };
    return json(buildPayload({ latestRun, recent, daily, migrationRun, lastPass, source: 'history' }));
  } catch (e) {
    console.error('history read failed, running live:', e?.message || e);
    // No usable history: run live, but give up before Netlify's ~10s limit rather than hang.
    try {
      const deadline = new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000));
      const [latestRun, mig] = await Promise.race([Promise.all([runChecks(), runMigrationTests('testnet')]), deadline]);
      return json(buildPayload({ latestRun, migrationRun: mig, source: 'live' }), 30);
    } catch {
      return new Response(JSON.stringify({ error: 'Checks are taking too long right now. Try again in a minute.' }), {
        status: 503, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' },
      });
    }
  }
};

export const config = { path: '/api/status' };
