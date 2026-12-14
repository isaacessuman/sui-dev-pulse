// Sui Dev Pulse: read-only health checks for the services Sui devs actually hit.
// Nothing here signs a transaction, requests coins, or uses a private key.
import http2 from 'node:http2';

const NETWORKS = ['mainnet', 'testnet', 'devnet'];
const TIMEOUT_MS = 5000;     // keep every request short so a run fits Netlify's function limits
const SLOW_MS = 3000;          // slower than this = degraded
const LAG_DEGRADED_S = 30;     // GraphQL/faucet checkpoint older than this = degraded
const LAG_DOWN_S = 120;        // older than this = down
const FAUCET_LOW_SUI = { testnet: 1000, devnet: 1000 };
// Known faucet addresses (read from /v3/challenge, Dec 13 2026), so the balance can be read in parallel.
const FAUCET_ADDRESS = {
  testnet: '0x059e21c19f9a8233f4fcbc11fba713c022dcf9d3632961b7ac7836a9ffa8d94f',
  devnet: '0x7d20dcdb2bca4f508ea9613994683eb4e76e9c4ed371169677c1be02aaf0b58e',
};
const PROBE_ADDRESS = '0x' + '0'.repeat(63) + '1'; // used only to read a faucet challenge; never receives anything

const now = () => Date.now();

async function timed(fn) {
  const t0 = now();
  try {
    const value = await fn();
    return { value, ms: now() - t0 };
  } catch (err) {
    return { error: err?.name === 'TimeoutError' || err?.name === 'AbortError' ? 'timeout' : String(err?.message || err), ms: now() - t0 };
  }
}

async function getJson(url, init = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}

function gql(network, query) {
  return getJson(`https://graphql.${network}.sui.io/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query }),
  });
}

// Public endpoints throttle heavy callers. A throttled reply means "we got rate limited", not "it's down".
const RATE_LIMIT_NOTE = 'Rate limited: the public endpoint throttled our checker. This is not an outage.';
const isRateLimited = (httpStatus, text = '') =>
  httpStatus === 429 || /rate.?limit|too many requests|resource.?exhausted/i.test(String(text));
const rateLimited = (base, latencyMs, code) =>
  ({ ...base, status: 'unknown', rateLimited: true, latencyMs, detail: `${RATE_LIMIT_NOTE} (${code})` });

function grade({ ok, ms, lagS }) {
  if (!ok) return 'down';
  if (lagS != null && lagS > LAG_DOWN_S) return 'down';
  if ((lagS != null && lagS > LAG_DEGRADED_S) || ms > SLOW_MS) return 'degraded';
  return 'up';
}

async function checkGraphql(network) {
  const r = await timed(() => gql(network, '{ checkpoint { sequenceNumber timestamp } }'));
  const cp = r.value?.json?.data?.checkpoint;
  const ok = !r.error && r.value?.status === 200 && !!cp;
  const lagS = cp ? Math.max(0, Math.round((now() - Date.parse(cp.timestamp)) / 1000)) : null;
  const base = { id: `graphql-${network}`, group: 'GraphQL', name: `GraphQL (${network})`, network, checkpoint: null };
  if (!ok && !r.error && isRateLimited(r.value?.status, r.value?.json?.errors?.[0]?.message || r.value?.text)) {
    return rateLimited(base, r.ms, `HTTP ${r.value?.status}`);
  }
  return {
    id: `graphql-${network}`, group: 'GraphQL', name: `GraphQL (${network})`, network,
    status: grade({ ok, ms: r.ms, lagS }), latencyMs: r.ms, lagS,
    detail: ok ? `checkpoint ${cp.sequenceNumber}, ${lagS}s behind live`
      : (r.error || r.value?.json?.errors?.[0]?.message || `HTTP ${r.value?.status}`),
    checkpoint: cp?.sequenceNumber ?? null,
  };
}

function grpcServiceInfo(network) {
  // Raw gRPC call: empty GetServiceInfoRequest (5-byte frame: no compression, length 0).
  return new Promise((resolve, reject) => {
    const client = http2.connect(`https://fullnode.${network}.sui.io`);
    const timer = setTimeout(() => { client.destroy(); reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })); }, TIMEOUT_MS);
    client.on('error', (e) => { clearTimeout(timer); reject(e); });
    const req = client.request({
      ':method': 'POST', ':path': '/sui.rpc.v2.LedgerService/GetServiceInfo',
      'content-type': 'application/grpc', te: 'trailers',
    });
    let httpStatus = 0, grpcStatus = null, grpcMessage = '', bytes = 0;
    req.on('response', (h) => { httpStatus = h[':status']; if (h['grpc-status'] != null) grpcStatus = Number(h['grpc-status']); });
    req.on('trailers', (t) => { grpcStatus = Number(t['grpc-status']); grpcMessage = t['grpc-message'] || ''; });
    req.on('data', (c) => { bytes += c.length; });
    req.on('end', () => { clearTimeout(timer); client.close(); resolve({ httpStatus, grpcStatus, grpcMessage, bytes }); });
    req.on('error', (e) => { clearTimeout(timer); client.destroy(); reject(e); });
    req.end(Buffer.from([0, 0, 0, 0, 0]));
  });
}

async function checkGrpc(network) {
  const r = await timed(() => grpcServiceInfo(network));
  const ok = !r.error && r.value?.httpStatus === 200 && r.value?.grpcStatus === 0 && r.value?.bytes > 5;
  // grpc-status 8 = RESOURCE_EXHAUSTED, gRPC's "too many requests".
  if (!ok && !r.error && (r.value?.grpcStatus === 8 || isRateLimited(r.value?.httpStatus, r.value?.grpcMessage))) {
    return rateLimited({ id: `grpc-${network}`, group: 'gRPC', name: `gRPC full node (${network})`, network }, r.ms,
      r.value?.grpcStatus === 8 ? 'grpc-status 8' : `HTTP ${r.value?.httpStatus}`);
  }
  return {
    id: `grpc-${network}`, group: 'gRPC', name: `gRPC full node (${network})`, network,
    status: grade({ ok, ms: r.ms }), latencyMs: r.ms,
    detail: ok ? 'GetServiceInfo OK' : (r.error || `HTTP ${r.value?.httpStatus}, grpc-status ${r.value?.grpcStatus} ${r.value?.grpcMessage}`.trim()),
  };
}

async function checkFaucet(network, liveCheckpoint) {
  // GET /v3/challenge is free: it returns a proof-of-work challenge and pays nothing.
  const balanceOf = (addr) => timed(() => gql(network, `{ address(address:"${addr}") { balance(coinType:"0x2::sui::SUI") { totalBalance } } }`));
  const [r, known] = await Promise.all([
    timed(() => getJson(`https://faucet.${network}.sui.io/v3/challenge?recipient=${PROBE_ADDRESS}`)),
    balanceOf(FAUCET_ADDRESS[network]),
  ]);
  const c = r.value?.json;
  const ok = !r.error && r.value?.status === 200 && !!c?.checkpointSeq && c?.network === network;
  if (!ok && !r.error && isRateLimited(r.value?.status, c?.error || c?.code || r.value?.text)) {
    return rateLimited({ id: `faucet-${network}`, group: 'Faucet', name: `Faucet (${network})`, network, balanceSui: null, amountSui: null, checkpointsBehind: null },
      r.ms, `HTTP ${r.value?.status}`);
  }
  let balanceSui = null, behind = null;
  if (ok && c.faucetAddress) {
    // If the faucet moved to a new address, read that one instead.
    const b = c.faucetAddress === FAUCET_ADDRESS[network] ? known : await balanceOf(c.faucetAddress);
    const raw = b.value?.json?.data?.address?.balance?.totalBalance;
    try { if (raw != null) balanceSui = Number(BigInt(raw)) / 1e9; } catch { /* unexpected value: leave unknown */ }
  }
  if (ok && liveCheckpoint != null) behind = Number(liveCheckpoint) - Number(c.checkpointSeq);
  let status = grade({ ok, ms: r.ms });
  const notes = [];
  if (ok) {
    notes.push(`challenge OK, pays ${Number(c.amountMist) / 1e9} SUI per request`);
    if (c.expectedAttempts) notes.push(`~${Number(c.expectedAttempts).toLocaleString('en-US')} proof-of-work attempts`);
    if (balanceSui != null) notes.push(`faucet holds ${Math.floor(balanceSui).toLocaleString('en-US')} SUI`);
    if (balanceSui != null && balanceSui < FAUCET_LOW_SUI[network]) { status = 'degraded'; notes.push('LOW FUNDS'); }
    if (balanceSui != null && balanceSui < 1) status = 'down'; // can't pay even one request
  }
  return {
    id: `faucet-${network}`, group: 'Faucet', name: `Faucet (${network})`, network,
    status, latencyMs: r.ms, balanceSui, checkpointsBehind: behind,
    amountSui: ok ? Number(c.amountMist) / 1e9 : null,
    detail: ok ? notes.join(' · ') : (r.error || c?.error || c?.code || `HTTP ${r.value?.status}`),
  };
}

async function checkHttp(id, group, name, network, url, expect = (s) => s === 200) {
  const r = await timed(async () => {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'follow' });
    await res.arrayBuffer();
    return res.status;
  });
  const ok = !r.error && expect(r.value);
  if (!r.error && r.value === 429) return rateLimited({ id, group, name, network }, r.ms, 'HTTP 429');
  // 403 = the site's bot protection refused our server, not proof that it's down for people.
  if (!r.error && r.value === 403) {
    return { id, group, name, network, status: 'unknown', latencyMs: r.ms, detail: `HTTP ${r.value}: the site blocks automated checks from our server, so we can't tell` };
  }
  return { id, group, name, network, status: grade({ ok, ms: r.ms }), latencyMs: r.ms, detail: ok ? `HTTP ${r.value}` : (r.error || `HTTP ${r.value}`) };
}

async function checkOfficial() {
  const r = await timed(() => getJson('https://status.sui.io/api/v2/summary.json'));
  const j = r.value?.json;
  const ok = !r.error && !!j?.status;
  return {
    id: 'official-status', group: 'Official', name: 'status.sui.io (validators + public RPC)', network: 'all',
    status: !ok ? 'unknown' : j.status.indicator === 'none' ? 'up' : ['minor', 'maintenance'].includes(j.status.indicator) ? 'degraded' : 'down',
    latencyMs: r.ms,
    detail: ok ? j.status.description + (j.incidents?.length ? ` · ${j.incidents.length} open incident(s)` : '') : (r.error || 'unreachable'),
  };
}

export async function runChecks() {
  const startedAt = new Date().toISOString();
  const graphql = await Promise.all(NETWORKS.map(checkGraphql));
  const live = Object.fromEntries(graphql.map((g) => [g.network, g.checkpoint]));
  const rest = await Promise.all([
    ...NETWORKS.map(checkGrpc),
    checkFaucet('testnet', live.testnet),
    checkFaucet('devnet', live.devnet),
    checkHttp('walrus-agg-testnet', 'Walrus', 'Walrus aggregator (testnet)', 'testnet', 'https://aggregator.walrus-testnet.walrus.space/v1/api'),
    checkHttp('walrus-pub-testnet', 'Walrus', 'Walrus publisher (testnet)', 'testnet', 'https://publisher.walrus-testnet.walrus.space/v1/api'),
    checkHttp('walrus-agg-mainnet', 'Walrus', 'Walrus aggregator (mainnet)', 'mainnet', 'https://aggregator.walrus-mainnet.walrus.space/v1/api'),
    checkHttp('explorer-suiscan-testnet', 'Explorers', 'Suiscan (testnet page loads)', 'testnet', 'https://suiscan.xyz/testnet/home'),
    checkHttp('explorer-suivision-testnet', 'Explorers', 'SuiVision (testnet page loads)', 'testnet', 'https://testnet.suivision.xyz'),
    checkHttp('faucet-web', 'Faucet', 'faucet.sui.io web page', 'all', 'https://faucet.sui.io/'),
    checkOfficial(),
  ]);
  const results = [...graphql, ...rest].map(({ checkpoint, ...r }) => r);
  return { startedAt, finishedAt: new Date().toISOString(), results };
}
