// Sui Dev Pulse front end. Data: /api/status (Netlify) or data/latest.json (local preview).
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = { up: '✓', degraded: '!', down: '✕', unknown: '?' };
const WORD = { up: 'Up', degraded: 'Slow', down: 'Down', unknown: 'Unknown' };
const COLOR = { up: 'var(--good)', degraded: 'var(--warn)', down: 'var(--bad)', unknown: 'var(--unk)' };
const RANK = { up: 0, unknown: 1, degraded: 2, down: 3 };
const GROUPS = [
  ['Faucet', 'Getting test SUI'], ['GraphQL', 'Reading chain data'], ['gRPC', 'Full node API'],
  ['Walrus', 'Storage'], ['Explorers', 'Block explorers'], ['Official', 'Sui’s own status page'],
];
const si = (s, sm) => `<span class="si ${sm ? 'sm ' : ''}st-${s}" aria-hidden="true">${ICON[s]}</span>`;
const compact = (n) => n == null ? '–' : n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n);
const fmtTime = (iso) => iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const ago = (iso) => { const s = Math.round((Date.now() - Date.parse(iso)) / 1000); return s < 90 ? `${Math.max(s, 1)}s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`; };
const toast = (t) => { const el = $('#toast'); el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 1400); };
const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast('Copied'); } catch { toast('Copy failed'); } };

let DATA = null, NET = 'all', MIG = null;

/* ---------- tabs ---------- */
function go(tab) {
  $$('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  $$('.tab').forEach((t) => { const on = t.id === `tab-${tab}`; t.classList.toggle('active', on); t.hidden = !on; });
  history.replaceState(null, '', `#${tab}`);
  window.scrollTo({ top: 0 });
}
$$('.tabs button').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
document.addEventListener('click', (e) => { const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go); } });

/* ---------- short, plain labels per check ---------- */
function label(c) {
  const base = { name: c.name.replace(/\s*\((mainnet|testnet|devnet)\)/, '').replace(' (testnet page loads)', ''), value: WORD[c.status], hint: c.latencyMs != null ? `${c.latencyMs} ms` : '' };
  if (c.group === 'GraphQL' && c.lagS != null) return { ...base, value: c.lagS <= 5 ? 'Live' : `${c.lagS}s behind`, hint: `${c.latencyMs} ms` };
  if (c.group === 'gRPC') return { ...base, name: 'gRPC full node', value: c.status === 'up' ? 'Responding' : WORD[c.status] };
  if (c.id.startsWith('faucet-') && c.balanceSui != null) return { ...base, name: 'Faucet', value: `${compact(c.balanceSui)} SUI left`, hint: `${c.amountSui} SUI / request` };
  if (c.id === 'faucet-web') return { ...base, name: 'faucet.sui.io page', value: c.status === 'up' ? 'Loads' : WORD[c.status] };
  if (c.group === 'Explorers' || c.group === 'Walrus') return { ...base, value: c.status === 'up' ? 'Reachable' : WORD[c.status] };
  if (c.group === 'Official') return { ...base, name: 'status.sui.io', value: c.status === 'up' ? 'Operational' : WORD[c.status], hint: 'validators + RPC' };
  return base;
}

/* ---------- status tab ---------- */
function renderStatus(d) {
  const checks = d.checks;
  const worst = checks.some((c) => c.status === 'down') ? 'down' : checks.some((c) => c.status === 'degraded') ? 'degraded' : 'up';
  const bad = checks.filter((c) => c.status === 'down' || c.status === 'degraded');
  $('#headline').innerHTML = worst === 'up' ? 'Everything we check is running.'
    : worst === 'degraded' ? `${bad.length} service${bad.length > 1 ? 's are' : ' is'} slow right now.`
    : `${bad.filter((c) => c.status === 'down').map((c) => esc(label(c).name + (c.network !== 'all' ? ` (${c.network})` : ''))).join(', ')} ${bad.length > 1 ? 'are' : 'is'} down.`;
  $('#subline').innerHTML = worst === 'up'
    ? 'If something fails for you, it is most likely in your code or config. <a href="#fixes" data-go="fixes">Look up your error →</a>'
    : 'It’s not just you. Details below; checks repeat every 5 minutes.';

  $('#nets').innerHTML = ['mainnet', 'testnet', 'devnet'].map((n) => {
    const list = checks.filter((c) => c.network === n);
    const w = list.some((c) => c.status === 'down') ? 'down' : list.some((c) => c.status === 'degraded') ? 'degraded' : 'up';
    const up = list.filter((c) => c.status === 'up').length;
    return `<button class="net st-${w}" data-pick="${n}" aria-label="${n}: ${WORD[w]}, ${up} of ${list.length} up">
      <div class="n-name">${n}</div>
      <div class="n-state">${si(w)} ${w === 'up' ? 'All good' : w === 'degraded' ? 'Slow' : w === 'down' ? 'Problems' : 'Unknown'}</div>
      <div class="n-count">${up} of ${list.length} services up${list.length - up && w === 'up' ? ` · ${list.length - up} unknown` : ''}</div></button>`;
  }).join('');
  $$('#nets .net').forEach((b) => b.addEventListener('click', () => setNet(b.dataset.pick, true)));

  const ft = checks.find((c) => c.id === 'faucet-testnet'), fd = checks.find((c) => c.id === 'faucet-devnet');
  const fstat = (c, n) => c ? `<div class="stat st-${c.status}"><div class="k">${si(c.status, 1)} ${n} faucet</div>
      <div class="v">${c.balanceSui != null ? compact(c.balanceSui) : WORD[c.status]}<small>${c.balanceSui != null ? 'SUI left' : ''}</small></div>
      <div class="h">${c.amountSui != null ? `Pays ${c.amountSui} SUI per request` : esc(c.detail)}</div></div>` : '';
  $('#faucet').innerHTML = fstat(ft, 'Testnet') + fstat(fd, 'Devnet') +
    `<div class="stat"><div class="k">Need test SUI?</div><div class="v" style="font-size:20px;margin-top:8px">faucet.sui.io</div>
     <div class="h">Short proof-of-work in your browser, no wallet signature.</div><a class="cta" href="https://faucet.sui.io" target="_blank" rel="noopener">Open faucet ↗</a></div>`;

  renderGroups();
  $('#updated').textContent = `Updated ${ago(d.lastRunAt)}`;
  $('#updated').title = fmtTime(d.lastRunAt);
}

function strip(c) {
  const h = c.history24h || [];
  if (c.daily?.length > 1) return `<div class="strip">${c.daily.slice(-30).map((x) => { const s = x.pct >= 99.5 ? 'up' : x.pct >= 95 ? 'degraded' : 'down'; return `<i style="background:${COLOR[s]}" title="${esc(x.day)}: ${x.pct}% up"></i>`; }).join('')}</div><div class="strip-l"><span>30 days</span><span>${c.uptime24h ?? '–'}% last 24h</span></div>`;
  if (h.length > 1) return `<div class="strip">${h.slice(-48).map((x) => `<i style="background:${COLOR[x.s]}" title="${esc(fmtTime(x.t))}: ${WORD[x.s]}${x.ms != null ? `, ${x.ms} ms` : ''}"></i>`).join('')}</div><div class="strip-l"><span>last ${Math.min(h.length, 48) * 5} min</span><span>${c.uptime24h}% up</span></div>`;
  return '';
}

function renderGroups() {
  const checks = DATA.checks.filter((c) => NET === 'all' || c.network === NET || c.network === 'all');
  $('#groups').innerHTML = GROUPS.map(([g, sub]) => {
    const list = checks.filter((c) => c.group === g);
    if (!list.length) return '';
    return `<section class="group"><div class="group-h"><h2>${g}</h2><span>${sub}</span></div><div class="grid">${list.map((c) => {
      const L = label(c);
      return `<button class="svc st-${c.status}" aria-expanded="false" aria-label="${esc(L.name)} ${esc(c.network)}: ${WORD[c.status]}">
        <div class="svc-top">${si(c.status)}<span class="svc-name">${esc(L.name)}</span>${c.network !== 'all' ? `<span class="tag">${c.network}</span>` : ''}</div>
        <div class="svc-line"><b>${esc(L.value)}</b><span>${esc(L.hint)}</span></div>
        ${strip(c)}
        <div class="svc-more">${esc(c.detail)}${c.since && c.status !== 'up' ? `<br>Since ${esc(fmtTime(c.since))}` : ''}</div>
      </button>`;
    }).join('')}</div></section>`;
  }).join('');
  $$('.svc').forEach((b) => b.addEventListener('click', () => b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true'))));
}

function setNet(n, scroll) {
  NET = n;
  $$('.chip[data-net]').forEach((c) => c.classList.toggle('on', c.dataset.net === n));
  renderGroups();
  if (scroll) $('.toolbar').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$$('.chip[data-net]').forEach((c) => c.addEventListener('click', () => setNet(c.dataset.net)));

/* ---------- migrate tab ---------- */
function renderMigList(filter = '') {
  const f = filter.toLowerCase();
  const items = MIG.items.filter((x) => !f || (x.title + ' ' + x.rpc).toLowerCase().includes(f));
  $('#mig-list').innerHTML = items.map((x) => `<li><button data-mig="${esc(x.id)}" class="${x.id === MIG.sel ? 'on' : ''}">
      <span class="t">${x.pass === true ? si('up', 1) : x.pass === false ? si('down', 1) : si('unknown', 1)} ${esc(x.title)}</span>
      <span class="m">${esc(x.rpc)}</span></button></li>`).join('') || '<li class="empty">No match. Try the official guide below.</li>';
  $$('#mig-list [data-mig]').forEach((b) => b.addEventListener('click', () => { MIG.sel = b.dataset.mig; renderMigList($('#mig-search').value); renderMigMain(); if (innerWidth < 820) $('#mig-main').scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
}
function renderMigMain() {
  const x = MIG.items.find((i) => i.id === MIG.sel) || MIG.items[0];
  const fill = (s) => s.replaceAll('{{ADDRESS}}', MIG.exampleAddress).replaceAll('{{DIGEST}}', '<TX_DIGEST>');
  const q = fill(x.graphql), rpc = fill(x.rpcRequest);
  const pill = x.pass === true ? `<span class="verified-pill">✓ Works on testnet${MIG.testedAt ? ` · tested ${esc(ago(MIG.testedAt))}` : ''}</span>`
    : x.pass === false ? `<span class="verified-pill bad">✕ Failing now: ${esc(x.error)}</span>` : '<span class="verified-pill unk">Not tested yet</span>';
  const curl = `curl -s https://graphql.testnet.sui.io/graphql \\\n  -H 'content-type: application/json' \\\n  -d '${JSON.stringify({ query: q.replace(/\s+/g, ' ') }).replaceAll("'", "'\\''")}'`;
  const runnable = !x.graphql.includes('{{DIGEST}}');
  $('#mig-main').innerHTML = `<h2>${esc(x.title)} ${pill}</h2>
    <div class="ba">
      <div><div class="pane-h"><span class="old">Before · JSON-RPC (no longer works)</span></div><pre>${esc(rpc)}</pre></div>
      <div><div class="pane-h"><span class="new">After · GraphQL</span>
        <span class="btns"><button class="btn" data-act="copy">Copy</button><button class="btn" data-act="curl">Copy as curl</button>${runnable ? '<button class="btn primary" data-act="run">▶ Run</button>' : ''}</span></div>
        <pre>${esc(q)}</pre></div>
    </div>
    ${x.note ? `<div class="tip">💡 ${esc(x.note).replace(/`([^`]+)`/g, '<code>$1</code>')}</div>` : ''}
    <div class="out" hidden><div class="pane-h"><span>Live result from testnet</span></div><pre></pre></div>
    <p class="fine">Endpoint: <code>https://graphql.&lt;network&gt;.sui.io/graphql</code> (POST). Example address: the public testnet faucet.</p>`;
  $('#mig-main [data-act="copy"]').addEventListener('click', () => copy(q));
  $('#mig-main [data-act="curl"]').addEventListener('click', () => copy(curl));
  $('#mig-main [data-act="run"]')?.addEventListener('click', async () => {
    const out = $('#mig-main .out'); out.hidden = false; const pre = $('pre', out); pre.textContent = 'Running…';
    try {
      const r = await fetch('https://graphql.testnet.sui.io/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: q }) });
      pre.textContent = JSON.stringify(await r.json(), null, 2).slice(0, 5000);
    } catch (e) { pre.textContent = `Request failed: ${e.message}`; }
  });
}
$('#mig-search').addEventListener('input', (e) => renderMigList(e.target.value));

/* ---------- fixes tab ---------- */
function renderFixes(query = '') {
  const q = query.toLowerCase().trim();
  const scored = DATA.fixes.map((f) => ({ f, s: q ? f.match.reduce((n, k) => n + (q.includes(k) ? k.length : 0), 0) : 0 }));
  const list = q ? scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s) : scored;
  $('#fixes').innerHTML = (q && !list.length) ? '<p class="empty">No match yet. Try a shorter part of the error, or pick one of the common errors above.</p>'
    : list.map(({ f }, i) => `<article class="fix ${q && i === 0 ? 'hit' : ''}" id="fix-${esc(f.id)}">
      <h3>${esc(f.title)}</h3>
      <div class="err">${esc(f.error)}</div>
      <dl class="steps">
        <dt>Why</dt><dd>${esc(f.cause)}</dd>
        <dt>Fix</dt><dd>${esc(f.fix)}</dd>
        ${f.command ? `<dt>Try</dt><dd><div class="cmd"><pre>${esc(f.command)}</pre><button class="btn" data-copy="${esc(f.command)}">Copy</button></div></dd>` : ''}
      </dl>
      <div class="fix-foot"><span class="links">${f.links.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)} ↗</a>`).join('')}${f.action ? `<a href="#${f.action.tab}" data-go="${f.action.tab}">${esc(f.action.label)} →</a>` : ''}</span>
        <span class="ok-note">✓ ${esc(f.verified)}</span></div>
    </article>`).join('');
  $$('#fixes [data-copy]').forEach((b) => b.addEventListener('click', () => copy(b.dataset.copy)));
}
$('#err-input').addEventListener('input', (e) => renderFixes(e.target.value));

/* ---------- boot ---------- */
async function load() {
  for (const url of ['/api/status', 'data/latest.json']) {
    try { const r = await fetch(url, { cache: 'no-store' }); if (r.ok && (r.headers.get('content-type') || '').includes('json')) return await r.json(); } catch { /* next */ }
  }
  throw new Error('no data');
}
load().then((d) => {
  DATA = d; MIG = { ...d.migrations, sel: d.migrations.items[0]?.id };
  renderStatus(d); renderMigList(); renderMigMain(); renderFixes();
  $('#err-chips').innerHTML = d.fixes.map((f) => `<button class="chip" data-fix="${esc(f.id)}">${esc(f.title)}</button>`).join('');
  $$('#err-chips [data-fix]').forEach((b) => b.addEventListener('click', () => { $('#err-input').value = ''; renderFixes(); $(`#fix-${b.dataset.fix}`).scrollIntoView({ behavior: 'smooth', block: 'center' }); $(`#fix-${b.dataset.fix}`).classList.add('hit'); }));
  const t = location.hash.slice(1); if (['status', 'migrate', 'fixes'].includes(t)) go(t);
}).catch(() => { $('#headline').textContent = 'Could not load status data.'; $('#subline').textContent = 'Try again in a minute.'; });
setInterval(() => load().then((d) => { DATA = { ...DATA, checks: d.checks, lastRunAt: d.lastRunAt }; renderStatus(DATA); }).catch(() => {}), 60000);
setInterval(() => { if (DATA) $('#updated').textContent = `Updated ${ago(DATA.lastRunAt)}`; }, 15000);
window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (['status', 'migrate', 'fixes'].includes(t)) go(t); });
