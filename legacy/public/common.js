// Shared browser helpers for BOUNDLESS pages.
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, opts = {}) {
  const res = await fetch(path, { method: opts.method || (opts.body ? 'POST' : 'GET'), headers: opts.body ? { 'content-type': 'application/json' } : {}, body: opts.body ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' });
  let data = {};
  try { data = await res.json(); } catch { /* non-json */ }
  if (!res.ok) { const e = new Error(data.error || `Request failed (${res.status})`); e.status = res.status; throw e; }
  return data;
}

function toast(msg, isError) {
  const t = document.createElement('div');
  t.className = 'toast' + (isError ? ' error' : '');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), isError ? 6000 : 3000);
}

const num = (x, d = 1) => (x == null || isNaN(x)) ? '–' : Number(x).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (x, d = 1) => (x == null || isNaN(x)) ? '–' : `${(x * 100).toFixed(d)}%`;
const signed = (x, f = num) => (x > 0 ? '+' : '') + f(x);
const deltaHtml = (now, prev, f = num, invert) => {
  if (prev == null || now == null) return '';
  const d = now - prev; if (Math.abs(d) < 1e-9) return '<span class="delta muted">no change</span>';
  const good = invert ? d < 0 : d > 0;
  return `<span class="delta ${good ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${f(Math.abs(d))}</span>`;
};
const kpi = (label, value, delta = '', sub = '') => `<div class="kpi"><div class="label">${esc(label)}</div><div class="value">${value}</div>${delta}${sub ? `<div class="hint">${sub}</div>` : ''}</div>`;

// Minimal, safe markdown (escape first).
function md(text) {
  const lines = esc(text || '').split(/\r?\n/);
  let html = '', inList = false;
  const inline = s => s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>').replace(/_(.+?)_/g, '<em>$1</em>');
  for (const l of lines) {
    const t = l.trim();
    if (/^[-*] /.test(t)) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${inline(t.slice(2))}</li>`; continue; }
    if (inList) { html += '</ul>'; inList = false; }
    if (!t) continue;
    const h = t.match(/^(#{1,4}) (.*)$/);
    if (h) { const n = Math.min(4, h[1].length + 1); html += `<h${n}>${inline(h[2])}</h${n}>`; continue; }
    html += `<p>${inline(t)}</p>`;
  }
  if (inList) html += '</ul>';
  return `<div class="md">${html}</div>`;
}

// Tiny SVG line/bar charts.
function lineChart(series, labels, opts = {}) {
  const W = 520, H = 200, P = { l: 48, r: 12, t: 14, b: 28 };
  const all = series.flatMap(s => s.values).filter(v => v != null);
  if (!all.length) return '<p class="muted">No data yet.</p>';
  let min = Math.min(...all), max = Math.max(...all);
  if (opts.zero) min = Math.min(0, min);
  if (max === min) { max += 1; min -= 1; }
  const pad = (max - min) * 0.1; min -= pad; max += pad;
  const x = i => P.l + (labels.length === 1 ? (W - P.l - P.r) / 2 : i * (W - P.l - P.r) / (labels.length - 1));
  const y = v => P.t + (1 - (v - min) / (max - min)) * (H - P.t - P.b);
  const colors = ['#157a7a', '#c58b2a', '#b2402e', '#5a3a28', '#2f7d3f', '#7a6a5e'];
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = min + (max - min) * k / 4; g += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" stroke="#eee5d9"/><text x="${P.l - 6}" y="${y(v) + 4}" font-size="10" text-anchor="end" fill="#7a6a5e">${opts.fmt ? opts.fmt(v) : num(v, 0)}</text>`; }
  labels.forEach((l, i) => { g += `<text x="${x(i)}" y="${H - 8}" font-size="10" text-anchor="middle" fill="#7a6a5e">${esc(l)}</text>`; });
  series.forEach((s, si) => {
    const pts = s.values.map((v, i) => v == null ? null : [x(i), y(v)]).filter(Boolean);
    const c = s.color || colors[si % colors.length];
    if (pts.length > 1) g += `<polyline fill="none" stroke="${c}" stroke-width="2.5" ${s.dash ? 'stroke-dasharray="5 4"' : ''} points="${pts.map(p => p.join(',')).join(' ')}"/>`;
    pts.forEach(p => { g += `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="${c}"/>`; });
  });
  const legend = series.length > 1 ? `<div class="row" style="gap:14px;font-size:.82rem">${series.map((s, si) => `<span><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${s.color || colors[si % colors.length]}"></span> ${esc(s.name)}</span>`).join('')}</div>` : '';
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img">${g}</svg>${legend}</div>`;
}

function barList(items, opts = {}) {
  const max = Math.max(...items.map(i => Math.abs(i.value)), 1e-9);
  return `<div class="stack">${items.map(i => `<div><div class="row" style="justify-content:space-between;font-size:.88rem"><span>${esc(i.label)}</span><b>${opts.fmt ? opts.fmt(i.value) : num(i.value)}</b></div><div class="bar"><span style="width:${Math.max(2, Math.abs(i.value) / max * 100)}%;${i.color ? `background:${i.color}` : ''}"></span></div></div>`).join('')}</div>`;
}

function setupTabs(root, onChange) {
  $$('.tabs button', root).forEach(b => b.addEventListener('click', () => {
    $$('.tabs button', root).forEach(x => x.classList.toggle('active', x === b));
    $$('[data-panel]', root).forEach(p => p.classList.toggle('hidden', p.dataset.panel !== b.dataset.tab));
    onChange && onChange(b.dataset.tab);
    history.replaceState(null, '', '#' + b.dataset.tab);
  }));
  const want = location.hash.slice(1);
  const btn = $$('.tabs button', root).find(b => b.dataset.tab === want) || $('.tabs button', root);
  btn && btn.click();
}

function countdown(el, iso) {
  if (!el) return;
  clearInterval(el._t);
  if (!iso) { el.textContent = ''; return; }
  const tick = () => {
    const ms = new Date(iso) - Date.now();
    if (ms <= 0) { el.textContent = 'Deadline reached'; clearInterval(el._t); return; }
    const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60;
    el.textContent = `${m}:${String(s).padStart(2, '0')} left`;
  };
  tick(); el._t = setInterval(tick, 1000);
}
