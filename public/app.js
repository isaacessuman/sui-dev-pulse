// Sui Dev Pulse front end. Reads /api/status (Netlify) or data/latest.json (local preview).
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LABEL = { up: 'Up', degraded: 'Degraded', down: 'Down', unknown: 'Unknown' };
const COLOR = { up: 'var(--up)', degraded: 'var(--degraded)', down: 'var(--down)', unknown: 'var(--unknown)' };
const GROUP_ORDER = ['Faucet', 'GraphQL', 'gRPC', 'Walrus', 'Explorers', 'Official'];
const fmtTime = (iso) => iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const ago = (iso) => {
  if (!iso) return '';
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 90) return `${s}s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 172800) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
};

document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('nav button').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${b.dataset.tab}`));
  history.replaceState(null, '', `#${b.dataset.tab}`);
}));
const initial = location.hash.slice(1);
if (initial) document.querySelector(`nav button[data-tab="${initial}"]`)?.click();

async function load() {
  for (const url of ['/api/status', 'data/latest.json']) {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (r.ok && (r.headers.get('content-type') || '').includes('json')) return await r.json();
    } catch { /* try next */ }
  }
  throw new Error('no data');
}

function bars(c) {
  if (c.daily?.length > 1) {
    const cells = c.daily.slice(-90).map((d) => {
      const s = d.down > 0 && d.pct < 95 ? 'down' : d.pct < 99.5 ? 'degraded' : 'up';
      return `<span title="${esc(d.day)}: ${d.pct}% up" style="background:${COLOR[s]}"></span>`;
    }).join('');
    return `<div class="bars">${cells}</div><div class="bars-label"><span>${c.daily.length} days ago</span><span>today${c.uptime24h != null ? ` · 24h: ${c.uptime24h}%` : ''}</span></div>`;
  }
  if (c.history24h?.length > 1) {
    const cells = c.history24h.map((h) => `<span title="${esc(fmtTime(h.t))}: ${LABEL[h.s]}" style="background:${COLOR[h.s]}"></span>`).join('');
    return `<div class="bars">${cells}</div><div class="bars-label"><span>last 24h</span><span>now · ${c.uptime24h}%</span></div>`;
  }
  return '';
}

function renderStatus(d) {
  const counts = { up: 0, degraded: 0, down: 0, unknown: 0 };
  d.checks.forEach((c) => counts[c.status]++);
  const worst = counts.down ? 'down' : counts.degraded ? 'degraded' : 'up';
  const bad = d.checks.filter((c) => c.status !== 'up' && c.status !== 'unknown');
  $('#overall-dot').className = `dot big s-${worst}`;
  $('#summary').innerHTML = `<span class="dot big s-${worst}"></span><div>${
    worst === 'up' ? '<strong>Everything we check is up.</strong> If something is failing for you, it is probably on your side.'
      : `<strong>${bad.length} service${bad.length > 1 ? 's' : ''} having trouble:</strong> ${bad.map((c) => esc(c.name)).join(', ')}`
  }<div class="row-meta">Last checked ${esc(ago(d.lastRunAt))} (${esc(fmtTime(d.lastRunAt))}) · checks run every 5 minutes</div></div>`;

  const groups = {};
  d.checks.forEach((c) => (groups[c.group] ||= []).push(c));
  $('#groups').innerHTML = GROUP_ORDER.filter((g) => groups[g]).map((g) => `
    <div class="group"><h2>${esc(g)}</h2>${groups[g].map((c) => `
      <div class="row">
        <div class="row-top">
          <span class="dot s-${c.status}"></span>
          <span class="row-name">${esc(c.name)}</span>
          <span class="row-meta">${c.latencyMs != null ? `${c.latencyMs} ms` : ''}${c.since && c.status !== 'up' ? ` · since ${esc(fmtTime(c.since))}` : ''}</span>
          <span class="pill" style="background:${COLOR[c.status]}">${LABEL[c.status]}</span>
        </div>
        <div class="row-detail">${esc(c.detail)}</div>
        ${bars(c)}
      </div>`).join('')}</div>`).join('');
}

function renderMigrations(m) {
  $('#mig-meta').textContent = m.testedAt
    ? `Last test run: ${fmtTime(m.testedAt)} on ${m.network}. Example address is the public testnet faucet address.` : '';
  $('#migrations').innerHTML = m.items.map((x) => {
    const badge = x.pass === true ? `<span class="pill" style="background:var(--up)">Works on testnet</span>`
      : x.pass === false ? `<span class="pill" style="background:var(--down)">Failing: ${esc(x.error)}</span>`
      : `<span class="pill" style="background:var(--unknown)">Not tested yet</span>`;
    const q = x.graphql.replaceAll('{{ADDRESS}}', m.exampleAddress).replaceAll('{{DIGEST}}', '<TX_DIGEST>');
    return `<div class="card" id="m-${esc(x.id)}">
      <h3>${esc(x.title)} ${badge}</h3>
      <div class="cols">
        <div><div class="code-label"><span>Before: JSON-RPC <code>${esc(x.rpc)}</code></span></div><pre>${esc(x.rpcRequest.replaceAll('{{ADDRESS}}', m.exampleAddress).replaceAll('{{DIGEST}}', '<TX_DIGEST>'))}</pre></div>
        <div><div class="code-label"><span>After: GraphQL</span>
          <span><button class="copy" data-copy="${esc(q)}">Copy</button>
          ${x.graphql.includes('{{DIGEST}}') ? '' : `<button class="copy" data-run="${esc(x.id)}">Run on testnet</button>`}</span></div>
          <pre>${esc(q)}</pre></div>
      </div>
      ${x.note ? `<div class="note">${esc(x.note).replace(/`([^`]+)`/g, '<code>$1</code>')}</div>` : ''}
      <pre class="run-out" hidden></pre>
    </div>`;
  }).join('');
  document.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1200);
  }));
  document.querySelectorAll('[data-run]').forEach((b) => b.addEventListener('click', async () => {
    const item = m.items.find((i) => i.id === b.dataset.run);
    const out = $('.run-out', b.closest('.card'));
    out.hidden = false; out.textContent = 'Running against graphql.testnet.sui.io…';
    try {
      const r = await fetch('https://graphql.testnet.sui.io/graphql', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: item.graphql.replaceAll('{{ADDRESS}}', m.exampleAddress) }),
      });
      out.textContent = JSON.stringify(await r.json(), null, 2).slice(0, 4000);
    } catch (e) { out.textContent = `Request failed: ${e.message}`; }
  }));
}

function renderFixes(list) {
  $('#fixes').innerHTML = list.map((f) => `<div class="card" id="f-${esc(f.id)}">
    <div class="err">${esc(f.error)}</div>
    <div class="note"><strong>When:</strong> ${esc(f.when)}</div>
    <p>${esc(f.fix)}</p>
    ${f.try ? `<div class="note">${esc(f.try)}</div>` : ''}
    <div class="note">${f.links.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join(' · ')}</div>
    <div class="verified">✓ ${esc(f.verified)}</div>
  </div>`).join('');
}

load().then((d) => {
  renderStatus(d); renderMigrations(d.migrations); renderFixes(d.fixes || []);
  $('#updated').textContent = `Data: ${d.source} · generated ${fmtTime(d.generatedAt)}`;
}).catch(() => { $('#summary').textContent = 'Could not load status data. Try again in a minute.'; });
setInterval(() => load().then(renderStatus).catch(() => {}), 60000);
