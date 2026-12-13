// Bot planners shared by the bot test and the end-to-end test.
const C = require('../src/config');
const E = require('../src/engine');

function seeded(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const W = { sampling: 1.0, display: 0.9, scheme: 1.1, event: 1.2, visits: 0.8 };

// Smart bot: reads the news and the customer clues, picks the right customers, products and activities, and sets the
// boldest target its own forecast says it can deliver.
function smartPlan(town, st, q, opts = {}) {
  const cust = id => town.customers.find(c => c.id === id);
  const S = id => st.customers[id];
  const news = [...C.townNews(town.id, q), ...(q >= 2 ? [C.FLASH_NEWS[q]] : [])];
  const nj = news.map(n => JSON.stringify(n.test));
  const active = town.customers.filter(c => S(c.id).status !== 'prospect');
  const prospects = town.customers.filter(c => S(c.id).status === 'prospect');
  const grow = [], build = [];
  const addG = id => { if (!grow.includes(id) && grow.length < 3) grow.push(id); };
  const addB = id => { if (!build.includes(id) && build.length < (opts.prospects ?? 3)) build.push(id); };
  for (const t of nj) {
    const tag = (t.match(/"tag":"(\w+)"/) || [])[1];
    if (t.includes('focusProspect')) { const p = prospects.find(c => !tag || c.tags.includes(tag)); if (p) addB(p.id); }
    else if (tag && tag !== 'school' && t.includes('focusTag')) { const c = active.find(x => x.tags.includes(tag)); if (c) addG(c.id); }
  }
  const value = c => S(c.id).lastSales * (1 + (c.intel.hidden && (c.intel.hidden.sku !== 'nourish' || q >= 3) ? 0.6 : 0)) * (S(c.id).lastSales / c.market < 0.7 ? 1 : 0.6);
  active.filter(c => !(q >= 4 && c.tags.includes('school'))).sort((a, b) => value(b) - value(a)).forEach(c => addG(c.id));
  prospects.filter(c => S(c.id).progress > 0.2).sort((a, b) => S(b.id).progress - S(a.id).progress).forEach(c => addB(c.id));
  prospects.sort((a, b) => b.potential - a.potential).forEach(c => addB(c.id));
  const focus = [...grow, ...build];
  const lead = Object.fromEntries(focus.map(id => [id, E.bestLead(cust(id), q)]));
  if (nj.some(t => t.includes('"mix":"premium"'))) focus.filter(id => cust(id).fit.dark70 >= 0.6 || cust(id).fit.celebration >= 0.6).slice(0, 2).forEach(id => { if (!C.SKUS.find(s => s.id === lead[id]).premium) lead[id] = cust(id).fit.dark70 >= cust(id).fit.celebration ? 'dark70' : 'celebration'; });
  if (nj.some(t => t.includes('"mix":"everyday"'))) { const id = focus.find(x => cust(x).tags.includes('youth') || cust(x).fit.crispbite >= 0.8); if (id) lead[id] = cust(id).fit.mini > cust(id).fit.crispbite ? 'mini' : 'crispbite'; }
  if (q >= 3 && nj.some(t => t.includes('nourish'))) { const id = grow.find(x => cust(x).fit.nourish >= 0.8); if (id) lead[id] = 'nourish'; }

  // news minimums (coins per activity), then the best-value activity slots until the budget runs out
  const mins = {};
  for (const t of nj) for (const m of t.matchAll(/"activity":"(\w+)","min":(\d+)/g)) mins[m[1]] = Math.max(mins[m[1]] || 0, Number(m[2]));
  const copied = st.copied.find(c => c.fromQ === q - 1);
  const blocked = (id, a) => q >= 4 && cust(id).tags.includes('school') && (a === 'sampling' || a === 'event');
  const slotValue = (id, a) => blocked(id, a) ? 0 : cust(id).aff[a] * W[a] * (1 - 0.6 * S(id).fatigue[a]) * (copied && copied.activity === a ? 0.7 : 1) * (a === 'visits' && S(id).rel < 50 ? 1.6 : 1) / E.COST[a];
  const build_ = budget => {
    const acts = Object.fromEntries(C.CUSTOMER_ACTS.map(a => [a, []]));
    const DC = l => C.DIGITAL_LEVELS[l].coins;
    let digital = mins.digital ? 1 : (opts.digital ?? 1), spent = DC(digital);
    for (const [a, v] of Object.entries(mins)) {
      if (a === 'digital') continue;
      const need = Math.ceil(v * C.COIN_SCALE / E.COST[a]);
      focus.filter(id => !blocked(id, a)).sort((x, y) => cust(y).aff[a] - cust(x).aff[a]).slice(0, need).forEach(id => { if (spent + E.COST[a] <= budget) { acts[a].push(id); spent += E.COST[a]; } });
    }
    const slots = focus.flatMap(id => C.CUSTOMER_ACTS.map(a => ({ id, a, v: slotValue(id, a) }))).filter(x => x.v > 0.06 / C.COIN_SCALE).sort((x, y) => y.v - x.v);
    const per = Object.fromEntries(focus.map(id => [id, C.CUSTOMER_ACTS.filter(a => acts[a].includes(id)).length]));
    for (const x of slots) {
      if (acts[x.a].includes(x.id) || per[x.id] >= 3 || spent + E.COST[x.a] > budget) continue;
      acts[x.a].push(x.id); per[x.id]++; spent += E.COST[x.a];
    }
    if (digital < 2 && budget - spent >= DC(digital + 1) - DC(digital)) { spent += DC(digital + 1) - DC(digital); digital++; }
    return { acts, digital };
  };
  const ho = t => {
    if (E.jumpOf(st, t) < C.HO_MIN_JUMP || st.credible === false) return '';
    if (build.length >= 2) return 'campaign';
    return 'kam';
  };
  const plan = t => { const b = E.budgetOf(st, t); const { acts, digital } = build_(b); return { target: t, grow, build, lead, acts, digital, ho: opts.ho === false ? '' : ho(t), idea: 'x', people: opts.people === false ? undefined : peoplePlan(st, q) }; };
  if (opts.target != null) return plan(opts.target);
  const est = p => E.runQuarter(town, st, p, q, { news: C.townNews(town.id, q), idea: { type: 'event', fit: 0.8 } }).result.sales;
  for (let t = C.TARGET_MAX; t >= 0; t--) { const p = plan(t); if (est(p) >= st.startSales * (1 + (t + (opts.margin ?? 1)) / 100)) return p; }
  return plan(0);
}

// A sensible people leader: the right move for each MR's need, and the reward to the MR whose beat grew most.
function peoplePlan(st, q) {
  const mrs = (st.mrs || []).filter(m => !m.left);
  const moves = mrs.map(m => ({ mr: m.id, act: m.skill < 0.5 ? 'joint' : m.will < 0.5 && m.skill >= 0.6 ? 'review' : 'coach' })).slice(0, 3);
  const half = q <= 2 ? 1 : 2, used = (st.rewards || []).some(r => (r.q <= 2 ? 1 : 2) === half);
  const best = mrs.filter(m => m.lastGrowth != null).sort((a, b) => b.lastGrowth - a.lastGrowth)[0];
  return { moves, reward: !used && best && (q === 2 || q === 3) ? best.id : null };
}

function randomPlan(town, st, q, rnd) {
  const grow = town.customers.filter(c => st.customers[c.id].status !== 'prospect').sort(() => rnd() - 0.5).slice(0, 1 + Math.floor(rnd() * 3)).map(c => c.id);
  const build = town.customers.filter(c => st.customers[c.id].status === 'prospect').sort(() => rnd() - 0.5).slice(0, Math.floor(rnd() * 4)).map(c => c.id);
  const focus = [...grow, ...build];
  const skus = C.SKU_IDS.filter(s => s !== 'nourish' || q >= 3).concat('range');
  const target = Math.min(150, Math.max(0, Math.round((st.lastSales / st.startSales - 1) * 100 + rnd() * 30)));
  const budget = E.budgetOf(st, target);
  const acts = Object.fromEntries(C.CUSTOMER_ACTS.map(a => [a, []]));
  let spent = 0; const digital = Math.floor(rnd() * 3); spent += C.DIGITAL_LEVELS[digital].coins;
  for (let k = 0; k < 12; k++) { const a = C.CUSTOMER_ACTS[Math.floor(rnd() * 5)], id = focus[Math.floor(rnd() * focus.length)]; if (!acts[a].includes(id) && spent + E.COST[a] <= budget) { acts[a].push(id); spent += E.COST[a]; } }
  return { target, grow, build, lead: Object.fromEntries(focus.map(id => [id, skus[Math.floor(rnd() * skus.length)]])), acts, digital, ho: '', idea: '' };
}

module.exports = { smartPlan, randomPlan, peoplePlan, seeded };
