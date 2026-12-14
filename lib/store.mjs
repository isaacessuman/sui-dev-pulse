// History storage on Netlify Blobs: free, built into the site, no keys to manage.
// The scheduled function is the only writer (every 5 min), so read-modify-write is safe.
// Keys: recent (last 24h of results), daily (per-day counts, 90 days), mig-last, mig-lastpass.
import { getStore } from '@netlify/blobs';

const KEEP_RECENT_MS = 24 * 3600e3;
const KEEP_DAYS = 90;

// Create the store on every call. Its access token comes from the current
// invocation, and warm function instances outlive it, so a cached store
// starts failing with "Token expired".
const s = () => getStore({ name: 'pulse', consistency: 'strong' });

// True on Netlify (functions get the Blobs context automatically).
export const storeEnabled = () => Boolean(process.env.NETLIFY_BLOBS_CONTEXT || globalThis.netlifyBlobsContext || process.env.NETLIFY);

const read = async (key, fallback) => (await s().get(key, { type: 'json' })) ?? fallback;
const write = (key, value) => s().setJSON(key, value);

export async function saveRun(run) {
  const at = run.startedAt;
  const rows = run.results.map((r) => ({
    run_at: at, check_id: r.id, status: r.status, latency_ms: r.latencyMs ?? null,
    detail: (r.detail || '').slice(0, 200),
    meta: { lagS: r.lagS ?? null, balanceSui: r.balanceSui ?? null, amountSui: r.amountSui ?? null, ...(r.rateLimited ? { rateLimited: true } : {}) },
  }));

  const cutoff = Date.now() - KEEP_RECENT_MS;
  const recent = (await read('recent', [])).filter((r) => Date.parse(r.run_at) >= cutoff);
  await write('recent', recent.concat(rows));

  // Daily counts. "unknown" (e.g. a site blocking our server) is left out so it doesn't lower uptime.
  const day = at.slice(0, 10);
  const daily = await read('daily', {});
  const d = (daily[day] ||= {});
  for (const r of rows) {
    if (r.status === 'unknown') continue;
    const c = (d[r.check_id] ||= { checks: 0, up: 0, degraded: 0, down: 0 });
    c.checks++; c[r.status]++;
  }
  const days = Object.keys(daily).sort();
  for (const k of days.slice(0, Math.max(0, days.length - KEEP_DAYS))) delete daily[k];
  await write('daily', daily);
}

export async function saveMigrations(m) {
  const row = { tested_at: m.testedAt, network: m.network, results: m.results };
  const lastPass = await read('mig-lastpass', {});
  for (const r of m.results) if (r.pass) lastPass[r.id] = m.testedAt;
  await Promise.all([write('mig-last', row), write('mig-lastpass', lastPass)]);
}

export const lastMigrationRun = () => read('mig-last', null);
export const lastPassPerMigration = () => read('mig-lastpass', {});

export async function recentResults(hours = 24) {
  const cutoff = Date.now() - hours * 3600e3;
  return (await read('recent', [])).filter((r) => Date.parse(r.run_at) >= cutoff);
}

// Same shape the page expects: [{check_id, day, checks, up, degraded, down}], oldest first.
export async function dailyUptime(days = KEEP_DAYS) {
  const daily = await read('daily', {});
  const out = [];
  for (const day of Object.keys(daily).sort().slice(-days)) {
    for (const [check_id, c] of Object.entries(daily[day])) out.push({ check_id, day, ...c });
  }
  return out;
}

