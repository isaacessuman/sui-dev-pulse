// Tiny Supabase REST client (no SDK). Server side only: uses the service role key.
const URL_ = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const storeEnabled = () => Boolean(URL_ && KEY);

async function sb(path, init = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json',
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`supabase ${path}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export async function saveRun(run) {
  const rows = run.results.map((r) => ({
    run_at: run.startedAt, check_id: r.id, status: r.status,
    latency_ms: r.latencyMs ?? null, detail: (r.detail || '').slice(0, 300),
    meta: { lagS: r.lagS ?? null, balanceSui: r.balanceSui ?? null, amountSui: r.amountSui ?? null },
  }));
  await sb('check_results', { method: 'POST', body: JSON.stringify(rows), headers: { prefer: 'return=minimal' } });
}

export async function saveMigrations(m) {
  await sb('migration_runs', {
    method: 'POST', headers: { prefer: 'return=minimal' },
    body: JSON.stringify({ tested_at: m.testedAt, network: m.network, results: m.results }),
  });
}

export async function lastMigrationRun() {
  const rows = await sb('migration_runs?select=tested_at,network,results&order=tested_at.desc&limit=1');
  return rows?.[0] || null;
}

export async function lastPassPerMigration() {
  // Most recent passing time per example over the last 50 runs.
  const rows = await sb('migration_runs?select=tested_at,results&order=tested_at.desc&limit=50');
  const out = {};
  for (const row of rows || []) for (const r of row.results) if (r.pass && !out[r.id]) out[r.id] = row.tested_at;
  return out;
}

export async function recentResults(hours = 24) {
  const since = new Date(Date.now() - hours * 3600e3).toISOString();
  return sb(`check_results?select=run_at,check_id,status,latency_ms,detail,meta&run_at=gte.${since}&order=run_at.asc&limit=10000`);
}

export async function dailyUptime(days = 90) {
  return sb('rpc/daily_uptime', { method: 'POST', body: JSON.stringify({ days }) });
}

export async function prune() {
  await sb('rpc/prune_old_results', { method: 'POST', body: '{}' });
}
