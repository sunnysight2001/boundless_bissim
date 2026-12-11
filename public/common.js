// Shared browser helpers: API calls, element builder, toast, money and chart helpers (SVG).
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
async function api(method, url, body) {
  const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `Request failed (${res.status})`); e.status = res.status; throw e; }
  return data;
}
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v; else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'html') el.innerHTML = v; else el.setAttribute(k, v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}
function toast(msg, err) { const t = h('div', { class: 'toast' + (err ? ' err' : '') }, msg); document.body.append(t); setTimeout(() => t.remove(), err ? 5000 : 2600); }
const lakh = x => `₹${(Math.round(x * 10) / 10).toLocaleString('en-IN')} L`;
const pct = x => `${Math.round(x * 100)}%`;
const spct = x => `${x >= 0 ? '+' : ''}${Math.round(x * 100)}%`;
const img = p => `/img/${p}`;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)'];

// ---- tiny SVG chart kit (single axis, thin marks, direct labels, hover tips) ----
const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, ...kids) { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v); for (const k of kids.flat()) if (k != null) el.append(k.nodeType ? k : document.createTextNode(String(k))); return el; }
let tipEl;
function tip(el, text) {
  el.addEventListener('mousemove', e => { tipEl = tipEl || document.body.appendChild(h('div', { class: 'tip' })); tipEl.textContent = text; tipEl.style.left = e.clientX + 12 + 'px'; tipEl.style.top = e.clientY + 12 + 'px'; tipEl.style.display = 'block'; });
  el.addEventListener('mouseleave', () => { if (tipEl) tipEl.style.display = 'none'; });
  return el;
}
// Horizontal bars with direct labels. rows: [{label, value, color, note}]
function hbars(rows, { max, fmt = x => x, width = 560, rowH = 34, marker } = {}) {
  const m = max || Math.max(...rows.map(r => r.value), 1);
  const lw = 150, W = width, H = rows.length * rowH + 10;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img' });
  if (marker) { const x = lw + (W - lw - 70) * marker.value / m; svg.append(s('line', { x1: x, x2: x, y1: 0, y2: H, stroke: 'var(--ink-2)', 'stroke-dasharray': '3 3' }), s('text', { x: x + 4, y: 10, 'font-size': 11, fill: 'var(--ink-2)' }, marker.label)); }
  rows.forEach((r, i) => {
    const y = i * rowH + 8, w = Math.max(2, (W - lw - 70) * r.value / m);
    svg.append(s('text', { x: lw - 8, y: y + 15, 'text-anchor': 'end', 'font-size': 13, fill: 'var(--ink)' }, r.label));
    svg.append(tip(s('rect', { x: lw, y: y + 3, width: w, height: 16, rx: 4, fill: r.color || 'var(--teal)', class: 'grow-x', style: `animation-delay:${i * 90}ms` }), `${r.label}: ${fmt(r.value)}${r.note ? ' · ' + r.note : ''}`));
    svg.append(s('text', { x: lw + w + 6, y: y + 15, 'font-size': 13, 'font-weight': 700, fill: 'var(--ink)' }, fmt(r.value)));
  });
  return svg;
}
// Line chart over quarters. series: [{name, color, points:[{x, y}]}]
function lines(series, { width = 560, height = 220, fmt = x => x, xLabel = q => (q ? `Q${q}` : 'Start'), yMin } = {}) {
  const all = series.flatMap(sr => sr.points); const xs = [...new Set(all.map(p => p.x))].sort((a, b) => a - b);
  const lo = yMin ?? Math.min(...all.map(p => p.y)) * 0.9, hi = Math.max(...all.map(p => p.y)) * 1.05;
  const L = 44, R = 110, T = 12, B = 28;
  const X = x => L + (width - L - R) * (xs.indexOf(x) / Math.max(1, xs.length - 1)); const Y = y => T + (height - T - B) * (1 - (y - lo) / (hi - lo || 1));
  const svg = s('svg', { viewBox: `0 0 ${width} ${height}`, width: '100%', height: '100%', role: 'img' });
  for (let k = 0; k <= 3; k++) { const v = lo + (hi - lo) * k / 3; svg.append(s('line', { x1: L, x2: width - R, y1: Y(v), y2: Y(v), stroke: 'var(--line)' }), s('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end', 'font-size': 11, fill: 'var(--ink-2)' }, fmt(v))); }
  xs.forEach(x => svg.append(s('text', { x: X(x), y: height - 8, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--ink-2)' }, xLabel(x))));
  // end labels: spread apart so close lines never print names on top of each other
  const labs = series.map(sr => { const l = sr.points[sr.points.length - 1]; return l ? { sr, x: X(l.x) + 9, y: Y(l.y) + 4 } : null; }).filter(Boolean).sort((a, b) => a.y - b.y);
  for (let i = 1; i < labs.length; i++) if (labs[i].y - labs[i - 1].y < 14) labs[i].y = labs[i - 1].y + 14;
  series.forEach(sr => {
    const d = sr.points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x)},${Y(p.y)}`).join(' ');
    svg.append(s('path', { d, fill: 'none', stroke: sr.color, 'stroke-width': 2, 'stroke-dasharray': sr.dash || null, class: sr.dash ? null : 'draw' }));
    sr.points.forEach(p => svg.append(tip(s('circle', { cx: X(p.x), cy: Y(p.y), r: 5, fill: sr.color, stroke: '#fff', 'stroke-width': 2 }), `${sr.name} · ${xLabel(p.x)}: ${fmt(p.y)}`)));
  });
  labs.forEach(l => svg.append(s('text', { x: l.x, y: l.y, 'font-size': 12, 'font-weight': 700, fill: 'var(--ink)' }, l.sr.name)));
  return svg;
}
// Strategy map: x existing→new, y everyday→premium. pts: [{name, x, y, r, color, path:[{x,y}]}]
function strategyMap(pts, { size = 420, showPath = true } = {}) {
  const P = 46, W = size + 120, H = size;
  const X = x => P + (size - 2 * P) * x, Y = y => H - P - (H - 2 * P) * y;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: '100%', role: 'img' });
  svg.append(s('rect', { x: P, y: P, width: size - 2 * P, height: H - 2 * P, fill: '#fff', stroke: 'var(--line)', rx: 8 }));
  svg.append(s('line', { x1: X(0.5), x2: X(0.5), y1: P, y2: H - P, stroke: 'var(--line)', 'stroke-dasharray': '4 4' }), s('line', { x1: P, x2: size - P, y1: Y(0.5), y2: Y(0.5), stroke: 'var(--line)', 'stroke-dasharray': '4 4' }));
  svg.append(s('text', { x: X(0), y: H - 18, 'font-size': 12, fill: 'var(--ink-2)' }, '← existing customers'), s('text', { x: X(1), y: H - 18, 'font-size': 12, 'text-anchor': 'end', fill: 'var(--ink-2)' }, 'new customers →'));
  svg.append(s('text', { x: 14, y: Y(0), 'font-size': 12, fill: 'var(--ink-2)', transform: `rotate(-90 14 ${Y(0)})` }, 'everyday → premium'));
  pts.forEach(p => {
    if (showPath && p.path && p.path.length > 1) svg.append(s('path', { d: p.path.map((q, i) => `${i ? 'L' : 'M'}${X(q.x)},${Y(q.y)}`).join(' '), fill: 'none', stroke: p.color, 'stroke-width': 2, 'stroke-dasharray': '4 3', opacity: .8 }));
    svg.append(tip(s('circle', { cx: X(p.x), cy: Y(p.y), r: p.r || 10, fill: p.color, stroke: '#fff', 'stroke-width': 2, class: 'pop' }), `${p.name}: ${Math.round(p.x * 100)}% new-customer focus, premium index ${Math.round(p.y * 100)}${p.note ? ' · ' + p.note : ''}`));
    svg.append(s('text', { x: X(p.x) + (p.r || 10) + 4, y: Y(p.y) + 4, 'font-size': 12, 'font-weight': 700, fill: 'var(--ink)' }, p.name));
  });
  return svg;
}
// Radar for the profile (six competencies, or any list). sets: [{name, color, values:{dim:0-100}, dash}]. scores: show a value under each label.
function radar(dims, sets, { size = 380, scores = null } = {}) {
  const c = size / 2, R = size / 2 - 80;
  const svg = s('svg', { viewBox: `-50 0 ${size + 100} ${size}`, width: '100%', role: 'img' }); // side room so long labels never clip
  const pt = (i, v) => { const a = -Math.PI / 2 + i * 2 * Math.PI / dims.length; return [c + Math.cos(a) * R * v / 100, c + Math.sin(a) * R * v / 100]; };
  [25, 50, 75, 100].forEach(v => svg.append(s('polygon', { points: dims.map((_, i) => pt(i, v).join(',')).join(' '), fill: 'none', stroke: 'var(--line)' })));
  dims.forEach((d, i) => {
    const [x, y] = pt(i, 114), anchor = Math.abs(x - c) < 10 ? 'middle' : x > c ? 'start' : 'end';
    const words = String(d).split(' '), lines = words.length > 1 && d.length > 12 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [d];
    if (scores && scores[d] != null) lines.push(String(scores[d]));
    const top = Math.abs(x - c) < 10 && y < c ? y - (lines.length - 1) * 14 : Math.abs(x - c) < 10 ? y + 8 : y - (lines.length - 1) * 7;
    lines.forEach((ln, k) => svg.append(s('text', { x, y: top + 4 + k * 14, 'text-anchor': anchor, 'font-size': 12, 'font-weight': k === 0 || (k === 1 && lines.length === 3) ? 700 : 400, fill: 'var(--ink)' }, ln)));
  });
  sets.forEach(st => {
    svg.append(s('polygon', { points: dims.map((d, i) => pt(i, st.values[d] || 0).join(',')).join(' '), fill: st.fill || 'none', 'fill-opacity': .18, stroke: st.color, 'stroke-width': 2, 'stroke-dasharray': st.dash || null }));
    if (!st.dash) dims.forEach((d, i) => { const [x, y] = pt(i, st.values[d] || 0); svg.append(tip(s('circle', { cx: x, cy: y, r: 4, fill: st.color }), `${d}: ${st.values[d]}`)); });
  });
  return svg;
}
// Donut split (two parts) with centre label.
function donut(parts, { size = 170, label = '' } = {}) {
  const tot = parts.reduce((a, p) => a + p.value, 0) || 1; const r = size / 2 - 14, c = size / 2; let a0 = -Math.PI / 2;
  const svg = s('svg', { viewBox: `0 0 ${size} ${size}`, width: size, role: 'img' });
  parts.forEach(p => {
    const a1 = a0 + 2 * Math.PI * p.value / tot - 0.03; const big = a1 - a0 > Math.PI ? 1 : 0;
    svg.append(tip(s('path', { d: `M${c + r * Math.cos(a0)},${c + r * Math.sin(a0)} A${r},${r} 0 ${big} 1 ${c + r * Math.cos(a1)},${c + r * Math.sin(a1)}`, fill: 'none', stroke: p.color, 'stroke-width': 22 }), `${p.name}: ${p.fmt ? p.fmt(p.value) : p.value}`));
    a0 = a1 + 0.03;
  });
  svg.append(s('text', { x: c, y: c + 6, 'text-anchor': 'middle', 'font-size': 20, 'font-family': 'DM Serif Display, serif', fill: 'var(--ink)' }, label));
  return svg;
}

// ----------------------------------------------------------------------------- the race (leaderboard)
// rows come from the server's leaderboard(); colour follows the team's fixed index, never its rank.
const teamColor = r => SERIES[r.idx % SERIES.length];
function raceChart(rows, opts = {}) {
  const live = rows.filter(r => r.trail && r.trail.length);
  return lines(live.map(r => ({ name: r.team, color: teamColor(r), points: r.trail.map(p => ({ x: p.q, y: p.score })) })), { width: opts.width || 900, height: opts.height || 300, fmt: v => Math.round(v), xLabel: q => `Q${q}`, ...opts });
}
// Road to 2X: each team's latest quarterly sales against twice its starting sales.
function roadTo2X(rows, { me } = {}) {
  return h('div', { class: 'road2x' }, rows.slice().sort((a, b) => b.x - a.x).map((r, i) => h('div', { class: 'r2row' + (me === r.id ? ' me' : '') },
    h('div', { class: 'r2name' }, h('i', { class: 'sw', style: { background: teamColor(r) } }), r.team, r.twoX ? h('span', { class: 'pill gold', style: { marginLeft: '6px' } }, '2X Club') : null),
    h('div', { class: 'r2bar' },
      h('i', { class: 'grow-x', style: { width: pct(Math.max(0, Math.min(1, r.x - 1))), background: teamColor(r), animationDelay: `${i * 0.15}s` } }),
      h('b', { class: 'm', style: { left: '50%' } }), h('span', { class: 'ml', style: { left: '50%' } }, '1.5X'), h('span', { class: 'ml', style: { left: '100%' } }, '2X')),
    h('div', { class: 'r2v' }, `${r.x.toFixed(2)}X`, h('div', { class: 'tiny muted' }, `${lakh(r.sales)} of ${lakh(r.startSales * 2)}`)))));
}
