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
const OPEN = new Set(); // cards the user expanded; kept open across refreshes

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
  if (c.rateLimited) return { ...base, name: c.group === 'gRPC' ? 'gRPC full node' : c.id.startsWith('faucet-') ? 'Faucet' : base.name, value: 'Rate limited', hint: 'not an outage' };
  if (c.group === 'GraphQL' && c.lagS != null) return { ...base, value: c.lagS <= 5 ? 'Live' : `${c.lagS}s behind`, hint: `${c.latencyMs} ms` };
  if (c.group === 'gRPC') return { ...base, name: 'gRPC full node', value: c.status === 'up' ? 'Responding' : WORD[c.status] };
  if (c.id.startsWith('faucet-') && c.balanceSui != null) return { ...base, name: 'Faucet', value: `${compact(c.balanceSui)} SUI left`, hint: `${c.amountSui} SUI / request` };
  if (c.id === 'faucet-web') return { ...base, name: 'faucet.sui.io page', value: c.status === 'up' ? 'Loads' : WORD[c.status] };
  if (c.group === 'Explorers' || c.group === 'Walrus') return { ...base, value: c.status === 'up' ? 'Reachable' : WORD[c.status] };
  if (c.group === 'Official') return { ...base, name: 'status.sui.io', value: c.status === 'up' ? 'Operational' : WORD[c.status], hint: 'validators + RPC' };
  return base;
}

/* ---------- status tab ---------- */
// Worst state wins; if nothing answered clearly, say "unknown" instead of "all good".
function overall(list) {
  if (list.some((c) => c.status === 'down')) return 'down';
  if (list.some((c) => c.status === 'degraded')) return 'degraded';
  if (list.length && !list.some((c) => c.status === 'up')) return 'unknown';
  return 'up';
}

function renderStatus(d) {
  const checks = d.checks;
  const worst = overall(checks);
  const bad = checks.filter((c) => c.status === 'down' || c.status === 'degraded');
  const down = bad.filter((c) => c.status === 'down');
  const head = worst === 'unknown' ? 'We can’t confirm status right now.'
    : worst === 'up' ? 'Everything we check is running.'
    : worst === 'degraded' ? `${bad.length} service${bad.length > 1 ? 's are' : ' is'} slow right now.`
    : `${down.map((c) => esc(label(c).name + (c.network !== 'all' ? ` (${c.network})` : ''))).join(', ')} ${down.length > 1 ? 'are' : 'is'} down.`;
  if ($('#headline').innerHTML !== head) $('#headline').innerHTML = head; // aria-live: only announce real changes
  $('#subline').innerHTML = worst === 'unknown'
    ? 'Our checks didn’t get a clear answer this run (often rate limiting). Check <a href="https://status.sui.io" target="_blank" rel="noopener">status.sui.io</a> meanwhile.'
    : worst === 'up'
    ? 'If something fails for you, it is most likely in your code or config. <a href="#fixes" data-go="fixes">Look up your error →</a>'
    : worst === 'degraded'
      ? 'Public endpoints are rate limited, so “Slow” can mean our checker got throttled, not an outage. If it still shows next check (5 min), it’s real.'
      : 'It’s not just you. Details below; checks repeat every 5 minutes.';
  const limited = checks.filter((c) => c.rateLimited).length;
  $('#ratenote').hidden = !limited;
  $('#ratenote').textContent = limited
    ? `${limited} check${limited > 1 ? 's were' : ' was'} rate limited this run. That means the public endpoint throttled our checker, not that it’s down. We’ll retry in 5 minutes.`
    : '';

  $('#nets').innerHTML = ['mainnet', 'testnet', 'devnet'].map((n) => {
    const list = checks.filter((c) => c.network === n);
    const w = overall(list);
    const up = list.filter((c) => c.status === 'up').length;
    return `<button class="net st-${w}" data-pick="${n}" aria-label="${n}: ${WORD[w]}, ${up} of ${list.length} up">
      <span class="n-name">${n}</span>
      <span class="n-state">${si(w)} ${w === 'up' ? 'All good' : w === 'degraded' ? 'Slow' : w === 'down' ? 'Problems' : 'Unknown'}</span>
      <span class="n-count">${up} of ${list.length} services up${list.length - up && w === 'up' ? ` · ${list.length - up} unknown` : ''}</span></button>`;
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

// Label the strip by the time it really covers (runs can be missed).
function spanLabel(h) {
  const min = Math.round((Date.parse(h[h.length - 1].t) - Date.parse(h[0].t)) / 60e3) + 5;
  return min < 120 ? `last ${min} min` : `last ${Math.round(min / 60)} h`;
}

function strip(c) {
  const h = c.history24h || [];
  if (c.daily?.length > 1) return `<span class="strip" aria-hidden="true">${c.daily.slice(-30).map((x) => { const s = x.pct >= 99.5 ? 'up' : x.pct >= 95 ? 'degraded' : 'down'; return `<i style="background:${COLOR[s]}" title="${esc(x.day)}: ${x.pct}% up"></i>`; }).join('')}</span><span class="strip-l"><span>30 days</span><span>${c.uptime24h != null ? `${c.uptime24h}% up last 24h` : 'uptime unknown'}</span></span>`;
  if (h.length > 1) return `<span class="strip" aria-hidden="true">${h.slice(-48).map((x) => `<i style="background:${COLOR[x.s]}" title="${esc(fmtTime(x.t))}: ${WORD[x.s]}${x.ms != null ? `, ${x.ms} ms` : ''}"></i>`).join('')}</span><span class="strip-l"><span>${spanLabel(h.slice(-48))}</span><span>${c.uptime24h != null ? `${c.uptime24h}% up` : 'uptime unknown'}</span></span>`;
  return '';
}

function renderGroups() {
  const checks = DATA.checks.filter((c) => NET === 'all' || c.network === NET || c.network === 'all');
  $('#groups').innerHTML = GROUPS.map(([g, sub]) => {
    const list = checks.filter((c) => c.group === g);
    if (!list.length) return '';
    return `<section class="group"><div class="group-h"><h2>${g}</h2><span>${sub}</span></div><div class="grid">${list.map((c) => {
      const L = label(c);
      return `<button class="svc st-${c.status}" data-id="${esc(c.id)}" aria-expanded="${OPEN.has(c.id)}">
        <span class="svc-top">${si(c.status)}<span class="svc-name">${esc(L.name)}<span class="sr"> ${c.network !== 'all' ? esc(c.network) : ''}: ${WORD[c.status]}.</span></span>${c.network !== 'all' ? `<span class="tag" aria-hidden="true">${c.network}</span>` : ''}</span>
        <span class="svc-line"><b>${esc(L.value)}</b><span>${esc(L.hint)}</span></span>
        ${strip(c)}
        <span class="svc-more">${esc(c.detail)}${c.since && c.status !== 'up' ? `<br>Since ${esc(fmtTime(c.since))}` : ''}</span>
      </button>`;
    }).join('')}</div></section>`;
  }).join('');
  $$('.svc').forEach((b) => b.addEventListener('click', () => {
    const open = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(open));
    if (open) OPEN.add(b.dataset.id); else OPEN.delete(b.dataset.id);
  }));
}

function setNet(n, scroll) {
  NET = n;
  if (!DATA) return;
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
    : x.pass === false ? `<span class="verified-pill bad">✕ Failing now: ${esc(x.error)}${x.lastPass ? ` · last worked ${esc(ago(x.lastPass))}` : ''}</span>` : '<span class="verified-pill unk">Not tested yet</span>';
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
$('#mig-search').addEventListener('input', (e) => { if (MIG) renderMigList(e.target.value); });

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
$('#err-input').addEventListener('input', (e) => { if (DATA) renderFixes(e.target.value); });

/* ---------- boot ---------- */
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const STALE_MS = 20 * 60e3; // checks run every 5 min; older than this means something is wrong on our side

async function load() {
  // The data/latest.json snapshot is for local previews only. On the live site an old snapshot
  // must never be shown as current status.
  const urls = LOCAL ? ['/api/status', 'data/latest.json'] : ['/api/status'];
  for (const url of urls) {
    try { const r = await fetch(url, { cache: 'no-store' }); if (r.ok && (r.headers.get('content-type') || '').includes('json')) return await r.json(); } catch { /* next */ }
  }
  throw new Error('no data');
}

function staleNote(d) {
  const old = Date.now() - Date.parse(d.lastRunAt) > STALE_MS;
  $('#stale').hidden = !old;
  if (old) $('#stale').textContent = `Heads up: this data is from ${ago(d.lastRunAt)}. Our checker may be having trouble, so don't rely on it right now.`;
}

// Route by hash right away, before data loads.
const startTab = location.hash.slice(1);
if (['status', 'migrate', 'fixes'].includes(startTab)) go(startTab);

function init(d) {
  DATA = d; MIG = { ...d.migrations, sel: d.migrations.items[0]?.id };
  renderStatus(d); staleNote(d); renderMigList(); renderMigMain(); renderFixes();
  $('#err-chips').innerHTML = d.fixes.map((f) => `<button class="chip" data-fix="${esc(f.id)}">${esc(f.title)}</button>`).join('');
  $$('#err-chips [data-fix]').forEach((b) => b.addEventListener('click', () => { $('#err-input').value = ''; renderFixes(); $(`#fix-${b.dataset.fix}`).scrollIntoView({ behavior: 'smooth', block: 'center' }); $(`#fix-${b.dataset.fix}`).classList.add('hit'); }));
}
load().then(init).catch(() => {
  $('#headline').textContent = 'Can’t load status right now.';
  $('#subline').innerHTML = 'Try again in a minute. Meanwhile, check <a href="https://status.sui.io" target="_blank" rel="noopener">status.sui.io</a>.';
  $('#updated').textContent = 'Not loaded';
  $('#mig-main').innerHTML = $('#fixes').innerHTML = '<p class="empty">Couldn’t load this yet. Try again in a minute.</p>';
});
setInterval(() => load().then((d) => { if (!DATA) return init(d); DATA = { ...DATA, checks: d.checks, lastRunAt: d.lastRunAt }; renderStatus(DATA); staleNote(DATA); }).catch(() => {}), 60000);
setInterval(() => { if (DATA) { $('#updated').textContent = `Updated ${ago(DATA.lastRunAt)}`; staleNote(DATA); } }, 15000);
window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (['status', 'migrate', 'fixes'].includes(t)) go(t); });
// Arrow keys move between tabs (standard tablist behaviour).
$('.tabs').addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const tabs = $$('.tabs button'), i = tabs.indexOf(document.activeElement);
  if (i < 0) return;
  const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
  next.focus(); go(next.dataset.tab);
});
