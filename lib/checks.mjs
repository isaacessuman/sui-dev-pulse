// Sui Dev Pulse: read-only health checks for the services Sui devs actually hit.
// Nothing here signs a transaction, requests coins, or uses a private key.
import http2 from 'node:http2';

const NETWORKS = ['mainnet', 'testnet', 'devnet'];
const TIMEOUT_MS = 10000;
const SLOW_MS = 3000;          // slower than this = degraded
const LAG_DEGRADED_S = 30;     // GraphQL/faucet checkpoint older than this = degraded
const LAG_DOWN_S = 120;        // older than this = down
const FAUCET_LOW_SUI = { testnet: 1000, devnet: 1000 };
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
  return {
    id: `grpc-${network}`, group: 'gRPC', name: `gRPC full node (${network})`, network,
    status: grade({ ok, ms: r.ms }), latencyMs: r.ms,
    detail: ok ? 'GetServiceInfo OK' : (r.error || `HTTP ${r.value?.httpStatus}, grpc-status ${r.value?.grpcStatus} ${r.value?.grpcMessage}`.trim()),
  };
}

async function checkFaucet(network, liveCheckpoint) {
  // GET /v3/challenge is free: it returns a proof-of-work challenge and pays nothing.
  const r = await timed(() => getJson(`https://faucet.${network}.sui.io/v3/challenge?recipient=${PROBE_ADDRESS}`));
  const c = r.value?.json;
  const ok = !r.error && r.value?.status === 200 && !!c?.checkpointSeq && c?.network === network;
  let balanceSui = null, behind = null;
  if (ok && c.faucetAddress) {
    const b = await timed(() => gql(network, `{ address(address:"${c.faucetAddress}") { balance(coinType:"0x2::sui::SUI") { totalBalance } } }`));
    const raw = b.value?.json?.data?.address?.balance?.totalBalance;
    if (raw != null) balanceSui = Number(BigInt(raw) / 1000000000n);
  }
  if (ok && liveCheckpoint != null) behind = Number(liveCheckpoint) - Number(c.checkpointSeq);
  let status = grade({ ok, ms: r.ms });
  const notes = [];
  if (ok) {
    notes.push(`challenge OK, pays ${Number(c.amountMist) / 1e9} SUI per request`);
    if (c.expectedAttempts) notes.push(`~${Number(c.expectedAttempts).toLocaleString('en-US')} proof-of-work attempts`);
    if (balanceSui != null) notes.push(`faucet holds ${balanceSui.toLocaleString('en-US')} SUI`);
    if (balanceSui != null && balanceSui < FAUCET_LOW_SUI[network]) { status = 'degraded'; notes.push('LOW FUNDS'); }
    if (balanceSui === 0) status = 'down';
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
  // 403/429 = the site's bot protection refused our server, not proof that it's down for people.
  if (!r.error && (r.value === 403 || r.value === 429)) {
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
    status: !ok ? 'unknown' : j.status.indicator === 'none' ? 'up' : j.status.indicator === 'minor' ? 'degraded' : 'down',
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
