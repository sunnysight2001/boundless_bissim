// Motion-graphic player: scenes animate with CSS, each narrated by its Sarvam clip; it moves on when the clip ends.
// kinds: quarter (team report), film (team year), room (whole-room quarter report), roomfilm (whole-room year).
const qs = new URLSearchParams(location.search);
const KIND = qs.get('kind') || 'quarter', Q = Number(qs.get('q') || 0), TEAM = qs.get('team') || '';
let capTimers = [];
let SCENES = [], idx = -1, playing = false, audio = new Audio(), timer = null, captions = true, META = null, recorder = null;

const stage = $('#stage'), sceneEl = $('#scene'), cap = $('#cap');
const fill = node => h('div', { style: { position: 'absolute', inset: '10px 14px' } }, node);
const skuName = key => (key === 'range' ? 'the full range' : String(key).split('+').map(k => (META.skus.find(x => x.id === k) || {}).name || k).join(' + '));
const ACT = id => (META.activities.find(a => a.id === id) || { name: id, icon: '•' });
function countUp(el, to, { dur = 1400, fmt = x => Math.round(x) } = {}) { const t0 = performance.now(); const f = t => { const k = Math.min(1, (t - t0) / dur); el.textContent = fmt(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }
const verdict = n => n.ok ? (n.kind === 'opportunity' ? '✓ Opportunity taken' : '✓ Threat handled') : (n.kind === 'opportunity' ? 'Oops, you missed it' : '✗ The threat hit us');

// ----------------------------------------------------------------------------- quarter report charts (used in the video and on the page)
const FIT = { great: { label: 'Great fit', color: 'var(--s3)' }, ok: { label: 'OK fit', color: 'var(--s4)' }, poor: { label: 'Poor fit', color: '#b9aa9c' } };
// Score ring: the three parts of the score as arcs out of 100, the total counting up in the middle.
function scoreRing(sc, size = 220) {
  const r = size / 2 - 18, c = size / 2, C2 = 2 * Math.PI * r;
  const svg = s('svg', { viewBox: `0 0 ${size} ${size}`, width: '100%', height: '100%', role: 'img', fill: 'currentColor' });
  svg.append(s('circle', { cx: c, cy: c, r, fill: 'none', stroke: 'rgba(120,100,90,.18)', 'stroke-width': 18 }));
  let at = 0;
  [['Business result', sc.business, 'var(--s1)'], ['Target quality', sc.target, 'var(--s3)'], ['Smart moves', sc.smart, 'var(--s4)']].forEach(([n, v, col], i) => {
    const len = C2 * v / 100;
    svg.append(tip(s('circle', { cx: c, cy: c, r, fill: 'none', stroke: col, 'stroke-width': 18, 'stroke-dasharray': `${Math.max(0, len - 3)} ${C2}`, 'stroke-dashoffset': -at, transform: `rotate(-90 ${c} ${c})`, class: 'ring', style: `animation-delay:${0.3 + i * 0.35}s` }), `${n}: ${Math.round(v)}`));
    at += len;
  });
  const num = s('text', { x: c, y: c + 14, 'text-anchor': 'middle', 'font-size': size * 0.27, 'font-family': 'DM Serif Display, serif', fill: 'currentColor' }, '0');
  svg.append(num, s('text', { x: c, y: c + 40, 'text-anchor': 'middle', 'font-size': 14, fill: 'currentColor', opacity: .7 }, 'out of 100'));
  countUp(num, sc.total);
  return svg;
}
// Target: what the town does by itself, what we promised, what we delivered.
function targetChart(t, W = 560) {
  const rows = [['Town grows by itself', t.natural, '#b9aa9c'], ['We promised', t.set, 'var(--s1)'], ['We delivered', t.achieved, t.met ? 'var(--s3)' : 'var(--s2)']];
  const max = Math.max(0.1, ...rows.map(r => r[1])) * 1.15, lw = 170, H = rows.length * 52 + 8;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img' });
  rows.forEach(([l, v, col], i) => {
    const y = i * 52 + 8, w = Math.max(4, (W - lw - 70) * Math.max(0, v) / max);
    svg.append(s('text', { x: lw - 10, y: y + 22, 'text-anchor': 'end', 'font-size': 15, fill: 'currentColor' }, l),
      tip(s('rect', { x: lw, y: y + 6, width: w, height: 24, rx: 5, fill: col, class: 'grow-x', style: `animation-delay:${i * 0.25}s` }), `${l}: ${spct(v)}`),
      s('text', { x: lw + w + 8, y: y + 24, 'font-size': 18, 'font-weight': 700, fill: 'currentColor' }, spct(v)));
  });
  return svg;
}
// Customers: before → after for each one we worked on; prospects show how close they are to signing.
function customerChart(cs, mixes, W = 760) {
  const rows = cs.slice().sort((a, b) => (b.sales - b.prev) - (a.sales - a.prev));
  const vals = rows.filter(c => !(c.prospect && !c.won)).flatMap(c => c.won ? [c.sales] : [c.sales, c.prev]);
  const max = Math.max(1, ...vals) * 1.05, lo = Math.max(0, Math.min(...vals, max) * 0.8), lw = 200, rw = 150, H = rows.length * 46 + 30;
  const X = v => lw + (W - lw - rw) * (v - lo) / (max - lo || 1);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img' });
  svg.append(s('text', { x: lw, y: 14, 'font-size': 12, fill: 'currentColor', opacity: .65 }, `○ last quarter   ● this quarter   (sales, ₹ lakh; scale starts at ${lakh(lo)})`));
  rows.forEach((c, i) => {
    const y = i * 46 + 30, mid = y + 18;
    svg.append(s('text', { x: lw - 12, y: mid + 5, 'text-anchor': 'end', 'font-size': 14, 'font-weight': 700, fill: 'currentColor' }, c.name.length > 24 ? c.name.slice(0, 23) + '…' : c.name));
    if (c.prospect && !c.won) {
      const w = (W - lw - rw) * 0.6;
      svg.append(s('rect', { x: lw, y: mid - 7, width: w, height: 14, rx: 7, fill: 'rgba(120,100,90,.18)' }),
        tip(s('rect', { x: lw, y: mid - 7, width: Math.max(4, w * c.progress), height: 14, rx: 7, fill: 'var(--s5)', class: 'grow-x', style: `animation-delay:${i * 0.15}s` }), `${c.name}: ${pct(c.progress)} of the way to signing`),
        s('text', { x: lw + w + 10, y: mid + 5, 'font-size': 13, fill: 'currentColor' }, `${pct(c.progress)} to signing`));
      return;
    }
    const up = c.sales >= c.prev, col = c.won ? 'var(--s5)' : up ? 'var(--s3)' : 'var(--s2)';
    if (!c.won) svg.append(s('line', { x1: X(c.prev), x2: X(c.sales), y1: mid, y2: mid, stroke: col, 'stroke-width': 4, 'stroke-linecap': 'round', class: 'grow-x', style: `animation-delay:${i * 0.15}s` }),
      s('circle', { cx: X(c.prev), cy: mid, r: 6, fill: 'var(--cream)', stroke: col, 'stroke-width': 2.5 }));
    svg.append(tip(s('circle', { cx: X(c.sales), cy: mid, r: 8, fill: col, stroke: 'var(--cream)', 'stroke-width': 2, class: 'pop', style: `animation-delay:${0.5 + i * 0.15}s` }), `${c.name}: ${c.won ? 'new customer' : lakh(c.prev) + ' → '}${lakh(c.sales)}`));
    const note = c.won ? `🎉 Won! ${lakh(c.sales)}` : `${up ? '+' : ''}${(Math.round((c.sales - c.prev) * 10) / 10).toLocaleString('en-IN')} L`;
    svg.append(s('text', { x: W - rw + 10, y: mid + 5, 'font-size': 14, 'font-weight': 700, fill: 'currentColor' }, note));
    if (c.lead && c.fit != null && c.fit < 0.5) svg.append(s('text', { x: W - rw + 10, y: mid + 20, 'font-size': 11, fill: 'currentColor', opacity: .75 }, 'product did not suit'));
  });
  return svg;
}
// Coins: where the coins went, coloured by how much the chosen stores like each activity.
function coinChart(acts, W = 760) {
  const rows = acts.slice().sort((a, b) => b.coins - a.coins || b.aff - a.aff), lw = 160, H = rows.length * 40 + 8, max = Math.max(40, ...rows.map(a => a.coins));
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img' });
  rows.forEach((a, i) => {
    const y = i * 40 + 6, w = (W - lw - 210) * a.coins / max, f = FIT[a.fit];
    svg.append(s('text', { x: lw - 10, y: y + 20, 'text-anchor': 'end', 'font-size': 14, fill: 'currentColor' }, `${a.icon} ${a.name}`));
    if (a.coins) svg.append(tip(s('rect', { x: lw, y: y + 6, width: Math.max(4, w), height: 20, rx: 5, fill: f.color, class: 'grow-x', style: `animation-delay:${i * 0.12}s` }), `${a.name}: ${a.coins} coins · ${f.label} with your chosen stores`));
    svg.append(s('text', { x: lw + Math.max(4, w) + 8, y: y + 21, 'font-size': 14, 'font-weight': 700, fill: 'currentColor' }, a.coins ? `${a.coins}` : '0'),
      s('text', { x: lw + Math.max(4, w) + 40, y: y + 21, 'font-size': 13, fill: 'currentColor', opacity: .8 }, `${a.fit === 'great' ? '★ ' : ''}${f.label}${a.copied ? ' · copied' : ''}${a.tired >= 0.45 ? ' · tired' : ''}`));
  });
  return svg;
}
// Score parts: points earned out of the points available, with how to earn more.
function scoreParts(parts) {
  const col = { business: 'var(--s1)', target: 'var(--s3)', smart: 'var(--s4)' };
  return h('div', { class: 'parts' }, parts.map((p, i) => h('div', { class: 'part' },
    h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('b', {}, p.name), h('span', { class: 'serif', style: { fontSize: '22px' } }, `${Math.round(p.got)}`, h('span', { class: 'small muted' }, ` / ${p.max}`))),
    h('div', { class: 'meter big' }, h('i', { class: 'grow-x', style: { width: pct(p.got / p.max), background: col[p.id], animationDelay: `${i * 0.2}s` } })),
    h('div', { class: 'small muted' }, p.how))));
}
const bullets = (list, kind) => h('div', { class: `blist ${kind}` }, list.length ? list.map((x, i) => h('div', { class: 'bl rise', style: { animationDelay: `${0.2 + i * 0.25}s` } }, h('span', { class: 'ic' }, x.icon), h('span', {}, x.text))) : h('div', { class: 'bl' }, h('span', { class: 'ic' }, '·'), h('span', {}, kind === 'fix' ? 'Nothing big to fix. Keep it up!' : 'Look at the numbers below.')));


// Relationship movement: before → after on a 0-100 meter, with the customer's own words.
function relList(rows, n = 6) {
  return h('div', { class: 'rels' }, rows.slice(0, n).map((r, i) => h('div', { class: 'relrow rise', style: { animationDelay: `${0.15 + i * 0.12}s` } },
    h('div', { class: 'rface', style: { backgroundImage: `url(${img(r.face)})` } }),
    h('div', { class: 'grow' }, h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('b', {}, r.name), h('span', { class: `pill ${r.delta > 0 ? 'good' : r.delta < 0 ? 'bad' : ''}` }, `❤ ${r.before} → ${r.after}`)),
      h('div', { class: 'rbar' }, h('i', { class: 'was', style: { width: `${r.before}%` } }), h('i', { class: 'now grow-x', style: { width: `${r.after}%`, background: r.delta >= 0 ? 'var(--s3)' : 'var(--s2)' } })),
      r.voice ? h('div', { class: 'voice' }, r.voice) : null,
      r.reasons.length ? h('div', { class: 'tiny', style: { opacity: .75 } }, r.reasons.slice(0, 3).map(x => `${x.delta > 0 ? '+' : ''}${x.delta} ${x.text}`).join(' · ')) : null))));
}
// Field team: each MR's moves, how their skill and motivation moved, and their own words.
function fieldList(F) {
  const LV = { high: 'High', good: 'Good', developing: 'Developing', low: 'Low' };
  const arrow = x => `${LV[x.from]}${x.from !== x.to ? ` → ${LV[x.to]}` : ''}${x.up ? ' ▲' : x.down ? ' ▼' : ''}`;
  const FIT = { right: ['good', 'right fit'], partial: ['', 'partial fit'], wrong: ['bad', 'wrong fit'] };
  return h('div', {},
    h('div', { class: 'row small', style: { gap: '8px', flexWrap: 'wrap', marginBottom: '8px' } }, h('span', { class: 'pill' }, `Support matched to need: ${F.coaching}/100`), h('span', { class: 'pill' }, `Work spread across beats: ${F.balance}/100`),
      F.offer ? h('span', { class: `pill ${F.offer.kept ? 'good' : 'bad'}` }, F.offer.kept ? `${F.offer.mr} turned down ChocoZing` : `${F.offer.mr} left for ChocoZing`) : null,
      F.missedTarget ? h('span', { class: 'pill bad' }, 'A badly missed target last quarter wore the team down') : null),
    h('div', { class: 'rels' }, F.mrs.map((m, i) => h('div', { class: 'relrow rise', style: { animationDelay: `${0.15 + i * 0.12}s` } },
      h('div', { class: 'rface', style: { display: 'grid', placeItems: 'center', fontWeight: 700, background: 'var(--s1)', color: '#fff' } }, m.name.split(' ').map(x => x[0]).join('')),
      h('div', { class: 'grow' }, h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('b', {}, `${m.name}${m.left ? ' (left)' : ''}`), h('span', { class: 'tiny muted' }, m.label)),
        h('div', { class: 'small' }, `Skill: ${arrow(m.skill)} · Motivation: ${arrow(m.will)} · ${m.load} chosen customer${m.load === 1 ? '' : 's'} on the beat${m.overloaded ? ' (overloaded)' : m.idle ? ' (idle)' : ''}${m.beatGrowth != null ? ` · beat ${m.beatGrowth >= 0 ? '+' : ''}${Math.round(m.beatGrowth * 100)}%` : ''}`),
        h('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap', margin: '4px 0' } }, m.moves.length ? m.moves.map(x => h('span', { class: `pill ${FIT[x.fit][0]}` }, `${x.name}: ${FIT[x.fit][1]}`)) : h('span', { class: 'pill' }, 'Routine joint day only'),
          m.reward ? h('span', { class: `pill ${m.reward === 'earned' ? 'good' : 'bad'}` }, m.reward === 'earned' ? '🏅 Rewarded' : '🏅 Reward not earned') : null),
        h('div', { class: 'voice' }, m.voice))))));
}
// Activity effectiveness: what each activity was for, what it did, and the learning.
const VERD = { good: ['pill good', '✓ Worked'], ok: ['pill', '• Mixed'], bad: ['pill bad', '✗ Fix'] };
function actTable(acts) {
  return h('table', { class: 't eff' }, h('tr', {}, ['Activity', 'Coins', 'Where', 'What happened', 'Verdict and learning'].map(x => h('th', {}, x))),
    acts.map(a => h('tr', {}, h('td', {}, h('b', {}, `${a.icon} ${a.name}`)), h('td', {}, a.coins), h('td', { class: 'small' }, (a.customers || []).join(', ') || 'Whole town'), h('td', { class: 'small' }, a.what),
      h('td', { class: 'small' }, h('span', { class: (VERD[a.verdict] || VERD.ok)[0] }, (VERD[a.verdict] || VERD.ok)[1]), ' ', a.learning))));
}
// Product report: sales, growth and share of our business per product.
function skuChart(rows, W = 760) {
  return hbars(rows.filter(r => r.sales > 0 || r.prev > 0).map((r, i) => ({ label: r.name, value: r.sales, color: SERIES[i % SERIES.length], note: `${r.growth == null ? 'new' : spct(r.growth)} on last quarter, ${pct(r.contribution)} of our sales` })), { fmt: x => lakh(x), width: W });
}

// Persona radar: six competencies, this quarter (filled) against last quarter (dashed) and the room average (dotted).
const COMPS = () => (META.competencies || []).map(c => c.name);
function personaRadar(P, size = 380) {
  const sets = [];
  if (P.room) sets.push({ name: 'Room average', color: 'var(--copper)', dash: '1 5', values: P.room });
  if (P.prev) sets.push({ name: 'Last quarter', color: 'var(--ink-2)', dash: '4 4', values: P.prev });
  sets.push({ name: 'This quarter', color: 'var(--teal)', fill: 'var(--teal)', values: P.now });
  return radar(COMPS(), sets, { size, scores: P.now });
}
function personaLegend(P) {
  return h('div', { class: 'row small', style: { gap: '14px', justifyContent: 'center' } },
    h('span', {}, h('i', { class: 'sw', style: { background: 'var(--teal)' } }), 'This quarter'),
    P.prev ? h('span', {}, h('i', { class: 'sw', style: { background: 'var(--ink-2)' } }), 'Last quarter (dashed)') : null,
    P.room ? h('span', {}, h('i', { class: 'sw', style: { background: 'var(--copper)' } }), 'Room average (dotted)') : null);
}
const sgn = n => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`;
// One competency: score, change, the model it is aligned with, what shapes it, and this quarter's evidence.
function compBlock(c) {
  const chip = (n, label) => n == null ? null : h('span', { class: `dl ${n >= 0 ? 'up' : 'dn'}` }, `${sgn(n)} ${label}`);
  return h('div', { class: 'comp' },
    h('div', { class: 'ch' }, h('h3', {}, c.name), h('div', {}, h('span', { class: 'sc' }, c.score), chip(c.prev == null ? null : c.score - c.prev, 'vs last quarter'), chip(c.room == null ? null : c.score - c.room, 'vs room'))),
    h('div', { class: 'model' }, `Aligned with ${c.model} · built from ${c.from.join(' + ')}`),
    h('div', { class: 'shape' }, h('b', {}, 'What shapes this score: '), c.shape),
    c.plus.map(x => h('div', { class: 'ev' }, h('b', { class: 'p' }, '+'), h('span', {}, x))),
    c.minus.map(x => h('div', { class: 'ev' }, h('b', { class: 'n' }, '−'), h('span', {}, x))),
    c.imbalance ? h('div', { class: 'bal' }, h('b', {}, '⚖ Inside this score: '), c.parts.map(p => h('span', { style: { marginRight: '12px' } }, `${p.name} `, h('i', { class: 'bar', style: { width: `${p.value * 0.8}px`, background: p.value >= 60 ? 'var(--teal)' : 'var(--gold)' } }), ` ${p.value}`)), h('div', {}, c.imbalance)) : null);
}
function watchBox(W) {
  return h('div', { class: 'watch' }, h('div', { class: 'eyebrow', style: { color: 'var(--copper)' } }, '⚠ Watch-out for your strongest area'),
    h('h3', {}, `${W.name} · ${W.score}`),
    h('p', { class: 'small' }, W.vsRoom != null && W.vsRoom > 0 ? `Your top strength, ${W.vsRoom} points above the room.` : 'Your top strength.', W.evidence ? ` ${W.evidence}` : ''),
    h('p', { class: 'small' }, h('b', {}, 'When overused: '), W.overused),
    h('p', { class: 'small' }, h('b', {}, 'Ask yourself: '), W.ask));
}
// Ambition ladder: what was promised (on the start) and what was delivered, quarter by quarter, with the 2X line.
function ambitionChart(T, W = 720) {
  const rows = T.ladder, H = 230, L = 50, B = 30, top = Math.max(1.05, ...rows.map(r => Math.max(r.target, r.achieved))) * 1.1;
  const Y = v => 10 + (H - 10 - B) * (1 - Math.max(0, v) / top), bw = Math.min(46, (W - L - 20) / Math.max(4, rows.length) / 2.6);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img' });
  svg.append(s('line', { x1: L, x2: W - 10, y1: Y(1), y2: Y(1), stroke: 'var(--gold)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }), s('text', { x: W - 12, y: Y(1) - 6, 'text-anchor': 'end', 'font-size': 12, 'font-weight': 700, fill: 'currentColor' }, '2X = +100%'));
  svg.append(s('line', { x1: L, x2: W - 10, y1: Y(0), y2: Y(0), stroke: 'currentColor', opacity: .3 }));
  rows.forEach((r, i) => {
    const cx = L + (W - L - 20) * (i + 0.5) / 4;
    [[r.target, 'var(--s4)', -bw - 2, 'Promised'], [r.achieved, r.met ? 'var(--s3)' : 'var(--s2)', 2, 'Delivered']].forEach(([v, col, dx, lab], k) => {
      svg.append(tip(s('rect', { x: cx + dx, y: Y(v), width: bw, height: Math.max(2, Y(0) - Y(v)), rx: 4, fill: col, class: 'grow-y', style: `animation-delay:${i * 0.2 + k * 0.1}s` }), `Q${r.q} ${lab}: ${spct(v)}`),
        s('text', { x: cx + dx + bw / 2, y: Y(v) - 5, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: 'currentColor' }, spct(v)));
    });
    svg.append(s('text', { x: cx, y: H - 10, 'text-anchor': 'middle', 'font-size': 12, fill: 'currentColor' }, `Q${r.q} · ${r.band}`));
  });
  return svg;
}

// ----------------------------------------------------------------------------- scene builders
function quarterScenes(rep) {
  const v = rep.visual, I = v.insights, clip = i => rep.clips && rep.clips[i] ? `/audio/${rep.clips[i]}` : null;
  // Reports written before the 7-scene version have 5 paragraphs: they map to scenes 1, 3, 4, 6 and 7.
  const map = rep.scenes.length === 5 ? [0, null, 1, 2, null, 3, 4] : [0, 1, 2, 3, 4, 5, 6];
  const txt = i => map[i] == null ? '' : rep.scenes[map[i]], cl = i => map[i] == null ? null : clip(map[i]);
  const metBadge = I.target.met ? h('span', { class: 'badge good' }, '✓ Target kept') : h('span', { class: 'badge bad' }, '✗ Target missed');
  return [
    { text: txt(0), clip: cl(0), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, `${v.team} · ${v.town.name} · Quarter ${v.q}`),
        h('div', { class: 'row', style: { gap: '4vw', alignItems: 'center', flex: 1, minHeight: 0 } },
          h('div', { class: 'ringbox rise d1', style: { color: 'var(--cream)' } }, scoreRing(v.score)),
          h('div', { class: 'grow' }, h('h1', { class: 'rise d1' }, rep.headline),
            h('div', { class: 'row rise d3', style: { gap: '1vw', marginTop: '1.4vw' } }, metBadge, h('span', { class: 'badge' }, `${pct(v.score.pctPar)} of par`), h('span', { class: 'badge' }, `Sales ${lakh(v.sales)}`)),
            h('div', { class: 'legend rise d4' }, h('span', {}, h('i', { style: { background: 'var(--s1)' } }), 'Business'), h('span', {}, h('i', { style: { background: 'var(--s3)' } }), 'Target'), h('span', {}, h('i', { style: { background: 'var(--s4)' } }), 'Smart moves')),
            v.summary ? h('p', { class: 'rise d4 sumline' }, v.summary.split('. ').slice(0, 2).join('. ').replace(/\.?$/, '.')) : null)));
    } },
    { text: txt(1), clip: cl(1), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'The promise'), h('h2', { class: 'rise' }, `${I.target.band || ''} target: ${I.target.met ? 'promise kept!' : 'promise missed.'}`),
        h('div', { class: 'row', style: { gap: '2vw', alignItems: 'stretch', flex: 1, minHeight: 0, marginTop: '1vw' } },
          h('div', { class: 'panel rise d1 grow', style: { display: 'flex', alignItems: 'center' } }, targetChart(I.target)),
          h('div', { class: 'panel rise d3', style: { width: '34%' } }, h('div', { class: 'eyebrow', style: { color: 'var(--copper)' } }, 'In plain words'),
            h('p', { style: { fontSize: 'clamp(13px,1.35vw,20px)', margin: 0 } }, I.target.met
              ? (I.target.jump >= 0.15 ? 'Ambition, delivered. That is how trust and growth are built.' : 'Promise kept. Next time, can you promise a little more?')
              : `You were ${Math.round((I.target.set - I.target.achieved) * 100)} points short. We acknowledge the ambition, but we judge the execution: build the plan first, then promise.`),
            h('p', { class: 'small', style: { opacity: .75 } }, `Targets are measured against where the town started. You promised ${spct(I.target.jump)} over last quarter and grew ${spct(I.target.quarter)}.`))));
    } },
    { text: txt(2), clip: cl(2), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Scorecard'), h('h2', { class: 'rise' }, 'The numbers'),
        h('div', { class: 'tiles' }, [['Sales', lakh(v.sales), `was ${lakh(v.prevSales)}`], ['Profit', lakh(v.profit), ''], ['From new customers', lakh(v.newSales), ''], ['Coins used', `${v.coinsSpent} / ${v.budget}`, 'unspent coins stay in profit']].map(([l, x, sub], i) => h('div', { class: `tile flip d${i + 1}` }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, x), sub ? h('div', { class: 'l', style: { textTransform: 'none' } }, sub) : null))),
        h('div', { class: 'row', style: { gap: '1.4vw', alignItems: 'stretch', marginTop: '1.4vw', flex: 1, minHeight: 0 } },
          h('div', { class: 'panel rise d4 grow', style: { position: 'relative' } }, fill(lines([
            { name: 'Our sales', color: 'var(--s1)', points: v.salesTrail.map(p => ({ x: p.q, y: p.sales })) },
            { name: 'Par', color: 'var(--ink-2)', dash: '5 4', points: v.salesTrail.filter(p => p.par).map(p => ({ x: p.q, y: p.par })) }], { width: 600, height: 230, fmt: x => lakh(x) }))),
          h('div', { class: 'panel rise d5', style: { width: '40%', overflow: 'hidden' } }, h('div', { class: 'eyebrow', style: { color: 'var(--copper)' } }, 'By product'), skuChart(v.skus.rows, 520))));
    } },
    { text: txt(3), clip: cl(3), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Customer by customer'), h('h2', { class: 'rise' }, 'Where the growth came from'),
        h('div', { class: 'row', style: { gap: '1.6vw', alignItems: 'stretch', flex: 1, minHeight: 0, marginTop: '.8vw' } },
          h('div', { class: 'panel rise d1 grow', style: { overflow: 'hidden' } }, customerChart(v.customers)),
          h('div', { class: 'panel rise d3', style: { width: '36%', overflow: 'hidden' } }, h('div', { class: 'eyebrow', style: { color: 'var(--copper)' } }, '❤ Customer voice'), relList(v.relationships.filter(r => r.voice), 2))));
    } },
    { text: txt(4), clip: cl(4), build(el) {
      const good = I.activities.filter(a => a.verdict === 'good').slice(0, 1), bad = I.activities.filter(a => a.verdict === 'bad').slice(0, 1);
      el.append(h('div', { class: 'eyebrow rise' }, 'Activities'), h('h2', { class: 'rise' }, `What our ${v.coinsSpent} coins did`),
        h('div', { class: 'row', style: { gap: '1.4vw', alignItems: 'stretch', flex: 1, minHeight: 0, marginTop: '.8vw' } },
          h('div', { class: 'panel rise d1 grow' }, coinChart(I.activities)),
          h('div', { class: 'panel rise d3', style: { width: '34%' } }, [...good.map(a => ['✓ Worked', 'var(--good)', a]), ...bad.map(a => ['✗ To fix', 'var(--bad)', a])].map(([t, c, a]) => h('div', { style: { marginBottom: '1vw' } }, h('div', { class: 'eyebrow', style: { color: c } }, `${t}: ${a.name}`), h('div', { class: 'small' }, a.learning))))));
    } },
    { text: txt(5), clip: cl(5), build(el) {
      const bi = v.bigIdea;
      el.append(h('div', { class: 'eyebrow rise' }, 'The news and your big idea'), h('h2', { class: 'rise' }, 'Opportunity taken… or missed?'),
        bi ? h('div', { class: 'panel rise d1', style: { marginTop: '.6vw' } }, h('b', {}, `💡 Big idea: ${bi.verdict}`), bi.added > 0 ? ` (+${lakh(bi.added)})` : '', h('span', { class: 'small', style: { opacity: .8 } }, ` · ${bi.learning}`)) : null,
        h('div', { class: 'cards', style: { marginTop: '1vw', gridTemplateColumns: `repeat(${v.news.length}, 1fr)` } }, v.news.map((n, i) => h('div', { class: `ncard flip d${i + 2}` },
          h('div', { class: 'p', style: { backgroundImage: `url(${img(n.img)})` } }),
          h('div', { class: 'b' }, h('div', { class: `verdict ${n.ok ? 'ok' : 'no'}` }, verdict(n)), h('div', { style: { fontWeight: 700 } }, n.title), h('div', { class: 'tiny', style: { marginTop: '4px' } }, n.line))))));
    } },
    { text: txt(6), clip: cl(6), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, v.q < 4 ? 'Coach’s corner' : 'Before you go'), h('h2', { class: 'rise' }, 'What went right · What to fix'),
        h('div', { class: 'row', style: { gap: '1.4vw', alignItems: 'stretch', flex: 1, minHeight: 0, marginTop: '.8vw' } },
          h('div', { class: 'panel grow rise d1' }, h('div', { class: 'eyebrow', style: { color: 'var(--good)' } }, '✓ Went right'), bullets(I.right.slice(0, 2), 'right')),
          h('div', { class: 'panel grow rise d2' }, h('div', { class: 'eyebrow', style: { color: 'var(--bad)' } }, '✗ To fix'), bullets(I.fix.slice(0, 2), 'fix')),
          I.tips.length && v.q < 4 ? h('div', { class: 'panel grow rise d3' }, h('div', { class: 'eyebrow', style: { color: 'var(--copper)' } }, '→ Next quarter'), bullets(I.tips.slice(0, 2), 'tips')) : null),
        v.lookBack && v.lookBack.story ? h('div', { class: 'panel rise d4', style: { marginTop: '1vw' } }, h('b', {}, '🔁 Did you learn? '), h('span', { class: 'small' }, v.lookBack.story)) : null);
    } },
    ...(v.persona ? [{ text: `${v.persona.say} ${v.thinkBig ? `${v.thinkBig.verdict.title.replace(/^\S+\s/, '')}. ${v.thinkBig.next}` : ''}`, clip: null, build(el) {
      const P = v.persona, T = v.thinkBig;
      const top = P.items.slice().sort((a, b) => b.score - a.score)[0], imb = P.items.find(c => c.imbalance);
      el.append(h('div', { class: 'eyebrow rise' }, 'Your leadership profile'), h('h2', { class: 'rise' }, P.style.name),
        h('div', { class: 'row', style: { gap: '1.6vw', alignItems: 'stretch', flex: 1, minHeight: 0, marginTop: '.6vw' } },
          h('div', { class: 'panel pop', style: { width: '42%', display: 'flex', alignItems: 'center' } }, personaRadar(P, 380)),
          h('div', { class: 'grow', style: { display: 'flex', flexDirection: 'column', gap: '.8vw' } },
            h('div', { class: 'panel rise d2' }, h('div', { class: 'eyebrow' }, 'Strongest'), h('div', { class: 'serif', style: { fontSize: 'clamp(18px,2.2vw,32px)' } }, `${top.name} ${top.score}`), top.plus[0] ? h('div', { class: 'small' }, top.plus[0]) : null),
            P.watch ? h('div', { class: 'panel rise d3', style: { borderLeft: '5px solid var(--gold)' } }, h('div', { class: 'eyebrow', style: { color: 'var(--copper)' } }, '⚠ Watch-out'), h('div', { class: 'small' }, P.watch.overused)) : null,
            imb ? h('div', { class: 'panel rise d4' }, h('div', { class: 'eyebrow' }, 'Imbalance'), h('div', { class: 'small' }, `${imb.name} ${imb.score}: ${imb.parts.map(p => `${p.name} ${p.value}`).join(', ')}. ${imb.imbalance.split('. ')[0]}.`)) : null,
            h('div', { class: 'panel rise d5' }, h('div', { class: 'small' }, h('b', {}, `To grow: ${P.grow.dim}. `), P.grow.tip)))));
    } }] : []),
  ];
}

function filmScenes(f) {
  const y = f.year, s = f.scenes, clip = i => f.clips && f.clips[i] ? `/audio/${f.clips[i]}` : null;
  return [
    { text: s[0], clip: clip(0), build(el) {
      const sc = h('div', { class: 'huge rise d2' }, '0');
      el.append(h('div', { class: 'eyebrow rise' }, `${y.team} · ${y.town.name} · The year in review`), h('h1', { class: 'rise d1' }, f.headline),
        h('div', { class: 'row', style: { marginTop: 'auto', gap: '5vw', alignItems: 'flex-end' } }, h('div', {}, h('div', { class: 'eyebrow' }, 'Year score'), sc), h('div', { class: 'rise d3' }, h('div', { class: 'eyebrow' }, 'Against par'), h('div', { class: 'huge', style: { color: 'var(--cream)' } }, y.facts.pctPar))));
      countUp(sc, y.facts.yearScore);
    } },
    { text: s[1], clip: clip(1), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Quarter by quarter'), h('h2', { class: 'rise' }, 'Target and result'),
        h('div', { class: 'tiles', style: { marginTop: '1vw' } }, y.quarters.map((q, i) => h('div', { class: `tile flip d${i + 1}` }, h('div', { class: 'l' }, `Quarter ${q.q}`), h('div', { class: 'v' }, `${spct(q.target)} → ${spct(q.achieved)}`), h('div', { class: 'small' }, `Score ${Math.round(q.score)} · ${pct(q.pctPar)} of par${q.wins ? ` · ${q.wins} won` : ''}`)))),
        h('div', { class: 'panel rise d5', style: { marginTop: '1.4vw', flex: 1, minHeight: 0, position: 'relative' } }, fill(lines([{ name: 'Our sales', color: 'var(--s1)', points: y.quarters.map(q => ({ x: q.q, y: q.sales })) }, { name: 'Par', color: 'var(--ink-2)', dash: '5 4', points: y.quarters.map(q => ({ x: q.q, y: q.par })) }], { width: 900, height: 220, fmt: x => lakh(x) }))));
    } },
    { text: s[2], clip: clip(2), build(el) {
      const all = y.quarters.flatMap(q => q.news.map(n => ({ ...n, q: q.q })));
      const best = all.find(n => n.ok && n.kind === 'opportunity'), miss = all.find(n => !n.ok && n.kind === 'opportunity') || all.find(n => !n.ok);
      el.append(h('div', { class: 'eyebrow rise' }, 'Best moment · biggest miss'), h('div', { class: 'row', style: { gap: '2vw', marginTop: '1vw', alignItems: 'stretch' } },
        [best && ['Best moment', best], miss && ['Biggest miss', miss]].filter(Boolean).map(([t, n], i) => h('div', { class: `ncard flip d${i + 1}`, style: { flex: 1 } }, h('div', { class: 'p', style: { backgroundImage: `url(${img(n.img)})` } }), h('div', { class: 'b' }, h('div', { class: `verdict ${n.ok ? 'ok' : 'no'}` }, `${t} · Q${n.q}`), h('h3', {}, n.title), h('div', {}, n.line))))));
    } },
    { text: s[3], clip: clip(3), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Your strategy path'), h('div', { class: 'panel rise d1', style: { flex: 1, minHeight: 0, display: 'flex', justifyContent: 'center' } },
        fill( strategyMap([{ name: y.team, x: y.point.x, y: y.point.y, color: 'var(--s2)', r: 12, path: y.point.path }], { size: 380 }))));
    } },
    { text: s[4], clip: clip(4), build(el) {
      el.append(h('div', { class: 'row', style: { flex: 1, gap: '3vw', alignItems: 'center' } },
        h('div', { class: 'panel pop', style: { width: '44%' } }, radar(COMPS(), [{ name: 'Q1', color: 'var(--ink-2)', dash: '4 4', values: y.comps.first }, { name: 'Year', color: 'var(--teal)', fill: 'var(--teal)', values: y.comps.year }], { size: 380, scores: y.comps.year })),
        h('div', { class: 'grow' }, h('div', { class: 'eyebrow rise' }, 'Your leader style'), h('div', { class: 'huge rise d1', style: { fontSize: 'clamp(36px,5.5vw,90px)' } }, y.style.name), h('h2', { class: 'rise d2', style: { color: 'var(--cream)' } }, y.style.line))));
    } },
  ];
}

function roomScenes(r) {
  const T = r.teams.slice().sort((a, b) => b.score.total - a.score.total), col = id => SERIES[TEAMS_ORDER.indexOf(id) % 6], t = r.text || { patterns: [], questions: [] };
  return [
    { text: `Quarter ${r.q}: the leaderboard, scored against par so every town is compared fairly.`, build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, `Whole room · Quarter ${r.q}`), h('h1', { class: 'rise' }, t.headline || 'The room this quarter'),
        h('div', { class: 'panel rise d1', style: { marginTop: '1vw' } }, hbars(T.map(x => ({ label: x.team, value: x.score.total, color: col(x.id), note: `${x.town} · ${pct(x.pctPar)} of par` })), { max: 100, fmt: v => Math.round(v), width: 900 })));
    } },
    { text: 'The strategy map. Across: existing to new customers. Up: everyday to premium. Teams in different corners can both win.', build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Strategy map'), h('div', { class: 'panel rise d1', style: { flex: 1, minHeight: 0, position: 'relative' } }, fill(
        strategyMap(T.filter(x => x.point).map(x => ({ name: x.team, x: x.point.x, y: x.point.y, r: 6 + x.score.total / 9, color: col(x.id), path: x.point.path, note: `score ${Math.round(x.score.total)}` })), { size: 380 }))));
    } },
    { text: 'Targets set against targets achieved, team by team.', build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Ambition and realism'), h('h2', { class: 'rise' }, 'Target set vs achieved'),
        h('div', { class: 'panel rise d1' }, h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Team'), h('th', {}, 'Town'), h('th', {}, 'Target'), h('th', {}, 'Achieved'), h('th', {}, 'Target score')),
          T.map(x => h('tr', {}, h('td', {}, h('b', {}, x.team)), h('td', {}, x.town), h('td', {}, spct(x.target)), h('td', {}, h('b', { style: { color: x.achieved >= x.target ? 'var(--good)' : 'var(--bad)' } }, spct(x.achieved))), h('td', {}, `${Math.round(x.score.target)}/20`))))));
    } },
    { text: 'Who spotted each opportunity and threat, and who missed it.', build(el) {
      const ids = [...new Set(T.flatMap(x => x.news.map(n => n.id)))];
      const title = id => (r.news.find(n => n.id === id) || {}).title || id;
      el.append(h('div', { class: 'eyebrow rise' }, 'Reading the market'), h('h2', { class: 'rise' }, 'Spotted or missed'),
        h('div', { class: 'panel rise d1', style: { overflow: 'auto' } }, h('table', { class: 't' }, h('tr', {}, h('th', {}, 'News'), T.map(x => h('th', {}, x.team))),
          ids.map(id => h('tr', {}, h('td', {}, title(id)), T.map(x => { const n = x.news.find(z => z.id === id); return h('td', {}, n ? (n.ok ? '✅' : '❌') : '—'); }))))));
    } },
    { text: 'The big ideas this quarter.', build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Big ideas'), h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(3, 1fr)', gap: '1vw', marginTop: '1vw' } },
        T.map((x, i) => h('div', { class: `panel flip d${i % 6 + 1}` }, h('b', {}, x.team), ' ', h('span', { class: 'pill gold' }, (META.ideaTypes[x.ideaType] || {}).name || ''), h('div', { class: 'small', style: { marginTop: '6px' } }, (x.idea || '—').slice(0, 180)), h('div', { class: 'tiny muted' }, x.ideaSales ? `Added ${lakh(x.ideaSales)}` : 'Added nothing')))));
    } },
    { text: t.patterns.join(' '), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Patterns across the room'), h('div', { class: 'grid', style: { gridTemplateColumns: '1fr 1fr', gap: '2vw', marginTop: '1vw' } },
        h('div', { class: 'panel rise d1' }, h('h3', {}, 'What we see'), t.patterns.map(p => h('p', {}, '• ' + p))),
        h('div', { class: 'panel rise d2' }, h('h3', {}, 'Let’s discuss'), t.questions.map(p => h('p', {}, '❓ ' + p)))));
    } },
  ];
}

let TEAMS_ORDER = [];
function roomFilmScenes(d) {
  const f = d.film, s = f.scenes, clip = i => f.clips && f.clips[i] ? `/audio/${f.clips[i]}` : null, col = id => SERIES[TEAMS_ORDER.indexOf(id) % 6];
  const ranked = d.teams.slice().sort((a, b) => b.facts.yearScore - a.facts.yearScore);
  return [
    { text: s[0], clip: clip(0), build(el) { el.append(h('div', { class: 'eyebrow rise' }, 'BOUNDLESS · The whole room'), h('h1', { class: 'rise d1', style: { fontSize: 'clamp(40px,7vw,120px)' } }, f.headline), h('div', { class: 'stores', style: { marginTop: 'auto', gridTemplateColumns: `repeat(${d.teams.length},1fr)` } }, d.teams.map((t, i) => h('div', { class: `store rise d${i + 1}` }, h('div', { class: 'n' }, t.team), h('div', { class: 'g' }, t.town.name))))); } },
    { text: s[1], clip: clip(1), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'How the leaderboard moved'), h('div', { class: 'panel rise d1', style: { flex: 1, minHeight: 0, position: 'relative' } },
        fill(lines(d.teams.map(t => ({ name: t.team, color: col(t.id), points: t.quarters.map(q => ({ x: q.q, y: q.score })) })), { width: 900, height: 330, fmt: x => Math.round(x), yMin: 0 }))));
    } },
    { text: s[2], clip: clip(2), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Strategy map: the year'), h('div', { class: 'panel rise d1', style: { flex: 1, minHeight: 0, position: 'relative' } }, fill(
        strategyMap(d.teams.map(t => ({ name: t.team, x: t.point.x, y: t.point.y, r: 6 + t.facts.yearScore / 9, color: col(t.id), path: t.point.path })), { size: 380 }))));
    } },
    { text: s[3], clip: clip(3), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Best moments · biggest misses'), h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(3, 1fr)', gap: '1vw', marginTop: '1vw' } },
        ranked.map((t, i) => h('div', { class: `panel flip d${i % 6 + 1}` }, h('b', {}, t.team), h('div', { class: 'tiny' }, t.facts.bestTake ? '✅ ' + t.facts.bestTake : ''), h('div', { class: 'tiny' }, t.facts.biggestMiss ? '❌ ' + t.facts.biggestMiss : '')))));
    } },
    { text: s[4], clip: clip(4), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'One more thing'), h('h1', { class: 'rise d1' }, 'Every town had the same par.'),
        h('div', { class: 'panel rise d2', style: { marginTop: '1vw' } }, hbars(ranked.map(t => ({ label: `${t.team} (${t.town.name})`, value: Math.round(100 * t.quarters.reduce((a, q) => a + q.pctPar, 0) / t.quarters.length), color: col(t.id) })), { width: 900, fmt: v => `${v}%`, marker: { value: 100, label: 'par: the same in every town' } })),
        h('h2', { class: 'rise d4', style: { marginTop: '1vw' } }, 'The difference was never the town. It was the thinking.'));
    } },
  ];
}

// ----------------------------------------------------------------------------- the race (big screen, after any quarter)
function raceScenes(rows, q) {
  const live = rows.filter(r => r.score != null), lead = live[0], club = live.filter(r => r.twoX);
  const best2x = live.slice().sort((a, b) => b.x - a.x)[0];
  return [
    { text: `After quarter ${q}, ${lead.team} leads the room with ${Math.round(lead.score)} points. Scores are against each town's par, so every town is compared fairly.`, build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, `The race · after quarter ${q}`), h('h1', { class: 'rise d1' }, `${lead.team} leads the room`),
        h('div', { class: 'panel rise d2', style: { marginTop: '1.4vw', flex: 1, minHeight: 0 } }, hbars(live.map(r => ({ label: r.team, value: r.score, color: teamColor(r), note: `${r.town}, ${r.pctPar}% of par` })), { max: 100, width: 900, fmt: v => Math.round(v) })));
    } },
    { text: `Quarter by quarter. Each line is one team's score for the year so far. Watch who is climbing and who is slipping.`, build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Quarter by quarter'), h('h2', { class: 'rise' }, 'Who is climbing?'),
        h('div', { class: 'panel rise d1', style: { marginTop: '1vw', flex: 1, minHeight: 0, position: 'relative' } }, fill(raceChart(live, { width: 900, height: 330 }))));
    } },
    { text: club.length ? `The 2X Club: ${club.map(r => r.team).join(' and ')} ${club.length > 1 ? 'are' : 'is'} already selling twice what their town sold at the start!` : `Nobody has reached 2X yet. ${best2x.team} is closest at ${best2x.x.toFixed(2)} times. Bold targets earn bigger budgets: who will go for it?`, build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'The big prize'), h('h2', { class: 'rise' }, 'Road to 2X'),
        h('div', { class: 'panel rise d1', style: { marginTop: '1vw' } }, roadTo2X(live)));
    } },
  ];
}

// ----------------------------------------------------------------------------- playback
function show(i) {
  clearTimeout(timer); audio.pause();
  if (i >= SCENES.length) { playing = false; $('#pp').textContent = '▶'; Music.end(); finish(); return; }
  idx = Math.max(0, i);
  const sc = SCENES[idx];
  sceneEl.replaceChildren(); const el = h('div', { class: 'scene' }); sceneEl.append(el); sc.build(el);
  capTimers.forEach(clearTimeout); capTimers = [];
  const chunks = capChunks(sc.text || '');
  cap.textContent = chunks[0] || ''; cap.classList.toggle('off', !captions || !sc.text);
  $$('#prog i b').forEach((b, k) => { b.style.transition = 'none'; b.style.width = k < idx ? '100%' : '0'; });
  if (!playing) return;
  const bar = $$('#prog i b')[idx];
  const next = () => { timer = setTimeout(() => show(idx + 1), 900); };
  const animate = ms => {
    requestAnimationFrame(() => { bar.style.transition = `width ${ms}ms linear`; bar.style.width = '100%'; });
    // Long narration: show it a sentence or two at a time, paced by length, so the caption never covers the scene.
    const total = chunks.reduce((a, c) => a + c.length, 0) || 1; let at = 0;
    chunks.forEach((c, k) => { if (k) capTimers.push(setTimeout(() => { cap.textContent = c; }, at * ms / total)); at += c.length; });
  };
  Music.duck(!!sc.clip);
  if (sc.clip) {
    audio = new Audio(sc.clip); audio.onended = next;
    audio.onloadedmetadata = () => animate(audio.duration * 1000);
    audio.play().catch(() => { const ms = readTime(sc.text); animate(ms); timer = setTimeout(() => show(idx + 1), ms); });
  } else { const ms = readTime(sc.text); animate(ms); timer = setTimeout(() => show(idx + 1), ms); }
}
// Split text into caption-sized pieces of whole sentences (about two lines each).
function capChunks(t) {
  const sents = t.match(/[\s\S]*?[.!?]+["”’)]*(?=\s|$)\s*|[\s\S]+$/g) || [t]; const out = []; let cur = '';
  sents.forEach(x => { if (cur && (cur + x).length > 150) { out.push(cur.trim()); cur = ''; } cur += x; });
  if (cur.trim()) out.push(cur.trim()); return out;
}
const readTime = t => Math.max(6000, (t || '').split(/\s+/).length / 2.5 * 1000);
function play() { Music.start(); playing = true; $('#pp').textContent = '⏸'; $('#start').classList.add('hidden'); if (idx < 0 || idx >= SCENES.length) show(0); else show(idx); }
function pause() { Music.pause(); capTimers.forEach(clearTimeout); playing = false; $('#pp').textContent = '▶'; clearTimeout(timer); audio.pause(); }
function finish() { if (recorder && recorder.state === 'recording') setTimeout(() => recorder.stop(), 1200); }
$('#go').onclick = play; $('#pp').onclick = () => (playing ? pause() : play());
$('#next').onclick = () => show(idx + 1); $('#prev').onclick = () => show(idx - 1);
$('#mu').textContent = Music.on ? '♪ Music on' : '♪ Music off';
$('#mu').onclick = () => { $('#mu').textContent = Music.toggle() ? '♪ Music on' : '♪ Music off'; };
$('#cc').onclick = () => { captions = !captions; $('#cc').textContent = captions ? 'Captions on' : 'Captions off'; cap.classList.toggle('off', !captions); };
$('#fs').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen());
$('#back').onclick = () => { history.length > 1 ? history.back() : (location.href = TEAM || KIND.startsWith('room') ? '/admin.html' : '/play.html'); };
document.addEventListener('keydown', e => { if (e.key === ' ') { e.preventDefault(); playing ? pause() : play(); } if (e.key === 'ArrowRight') show(idx + 1); if (e.key === 'ArrowLeft') show(idx - 1); });

// Record: the facilitator shares this tab (with tab audio) and the browser saves a video file.
$('#rec').onclick = async () => {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30, displaySurface: 'browser' }, audio: true, preferCurrentTab: true, selfBrowserSurface: 'include' });
    const type = ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    const chunks = []; recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6e6 });
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop()); if (document.fullscreenElement) document.exitFullscreen();
      const blob = new Blob(chunks, { type: recorder.mimeType }); const a = h('a', { href: URL.createObjectURL(blob), download: `${document.title.replace(/[^\w]+/g, '-')}.${type.includes('mp4') ? 'mp4' : 'webm'}` });
      document.body.append(a); a.click(); a.remove(); $('#recnote').textContent = 'Saved to your Downloads.';
    };
    if (!stream.getAudioTracks().length) $('#recnote').textContent = 'No tab audio shared: the video will be silent.';
    await stage.requestFullscreen().catch(() => {});
    recorder.start(1000); idx = -1; await new Promise(r => setTimeout(r, 800)); play();
  } catch (e) { toast('Recording was cancelled or is not supported in this browser. Use Chrome or Edge.', true); }
};

// Print / Save PDF: build every section (they normally build as they scroll into view), open the narration, then print.
async function printReport() {
  const btn = $('#pdf'); btn.disabled = true; btn.textContent = 'Preparing the PDF…';
  pause();
  $$('.rsec', $('#below')).forEach(el => { if (el._build) { el._build(); el._build = null; } el.classList.add('in'); });
  $$('details', $('#below')).forEach(d => { d.open = true; });
  await new Promise(r => setTimeout(r, 1800));             // let the count-ups and charts settle
  btn.disabled = false; btn.textContent = '🖨 Print / Save PDF';
  window.print();
}
$('#pdf').onclick = printReport;

// ----------------------------------------------------------------------------- below the stage: the report card
// Each section builds when it scrolls into view, so its charts animate as the reader arrives.
function belowQuarter(rep) {
  const v = rep.visual, I = v.insights, f = rep.facts;
  const sec = (title, sub, build, cls = '') => { const el = h('section', { class: `rsec card ${cls}` }, h('h2', {}, title), sub ? h('p', { class: 'muted', style: { marginTop: '-4px' } }, sub) : null); el._build = () => build(el); return el; };
  const hero = h('section', { class: 'rhero' },
    h('div', { class: 'ringbox' }, scoreRing(v.score, 240)),
    h('div', { class: 'grow' }, h('div', { class: 'eyebrow' }, `${v.team} · ${v.town.name} · Quarter ${v.q} report`), h('h1', {}, rep.headline),
      h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        h('span', { class: `pill ${I.target.met ? 'good' : 'bad'}` }, I.target.met ? `✓ Target kept: ${spct(I.target.set)} → ${spct(I.target.achieved)}` : `✗ Target missed: ${spct(I.target.set)} → ${spct(I.target.achieved)}`),
        h('span', { class: 'pill gold' }, `${pct(v.score.pctPar)} of par`), h('span', { class: 'pill' }, `Sales ${lakh(v.sales)}`), h('span', { class: 'pill' }, `Profit ${lakh(v.profit)}`)),
      h('p', { class: 'small', style: { opacity: .8, marginTop: '10px' } }, 'Par = what a sensible plan would sell in your town this quarter. Above 100% means your choices beat it.')));
  const bi = v.bigIdea, P = v.peers, SV = v.survey, LB = v.lookBack;
  const qa = (q, a) => h('div', { class: 'qa' }, h('div', { class: 'tiny muted' }, q), h('div', {}, a || '—'));
  const shareRow = x => `${x.name} (${x.rival}): ${pct(x.before)} → ${pct(x.after)}`;
  const sections = [
    sec('Executive summary', 'What you intended, what you did, what happened, and why.', el => el.append(h('p', { class: 'lead' }, v.summary))),
    sec('Coach’s corner', 'The quarter in plain words.', el => el.append(h('div', { class: 'grid g3' },
      h('div', { class: 'coach right' }, h('h3', {}, '✓ What went right'), bullets(I.right, 'right')),
      h('div', { class: 'coach fix' }, h('h3', {}, '✗ What to fix'), bullets(I.fix, 'fix')),
      h('div', { class: 'coach next' }, h('h3', {}, v.q < 4 ? '→ Tips for next quarter' : '→ Take this home'), bullets(v.q < 4 ? I.tips : [{ icon: '🏠', text: 'What worked here gets copied in real markets too. Which habit will you drop first in your own territory?' }], 'tips'))))),
    h('div', { class: 'grid two' },
      sec('Did we keep our promise?', `The town grows about ${f.target.natural} a quarter on its own. Everything above that is your work.`, el => el.append(targetChart(I.target))),
      sec('Where the points came from', 'Your quarter score out of 100, in three parts.', el => el.append(scoreParts(I.scoreParts)))),
    sec('Sales against par', 'Blue is your team. The dashed line is par: a sensible plan for your town.', el => el.append(h('div', { style: { height: '260px' } }, lines([
      { name: 'Our sales', color: 'var(--s1)', points: v.salesTrail.map(p => ({ x: p.q, y: p.sales })) },
      { name: 'Par', color: 'var(--ink-2)', dash: '5 4', points: v.salesTrail.filter(p => p.par).map(p => ({ x: p.q, y: p.par })) }], { width: 900, height: 260, fmt: x => lakh(x) })),
      h('div', { class: 'grid g6', style: { marginTop: '10px' } }, [['Sales', lakh(v.sales)], ['Profit', lakh(v.profit)], ['From existing', lakh(v.existingSales)], ['From new', lakh(v.newSales)], ['Premium share', pct(v.premiumShare)], ['Big idea', v.idea && v.idea.sales > 0 ? `+${lakh(v.idea.sales)}` : '—']].map(([l, x]) => h('div', { class: 'kpi' }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, x)))))),
    sec('Customer by customer', 'Each customer you worked on: last quarter (○) to this quarter (●). Pink bars are prospects on their way to signing.', el => el.append(customerChart(v.customers, null, 720),
      h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap', marginTop: '8px' } }, v.customers.filter(c => c.lead).map(c => h('span', { class: `pill ${c.fit >= 0.7 ? 'good' : c.fit < 0.5 ? 'bad' : ''}` }, `${c.name}: led with ${c.lead === 'range' ? 'the full range' : skuName(c.lead)}${c.fit < 0.5 ? ' (did not suit)' : c.fit >= 0.7 ? ' ✓' : ''}`))))),
    sec('Relationships and customer voice', 'Every customer remembers what you did, and what you did not do.', el => el.append(relList(v.relationships, 12))),
    v.field ? sec('Your field team', 'Your MRs grow the business on their beats. The right support for each MR’s need builds skill and motivation that carry into next quarter.', el => el.append(fieldList(v.field))) : null,
    sec('Activity effectiveness', `You used ${v.coinsSpent} of ${v.budget} Cocoa Coins. Colour shows how much the customers you chose like each activity.`, el => el.append(coinChart(I.activities, 720),
      h('div', { class: 'row small', style: { gap: '14px', margin: '6px 0 12px' } }, Object.values(FIT).map(x => h('span', {}, h('i', { class: 'sw', style: { background: x.color } }), x.label))),
      h('div', { style: { overflowX: 'auto' } }, actTable(I.activities)))),
    sec('Products', `Our share of the town’s chocolate: ${pct(v.skus.prevShare)} → ${pct(v.skus.marketShare)} of a ${lakh(v.skus.market)} market.`, el => el.append(skuChart(v.skus.rows, 720),
      h('div', { style: { overflowX: 'auto', marginTop: '10px' } }, h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Customer'), ...v.skus.rows.map(r => h('th', {}, r.name)), h('th', {}, 'Total')),
        v.skus.customers.map(c => h('tr', {}, h('td', {}, h('b', {}, c.name), c.lead ? h('div', { class: 'tiny muted' }, `led with ${c.lead === 'range' ? 'full range' : skuName(c.lead)}`) : null), ...v.skus.rows.map(r => h('td', { class: 'small' }, c.sku[r.id] > 0.01 ? lakh(c.sku[r.id]) : '—')), h('td', {}, h('b', {}, lakh(c.total))))))),
      h('div', { class: 'row small', style: { marginTop: '10px', gap: '14px' } }, v.skus.rivals.map(r => h('span', { class: 'pill' }, `${r.name}: ${pct(r.share)} share, strong in ${r.stores} stores`))))),
    v.persona ? sec('Your leadership profile this quarter', 'Six leadership competencies, read from what you decided and what happened in your town. Each is aligned with a recognised leadership model. This is a reading of how you played, not a personality test.', el => {
      const P = v.persona;
      el.append(h('div', { class: 'lp' },
        h('div', {}, h('div', { class: 'eyebrow' }, 'You led as'), h('h2', { style: { margin: '2px 0' } }, P.style.name), h('p', { class: 'small' }, P.style.line),
          personaRadar(P, 400), personaLegend(P),
          P.watch ? watchBox(P.watch) : null,
          h('div', { class: 'coachbox', style: { marginTop: '12px' } }, h('b', {}, `To grow next: ${P.grow.dim}. `), P.grow.evidence ? `${P.grow.evidence} ` : '', P.grow.tip)),
        h('div', {}, P.items.map(compBlock))));
    }) : null,
    v.thinkBig ? sec('🚀 Think bigger', 'Unless you think big, you cannot achieve big. Here is your ambition, quarter by quarter, against the 2X line.', el => {
      const T = v.thinkBig, O = T.opps;
      el.append(h('div', { class: `coachbox ${T.verdict.kind === 'big' ? 'good' : ''}` }, h('b', {}, T.verdict.title), ' ', T.verdict.text, T.streak >= 2 ? h('div', { class: 'small', style: { marginTop: '4px' } }, `🔥 Think Big streak: ${T.streak} quarters of big promises kept.`) : null),
        ambitionChart(T),
        h('div', { class: 'row small', style: { gap: '14px' } }, [['var(--s4)', 'Promised (on where the town started)'], ['var(--s3)', 'Delivered, promise kept'], ['var(--s2)', 'Delivered, promise missed']].map(([c, t]) => h('span', {}, h('i', { class: 'sw', style: { background: c } }), t))),
        h('div', { class: 'grid g3', style: { marginTop: '10px' } },
          h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'Where you are'), h('div', { class: 'v' }, `${T.x.toFixed(2)}X`), h('div', { class: 'small muted' }, `${lakh(T.sales)} of ${lakh(T.twoX)}`)),
          h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'Next quarter on the 2X path'), h('div', { class: 'v' }, T.path ? `+${T.path.target}%` : '—'), h('div', { class: 'small muted' }, T.path ? `${spct(T.path.perQuarter)} on this quarter` : 'The game is over; the habit is not.')),
          h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'Money on the table'), h('div', { class: 'v' }, lakh(O.prospects.value + O.shelf.value)), h('div', { class: 'small muted' }, 'a quarter, from prospects and shelf we do not own yet'))),
        h('p', { style: { marginTop: '10px' } }, h('b', {}, 'Next: '), T.next),
        h('ul', { class: 'clean small' }, O.prospects.count ? h('li', {}, `🌱 Prospects worth ${lakh(O.prospects.value)} a quarter: ${O.prospects.top.join(', ')}.`) : null, O.shelf.value > 0 ? h('li', {}, `📈 Shelf rivals still hold in our stores: about ${lakh(O.shelf.value)} (${O.shelf.top.join(', ')}).`) : null, O.hints.count ? h('li', {}, `📝 ${O.hints.count} owners hinted at demand we have not served: ${O.hints.names.join(', ')}.`) : null));
    }) : null,
    v.rm ? sec('📣 Your Regional Manager’s challenge', v.rm.status === 'accepted' ? `Asked for +${v.rm.ask}% (you had +${v.rm.from}%). You said yes${v.rm.met ? ', and delivered.' : ', but fell short.'}` : v.rm.status === 'declined' ? `Asked for +${v.rm.ask}%. You pushed back with a reason.` : `Asked for +${v.rm.ask}%. You did not answer in time.`, el => {
      if (v.rm.status === 'declined') return el.append(h('p', {}, `“${v.rm.reason}”`), h('p', { class: 'small muted' }, 'Saying no with a reason is a leadership skill. It counts towards Realism in your persona.'));
      if (v.rm.status !== 'accepted') return;
      el.append(h('div', { class: 'grid g2' },
        v.rm.visit ? h('div', { class: 'coachbox good' }, h('b', {}, '🤝 Joint visit'), h('p', {}, v.rm.visit.text)) : null,
        v.rm.perk ? h('div', { class: `coachbox ${v.rm.perk.worked ? 'good' : ''}` }, h('b', {}, `${v.rm.perk.icon} ${v.rm.perk.name}`), h('p', {}, v.rm.perk.story)) : null));
    }) : null,
    bi ? sec('Your big idea, revisited', 'What you intended, what you did, and what happened.', el => el.append(h('div', { class: 'grid g2' },
      qa('1. Your bold move', bi.idea), qa('2. What you said needs to be done', bi.actionsPlanned), qa('3. What you said must go right', bi.csf), qa('4. Your odds of success', bi.odds == null ? '' : `${bi.odds}%`),
      qa('5. What actually happened in your plan?', bi.actionsTaken.join('; ')), qa('6. Did it work?', h('span', {}, h('span', { class: `pill ${bi.verdict === 'Succeeded' ? 'good' : bi.verdict === 'Partly succeeded' ? '' : 'bad'}` }, bi.verdict), bi.added > 0 ? (bi.verdict === 'Did not work' ? ` It added only ${lakh(bi.added)}.` : ` It added ${lakh(bi.added)}.`) : '', bi.linked ? '' : ' No activity in your plan backed it, so it delivered only half its value.')),
      qa('7. What can you learn?', [bi.learning, bi.oddsCheck].filter(Boolean).join(' '))))) : null,
    P && P.rows.length > 1 ? sec('How others played', `Players in ${P.town} faced exactly your market. Other towns are shown against their own par.`, el => el.append(h('div', { style: { overflowX: 'auto' } }, h('table', { class: 't' },
      h('tr', {}, ['Player', 'Town', 'Target', 'Delivered', 'Score', 'Customers', 'Lead products', 'What worked'].map(x => h('th', {}, x))),
      P.rows.map(r => h('tr', { class: r.me ? 'me' : '' }, h('td', {}, h('b', {}, r.name + (r.me ? ' (you)' : ''))), h('td', { class: 'small' }, r.town), h('td', {}, `${spct(r.target)} ${r.band}`), h('td', {}, h('span', { class: `pill ${r.met ? 'good' : 'bad'}` }, spct(r.achieved))), h('td', {}, Math.round(r.score)),
        h('td', { class: 'tiny' }, `Grow: ${r.grow.join(', ') || '—'}; Build: ${r.build.join(', ') || '—'}`), h('td', { class: 'tiny' }, r.leads.join(', ')), h('td', { class: 'tiny' }, r.worked || '—'))))),
      P.lessons.length ? h('div', { style: { marginTop: '10px' } }, P.lessons.map(x => h('div', { class: 'coachbox', style: { marginTop: '6px' } }, '👀 ', x))) : '')) : null,
    SV ? sec('📋 Market survey', 'Mid-year research from your town: where the market is going and where you stand.', el => el.append(
      h('div', { class: 'grid g6' }, [['Market size', lakh(SV.marketSize)], ['Market growth', spct(SV.marketGrowth)], ['Our share', pct(SV.ourShare)], ['Share at start', pct(SV.shareStart)]].map(([l, x]) => h('div', { class: 'kpi' }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, x)))),
      h('div', { class: 'grid two-col', style: { marginTop: '12px' } },
        h('div', {}, h('h3', {}, 'Shopper segments'), hbars(SV.segments.map(x => ({ label: x.name, value: x.share, color: 'var(--s1)' })), { max: 50, fmt: x => `${x}%`, rowH: 28 }),
          h('h3', { style: { marginTop: '10px' } }, 'Competitors'), hbars(SV.rivals.map((r, i) => ({ label: r.name, value: r.share * 100, color: SERIES[(i + 1) % SERIES.length], note: `strong in ${r.stores} stores` })), { max: 50, fmt: x => `${Math.round(x)}%`, rowH: 28 })),
        h('div', {}, h('h3', {}, 'Trends'), h('ul', { class: 'clean' }, [...SV.trends, ...SV.patterns].map(x => h('li', {}, x))),
          h('h3', { style: { marginTop: '10px' } }, 'Emerging segments'), h('ul', { class: 'clean' }, SV.emerging.map(x => h('li', {}, x))),
          SV.interest.length ? h('div', {}, h('h3', { style: { marginTop: '10px' } }, 'Interest we have not served'), h('ul', { class: 'clean' }, SV.interest.map(x => h('li', {}, `${x.product}: asked for at ${x.where.join(', ')}`)))) : null)),
      h('div', { class: 'grid two-col', style: { marginTop: '12px' } },
        h('div', {}, h('h3', {}, 'Where we are gaining'), h('ul', { class: 'clean' }, SV.gaining.length ? SV.gaining.map(x => h('li', {}, shareRow(x))) : h('li', {}, '—'))),
        h('div', {}, h('h3', {}, 'Where we are losing'), h('ul', { class: 'clean' }, SV.losing.length ? SV.losing.map(x => h('li', {}, shareRow(x))) : h('li', {}, '—')))))) : null,
    LB ? sec('🔁 Did you learn?', 'A look back at what earlier reports told you, and what you did about it.', el => el.append(h('p', { class: 'lead' }, LB.story || 'You acted on what earlier reports flagged.'),
      h('div', { class: 'grid two-col' },
        h('div', {}, h('h3', {}, '✓ Acted on'), h('ul', { class: 'clean small' }, LB.acted.length ? LB.acted.map(x => h('li', {}, `Q${x.q}: ${x.text}`)) : h('li', {}, '—'))),
        h('div', {}, h('h3', {}, '✗ Still open'), h('ul', { class: 'clean small' }, LB.ignored.length ? LB.ignored.map(x => h('li', {}, `Q${x.q}: ${x.text}`)) : h('li', {}, '—')))),
      h('div', { class: 'grid g3', style: { marginTop: '10px' } }, qa('Prioritisation', LB.prioritisation), qa('Activity fit', `${pct(LB.activityFit.before)} → ${pct(LB.activityFit.now)} of the best possible`), qa('Average relationship', `${Math.round(LB.relationship.before)} → ${Math.round(LB.relationship.now)}`)))) : null,
    sec('The news', 'Each news card was a chance. Did you take it?', el => el.append(h('div', { class: 'grid g3' }, v.news.map(n => h('div', { class: 'ncard2' },
      h('div', { class: 'p', style: { backgroundImage: `url(${img(n.img)})` } }), h('div', { style: { padding: '10px 12px' } }, h('span', { class: `pill ${n.ok ? 'good' : 'bad'}` }, verdict(n)), h('div', { style: { fontWeight: 700, margin: '6px 0 2px' } }, n.title), h('div', { class: 'small' }, n.line))))))),
    sec('Read the narration', '', el => el.append(h('details', {}, h('summary', {}, 'Show the words of the video'), rep.scenes.map(p => h('p', {}, p)))), 'quiet'),
  ];
  const pdfhead = h('div', { class: 'pdfhead' }, h('b', {}, 'BOUNDLESS · CACAO NATION'), h('span', {}, `${v.team} · ${v.town.name} · Quarter ${v.q} report`));
  $('#below').append(pdfhead, hero, ...sections.filter(Boolean));
  const all = $$('.rsec', $('#below'));
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && e.target._build) { e.target._build(); e.target._build = null; e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.15 });
  all.forEach(x => io.observe(x));
}

// ----------------------------------------------------------------------------- load
(async () => {
  try {
    META = await api('GET', '/api/meta');
    const T = TEAM ? `/${TEAM}` : '';
    if (KIND === 'quarter') { const rep = await api('GET', `/api/report/${Q}${T}`); SCENES = quarterScenes(rep); document.title = `BOUNDLESS – ${rep.visual.team} – Quarter ${Q} report`; $('#startTitle').textContent = rep.headline; belowQuarter(rep); $('#pdf').classList.remove('hidden'); if (qs.get('print') === '1') setTimeout(printReport, 600); }
    if (KIND === 'film') { const f = await api('GET', `/api/film${T}`); SCENES = filmScenes(f); document.title = `${f.year.team} – Year in review`; $('#startTitle').textContent = `${f.year.team}: the year in review`; }
    if (KIND === 'room') { const r = await api('GET', `/api/admin/room/${Q}`); TEAMS_ORDER = r.teams.map(t => t.id); SCENES = roomScenes(r); document.title = `Whole room – Quarter ${Q}`; $('#startTitle').textContent = `Quarter ${Q}: the whole room`; }
    if (KIND === 'race') { const st = await api('GET', '/api/admin/state'); if (!st.leaderboard.some(r => r.score != null)) throw new Error('No quarter has been played yet.'); SCENES = raceScenes(st.leaderboard, st.quarter); document.title = 'BOUNDLESS – The race'; $('#startTitle').textContent = `The race after quarter ${st.quarter}`; }
    if (KIND === 'roomfilm') { const d = await api('GET', '/api/admin/roomfilm'); if (!d.film) throw new Error('Draft the year first.'); TEAMS_ORDER = d.teams.map(t => t.id); SCENES = roomFilmScenes(d); document.title = 'BOUNDLESS – The whole year'; $('#startTitle').textContent = d.film.headline; }
    $('#prog').replaceChildren(...SCENES.map(() => h('i', {}, h('b'))));
    if (TEAM || KIND.startsWith('room')) $('#rec').classList.remove('hidden');
  } catch (e) { $('#startTitle').textContent = e.message; $('#go').classList.add('hidden'); }
})();
