// Builds the JSON the page reads. Same shape locally and on Netlify.
import { MIGRATIONS, rpcRequestText, EXAMPLE_ADDRESS } from './migrations.mjs';
import { FIXES } from './fixes.mjs';

export function buildPayload({ latestRun, recent = [], daily = [], migrationRun = null, lastPass = {}, source }) {
  const byCheck = {};
  for (const r of recent) (byCheck[r.check_id] ||= []).push(r);
  const dailyBy = {};
  for (const d of daily) (dailyBy[d.check_id] ||= []).push({
    day: d.day, pct: d.checks ? Math.round(((d.up + d.degraded * 0.5) / d.checks) * 1000) / 10 : null,
    down: d.down, degraded: d.degraded, checks: d.checks,
  });
  const checks = latestRun.results.map((c) => {
    const hist = byCheck[c.id] || [];
    const up = hist.filter((h) => h.status === 'up').length, deg = hist.filter((h) => h.status === 'degraded').length;
    const known = hist.filter((h) => h.status !== 'unknown').length; // 'unknown' (e.g. site blocks us) doesn't count against uptime
    // Last time the status changed (so the page can say "down since 9:02 PM").
    let since = null;
    for (let i = hist.length - 1; i >= 0; i--) { if (hist[i].status !== c.status) break; since = hist[i].run_at; }
    return {
      ...c,
      since,
      uptime24h: known ? Math.round(((up + deg * 0.5) / known) * 1000) / 10 : null,
      history24h: hist.slice(-48).map((h) => ({ t: h.run_at, s: h.status, ms: h.latency_ms })),
      daily: dailyBy[c.id] || [],
    };
  });
  const migResults = Object.fromEntries((migrationRun?.results || []).map((r) => [r.id, r]));
  return {
    fixes: FIXES,
    generatedAt: new Date().toISOString(),
    source,
    lastRunAt: latestRun.startedAt,
    checks,
    migrations: {
      network: migrationRun?.network || 'testnet',
      testedAt: migrationRun?.tested_at || migrationRun?.testedAt || null,
      exampleAddress: EXAMPLE_ADDRESS,
      items: MIGRATIONS.map((m) => ({
        id: m.id, title: m.title, rpc: m.rpc, rpcRequest: rpcRequestText(m), graphql: m.graphql, note: m.note || null,
        pass: migResults[m.id]?.pass ?? null, error: migResults[m.id]?.error ?? null, lastPass: lastPass[m.id] || null,
      })),
    },
  };
}
