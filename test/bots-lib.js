// Bot planners shared by the bot test and the end-to-end test.
const C = require('../src/config');
const E = require('../src/engine');

function seeded(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// Smart bot: picks the activities that fit its customers, answers the news, gives a good idea.
function smartPlan(town, st, q, opts = {}) {
  const cust = id => town.customers.find(c => c.id === id);
  const news = [...C.townNews(town.id, q), ...(q >= 2 ? [C.FLASH_NEWS[q]] : [])];
  const active = town.customers.filter(c => st.customers[c.id].status !== 'prospect');
  const prospects = town.customers.filter(c => st.customers[c.id].status === 'prospect');
  const want = new Set();
  // news-driven choices
  for (const n of news) {
    const t = JSON.stringify(n.test);
    const tag = (t.match(/"tag":"(\w+)"/) || [])[1];
    if (t.includes('focusProspect')) { const p = prospects.find(c => !tag || c.tags.includes(tag)); if (p) want.add(p.id); }
    else if (tag && tag !== 'school' && (t.includes('focusTag'))) { const c = active.find(x => x.tags.includes(tag)) || prospects.find(x => x.tags.includes(tag)); if (c) want.add(c.id); }
  }
  for (const c of active.sort((a, b) => st.customers[b.id].lastSales - st.customers[a.id].lastSales)) if ([...want].filter(id => st.customers[id].status !== 'prospect').length < 3 && !(q >= 4 && c.tags.includes('school'))) want.add(c.id);
  let focus = [...want];
  const act = focus.filter(id => st.customers[id].status !== 'prospect').slice(0, 3);
  let pro = focus.filter(id => st.customers[id].status === 'prospect');
  const inProgress = prospects.filter(c => st.customers[c.id].progress > 0.3).map(c => c.id);
  pro = [...new Set([...pro, ...inProgress, ...prospects.sort((a, b) => b.potential - a.potential).map(c => c.id)])].slice(0, opts.prospects ?? 2);
  focus = [...act, ...pro];
  const mix = {};
  for (const id of focus) mix[id] = E.bestMix(cust(id));
  // premium-mix news
  const premNeed = news.filter(n => JSON.stringify(n.test).includes('"mix":"premium"')).length;
  if (premNeed) { const sorted = focus.slice().sort((a, b) => cust(b).prem - cust(a).prem); sorted.slice(0, 2).forEach(id => { mix[id] = 'premium'; }); }
  if (news.some(n => JSON.stringify(n.test).includes('"mix":"everyday"'))) { const c = focus.find(id => cust(id).prem <= 0.3); if (c) mix[c] = 'everyday'; }
  // coins: weight by affinity across focus, then make sure news minimums are met
  const w = Object.fromEntries(C.ACT_IDS.map(a => [a, focus.reduce((s, id) => s + cust(id).aff[a] * (1 - st.customers[id].fatigue[a]), 0)]));
  const copied = st.copied.find(c => c.fromQ === q - 1);
  if (copied) w[copied.activity] *= 0.4;
  const top = C.ACT_IDS.slice().sort((a, b) => w[b] - w[a]);
  const coins = Object.fromEntries(C.ACT_IDS.map(a => [a, 0]));
  const mins = {};
  for (const n of news) for (const m of JSON.stringify(n.test).matchAll(/"activity":"(\w+)","min":(\d+)/g)) mins[m[1]] = Math.max(mins[m[1]] || 0, Number(m[2]));
  if (q >= 4) { delete mins.sampling; }
  let left = 100;
  for (const [a, v] of Object.entries(mins)) { if (left >= v) { coins[a] = v; left -= v; } }
  const share = [0.5, 0.3, 0.2];
  top.slice(0, 3).forEach((a, i) => { coins[a] += Math.round(left * share[i]); });
  coins[top[0]] += 100 - Object.values(coins).reduce((s, x) => s + x, 0);
  const nourish = q >= 3 ? active.filter(c => c.nourishFit >= 0.8).slice(0, 3).map(c => c.id) : [];
  const plan = { target: 0, focus, mix, coins, nourish, idea: 'x' };
  // scale the 100-coin plan to the budget a target earns (bold targets get bigger budgets)
  const scaled = t => { const b = C.coinBudget(t), out = Object.fromEntries(C.ACT_IDS.map(a => [a, Math.floor(coins[a] * b / 100)])); out[top[0]] += b - Object.values(out).reduce((x, y) => x + y, 0); return { ...plan, target: t, coins: out }; };
  const est = p => E.runQuarter(town, st, p, q, { news: C.townNews(town.id, q), idea: { type: 'event', fit: 0.8 } }).result.growth;
  if (opts.target != null) return scaled(opts.target);
  // a sensible team forecasts from what it knows: the boldest target its own (bigger) budget can still deliver
  for (let t = 40; t >= 0; t--) { const p = scaled(t); if (Math.round(est(p) * 100) >= t + (opts.margin ?? 1)) return p; }
  return scaled(0);
  return plan;
}

function randomPlan(town, st, q, rnd) {
  const active = town.customers.filter(c => st.customers[c.id].status !== 'prospect').sort(() => rnd() - 0.5).slice(0, 1 + Math.floor(rnd() * 3));
  const pro = town.customers.filter(c => st.customers[c.id].status === 'prospect').sort(() => rnd() - 0.5).slice(0, Math.floor(rnd() * 3));
  const focus = [...active, ...pro].map(c => c.id);
  const mixes = Object.keys(C.MIXES);
  const raw = C.ACT_IDS.map(() => rnd() ** 2);
  const tot = raw.reduce((s, x) => s + x, 0);
  const target = Math.round(rnd() * 40), b = C.coinBudget(target);
  const coins = Object.fromEntries(C.ACT_IDS.map((a, i) => [a, Math.floor(raw[i] / tot * b)]));
  coins.sampling += b - Object.values(coins).reduce((s, x) => s + x, 0);
  return { target, focus, mix: Object.fromEntries(focus.map(id => [id, mixes[Math.floor(rnd() * 3)]])), coins, nourish: [], idea: '' };
}

module.exports = { smartPlan, randomPlan, seeded };
